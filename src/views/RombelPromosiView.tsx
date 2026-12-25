import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { SubNavHeader } from '../components/layout/SubNavHeader';
import { MasterRombelTab } from './rombel/MasterRombelTab';
import { KenaikanKelasTab } from './rombel/KenaikanKelasTab';
import { LaporanRombelTab } from './rombel/LaporanRombelTab';
import { PROMOTION_DRAFT_STORAGE_KEY } from './rombel/PemetaanTrackPanel';
import { normalizeClassKey } from './rombel/rombelUtils';
import { PromotionBatch } from '../types';
import {
  Layers,
  History,
  ShieldCheck,
  Users,
  GraduationCap,
  RotateCcw,
  CalendarDays,
  AlertTriangle,
  ArrowRight
} from 'lucide-react';

const TRACK_LABELS: Record<PromotionBatch['track'], string> = {
  pemetaan: 'Pemetaan Lintas Kelas (X → XI)',
  otomatis: 'Naik Otomatis (XI → XII)',
  kelulusan: 'Kelulusan / Alumni (XII)',
  'pindah-satuan': 'Pindah Kelas Satuan'
};

export const RombelPromosiView: React.FC = () => {
  const {
    students,
    classGroups,
    promotionBatches,
    teachingSchedules,
    activeAcademicYear,
    setActiveTab,
    getActiveSubTab,
    setActiveSubTab,
    rollbackPromotionBatch
  } = useApp();

  const activeSubTab = getActiveSubTab('Rombel & Promosi') || 'master-rombel';
  const [confirmRollbackBatch, setConfirmRollbackBatch] = useState<PromotionBatch | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [draftCount, setDraftCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(PROMOTION_DRAFT_STORAGE_KEY);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? Object.keys(parsed).length : 0;
    } catch {
      return 0;
    }
  });

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  const graduatedStudents = useMemo(
    () => students.filter(s => s.status === 'Lulus'),
    [students]
  );

  // Gabungkan statistik kelas dari siswa aktif dan metadata Master Rombel (jika sudah ada)
  const detectedClasses = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        total: number;
        male: number;
        female: number;
        quota?: number;
        gradeLevel?: string;
        specializationLabel?: string;
        isRegistered: boolean;
      }
    >();

    classGroups
      .filter(g => !g.isArchived)
      .forEach(g => {
        const key = g.name.trim().toLowerCase();
        map.set(key, {
          name: g.name,
          total: 0,
          male: 0,
          female: 0,
          quota: g.quota,
          gradeLevel: g.gradeLevel,
          specializationLabel: g.specializationLabel,
          isRegistered: true
        });
      });

    activeStudents.forEach(s => {
      const cls = (s.class || '').trim();
      if (!cls) return;
      const key = cls.toLowerCase();
      const existing = map.get(key) || {
        name: cls,
        total: 0,
        male: 0,
        female: 0,
        isRegistered: false
      };
      existing.total += 1;
      if (s.gender === 'P') existing.female += 1;
      else existing.male += 1;
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { numeric: true })
    );
  }, [activeStudents, classGroups]);

  const totalRegisteredGroups = useMemo(
    () => classGroups.filter(g => !g.isArchived).length,
    [classGroups]
  );

  const totalActiveBatches = useMemo(
    () => promotionBatches.filter(b => b.status === 'committed').length,
    [promotionBatches]
  );

  const outdatedScheduleCount = useMemo(() => {
    const activeKeys = new Set(activeStudents.map(s => normalizeClassKey(s.class || '')));
    const schClasses = Array.from(new Set<string>(teachingSchedules.map(s => (s.kelas || '').trim()).filter(Boolean)));
    return schClasses.filter(cls => !activeKeys.has(normalizeClassKey(cls))).length;
  }, [activeStudents, teachingSchedules]);

  const handleConfirmRollback = async () => {
    if (!confirmRollbackBatch) return;
    setIsRollingBack(true);
    try {
      await rollbackPromotionBatch(confirmRollbackBatch.id);
    } finally {
      setIsRollingBack(false);
      setConfirmRollbackBatch(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <SubNavHeader
        currentTab="Rombel & Promosi"
        activeSubTab={activeSubTab}
        onSelectSubTab={(id) => setActiveSubTab('Rombel & Promosi', id)}
        badgeCounts={{
          'master-rombel': `${detectedClasses.length} Rombel`,
          'kenaikan-kelas': draftCount > 0 ? `Draft (${draftCount})` : '3 Jalur',
          'riwayat-promosi': promotionBatches.length,
          'laporan-rombel': detectedClasses.length
        }}
        extraActions={
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Arsip Historis Aman</span>
          </div>
        }
      />

      {/* Ringkasan KPI Rombel & Promosi */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase">Total Rombel Aktif</span>
            <Layers className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-white mt-1">{detectedClasses.length}</p>
          <p className="text-[10px] text-slate-500 mt-1 truncate">
            {totalRegisteredGroups > 0
              ? `${totalRegisteredGroups} terdaftar di Master Rombel`
              : 'Terdeteksi otomatis dari data siswa'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase">Siswa Aktif</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-black text-sky-400 mt-1">{activeStudents.length}</p>
          <p className="text-[10px] text-slate-500 mt-1 truncate">
            {activeAcademicYear
              ? `T.A. ${activeAcademicYear.name} • Sem ${activeAcademicYear.semester}`
              : 'Periode aktif belum ditentukan'}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase">Lulus / Alumni</span>
            <GraduationCap className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-indigo-400 mt-1">{graduatedStudents.length}</p>
          <p className="text-[10px] text-slate-500 mt-1 truncate">
            Arsip siswa lulus tetap utuh
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase">Batch Promosi</span>
            <History className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-black text-amber-400 mt-1">{totalActiveBatches}</p>
          <p className="text-[10px] text-slate-500 mt-1 truncate">
            {promotionBatches.length > 0
              ? `Total ${promotionBatches.length} riwayat (termasuk rollback)`
              : 'Belum ada eksekusi promosi'}
          </p>
        </div>
      </div>

      {/* Pengingat Operasional Ringkas Pasca Promosi */}
      {totalActiveBatches > 0 && outdatedScheduleCount > 0 && (
        <div className="bg-amber-950/30 border border-amber-500/35 rounded-2xl p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-200">
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Terdapat <strong>{outdatedScheduleCount} kelas</strong> di Jadwal Mengajar yang sudah tidak memiliki siswa aktif pasca promosi. Perbarui jadwal atau cetak ulang kartu QR bila perlu.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setActiveTab('Jadwal Mengajar')}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-amber-200 font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>Jadwal</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Kartu QR')}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold cursor-pointer"
            >
              Kartu QR
            </button>
          </div>
        </div>
      )}

      {/* Konten Submenu */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeSubTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-5"
        >
          {/* SUBMENU 1: MASTER ROMBEL & PEMINATAN (TAHAP 2 AKTIF) */}
          {activeSubTab === 'master-rombel' && <MasterRombelTab />}

          {/* SUBMENU 2: KENAIKAN & PEMETAAN KELAS (TAHAP 3 AKTIF) */}
          {activeSubTab === 'kenaikan-kelas' && (
            <KenaikanKelasTab
              onSuccessNavigateHistory={() => setActiveSubTab('Rombel & Promosi', 'riwayat-promosi')}
              onOpenMasterRombel={() => setActiveSubTab('Rombel & Promosi', 'master-rombel')}
              onDraftCountChange={setDraftCount}
            />
          )}

          {/* SUBMENU 3: RIWAYAT PROMOSI & MUTASI */}
          {activeSubTab === 'riwayat-promosi' && (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
              <div className="border-b border-slate-800 pb-3.5">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-400" />
                  <span>Riwayat Batch Promosi & Rollback</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Setiap eksekusi kenaikan kelas tercatat lengkap dan dapat dibatalkan (rollback) secara aman tanpa menghapus presensi masa lalu.
                </p>
              </div>

              {promotionBatches.length === 0 ? (
                <div className="py-12 px-4 text-center bg-slate-950/50 rounded-2xl border border-slate-800/80 space-y-2">
                  <History className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-xs font-bold text-slate-300">Belum ada riwayat batch promosi</p>
                  <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                    Setelah proses kenaikan kelas dijalankan di submenu <strong>Kenaikan & Pemetaan</strong>, setiap batch akan tercatat di sini beserta tombol pembatalan jika ada revisi SK.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {promotionBatches.map(batch => (
                    <div
                      key={batch.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        batch.status === 'rolled_back'
                          ? 'bg-slate-950/40 border-slate-800 opacity-75'
                          : 'bg-slate-950/80 border-slate-800'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white truncate">{batch.title}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              batch.status === 'committed'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {batch.status === 'committed' ? 'Aktif' : 'Dibatalkan'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                          <span>{TRACK_LABELS[batch.track]}</span>
                          <span>•</span>
                          <span>
                            {batch.fromAcademicYear} → {batch.toAcademicYear}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="w-3 h-3" />
                            {batch.effectiveDate}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {batch.totalAffected} siswa diproses (Naik: {batch.summaryCounts.naik}, Tinggal: {batch.summaryCounts.tinggal}, Lulus: {batch.summaryCounts.lulus}, Lainnya: {batch.summaryCounts.lainnya + batch.summaryCounts.pindah})
                        </p>
                      </div>

                      {batch.status === 'committed' && (
                        <button
                          type="button"
                          onClick={() => setConfirmRollbackBatch(batch)}
                          className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-center shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Batalkan Batch</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUBMENU 4: LAPORAN & SK ROMBEL (TAHAP 4 AKTIF) */}
          {activeSubTab === 'laporan-rombel' && <LaporanRombelTab />}
        </motion.div>
      </AnimatePresence>

      {/* Modal Konfirmasi Rollback Batch */}
      {confirmRollbackBatch && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Batalkan Batch Promosi?</h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  <strong>{confirmRollbackBatch.totalAffected} siswa</strong> pada batch{' '}
                  <strong className="text-white">{confirmRollbackBatch.title}</strong> akan dikembalikan ke kelas & status semula.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isRollingBack}
                onClick={() => setConfirmRollbackBatch(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isRollingBack}
                onClick={handleConfirmRollback}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isRollingBack ? 'Memulihkan...' : 'Ya, Batalkan Batch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
