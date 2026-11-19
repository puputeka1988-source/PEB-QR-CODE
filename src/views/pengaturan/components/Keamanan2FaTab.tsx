import React from 'react';
import {
  KeyRound, User, ShieldCheck, Lock, Fingerprint,
  Shield, Save, Clock, Timer, ShieldAlert, CheckCircle2,
  Smartphone, Cloud, ArrowRight
} from 'lucide-react';
import { BiometricDeviceRecord } from '../../../types';

interface Keamanan2FaTabProps {
  adminUsername: string;
  setAdminUsername: (val: string) => void;
  adminPassword: string;
  setAdminPassword: (val: string) => void;

  twoFactorEnabled: boolean;
  setTwoFactorEnabled: (val: boolean) => void;
  securityPin: string;
  setSecurityPin: (val: string) => void;

  biometricDevices: BiometricDeviceRecord[];
  localBiometricDeviceUid: string | null;
  cloudEmail?: string | null;
  isBiometricSupported: boolean;
  isConnectingCloud?: boolean;
  onConnectGoogleCloud: () => void;
  onOpenDeviceSettings: () => void;

  idleTimeoutAdminMinutes: number;
  setIdleTimeoutAdminMinutes: (val: number) => void;
  idleTimeoutStudentMinutes: number;
  setIdleTimeoutStudentMinutes: (val: number) => void;

  onSave: (e?: React.FormEvent) => void;
}

export const Keamanan2FaTab: React.FC<Keamanan2FaTabProps> = ({
  adminUsername,
  setAdminUsername,
  adminPassword,
  setAdminPassword,

  twoFactorEnabled,
  setTwoFactorEnabled,
  securityPin,
  setSecurityPin,

  biometricDevices,
  localBiometricDeviceUid,
  cloudEmail,
  isBiometricSupported,
  isConnectingCloud = false,
  onConnectGoogleCloud,
  onOpenDeviceSettings,

  idleTimeoutAdminMinutes,
  setIdleTimeoutAdminMinutes,
  idleTimeoutStudentMinutes,
  setIdleTimeoutStudentMinutes,

  onSave
}) => {
  const activeDevicesCount = biometricDevices.filter((d) => d.isActive).length;
  const currentDevice = biometricDevices.find((d) => d.id === localBiometricDeviceUid) || null;

  return (
    <form onSubmit={onSave} className="space-y-6 animate-in fade-in duration-150">

      {/* Section 5: Akun & Password Administrator */}
      <div className="bg-slate-900 p-6 rounded-3xl border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-400" />
          Akun & Password Administrator
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Username Admin:</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder="admin"
                className="w-full bg-slate-950 border border-slate-700 text-white font-mono text-xs rounded-xl pl-9 pr-3 py-3 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Password Admin:</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                <KeyRound className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="admin123"
                className="w-full bg-slate-950 border border-slate-700 text-white font-mono text-xs rounded-xl pl-9 pr-3 py-3 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Username dan password ini digunakan sebagai akses lokal, selain opsi login cepat dengan Akun Google Cloud.
        </p>
      </div>

      {/* Section 5.5: Keamanan 2 Langkah */}
      <div className="bg-slate-900 p-6 rounded-3xl border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-sm font-bold text-white">
                  Keamanan 2 Langkah Saat Login (2FA / Biometrik & PIN)
                </h3>
                <span className={`text-xs font-semibold ${twoFactorEnabled ? 'text-emerald-400' : 'text-slate-400'}`}>
                  · {twoFactorEnabled ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Proteksi ganda saat login menggunakan biometrik multi-perangkat (HP, Tablet, Laptop) dan 6-digit PIN keamanan terenkripsi SHA-256.
              </p>
            </div>
          </div>

          {/* Toggle 2FA switch */}
          <button
            type="button"
            onClick={() => setTwoFactorEnabled(!twoFactorEnabled)}
            className={`w-14 h-7 rounded-full transition-colors relative cursor-pointer shrink-0 ${
              twoFactorEnabled ? 'bg-emerald-500' : 'bg-slate-800'
            }`}
            aria-label="Aktifkan atau nonaktifkan Keamanan 2 Langkah"
          >
            <div className={`w-6 h-6 rounded-full bg-slate-950 transition-transform ${
              twoFactorEnabled ? 'translate-x-7' : 'translate-x-0.5'
            }`} />
          </button>
        </div>

        {twoFactorEnabled ? (
          <div className="space-y-4 pt-1 animate-in fade-in duration-200">

            {/* Option 1: 6-Digit Security PIN */}
            <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  <span>6-Digit PIN Keamanan Admin:</span>
                </label>
                <span className="text-[11px] font-mono text-slate-400">PIN Utama · SHA-256</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                <input
                  type="password"
                  maxLength={6}
                  pattern="[0-9]*"
                  inputMode="numeric"
                  value={securityPin}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                    setSecurityPin(val);
                  }}
                  placeholder="123456"
                  className="w-40 bg-slate-900 border border-slate-700 text-emerald-400 font-mono text-base tracking-widest font-black rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-500 text-center tabular-nums"
                />
                <p className="text-xs text-slate-400 leading-relaxed">
                  Digunakan untuk verifikasi login di perangkat baru, cadangan biometrik, dan konfirmasi penghapusan perangkat biometrik.
                </p>
              </div>
            </div>

            {/* Option 2: Multi-Device Biometric Summary & Shortcut to Pengaturan Perangkat */}
            <div className="bg-slate-950/70 border border-slate-800 p-4 sm:p-5 rounded-2xl space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Fingerprint className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h4 className="text-xs sm:text-sm font-bold text-white">
                      Biometrik Multi-Perangkat (HP, Tablet & Laptop)
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                      <span className="text-emerald-400 font-semibold">
                        {activeDevicesCount} perangkat aktif
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>Total {biometricDevices.length} terdaftar</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span>
                        Perangkat ini:{' '}
                        <strong className={currentDevice ? 'text-white' : 'text-slate-300'}>
                          {currentDevice ? currentDevice.label : 'Belum terdaftar'}
                        </strong>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {cloudEmail
                        ? `Tersinkron ke Akun Cloud: ${cloudEmail}`
                        : isBiometricSupported
                        ? 'Setiap perangkat mendapat UID biometrik terpisah sehingga tidak saling menimpa.'
                        : 'Buka di Tab Baru browser HTTPS untuk mendaftarkan sensor biometrik.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                  {!cloudEmail && (
                    <button
                      type="button"
                      onClick={onConnectGoogleCloud}
                      disabled={isConnectingCloud}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isConnectingCloud ? 'Menghubungkan...' : 'Hubungkan Google Cloud'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenDeviceSettings}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Kelola Perangkat</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-3 space-y-1">
                <p className="text-slate-300 font-medium">
                  Arsitektur Multi-Perangkat Permanen:
                </p>
                <p>
                  Daftar perangkat disimpan per-UID di Cloud Firestore. Mendaftarkan laptop atau tablet baru tidak akan menghapus akses biometrik HP Anda, dan setiap perangkat dapat diberi label, dijeda, atau dicabut aksesnya melalui menu <strong className="text-slate-200">Pengaturan Perangkat</strong>.
                </p>
              </div>
            </div>

          </div>
        ) : (
          <div className="p-3.5 bg-slate-950/40 rounded-2xl border border-slate-800 text-xs text-slate-400 flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Saat ini login hanya memerlukan Username dan Password (1 Langkah). Aktifkan switch di atas untuk mengaktifkan Kunci 2 Langkah.</span>
          </div>
        )}
      </div>

      {/* Section 5.6: Batas Waktu Idle / Sesi Berakhir Otomatis */}
      <div className="bg-slate-900 p-6 rounded-3xl border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-sm font-bold text-white">
                  Batas Waktu Idle (Sesi Berakhir Otomatis)
                </h3>
                <span className={`text-xs font-semibold ${
                  idleTimeoutAdminMinutes > 0 || idleTimeoutStudentMinutes > 0
                    ? 'text-emerald-400'
                    : 'text-slate-400'
                }`}>
                  · {idleTimeoutAdminMinutes > 0 || idleTimeoutStudentMinutes > 0 ? 'Proteksi Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Mengeluarkan akun secara otomatis jika tidak ada aktivitas interaksi layar dalam jangka waktu tertentu demi mencegah penyalahgunaan saat perangkat ditinggalkan.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Admin Idle Timeout Selector */}
          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                <span>Batas Waktu Idle Admin:</span>
              </label>
              <span className="text-[11px] font-mono text-emerald-400 font-semibold tabular-nums">
                {idleTimeoutAdminMinutes === 0 ? 'Nonaktif' : `${idleTimeoutAdminMinutes} Menit`}
              </span>
            </div>
            <select
              value={idleTimeoutAdminMinutes}
              onChange={(e) => setIdleTimeoutAdminMinutes(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value={0}>Nonaktifkan (Tidak Ada Batas Waktu)</option>
              <option value={5}>5 Menit (Sangat Ketat)</option>
              <option value={10}>10 Menit (Ketat)</option>
              <option value={15}>15 Menit (Standar)</option>
              <option value={20}>20 Menit (Disarankan / Default)</option>
              <option value={30}>30 Menit (Santai)</option>
              <option value={60}>60 Menit (1 Jam)</option>
            </select>
            <p className="text-[11px] text-slate-400 leading-normal">
              Admin akan diperingatkan 60 detik sebelum sesi ditutup otomatis dengan opsi &quot;Lanjutkan Sesi&quot;.
            </p>
          </div>

          {/* Student Portal Idle Timeout Selector */}
          <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>Batas Waktu Idle Siswa:</span>
              </label>
              <span className="text-[11px] font-mono text-amber-400 font-semibold tabular-nums">
                {idleTimeoutStudentMinutes === 0 ? 'Nonaktif' : `${idleTimeoutStudentMinutes} Menit`}
              </span>
            </div>
            <select
              value={idleTimeoutStudentMinutes}
              onChange={(e) => setIdleTimeoutStudentMinutes(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 text-white text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value={0}>Nonaktifkan (Tidak Ada Batas Waktu)</option>
              <option value={3}>3 Menit (Ketat / Lab Komputer Ramai)</option>
              <option value={5}>5 Menit (Standar Lab Komputer)</option>
              <option value={10}>10 Menit (Disarankan / Default)</option>
              <option value={15}>15 Menit (Santai)</option>
              <option value={30}>30 Menit</option>
            </select>
            <p className="text-[11px] text-slate-400 leading-normal">
              Sangat ideal saat siswa mengakses portal lewat perangkat bersama/lab komputer sekolah agar akun tidak disalahgunakan.
            </p>
          </div>
        </div>

        {/* Informative Callout */}
        <div className="p-3.5 bg-slate-950/50 rounded-2xl border border-slate-800 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Pengecualian Khusus Kiosk Mode:</span>
          </div>
          <p className="text-[11px] text-slate-400 pl-6 leading-relaxed">
            Mode Scanner Kiosk (Layar Monitor Lobi / Gerbang Sekolah) <strong>dikecualikan dari idle timeout</strong> sehingga perangkat scanner tetap standby menyala terus melayani kedatangan siswa tanpa logout.
          </p>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end pt-2">
        <button
          type="submit"
          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-6 py-3 rounded-2xl text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>Simpan Keamanan Admin</span>
        </button>
      </div>

    </form>
  );
};
