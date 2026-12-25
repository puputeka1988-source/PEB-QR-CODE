import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { detectGradeLevel, getSuggestedNextAcademicYear } from './rombelUtils';
import { KelulusanTrackPanel } from './KelulusanTrackPanel';
import { OtomatisTrackPanel } from './OtomatisTrackPanel';
import { PemetaanTrackPanel } from './PemetaanTrackPanel';
import {
  GraduationCap,
  Sparkles,
  GitBranch,
  ArrowRight,
  CalendarDays,
  ShieldCheck
} from 'lucide-react';

type TrackKey = 'kelulusan' | 'otomatis' | 'pemetaan';

interface KenaikanKelasTabProps {
  onSuccessNavigateHistory: () => void;
  onOpenMasterRombel: () => void;
  onDraftCountChange?: (count: number) => void;
}

export const KenaikanKelasTab: React.FC<KenaikanKelasTabProps> = ({
  onSuccessNavigateHistory,
  onOpenMasterRombel,
  onDraftCountChange
}) => {
  const { students, classGroups, activeAcademicYear } = useApp();

  const currentYearName = activeAcademicYear?.name || `${new Date().getFullYear() - 1}/${new Date().getFullYear()}`;
  const [activeTrack, setActiveTrack] = useState<TrackKey>('pemetaan');
  const [fromAcademicYear, setFromAcademicYear] = useState(currentYearName);
  const [toAcademicYear, setToAcademicYear] = useState(() => getSuggestedNextAcademicYear(currentYearName));
  const [toSemester, setToSemester] = useState('1 (Ganjil)');
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [updateEffectiveJoinDate, setUpdateEffectiveJoinDate] = useState(true);

  const gradeCounts = useMemo(() => {
    const groupGradeMap = new Map<string, string>();
    classGroups.forEach(g => {
      if (g.gradeLevel) groupGradeMap.set(g.name.trim().toLowerCase(), g.gradeLevel);
    });

    let g10 = 0;
    let g11 = 0;
    let g12 = 0;

    students
      .filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus')
      .forEach(s => {
        const cls = (s.class || '').trim();
        const grade = groupGradeMap.get(cls.toLowerCase()) || detectGradeLevel(cls);
        if (grade === '10') g10 += 1;
        else if (grade === '11') g11 += 1;
        else if (grade === '12') g12 += 1;
      });

    return { g10, g11, g12 };
  }, [students, classGroups]);

  return (
    <div className="space-y-5">
      {/* Parameter Periode Bersama */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-emerald-400" />
              <span>Pengaturan Periode Promosi / Kenaikan Kelas</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Berlaku untuk seluruh jalur di bawah ini. Riwayat presensi kelas lama tetap aman dan tidak akan tertimpa.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl cursor-pointer self-start sm:self-center shrink-0">
            <input
              type="checkbox"
              checked={updateEffectiveJoinDate}
              onChange={(e) => setUpdateEffectiveJoinDate(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <span>Perbarui tanggal masuk kelas baru</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
              Dari Tahun Ajaran
            </label>
            <input
              type="text"
              value={fromAcademicYear}
              onChange={(e) => setFromAcademicYear(e.target.value)}
              placeholder="2025/2026"
              className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
              Ke Tahun Ajaran Baru
            </label>
            <input
              type="text"
              value={toAcademicYear}
              onChange={(e) => setToAcademicYear(e.target.value)}
              placeholder="2026/2027"
              className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-emerald-300 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
              Semester Tujuan
            </label>
            <select
              value={toSemester}
              onChange={(e) => setToSemester(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none"
            >
              <option value="1 (Ganjil)">1 (Ganjil)</option>
              <option value="2 (Genap)">2 (Genap)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
              Tanggal Efektif
            </label>
            <input
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Panduan Urutan Eksekusi Aman (Clickable) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-white shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Urutan Eksekusi Aman:</span>
        </div>
        <div className="flex items-center flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTrack('kelulusan')}
            className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
              activeTrack === 'kelulusan'
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/45'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-indigo-300'
            }`}
          >
            1. Luluskan Kelas 12 ({gradeCounts.g12})
          </button>
          <ArrowRight className="w-3.5 h-3.5 text-slate-600 hidden sm:block" />
          <button
            type="button"
            onClick={() => setActiveTrack('otomatis')}
            className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
              activeTrack === 'otomatis'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/45'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-sky-300'
            }`}
          >
            2. Naik Otomatis 11 → 12 ({gradeCounts.g11})
          </button>
          <ArrowRight className="w-3.5 h-3.5 text-slate-600 hidden sm:block" />
          <button
            type="button"
            onClick={() => setActiveTrack('pemetaan')}
            className={`px-3 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
              activeTrack === 'pemetaan'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-emerald-300'
            }`}
          >
            3. Pemetaan 10 → 11 ({gradeCounts.g10})
          </button>
        </div>
      </div>

      {/* Tab Switcher 3 Jalur */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setActiveTrack('kelulusan')}
          className={`p-4 rounded-3xl border text-left transition-all cursor-pointer space-y-1.5 ${
            activeTrack === 'kelulusan'
              ? 'bg-indigo-500/15 border-indigo-500/50 shadow-lg shadow-indigo-500/10'
              : 'bg-slate-900 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-indigo-300">
              <GraduationCap className="w-4 h-4" />
              <span>Jalur Kelulusan</span>
            </span>
            <span className="text-xs font-mono font-black text-white bg-slate-950 px-2 py-0.5 rounded-full border border-slate-800">
              {gradeCounts.g12}
            </span>
          </div>
          <div className="text-sm font-black text-white">Kelas 12 → Alumni</div>
          <p className="text-[11px] text-slate-400">Simpan angkatan akhir tanpa bercampur</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTrack('otomatis')}
          className={`p-4 rounded-3xl border text-left transition-all cursor-pointer space-y-1.5 ${
            activeTrack === 'otomatis'
              ? 'bg-sky-500/15 border-sky-500/50 shadow-lg shadow-sky-500/10'
              : 'bg-slate-900 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-sky-300">
              <Sparkles className="w-4 h-4" />
              <span>Jalur Otomatis 1-ke-1</span>
            </span>
            <span className="text-xs font-mono font-black text-white bg-slate-950 px-2 py-0.5 rounded-full border border-slate-800">
              {gradeCounts.g11}
            </span>
          </div>
          <div className="text-sm font-black text-white">Kelas 11 → Kelas 12</div>
          <p className="text-[11px] text-slate-400">Lanjut langsung tanpa ceklist ulang</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTrack('pemetaan')}
          className={`p-4 rounded-3xl border text-left transition-all cursor-pointer space-y-1.5 ${
            activeTrack === 'pemetaan'
              ? 'bg-emerald-500/15 border-emerald-500/50 shadow-lg shadow-emerald-500/10'
              : 'bg-slate-900 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-emerald-300">
              <GitBranch className="w-4 h-4" />
              <span>Jalur Pemetaan Bebas</span>
            </span>
            <span className="text-xs font-mono font-black text-white bg-slate-950 px-2 py-0.5 rounded-full border border-slate-800">
              {gradeCounts.g10}
            </span>
          </div>
          <div className="text-sm font-black text-white">Kelas 10 → Kelas 11</div>
          <p className="text-[11px] text-slate-400">3 mode cerdas + simpan Draft aman</p>
        </button>
      </div>

      {/* Konten Panel Jalur Aktif */}
      {activeTrack === 'kelulusan' && (
        <KelulusanTrackPanel
          fromAcademicYear={fromAcademicYear}
          toAcademicYear={toAcademicYear}
          toSemester={toSemester}
          effectiveDate={effectiveDate}
          onSuccess={onSuccessNavigateHistory}
        />
      )}

      {activeTrack === 'otomatis' && (
        <OtomatisTrackPanel
          fromAcademicYear={fromAcademicYear}
          toAcademicYear={toAcademicYear}
          toSemester={toSemester}
          effectiveDate={effectiveDate}
          updateEffectiveJoinDate={updateEffectiveJoinDate}
          onSuccess={onSuccessNavigateHistory}
        />
      )}

      {activeTrack === 'pemetaan' && (
        <PemetaanTrackPanel
          fromAcademicYear={fromAcademicYear}
          toAcademicYear={toAcademicYear}
          toSemester={toSemester}
          effectiveDate={effectiveDate}
          updateEffectiveJoinDate={updateEffectiveJoinDate}
          onSuccess={onSuccessNavigateHistory}
          onOpenMasterRombel={onOpenMasterRombel}
          onDraftCountChange={onDraftCountChange}
        />
      )}
    </div>
  );
};
