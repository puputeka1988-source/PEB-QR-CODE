import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RenameClassScopeOptions } from '../../types';
import { DEFAULT_RENAME_CLASS_SCOPE } from '../../utils/classRenameHelper';
import { normalizeClassKey } from './rombelUtils';
import {
  ArrowRight,
  ArrowRightLeft,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ShieldCheck,
  X
} from 'lucide-react';

interface RenameClassModalProps {
  isOpen: boolean;
  oldClassName: string;
  suggestedNewName?: string;
  onClose: () => void;
  onSuccess?: (newName: string) => void;
}

export const RenameClassModal: React.FC<RenameClassModalProps> = ({
  isOpen,
  oldClassName,
  suggestedNewName,
  onClose,
  onSuccess
}) => {
  const {
    classGroups,
    previewRenameClass,
    renameClassAcrossApp,
    exportBackupJson
  } = useApp();

  const [newName, setNewName] = useState('');
  const [scope, setScope] = useState<RenameClassScopeOptions>(DEFAULT_RENAME_CLASS_SCOPE);
  const [showScopeOptions, setShowScopeOptions] = useState(false);
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNewName(suggestedNewName !== undefined ? suggestedNewName : oldClassName);
      setScope(DEFAULT_RENAME_CLASS_SCOPE);
      setShowScopeOptions(false);
      setConfirmMerge(false);
      setIsExecuting(false);
    }
  }, [isOpen, oldClassName, suggestedNewName]);

  const impact = useMemo(() => {
    if (!isOpen) return null;
    return previewRenameClass(oldClassName, newName, scope);
  }, [isOpen, oldClassName, newName, scope, previewRenameClass]);

  // Deteksi kemiripan nama (bukan exact merge) dengan rombel lain di Master Rombel
  const similarExisting = useMemo(() => {
    if (!isOpen || !impact || impact.isNoOp || impact.isMerge || impact.isCaseOnlyChange) return null;
    const normNew = normalizeClassKey(newName);
    const normOld = normalizeClassKey(oldClassName);
    if (!normNew || normNew === normOld) return null;
    return classGroups.find(
      g =>
        normalizeClassKey(g.name) === normNew &&
        g.name.trim().toLowerCase() !== oldClassName.trim().toLowerCase() &&
        g.name.trim().toLowerCase() !== newName.trim().toLowerCase()
    ) || null;
  }, [isOpen, impact, newName, oldClassName, classGroups]);

  // Saran cepat perapian spasi / kapitalisasi
  const quickSuggestions = useMemo(() => {
    const clean = (oldClassName || '').trim().replace(/\s+/g, ' ');
    const upper = clean.toUpperCase();
    const withSpace = upper.replace(/^(XII|XI|X|12|11|10)[-_.]+/, '$1 ');
    const candidates = [upper, withSpace];
    return Array.from(new Set(candidates)).filter(
      c => c && c !== oldClassName.trim() && c.length <= 50
    );
  }, [oldClassName]);

  if (!isOpen || !impact) return null;

  const toggleScope = (key: keyof RenameClassScopeOptions) => {
    setScope(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const canSubmit =
    !isExecuting &&
    !impact.validationError &&
    !impact.isNoOp &&
    (!impact.isMerge || confirmMerge);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsExecuting(true);
    try {
      const result = await renameClassAcrossApp(oldClassName, newName, scope);
      if (result.success) {
        onSuccess?.(result.newName);
        onClose();
      }
    } finally {
      setIsExecuting(false);
    }
  };

  const c = impact.counts;

  const impactItems = [
    { label: 'Siswa Aktif', value: c.activeStudents, active: scope.updateStudents },
    { label: 'Siswa Alumni/Mutasi/Keluar', value: c.inactiveStudents, active: scope.updateStudents && scope.includeInactiveStudents },
    { label: 'Riwayat Presensi', value: c.attendance, active: scope.updateAttendance },
    { label: 'Jurnal Mengajar', value: c.journals, active: scope.updateJournals },
    {
      label: c.gradeSheetsToMerge > 0 ? `Leger Nilai (${c.gradeSheetsToMerge} gabung)` : 'Leger Nilai',
      value: c.gradeSheets,
      active: scope.updateGradeSheets
    },
    { label: 'Jadwal Mengajar', value: c.schedules, active: scope.updateSchedules },
    { label: 'Pengumuman Kelas', value: c.announcements, active: scope.updateAnnouncements },
    { label: 'Setting P5 / Kokurikuler', value: c.settingsP5Keys, active: scope.updateSettingsP5 },
    { label: 'Master Rombel', value: c.classGroups, active: scope.updateClassGroups },
    { label: 'Draft Pemetaan Lokal', value: c.localDraftRefs, active: scope.updateLocalDraft }
  ].filter(item => item.value > 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto scrollbar-thin"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-emerald-400" />
              <span>Ganti / Rapikan Nama Kelas</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Mengubah nama kelas secara massal di seluruh modul tanpa menghapus data atau nilai siswa.
            </p>
          </div>
          <button
            type="button"
            disabled={isExecuting}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input Nama Lama -> Nama Baru */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
              Nama Kelas Lama
            </label>
            <div className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-300 truncate">
              {oldClassName}
            </div>
          </div>

          <div className="hidden sm:flex sm:col-span-1 items-center justify-center pb-2.5 text-emerald-400">
            <ArrowRight className="w-4 h-4" />
          </div>

          <div className="sm:col-span-6">
            <label className="block text-[10px] font-bold text-slate-300 uppercase mb-1">
              Nama Kelas Baru *
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setConfirmMerge(false);
              }}
              placeholder="Contoh: X IPA 1 atau XI A"
              maxLength={50}
              autoFocus
              required
              className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs font-bold text-emerald-300 focus:outline-none"
            />
          </div>
        </div>

        {/* Saran Cepat Format */}
        {quickSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 font-semibold">Saran cepat:</span>
            {quickSuggestions.map(sug => (
              <button
                key={sug}
                type="button"
                onClick={() => {
                  setNewName(sug);
                  setConfirmMerge(false);
                }}
                className="px-2.5 py-0.5 rounded-full bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-slate-200 hover:text-emerald-300 font-bold cursor-pointer transition-colors"
              >
                {sug}
              </button>
            ))}
          </div>
        )}

        {/* Pesan Validasi / Status Kapitalisasi / Merge Guard */}
        {impact.validationError && (
          <div className="bg-rose-950/35 border border-rose-500/40 rounded-2xl p-3 flex items-center gap-2 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{impact.validationError}</span>
          </div>
        )}

        {impact.isCaseOnlyChange && !impact.validationError && (
          <div className="bg-sky-950/35 border border-sky-500/35 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-sky-200">
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Terdeteksi <strong>perubahan huruf besar/kecil</strong>. Leger nilai dan seluruh riwayat akan tetap aman dan otomatis disamakan ke <strong>{impact.newName}</strong>.
            </span>
          </div>
        )}

        {similarExisting && (
          <div className="bg-amber-950/30 border border-amber-500/35 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Nama mirip dengan kelas <strong>&ldquo;{similarExisting.name}&rdquo;</strong> yang sudah ada. Pastikan formatnya sudah sesuai agar tidak terpecah menjadi dua kelas berbeda.
            </span>
          </div>
        )}

        {impact.isMerge && !impact.validationError && (
          <div className="bg-amber-950/45 border border-amber-500/50 rounded-2xl p-3.5 space-y-2.5 text-[11px] text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-300">
                  Mode Penggabungan Kelas (Merge) Terdeteksi
                </p>
                <p className="leading-relaxed">
                  Nama <strong>&ldquo;{impact.newName}&rdquo;</strong> sudah digunakan oleh data lain. Jika dilanjutkan, seluruh data dari <strong>&ldquo;{impact.oldName}&rdquo;</strong> akan <strong>digabungkan</strong> secara aman ke <strong>&ldquo;{impact.newName}&rdquo;</strong>{c.gradeSheetsToMerge > 0 ? ` (${c.gradeSheetsToMerge} leger nilai akan digabung tanpa menghapus nilai yang sudah terisi)` : ''}.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 font-bold text-white cursor-pointer pl-6">
              <input
                type="checkbox"
                checked={confirmMerge}
                onChange={(e) => setConfirmMerge(e.target.checked)}
                className="rounded accent-amber-400"
              />
              <span>Saya mengerti dan ingin menggabungkan kedua kelas ini</span>
            </label>
          </div>
        )}

        {/* Pratinjau Dampak Nyata */}
        <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wide flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Pratinjau Dampak Sinkronisasi</span>
            </span>
            <span className="text-xs font-mono font-black text-emerald-400">
              {impact.totalAffected} data
            </span>
          </div>

          {impactItems.length === 0 ? (
            <p className="text-xs text-slate-500">
              Tidak ditemukan data terkait untuk kelas &ldquo;{oldClassName}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {impactItems.map(item => (
                <div
                  key={item.label}
                  className={`p-2.5 rounded-xl border text-[11px] transition-opacity ${
                    item.active
                      ? 'bg-slate-900 border-slate-800 text-slate-200'
                      : 'bg-slate-950 border-slate-800/50 text-slate-500 opacity-55'
                  }`}
                >
                  <div className={`text-sm font-mono font-black ${item.active ? 'text-white' : 'text-slate-500'}`}>
                    {item.value}
                  </div>
                  <div className="text-[10px] leading-tight mt-0.5">{item.label}</div>
                </div>
              ))}
            </div>
          )}

          {/* Toggle Pengaturan Cakupan */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowScopeOptions(prev => !prev)}
              className="text-[11px] font-semibold text-slate-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Atur Cakupan Modul yang Ikut Diubah</span>
              {showScopeOptions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showScopeOptions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2.5 text-[11px] text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateStudents}
                    onChange={() => toggleScope('updateStudents')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Data Siswa Aktif ({c.activeStudents})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!scope.updateStudents}
                    checked={scope.updateStudents && scope.includeInactiveStudents}
                    onChange={() => toggleScope('includeInactiveStudents')}
                    className="rounded accent-emerald-500 disabled:opacity-40"
                  />
                  <span>Ikutkan Lulus/Mutasi/Keluar ({c.inactiveStudents})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateAttendance}
                    onChange={() => toggleScope('updateAttendance')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Riwayat Presensi ({c.attendance})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateJournals}
                    onChange={() => toggleScope('updateJournals')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Jurnal Mengajar ({c.journals})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateGradeSheets}
                    onChange={() => toggleScope('updateGradeSheets')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Leger Nilai ({c.gradeSheets})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateSchedules}
                    onChange={() => toggleScope('updateSchedules')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Jadwal Mengajar ({c.schedules})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateAnnouncements}
                    onChange={() => toggleScope('updateAnnouncements')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Pengumuman Kelas ({c.announcements})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scope.updateSettingsP5}
                    onChange={() => toggleScope('updateSettingsP5')}
                    className="rounded accent-emerald-500"
                  />
                  <span>Setting P5 / Kokurikuler ({c.settingsP5Keys})</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Backup JSON Banner */}
        <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-3 text-[11px] text-emerald-200">
          <span>Disarankan simpan cadangan data JSON sebelum mengganti nama kelas.</span>
          <button
            type="button"
            onClick={exportBackupJson}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup JSON</span>
          </button>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={isExecuting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={`px-5 py-2 rounded-xl text-xs font-black cursor-pointer disabled:opacity-45 transition-all ${
              impact.isMerge
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {isExecuting
              ? 'Menyinkronkan...'
              : impact.isMerge
                ? `Gabungkan ke "${impact.newName}"`
                : 'Terapkan Ganti Nama'}
          </button>
        </div>
      </form>
    </div>
  );
};
