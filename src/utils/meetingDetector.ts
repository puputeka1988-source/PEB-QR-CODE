import { AttendanceRecord, MeetingSituationCode, Student, TeachingJournal } from '../types';
import { cleanDateFormat, formatIndonesianDayAndDate } from './formatters';

export interface MeetingSituationMetadata {
  code: MeetingSituationCode;
  shortLabel: string;
  label: string;
  description: string;
  isNeutralNonKbm: boolean; // true untuk KS, DL, LB (netral terhadap % kehadiran); false untuk NORMAL & TP
  defaultMateri: string;
  defaultMetode: string;
  defaultCatatan: string;
  // Tailwind classes untuk UI dark mode
  badgeClass: string;
  cellClass: string;
  headerClass: string;
  dotClass: string;
  // Inline colors untuk cetak HTML / PDF (terbaca jelas baik berwarna maupun hitam-putih)
  printBg: string;
  printColor: string;
  printBorder: string;
}

export const MEETING_SITUATION_META: Record<MeetingSituationCode, MeetingSituationMetadata> = {
  NORMAL: {
    code: 'NORMAL',
    shortLabel: 'KBM',
    label: 'KBM Normal',
    description: 'Pembelajaran tatap muka reguler, presensi siswa aktif (H/T/S/I/A).',
    isNeutralNonKbm: false,
    defaultMateri: '',
    defaultMetode: 'Diskusi Kelompok & Penugasan',
    defaultCatatan: 'Siswa mengikuti pembelajaran dengan tertib.',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    cellClass: 'bg-emerald-950/80 text-emerald-400 border-emerald-800/60',
    headerClass: 'text-purple-300',
    dotClass: 'bg-emerald-500',
    printBg: '#f0fdf4',
    printColor: '#166534',
    printBorder: '#86efac'
  },
  KS: {
    code: 'KS',
    shortLabel: 'KS',
    label: 'Kegiatan Sekolah',
    description: 'Agenda sekolah Non-KBM (upacara, lomba, classmeeting, PHBI/PHBN, ANBK). Netral terhadap % kehadiran.',
    isNeutralNonKbm: true,
    defaultMateri: 'Kegiatan Sekolah: [Nama Agenda / Peringatan / Classmeeting]',
    defaultMetode: 'Pendampingan siswa dalam agenda kegiatan sekolah (Non-KBM)',
    defaultCatatan: 'KBM reguler dialihkan ke kegiatan sekolah; presensi kelas ditandai KS (netral).',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    cellClass: 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60',
    headerClass: 'bg-cyan-950/50 text-cyan-300',
    dotClass: 'bg-cyan-400',
    printBg: '#ecfeff',
    printColor: '#0e7490',
    printBorder: '#67e8f9'
  },
  DL: {
    code: 'DL',
    shortLabel: 'DL',
    label: 'Guru Dinas Luar / Rapat',
    description: 'Guru bertugas di luar sekolah / rapat dinas / pelatihan tanpa presensi KBM kelas. Netral terhadap % kehadiran.',
    isNeutralNonKbm: true,
    defaultMateri: 'Guru Dinas Luar / Rapat Dinas: [Nama Kegiatan / Surat Tugas]',
    defaultMetode: 'Tidak ada KBM tatap muka (Guru melaksanakan dinas luar / rapat)',
    defaultCatatan: 'Guru melaksanakan tugas dinas luar; presensi kelas ditandai DL (netral).',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    cellClass: 'bg-orange-950/80 text-orange-300 border-orange-700/60',
    headerClass: 'bg-orange-950/50 text-orange-300',
    dotClass: 'bg-orange-400',
    printBg: '#fff7ed',
    printColor: '#c2410c',
    printBorder: '#fdba74'
  },
  TP: {
    code: 'TP',
    shortLabel: 'TP',
    label: 'Dinas Luar + Guru Piket / Tugas',
    description: 'Guru dinas luar, tetapi KBM tetap berjalan didampingi guru piket / tugas mandiri. Presensi siswa tetap aktif (H/T/S/I/A).',
    isNeutralNonKbm: false,
    defaultMateri: '[Materi Pokok] (Tugas Mandiri / Didampingi Guru Piket)',
    defaultMetode: 'Penugasan terstruktur / LKS / LMS dengan pendampingan Guru Piket',
    defaultCatatan: 'Guru dinas luar; kelas tetap berjalan kondusif dengan tugas mandiri / guru piket (TP).',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/35',
    cellClass: 'bg-teal-950/80 text-teal-300 border-teal-700/60',
    headerClass: 'bg-teal-950/40 text-teal-300',
    dotClass: 'bg-teal-400',
    printBg: '#f0fdfa',
    printColor: '#0f766e',
    printBorder: '#5eead4'
  },
  LB: {
    code: 'LB',
    shortLabel: 'LB',
    label: 'Hari Libur / Tanggal Merah',
    description: 'Hari libur nasional, cuti bersama, atau libur khusus sekolah. Netral terhadap % kehadiran.',
    isNeutralNonKbm: true,
    defaultMateri: 'Hari Libur Resmi: [Nama Hari Libur / Cuti Bersama]',
    defaultMetode: 'Tidak ada kegiatan KBM (Libur Resmi Kalender Pendidikan)',
    defaultCatatan: 'Sesuai SKB / Kalender Pendidikan; presensi kelas ditandai LB (netral).',
    badgeClass: 'bg-slate-600/30 text-slate-200 border-slate-500/50',
    cellClass: 'bg-slate-800/90 text-slate-200 border-slate-600/70',
    headerClass: 'bg-slate-800/60 text-slate-300',
    dotClass: 'bg-slate-400',
    printBg: '#f1f5f9',
    printColor: '#334155',
    printBorder: '#94a3b8'
  }
};

export const SPECIAL_SITUATION_CODES: MeetingSituationCode[] = ['KS', 'DL', 'TP', 'LB'];

export function isNeutralNonKbmSituation(code?: MeetingSituationCode | null): boolean {
  return code === 'KS' || code === 'DL' || code === 'LB';
}

export function isSpecialSituation(code?: MeetingSituationCode | null): boolean {
  return code === 'KS' || code === 'DL' || code === 'TP' || code === 'LB';
}

/**
 * Menentukan kode situasi pertemuan ('NORMAL' | 'KS' | 'DL' | 'TP' | 'LB') dari sebuah catatan Jurnal Mengajar.
 * Memprioritaskan field eksplisit `sessionSituation`, dan menyediakan deteksi fallback yang kompatibel
 * untuk jurnal lama yang dibuat sebelum fitur kode situasi ditambahkan.
 */
export function resolveJournalSituation(journal?: Partial<TeachingJournal> | null): MeetingSituationCode {
  if (!journal) return 'NORMAL';

  if (
    journal.sessionSituation === 'NORMAL' ||
    journal.sessionSituation === 'KS' ||
    journal.sessionSituation === 'DL' ||
    journal.sessionSituation === 'TP' ||
    journal.sessionSituation === 'LB'
  ) {
    return journal.sessionSituation;
  }

  // Fallback kompatibel untuk data jurnal historis
  const ketUpper = (journal.siswaTidakHadirKet || '').trim().toUpperCase();
  if (ketUpper === 'KS' || ketUpper === 'DL' || ketUpper === 'TP' || ketUpper === 'LB') {
    return ketUpper as MeetingSituationCode;
  }

  const text = `${journal.materi || ''} ${journal.metode || ''} ${journal.catatan || ''}`.toLowerCase();
  if (!text.trim()) return 'NORMAL';

  if (text.includes('libur') || text.includes('cuti bersama') || text.includes('tanggal merah')) {
    return 'LB';
  }

  const hasDinas =
    text.includes('dinas luar') ||
    text.includes('rapat dinas') ||
    text.includes('pelatihan') ||
    text.includes('bimtek') ||
    text.includes('mgmp') ||
    text.includes('workshop');

  const hasPiketOrTugas =
    text.includes('guru piket') ||
    text.includes('piket') ||
    text.includes('tugas mandiri') ||
    text.includes('asinkron') ||
    text.includes('asynchronous') ||
    text.includes('penugasan mandiri');

  if (hasDinas && hasPiketOrTugas) {
    return 'TP';
  }
  if (hasPiketOrTugas && !text.includes('tidak ada kbm')) {
    return 'TP';
  }
  if (hasDinas) {
    return 'DL';
  }

  if (
    text.includes('kegiatan sekolah') ||
    text.includes('non-kbm') ||
    text.includes('tidak ada kbm') ||
    text.includes('classmeeting') ||
    text.includes('upacara') ||
    text.includes('porseni') ||
    text.includes('peringatan hari') ||
    text.includes('gladi anbk')
  ) {
    return 'KS';
  }

  return 'NORMAL';
}

export interface ResolvedDateSituation {
  code: MeetingSituationCode;
  note: string;
  materi: string;
  journalId?: string;
  isNeutralNonKbm: boolean;
}

/**
 * Mencari informasi situasi pertemuan untuk kombinasi kelas + tanggal (atau agregat semua kelas pada tanggal tersebut).
 */
export function resolveMeetingSituationForClassAndDate(
  journals: TeachingJournal[],
  date: string,
  className?: string
): ResolvedDateSituation {
  const cleanD = cleanDateFormat(date);
  const normalizedClass = (className || '').trim().toLowerCase();

  const matchingJournals = journals.filter(j => {
    if (cleanDateFormat(j.date) !== cleanD) return false;
    if (!normalizedClass || normalizedClass === 'semua') return true;
    return (j.kelas || '').trim().toLowerCase() === normalizedClass;
  });

  if (matchingJournals.length === 0) {
    return {
      code: 'NORMAL',
      note: '',
      materi: '',
      isNeutralNonKbm: false
    };
  }

  // Prioritaskan jurnal dengan kode situasi khusus (KS, DL, LB, TP) jika ada lebih dari satu
  const prioritized =
    matchingJournals.find(j => isNeutralNonKbmSituation(resolveJournalSituation(j))) ||
    matchingJournals.find(j => isSpecialSituation(resolveJournalSituation(j))) ||
    matchingJournals[0];

  const code = resolveJournalSituation(prioritized);
  return {
    code,
    note: prioritized.sessionSituationNote || prioritized.catatan || prioritized.materi || '',
    materi: prioritized.materi || '',
    journalId: prioritized.id,
    isNeutralNonKbm: isNeutralNonKbmSituation(code)
  };
}

export interface DetectedClassMeeting {
  date: string; // YYYY-MM-DD
  dayName: string;
  formattedDate: string;
  classmateCount: number;
  journalMateri?: string;
  journalMapel?: string;
  journalId?: string;
  situationCode: MeetingSituationCode;
  situationNote?: string;
  isNeutralNonKbm: boolean;
  source: 'attendance' | 'journal' | 'both';
}

export interface EmptyTpMeetingItem {
  date: string;
  dayName: string;
  formattedDate: string;
  kelas: string;
  materi: string;
  journalId: string;
  activeStudentCount: number;
}

/**
 * Mengecek apakah pada kombinasi tanggal + kelas sudah ada minimal 1 catatan presensi siswa.
 */
export function hasAnyClassAttendanceOnDate(
  attendance: AttendanceRecord[],
  students: Student[],
  date: string,
  className: string
): boolean {
  const cleanD = cleanDateFormat(date);
  const normalizedClass = (className || '').trim().toLowerCase();
  if (!cleanD || !normalizedClass) return false;

  const classStudentIds = new Set<string>();
  const classStudentNisns = new Set<string>();
  students.forEach(s => {
    if ((s.class || '').trim().toLowerCase() === normalizedClass) {
      if (s.id) classStudentIds.add(s.id);
      if (s.nisn) classStudentNisns.add(s.nisn);
    }
  });

  return attendance.some(rec => {
    if (cleanDateFormat(rec.date) !== cleanD) return false;
    if ((rec.class || '').trim().toLowerCase() === normalizedClass) return true;
    if (rec.studentId && classStudentIds.has(rec.studentId)) return true;
    if (rec.nisn && classStudentNisns.has(rec.nisn)) return true;
    return false;
  });
}

/**
 * Mendeteksi seluruh pertemuan bertanda TP (Dinas Luar + Guru Piket / Tugas Mandiri)
 * yang belum memiliki satu pun catatan presensi siswa di kelas terkait.
 */
export function detectEmptyTpMeetings(
  journals: TeachingJournal[],
  attendance: AttendanceRecord[],
  students: Student[],
  filter?: { className?: string; startDate?: string; endDate?: string }
): EmptyTpMeetingItem[] {
  const targetClassNorm = filter?.className && filter.className !== 'SEMUA'
    ? filter.className.trim().toLowerCase()
    : '';
  const startBound = filter?.startDate ? cleanDateFormat(filter.startDate) : '';
  const endBound = filter?.endDate ? cleanDateFormat(filter.endDate) : '';

  const seen = new Set<string>();
  const results: EmptyTpMeetingItem[] = [];

  journals.forEach(j => {
    const code = resolveJournalSituation(j);
    if (code !== 'TP') return;

    const cleanD = cleanDateFormat(j.date);
    const cls = (j.kelas || '').trim();
    if (!cleanD || cleanD.length !== 10 || !cls) return;
    if (targetClassNorm && cls.toLowerCase() !== targetClassNorm) return;
    if (startBound && cleanD < startBound) return;
    if (endBound && cleanD > endBound) return;

    const key = `${cleanD}_${cls.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);

    if (hasAnyClassAttendanceOnDate(attendance, students, cleanD, cls)) return;

    const activeStudentCount = students.filter(
      s => (s.class || '').trim().toLowerCase() === cls.toLowerCase() && s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'
    ).length;

    const idn = formatIndonesianDayAndDate(cleanD);
    results.push({
      date: cleanD,
      dayName: idn.day || '',
      formattedDate: idn.formattedDate || cleanD,
      kelas: cls,
      materi: j.materi || MEETING_SITUATION_META.TP.label,
      journalId: j.id,
      activeStudentCount
    });
  });

  return results.sort((a, b) => b.date.localeCompare(a.date) || a.kelas.localeCompare(b.kelas, 'id', { numeric: true }));
}

export interface StudentMeetingAnalysisItem extends DetectedClassMeeting {
  meetingNumber: number;
  existingRecord?: AttendanceRecord;
  isBeforeJoinDate: boolean;
  isEmptyTpMeeting: boolean;
  isManualAdded?: boolean;
}

export interface StudentMeetingSummary {
  allMeetings: StudentMeetingAnalysisItem[];
  missingMeetings: StudentMeetingAnalysisItem[];
  preJoinMeetings: StudentMeetingAnalysisItem[];
  nonKbmMeetings: StudentMeetingAnalysisItem[];
  emptyTpMeetings: StudentMeetingAnalysisItem[];
  recordedMeetings: StudentMeetingAnalysisItem[];
  totalClassMeetings: number;
  eligibleMeetingsCount: number;
  recordedCount: number;
  missingCount: number;
  nonKbmCount: number;
  emptyTpCount: number;
}

/**
 * Menormalkan jam masuk sekolah dari pengaturan (mis. "07:00" atau "07.00") menjadi format "HH:mm:00"
 */
export function normalizeDefaultJamMasuk(jamMasuk?: string): string {
  const raw = (jamMasuk || '07:00').trim().replace('.', ':');
  const parts = raw.split(':');
  const h = (parts[0] || '07').padStart(2, '0');
  const m = (parts[1] || '00').padStart(2, '0');
  const s = parts[2] ? parts[2].padStart(2, '0') : '00';
  return `${h}:${m}:${s}`;
}

/**
 * Mendeteksi seluruh tanggal pertemuan yang pernah berlangsung pada suatu kelas
 * dengan menggabungkan riwayat presensi teman sekelas dan catatan Jurnal Mengajar kelas tersebut,
 * termasuk kode situasi pertemuan (KS, DL, TP, LB).
 */
export function detectClassMeetings(
  className: string,
  attendance: AttendanceRecord[],
  journals: TeachingJournal[],
  students: Student[],
  dateRange?: { startDate?: string; endDate?: string }
): DetectedClassMeeting[] {
  const normalizedClass = (className || '').trim().toLowerCase();
  if (!normalizedClass) return [];

  const startBound = dateRange?.startDate ? cleanDateFormat(dateRange.startDate) : '';
  const endBound = dateRange?.endDate ? cleanDateFormat(dateRange.endDate) : '';

  const isWithinRange = (d: string) => {
    if (!d || d.length !== 10) return false;
    if (startBound && d < startBound) return false;
    if (endBound && d > endBound) return false;
    return true;
  };

  // Kumpulkan ID dan NISN seluruh siswa di kelas tersebut untuk pencocokan cepat
  const classStudentIds = new Set<string>();
  const classStudentNisns = new Set<string>();
  students.forEach(s => {
    if ((s.class || '').trim().toLowerCase() === normalizedClass) {
      if (s.id) classStudentIds.add(s.id);
      if (s.nisn) classStudentNisns.add(s.nisn);
    }
  });

  const dateMap = new Map<
    string,
    {
      classmateSet: Set<string>;
      journalMateri?: string;
      journalMapel?: string;
      journalId?: string;
      situationCode: MeetingSituationCode;
      situationNote?: string;
      hasAttendance: boolean;
      hasJournal: boolean;
    }
  >();

  // 1. Pindai dari seluruh catatan presensi kelas
  attendance.forEach(rec => {
    const cleanDate = cleanDateFormat(rec.date);
    if (!isWithinRange(cleanDate)) return;

    const matchByClass = (rec.class || '').trim().toLowerCase() === normalizedClass;
    const matchByStudent =
      (rec.studentId && classStudentIds.has(rec.studentId)) ||
      (rec.nisn && classStudentNisns.has(rec.nisn));

    if (!matchByClass && !matchByStudent) return;

    let entry = dateMap.get(cleanDate);
    if (!entry) {
      entry = {
        classmateSet: new Set<string>(),
        situationCode: 'NORMAL',
        hasAttendance: false,
        hasJournal: false
      };
      dateMap.set(cleanDate, entry);
    }
    entry.hasAttendance = true;
    entry.classmateSet.add(rec.studentId || rec.nisn || rec.id);
  });

  // 2. Pindai dari Jurnal Mengajar kelas
  journals.forEach(j => {
    const cleanDate = cleanDateFormat(j.date);
    if (!isWithinRange(cleanDate)) return;
    if ((j.kelas || '').trim().toLowerCase() !== normalizedClass) return;

    let entry = dateMap.get(cleanDate);
    if (!entry) {
      entry = {
        classmateSet: new Set<string>(),
        situationCode: 'NORMAL',
        hasAttendance: false,
        hasJournal: false
      };
      dateMap.set(cleanDate, entry);
    }
    entry.hasJournal = true;
    const resolvedCode = resolveJournalSituation(j);

    // Jika entry masih NORMAL atau jurnal ini punya kode khusus, prioritaskan jurnal tersebut
    if (entry.situationCode === 'NORMAL' || isSpecialSituation(resolvedCode)) {
      entry.situationCode = resolvedCode;
      entry.situationNote = j.sessionSituationNote || j.catatan || j.materi || undefined;
      entry.journalId = j.id;
      if (j.materi) entry.journalMateri = j.materi;
      if (j.mapel) entry.journalMapel = j.mapel;
    } else {
      if (!entry.journalMateri && j.materi) entry.journalMateri = j.materi;
      if (!entry.journalMapel && j.mapel) entry.journalMapel = j.mapel;
      if (!entry.journalId) entry.journalId = j.id;
    }
  });

  return Array.from(dateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => {
      const idn = formatIndonesianDayAndDate(date);
      const source: 'attendance' | 'journal' | 'both' =
        info.hasAttendance && info.hasJournal
          ? 'both'
          : info.hasJournal
            ? 'journal'
            : 'attendance';

      return {
        date,
        dayName: idn.day || '',
        formattedDate: idn.formattedDate || date,
        classmateCount: info.classmateSet.size,
        journalMateri: info.journalMateri,
        journalMapel: info.journalMapel,
        journalId: info.journalId,
        situationCode: info.situationCode,
        situationNote: info.situationNote,
        isNeutralNonKbm: isNeutralNonKbmSituation(info.situationCode),
        source
      };
    });
}

/**
 * Menganalisis status kehadiran seorang siswa terhadap seluruh pertemuan kelas yang terdeteksi,
 * sekaligus memisahkan pertemuan kosong, sudah tercatat, hari Non-KBM (KS/DL/LB),
 * dan pertemuan sebelum Tanggal Efektif Masuk.
 */
export function analyzeStudentMeetings(
  student: Student,
  attendance: AttendanceRecord[],
  journals: TeachingJournal[],
  students: Student[],
  options?: {
    startDate?: string;
    endDate?: string;
    extraManualDates?: string[];
  }
): StudentMeetingSummary {
  const detected = detectClassMeetings(student.class, attendance, journals, students, {
    startDate: options?.startDate,
    endDate: options?.endDate
  });

  // Tambahkan tanggal manual tambahan jika admin menambah tanggal di luar deteksi otomatis
  const detectedMap = new Map<string, DetectedClassMeeting & { isManualAdded?: boolean }>();
  detected.forEach(m => detectedMap.set(m.date, m));

  (options?.extraManualDates || []).forEach(rawDate => {
    const cleanDate = cleanDateFormat(rawDate);
    if (cleanDate && cleanDate.length === 10 && !detectedMap.has(cleanDate)) {
      const idn = formatIndonesianDayAndDate(cleanDate);
      detectedMap.set(cleanDate, {
        date: cleanDate,
        dayName: idn.day || '',
        formattedDate: idn.formattedDate || cleanDate,
        classmateCount: 0,
        situationCode: 'NORMAL',
        isNeutralNonKbm: false,
        source: 'attendance',
        isManualAdded: true
      });
    }
  });

  // Peta presensi milik siswa ini berdasarkan tanggal
  const studentRecordByDate = new Map<string, AttendanceRecord>();
  attendance.forEach(a => {
    if ((a.studentId === student.id || (a.nisn && a.nisn === student.nisn)) && a.date) {
      studentRecordByDate.set(cleanDateFormat(a.date), a);
    }
  });

  const joinDate = student.effectiveJoinDate ? cleanDateFormat(student.effectiveJoinDate) : '';

  const allMeetings: StudentMeetingAnalysisItem[] = Array.from(detectedMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m, idx) => {
      const existingRecord = studentRecordByDate.get(m.date);
      const isBeforeJoinDate = Boolean(joinDate && m.date < joinDate);
      const isEmptyTpMeeting = Boolean(m.situationCode === 'TP' && m.classmateCount === 0 && !existingRecord);
      return {
        ...m,
        meetingNumber: idx + 1,
        existingRecord,
        isBeforeJoinDate,
        isEmptyTpMeeting
      };
    });

  const nonKbmMeetings = allMeetings.filter(m => m.isNeutralNonKbm && !m.existingRecord);
  const emptyTpMeetings = allMeetings.filter(m => m.isEmptyTpMeeting);
  const preJoinMeetings = allMeetings.filter(m => m.isBeforeJoinDate && !m.existingRecord && !m.isNeutralNonKbm && !m.isEmptyTpMeeting);
  const recordedMeetings = allMeetings.filter(m => Boolean(m.existingRecord));
  const missingMeetings = allMeetings.filter(m => !m.existingRecord && !m.isBeforeJoinDate && !m.isNeutralNonKbm && !m.isEmptyTpMeeting);

  return {
    allMeetings,
    missingMeetings,
    preJoinMeetings,
    nonKbmMeetings,
    emptyTpMeetings,
    recordedMeetings,
    totalClassMeetings: allMeetings.length,
    eligibleMeetingsCount: allMeetings.length - preJoinMeetings.length - nonKbmMeetings.length - emptyTpMeetings.length,
    recordedCount: recordedMeetings.length,
    missingCount: missingMeetings.length,
    nonKbmCount: nonKbmMeetings.length,
    emptyTpCount: emptyTpMeetings.length
  };
}
