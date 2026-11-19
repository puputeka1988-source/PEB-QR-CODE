/**
 * WebAuthn Multi-Device Biometric & Security Utilities
 * Supports unique per-device Biometric UIDs under one shared parent Account UID,
 * Passkey (residentKey: preferred), SHA-256 PIN hashing, and device metadata detection.
 */

import { BiometricDeviceRecord, BiometricDeviceType } from '../types';

export interface BiometricCredential {
  id: string; // Base64URL encoded credential ID
  rawId: string;
  type: string;
  createdAt: number;
  deviceName?: string;
}

const LOCAL_DEVICE_UID_KEY = 'qr_presensi_local_biometric_device_uid';
const LOCAL_CREDENTIAL_ID_KEY = 'qr_presensi_local_biometric_cred_id';

// Convert ArrayBuffer to Base64URL string
export function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// Convert Base64URL string to ArrayBuffer
export function base64ToBuffer(base64: string): ArrayBuffer {
  const str = base64.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (str.length % 4)) % 4;
  const padded = str + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// Generate random cryptographic challenge
export function generateRandomChallenge(length = 32): Uint8Array {
  const challenge = new Uint8Array(length);
  window.crypto.getRandomValues(challenge);
  return challenge;
}

/**
 * Generate a unique Biometric Device UID (strictly alphanumeric + hyphen, safe as Firestore doc ID)
 */
export function generateDeviceBiometricUid(): string {
  const ts = Date.now().toString(36);
  const bytes = new Uint8Array(6);
  window.crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `dev-${ts}-${rand}`;
}

/**
 * Local device marker storage (used only to highlight "Perangkat Ini" in UI and optimize Step 2 login)
 */
export function getLocalBiometricDeviceUid(): string | null {
  try {
    return localStorage.getItem(LOCAL_DEVICE_UID_KEY);
  } catch {
    return null;
  }
}

export function setLocalBiometricDeviceIdentity(deviceUid: string, credentialId: string): void {
  try {
    localStorage.setItem(LOCAL_DEVICE_UID_KEY, deviceUid);
    localStorage.setItem(LOCAL_CREDENTIAL_ID_KEY, credentialId);
  } catch {
    // ignore storage errors
  }
}

export function getLocalBiometricCredentialId(): string | null {
  try {
    return localStorage.getItem(LOCAL_CREDENTIAL_ID_KEY);
  } catch {
    return null;
  }
}

export function clearLocalBiometricDeviceIdentity(): void {
  try {
    localStorage.removeItem(LOCAL_DEVICE_UID_KEY);
    localStorage.removeItem(LOCAL_CREDENTIAL_ID_KEY);
  } catch {
    // ignore
  }
}

/**
 * Detect current device type, OS, browser, and suggested human-friendly label
 */
export function detectCurrentDeviceMeta(): {
  deviceType: BiometricDeviceType;
  os: string;
  browser: string;
  suggestedLabel: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? (navigator.platform || '') : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? (navigator.maxTouchPoints || 0) : 0;

  // Detect OS
  let os = 'Sistem Lainnya';
  const isIpadDesktopMode = /macintosh/i.test(ua) && maxTouchPoints > 1;
  if (/android/i.test(ua)) os = 'Android';
  else if (/ipad/i.test(ua) || isIpadDesktopMode) os = 'iPadOS';
  else if (/iphone|ipod/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/macintosh|mac os x/i.test(ua)) os = 'macOS';
  else if (/cros/i.test(ua)) os = 'ChromeOS';
  else if (/linux/i.test(ua) || /linux/i.test(platform)) os = 'Linux';

  // Detect Device Type
  let deviceType: BiometricDeviceType = 'desktop';
  if (/ipad|tablet|playbook|silk/i.test(ua) || isIpadDesktopMode || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    deviceType = 'tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|mobile/i.test(ua)) {
    deviceType = 'mobile';
  }

  // Detect Browser
  let browser = 'Browser';
  if (/edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browser = 'Google Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  // Build suggested label
  let suggestedLabel = 'Perangkat Admin';
  if (deviceType === 'mobile') {
    suggestedLabel = os === 'iOS' ? 'iPhone Pribadi' : `HP ${os}`;
  } else if (deviceType === 'tablet') {
    suggestedLabel = os === 'iPadOS' ? 'iPad Sekolah' : `Tablet ${os}`;
  } else {
    suggestedLabel = os === 'macOS' ? 'MacBook / Mac' : `Laptop ${os}`;
  }

  return { deviceType, os, browser, suggestedLabel };
}

/**
 * SHA-256 Hashing for 6-Digit Security PIN (never store raw PIN in cloud profile)
 */
export async function hashSecurityPin(pin: string, accountSalt = 'qr-presensi-2fa-v2'): Promise<string> {
  const normalized = `${accountSalt}::${pin.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return 'sha256:' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic digest if SubtleCrypto unavailable in non-secure context
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) - hash + normalized.charCodeAt(i)) | 0;
  }
  return 'fallback:' + Math.abs(hash).toString(16);
}

/**
 * Verify 6-digit PIN against SHA-256 hash (with seamless fallback to legacy plain PIN)
 */
export async function verifySecurityPin(
  inputPin: string,
  savedPinHash?: string,
  legacyPlainPin?: string,
  accountSalt = 'qr-presensi-2fa-v2'
): Promise<boolean> {
  const cleaned = (inputPin || '').trim();
  if (!cleaned) return false;

  if (savedPinHash && savedPinHash.startsWith('sha256:')) {
    const candidateHash = await hashSecurityPin(cleaned, accountSalt);
    if (candidateHash === savedPinHash) return true;
  }

  if (legacyPlainPin && cleaned === legacyPlainPin.trim()) {
    return true;
  }

  // Default fallback only if neither hash nor legacy PIN was ever set
  if (!savedPinHash && !legacyPlainPin && cleaned === '123456') {
    return true;
  }

  return false;
}

/**
 * Check if WebAuthn / Platform Authenticator (Fingerprint/FaceID/Windows Hello/Screen Lock) is supported
 */
export async function isBiometricAvailable(): Promise<boolean> {
  try {
    if (!window.PublicKeyCredential) {
      return false;
    }
    if (window.self !== window.top) {
      try {
        if ((document as any).featurePolicy && typeof (document as any).featurePolicy.allowsFeature === 'function') {
          if (!(document as any).featurePolicy.allowsFeature('publickey-credentials-create')) {
            return false;
          }
        }
      } catch {
        // ignore
      }
    }
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch (e) {
    console.warn('WebAuthn biometric support check failed:', e);
    return false;
  }
}

export interface RegisterBiometricOptions {
  accountUid: string;
  username: string;
  displayName?: string;
  label?: string;
  notes?: string;
}

/**
 * Register a new biometric credential with a UNIQUE Device Biometric UID under the parent Account UID.
 * Because user.id combines accountUid + unique deviceUid, registering on Tablet/Laptop will NEVER
 * overwrite HP credentials in either Firestore or OS Passkey managers (Google/Apple/Windows).
 */
export async function registerBiometricDevice(
  options: RegisterBiometricOptions
): Promise<{ success: boolean; device?: BiometricDeviceRecord; error?: string; isIframeError?: boolean }> {
  try {
    if (!window.PublicKeyCredential) {
      return { success: false, error: 'Browser ini belum mendukung Web Authentication (WebAuthn).' };
    }

    if (window.self !== window.top) {
      try {
        if ((document as any).featurePolicy && !(document as any).featurePolicy.allowsFeature('publickey-credentials-create')) {
          return {
            success: false,
            isIframeError: true,
            error: 'Fitur biometrik dibatasi oleh browser di dalam iframe preview. Buka aplikasi di Tab Baru (New Tab) browser Anda untuk mendaftarkan sidik jari/kunci layar.'
          };
        }
      } catch {
        // proceed
      }
    }

    const deviceUid = generateDeviceBiometricUid();
    const meta = detectCurrentDeviceMeta();
    const cleanLabel = (options.label || '').trim() || meta.suggestedLabel;
    const cleanNotes = (options.notes || '').trim();
    const rpId = window.location.hostname || undefined;

    // Combine parent accountUid + unique deviceUid into a max-64-byte WebAuthn user handle
    const handleStr = `${options.accountUid.slice(0, 28)}::${deviceUid}`;
    const userIdBytes = new TextEncoder().encode(handleStr).slice(0, 64);
    const challenge = generateRandomChallenge(32);

    const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
      challenge,
      rp: {
        name: 'QR-Presensi Digital',
        id: rpId
      },
      user: {
        id: userIdBytes,
        name: `${options.username || 'admin'} (${cleanLabel})`,
        displayName: `${options.displayName || 'Admin Presensi'} - ${cleanLabel}`
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256
        { alg: -257, type: 'public-key' }  // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'preferred',
        residentKey: 'preferred',
        requireResidentKey: false
      },
      timeout: 60000,
      attestation: 'none'
    };

    const credential = (await navigator.credentials.create({
      publicKey: publicKeyCredentialCreationOptions
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { success: false, error: 'Pendaftaran biometrik dibatalkan.' };
    }

    const credId = bufferToBase64(credential.rawId);
    const nowIso = new Date().toISOString();

    const deviceRecord: BiometricDeviceRecord = {
      id: deviceUid,
      accountUid: options.accountUid,
      credentialId: credId,
      label: cleanLabel,
      notes: cleanNotes || undefined,
      deviceType: meta.deviceType,
      os: meta.os,
      browser: meta.browser,
      isActive: true,
      rpId: rpId || 'localhost',
      registeredAt: nowIso,
      lastUsedAt: nowIso
    };

    setLocalBiometricDeviceIdentity(deviceUid, credId);

    return { success: true, device: deviceRecord };
  } catch (err: any) {
    console.warn('Biometric registration info:', err);
    const errMsg = err?.message || '';
    if (errMsg.includes('publickey-credentials-create') || errMsg.includes('Permissions Policy') || errMsg.includes('cross-origin')) {
      return {
        success: false,
        isIframeError: true,
        error: 'Sensor biometrik dibatasi di dalam mode IFrame Preview oleh browser. Buka aplikasi di Tab Baru (New Tab) untuk mendaftarkan dan menggunakan sidik jari.'
      };
    }
    if (err.name === 'NotAllowedError') {
      return { success: false, error: 'Pendaftaran biometrik dibatalkan atau waktu habis.' };
    }
    if (err.name === 'InvalidStateError') {
      return { success: false, error: 'Perangkat biometrik ini sudah terdaftar sebelumnya.' };
    }
    return { success: false, error: err.message || 'Gagal mendaftarkan biometrik perangkat.' };
  }
}

/**
 * Backward-compatible wrapper for legacy callers
 */
export async function registerBiometric(
  username: string,
  displayName = 'Admin Presensi'
): Promise<{ success: boolean; credential?: BiometricCredential; error?: string; isIframeError?: boolean }> {
  const res = await registerBiometricDevice({
    accountUid: username || 'admin',
    username,
    displayName
  });
  if (res.success && res.device) {
    return {
      success: true,
      credential: {
        id: res.device.credentialId,
        rawId: res.device.credentialId,
        type: 'public-key',
        createdAt: Date.now(),
        deviceName: res.device.label
      }
    };
  }
  return { success: false, error: res.error, isIframeError: res.isIframeError };
}

/**
 * Authenticate with ANY active registered biometric credential across the user's multi-device list.
 * Returns matchedCredentialId so the app can verify device active status & update lastUsedAt.
 */
export async function authenticateBiometric(
  allowedCredentialIds?: string | string[]
): Promise<{ success: boolean; matchedCredentialId?: string; error?: string; isIframeError?: boolean }> {
  try {
    if (!window.PublicKeyCredential) {
      return { success: false, error: 'Web Authentication tidak didukung di perangkat ini.' };
    }

    const challenge = generateRandomChallenge(32);

    const idList: string[] = Array.isArray(allowedCredentialIds)
      ? allowedCredentialIds.filter(Boolean)
      : allowedCredentialIds
        ? [allowedCredentialIds]
        : [];

    // Deduplicate while prioritizing local device's credentialId if present
    const localCredId = getLocalBiometricCredentialId();
    const uniqueIds = Array.from(new Set(idList));
    if (localCredId && uniqueIds.includes(localCredId)) {
      uniqueIds.sort((a, b) => (a === localCredId ? -1 : b === localCredId ? 1 : 0));
    }

    const allowCredentials: PublicKeyCredentialDescriptor[] = [];
    for (const credId of uniqueIds) {
      try {
        allowCredentials.push({
          id: base64ToBuffer(credId),
          type: 'public-key',
          transports: ['internal', 'hybrid']
        });
      } catch (e) {
        console.warn('Could not parse allowed credential ID buffer:', e);
      }
    }

    const publicKeyCredentialRequestOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      timeout: 60000,
      rpId: window.location.hostname || undefined,
      userVerification: 'preferred',
      allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined
    };

    const assertion = (await navigator.credentials.get({
      publicKey: publicKeyCredentialRequestOptions
    })) as PublicKeyCredential | null;

    if (assertion) {
      const matchedCredentialId = assertion.rawId ? bufferToBase64(assertion.rawId) : assertion.id;
      return { success: true, matchedCredentialId };
    }

    return { success: false, error: 'Verifikasi biometrik tidak valid.' };
  } catch (err: any) {
    console.warn('Biometric verification info:', err);
    const errMsg = err?.message || '';
    if (errMsg.includes('publickey-credentials-get') || errMsg.includes('Permissions Policy') || errMsg.includes('cross-origin')) {
      return {
        success: false,
        isIframeError: true,
        error: 'Sensor biometrik dibatasi di dalam IFrame. Silakan gunakan 6-Digit PIN Keamanan atau buka aplikasi di Tab Baru (New Tab).'
      };
    }
    if (err.name === 'NotAllowedError') {
      return { success: false, error: 'Verifikasi biometrik dibatalkan atau perangkat ini belum terdaftar.' };
    }
    return { success: false, error: err.message || 'Verifikasi biometrik gagal.' };
  }
}
