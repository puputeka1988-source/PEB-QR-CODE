import { AttendanceRecord, Student, TeachingJournal } from '../types';
import { cleanDateFormat, formatIndonesianDayAndDate } from './formatters';

export interface DetectedClassMeeting {
  date: string; // YYYY-MM-DD
  dayName: string;
  formattedDate: string;
  classmateCount: number;
  journalMateri?: string;
  journalMapel?: string;
  source: 'attendance' | 'journal' | 'both';
}

export interface StudentMeetingAnalysisItem extends DetectedClassMeeting {
  meetingNumber: number;
  existingRecord?: AttendanceRecord;
  isBeforeJoinDate: boolean;
  isManualAdded?: boolean;
}

export interface StudentMeetingSummary {
  allMeetings: StudentMeetingAnalysisItem[];
  missingMeetings: StudentMeetingAnalysisItem[];
  preJoinMeetings: StudentMeetingAnalysisItem[];
  recordedMeetings: StudentMeetingAnalysisItem[];
  totalClassMeetings: number;
  eligibleMeetingsCount: number;
  recordedCount: number;
  missingCount: number;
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
 * dengan menggabungkan riwayat presensi teman sekelas dan catatan Jurnal Mengajar kelas tersebut.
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
        hasAttendance: false,
        hasJournal: false
      };
      dateMap.set(cleanDate, entry);
    }
    entry.hasJournal = true;
    if (!entry.journalMateri && j.materi) {
      entry.journalMateri = j.materi;
    }
    if (!entry.journalMapel && j.mapel) {
      entry.journalMapel = j.mapel;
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
        source
      };
    });
}

/**
 * Menganalisis status kehadiran seorang siswa terhadap seluruh pertemuan kelas yang terdeteksi,
 * sekaligus memisahkan pertemuan kosong, sudah tercatat, dan pertemuan sebelum Tanggal Efektif Masuk.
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
      return {
        ...m,
        meetingNumber: idx + 1,
        existingRecord,
        isBeforeJoinDate
      };
    });

  const preJoinMeetings = allMeetings.filter(m => m.isBeforeJoinDate && !m.existingRecord);
  const recordedMeetings = allMeetings.filter(m => Boolean(m.existingRecord));
  const missingMeetings = allMeetings.filter(m => !m.existingRecord && !m.isBeforeJoinDate);

  return {
    allMeetings,
    missingMeetings,
    preJoinMeetings,
    recordedMeetings,
    totalClassMeetings: allMeetings.length,
    eligibleMeetingsCount: allMeetings.length - preJoinMeetings.length,
    recordedCount: recordedMeetings.length,
    missingCount: missingMeetings.length
  };
}
