import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PromotionDecisionAction, Student } from '../../types';
import { detectGradeLevel } from './rombelUtils';
import {
  GraduationCap,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  RotateCcw,
  Users,
  ShieldCheck
} from 'lucide-react';

interface KelulusanTrackPanelProps {
  fromAcademicYear: string;
  toAcademicYear: string;
  toSemester: string;
  effectiveDate: string;
  onSuccess: () => void;
}

type GradExceptionMode = 'lulus' | 'tinggal' | 'mutasi';

export const KelulusanTrackPanel: React.FC<KelulusanTrackPanelProps> = ({
  fromAcademicYear,
  toAcademicYear,
  toSemester,
  effectiveDate,
  onSuccess
}) => {
  const { students, classGroups, applyPromotionBatch, exportBackupJson, showToast } = useApp();

  const [showAllClasses, setShowAllClasses] = useState(false);
  const [selectedClasses, setSelectedClasses] = useState<Record<string, boolean>>({});
  const [expandedClass, setExpandedClass] = useState<string | null>(null);
  const [exceptions, setExceptions] = useState<Record<string, GradExceptionMode>>({});
  const [graduationNote, setGraduationNote] = useState(`Lulus T.A. ${fromAcademicYear}`);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  useEffect(() => {
    setGraduationNote(`Lulus T.A. ${fromAcademicYear}`);
  }, [fromAcademicYear]);

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  const sourceClasses = useMemo(() => {
    const classMap = new Map<string, { name: string; grade: string; students: Student[] }>();
    const groupGradeMap = new Map<string, string>();
    classGroups.forEach(g => {
      if (g.gradeLevel) groupGradeMap.set(g.name.trim().toLowerCase(), g.gradeLevel);
    });

    activeStudents.forEach(s => {
      const cls = (s.class || '').trim();
      if (!cls) return;
      const key = cls.toLowerCase();
      const grade = groupGradeMap.get(key) || detectGradeLevel(cls);
      const entry = classMap.get(key) || { name: cls, grade, students: [] };
      entry.students.push(s);
      classMap.set(key, entry);
    });

    return Array.from(classMap.values())
      .filter(c => (showAllClasses ? true : c.grade === '12'))
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  }, [activeStudents, classGroups, showAllClasses]);

  useEffect(() => {
    setSelectedClasses(prev => {
      const next = { ...prev };
      sourceClasses.forEach(c => {
        if (next[c.name] === undefined) next[c.name] = true;
      });
      return next;
    });
  }, [sourceClasses]);

  const activeSelection = useMemo(
    () => sourceClasses.filter(c => selectedClasses[c.name]),
    [sourceClasses, selectedClasses]
  );

  const summary = useMemo(() => {
    let lulus = 0;
    let tinggal = 0;
    let mutasi = 0;

    activeSelection.forEach(c => {
      c.students.forEach(s => {
        const mode = exceptions[s.id] || 'lulus';
        if (mode === 'lulus') lulus += 1;
        else if (mode === 'tinggal') tinggal += 1;
        else mutasi += 1;
      });
    });

    return { totalClasses: activeSelection.length, totalStudents: lulus + tinggal + mutasi, lulus, tinggal, mutasi };
  }, [activeSelection, exceptions]);

  const handleOpenConfirm = () => {
    if (activeSelection.length === 0 || summary.totalStudents === 0) {
      showToast('Pilih minimal 1 kelas untuk proses kelulusan.', 'warning');
      return;
    }
    setIsConfirmOpen(true);
  };

  const handleExecute = async () => {
    setIsExecuting(true);
    try {
      const decisions: Array<{
        studentId: string;
        action: PromotionDecisionAction;
        toClass: string;
        note?: string;
      }> = [];

      activeSelection.forEach(c => {
        c.students.forEach(s => {
          const mode = exceptions[s.id] || 'lulus';
          if (mode === 'lulus') {
            decisions.push({
              studentId: s.id,
              action: 'lulus',
              toClass: c.name,
              note: graduationNote.trim() || `Lulus T.A. ${fromAcademicYear}`
            });
          } else if (mode === 'tinggal') {
            decisions.push({
              studentId: s.id,
              action: 'tinggal',
              toClass: c.name,
              note: `Mengulang di ${c.name}`
            });
          } else {
            decisions.push({
              studentId: s.id,
              action: 'mutasi',
              toClass: c.name,
              note: `Mutasi pada akhir T.A. ${fromAcademicYear}`
            });
          }
        });
      });

      const res = await applyPromotionBatch({
        title: `Kelulusan Kelas 12 (${activeSelection.map(c => c.name).slice(0, 3).join(', ')}${activeSelection.length > 3 ? ', ...' : ''}) — T.A. ${fromAcademicYear}`,
        track: 'kelulusan',
        fromAcademicYear,
        toAcademicYear,
        toSemester,
        effectiveDate,
        decisions,
        updateEffectiveJoinDate: false,
        notes: graduationNote.trim()
      });

      if (res.success) {
        setExceptions({});
        setIsConfirmOpen(false);
        onSuccess();
      }
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h4 className="text-sm font-black text-white flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-indigo-400" />
            <span>Kelulusan Angkatan Kelas 12 → Alumni</span>
          </h4>
          <p className="text-xs text-slate-400">
            Menyimpan siswa kelas 12 sebagai alumni agar tidak menumpuk di presensi tahun ajaran baru, sekaligus menjaga seluruh arsip nilai dan kehadiran mereka tetap utuh.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl cursor-pointer shrink-0 self-start lg:self-center">
          <input
            type="checkbox"
            checked={showAllClasses}
            onChange={(e) => setShowAllClasses(e.target.checked)}
            className="rounded accent-indigo-500"
          />
          <span>Tampilkan juga kelas lain</span>
        </label>
      </div>

      {/* Keterangan Kelulusan */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5">
        <label className="block text-xs font-bold text-slate-300 mb-1.5">
          Keterangan Kelulusan (disimpan ke profil & riwayat alumni)
        </label>
        <input
          type="text"
          value={graduationNote}
          onChange={(e) => setGraduationNote(e.target.value)}
          placeholder="Contoh: Lulus T.A. 2025/2026"
          maxLength={120}
          className="w-full sm:max-w-md bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none"
        />
      </div>

      {sourceClasses.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl py-12 px-6 text-center space-y-2">
          <Users className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-white">Tidak ditemukan kelas 12 aktif saat ini</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Jika sekolah menggunakan penamaan khusus atau Anda ingin meluluskan kelas lain, aktifkan opsi &ldquo;Tampilkan juga kelas lain&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sourceClasses.map(cls => {
            const isChecked = Boolean(selectedClasses[cls.name]);
            const isExpanded = expandedClass === cls.name;
            const excCount = cls.students.filter(s => (exceptions[s.id] || 'lulus') !== 'lulus').length;

            return (
              <div
                key={cls.name}
                className={`bg-slate-900 border rounded-3xl overflow-hidden transition-all ${
                  isChecked ? 'border-indigo-500/40' : 'border-slate-800 opacity-70'
                }`}
              >
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        setSelectedClasses(prev => ({ ...prev, [cls.name]: !prev[cls.name] }))
                      }
                      className="w-4 h-4 rounded accent-indigo-500 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white">{cls.name}</span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {cls.students.length} siswa aktif
                        </span>
                        {excCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {excCount} pengecualian
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-indigo-300/90 mt-0.5">
                        {cls.students.length - excCount} siswa akan ditandai Lulus / Alumni
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedClass(isExpanded ? null : cls.name)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
                  >
                    <span>Pengecualian</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-800 bg-slate-950/60 p-4 space-y-2.5 max-h-80 overflow-y-auto scrollbar-thin">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1">
                      <span>Atur pengecualian hanya untuk siswa yang belum lulus:</span>
                      {excCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExceptions(prev => {
                              const next = { ...prev };
                              cls.students.forEach(s => delete next[s.id]);
                              return next;
                            })
                          }
                          className="text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Semua Lulus</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {cls.students.map(s => {
                        const mode = exceptions[s.id] || 'lulus';
                        return (
                          <div
                            key={s.id}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                              mode === 'lulus'
                                ? 'bg-slate-900 border-slate-800'
                                : 'bg-amber-950/25 border-amber-500/35'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{s.name}</div>
                              <div className="text-[10px] font-mono text-slate-400">{s.nisn}</div>
                            </div>
                            <select
                              value={mode}
                              onChange={(e) =>
                                setExceptions(prev => ({ ...prev, [s.id]: e.target.value as GradExceptionMode }))
                              }
                              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-indigo-500 shrink-0"
                            >
                              <option value="lulus">Lulus / Alumni</option>
                              <option value="tinggal">Tinggal Kelas</option>
                              <option value="mutasi">Mutasi</option>
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sourceClasses.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300 flex items-center flex-wrap gap-2">
            <span className="font-bold text-white">{summary.totalClasses} kelas dipilih</span>
            <span>•</span>
            <span className="text-indigo-400 font-bold">{summary.lulus} Lulus</span>
            {summary.tinggal > 0 && (
              <span className="text-amber-400 font-bold">• {summary.tinggal} Tinggal</span>
            )}
            {summary.mutasi > 0 && (
              <span className="text-rose-400 font-bold">• {summary.mutasi} Mutasi</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenConfirm}
            disabled={summary.totalStudents === 0}
            className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Tinjau & Eksekusi Kelulusan</span>
          </button>
        </div>
      )}

      {isConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="space-y-1 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-400" />
                <span>Konfirmasi Kelulusan Angkatan</span>
              </h3>
              <p className="text-xs text-slate-400">
                <strong className="text-indigo-300">{summary.lulus} siswa</strong> akan berstatus <strong>Lulus / Alumni</strong> per <strong>{effectiveDate}</strong>.
              </p>
            </div>

            <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-3 text-[11px] text-emerald-200">
              <span>Simpan backup JSON sebelum memproses.</span>
              <button
                type="button"
                onClick={exportBackupJson}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-400 leading-relaxed">
              Seluruh arsip nilai dan absensi masa lalu tetap aman dan dapat dilihat kembali melalui filter status <strong>Lulus</strong> di menu Data Siswa.
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setIsConfirmOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleExecute}
                className="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {isExecuting ? 'Memproses...' : `Eksekusi (${summary.totalStudents} Siswa)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
