import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PromotionDecisionAction, Student } from '../../types';
import { detectGradeLevel, suggestNextGradeClassName } from './rombelUtils';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Download,
  RotateCcw,
  Users,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

interface OtomatisTrackPanelProps {
  fromAcademicYear: string;
  toAcademicYear: string;
  toSemester: string;
  effectiveDate: string;
  updateEffectiveJoinDate: boolean;
  onSuccess: () => void;
}

type ExceptionMode = 'naik' | 'tinggal' | 'mutasi' | 'keluar';

export const OtomatisTrackPanel: React.FC<OtomatisTrackPanelProps> = ({
  fromAcademicYear,
  toAcademicYear,
  toSemester,
  effectiveDate,
  updateEffectiveJoinDate,
  onSuccess
}) => {
  const {
    students,
    classGroups,
    applyPromotionBatch,
    exportBackupJson,
    showToast
  } = useApp();

  const [showAllClasses, setShowAllClasses] = useState(false);
  const [selectedSourceClasses, setSelectedSourceClasses] = useState<Record<string, boolean>>({});
  const [targetNameMap, setTargetNameMap] = useState<Record<string, string>>({});
  const [expandedClass, setExpandedClass] = useState<string | null>(null);
  const [exceptions, setExceptions] = useState<Record<string, ExceptionMode>>({});
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  // Kumpulkan rombel asal (default: Kelas 11)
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
      .filter(c => (showAllClasses ? c.grade !== '12' : c.grade === '11'))
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  }, [activeStudents, classGroups, showAllClasses]);

  // Sinkronkan pilihan default & saran nama kelas tujuan
  useEffect(() => {
    setSelectedSourceClasses(prev => {
      const next = { ...prev };
      sourceClasses.forEach(c => {
        if (next[c.name] === undefined) next[c.name] = true;
      });
      return next;
    });
    setTargetNameMap(prev => {
      const next = { ...prev };
      sourceClasses.forEach(c => {
        if (!next[c.name]) next[c.name] = suggestNextGradeClassName(c.name);
      });
      return next;
    });
  }, [sourceClasses]);

  const activeSelection = useMemo(
    () => sourceClasses.filter(c => selectedSourceClasses[c.name]),
    [sourceClasses, selectedSourceClasses]
  );

  const summary = useMemo(() => {
    let naik = 0;
    let tinggal = 0;
    let mutasi = 0;
    let keluar = 0;

    activeSelection.forEach(c => {
      c.students.forEach(s => {
        const mode = exceptions[s.id] || 'naik';
        if (mode === 'naik') naik += 1;
        else if (mode === 'tinggal') tinggal += 1;
        else if (mode === 'mutasi') mutasi += 1;
        else keluar += 1;
      });
    });

    return {
      totalClasses: activeSelection.length,
      totalStudents: naik + tinggal + mutasi + keluar,
      naik,
      tinggal,
      mutasi,
      keluar
    };
  }, [activeSelection, exceptions]);

  // Peringatan jika ada nama kelas tujuan yang sudah terisi siswa aktif (mis. kelas 12 belum diluluskan)
  const targetCollisions = useMemo(() => {
    const activeClassSet = new Set(activeStudents.map(s => (s.class || '').trim().toLowerCase()));
    const sourceSet = new Set(activeSelection.map(c => c.name.trim().toLowerCase()));
    const collisions: string[] = [];

    activeSelection.forEach(c => {
      const target = (targetNameMap[c.name] || '').trim().toLowerCase();
      if (target && !sourceSet.has(target) && activeClassSet.has(target)) {
        collisions.push(targetNameMap[c.name].trim());
      }
    });
    return Array.from(new Set(collisions));
  }, [activeSelection, targetNameMap, activeStudents]);

  const handleOpenConfirm = () => {
    if (activeSelection.length === 0) {
      showToast('Pilih minimal 1 kelas asal untuk dinaikkan.', 'warning');
      return;
    }
    const emptyTarget = activeSelection.find(c => !(targetNameMap[c.name] || '').trim());
    if (emptyTarget) {
      showToast(`Nama kelas tujuan untuk "${emptyTarget.name}" belum diisi.`, 'error');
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
        const targetName = (targetNameMap[c.name] || c.name).trim();
        c.students.forEach(s => {
          const mode = exceptions[s.id] || 'naik';
          if (mode === 'naik') {
            decisions.push({
              studentId: s.id,
              action: 'naik',
              toClass: targetName
            });
          } else if (mode === 'tinggal') {
            decisions.push({
              studentId: s.id,
              action: 'tinggal',
              toClass: c.name,
              note: `Tinggal kelas di ${c.name}`
            });
          } else if (mode === 'mutasi') {
            decisions.push({
              studentId: s.id,
              action: 'mutasi',
              toClass: c.name,
              note: `Mutasi saat kenaikan kelas T.A. ${toAcademicYear}`
            });
          } else {
            decisions.push({
              studentId: s.id,
              action: 'keluar',
              toClass: c.name,
              note: `Keluar saat kenaikan kelas T.A. ${toAcademicYear}`
            });
          }
        });
      });

      const res = await applyPromotionBatch({
        title: `Naik Otomatis (${activeSelection.map(c => c.name).slice(0, 3).join(', ')}${activeSelection.length > 3 ? ', ...' : ''}) → T.A. ${toAcademicYear}`,
        track: 'otomatis',
        fromAcademicYear,
        toAcademicYear,
        toSemester,
        effectiveDate,
        decisions,
        updateEffectiveJoinDate,
        notes: `Promosi lanjut langsung 1-ke-1 (${summary.naik} naik, ${summary.tinggal} tinggal, ${summary.mutasi + summary.keluar} mutasi/keluar)`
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
      {/* Header Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h4 className="text-sm font-black text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span>Naik Langsung / Otomatis 1-ke-1 (Kelas 11 → Kelas 12)</span>
          </h4>
          <p className="text-xs text-slate-400">
            Seluruh siswa aktif pada kelas terpilih otomatis lanjut ke kelas berikutnya tanpa perlu ceklist ulang. Cukup atur pengecualian jika ada siswa yang tinggal kelas atau mutasi.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl cursor-pointer shrink-0 self-start sm:self-center">
          <input
            type="checkbox"
            checked={showAllClasses}
            onChange={(e) => setShowAllClasses(e.target.checked)}
            className="rounded accent-sky-500"
          />
          <span>Tampilkan juga kelas lain</span>
        </label>
      </div>

      {/* Peringatan Benturan Nama Kelas */}
      {targetCollisions.length > 0 && (
        <div className="bg-amber-950/35 border border-amber-500/40 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-300">
              Terdeteksi kelas tujuan yang saat ini masih berisi siswa aktif: {targetCollisions.join(', ')}
            </p>
            <p className="text-amber-200/80">
              Disarankan menjalankan <strong>Jalur 3 (Luluskan Kelas 12)</strong> terlebih dahulu agar angkatan lama tidak bercampur dengan angkatan kelas 12 baru.
            </p>
          </div>
        </div>
      )}

      {/* Daftar Pasangan Kelas 1-ke-1 */}
      {sourceClasses.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl py-12 px-6 text-center space-y-2">
          <Users className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-white">Tidak ditemukan kelas 11 aktif saat ini</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Pastikan data siswa kelas 11 berstatus Aktif, atau aktifkan opsi &ldquo;Tampilkan juga kelas lain&rdquo; di kanan atas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sourceClasses.map(cls => {
            const isChecked = Boolean(selectedSourceClasses[cls.name]);
            const isExpanded = expandedClass === cls.name;
            const exceptionCount = cls.students.filter(s => (exceptions[s.id] || 'naik') !== 'naik').length;
            const maleCount = cls.students.filter(s => s.gender !== 'P').length;
            const femaleCount = cls.students.length - maleCount;

            return (
              <div
                key={cls.name}
                className={`bg-slate-900 border rounded-3xl overflow-hidden transition-all ${
                  isChecked ? 'border-sky-500/40' : 'border-slate-800 opacity-70'
                }`}
              >
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        setSelectedSourceClasses(prev => ({ ...prev, [cls.name]: !prev[cls.name] }))
                      }
                      className="w-4 h-4 rounded accent-sky-500 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white">{cls.name}</span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {cls.students.length} siswa (L:{maleCount} / P:{femaleCount})
                        </span>
                        {exceptionCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {exceptionCount} pengecualian
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {cls.students.length - exceptionCount} siswa akan naik otomatis ke kelas tujuan
                      </p>
                    </div>
                  </div>

                  {/* Input Nama Kelas Tujuan (Editable Bebas) */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <ArrowRight className="w-4 h-4 text-sky-400 shrink-0 hidden sm:block" />
                    <div className="flex-1 sm:flex-none">
                      <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5 sm:hidden">
                        Kelas Tujuan Baru
                      </label>
                      <input
                        type="text"
                        value={targetNameMap[cls.name] || ''}
                        onChange={(e) =>
                          setTargetNameMap(prev => ({ ...prev, [cls.name]: e.target.value }))
                        }
                        placeholder="Contoh: XII A"
                        maxLength={50}
                        className="w-full sm:w-44 bg-slate-950 border border-slate-700 focus:border-sky-500 rounded-xl px-3 py-2 text-xs font-bold text-sky-300 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedClass(isExpanded ? null : cls.name)}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <span>Pengecualian</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Drawer Daftar Siswa untuk Pengecualian */}
                {isExpanded && (
                  <div className="border-t border-slate-800 bg-slate-950/60 p-4 space-y-2.5 max-h-80 overflow-y-auto scrollbar-thin">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1">
                      <span>Ubah status hanya untuk siswa yang TIDAK naik langsung:</span>
                      {exceptionCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExceptions(prev => {
                              const next = { ...prev };
                              cls.students.forEach(s => delete next[s.id]);
                              return next;
                            })
                          }
                          className="text-sky-400 hover:text-sky-300 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Semua Naik</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {cls.students.map(s => {
                        const mode = exceptions[s.id] || 'naik';
                        return (
                          <div
                            key={s.id}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                              mode === 'naik'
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
                              onChange={(e) => {
                                const val = e.target.value as ExceptionMode;
                                setExceptions(prev => ({ ...prev, [s.id]: val }));
                              }}
                              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-sky-500 shrink-0"
                            >
                              <option value="naik">Naik → {targetNameMap[cls.name] || '?'}</option>
                              <option value="tinggal">Tinggal Kelas</option>
                              <option value="mutasi">Mutasi</option>
                              <option value="keluar">Keluar / DO</option>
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

      {/* Footer Eksekusi */}
      {sourceClasses.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300 flex items-center flex-wrap gap-2">
            <span className="font-bold text-white">{summary.totalClasses} kelas dipilih</span>
            <span>•</span>
            <span className="text-sky-400 font-bold">{summary.naik} Naik</span>
            {summary.tinggal > 0 && (
              <span className="text-amber-400 font-bold">• {summary.tinggal} Tinggal</span>
            )}
            {summary.mutasi + summary.keluar > 0 && (
              <span className="text-rose-400 font-bold">• {summary.mutasi + summary.keluar} Mutasi/Keluar</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenConfirm}
            disabled={summary.totalStudents === 0}
            className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Tinjau & Eksekusi Naik Otomatis</span>
          </button>
        </div>
      )}

      {/* Modal Konfirmasi Eksekusi */}
      {isConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="space-y-1 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-sky-400" />
                <span>Konfirmasi Eksekusi Naik Otomatis</span>
              </h3>
              <p className="text-xs text-slate-400">
                Periode: <strong className="text-white">{fromAcademicYear}</strong> →{' '}
                <strong className="text-sky-300">{toAcademicYear} ({toSemester})</strong> • Efektif:{' '}
                <strong className="text-white">{effectiveDate}</strong>
              </p>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2 max-h-52 overflow-y-auto scrollbar-thin">
              {activeSelection.map(c => {
                const exc = c.students.filter(s => (exceptions[s.id] || 'naik') !== 'naik').length;
                return (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">{c.name}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-600" />
                    <span className="font-bold text-sky-300">{targetNameMap[c.name]}</span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {c.students.length - exc} naik{exc > 0 ? `, ${exc} kec.` : ''}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-3 text-[11px] text-emerald-200">
              <span>Disarankan unduh cadangan data JSON sebelum eksekusi.</span>
              <button
                type="button"
                onClick={exportBackupJson}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup JSON</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-400 leading-relaxed">
              Riwayat presensi dan nilai kelas lama <strong className="text-emerald-300">tidak akan tertimpa</strong>. Seluruh proses juga dapat dibatalkan (rollback) dari submenu <strong>Riwayat Promosi</strong>.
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
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-60"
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
