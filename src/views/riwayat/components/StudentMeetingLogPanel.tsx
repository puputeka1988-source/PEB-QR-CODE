import React, { useState, useMemo } from 'react';
import { useApp } from '../../../context/AppContext';
import { AttendanceRecord, AttendanceStatus, Student } from '../../../types';
import {
  analyzeStudentMeetings,
  MEETING_SITUATION_META,
  isSpecialSituation,
  normalizeDefaultJamMasuk,
  StudentMeetingAnalysisItem
} from '../../../utils/meetingDetector';
import {
  cleanDateFormat,
  cleanTimeFormat,
  getStudentInitials
} from '../../../utils/formatters';
import {
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserCheck,
  Users,
  WifiOff,
  X
} from 'lucide-react';

interface StudentMeetingLogPanelProps {
  student: Student;
  academicYearRange?: { startDate?: string; endDate?: string };
  filterStatus: string;
  filterDate: string;
  searchQuery: string;
  onResetStatusFilter: () => void;
  onResetDateFilter: () => void;
  onClearStudent: () => void;
  onEditRecord: (record: AttendanceRecord) => void;
  onDeleteRecord: (record: AttendanceRecord) => void;
  onOpenQuickCell: (params: {
    studentId: string;
    studentName: string;
    nisn: string;
    className: string;
    date: string;
    meetingNumber: number;
    existingRecord?: AttendanceRecord;
    isBeforeJoinDate?: boolean;
    effectiveJoinDate?: string;
  }) => void;
}

const INLINE_STATUS_BUTTONS: Array<{
  status: AttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
  idleHoverClass: string;
}> = [
  {
    status: 'Hadir',
    short: 'H',
    label: 'Hadir',
    activeClass: 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm shadow-emerald-500/30',
    idleHoverClass: 'hover:border-emerald-500/50 hover:text-emerald-300'
  },
  {
    status: 'Terlambat',
    short: 'T',
    label: 'Telat',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm shadow-amber-500/30',
    idleHoverClass: 'hover:border-amber-500/50 hover:text-amber-300'
  },
  {
    status: 'Sakit',
    short: 'S',
    label: 'Sakit',
    activeClass: 'bg-purple-500 text-white border-purple-400 shadow-sm shadow-purple-500/30',
    idleHoverClass: 'hover:border-purple-500/50 hover:text-purple-300'
  },
  {
    status: 'Izin',
    short: 'I',
    label: 'Izin',
    activeClass: 'bg-sky-500 text-slate-950 border-sky-400 shadow-sm shadow-sky-500/30',
    idleHoverClass: 'hover:border-sky-500/50 hover:text-sky-300'
  },
  {
    status: 'Alpa',
    short: 'A',
    label: 'Alpa',
    activeClass: 'bg-rose-500 text-white border-rose-400 shadow-sm shadow-rose-500/30',
    idleHoverClass: 'hover:border-rose-500/50 hover:text-rose-300'
  }
];

export const StudentMeetingLogPanel: React.FC<StudentMeetingLogPanelProps> = ({
  student,
  academicYearRange,
  filterStatus,
  filterDate,
  searchQuery,
  onResetStatusFilter,
  onResetDateFilter,
  onClearStudent,
  onEditRecord,
  onDeleteRecord,
  onOpenQuickCell
}) => {
  const {
    attendance,
    journals,
    students,
    settings,
    markAttendanceByNisn,
    editAttendanceRecord,
    backfillStudentAttendance,
    openBackfillForStudent,
    showToast
  } = useApp();

  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [extraManualDates, setExtraManualDates] = useState<string[]>([]);
  const [customDateInput, setCustomDateInput] = useState<string>('');
  const [isFillingAllMissing, setIsFillingAllMissing] = useState<boolean>(false);

  // Analisis lengkap seluruh pertemuan kelas siswa dari Pertemuan 1 (P1) sampai Pertemuan Terakhir (Pn)
  const analysis = useMemo(() => {
    return analyzeStudentMeetings(student, attendance, journals, students, {
      startDate: academicYearRange?.startDate,
      endDate: academicYearRange?.endDate,
      extraManualDates
    });
  }, [student, attendance, journals, students, academicYearRange?.startDate, academicYearRange?.endDate, extraManualDates]);

  // Statistik ringkasan siswa (berdasarkan seluruh pertemuan pada periode/TA ini)
  const stats = useMemo(() => {
    let h = 0;
    let t = 0;
    let s = 0;
    let i = 0;
    let a = 0;
    analysis.recordedMeetings.forEach(m => {
      const st = m.existingRecord?.status;
      if (st === 'Hadir') h++;
      else if (st === 'Terlambat') t++;
      else if (st === 'Sakit') s++;
      else if (st === 'Izin') i++;
      else if (st === 'Alpa') a++;
    });
    const physical = h + t;
    const recorded = h + t + s + i + a;
    const rate = recorded > 0 ? Math.round((physical / recorded) * 100) : 0;
    return {
      h,
      t,
      s,
      i,
      a,
      physical,
      recorded,
      missing: analysis.missingCount,
      nonKbm: analysis.nonKbmCount,
      emptyTp: analysis.emptyTpCount,
      preJoin: analysis.preJoinMeetings.length,
      rate
    };
  }, [analysis]);

  // Terapkan filter opsional (Status, Tanggal Acuan, Pencarian Materi/Catatan) & Urutan P1..Pn
  const displayedMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cleanFilterDate = filterDate ? cleanDateFormat(filterDate) : '';

    const filtered = analysis.allMeetings.filter(m => {
      if (cleanFilterDate && m.date !== cleanFilterDate) return false;

      if (filterStatus !== 'SEMUA') {
        if (!m.existingRecord || m.existingRecord.status !== filterStatus) return false;
      }

      if (q) {
        const matchMeetingLabel = `p${m.meetingNumber}`.includes(q) || `pertemuan ${m.meetingNumber}`.includes(q);
        const matchDate = m.date.includes(q) || m.formattedDate.toLowerCase().includes(q) || m.dayName.toLowerCase().includes(q);
        const matchMateri = (m.journalMateri || '').toLowerCase().includes(q);
        const matchNote = (m.existingRecord?.note || '').toLowerCase().includes(q);
        const matchStatus = (
          m.existingRecord?.status ||
          (m.isNeutralNonKbm ? m.situationCode : m.isEmptyTpMeeting ? 'tp tugas mandiri belum rekap' : 'belum tercatat')
        ).toLowerCase().includes(q);
        const matchSituation = m.situationCode.toLowerCase().includes(q) || MEETING_SITUATION_META[m.situationCode].label.toLowerCase().includes(q);
        const matchName = (student.name || '').toLowerCase().includes(q) || (student.nisn || '').includes(q);
        if (!matchMeetingLabel && !matchDate && !matchMateri && !matchNote && !matchStatus && !matchSituation && !matchName) {
          return false;
        }
      }

      return true;
    });

    return sortOrder === 'asc' ? filtered : [...filtered].reverse();
  }, [analysis.allMeetings, filterStatus, filterDate, searchQuery, sortOrder, student.name, student.nisn]);

  // Aksi 1-klik ubah/isi status langsung di baris pertemuan
  const handleInlineStatusClick = (meeting: StudentMeetingAnalysisItem, nextStatus: AttendanceStatus) => {
    if (meeting.existingRecord) {
      if (meeting.existingRecord.status === nextStatus) return;
      editAttendanceRecord(meeting.existingRecord.id, {
        status: nextStatus,
        note: meeting.existingRecord.note || `Diubah ke ${nextStatus} via Log Pertemuan`
      });
    } else {
      markAttendanceByNisn(
        student.nisn || student.id,
        'Manual',
        nextStatus,
        `Presensi susulan P${meeting.meetingNumber} via Log Siswa`,
        normalizeDefaultJamMasuk(settings?.jamMasuk),
        meeting.date,
        true
      );
    }
  };

  // Aksi 1-klik melengkapi seluruh pertemuan kosong menjadi Hadir
  const handleFillAllMissingHadir = async () => {
    if (analysis.missingMeetings.length === 0 || isFillingAllMissing) return;
    setIsFillingAllMissing(true);
    try {
      await backfillStudentAttendance(
        student.id,
        analysis.missingMeetings.map(m => ({
          date: m.date,
          status: 'Hadir'
        })),
        {
          overwriteExisting: false,
          syncJournals: true,
          defaultNote: 'Presensi susulan oleh Admin (Log Siswa)',
          defaultTime: normalizeDefaultJamMasuk(settings?.jamMasuk)
        }
      );
    } finally {
      setIsFillingAllMissing(false);
    }
  };

  const handleAddCustomDate = () => {
    const clean = cleanDateFormat(customDateInput);
    if (!clean || clean.length !== 10) {
      showToast('Pilih tanggal pertemuan yang valid terlebih dahulu.', 'warning');
      return;
    }
    if (analysis.allMeetings.some(m => m.date === clean)) {
      showToast(`Tanggal ${clean} sudah tercantum dalam daftar pertemuan.`, 'info');
      return;
    }
    setExtraManualDates(prev => [...prev, clean]);
    setCustomDateInput('');
    showToast(`Tanggal ${clean} ditambahkan ke daftar pertemuan ${student.name}. Klik status untuk menyimpan.`, 'success');
  };

  const studentStatus = student.status || 'Aktif';

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* ========================================================================= */}
      {/* 1. KARTU RINGKASAN PROFIL & STATISTIK SISWA                               */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="w-12 h-12 rounded-2xl object-cover border border-emerald-500/40 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-black text-base flex items-center justify-center shrink-0">
                {getStudentInitials(student.name)}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                  {student.name}
                </h3>
                <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-200 font-bold text-[11px]">
                  Kelas {student.class}
                </span>
                <span className="font-mono text-xs text-emerald-400 font-semibold">
                  NISN: {student.nisn}
                </span>
                {studentStatus !== 'Aktif' && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                    {studentStatus}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Mode Rekapan Pertemuan Lengkap (P1 s.d. P{analysis.totalClassMeetings || 1})</span>
                </span>
                {stats.nonKbm > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 font-semibold">
                    {stats.nonKbm} Hari Non-KBM (KS/DL/LB • Netral)
                  </span>
                )}
                {stats.emptyTp > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-teal-500/10 border border-teal-500/25 text-teal-300 font-semibold">
                    {stats.emptyTp} Hari TP (Belum Rekap Kelas)
                  </span>
                )}
                {student.effectiveJoinDate && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/25 text-sky-300 font-medium inline-flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" />
                    <span>Siswa Pindahan — Masuk: {student.effectiveJoinDate}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Tombol Aksi Kanan */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
              className="px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Ubah urutan tampilan pertemuan"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-purple-400" />
              <span>{sortOrder === 'asc' ? 'Urutan: P1 → Terakhir' : 'Urutan: Terakhir → P1'}</span>
            </button>

            <button
              type="button"
              onClick={onClearStudent}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Semua Siswa</span>
            </button>
          </div>
        </div>

        {/* 7 Kotak Metrik Ringkasan */}
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          <div className="bg-emerald-950/35 border border-emerald-800/40 rounded-2xl p-2.5 text-center">
            <div className="font-mono font-black text-emerald-400 text-lg leading-none">{stats.h}</div>
            <div className="text-[10px] font-bold text-emerald-300/80 uppercase mt-1">Hadir</div>
          </div>
          <div className="bg-amber-950/35 border border-amber-800/40 rounded-2xl p-2.5 text-center">
            <div className="font-mono font-black text-amber-400 text-lg leading-none">{stats.t}</div>
            <div className="text-[10px] font-bold text-amber-300/80 uppercase mt-1">Terlambat</div>
          </div>
          <div className="bg-purple-950/35 border border-purple-800/40 rounded-2xl p-2.5 text-center">
            <div className="font-mono font-black text-purple-400 text-lg leading-none">{stats.s}</div>
            <div className="text-[10px] font-bold text-purple-300/80 uppercase mt-1">Sakit</div>
          </div>
          <div className="bg-sky-950/35 border border-sky-800/40 rounded-2xl p-2.5 text-center">
            <div className="font-mono font-black text-sky-400 text-lg leading-none">{stats.i}</div>
            <div className="text-[10px] font-bold text-sky-300/80 uppercase mt-1">Izin</div>
          </div>
          <div className="bg-rose-950/35 border border-rose-800/40 rounded-2xl p-2.5 text-center">
            <div className="font-mono font-black text-rose-400 text-lg leading-none">{stats.a}</div>
            <div className="text-[10px] font-bold text-rose-300/80 uppercase mt-1">Alpa</div>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5 text-center">
            <div className={`font-mono font-black text-lg leading-none ${stats.missing > 0 ? 'text-amber-300' : 'text-slate-500'}`}>
              {stats.missing}
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">Kosong</div>
          </div>
          <div className="col-span-3 sm:col-span-2 lg:col-span-1 bg-slate-950 border border-slate-800 rounded-2xl p-2.5 flex flex-col items-center justify-center">
            <div className={`font-mono font-black text-lg leading-none ${
              stats.rate >= 85 ? 'text-emerald-400' : stats.rate >= 70 ? 'text-amber-400' : 'text-rose-400'
            }`}>
              {stats.rate}%
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">Kehadiran</div>
          </div>
        </div>

        {/* Bar Aksi Cepat jika masih ada pertemuan yang belum tercatat */}
        {stats.missing > 0 && studentStatus === 'Aktif' && (
          <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2 text-xs text-amber-200">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Terdapat <strong className="font-mono text-amber-300">{stats.missing} pertemuan</strong> kelas yang belum tercatat untuk {student.name}. Anda bisa klik status langsung per baris di bawah, atau lengkapi sekaligus.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isFillingAllMissing}
                onClick={handleFillAllMissingHadir}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-[11px] flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isFillingAllMissing ? 'Menyimpan...' : `Set ${stats.missing} Kosong → Hadir`}</span>
              </button>
              <button
                type="button"
                onClick={() => openBackfillForStudent(student.id)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Atur Susulan</span>
              </button>
            </div>
          </div>
        )}

        {/* Info Filter Aktif (jika Status atau Tanggal Acuan sedang mempersempit daftar) */}
        {(filterStatus !== 'SEMUA' || Boolean(filterDate)) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
            <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Tampilan sedang disaring:</span>
            {filterStatus !== 'SEMUA' && (
              <button
                type="button"
                onClick={onResetStatusFilter}
                className="px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/30 font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-purple-500/25"
              >
                <span>Status: {filterStatus}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterDate && (
              <button
                type="button"
                onClick={onResetDateFilter}
                className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-500/25"
              >
                <span>Tanggal: {cleanDateFormat(filterDate)}</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. DAFTAR PERTEMUAN LENGKAP (P1 → PERTEMUAN TERAKHIR)                     */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 rounded-3xl border border-slate-800 overflow-hidden shadow-xl">
        {/* Sub-header Bar + Tambah Tanggal Manual */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            Menampilkan <strong className="text-white font-mono">{displayedMeetings.length}</strong> dari{' '}
            <strong className="text-white font-mono">{analysis.totalClassMeetings}</strong> total pertemuan kelas{' '}
            <strong className="text-emerald-400">{student.class}</strong>.{' '}
            <span className="text-slate-400 hidden md:inline">
              Klik tombol status (H / T / S / I / A) di tiap pertemuan untuk langsung menyimpan.
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl p-1 self-start sm:self-auto">
            <input
              type="date"
              value={customDateInput}
              onChange={e => setCustomDateInput(e.target.value)}
              className="bg-transparent text-white font-mono text-[11px] px-2 py-1 focus:outline-none"
              title="Tambah tanggal pertemuan lain di luar deteksi otomatis"
            />
            <button
              type="button"
              onClick={handleAddCustomDate}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-500 text-slate-200 hover:text-slate-950 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Tambah Tanggal</span>
            </button>
          </div>
        </div>

        {displayedMeetings.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <CalendarDays className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs font-bold text-slate-300">
              {analysis.totalClassMeetings === 0
                ? `Belum ada pertemuan yang terdeteksi untuk Kelas ${student.class}.`
                : 'Tidak ada pertemuan yang cocok dengan filter status/tanggal/pencarian saat ini.'}
            </p>
            <p className="text-[11px] text-slate-500">
              {analysis.totalClassMeetings === 0
                ? 'Gunakan kolom "+ Tambah Tanggal" di kanan atas untuk mencatat pertemuan pertama secara manual.'
                : 'Reset filter status atau tanggal acuan untuk melihat seluruh pertemuan dari P1 hingga pertemuan terakhir.'}
            </p>
          </div>
        ) : (
          <>
            {/* TAMPILAN MOBILE / TABLET KECIL (Card List) */}
            <div className="block lg:hidden divide-y divide-slate-800/70">
              {displayedMeetings.map(m => {
                const rec = m.existingRecord;
                const sitMeta = MEETING_SITUATION_META[m.situationCode];
                const hasSpecial = isSpecialSituation(m.situationCode);
                const isNeutralRow = m.isNeutralNonKbm && !rec;

                return (
                  <div
                    key={m.date}
                    className={`p-4 space-y-3 ${
                      isNeutralRow
                        ? 'bg-slate-950/60'
                        : m.isEmptyTpMeeting
                          ? 'bg-teal-950/15'
                          : !rec && !m.isBeforeJoinDate
                            ? 'bg-amber-950/10'
                            : m.isBeforeJoinDate && !rec
                              ? 'bg-slate-950/50 opacity-75'
                              : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <span className="px-2 py-1 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 font-mono font-black text-xs">
                            P{m.meetingNumber}
                          </span>
                          {hasSpecial && (
                            <span className={`px-1.5 py-0.5 rounded-md border font-mono font-black text-[9.5px] ${sitMeta.badgeClass}`}>
                              {m.situationCode}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-white text-xs">
                            {m.dayName}, {m.formattedDate}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                            <span className="font-mono text-slate-500">{m.date}</span>
                            {rec ? (
                              <>
                                <span className="font-mono text-emerald-400 flex items-center gap-0.5">
                                  <Clock className="w-2.5 h-2.5" />
                                  {cleanTimeFormat(rec.time)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold uppercase text-[9px]">
                                  {rec.method}
                                </span>
                              </>
                            ) : isNeutralRow ? (
                              <span className={`px-1.5 py-0.5 rounded border font-bold text-[9px] ${sitMeta.badgeClass}`}>
                                {sitMeta.label} • Netral
                              </span>
                            ) : m.isEmptyTpMeeting ? (
                              <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35 font-bold text-[9px]">
                                TP • Tugas Mandiri (Belum Rekap)
                              </span>
                            ) : m.isBeforeJoinDate ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold text-[9px]">
                                Sebelum Masuk
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold text-[9px]">
                                Belum Tercatat
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (rec) {
                              onEditRecord(rec);
                            } else {
                              onOpenQuickCell({
                                studentId: student.id,
                                studentName: student.name,
                                nisn: student.nisn,
                                className: student.class,
                                date: m.date,
                                meetingNumber: m.meetingNumber,
                                existingRecord: rec,
                                isBeforeJoinDate: m.isBeforeJoinDate,
                                effectiveJoinDate: student.effectiveJoinDate
                              });
                            }
                          }}
                          className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer"
                          title={rec ? 'Edit Jam & Catatan' : 'Isi dengan Jam & Catatan Kustom'}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {rec && (
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec)}
                            className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
                            title="Hapus Log Pertemuan Ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {m.journalMateri && (
                      <div className="text-[11px] text-slate-300 flex items-start gap-1.5 bg-slate-950/70 px-2.5 py-1.5 rounded-xl border border-slate-800/80">
                        <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{m.journalMateri}</span>
                      </div>
                    )}

                    {rec?.note && (
                      <div className="text-[11px] text-slate-400 italic">
                        Catatan: {rec.note}
                      </div>
                    )}

                    {/* Tombol Status 1-Klik atau Label Netral Non-KBM */}
                    {isNeutralRow ? (
                      <div className={`px-3 py-2 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${sitMeta.badgeClass}`}>
                        <span className="font-bold">
                          [{m.situationCode}] {sitMeta.label} — Netral (tidak mempengaruhi % kehadiran)
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-5 gap-1.5">
                        {INLINE_STATUS_BUTTONS.map(btn => {
                          const isActive = rec?.status === btn.status;
                          return (
                            <button
                              key={btn.status}
                              type="button"
                              onClick={() => handleInlineStatusClick(m, btn.status)}
                              className={`py-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                                isActive
                                  ? btn.activeClass
                                  : `bg-slate-950 text-slate-400 border-slate-800 ${btn.idleHoverClass}`
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* TAMPILAN DESKTOP (Tabel Kronologis P1 → Pn) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 uppercase font-semibold text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4 w-20 text-center">Pertemuan</th>
                    <th className="py-3.5 px-4 min-w-[185px]">Hari & Tanggal</th>
                    <th className="py-3.5 px-4 min-w-[200px]">Materi Jurnal / Info Kelas</th>
                    <th className="py-3.5 px-4 min-w-[155px]">Jam & Catatan</th>
                    <th className="py-3.5 px-4 min-w-[260px]">Status (Edit Cepat 1-Klik)</th>
                    <th className="py-3.5 px-4 text-right w-28">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {displayedMeetings.map(m => {
                    const rec = m.existingRecord;
                    const sitMeta = MEETING_SITUATION_META[m.situationCode];
                    const hasSpecial = isSpecialSituation(m.situationCode);
                    const isNeutralRow = m.isNeutralNonKbm && !rec;

                    return (
                      <tr
                        key={m.date}
                        className={`transition-colors ${
                          isNeutralRow
                            ? 'bg-slate-950/50 hover:bg-slate-900/70'
                            : m.isEmptyTpMeeting
                              ? 'bg-teal-950/15 hover:bg-teal-950/25'
                              : !rec && !m.isBeforeJoinDate
                                ? 'bg-amber-950/10 hover:bg-amber-950/20'
                                : m.isBeforeJoinDate && !rec
                                  ? 'bg-slate-950/40 opacity-70 hover:opacity-100'
                                  : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="inline-flex items-center justify-center min-w-[38px] px-2 py-1 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 font-mono font-black text-xs">
                              P{m.meetingNumber}
                            </span>
                            {hasSpecial && (
                              <span
                                className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-md border font-mono font-black text-[9.5px] ${sitMeta.badgeClass}`}
                                title={sitMeta.label}
                              >
                                {m.situationCode}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-bold text-white">
                            {m.dayName}, {m.formattedDate}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] text-slate-500">{m.date}</span>
                            {rec ? (
                              <>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] font-semibold uppercase">
                                  {rec.method}
                                </span>
                                {rec.isOfflineQueued && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold inline-flex items-center gap-0.5">
                                    <WifiOff className="w-2.5 h-2.5" /> Offline
                                  </span>
                                )}
                              </>
                            ) : isNeutralRow ? (
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${sitMeta.badgeClass}`}>
                                {sitMeta.label}
                              </span>
                            ) : m.isEmptyTpMeeting ? (
                              <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35 text-[9px] font-bold">
                                TP • Tugas Mandiri (Belum Rekap)
                              </span>
                            ) : m.isBeforeJoinDate ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[9px] font-bold">
                                Sebelum Masuk
                              </span>
                            ) : m.isManualAdded ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold">
                                Tanggal Tambahan
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                                Belum Tercatat
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {m.journalMateri ? (
                            <div className="text-slate-200 flex items-start gap-1.5 max-w-[260px]">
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
                                  : 'Tanggal manual'}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {rec ? (
                            <div className="space-y-0.5">
                              <div className="font-mono font-bold text-emerald-400 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-500" />
                                <span>{cleanTimeFormat(rec.time)}</span>
                              </div>
                              {rec.note && (
                                <p className="text-[11px] text-slate-400 italic line-clamp-2 max-w-[200px]" title={rec.note}>
                                  {rec.note}
                                </p>
                              )}
                            </div>
                          ) : isNeutralRow ? (
                            <span className="text-slate-400 italic text-[11px]">
                              {m.situationNote || 'Non-KBM (Netral)'}
                            </span>
                          ) : m.isEmptyTpMeeting ? (
                            <span className="text-teal-300/80 italic text-[11px]">
                              Tugas Mandiri (belum direkap sekelas)
                            </span>
                          ) : (
                            <span className="text-slate-600 italic text-[11px]">Belum ada log</span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {isNeutralRow ? (
                            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-bold ${sitMeta.badgeClass}`}>
                              <span className="font-mono font-black">[{m.situationCode}]</span>
                              <span>{sitMeta.label} • Netral</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              {INLINE_STATUS_BUTTONS.map(btn => {
                                const isActive = rec?.status === btn.status;
                                return (
                                  <button
                                    key={btn.status}
                                    type="button"
                                    onClick={() => handleInlineStatusClick(m, btn.status)}
                                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                                      isActive
                                        ? btn.activeClass
                                        : `bg-slate-950 text-slate-400 border-slate-800 ${btn.idleHoverClass}`
                                    }`}
                                    title={
                                      isActive
                                        ? `Status saat ini: ${btn.status}`
                                        : `Set P${m.meetingNumber} (${m.date}) menjadi ${btn.status}`
                                    }
                                  >
                                    {btn.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (rec) {
                                  onEditRecord(rec);
                                } else {
                                  onOpenQuickCell({
                                    studentId: student.id,
                                    studentName: student.name,
                                    nisn: student.nisn,
                                    className: student.class,
                                    date: m.date,
                                    meetingNumber: m.meetingNumber,
                                    existingRecord: rec,
                                    isBeforeJoinDate: m.isBeforeJoinDate,
                                    effectiveJoinDate: student.effectiveJoinDate
                                  });
                                }
                              }}
                              title={rec ? 'Edit Detail Jam, Metode & Catatan' : 'Isi Presensi dengan Jam & Catatan Kustom'}
                              className="p-2 rounded-xl bg-amber-500/10 text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {rec ? (
                              <button
                                type="button"
                                onClick={() => onDeleteRecord(rec)}
                                title={`Hapus / Kosongkan Presensi P${m.meetingNumber}`}
                                className="p-2 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span
                                className="p-2 rounded-xl bg-slate-950/60 text-slate-700 inline-flex items-center justify-center"
                                title="Belum ada catatan untuk dihapus"
                              >
                                <RotateCcw className="w-3.5 h-3.5 opacity-40" />
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
