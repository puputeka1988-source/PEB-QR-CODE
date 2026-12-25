import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RenameHistoryBatch, RenameHistoryItem } from '../../types';
import {
  DEFAULT_RENAME_CLASS_SCOPE,
  RenameFormatPreset,
  appendRenameHistoryEntry,
  loadRenameHistory,
  markRenameHistoryRolledBack,
  suggestFormattedClassName
} from '../../utils/classRenameHelper';
import {
  ArrowRight,
  ArrowRightLeft,
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';

type ModalTab = 'bulk' | 'history';

interface BulkRenameClassesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onHistoryCountChange?: (count: number) => void;
}

export const BulkRenameClassesModal: React.FC<BulkRenameClassesModalProps> = ({
  isOpen,
  onClose,
  onHistoryCountChange
}) => {
  const {
    students,
    classGroups,
    settings,
    previewRenameClass,
    renameClassAcrossApp,
    exportBackupJson,
    showToast
  } = useApp();

  const [activeTab, setActiveTab] = useState<ModalTab>('bulk');
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [historyList, setHistoryList] = useState<RenameHistoryBatch[]>(() => loadRenameHistory());
  const [confirmUndoBatch, setConfirmUndoBatch] = useState<RenameHistoryBatch | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  // Kumpulkan semua nama kelas yang ada (dari Master Rombel & siswa aktif)
  const existingClassNames = useMemo(() => {
    const map = new Map<string, { name: string; activeCount: number }>();
    classGroups.forEach(g => {
      const clean = (g.name || '').trim();
      if (!clean) return;
      map.set(clean, { name: clean, activeCount: 0 });
    });
    students
      .filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus')
      .forEach(s => {
        const clean = (s.class || '').trim();
        if (!clean) return;
        const entry = map.get(clean) || { name: clean, activeCount: 0 };
        entry.activeCount += 1;
        map.set(clean, entry);
      });
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { numeric: true })
    );
  }, [classGroups, students]);

  useEffect(() => {
    if (isOpen) {
      const init: Record<string, string> = {};
      existingClassNames.forEach(c => {
        init[c.name] = c.name;
      });
      setNameDrafts(init);
      setConfirmMerge(false);
      setProgressText('');
      const loaded = loadRenameHistory();
      setHistoryList(loaded);
      onHistoryCountChange?.(loaded.length);
    }
  }, [isOpen, existingClassNames, onHistoryCountChange]);

  // Analisis setiap baris perubahan
  const rowAnalyses = useMemo(() => {
    const changedTargetsLower = new Map<string, number>();
    existingClassNames.forEach(c => {
      const target = (nameDrafts[c.name] ?? c.name).trim();
      if (target && target !== c.name) {
        const key = target.toLowerCase();
        changedTargetsLower.set(key, (changedTargetsLower.get(key) || 0) + 1);
      }
    });

    return existingClassNames.map(c => {
      const rawTarget = nameDrafts[c.name] ?? c.name;
      const trimmedTarget = rawTarget.trim();
      const impact = previewRenameClass(c.name, trimmedTarget, DEFAULT_RENAME_CLASS_SCOPE);
      const isChanged = trimmedTarget !== c.name;
      const duplicateInBatch =
        isChanged && trimmedTarget.length > 0 && (changedTargetsLower.get(trimmedTarget.toLowerCase()) || 0) > 1;
      return {
        oldName: c.name,
        activeCount: c.activeCount,
        targetName: rawTarget,
        trimmedTarget,
        isChanged,
        duplicateInBatch,
        impact
      };
    });
  }, [existingClassNames, nameDrafts, previewRenameClass]);

  const changedRows = useMemo(
    () => rowAnalyses.filter(r => r.isChanged),
    [rowAnalyses]
  );

  const hasMerge = useMemo(
    () => changedRows.some(r => r.impact.isMerge || r.duplicateInBatch),
    [changedRows]
  );

  const hasValidationError = useMemo(
    () => changedRows.some(r => Boolean(r.impact.validationError)),
    [changedRows]
  );

  const totalEstimatedRecords = useMemo(
    () => changedRows.reduce((sum, r) => sum + r.impact.totalAffected, 0),
    [changedRows]
  );

  if (!isOpen) return null;

  const applyFormatPreset = (preset: RenameFormatPreset) => {
    const next: Record<string, string> = {};
    existingClassNames.forEach(c => {
      next[c.name] = suggestFormattedClassName(c.name, preset);
    });
    setNameDrafts(next);
    setConfirmMerge(false);
  };

  const resetAllDrafts = () => {
    const next: Record<string, string> = {};
    existingClassNames.forEach(c => {
      next[c.name] = c.name;
    });
    setNameDrafts(next);
    setConfirmMerge(false);
  };

  const handleExecuteBulk = async () => {
    if (changedRows.length === 0 || hasValidationError) return;
    if (hasMerge && !confirmMerge) {
      showToast('Centang konfirmasi penggabungan kelas terlebih dahulu.', 'warning');
      return;
    }

    setIsExecuting(true);
    const recordedItems: RenameHistoryItem[] = [];
    let successCount = 0;

    try {
      for (let i = 0; i < changedRows.length; i++) {
        const row = changedRows[i];
        setProgressText(`Memproses ${i + 1}/${changedRows.length}: ${row.oldName} → ${row.trimmedTarget}...`);
        const res = await renameClassAcrossApp(
          row.oldName,
          row.trimmedTarget,
          DEFAULT_RENAME_CLASS_SCOPE,
          { skipHistory: true }
        );
        if (res.success && res.totalUpdated > 0) {
          successCount += 1;
          recordedItems.push({
            oldName: res.oldName,
            newName: res.newName,
            isMerge: res.isMerge,
            totalUpdated: res.totalUpdated,
            scope: DEFAULT_RENAME_CLASS_SCOPE
          });
        }
      }

      if (recordedItems.length > 0) {
        const updatedHistory = appendRenameHistoryEntry({
          executedBy: settings?.namaGuru || 'Administrator',
          items: recordedItems
        });
        setHistoryList(updatedHistory);
        onHistoryCountChange?.(updatedHistory.length);
        showToast(`Berhasil merapikan ${successCount} kelas sekaligus.`, 'success');
        setActiveTab('history');
      }
    } finally {
      setIsExecuting(false);
      setProgressText('');
      setConfirmMerge(false);
    }
  };

  const handleConfirmUndo = async () => {
    if (!confirmUndoBatch) return;
    setIsUndoing(true);
    try {
      // Jalankan rollback secara terbalik (urutan belakang ke depan)
      const reversed = [...confirmUndoBatch.items].reverse();
      for (const item of reversed) {
        await renameClassAcrossApp(item.newName, item.oldName, item.scope, { skipHistory: true });
      }
      const nextHistory = markRenameHistoryRolledBack(confirmUndoBatch.id);
      setHistoryList(nextHistory);
      onHistoryCountChange?.(nextHistory.length);
      showToast('Perubahan nama kelas berhasil dikembalikan ke semula.', 'success');
      setConfirmUndoBatch(null);
    } finally {
      setIsUndoing(false);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto scrollbar-thin">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-emerald-400" />
              <span>Rapikan Banyak Kelas Sekaligus & Riwayat Undo</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Seragamkan penamaan seluruh kelas dalam sekali klik, lengkap dengan riwayat pembatalan (rollback) jika terjadi salah ketik.
            </p>
          </div>
          <button
            type="button"
            disabled={isExecuting || isUndoing}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-slate-950 border border-slate-800 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('bulk')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'bulk' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Massal ({existingClassNames.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const loaded = loadRenameHistory();
                setHistoryList(loaded);
                setActiveTab('history');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'history' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Riwayat & Undo ({historyList.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={exportBackupJson}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup JSON</span>
          </button>
        </div>

        {/* === TAB 1: RAPIKAN BANYAK KELAS SEKALIGUS === */}
        {activeTab === 'bulk' && (
          <div className="space-y-4">
            {/* Tombol Saran Format Seragam 1-Klik */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-400 font-bold mr-1">Format Cepat:</span>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => applyFormatPreset('upper-space')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-slate-200 hover:text-emerald-300 font-semibold cursor-pointer"
              >
                Kapital & Spasi
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => applyFormatPreset('roman-space')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-slate-200 hover:text-emerald-300 font-semibold cursor-pointer"
              >
                Romawi (XI A)
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => applyFormatPreset('number-space')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-slate-200 hover:text-emerald-300 font-semibold cursor-pointer"
              >
                Angka (11 A)
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => applyFormatPreset('roman-dash')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-slate-200 hover:text-emerald-300 font-semibold cursor-pointer"
              >
                Romawi-Strip (XI-A)
              </button>
              {changedRows.length > 0 && (
                <button
                  type="button"
                  disabled={isExecuting}
                  onClick={resetAllDrafts}
                  className="ml-auto text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Tabel Nama Lama -> Nama Baru */}
            <div className="overflow-x-auto rounded-2xl border border-slate-800 max-h-80 overflow-y-auto scrollbar-thin">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3">Nama Lama</th>
                    <th className="py-2.5 px-2 w-8 text-center"></th>
                    <th className="py-2.5 px-3">Nama Baru</th>
                    <th className="py-2.5 px-3 w-36">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {rowAnalyses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="text-center py-8 text-slate-500">
                        Belum ada kelas untuk dirapikan.
                      </td>
                    </tr>
                  ) : (
                    rowAnalyses.map(row => (
                      <tr
                        key={row.oldName}
                        className={row.isChanged ? 'bg-emerald-500/5' : ''}
                      >
                        <td className="py-2 px-3">
                          <div className="font-bold text-white">{row.oldName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {row.activeCount} siswa aktif
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center text-slate-600">
                          <ArrowRight className={`w-3.5 h-3.5 mx-auto ${row.isChanged ? 'text-emerald-400' : ''}`} />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            disabled={isExecuting}
                            value={row.targetName}
                            maxLength={50}
                            onChange={(e) => {
                              setNameDrafts(prev => ({ ...prev, [row.oldName]: e.target.value }));
                              setConfirmMerge(false);
                            }}
                            className={`w-full bg-slate-950 border rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none ${
                              row.isChanged
                                ? row.impact.validationError
                                  ? 'border-rose-500 text-rose-300'
                                  : row.impact.isMerge || row.duplicateInBatch
                                    ? 'border-amber-500/60 text-amber-300'
                                    : 'border-emerald-500/60 text-emerald-300'
                                : 'border-slate-800 text-slate-300 focus:border-emerald-500'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3">
                          {!row.isChanged ? (
                            <span className="text-[10px] text-slate-500">Tetap</span>
                          ) : row.impact.validationError ? (
                            <span className="text-[10px] font-bold text-rose-400">
                              {row.impact.validationError}
                            </span>
                          ) : row.impact.isMerge || row.duplicateInBatch ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              <AlertTriangle className="w-3 h-3" /> Gabung
                            </span>
                          ) : row.impact.isCaseOnlyChange ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                              Kapitalisasi ({row.impact.totalAffected})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" /> {row.impact.totalAffected} data
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {hasMerge && changedRows.length > 0 && (
              <div className="bg-amber-950/40 border border-amber-500/45 rounded-2xl p-3.5 text-[11px] text-amber-200 space-y-2">
                <p className="font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Terdapat kelas yang akan digabungkan (Merge)</span>
                </p>
                <p className="text-amber-200/85">
                  Nilai siswa dari dua kelas yang digabung akan disatukan dengan aman tanpa hilang. Namun perlu diperhatikan, penggabungan kelas tidak dapat di-Undo otomatis 1 klik.
                </p>
                <label className="flex items-center gap-2 font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmMerge}
                    onChange={(e) => setConfirmMerge(e.target.checked)}
                    className="rounded accent-amber-400"
                  />
                  <span>Saya mengerti dan setuju menggabungkan kelas tersebut</span>
                </label>
              </div>
            )}

            {progressText && (
              <div className="bg-sky-950/35 border border-sky-500/35 rounded-2xl px-4 py-2.5 text-xs font-bold text-sky-300">
                {progressText}
              </div>
            )}

            {/* Footer Tab Bulk */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
              <div className="text-xs text-slate-400">
                {changedRows.length > 0 ? (
                  <span>
                    <strong className="text-white">{changedRows.length} kelas</strong> akan diperbarui (est.{' '}
                    <strong className="text-emerald-400">{totalEstimatedRecords} data</strong> lintas modul)
                  </span>
                ) : (
                  <span>Ubah nama di kolom kanan atau klik salah satu Format Cepat.</span>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isExecuting}
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={isExecuting || changedRows.length === 0 || hasValidationError || (hasMerge && !confirmMerge)}
                  onClick={handleExecuteBulk}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-45"
                >
                  {isExecuting ? 'Menyinkronkan...' : `Terapkan Semua (${changedRows.length})`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* === TAB 2: RIWAYAT PERUBAHAN & UNDO / ROLLBACK === */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {historyList.length === 0 ? (
              <div className="py-12 px-4 text-center bg-slate-950/50 rounded-2xl border border-slate-800 space-y-2">
                <History className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs font-bold text-slate-300">Belum ada riwayat penggantian nama kelas</p>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Setiap perubahan nama kelas (satuan maupun massal) otomatis tercatat di sini dan dapat dikembalikan (Undo) jika terjadi salah ketik.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto scrollbar-thin pr-1">
                {historyList.map(batch => {
                  const containsMerge = batch.items.some(i => i.isMerge);
                  return (
                    <div
                      key={batch.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        batch.status === 'rolled_back'
                          ? 'bg-slate-950/40 border-slate-800 opacity-70'
                          : 'bg-slate-950/80 border-slate-800'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">
                            {batch.items.length > 1
                              ? `Perapian Massal (${batch.items.length} kelas)`
                              : `${batch.items[0]?.oldName} → ${batch.items[0]?.newName}`}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              batch.status === 'applied'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {batch.status === 'applied' ? 'Aktif' : 'Dikembalikan'}
                          </span>
                          {containsMerge && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Merge
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {formatTimestamp(batch.timestamp)}
                          {batch.executedBy ? ` • oleh ${batch.executedBy}` : ''}
                        </div>
                        {batch.items.length > 1 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {batch.items.map((it, idx) => (
                              <span
                                key={`${it.oldName}-${idx}`}
                                className="text-[10px] font-mono bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-lg text-slate-300"
                              >
                                {it.oldName} → {it.newName}
                              </span>
                            ))}
                          </div>
                        )}
                        {containsMerge && batch.status === 'applied' && (
                          <p className="text-[10px] text-amber-300/80">
                            Mengandung penggabungan kelas — Undo otomatis dinonaktifkan demi keamanan data.
                          </p>
                        )}
                      </div>

                      {batch.status === 'applied' && !containsMerge && (
                        <button
                          type="button"
                          onClick={() => setConfirmUndoBatch(batch)}
                          className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-center shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Kembalikan</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-modal Konfirmasi Undo / Rollback */}
      {confirmUndoBatch && (
        <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Kembalikan Nama Kelas?</h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  <strong>{confirmUndoBatch.items.length} perubahan</strong> akan dikembalikan ke nama kelas semula di seluruh modul terkait (termasuk leger nilai).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isUndoing}
                onClick={() => setConfirmUndoBatch(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isUndoing}
                onClick={handleConfirmUndo}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {isUndoing ? 'Mengembalikan...' : 'Ya, Kembalikan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
