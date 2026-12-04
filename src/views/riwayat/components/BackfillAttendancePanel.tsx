import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../../../context/AppContext';
import { AttendanceStatus } from '../../../types';
import {
  analyzeStudentMeetings,
  MEETING_SITUATION_META,
  isSpecialSituation,
  normalizeDefaultJamMasuk
} from '../../../utils/meetingDetector';
import { cleanDateFormat, formatIndonesianDayAndDate } from '../../../utils/formatters';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  BookOpen,
  Users,
  Save,
  Sparkles,
  CheckSquare,
  Square,
  Plus,
  AlertCircle,
  Info,
  RotateCcw,
  Eye,
  EyeOff,
  CalendarDays,
  Search,
  Check
} from 'lucide-react';

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'Hadir',
    short: 'H',
    label: 'Hadir',
    activeClass: 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm shadow-emerald-500/30'
  },
  {
    value: 'Terlambat',
    short: 'T',
    label: 'Telat',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm shadow-amber-500/30'
  },
  {
    value: 'Sakit',
    short: 'S',
    label: 'Sakit',
    activeClass: 'bg-purple-500 text-white border-purple-400 shadow-sm shadow-purple-500/30'
  },
  {
    value: 'Izin',
    short: 'I',
    label: 'Izin',
    activeClass: 'bg-sky-500 text-slate-950 border-sky-400 shadow-sm shadow-sky-500/30'
  },
  {
    value: 'Alpa',
    short: 'A',
    label: 'Alpa',
    activeClass: 'bg-rose-500 text-white border-rose-400 shadow-sm shadow-rose-500/30'
  }
];

export const BackfillAttendancePanel: React.FC = () => {
  const {
    students,
    attendance,
    journals,
    academicYears,
    activeAcademicYear,
    settings,
    backfillStudentAttendance,
    backfillTargetStudentId,
    setBackfillTargetStudentId,
    showToast
  } = useApp();

  const panelRef = useRef<HTMLDivElement>(null);

  const [selectedClass, setSelectedClass] = useState<string>('SEMUA');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>('SEMUA');

  // Pilihan tanggal, status per tanggal, dan catatan per tanggal
  const [selectedDates, setSelectedDates] = useState<Record<string, boolean>>({});
  const [statusByDate, setStatusByDate] = useState<Record<string, AttendanceStatus>>({});
  const [noteByDate, setNoteByDate] = useState<Record<string, string>>({});

  // Opsi tampilan & konfigurasi input massal
  const [showRecordedMeetings, setShowRecordedMeetings] = useState<boolean>(false);
  const [showPreJoinMeetings, setShowPreJoinMeetings] = useState<boolean>(false);
  const [showNonKbmMeetings, setShowNonKbmMeetings] = useState<boolean>(false);
  const [extraManualDates, setExtraManualDates] = useState<string[]>([]);
  const [manualDateInput, setManualDateInput] = useState<string>('');

  const [defaultTime, setDefaultTime] = useState<string>(() => normalizeDefaultJamMasuk(settings?.jamMasuk));
  const [defaultAuditNote, setDefaultAuditNote] = useState<string>('Presensi susulan oleh Admin');
  const [syncJournalsChecked, setSyncJournalsChecked] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Sinkronkan default jam masuk saat pengaturan berubah
  useEffect(() => {
    setDefaultTime(normalizeDefaultJamMasuk(settings?.jamMasuk));
  }, [settings?.jamMasuk]);

  // Tangkap target siswa jika admin membuka Presensi Susulan via tombol pintas (Siswa / Rekap Matriks)
  useEffect(() => {
    if (backfillTargetStudentId) {
      const st = students.find(s => s.id === backfillTargetStudentId || s.nisn === backfillTargetStudentId);
      if (st) {
        setSelectedClass(st.class || 'SEMUA');
        setSelectedStudentId(st.id);
        setStudentSearch('');
        setTimeout(() => {
          panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
      setBackfillTargetStudentId(null);
    }
  }, [backfillTargetStudentId, students, setBackfillTargetStudentId]);

  const classes = useMemo(() => {
    const list = Array.from(new Set<string>(students.map(s => s.class).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'id', { numeric: true })
    );
    return ['SEMUA', ...list];
  }, [students]);

  // Siswa aktif yang difilter berdasarkan kelas & pencarian
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar')
      .filter(s => selectedClass === 'SEMUA' || s.class === selectedClass)
      .filter(
        s =>
          !q ||
          (s.name || '').toLowerCase().includes(q) ||
          (s.nisn || '').toLowerCase().includes(q) ||
          (s.class || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const clsCmp = (a.class || '').localeCompare(b.class || '', 'id', { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return (a.name || '').localeCompare(b.name || '', 'id');
      });
  }, [students, selectedClass, studentSearch]);

  // Hitung siswa dengan pertemuan kosong untuk membantu admin menemukan siswa yang tertinggal
  const studentsWithMissingPreview = useMemo(() => {
    const ayObj =
      selectedAcademicYearId !== 'SEMUA'
        ? academicYears.find(a => a.id === selectedAcademicYearId)
        : undefined;

    const list: Array<{ studentId: string; name: string; className: string; missingCount: number; totalClassMeetings: number }> = [];
    for (const s of filteredStudents) {
      const analysis = analyzeStudentMeetings(s, attendance, journals, students, {
        startDate: ayObj?.startDate,
        endDate: ayObj?.endDate
      });
      if (analysis.missingCount > 0) {
        list.push({
          studentId: s.id,
          name: s.name,
          className: s.class,
          missingCount: analysis.missingCount,
          totalClassMeetings: analysis.totalClassMeetings
        });
      }
    }
    return list.sort((a, b) => b.missingCount - a.missingCount);
  }, [filteredStudents, attendance, journals, students, academicYears, selectedAcademicYearId]);

  const selectedStudent = useMemo(
    () => students.find(s => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const activeRange = useMemo(() => {
    if (selectedAcademicYearId === 'SEMUA') return {};
    const ay = academicYears.find(a => a.id === selectedAcademicYearId);
    return ay ? { startDate: ay.startDate, endDate: ay.endDate } : {};
  }, [selectedAcademicYearId, academicYears]);

  // Analisis seluruh pertemuan kelas untuk siswa terpilih
  const meetingAnalysis = useMemo(() => {
    if (!selectedStudent) return null;
    return analyzeStudentMeetings(selectedStudent, attendance, journals, students, {
      startDate: activeRange.startDate,
      endDate: activeRange.endDate,
      extraManualDates
    });
  }, [selectedStudent, attendance, journals, students, activeRange, extraManualDates]);

  // Saat berganti siswa atau rentang, otomatis centang seluruh pertemuan yang kosong dengan default 'Hadir'
  useEffect(() => {
    if (!selectedStudent || !meetingAnalysis) {
      setSelectedDates({});
      setStatusByDate({});
      setNoteByDate({});
      return;
    }

    const nextSelected: Record<string, boolean> = {};
    const nextStatus: Record<string, AttendanceStatus> = {};

    meetingAnalysis.allMeetings.forEach(m => {
      if (!m.existingRecord && !m.isBeforeJoinDate && !m.isNeutralNonKbm && !m.isEmptyTpMeeting) {
        nextSelected[m.date] = true;
        nextStatus[m.date] = 'Hadir';
      } else if (m.existingRecord) {
        nextSelected[m.date] = false;
        nextStatus[m.date] = m.existingRecord.status;
      } else {
        nextSelected[m.date] = false;
        nextStatus[m.date] = 'Hadir';
      }
    });

    setSelectedDates(nextSelected);
    setStatusByDate(nextStatus);
    setNoteByDate({});
  }, [selectedStudent?.id, selectedAcademicYearId, meetingAnalysis?.totalClassMeetings, meetingAnalysis?.missingCount]);

  // Daftar pertemuan yang ditampilkan di tabel sesuai filter toggle
  const visibleMeetings = useMemo(() => {
    if (!meetingAnalysis) return [];
    return meetingAnalysis.allMeetings.filter(m => {
      if (m.existingRecord && !showRecordedMeetings) return false;
      if ((m.isNeutralNonKbm || m.isEmptyTpMeeting) && !m.existingRecord && !showNonKbmMeetings) return false;
      if (m.isBeforeJoinDate && !m.existingRecord && !m.isNeutralNonKbm && !m.isEmptyTpMeeting && !showPreJoinMeetings) return false;
      return true;
    });
  }, [meetingAnalysis, showRecordedMeetings, showPreJoinMeetings, showNonKbmMeetings]);

  // Daftar tanggal yang siap disimpan
  const checkedEntries = useMemo(() => {
    if (!meetingAnalysis) return [];
    return meetingAnalysis.allMeetings
      .filter(m => selectedDates[m.date])
      .map(m => ({
        date: m.date,
        status: statusByDate[m.date] || 'Hadir',
        hasExisting: Boolean(m.existingRecord),
        note: noteByDate[m.date]?.trim() || undefined
      }));
  }, [meetingAnalysis, selectedDates, statusByDate, noteByDate]);

  // Ringkasan jumlah per status untuk preview tombol simpan
  const statusSummary = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      Hadir: 0,
      Terlambat: 0,
      Sakit: 0,
      Izin: 0,
      Alpa: 0
    };
    checkedEntries.forEach(e => {
      counts[e.status] = (counts[e.status] || 0) + 1;
    });
    return counts;
  }, [checkedEntries]);

  const handleSelectAllVisible = () => {
    const next = { ...selectedDates };
    visibleMeetings.forEach(m => {
      next[m.date] = true;
    });
    setSelectedDates(next);
  };

  const handleClearSelection = () => {
    const next = { ...selectedDates };
    visibleMeetings.forEach(m => {
      next[m.date] = false;
    });
    setSelectedDates(next);
  };

  const handleBulkSetStatus = (targetStatus: AttendanceStatus) => {
    const nextSelected = { ...selectedDates };
    const nextStatus = { ...statusByDate };
    let affected = 0;

    // Jika ada tanggal yang sedang dicentang, terapkan ke yang dicentang; jika belum ada yang dicentang, centang seluruh pertemuan kosong yang terlihat
    const anyChecked = visibleMeetings.some(m => nextSelected[m.date]);
    visibleMeetings.forEach(m => {
      if (anyChecked) {
        if (nextSelected[m.date]) {
          nextStatus[m.date] = targetStatus;
          affected++;
        }
      } else if (!m.existingRecord && !m.isBeforeJoinDate && !m.isNeutralNonKbm && !m.isEmptyTpMeeting) {
        nextSelected[m.date] = true;
        nextStatus[m.date] = targetStatus;
        affected++;
      }
    });

    setSelectedDates(nextSelected);
    setStatusByDate(nextStatus);
    if (affected > 0) {
      showToast(`${affected} pertemuan ditandai sebagai "${targetStatus}".`, 'info');
    }
  };

  const handleAddExtraManualDate = () => {
    const clean = cleanDateFormat(manualDateInput);
    if (!clean || clean.length !== 10) {
      showToast('Pilih tanggal pertemuan yang valid terlebih dahulu.', 'warning');
      return;
    }
    if (meetingAnalysis?.allMeetings.some(m => m.date === clean)) {
      showToast(`Tanggal ${clean} sudah ada dalam daftar pertemuan kelas.`, 'info');
      setSelectedDates(prev => ({ ...prev, [clean]: true }));
      return;
    }
    setExtraManualDates(prev => [...prev, clean]);
    setSelectedDates(prev => ({ ...prev, [clean]: true }));
    setStatusByDate(prev => ({ ...prev, [clean]: 'Hadir' }));
    setManualDateInput('');
    showToast(`Tanggal tambahan ${clean} berhasil dimasukkan ke daftar.`, 'success');
  };

  const handleSaveBackfill = async () => {
    if (!selectedStudent) return;
    if (checkedEntries.length === 0) {
      showToast('Centang minimal 1 tanggal pertemuan untuk disimpan.', 'warning');
      return;
    }

    const hasOverwrite = checkedEntries.some(e => e.hasExisting);
    setIsSaving(true);
    try {
      const result = await backfillStudentAttendance(
        selectedStudent.id,
        checkedEntries.map(e => ({
          date: e.date,
          status: e.status,
          time: defaultTime,
          note: e.note
        })),
        {
          overwriteExisting: hasOverwrite,
          syncJournals: syncJournalsChecked,
          defaultNote: defaultAuditNote,
          defaultTime
        }
      );

      if (result.success) {
        // Kosongkan tanggal tambahan yang sudah tersimpan
        setExtraManualDates([]);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const isAllVisibleChecked =
    visibleMeetings.length > 0 && visibleMeetings.every(m => selectedDates[m.date]);

  return (
    <div
      ref={panelRef}
      className="bg-slate-900 p-5 sm:p-6 rounded-3xl border border-emerald-500/30 space-y-5 shadow-xl relative overflow-hidden"
    >
      {/* Header Panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                Presensi Susulan (Backfill) Per Siswa
              </h3>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider">
                Deteksi Pertemuan Otomatis
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Catat kehadiran siswa yang baru ditambahkan dari awal semester secara massal dalam satu klik. Sistem otomatis mendeteksi seluruh tanggal pertemuan kelas dari riwayat presensi & jurnal mengajar.
            </p>
          </div>
        </div>

        {activeAcademicYear && (
          <div className="shrink-0 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 flex items-center gap-1.5 self-start md:self-center">
            <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Aktif: <strong className="text-white">{activeAcademicYear.name}</strong> ({activeAcademicYear.semester})
            </span>
          </div>
        )}
      </div>

      {/* Step 1: Filter & Pilih Siswa */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
        <div className="md:col-span-3">
          <label className="block font-bold text-slate-300 mb-1.5">1. Filter Kelas</label>
          <select
            value={selectedClass}
            onChange={e => {
              setSelectedClass(e.target.value);
              setSelectedStudentId('');
              setExtraManualDates([]);
            }}
            className="w-full bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            {classes.map(c => (
              <option key={c} value={c}>
                {c === 'SEMUA' ? 'Semua Kelas' : `Kelas ${c}`}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block font-bold text-slate-300 mb-1.5">2. Periode / Tahun Ajaran</label>
          <select
            value={selectedAcademicYearId}
            onChange={e => setSelectedAcademicYearId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="SEMUA">Semua Pertemuan Tercatat</option>
            {academicYears.map(ay => (
              <option key={ay.id} value={ay.id}>
                TA {ay.name} - Sem {ay.semester} {ay.isCurrent ? '(Aktif)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-6">
          <label className="block font-bold text-slate-300 mb-1.5">3. Pilih Siswa Target</label>
          <div className="flex gap-2">
            <div className="relative w-36 sm:w-44 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                placeholder="Cari nama/NISN..."
                className="w-full bg-slate-950 border border-slate-800 text-white rounded-2xl pl-8 pr-2.5 py-3 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <select
              value={selectedStudentId}
              onChange={e => {
                setSelectedStudentId(e.target.value);
                setExtraManualDates([]);
              }}
              className="flex-1 min-w-0 bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 focus:outline-none focus:border-emerald-500 cursor-pointer font-semibold"
            >
              <option value="">-- Pilih Siswa ({filteredStudents.length} tersedia) --</option>
              {filteredStudents.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.class} - {s.nisn})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Rekomendasi Cepat: Daftar Siswa dengan Pertemuan Belum Tercatat */}
      {!selectedStudent && studentsWithMissingPreview.length > 0 && (
        <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Terdeteksi {studentsWithMissingPreview.length} siswa memiliki pertemuan kelas yang belum tercatat:
              </span>
            </div>
            <span className="text-[10px] text-slate-400 hidden sm:inline">Klik nama siswa untuk langsung mengisi</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {studentsWithMissingPreview.slice(0, 12).map(item => (
              <button
                key={item.studentId}
                type="button"
                onClick={() => {
                  setSelectedClass(item.className);
                  setSelectedStudentId(item.studentId);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-xs transition-all flex items-center gap-2 cursor-pointer group"
              >
                <span className="font-bold text-white group-hover:text-amber-300">{item.name}</span>
                <span className="text-[10px] text-slate-400">({item.className})</span>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px]">
                  {item.missingCount} kosong
                </span>
              </button>
            ))}
            {studentsWithMissingPreview.length > 12 && (
              <span className="px-2.5 py-1.5 text-[11px] text-slate-400">
                +{studentsWithMissingPreview.length - 12} siswa lainnya di dropdown
              </span>
            )}
          </div>
        </div>
      )}

      {/* Empty State Saat Belum Memilih Siswa */}
      {!selectedStudent && studentsWithMissingPreview.length === 0 && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-6 text-center space-y-1.5">
          <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
          <p className="text-xs font-bold text-white">Semua siswa pada filter ini sudah tercatat lengkap!</p>
          <p className="text-[11px] text-slate-400">
            Anda tetap dapat memilih siswa di atas untuk meninjau riwayat atau menambahkan tanggal pertemuan manual.
          </p>
        </div>
      )}

      {/* Detail Pertemuan & Input Massal untuk Siswa Terpilih */}
      {selectedStudent && meetingAnalysis && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Kartu Ringkasan Siswa */}
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-black text-white">{selectedStudent.name}</span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-200 font-semibold text-[11px]">
                  Kelas {selectedStudent.class}
                </span>
                <span className="font-mono text-[11px] text-emerald-400">NISN: {selectedStudent.nisn}</span>
              </div>
              {selectedStudent.effectiveJoinDate ? (
                <p className="text-[11px] text-sky-400 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Siswa pindahan — Tanggal Efektif Masuk:{' '}
                    <strong className="font-mono">{formatIndonesianDayAndDate(selectedStudent.effectiveJoinDate).formattedDate}</strong>.{' '}
                    {meetingAnalysis.preJoinMeetings.length > 0 &&
                      `${meetingAnalysis.preJoinMeetings.length} pertemuan sebelum tanggal masuk otomatis dikecualikan.`}
                  </span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Terdaftar aktif sejak awal semester (tidak ada batas tanggal pindahan).
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 shrink-0 text-center">
              <div className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-sm font-black font-mono text-white">{meetingAnalysis.totalClassMeetings}</div>
                <div className="text-[10px] text-slate-400">Pertemuan Kelas</div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-800/40">
                <div className="text-sm font-black font-mono text-emerald-400">{meetingAnalysis.recordedCount}</div>
                <div className="text-[10px] text-emerald-300/80">Sudah Tercatat</div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-amber-950/40 border border-amber-800/40">
                <div className="text-sm font-black font-mono text-amber-400">{meetingAnalysis.missingCount}</div>
                <div className="text-[10px] text-amber-300/80">Belum Tercatat</div>
              </div>
            </div>
          </div>

          {/* Bar Pengaturan Default (Jam Masuk, Catatan Audit, Sync Jurnal) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-950/70 p-4 rounded-2xl border border-slate-800 text-xs">
            <div className="md:col-span-3">
              <label className="block font-bold text-slate-300 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>Jam Default Presensi</span>
              </label>
              <input
                type="text"
                value={defaultTime}
                onChange={e => setDefaultTime(e.target.value)}
                placeholder="07:00:00"
                className="w-full bg-slate-900 border border-slate-800 text-white font-mono rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Otomatis sesuai Jam Masuk sekolah ({settings.jamMasuk || '07:00'})
              </p>
            </div>

            <div className="md:col-span-5">
              <label className="block font-bold text-slate-300 mb-1">Catatan Audit Otomatis</label>
              <input
                type="text"
                value={defaultAuditNote}
                onChange={e => setDefaultAuditNote(e.target.value)}
                maxLength={500}
                placeholder="Presensi susulan oleh Admin"
                className="w-full bg-slate-900 border border-slate-800 text-white rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Tercatat pada kolom keterangan setiap log susulan sebagai jejak administrasi.
              </p>
            </div>

            <div className="md:col-span-4 flex flex-col justify-between gap-2">
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer hover:border-emerald-500/40 transition-colors">
                <input
                  type="checkbox"
                  checked={syncJournalsChecked}
                  onChange={e => setSyncJournalsChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                />
                <span className="leading-snug">
                  <strong className="text-white block">Sinkronkan Jurnal Mengajar</strong>
                  <span className="text-[10px] text-slate-400">
                    Perbarui otomatis daftar siswa tidak hadir (S/I/A) & total siswa pada jurnal tanggal terkait.
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* Toolbar Aksi Massal + Tambah Tanggal Manual + Toggle Filter */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 mr-1 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Isi Cepat:</span>
              </span>
              <button
                type="button"
                onClick={() => handleBulkSetStatus('Hadir')}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/30 text-[11px] font-bold transition-all cursor-pointer"
              >
                Set Semua Hadir
              </button>
              <button
                type="button"
                onClick={() => handleBulkSetStatus('Izin')}
                className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-slate-950 border border-sky-500/30 text-[11px] font-bold transition-all cursor-pointer"
              >
                Semua Izin
              </button>
              <button
                type="button"
                onClick={() => handleBulkSetStatus('Sakit')}
                className="px-2.5 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500 text-purple-300 hover:text-white border border-purple-500/30 text-[11px] font-bold transition-all cursor-pointer"
              >
                Semua Sakit
              </button>
              <button
                type="button"
                onClick={() => handleBulkSetStatus('Alpa')}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-[11px] font-bold transition-all cursor-pointer"
              >
                Semua Alpa
              </button>
              <button
                type="button"
                onClick={isAllVisibleChecked ? handleClearSelection : handleSelectAllVisible}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              >
                {isAllVisibleChecked ? <RotateCcw className="w-3 h-3" /> : <CheckSquare className="w-3 h-3" />}
                <span>{isAllVisibleChecked ? 'Batal Centang Semua' : 'Centang Semua'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Toggle Pertemuan yang Sudah Ada */}
              <button
                type="button"
                onClick={() => setShowRecordedMeetings(v => !v)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showRecordedMeetings
                    ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {showRecordedMeetings ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Sudah Tercatat ({meetingAnalysis.recordedCount})</span>
              </button>

              {(meetingAnalysis.nonKbmCount > 0 || meetingAnalysis.emptyTpCount > 0) && (
                <button
                  type="button"
                  onClick={() => setShowNonKbmMeetings(v => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    showNonKbmMeetings
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  <span>
                    {meetingAnalysis.nonKbmCount > 0 && meetingAnalysis.emptyTpCount > 0
                      ? `Non-KBM & TP Kosong (${meetingAnalysis.nonKbmCount + meetingAnalysis.emptyTpCount})`
                      : meetingAnalysis.emptyTpCount > 0
                        ? `TP Belum Rekap (${meetingAnalysis.emptyTpCount})`
                        : `Non-KBM KS/DL/LB (${meetingAnalysis.nonKbmCount})`}
                  </span>
                </button>
              )}

              {meetingAnalysis.preJoinMeetings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPreJoinMeetings(v => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    showPreJoinMeetings
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  <span>Sebelum Masuk ({meetingAnalysis.preJoinMeetings.length})</span>
                </button>
              )}

              {/* Tambah Tanggal Manual Opsional */}
              <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
                <input
                  type="date"
                  value={manualDateInput}
                  onChange={e => setManualDateInput(e.target.value)}
                  className="bg-transparent text-white font-mono text-[11px] px-1.5 py-0.5 focus:outline-none"
                  title="Tambah tanggal pertemuan manual jika belum terdeteksi"
                />
                <button
                  type="button"
                  onClick={handleAddExtraManualDate}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500 text-slate-200 hover:text-slate-950 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Tambahkan tanggal manual ke daftar"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tanggal</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tabel Daftar Pertemuan Terdeteksi */}
          {visibleMeetings.length === 0 ? (
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <p className="text-xs font-bold text-white">
                {meetingAnalysis.totalClassMeetings === 0
                  ? `Belum ada riwayat pertemuan yang terdeteksi untuk kelas ${selectedStudent.class}.`
                  : `Tidak ada pertemuan kosong yang perlu disusulkan untuk ${selectedStudent.name}!`}
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                {meetingAnalysis.totalClassMeetings === 0
                  ? 'Gunakan kolom "+ Tanggal" di atas untuk menambahkan tanggal pertemuan secara manual.'
                  : 'Aktifkan tombol "Sudah Tercatat" jika ingin mengubah status pertemuan yang sudah tersimpan, atau tambahkan tanggal manual baru.'}
              </p>
            </div>
          ) : (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0 z-10">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={isAllVisibleChecked ? handleClearSelection : handleSelectAllVisible}
                          className="text-emerald-400 hover:text-emerald-300 cursor-pointer inline-flex items-center"
                          title={isAllVisibleChecked ? 'Batal pilih semua' : 'Pilih semua'}
                        >
                          {isAllVisibleChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-500" />}
                        </button>
                      </th>
                      <th className="py-3 px-2 w-12 text-center">Pert.</th>
                      <th className="py-3 px-3 min-w-[150px]">Tanggal & Hari</th>
                      <th className="py-3 px-3 min-w-[190px]">Info Kelas / Materi Jurnal</th>
                      <th className="py-3 px-3 min-w-[230px]">Pilih Status Kehadiran</th>
                      <th className="py-3 px-3 min-w-[160px]">Catatan Khusus (Opsional)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {visibleMeetings.map(m => {
                      const isChecked = Boolean(selectedDates[m.date]);
                      const currentStatus = statusByDate[m.date] || 'Hadir';
                      const hasExisting = Boolean(m.existingRecord);

                      return (
                        <tr
                          key={m.date}
                          className={`transition-colors ${
                            isChecked
                              ? 'bg-emerald-950/20 hover:bg-emerald-950/30'
                              : 'hover:bg-slate-900/60 opacity-75'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={e =>
                                setSelectedDates(prev => ({
                                  ...prev,
                                  [m.date]: e.target.checked
                                }))
                              }
                              className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                            />
                          </td>

                          <td className="py-2.5 px-2 text-center font-mono font-bold text-purple-400">
                            <div>P{m.meetingNumber}</div>
                            {isSpecialSituation(m.situationCode) && (
                              <span className={`inline-block mt-0.5 px-1 py-0.2 rounded border text-[9px] font-black ${MEETING_SITUATION_META[m.situationCode].badgeClass}`}>
                                {m.situationCode}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span>{m.dayName}, {m.formattedDate}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[10px] text-slate-500">{m.date}</span>
                              {hasExisting ? (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[9px] font-bold">
                                  Sudah Ada ({m.existingRecord?.status})
                                </span>
                              ) : m.isNeutralNonKbm ? (
                                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${MEETING_SITUATION_META[m.situationCode].badgeClass}`}>
                                  {MEETING_SITUATION_META[m.situationCode].label} (Netral)
                                </span>
                              ) : m.isEmptyTpMeeting ? (
                                <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35 text-[9px] font-bold">
                                  TP • Tugas Mandiri (Belum Rekap Kelas)
                                </span>
                              ) : m.isBeforeJoinDate ? (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[9px] font-bold">
                                  Sebelum Masuk
                                </span>
                              ) : m.isManualAdded ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold">
                                  Tanggal Manual
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                                  Belum Tercatat
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            {m.journalMateri ? (
                              <div className="text-slate-200 flex items-start gap-1.5 max-w-[240px]">
                                <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                <span className="line-clamp-2 text-[11px]" title={m.journalMateri}>
                                  {m.journalMateri}
                                </span>
                              </div>
                            ) : (
                              <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span>
                                  {m.classmateCount > 0
                                    ? `${m.classmateCount} teman sekelas tercatat`
                                    : 'Tanggal ditambahkan manual'}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1">
                              {STATUS_OPTIONS.map(opt => {
                                const active = currentStatus === opt.value && isChecked;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setSelectedDates(prev => ({ ...prev, [m.date]: true }));
                                      setStatusByDate(prev => ({ ...prev, [m.date]: opt.value }));
                                    }}
                                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                      active
                                        ? opt.activeClass
                                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                                    }`}
                                    title={`Tandai ${opt.value}`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={noteByDate[m.date] || ''}
                              onChange={e =>
                                setNoteByDate(prev => ({
                                  ...prev,
                                  [m.date]: e.target.value
                                }))
                              }
                              placeholder="Ikuti catatan default..."
                              maxLength={250}
                              className="w-full bg-slate-900 border border-slate-800 text-white text-[11px] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Footer Ringkasan & Tombol Simpan Massal */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">
                Terpilih: <strong className="text-white font-mono">{checkedEntries.length}</strong> pertemuan
              </span>
              {checkedEntries.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                  {statusSummary.Hadir > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-bold">
                      H:{statusSummary.Hadir}
                    </span>
                  )}
                  {statusSummary.Terlambat > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 font-bold">
                      T:{statusSummary.Terlambat}
                    </span>
                  )}
                  {statusSummary.Sakit > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-400 font-bold">
                      S:{statusSummary.Sakit}
                    </span>
                  )}
                  {statusSummary.Izin > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 font-bold">
                      I:{statusSummary.Izin}
                    </span>
                  )}
                  {statusSummary.Alpa > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 font-bold">
                      A:{statusSummary.Alpa}
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={checkedEntries.length === 0 || isSaving}
              onClick={handleSaveBackfill}
              className="px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Clock className="w-4 h-4 animate-spin" />
                  <span>Menyimpan {checkedEntries.length} Presensi...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Simpan {checkedEntries.length} Presensi Susulan Sekaligus</span>
                  <Check className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
