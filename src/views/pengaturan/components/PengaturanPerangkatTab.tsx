import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../../context/AppContext';
import { BiometricDeviceRecord } from '../../../types';
import { detectCurrentDeviceMeta, isBiometricAvailable } from '../../../utils/biometricAuth';
import {
  Smartphone,
  Tablet,
  Laptop,
  Fingerprint,
  Plus,
  Search,
  Pencil,
  Trash2,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Lock,
  ShieldAlert,
  X,
  AlertTriangle,
  Globe,
  RefreshCw,
  LogOut
} from 'lucide-react';

type DeviceFilter = 'all' | 'active' | 'paused';

const LABEL_PRESETS = ['HP Pribadi', 'Laptop Kantor', 'Tablet Piket', 'Komputer TU'];

function formatDateTimeId(iso?: string): string {
  if (!iso) return 'Belum pernah digunakan';
  const parsed = new Date(iso);
  if (isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDateShortId(iso?: string): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function shortenUid(uid: string): string {
  if (!uid) return '-';
  if (uid.length <= 16) return uid;
  return `${uid.slice(0, 10)}…${uid.slice(-4)}`;
}

const DeviceHardwareIcon: React.FC<{ type: BiometricDeviceRecord['deviceType']; className?: string }> = ({
  type,
  className = 'w-5 h-5'
}) => {
  if (type === 'mobile') return <Smartphone className={className} />;
  if (type === 'tablet') return <Tablet className={className} />;
  return <Laptop className={className} />;
};

export const PengaturanPerangkatTab: React.FC = () => {
  const {
    cloudUser,
    activeAccountUid,
    biometricDevices,
    localBiometricDeviceUid,
    settings,
    linkGoogleCloudAccount,
    unlinkGoogleCloudAccount,
    registerNewBiometricDevice,
    updateBiometricDevice,
    deleteBiometricDevice
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DeviceFilter>('all');
  const [isWebAuthnSupported, setIsWebAuthnSupported] = useState(true);
  const [isCloudActionLoading, setIsCloudActionLoading] = useState(false);

  // Modal 1: Register Current Device
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [registerError, setRegisterError] = useState('');

  // Modal 2: Edit Label & Notes
  const [editingDevice, setEditingDevice] = useState<BiometricDeviceRecord | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Modal 3: Delete / Revoke Access with 6-Digit PIN
  const [deletingDevice, setDeletingDevice] = useState<BiometricDeviceRecord | null>(null);
  const [deletePin, setDeletePin] = useState('');
  const [deletePinError, setDeletePinError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Track toggling per-device pause/resume
  const [togglingDeviceId, setTogglingDeviceId] = useState<string | null>(null);

  const currentDeviceMeta = useMemo(() => detectCurrentDeviceMeta(), []);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  useEffect(() => {
    isBiometricAvailable().then((supported) => setIsWebAuthnSupported(supported));
  }, []);

  const currentRegisteredDevice = useMemo(
    () => biometricDevices.find((d) => d.id === localBiometricDeviceUid) || null,
    [biometricDevices, localBiometricDeviceUid]
  );

  const activeCount = useMemo(
    () => biometricDevices.filter((d) => d.isActive).length,
    [biometricDevices]
  );

  const pausedCount = useMemo(
    () => biometricDevices.filter((d) => !d.isActive).length,
    [biometricDevices]
  );

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return biometricDevices.filter((d) => {
      if (statusFilter === 'active' && !d.isActive) return false;
      if (statusFilter === 'paused' && d.isActive) return false;
      if (!q) return true;
      return (
        d.label.toLowerCase().includes(q) ||
        d.os.toLowerCase().includes(q) ||
        d.browser.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q) ||
        (d.rpId || '').toLowerCase().includes(q)
      );
    });
  }, [biometricDevices, searchQuery, statusFilter]);

  const handleConnectGoogle = async () => {
    setIsCloudActionLoading(true);
    try {
      await linkGoogleCloudAccount();
    } finally {
      setIsCloudActionLoading(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setIsCloudActionLoading(true);
    try {
      await unlinkGoogleCloudAccount();
    } finally {
      setIsCloudActionLoading(false);
    }
  };

  const openRegisterModal = () => {
    setNewLabel(currentDeviceMeta.suggestedLabel);
    setNewNotes('');
    setRegisterError('');
    setRegisterModalOpen(true);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = newLabel.trim();
    if (!trimmedLabel) {
      setRegisterError('Nama label perangkat wajib diisi.');
      return;
    }

    setIsRegistering(true);
    setRegisterError('');
    try {
      const res = await registerNewBiometricDevice(trimmedLabel, newNotes.trim() || undefined);
      if (res.success) {
        setRegisterModalOpen(false);
        setNewLabel('');
        setNewNotes('');
      } else {
        setRegisterError(res.error || 'Pendaftaran biometrik gagal. Pastikan sensor kunci layar aktif.');
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const openEditModal = (device: BiometricDeviceRecord) => {
    setEditingDevice(device);
    setEditLabel(device.label);
    setEditNotes(device.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice || !editLabel.trim()) return;
    setIsSavingEdit(true);
    try {
      const ok = await updateBiometricDevice(editingDevice.id, {
        label: editLabel.trim(),
        notes: editNotes.trim()
      });
      if (ok) {
        setEditingDevice(null);
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleDeviceStatus = async (device: BiometricDeviceRecord) => {
    setTogglingDeviceId(device.id);
    try {
      await updateBiometricDevice(device.id, { isActive: !device.isActive });
    } finally {
      setTogglingDeviceId(null);
    }
  };

  const openDeleteModal = (device: BiometricDeviceRecord) => {
    setDeletingDevice(device);
    setDeletePin('');
    setDeletePinError('');
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingDevice) return;
    if (deletePin.length !== 6) {
      setDeletePinError('Masukkan lengkap 6-digit PIN Keamanan Admin.');
      return;
    }

    setIsDeleting(true);
    setDeletePinError('');
    try {
      const res = await deleteBiometricDevice(deletingDevice.id, deletePin);
      if (res.success) {
        setDeletingDevice(null);
        setDeletePin('');
      } else {
        setDeletePinError(res.message);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* 1. Cloud Account Identity Header */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              {cloudUser ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5 text-amber-400" />}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  Identitas Cloud Multi-Perangkat
                </h3>
                <span className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  cloudUser ? 'text-emerald-400' : 'text-amber-400'
                }`}>
                  {cloudUser ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Terhubung ke Cloud</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Mode Profil Sekolah</span>
                    </>
                  )}
                </span>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                Setiap perangkat (HP, Tablet, Laptop) yang didaftarkan mendapat UID Biometrik unik di bawah satu akun yang sama sehingga tidak saling menimpa dan tersimpan permanen di cloud.
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 pt-1">
                <span className="text-slate-300 font-medium">
                  {cloudUser ? cloudUser.email : settings.linkedCloudEmail || `Admin: ${settings.adminUsername || 'admin'}`}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono tabular-nums text-slate-400">
                  Account UID: {shortenUid(activeAccountUid)}
                </span>
                {currentHost && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-slate-400 inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-slate-500" />
                      {currentHost}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {cloudUser ? (
              <button
                type="button"
                onClick={handleDisconnectGoogle}
                disabled={isCloudActionLoading}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Putuskan Sesi Cloud</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={isCloudActionLoading}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white border border-slate-700 hover:border-emerald-500/40 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isCloudActionLoading ? 'Menghubungkan...' : 'Hubungkan Akun Google Cloud'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Summary Metrics Strip (Single-Elevation, Hairline Divided) */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-400">Total Perangkat</p>
          <p className="text-2xl font-bold text-white tabular-nums">{biometricDevices.length}</p>
          <p className="text-[11px] text-slate-500">Tersinkron di akun ini</p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-400">Biometrik Aktif</p>
          <p className="text-2xl font-bold text-emerald-400 tabular-nums">{activeCount}</p>
          <p className="text-[11px] text-slate-500">Siap dipakai verifikasi login</p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-400">Sedang Dijeda</p>
          <p className="text-2xl font-bold text-amber-400 tabular-nums">{pausedCount}</p>
          <p className="text-[11px] text-slate-500">Akses dibekukan sementara</p>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <p className="text-xs font-medium text-slate-400">Status Perangkat Ini</p>
          <p className={`text-sm font-bold pt-1 truncate ${
            currentRegisteredDevice
              ? currentRegisteredDevice.isActive
                ? 'text-emerald-400'
                : 'text-amber-400'
              : 'text-slate-300'
          }`}>
            {currentRegisteredDevice
              ? currentRegisteredDevice.isActive
                ? `Terdaftar (${currentRegisteredDevice.label})`
                : `Dijeda (${currentRegisteredDevice.label})`
              : 'Belum Terdaftar'}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            {currentDeviceMeta.os} · {currentDeviceMeta.browser}
          </p>
        </div>
      </section>

      {/* 3. Devices Registry Container */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-5 sm:p-6 border-b border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Daftar Perangkat Biometrik Tersinkron
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Ubah label agar mudah dikenali, jeda sementara, atau cabut akses permanen saat perangkat diganti atau dijual.
              </p>
            </div>

            <button
              type="button"
              onClick={openRegisterModal}
              className="min-h-[42px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Daftarkan Perangkat Ini</span>
            </button>
          </div>

          {!isWebAuthnSupported && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Browser ini belum mendeteksi sensor biometrik lokal atau sedang dibuka di dalam iframe terbatas. Buka aplikasi di Tab Baru browser dengan HTTPS untuk mendaftarkan perangkat.
              </span>
            </div>
          )}

          {/* Search & Segmented Status Filter */}
          {biometricDevices.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari label, OS, browser, atau UID perangkat..."
                  className="w-full min-h-[40px] bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl pl-10 pr-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                />
              </div>

              <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 self-start sm:self-auto">
                {(
                  [
                    { id: 'all', label: `Semua (${biometricDevices.length})` },
                    { id: 'active', label: `Aktif (${activeCount})` },
                    { id: 'paused', label: `Dijeda (${pausedCount})` }
                  ] as { id: DeviceFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      statusFilter === tab.id
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Device List Content */}
        {biometricDevices.length === 0 ? (
          <div className="p-10 sm:p-14 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 text-emerald-400 flex items-center justify-center mx-auto">
              <Fingerprint className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h4 className="text-sm font-bold text-white">Belum Ada Perangkat Biometrik Terdaftar</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Daftarkan HP, Tablet, atau Laptop Anda satu per satu di sini. Setiap perangkat akan menerima UID Biometrik tersendiri yang tersimpan permanen di akun Anda.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={openRegisterModal}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Fingerprint className="w-4 h-4" />
                <span>Daftarkan Perangkat Pertama</span>
              </button>
            </div>
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs text-slate-400">
              Tidak ada perangkat yang cocok dengan pencarian atau filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredDevices.map((device) => {
              const isCurrentDevice = device.id === localBiometricDeviceUid;
              const isDomainMismatch = Boolean(device.rpId && currentHost && device.rpId !== currentHost);
              const isToggling = togglingDeviceId === device.id;

              return (
                <div
                  key={device.id}
                  className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-950/40 transition-colors"
                >
                  {/* Left: Icon + Identity + Unboxed Metadata */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        device.isActive
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                          : 'bg-slate-950 border-slate-800 text-slate-500'
                      }`}
                    >
                      <DeviceHardwareIcon type={device.deviceType} className="w-5 h-5" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      {/* Title & Explicit Status Row */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h4 className="text-sm font-bold text-white truncate max-w-full">
                          {device.label}
                        </h4>

                        {isCurrentDevice && (
                          <span className="text-xs font-semibold text-emerald-400">
                            · Perangkat Ini
                          </span>
                        )}

                        <span className="text-slate-700" aria-hidden="true">|</span>

                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            device.isActive ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {device.isActive ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Aktif</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Dijeda</span>
                            </>
                          )}
                        </span>
                      </div>

                      {/* Unboxed Technical Metadata Line */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                        <span>{device.os}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span>{device.browser}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="font-mono tabular-nums text-slate-400" title={`UID Biometrik: ${device.id}`}>
                          UID: {shortenUid(device.id)}
                        </span>
                        {device.rpId && (
                          <>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="font-mono text-slate-500">{device.rpId}</span>
                          </>
                        )}
                      </div>

                      {/* Timestamps Line */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                        <span>Terdaftar: {formatDateShortId(device.registeredAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Terakhir dipakai: {formatDateTimeId(device.lastUsedAt)}</span>
                      </div>

                      {/* Optional Notes */}
                      {device.notes && (
                        <p className="text-xs text-slate-300 pt-0.5">
                          Catatan: {device.notes}
                        </p>
                      )}

                      {/* Domain Mismatch Advisory */}
                      {isDomainMismatch && (
                        <p className="text-[11px] text-amber-400 flex items-center gap-1.5 pt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Terdaftar pada domain <span className="font-mono">{device.rpId}</span> (berbeda dengan domain saat ini).
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Single-Line Per-Device Actions */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap pl-13 lg:pl-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(device)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      title="Ubah nama label atau catatan perangkat"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Label</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleDeviceStatus(device)}
                      disabled={isToggling}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                        device.isActive
                          ? 'bg-slate-950 hover:bg-amber-500/15 text-slate-300 hover:text-amber-300 border-slate-800 hover:border-amber-500/30'
                          : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      }`}
                      title={device.isActive ? 'Jeda sementara akses biometrik perangkat ini' : 'Aktifkan kembali biometrik perangkat ini'}
                    >
                      {isToggling ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : device.isActive ? (
                        <PauseCircle className="w-3.5 h-3.5" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{device.isActive ? 'Jeda' : 'Aktifkan'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openDeleteModal(device)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      title="Hapus & cabut akses biometrik perangkat ini secara permanen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Akses</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ================= MODAL 1: REGISTER CURRENT DEVICE ================= */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <Fingerprint className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Daftarkan Perangkat Ini</h3>
                  <p className="text-xs text-slate-400">
                    UID biometrik unik akan dibuat otomatis & langsung tersimpan ke cloud
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isRegistering && setRegisterModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              {/* Detected Device Summary */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400 flex items-center justify-center shrink-0">
                  <DeviceHardwareIcon type={currentDeviceMeta.deviceType} className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-white truncate">
                    Perangkat Terdeteksi: {currentDeviceMeta.os} · {currentDeviceMeta.browser}
                  </p>
                  <p className="text-slate-400 font-mono text-[11px] truncate">
                    Domain: {currentHost || 'localhost'}
                  </p>
                </div>
              </div>

              {/* Device Label Input */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Nama Label Perangkat <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newLabel}
                  onChange={(e) => {
                    setNewLabel(e.target.value);
                    if (registerError) setRegisterError('');
                  }}
                  placeholder="Misal: Laptop Kantor, HP Pribadi, Tablet Piket"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  autoFocus
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-slate-500 mr-1">Saran cepat:</span>
                  {LABEL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewLabel(preset)}
                      className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Notes */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Contoh: Dipakai piket pagi di ruang guru"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              {registerError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{registerError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isRegistering}
                  onClick={() => setRegisterModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isRegistering}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4" />
                  <span>{isRegistering ? 'Memindai Sensor...' : 'Rekam Sidik Jari / Kunci Layar'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: EDIT DEVICE LABEL ================= */}
      {editingDevice && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 text-emerald-400 flex items-center justify-center shrink-0">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Edit Label Perangkat</h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums">
                    UID: {shortenUid(editingDevice.id)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingEdit && setEditingDevice(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Nama Label Perangkat <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  placeholder="Contoh: Laptop Kantor"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Catatan Perangkat (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Keterangan lokasi atau penggunaan perangkat"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setEditingDevice(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit || !editLabel.trim()}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
                >
                  {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: DELETE / REVOKE WITH 6-DIGIT PIN ================= */}
      {deletingDevice && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Hapus Akses Biometrik</h3>
                  <p className="text-xs text-slate-400">Verifikasi 6-Digit PIN Keamanan Admin</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeleting && setDeletingDevice(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <p className="text-xs font-bold text-white">{deletingDevice.label}</p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {deletingDevice.os} · {deletingDevice.browser} · UID: {shortenUid(deletingDevice.id)}
                </p>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Akses biometrik dari perangkat ini akan dicabut permanen sehingga tidak dapat lagi digunakan untuk login — aman saat perangkat diganti, dijual, atau hilang. Perangkat lain yang terdaftar tetap berfungsi normal.
              </p>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Masukkan 6-Digit PIN Keamanan Admin:</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  required
                  value={deletePin}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
                    setDeletePin(cleaned);
                    if (deletePinError) setDeletePinError('');
                  }}
                  placeholder="••••••"
                  className="w-full min-h-[44px] bg-slate-950 border border-slate-700 focus:border-rose-500 rounded-xl px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] font-bold text-white focus:outline-none tabular-nums"
                  autoFocus
                />
              </div>

              {deletePinError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{deletePinError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingDevice(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || deletePin.length !== 6}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeleting ? 'Mencabut Akses...' : 'Konfirmasi & Cabut Akses'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
