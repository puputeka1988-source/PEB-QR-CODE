import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo, useRef } from 'react';
import { useTheme } from './ThemeContext';
import { Student, StudentStatus, StudentClassHistoryEntry, ClassGroup, PromotionBatch, PromotionBatchEntry, PromotionTrackType, PromotionDecisionAction, AttendanceRecord, AppSettings, TabType, ToastNotification, AttendanceStatus, TeachingJournal, MeetingSituationCode, ThemeMode, ThemeAccent, ThemeFont, ThemeFontSize, ThemeContrastMode, ThemeFontWeight, AcademicYear, ClassGradeSheet, TeachingScheduleItem, Announcement, OfflineQueueItem, BiometricDeviceRecord, CloudAdminUser, RenameClassScopeOptions, RenameClassImpactSummary, RenameClassResult } from '../types';
import { INITIAL_STUDENTS, generateSampleAttendance, INITIAL_ACADEMIC_YEARS, INITIAL_TEACHING_SCHEDULES, INITIAL_ANNOUNCEMENTS } from '../utils/sampleData';
import { audioFeedback } from '../utils/audio';
import { cleanDateFormat, cleanTimeFormat, sortStudents, formatIndonesianDayAndDate, getCurrentDateInTimezone, getCurrentTimeInTimezone, formatTimeWithTimezone, getTimezoneIana } from '../utils/formatters';
import { MEETING_SITUATION_META, isNeutralNonKbmSituation, normalizeDefaultJamMasuk, resolveJournalSituation } from '../utils/meetingDetector';
import { applyThemeCustomColors } from '../utils/themeUtils';
import {
  registerBiometricDevice,
  verifySecurityPin,
  hashSecurityPin,
  getLocalBiometricDeviceUid,
  setLocalBiometricDeviceIdentity,
  clearLocalBiometricDeviceIdentity,
  detectCurrentDeviceMeta
} from '../utils/biometricAuth';
import { 
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, query, where, getDoc
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { db, auth, googleProvider } from '../lib/firebase';
import { 
  safeFirestoreWrite, executeChunkedBatch, OperationType, handleFirestoreError 
} from '../lib/firestoreWriter';
import { 
  FullBackupPayload, createBackupPayload, downloadBackupJson, 
  saveAutoSnapshot, getAutoSnapshot 
} from '../utils/backupRestore';
import {
  DEFAULT_RENAME_CLASS_SCOPE,
  appendRenameHistoryEntry,
  buildGradeSheetDocId,
  classKeyLower,
  computeRenameClassImpact,
  isInactiveStudentStatus,
  mergeGradeSheetData,
  renameClassInKokurikulerMap,
  renameClassInLocalDraft,
  trimClassName
} from '../utils/classRenameHelper';

const generateId = () => 'id-' + Math.random().toString(36).substring(2, 9);
const getTodayString = (tz?: 'WIB' | 'WITA' | 'WIT' | string) => getCurrentDateInTimezone(tz);

export const getGradeSheetDocId = (kelas: string, semester: string, tahunAjaran: string): string =>
  buildGradeSheetDocId(kelas, semester, tahunAjaran);

function sanitizeForFirestore<T extends Record<string, any>>(obj: T): T {
  const clean: any = {};
  Object.keys(obj).forEach(key => {
    if (obj[key] !== undefined) {
      clean[key] = obj[key];
    }
  });
  return clean;
}

function deepSanitizeForFirestore<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => deepSanitizeForFirestore(item)) as any;
  }
  const clean: any = {};
  Object.keys(obj as any).forEach(key => {
    const val = (obj as any)[key];
    if (val !== undefined) {
      clean[key] = typeof val === 'object' && val !== null ? deepSanitizeForFirestore(val) : val;
    }
  });
  return clean;
}

interface AppContextType {
  today: string;
  students: Student[];
  attendance: AttendanceRecord[];
  journals: TeachingJournal[];
  academicYears: AcademicYear[];
  activeAcademicYear: AcademicYear | undefined;
  settings: AppSettings;
  gradeSheets: ClassGradeSheet[];
  getGradeSheet: (kelas: string, semester: string, tahunAjaran: string) => ClassGradeSheet | undefined;
  saveGradeSheet: (sheet: ClassGradeSheet) => Promise<{ success: boolean; message: string }>;
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  previousTab: TabType | null;
  navigateBack: () => void;
  navigateToDashboard: () => void;
  canNavigateBack: boolean;
  activeSubTabs: Record<TabType, string>;
  getActiveSubTab: (tab: TabType) => string;
  setActiveSubTab: (tab: TabType, subTab: string) => void;
  navigateToSubTab: (tab: TabType, subTab: string) => void;
  cameraModalOpen: boolean;
  setCameraModalOpen: (open: boolean) => void;
  filterDate: string;
  setFilterDate: (date: string) => void;
  toast: ToastNotification | null;
  showToast: (message: string, type?: ToastNotification['type']) => void;
  markAttendanceByNisn: (
    nisn: string,
    method?: 'QR Code' | 'Manual',
    forceStatus?: AttendanceStatus,
    note?: string,
    customTime?: string,
    customDate?: string,
    allowOverwrite?: boolean
  ) => { success: boolean; isDuplicate?: boolean; message: string; student?: Student; record?: AttendanceRecord };
  resetAttendanceByNisnAndDate: (nisn: string, customDate?: string) => { success: boolean; message: string };
  backfillStudentAttendance: (
    studentId: string,
    entries: Array<{ date: string; status: AttendanceStatus; time?: string; note?: string }>,
    options?: { overwriteExisting?: boolean; syncJournals?: boolean; defaultNote?: string; defaultTime?: string }
  ) => Promise<{ success: boolean; createdCount: number; updatedCount: number; skippedCount: number; syncedJournalsCount: number; message: string }>;
  backfillTargetStudentId: string | null;
  setBackfillTargetStudentId: (studentId: string | null) => void;
  openBackfillForStudent: (studentId: string) => void;
  addStudent: (newStudent: Omit<Student, 'id'>) => Student;
  addStudentsBulk: (newStudents: Omit<Student, 'id'>[]) => number;
  updateStudent: (id: string, updated: Partial<Student>, options?: { cascadeAttendance?: boolean }) => void;
  updateStudentStatus: (id: string, status: StudentStatus, statusReason?: string, statusDate?: string) => void;
  deleteStudent: (id: string) => void;
  deleteStudentsBulk: (ids: string[]) => void;
  classGroups: ClassGroup[];
  addClassGroup: (group: Omit<ClassGroup, 'id' | 'createdAt' | 'updatedAt'>) => ClassGroup;
  addClassGroupsBulk: (groups: Array<Omit<ClassGroup, 'id' | 'createdAt' | 'updatedAt'>>) => ClassGroup[];
  updateClassGroup: (id: string, updatedFields: Partial<ClassGroup>) => void;
  deleteClassGroup: (id: string) => void;
  previewRenameClass: (oldName: string, newName: string, options?: Partial<RenameClassScopeOptions>) => RenameClassImpactSummary;
  renameClassAcrossApp: (oldName: string, newName: string, options?: Partial<RenameClassScopeOptions>, meta?: { skipHistory?: boolean }) => Promise<RenameClassResult>;
  promotionBatches: PromotionBatch[];
  applyPromotionBatch: (params: {
    title: string;
    track: PromotionTrackType;
    fromAcademicYear: string;
    toAcademicYear: string;
    toSemester?: string;
    effectiveDate: string;
    decisions: Array<{
      studentId: string;
      action: PromotionDecisionAction;
      toClass: string;
      specializationLabel?: string;
      note?: string;
    }>;
    updateEffectiveJoinDate?: boolean;
    notes?: string;
  }) => Promise<{ success: boolean; batch?: PromotionBatch; affectedCount: number; message: string }>;
  rollbackPromotionBatch: (batchId: string) => Promise<{ success: boolean; restoredCount: number; message: string }>;
  deleteAttendance: (id: string) => void;
  clearAttendanceForClassAndDate: (targetDate: string, targetKelas: string) => { count: number; success: boolean };
  updateAttendanceStatus: (id: string, newStatus: AttendanceStatus, note?: string) => void;
  editAttendanceRecord: (id: string, updatedFields: Partial<AttendanceRecord>) => void;
  addJournal: (newJournal: Omit<TeachingJournal, 'id'>) => TeachingJournal;
  updateJournal: (id: string, updatedFields: Partial<TeachingJournal>) => void;
  deleteJournal: (id: string) => void;
  markClassMeetingSituation: (params: {
    date: string;
    targetClasses: string[];
    situationCode: MeetingSituationCode;
    title?: string;
    metode?: string;
    note?: string;
    mapel?: string;
    clearExistingAttendance?: boolean;
  }) => Promise<{ success: boolean; createdCount: number; updatedCount: number; clearedAttendanceCount: number; message: string }>;
  fillClassAttendanceForTp: (params: {
    date: string;
    targetClasses: string[];
    defaultStatus?: AttendanceStatus;
    exceptions?: Record<string, AttendanceStatus>;
    note?: string;
    time?: string;
    overwriteExisting?: boolean;
    syncJournals?: boolean;
  }) => Promise<{ success: boolean; createdCount: number; updatedCount: number; skippedCount: number; message: string }>;
  syncJournalAttendanceForClassAndDate: (targetDate: string, targetKelas: string, customAtt?: AttendanceRecord[], customStudents?: Student[]) => boolean;
  syncAllJournalsWithAttendance: () => number;
  teachingSchedules: TeachingScheduleItem[];
  addTeachingSchedule: (item: Omit<TeachingScheduleItem, 'id'>) => TeachingScheduleItem;
  updateTeachingSchedule: (id: string, updatedFields: Partial<TeachingScheduleItem>) => void;
  deleteTeachingSchedule: (id: string) => void;
  resetTeachingSchedules: () => void;
  addAcademicYear: (year: Omit<AcademicYear, 'id' | 'createdAt'>) => AcademicYear;
  updateAcademicYear: (id: string, updatedFields: Partial<AcademicYear>) => void;
  deleteAcademicYear: (id: string) => void;
  setActiveAcademicYear: (id: string) => void;
  toggleArchiveAcademicYear: (id: string) => void;
  targetJournalClass: string | null;
  setTargetJournalClass: (cls: string | null) => void;
  openJournalForClass: (className: string) => void;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setThemeAccent: (accent: ThemeAccent) => void;
  setThemeCustomAccent: (hex: string) => void;
  setThemeFont: (font: ThemeFont) => void;
  setThemeFontSize: (size: ThemeFontSize) => void;
  setThemeContrastMode: (mode: ThemeContrastMode) => void;
  setThemeFontWeight: (weight: ThemeFontWeight) => void;
  effectiveTheme: 'dark' | 'light';
  resetToSampleData: () => void;
  syncRecordToSheets: (record: AttendanceRecord) => Promise<boolean>;
  syncStudentsToSheets: (students: Student[]) => Promise<boolean>;
  syncSettingsToSheets: (settings: AppSettings) => Promise<boolean>;
  pullDataFromSheets: (showNotification?: boolean) => Promise<boolean>;
  isPullingFromSheets: boolean;
  selectedStudentForCard: Student | null;
  setSelectedStudentForCard: (student: Student | null) => void;
  isLoggedIn: boolean;
  login: (u: string, p: string) => boolean | { requires2FA: boolean };
  loginWithGoogle: () => Promise<{ success: boolean; requires2FA?: boolean; message?: string }>;
  verify2FA: (pin?: string, isBiometricSuccess?: boolean, matchedCredentialId?: string) => Promise<boolean>;
  cancel2FA: () => void;
  is2FAPending: boolean;
  logout: () => void;
  // Cloud Identity (Firebase Auth) & Multi-Device Biometric Management (Option A)
  cloudUser: CloudAdminUser | null;
  isAuthReady: boolean;
  activeAccountUid: string;
  biometricDevices: BiometricDeviceRecord[];
  localBiometricDeviceUid: string | null;
  linkGoogleCloudAccount: () => Promise<{ success: boolean; message?: string }>;
  unlinkGoogleCloudAccount: () => Promise<void>;
  registerNewBiometricDevice: (label: string, notes?: string) => Promise<{ success: boolean; device?: BiometricDeviceRecord; error?: string }>;
  updateBiometricDevice: (deviceId: string, updates: { label?: string; notes?: string; isActive?: boolean }) => Promise<boolean>;
  deleteBiometricDevice: (deviceId: string, securityPinInput: string) => Promise<{ success: boolean; message: string }>;
  verifyAdminPin: (pin: string) => Promise<boolean>;
  saveAdminSecurityPin: (pin: string) => Promise<void>;
  // Announcements and Broadcasts
  announcements: Announcement[];
  addAnnouncement: (item: Omit<Announcement, 'id' | 'createdAt' | 'date' | 'time'> & { date?: string; time?: string }) => Announcement;
  updateAnnouncement: (id: string, updatedFields: Partial<Announcement>) => void;
  deleteAnnouncement: (id: string) => void;
  markAnnouncementAsRead: (announcementId: string, readerKey: string, readerName?: string, readerClass?: string, role?: 'student' | 'admin' | 'teacher') => void;
  getUnreadAnnouncementsForStudent: (student: Student) => Announcement[];
  getUnreadAnnouncementsForAdmin: () => Announcement[];
  getAnnouncementsForStudent: (student: Student) => Announcement[];
  markAllAnnouncementsAsReadForStudent: (student: Student) => void;
  markAllAnnouncementsAsReadForAdmin: () => void;
  // Student Portal Auth & State
  loggedInStudent: Student | null;
  isStudentLoggedIn: boolean;
  studentLogin: (nisn: string, pinOrBirthDate?: string) => { success: boolean; message: string; student?: Student };
  studentLogout: () => void;
  updateStudentProfile: (studentId: string, profileData: Partial<Student>) => Promise<boolean>;
  resetStudentPin: (studentId: string, customPin?: string) => { success: boolean; pin: string };
  // Kiosk Mode & Fullscreen Lobby State
  isKioskMode: boolean;
  setIsKioskMode: (val: boolean) => void;
  // Backup & Restore 1-Klik Engine
  exportBackupJson: () => void;
  restoreFullBackup: (payload: FullBackupPayload, mode: 'overwrite' | 'merge') => Promise<{ success: boolean; message: string }>;
  autoSnapshot: FullBackupPayload | null;
  refreshAutoSnapshot: () => void;
  // Offline Presence Scanner & Queue Synchronization
  isOnline: boolean;
  offlineQueue: OfflineQueueItem[];
  isQueueSyncing: boolean;
  lastSyncTimestamp: string | null;
  syncOfflineQueue: () => Promise<{ success: boolean; syncedCount: number; failedCount: number }>;
  clearSyncedOfflineQueue: () => void;
  removeOfflineQueueItem: (id: string) => void;
  retryOfflineQueueItem: (id: string) => Promise<boolean>;
  isOfflineQueueModalOpen: boolean;
  setIsOfflineQueueModalOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const DUMMY_CLASSES_SET = new Set(['X IPA 1', 'X IPA 2', 'XI IPS 1', 'XI IPS 2']);

const DEFAULT_SETTINGS: AppSettings = {
  instansiProvinsi: 'PEMERINTAH DAERAH PROVINSI',
  instansiKabupaten: 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
  sekolah: 'SMA Negeri 1 Kita',
  npsn: '20261988',
  alamat: 'Jl. Pendidikan No. 45, Kota Edukasi',
  logoKiriUrl: '',
  logoKananUrl: '',
  logoUrl: '',
  jamMasuk: '07:00',
  jamTerlambat: '07:15',
  timezone: 'WIB',
  spreadsheetUrl: '',
  enableSound: true,
  adminUsername: 'admin',
  adminPassword: 'admin123',
  namaGuru: 'Ahmad Subagja, S.Kom',
  nip: '19880512 201503 1 004',
  mataPelajaran: 'Informatika & Pemrograman',
  jabatan: 'Guru Mata Pelajaran & Admin Presensi',
  guruPhone: '081234567890',
  guruPhotoUrl: '',
  guruBio: 'Pengampu mata pelajaran Informatika dan pengelola sistem presensi QR sekolah.',
  ttdGuruUrl: '',
  namaKepalaSekolah: 'Drs. H. Ahmad Dahlan, M.Pd',
  nipKepalaSekolah: '19700101 199503 1 001',
  jabatanKepalaSekolah: 'Kepala Sekolah',
  ttdKepalaSekolahUrl: '',
  kotaTandaTangan: 'Bula',
  semester: '1 (Ganjil)',
  tahunAjaran: '2025/2026',
  themeMode: 'dark',
  themeAccent: 'emerald',
  idleTimeoutAdminMinutes: 20,
  idleTimeoutStudentMinutes: 10,
  idleTimeoutWarningSeconds: 60
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [today, setToday] = useState<string>(getTodayString);

  // Otomatis memperbarui 'today' dan 'filterDate' ketika tanggal berganti (contoh: tengah malam atau ketika tab dibuka kembali)
  useEffect(() => {
    const checkDateRollover = () => {
      const currentRealToday = getTodayString(settings?.timezone);
      setToday(prevToday => {
        if (prevToday !== currentRealToday) {
          setFilterDate(prevFilterDate => {
            // Jika tanggal filter pengguna sebelumnya adalah tanggal hari sebelumnya, otomatis perbarui ke hari ini yang baru
            if (prevFilterDate === prevToday || !prevFilterDate) {
              return currentRealToday;
            }
            return prevFilterDate;
          });
          return currentRealToday;
        }
        return prevToday;
      });
    };

    // Cek setiap 5 detik
    const intervalId = setInterval(checkDateRollover, 5000);

    // Cek setiap kali tab/jendela kembali fokus
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDateRollover();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkDateRollover);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkDateRollover);
    };
  }, []);

  const [students, setStudents] = useState<Student[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_students');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(s => s && s.class && !DUMMY_CLASSES_SET.has(s.class) && !['std-001', 'std-002', 'std-003', 'std-004', 'std-005', 'std-006', 'std-007', 'std-008'].includes(s.id));
          try {
            localStorage.setItem('qr_presensi_students', JSON.stringify(cleaned));
          } catch (e) {}
          return sortStudents(cleaned);
        }
      }
    } catch (e) {
      console.error('Failed to parse students from localStorage:', e);
    }
    return [];
  });

  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_attendance');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(a => a && a.class && !DUMMY_CLASSES_SET.has(a.class) && !['std-001', 'std-002', 'std-003', 'std-004', 'std-005', 'std-006', 'std-007', 'std-008'].includes(a.studentId));
          try {
            localStorage.setItem('qr_presensi_attendance', JSON.stringify(cleaned));
          } catch (e) {}
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Failed to parse attendance from localStorage:', e);
    }
    return [];
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_settings');
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch (e) {
      console.error('Failed to parse settings from localStorage:', e);
    }
    return DEFAULT_SETTINGS;
  });

  const [journals, setJournals] = useState<TeachingJournal[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_journals');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(j => j && j.kelas && !DUMMY_CLASSES_SET.has(j.kelas));
          try {
            localStorage.setItem('qr_presensi_journals', JSON.stringify(cleaned));
          } catch (e) {}
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Failed to parse journals from localStorage:', e);
    }
    return [];
  });

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_academic_years');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse academicYears from localStorage:', e);
    }
    return INITIAL_ACADEMIC_YEARS;
  });

  const [gradeSheets, setGradeSheets] = useState<ClassGradeSheet[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_grade_sheets_all');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(g => g && g.kelas && !DUMMY_CLASSES_SET.has(g.kelas));
          try {
            localStorage.setItem('qr_presensi_grade_sheets_all', JSON.stringify(cleaned));
          } catch (e) {}
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Failed to parse gradeSheets from localStorage:', e);
    }
    return [];
  });

  const [teachingSchedules, setTeachingSchedules] = useState<TeachingScheduleItem[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_teaching_schedules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(s => s && s.kelas && !DUMMY_CLASSES_SET.has(s.kelas));
          try {
            localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(cleaned));
          } catch (e) {}
          return cleaned;
        }
      }
    } catch (e) {
      console.error('Failed to parse teachingSchedules from localStorage:', e);
    }
    return [];
  });

  const [announcements, setAnnouncements] = useState<Announcement[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_announcements');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse announcements from localStorage:', e);
    }
    return INITIAL_ANNOUNCEMENTS;
  });

  const [classGroups, setClassGroups] = useState<ClassGroup[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_class_groups');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse classGroups from localStorage:', e);
    }
    return [];
  });

  const [promotionBatches, setPromotionBatches] = useState<PromotionBatch[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_promotion_batches');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse promotionBatches from localStorage:', e);
    }
    return [];
  });

  const [activeTab, setActiveTabState] = useState<TabType>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_active_tab') as TabType;
      const validTabs: TabType[] = ['Dashboard', 'Siswa', 'Rombel & Promosi', 'Kartu QR', 'Riwayat', 'Pengumuman', 'Jadwal Mengajar', 'Jurnal Mengajar', 'Penilaian Harian', 'Pusat Cetak', 'Pengaturan'];
      if (saved && validTabs.includes(saved)) {
        return saved;
      }
    } catch (e) {
      console.error('Failed to parse activeTab from localStorage:', e);
    }
    return 'Dashboard';
  });

  const [tabHistory, setTabHistory] = useState<TabType[]>([]);

  const setActiveTab = useCallback((newTab: TabType) => {
    setActiveTabState(prev => {
      if (prev !== newTab) {
        setTabHistory(hist => {
          const filtered = hist.filter((t, i) => i === hist.length - 1 ? t !== prev : true);
          return [...filtered.slice(-15), prev];
        });
        try {
          localStorage.setItem('qr_presensi_active_tab', newTab);
        } catch (e) {}
      }
      return newTab;
    });
  }, []);

  const navigateToDashboard = useCallback(() => {
    setActiveTab('Dashboard');
  }, [setActiveTab]);

  const navigateBack = useCallback(() => {
    setTabHistory(prevHist => {
      if (prevHist.length > 0) {
        const newHist = [...prevHist];
        const prev = newHist.pop()!;
        setActiveTabState(prev);
        try {
          localStorage.setItem('qr_presensi_active_tab', prev);
        } catch (e) {}
        return newHist;
      } else {
        setActiveTabState('Dashboard');
        try {
          localStorage.setItem('qr_presensi_active_tab', 'Dashboard');
        } catch (e) {}
        return [];
      }
    });
  }, []);

  const previousTab: TabType | null = tabHistory.length > 0 ? tabHistory[tabHistory.length - 1] : (activeTab !== 'Dashboard' ? 'Dashboard' : null);
  const canNavigateBack: boolean = activeTab !== 'Dashboard' || tabHistory.length > 0;

  const DEFAULT_SUB_TABS: Record<TabType, string> = {
    'Dashboard': 'ringkasan',
    'Siswa': 'daftar',
    'Rombel & Promosi': 'master-rombel',
    'Kartu QR': 'cetak-massal',
    'Riwayat': 'log-presensi',
    'Pengumuman': 'daftar-pengumuman',
    'Jadwal Mengajar': 'jadwal-hari-ini',
    'Jurnal Mengajar': 'daftar-jurnal',
    'Penilaian Harian': 'input-nilai',
    'Pusat Cetak': 'presensi',
    'Pengaturan': 'profil-sekolah',
  };

  const [activeSubTabs, setActiveSubTabs] = useState<Record<TabType, string>>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_active_subtabs');
      if (saved) {
        return { ...DEFAULT_SUB_TABS, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error('Failed to parse activeSubTabs:', e);
    }
    return DEFAULT_SUB_TABS;
  });

  const getActiveSubTab = useCallback((tab: TabType): string => {
    return activeSubTabs[tab] || DEFAULT_SUB_TABS[tab] || '';
  }, [activeSubTabs]);

  const setActiveSubTab = useCallback((tab: TabType, subTab: string) => {
    setActiveSubTabs(prev => {
      const next = { ...prev, [tab]: subTab };
      try {
        localStorage.setItem('qr_presensi_active_subtabs', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  }, []);

  const navigateToSubTab = useCallback((tab: TabType, subTab: string) => {
    setActiveTab(tab);
    setActiveSubTabs(prev => {
      const next = { ...prev, [tab]: subTab };
      try {
        localStorage.setItem('qr_presensi_active_subtabs', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  }, [setActiveTab]);

  const [cameraModalOpen, setCameraModalOpen] = useState<boolean>(false);
  const [isKioskMode, setIsKioskMode] = useState<boolean>(false);
  const [filterDate, setFilterDate] = useState<string>(today);
  const [toast, setToast] = useState<ToastNotification | null>(null);
  const [selectedStudentForCard, setSelectedStudentForCard] = useState<Student | null>(null);
  const [targetJournalClass, setTargetJournalClass] = useState<string | null>(null);
  const [backfillTargetStudentId, setBackfillTargetStudentId] = useState<string | null>(null);
  const [autoSnapshot, setAutoSnapshot] = useState<FullBackupPayload | null>(() => getAutoSnapshot());

  // Offline Presence Scanner & Queue Synchronization State
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_offline_queue');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse offline queue from localStorage:', e);
    }
    return [];
  });

  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator !== 'undefined') {
      return navigator.onLine;
    }
    return true;
  });

  const [isQueueSyncing, setIsQueueSyncing] = useState<boolean>(false);
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState<string | null>(() => {
    try {
      return localStorage.getItem('qr_presensi_last_sync_time') || null;
    } catch {
      return null;
    }
  });
  const [isOfflineQueueModalOpen, setIsOfflineQueueModalOpen] = useState<boolean>(false);

  // Sync offline queue to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_offline_queue', JSON.stringify(offlineQueue));
    } catch (e) {
      console.error('Failed to save offline queue to localStorage:', e);
    }
  }, [offlineQueue]);

  const refreshAutoSnapshot = useCallback(() => {
    setAutoSnapshot(getAutoSnapshot());
  }, []);

  // Auto-snapshot debouncer: automatically saves a lightweight disaster-recovery snapshot to localStorage
  useEffect(() => {
    const timer = setTimeout(() => {
      if (students.length > 0 || attendance.length > 0) {
        const payload = createBackupPayload(students, attendance, journals, academicYears, settings);
        saveAutoSnapshot(payload);
        setAutoSnapshot(payload);
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [students, attendance, journals, academicYears, settings]);

  // Theme Subsystem delegated to ThemeContext
  const themeCtx = useTheme();
  const effectiveTheme = themeCtx.effectiveTheme;

  const openJournalForClass = useCallback((className: string) => {
    setTargetJournalClass(className);
    navigateToSubTab('Jurnal Mengajar', 'isi-jurnal');
  }, [navigateToSubTab]);

  const openBackfillForStudent = useCallback((studentId: string) => {
    setBackfillTargetStudentId(studentId);
    navigateToSubTab('Riwayat', 'kelola-koreksi');
  }, [navigateToSubTab]);

  // Sync to LocalStorage whenever state changes
  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_students', JSON.stringify(students));
    } catch (e) {
      console.error('Failed to save students to localStorage:', e);
    }
  }, [students]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_attendance', JSON.stringify(attendance));
    } catch (e) {
      console.error('Failed to save attendance to localStorage:', e);
    }
  }, [attendance]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_settings', JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings to localStorage:', e);
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_active_tab', activeTab);
    } catch (e) {
      console.error('Failed to save activeTab to localStorage:', e);
    }
  }, [activeTab]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_journals', JSON.stringify(journals));
    } catch (e) {
      console.error('Failed to save journals to localStorage:', e);
    }
  }, [journals]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_academic_years', JSON.stringify(academicYears));
    } catch (e) {
      console.error('Failed to save academicYears to localStorage:', e);
    }
  }, [academicYears]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_grade_sheets_all', JSON.stringify(gradeSheets));
    } catch (e) {
      console.error('Failed to save gradeSheets to localStorage:', e);
    }
  }, [gradeSheets]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_announcements', JSON.stringify(announcements));
    } catch (e) {
      console.error('Failed to save announcements to localStorage:', e);
    }
  }, [announcements]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_class_groups', JSON.stringify(classGroups));
    } catch (e) {
      console.error('Failed to save classGroups to localStorage:', e);
    }
  }, [classGroups]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_promotion_batches', JSON.stringify(promotionBatches));
    } catch (e) {
      console.error('Failed to save promotionBatches to localStorage:', e);
    }
  }, [promotionBatches]);

  // ---------------------------------------------------------------------------
  // FIREBASE FIRESTORE REAL-TIME SYNCHRONIZATION LISTENERS
  // ---------------------------------------------------------------------------
  useEffect(() => {
    // 1. Students Real-time Listener
    const unsubStudents = onSnapshot(collection(db, 'students'), snapshot => {
      if (!snapshot.empty) {
        const loaded: Student[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Student));
        const cleaned = loaded.filter(s => s && s.class && !DUMMY_CLASSES_SET.has(s.class) && !['std-001', 'std-002', 'std-003', 'std-004', 'std-005', 'std-006', 'std-007', 'std-008'].includes(s.id));
        setStudents(prev => {
          const map = new Map<string, Student>();
          prev.filter(p => !DUMMY_CLASSES_SET.has(p.class)).forEach(s => map.set(s.id, s));
          cleaned.forEach(s => map.set(s.id, s));
          const merged = sortStudents(Array.from(map.values()));
          try {
            localStorage.setItem('qr_presensi_students', JSON.stringify(merged));
          } catch (e) {}
          return merged;
        });
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'students'));

    // 2. Attendance Real-time Listener
    const unsubAttendance = onSnapshot(collection(db, 'attendance'), snapshot => {
      if (!snapshot.empty) {
        const loaded: AttendanceRecord[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AttendanceRecord));
        const cleaned = loaded.filter(a => a && a.class && !DUMMY_CLASSES_SET.has(a.class) && !['std-001', 'std-002', 'std-003', 'std-004', 'std-005', 'std-006', 'std-007', 'std-008'].includes(a.studentId));
        cleaned.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));
        setAttendance(cleaned);
        try {
          localStorage.setItem('qr_presensi_attendance', JSON.stringify(cleaned));
        } catch (e) {}
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'attendance'));

    // 3. Teaching Journals Real-time Listener
    const unsubJournals = onSnapshot(collection(db, 'journals'), snapshot => {
      if (!snapshot.empty) {
        const loaded: TeachingJournal[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TeachingJournal));
        const cleaned = loaded.filter(j => j && j.kelas && !DUMMY_CLASSES_SET.has(j.kelas));
        cleaned.sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));
        setJournals(cleaned);
        try {
          localStorage.setItem('qr_presensi_journals', JSON.stringify(cleaned));
        } catch (e) {}
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'journals'));

    // 4. App Settings Real-time Listener
    const unsubSettings = onSnapshot(doc(db, 'settings', 'app_settings'), snapshot => {
      if (snapshot.exists()) {
        setSettings(prev => ({ ...prev, ...snapshot.data() }));
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'settings/app_settings'));

    // 5. Academic Years Real-time Listener
    const unsubAcademicYears = onSnapshot(collection(db, 'academic_years'), snapshot => {
      if (!snapshot.empty) {
        const loaded: AcademicYear[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AcademicYear));
        loaded.sort((a, b) => b.name.localeCompare(a.name));
        setAcademicYears(loaded);
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'academic_years'));

    // 6. GradeSheets Real-time Listener (Penilaian Harian Siswa Multi-Perangkat)
    const unsubGradeSheets = onSnapshot(collection(db, 'gradeSheets'), snapshot => {
      if (!snapshot.empty) {
        const loaded: ClassGradeSheet[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ClassGradeSheet));
        const cleaned = loaded.filter(g => g && g.kelas && !DUMMY_CLASSES_SET.has(g.kelas));
        setGradeSheets(cleaned);
        try {
          localStorage.setItem('qr_presensi_grade_sheets_all', JSON.stringify(cleaned));
          cleaned.forEach(sheet => {
            if (sheet.id) {
              localStorage.setItem(sheet.id, JSON.stringify(sheet));
            }
            if (sheet.kelas && sheet.semester && sheet.tahunAjaran) {
              const legacyKey = `qr_presensi_grades_${sheet.kelas}_${sheet.semester}_${sheet.tahunAjaran.replace('/', '-')}`;
              localStorage.setItem(legacyKey, JSON.stringify(sheet));
              const docId = getGradeSheetDocId(sheet.kelas, sheet.semester, sheet.tahunAjaran);
              localStorage.setItem(docId, JSON.stringify(sheet));
            }
          });
        } catch (e) {
          console.warn('LocalStorage save error for gradeSheets:', e);
        }
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'gradeSheets'));

    // 7. Teaching Schedules Real-time Listener
    const unsubSchedules = onSnapshot(collection(db, 'teaching_schedules'), snapshot => {
      const loaded: TeachingScheduleItem[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as TeachingScheduleItem));
      const cleaned = loaded.filter(s => s && s.kelas && !DUMMY_CLASSES_SET.has(s.kelas));
      if (cleaned.length > 0) {
        cleaned.sort((a, b) => (a.dayIndex - b.dayIndex) || a.startTime.localeCompare(b.startTime));
        setTeachingSchedules(cleaned);
        try {
          localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(cleaned));
        } catch (e) {}
      } else {
        setTeachingSchedules([]);
        try {
          localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify([]));
        } catch (e) {}
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'teaching_schedules'));

    // 8. Announcements & Broadcasts Real-time Listener
    const unsubAnnouncements = onSnapshot(collection(db, 'announcements'), snapshot => {
      if (!snapshot.empty) {
        const loaded: Announcement[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Announcement));
        loaded.sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));
        setAnnouncements(loaded);
        try {
          localStorage.setItem('qr_presensi_announcements', JSON.stringify(loaded));
        } catch (e) {}
      }
    }, err => handleFirestoreError(err, OperationType.GET, 'announcements'));

    // 9. Class Groups (Master Rombel) Real-time Listener
    const unsubClassGroups = onSnapshot(collection(db, 'class_groups'), snapshot => {
      const loaded: ClassGroup[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ClassGroup));
      loaded.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, 'id', { numeric: true }));
      setClassGroups(loaded);
      try {
        localStorage.setItem('qr_presensi_class_groups', JSON.stringify(loaded));
      } catch (e) {}
    }, err => handleFirestoreError(err, OperationType.GET, 'class_groups'));

    // 10. Promotion Batches Real-time Listener
    const unsubPromotionBatches = onSnapshot(collection(db, 'promotion_batches'), snapshot => {
      const loaded: PromotionBatch[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as PromotionBatch));
      loaded.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setPromotionBatches(loaded);
      try {
        localStorage.setItem('qr_presensi_promotion_batches', JSON.stringify(loaded));
      } catch (e) {}
    }, err => handleFirestoreError(err, OperationType.GET, 'promotion_batches'));

    return () => {
      unsubStudents();
      unsubAttendance();
      unsubJournals();
      unsubSettings();
      unsubAcademicYears();
      unsubGradeSheets();
      unsubSchedules();
      unsubAnnouncements();
      unsubClassGroups();
      unsubPromotionBatches();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // FIREBASE AUTHENTICATION & MULTI-DEVICE BIOMETRIC CLOUD SYNC (OPTION A)
  // ---------------------------------------------------------------------------
  const [cloudUser, setCloudUser] = useState<CloudAdminUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [cloudBiometricDevices, setCloudBiometricDevices] = useState<BiometricDeviceRecord[] | null>(null);
  const [cloudSecurityPinHash, setCloudSecurityPinHash] = useState<string | undefined>(undefined);
  const [localBiometricDeviceUid, setLocalBiometricDeviceUid] = useState<string | null>(() => getLocalBiometricDeviceUid());

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setCloudUser({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          photoURL: fbUser.photoURL,
          emailVerified: fbUser.emailVerified
        });
      } else {
        setCloudUser(null);
        setCloudBiometricDevices(null);
        setCloudSecurityPinHash(undefined);
      }
      setIsAuthReady(true);
    });
    return () => unsubAuth();
  }, []);

  // Sync user cloud profile & multi-device biometric subcollection when Firebase Auth is active
  useEffect(() => {
    if (!cloudUser?.uid) {
      setCloudBiometricDevices(null);
      return;
    }

    const userDocRef = doc(db, 'users', cloudUser.uid);
    const unsubProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.securityPinHash === 'string') {
            setCloudSecurityPinHash(data.securityPinHash);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${cloudUser.uid}`)
    );

    const devicesQuery = query(
      collection(db, 'users', cloudUser.uid, 'biometric_devices'),
      where('accountUid', '==', cloudUser.uid)
    );
    const unsubDevices = onSnapshot(
      devicesQuery,
      (snap) => {
        const loaded: BiometricDeviceRecord[] = snap.docs.map(d => ({
          ...(d.data() as BiometricDeviceRecord),
          id: d.id
        }));
        loaded.sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));
        setCloudBiometricDevices(loaded);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${cloudUser.uid}/biometric_devices`)
    );

    return () => {
      unsubProfile();
      unsubDevices();
    };
  }, [cloudUser?.uid]);

  const activeAccountUid = useMemo<string>(() => {
    if (cloudUser?.uid) return cloudUser.uid;
    if (settings.linkedCloudUid) return settings.linkedCloudUid;
    return `local-admin-${(settings.adminUsername || 'admin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'admin'}`;
  }, [cloudUser?.uid, settings.linkedCloudUid, settings.adminUsername]);

  // Unified multi-device biometric registry (merges cloud subcollection + settings array + legacy single-slot fallback)
  const biometricDevices = useMemo<BiometricDeviceRecord[]>(() => {
    const map = new Map<string, BiometricDeviceRecord>();

    // 1. Settings multi-device array (offline/legacy-login sync)
    if (Array.isArray(settings.biometricDevices)) {
      settings.biometricDevices.forEach(dev => {
        if (dev && dev.id && dev.credentialId) {
          map.set(dev.id, dev);
        }
      });
    }

    // 2. Cloud user subcollection overrides with freshest owner-scoped records
    if (Array.isArray(cloudBiometricDevices)) {
      // If cloud subcollection is authoritative for the logged-in cloud user, prefer its exact device records
      const cloudMap = new Map<string, BiometricDeviceRecord>();
      cloudBiometricDevices.forEach(dev => {
        if (dev && dev.id && dev.credentialId) {
          cloudMap.set(dev.id, dev);
        }
      });
      if (cloudMap.size > 0 || (settings.linkedCloudUid && cloudUser?.uid === settings.linkedCloudUid)) {
        // Also keep any settings devices not yet migrated if cloud is empty on first link
        if (cloudMap.size === 0 && map.size > 0) {
          return Array.from(map.values()).sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));
        }
        return Array.from(cloudMap.values()).sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));
      }
    }

    // 3. Seamless backward compatibility for old single-slot biometricCredentialId
    if (map.size === 0 && settings.biometricEnabled && settings.biometricCredentialId) {
      const legacyMeta = detectCurrentDeviceMeta();
      map.set('dev-legacy-primary', {
        id: 'dev-legacy-primary',
        accountUid: activeAccountUid,
        credentialId: settings.biometricCredentialId,
        label: settings.biometricDeviceName || legacyMeta.suggestedLabel || 'Perangkat Terdaftar (Migrasi)',
        notes: 'Dimigrasikan otomatis dari pengaturan biometrik versi sebelumnya',
        deviceType: legacyMeta.deviceType,
        os: legacyMeta.os,
        browser: legacyMeta.browser,
        isActive: true,
        rpId: typeof window !== 'undefined' ? window.location.hostname : undefined,
        registeredAt: new Date().toISOString()
      });
    }

    return Array.from(map.values()).sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));
  }, [cloudBiometricDevices, settings.biometricDevices, settings.biometricEnabled, settings.biometricCredentialId, settings.biometricDeviceName, settings.linkedCloudUid, cloudUser?.uid, activeAccountUid]);

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      // Sesi login bertahan di sessionStorage & localStorage agar tetap berada di akun saat refresh
      const sessionAuth = sessionStorage.getItem('qr_presensi_auth');
      const localAuth = localStorage.getItem('qr_presensi_auth');
      return sessionAuth === 'true' || localAuth === 'true';
    } catch (e) {
      return false;
    }
  });

  const showToast = useCallback((message: string, type: ToastNotification['type'] = 'info') => {
    const newToast: ToastNotification = {
      id: generateId(),
      message,
      type,
      timestamp: Date.now()
    };
    setToast(newToast);

    if (settings.enableSound) {
      if (type === 'success') audioFeedback.playSuccess();
      else if (type === 'error') audioFeedback.playError();
      else if (type === 'warning') audioFeedback.playWarning();
    }

    setTimeout(() => {
      setToast(current => (current?.id === newToast.id ? null : current));
    }, 3800);
  }, [settings.enableSound]);

  const [is2FAPending, setIs2FAPending] = useState<boolean>(false);

  // Ensure cloud user profile exists in users/{uid} before subcollection writes (Master Gate compliance)
  const ensureCloudUserProfile = useCallback(async (user: CloudAdminUser, overrides?: { twoFactorEnabled?: boolean; biometricEnabled?: boolean; securityPinHash?: string }) => {
    if (!user?.uid) return;
    const nowIso = new Date().toISOString();
    const userDocRef = doc(db, 'users', user.uid);
    try {
      const existingSnap = await getDoc(userDocRef);
      if (!existingSnap.exists()) {
        const pinHash = overrides?.securityPinHash || settings.securityPinHash || await hashSecurityPin(settings.securityPin || '123456');
        const profilePayload: Record<string, any> = {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || settings.namaGuru || 'Administrator',
          role: 'admin',
          twoFactorEnabled: overrides?.twoFactorEnabled ?? Boolean(settings.twoFactorEnabled),
          biometricEnabled: overrides?.biometricEnabled ?? Boolean(settings.biometricEnabled || biometricDevices.length > 0),
          securityPinHash: pinHash,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        if (user.photoURL) {
          profilePayload.photoURL = user.photoURL;
        }
        await setDoc(userDocRef, profilePayload);
      } else {
        const updatePayload: Record<string, any> = {
          email: user.email || existingSnap.data().email || '',
          displayName: user.displayName || existingSnap.data().displayName || 'Administrator',
          updatedAt: nowIso
        };
        if (user.photoURL) updatePayload.photoURL = user.photoURL;
        if (overrides?.twoFactorEnabled !== undefined) updatePayload.twoFactorEnabled = overrides.twoFactorEnabled;
        if (overrides?.biometricEnabled !== undefined) updatePayload.biometricEnabled = overrides.biometricEnabled;
        if (overrides?.securityPinHash) updatePayload.securityPinHash = overrides.securityPinHash;
        await updateDoc(userDocRef, updatePayload);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [settings.securityPinHash, settings.securityPin, settings.namaGuru, settings.twoFactorEnabled, settings.biometricEnabled, biometricDevices.length]);

  const completeAdminLoginSession = useCallback((welcomeMessage: string) => {
    setIsLoggedIn(true);
    setIs2FAPending(false);
    try {
      localStorage.setItem('qr_presensi_auth', 'true');
      sessionStorage.setItem('qr_presensi_auth', 'true');
    } catch (e) {}
    try {
      const savedTab = localStorage.getItem('qr_presensi_active_tab') as TabType;
      const validTabs: TabType[] = ['Dashboard', 'Siswa', 'Rombel & Promosi', 'Kartu QR', 'Riwayat', 'Pengumuman', 'Jadwal Mengajar', 'Jurnal Mengajar', 'Penilaian Harian', 'Pusat Cetak', 'Pengaturan'];
      if (savedTab && validTabs.includes(savedTab)) {
        setActiveTab(savedTab);
      } else {
        setActiveTab('Dashboard');
        setActiveSubTabs(prev => ({ ...prev, Dashboard: 'ringkasan' }));
      }
    } catch (e) {
      setActiveTab('Dashboard');
    }
    showToast(welcomeMessage, 'success');
  }, [setActiveTab, showToast]);

  const verifyAdminPin = useCallback(async (pin: string): Promise<boolean> => {
    const activeHash = cloudSecurityPinHash || settings.securityPinHash;
    return verifySecurityPin(pin, activeHash, settings.securityPin);
  }, [cloudSecurityPinHash, settings.securityPinHash, settings.securityPin]);

  const saveAdminSecurityPin = useCallback(async (pin: string): Promise<void> => {
    const cleaned = pin.replace(/[^0-9]/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    const pinHash = await hashSecurityPin(cleaned);
    setCloudSecurityPinHash(pinHash);
    setSettings(prev => {
      const updated = { ...prev, securityPin: cleaned, securityPinHash: pinHash };
      try {
        localStorage.setItem('qr_presensi_settings', JSON.stringify(updated));
      } catch (e) {}
      safeFirestoreWrite(
        () => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(updated), { merge: true }),
        OperationType.WRITE,
        'settings/app_settings'
      );
      return updated;
    });
    if (cloudUser?.uid) {
      await ensureCloudUserProfile(cloudUser, { securityPinHash: pinHash });
    }
  }, [cloudUser, ensureCloudUserProfile]);

  const persistBiometricDevicesList = useCallback((nextDevices: BiometricDeviceRecord[], enableFlag?: boolean) => {
    const hasActive = nextDevices.some(d => d.isActive);
    const shouldEnable = enableFlag !== undefined ? enableFlag : hasActive;
    const primaryDevice = nextDevices.find(d => d.isActive) || nextDevices[0];
    setSettings(prev => {
      const updated: AppSettings = {
        ...prev,
        biometricDevices: nextDevices,
        biometricEnabled: shouldEnable,
        biometricCredentialId: primaryDevice ? primaryDevice.credentialId : '',
        biometricDeviceName: primaryDevice ? primaryDevice.label : ''
      };
      try {
        localStorage.setItem('qr_presensi_settings', JSON.stringify(updated));
      } catch (e) {}
      safeFirestoreWrite(
        () => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(updated), { merge: true }),
        OperationType.WRITE,
        'settings/app_settings'
      );
      return updated;
    });
  }, []);

  const linkGoogleCloudAccount = useCallback(async (): Promise<{ success: boolean; message?: string }> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      const mappedUser: CloudAdminUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
        emailVerified: fbUser.emailVerified
      };
      setCloudUser(mappedUser);
      await ensureCloudUserProfile(mappedUser);

      // Migrate any existing local/settings devices into users/{uid}/biometric_devices
      const existingDevices = biometricDevices.filter(d => d.credentialId);
      const migratedDevices: BiometricDeviceRecord[] = [];
      for (const dev of existingDevices) {
        const cleanDev: BiometricDeviceRecord = sanitizeForFirestore({
          ...dev,
          accountUid: fbUser.uid
        });
        migratedDevices.push(cleanDev);
        await safeFirestoreWrite(
          () => setDoc(doc(db, 'users', fbUser.uid, 'biometric_devices', cleanDev.id), cleanDev),
          OperationType.CREATE,
          `users/${fbUser.uid}/biometric_devices/${cleanDev.id}`
        );
      }

      setSettings(prev => {
        const updated: AppSettings = {
          ...prev,
          linkedCloudUid: fbUser.uid,
          linkedCloudEmail: fbUser.email || '',
          linkedCloudDisplayName: fbUser.displayName || '',
          biometricDevices: migratedDevices.length > 0 ? migratedDevices : (prev.biometricDevices || [])
        };
        try {
          localStorage.setItem('qr_presensi_settings', JSON.stringify(updated));
        } catch (e) {}
        safeFirestoreWrite(
          () => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(updated), { merge: true }),
          OperationType.WRITE,
          'settings/app_settings'
        );
        return updated;
      });

      const msg = `Akun Cloud Google (${fbUser.email}) berhasil terhubung! Seluruh perangkat biometrik kini tersinkronisasi di profil cloud.`;
      showToast(msg, 'success');
      return { success: true, message: msg };
    } catch (err: any) {
      const code = err?.code || '';
      const msg = code === 'auth/popup-closed-by-user'
        ? 'Jendela login Google ditutup sebelum selesai.'
        : code === 'auth/popup-blocked'
          ? 'Popup Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba lagi.'
          : err?.message || 'Gagal menghubungkan akun Google Cloud.';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  }, [biometricDevices, ensureCloudUserProfile, showToast]);

  const unlinkGoogleCloudAccount = useCallback(async (): Promise<void> => {
    try {
      await signOut(auth);
      setCloudUser(null);
      setCloudBiometricDevices(null);
      showToast('Sesi akun Google Cloud diputuskan dari browser ini.', 'info');
    } catch (err) {
      console.warn('Sign out cloud account warning:', err);
    }
  }, [showToast]);

  const registerNewBiometricDevice = useCallback(async (
    label: string,
    notes?: string
  ): Promise<{ success: boolean; device?: BiometricDeviceRecord; error?: string }> => {
    const cleanLabel = label.trim().slice(0, 80);
    if (!cleanLabel) {
      return { success: false, error: 'Nama label perangkat wajib diisi (contoh: Laptop Kantor, HP Pribadi).' };
    }

    const res = await registerBiometricDevice({
      accountUid: activeAccountUid,
      username: cloudUser?.email || settings.adminUsername || 'admin',
      displayName: cloudUser?.displayName || settings.namaGuru || ('Admin ' + (settings.sekolah || 'Sekolah')),
      label: cleanLabel,
      notes: notes?.trim().slice(0, 200)
    });

    if (!res.success || !res.device) {
      showToast(res.error || 'Pendaftaran biometrik gagal.', 'error');
      return { success: false, error: res.error };
    }

    const newDevice = sanitizeForFirestore(res.device);
    setLocalBiometricDeviceUid(newDevice.id);

    // Append to existing list without overwriting any other registered device!
    const nextDevices = [newDevice, ...biometricDevices.filter(d => d.id !== newDevice.id && d.credentialId !== newDevice.credentialId)].slice(0, 30);

    // Auto-save immediately to Firestore Cloud (both users/{uid}/biometric_devices and settings)
    if (cloudUser?.uid) {
      await ensureCloudUserProfile(cloudUser, { biometricEnabled: true, twoFactorEnabled: true });
      await safeFirestoreWrite(
        () => setDoc(doc(db, 'users', cloudUser.uid, 'biometric_devices', newDevice.id), newDevice),
        OperationType.CREATE,
        `users/${cloudUser.uid}/biometric_devices/${newDevice.id}`
      );
      setCloudBiometricDevices(nextDevices);
    }

    persistBiometricDevicesList(nextDevices, true);
    showToast(`Perangkat "${newDevice.label}" berhasil didaftarkan & disimpan otomatis ke Cloud!`, 'success');
    return { success: true, device: newDevice };
  }, [activeAccountUid, cloudUser, settings.adminUsername, settings.namaGuru, settings.sekolah, biometricDevices, ensureCloudUserProfile, persistBiometricDevicesList, showToast]);

  const updateBiometricDevice = useCallback(async (
    deviceId: string,
    updates: { label?: string; notes?: string; isActive?: boolean }
  ): Promise<boolean> => {
    const target = biometricDevices.find(d => d.id === deviceId);
    if (!target) return false;

    const cleanLabel = updates.label !== undefined ? updates.label.trim().slice(0, 80) : target.label;
    if (!cleanLabel) {
      showToast('Nama label perangkat tidak boleh kosong.', 'error');
      return false;
    }

    const cleanNotes = updates.notes !== undefined ? updates.notes.trim().slice(0, 200) : target.notes;
    const nextActive = updates.isActive !== undefined ? updates.isActive : target.isActive;

    const updatedDevice: BiometricDeviceRecord = sanitizeForFirestore({
      ...target,
      label: cleanLabel,
      notes: cleanNotes || undefined,
      isActive: nextActive
    });

    const nextDevices = biometricDevices.map(d => d.id === deviceId ? updatedDevice : d);

    if (cloudUser?.uid) {
      const patchData: Record<string, any> = {
        label: cleanLabel,
        isActive: nextActive
      };
      if (cleanNotes !== undefined) {
        patchData.notes = cleanNotes;
      }
      await safeFirestoreWrite(
        () => updateDoc(doc(db, 'users', cloudUser.uid, 'biometric_devices', deviceId), patchData),
        OperationType.UPDATE,
        `users/${cloudUser.uid}/biometric_devices/${deviceId}`
      );
      setCloudBiometricDevices(nextDevices);
    }

    persistBiometricDevicesList(nextDevices);

    if (updates.isActive !== undefined && updates.label === undefined) {
      showToast(
        nextActive
          ? `Akses biometrik "${cleanLabel}" diaktifkan kembali.`
          : `Akses biometrik "${cleanLabel}" dijeda sementara.`,
        'info'
      );
    } else {
      showToast(`Label & detail perangkat "${cleanLabel}" berhasil diperbarui.`, 'success');
    }
    return true;
  }, [biometricDevices, cloudUser?.uid, persistBiometricDevicesList, showToast]);

  const deleteBiometricDevice = useCallback(async (
    deviceId: string,
    securityPinInput: string
  ): Promise<{ success: boolean; message: string }> => {
    const isPinValid = await verifyAdminPin(securityPinInput);
    if (!isPinValid) {
      const msg = 'PIN Keamanan 6-Digit tidak sesuai. Penghapusan perangkat dibatalkan.';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }

    const target = biometricDevices.find(d => d.id === deviceId);
    if (!target) {
      return { success: false, message: 'Perangkat tidak ditemukan.' };
    }

    const nextDevices = biometricDevices.filter(d => d.id !== deviceId);

    if (localBiometricDeviceUid === deviceId) {
      clearLocalBiometricDeviceIdentity();
      setLocalBiometricDeviceUid(null);
    }

    if (cloudUser?.uid) {
      await safeFirestoreWrite(
        () => deleteDoc(doc(db, 'users', cloudUser.uid, 'biometric_devices', deviceId)),
        OperationType.DELETE,
        `users/${cloudUser.uid}/biometric_devices/${deviceId}`
      );
      setCloudBiometricDevices(nextDevices);
    }

    persistBiometricDevicesList(nextDevices, nextDevices.some(d => d.isActive));
    const msg = `Akses biometrik perangkat "${target.label}" telah dicabut secara permanen.`;
    showToast(msg, 'success');
    return { success: true, message: msg };
  }, [verifyAdminPin, biometricDevices, localBiometricDeviceUid, cloudUser?.uid, persistBiometricDevicesList, showToast]);

  const markBiometricDeviceUsed = useCallback((credentialId: string) => {
    if (!credentialId) return;
    const matched = biometricDevices.find(d => d.credentialId === credentialId);
    if (!matched) return;

    const nowIso = new Date().toISOString();
    setLocalBiometricDeviceIdentity(matched.id, matched.credentialId);
    setLocalBiometricDeviceUid(matched.id);

    const nextDevices = biometricDevices.map(d =>
      d.id === matched.id ? { ...d, lastUsedAt: nowIso } : d
    );

    if (cloudUser?.uid) {
      safeFirestoreWrite(
        () => updateDoc(doc(db, 'users', cloudUser.uid, 'biometric_devices', matched.id), { lastUsedAt: nowIso }),
        OperationType.UPDATE,
        `users/${cloudUser.uid}/biometric_devices/${matched.id}`
      );
      setCloudBiometricDevices(nextDevices);
    }
    persistBiometricDevicesList(nextDevices);
  }, [biometricDevices, cloudUser?.uid, persistBiometricDevicesList]);

  const login = useCallback((u: string, p: string): boolean | { requires2FA: boolean } => {
    const validUsername = settings.adminUsername || 'admin';
    const validPassword = settings.adminPassword || 'admin123';

    if (u.trim() === validUsername && p === validPassword) {
      // Check if 2-Step Verification is enabled
      if (settings.twoFactorEnabled) {
        setIs2FAPending(true);
        return { requires2FA: true };
      }

      completeAdminLoginSession('Login berhasil! Selamat datang Administrator.');
      return true;
    } else {
      showToast('Username atau password salah!', 'error');
      return false;
    }
  }, [settings.adminUsername, settings.adminPassword, settings.twoFactorEnabled, completeAdminLoginSession, showToast]);

  const loginWithGoogle = useCallback(async (): Promise<{ success: boolean; requires2FA?: boolean; message?: string }> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;

      // Enforce linked cloud admin email if already configured
      if (
        settings.linkedCloudEmail &&
        fbUser.email &&
        settings.linkedCloudEmail.toLowerCase() !== fbUser.email.toLowerCase()
      ) {
        await signOut(auth);
        const msg = `Akun Google (${fbUser.email}) tidak sesuai dengan akun Admin Cloud yang terdaftar (${settings.linkedCloudEmail}).`;
        showToast(msg, 'error');
        return { success: false, message: msg };
      }

      const mappedUser: CloudAdminUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
        emailVerified: fbUser.emailVerified
      };
      setCloudUser(mappedUser);
      await ensureCloudUserProfile(mappedUser);

      // Save linked cloud identity on first cloud sign-in
      if (!settings.linkedCloudUid || !settings.linkedCloudEmail) {
        setSettings(prev => {
          const updated: AppSettings = {
            ...prev,
            linkedCloudUid: fbUser.uid,
            linkedCloudEmail: fbUser.email || '',
            linkedCloudDisplayName: fbUser.displayName || ''
          };
          try {
            localStorage.setItem('qr_presensi_settings', JSON.stringify(updated));
          } catch (e) {}
          safeFirestoreWrite(
            () => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(updated), { merge: true }),
            OperationType.WRITE,
            'settings/app_settings'
          );
          return updated;
        });
      }

      if (settings.twoFactorEnabled) {
        setIs2FAPending(true);
        return { success: true, requires2FA: true };
      }

      completeAdminLoginSession(`Login Cloud Google berhasil! Selamat datang, ${fbUser.displayName || fbUser.email}.`);
      return { success: true, requires2FA: false };
    } catch (err: any) {
      const code = err?.code || '';
      const msg = code === 'auth/popup-closed-by-user'
        ? 'Login Google dibatalkan.'
        : code === 'auth/popup-blocked'
          ? 'Popup Google diblokir browser. Harap izinkan popup untuk melanjutkan.'
          : err?.message || 'Gagal masuk menggunakan Akun Google Cloud.';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  }, [settings.linkedCloudEmail, settings.linkedCloudUid, settings.twoFactorEnabled, ensureCloudUserProfile, completeAdminLoginSession, showToast]);

  const verify2FA = useCallback(async (
    pin?: string,
    isBiometricSuccess?: boolean,
    matchedCredentialId?: string
  ): Promise<boolean> => {
    if (!is2FAPending) return false;

    // Biometric success branch
    if (isBiometricSuccess) {
      if (matchedCredentialId && biometricDevices.length > 0) {
        const matchedDev = biometricDevices.find(d => d.credentialId === matchedCredentialId);
        if (matchedDev && !matchedDev.isActive) {
          showToast(`Akses biometrik perangkat "${matchedDev.label}" sedang dijeda sementara. Gunakan 6-Digit PIN.`, 'error');
          return false;
        }
        if (matchedDev) {
          markBiometricDeviceUsed(matchedCredentialId);
        }
      }
      completeAdminLoginSession('Verifikasi biometrik berhasil! Selamat datang.');
      return true;
    }

    // Security PIN branch (SHA-256 hash verified with legacy fallback)
    if (pin) {
      const valid = await verifyAdminPin(pin);
      if (valid) {
        completeAdminLoginSession('Verifikasi PIN Keamanan berhasil! Selamat datang.');
        return true;
      }
    }

    showToast('PIN Keamanan yang dimasukkan salah!', 'error');
    return false;
  }, [is2FAPending, biometricDevices, markBiometricDeviceUsed, completeAdminLoginSession, verifyAdminPin, showToast]);

  const cancel2FA = useCallback(() => {
    setIs2FAPending(false);
  }, []);

  const logout = useCallback(() => {
    setIsLoggedIn(false);
    setIs2FAPending(false);
    try {
      localStorage.removeItem('qr_presensi_auth');
      sessionStorage.removeItem('qr_presensi_auth');
    } catch (e) {
      console.error('Failed to remove storage auth', e);
    }
    showToast('Anda telah berhasil logout.', 'info');
  }, [showToast]);

  // --- STUDENT PORTAL AUTH & SESSION STATE ---
  const [loggedInStudentId, setLoggedInStudentId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('qr_presensi_student_auth_id') || null;
    } catch (e) {
      return null;
    }
  });

  const loggedInStudent = useMemo<Student | null>(() => {
    if (!loggedInStudentId) return null;
    return students.find(s => s.id === loggedInStudentId || s.nisn === loggedInStudentId) || null;
  }, [loggedInStudentId, students]);

  const isStudentLoggedIn = Boolean(loggedInStudent);

  const studentLogin = useCallback((nisnInput: string, pinOrBirthDate?: string): { success: boolean; message: string; student?: Student } => {
    const cleanNisn = nisnInput.trim();
    if (!cleanNisn) {
      showToast('Harap masukkan NISN Anda.', 'warning');
      return { success: false, message: 'NISN tidak boleh kosong' };
    }

    const student = students.find(s => s.nisn === cleanNisn || s.id === cleanNisn);
    if (!student) {
      const msg = `Siswa dengan NISN "${cleanNisn}" tidak ditemukan dalam database sekolah.`;
      showToast(msg, 'error');
      return { success: false, message: msg };
    }

    // Jika siswa memiliki PIN tersimpan, verifikasi PIN
    if (student.studentPin && student.studentPin.trim() !== '') {
      const inputPin = pinOrBirthDate ? pinOrBirthDate.trim() : '';
      const cleanBirthDate = student.birthDate ? student.birthDate.replace(/[^0-9]/g, '') : '';
      if (inputPin !== student.studentPin.trim() && (cleanBirthDate ? inputPin !== cleanBirthDate : true)) {
        const msg = 'PIN Akun Siswa salah. Jika Anda lupa PIN, silakan hubungi Guru / Admin Sekolah untuk mereset PIN Anda.';
        showToast(msg, 'error');
        return { success: false, message: msg };
      }
    }

    setLoggedInStudentId(student.id);
    try {
      localStorage.setItem('qr_presensi_student_auth_id', student.id);
      const helperHiddenUntil = Date.now() + 1 * 60 * 60 * 1000;
      localStorage.setItem('qr_hide_student_nisn_helper_until', helperHiddenUntil.toString());
      localStorage.setItem('qr_hide_student_nisn_helper', 'true');
    } catch (e) {}

    showToast(`Selamat datang di Portal Siswa, ${student.name}!`, 'success');
    return { success: true, message: 'Login siswa berhasil', student };
  }, [students, showToast]);

  const studentLogout = useCallback(() => {
    setLoggedInStudentId(null);
    try {
      if (!localStorage.getItem('qr_hide_student_nisn_helper_until')) {
        const helperHiddenUntil = Date.now() + 1 * 60 * 60 * 1000;
        localStorage.setItem('qr_hide_student_nisn_helper_until', helperHiddenUntil.toString());
      }
      localStorage.removeItem('qr_presensi_student_auth_id');
      localStorage.removeItem('qr_presensi_student_active_tab');
      localStorage.removeItem('qr_presensi_student_schedule_subview');
      localStorage.removeItem('qr_presensi_student_schedule_day');
      localStorage.removeItem('qr_presensi_student_attendance_month');
      localStorage.removeItem('qr_presensi_student_attendance_status');
    } catch (e) {}
    showToast('Anda telah keluar dari Portal Siswa.', 'info');
  }, [showToast]);

  const [isPullingFromSheets, setIsPullingFromSheets] = useState<boolean>(false);

  const syncSettingsToSheets = useCallback(async (settingsToSync: AppSettings): Promise<boolean> => {
    if (!settingsToSync.spreadsheetUrl || !settingsToSync.spreadsheetUrl.trim().startsWith('http')) {
      return false;
    }
    try {
      await fetch(settingsToSync.spreadsheetUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'syncSettings',
          settings: settingsToSync
        })
      });
      return true;
    } catch (e) {
      console.error('Spreadsheet Settings Sync Error:', e);
      return false;
    }
  }, []);

  const syncStudentsToSheets = useCallback(async (studentsToSync: Student[]): Promise<boolean> => {
    if (!settings.spreadsheetUrl || !settings.spreadsheetUrl.trim().startsWith('http')) {
      return false;
    }
    try {
      await fetch(settings.spreadsheetUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'syncStudents',
          students: studentsToSync
        })
      });
      return true;
    } catch (e) {
      console.error('Spreadsheet Students Sync Error:', e);
      return false;
    }
  }, [settings.spreadsheetUrl]);

  const syncRecordToSheets = useCallback(async (record: AttendanceRecord): Promise<boolean> => {
    if (!settings.spreadsheetUrl || !settings.spreadsheetUrl.trim().startsWith('http')) {
      return false;
    }
    try {
      await fetch(settings.spreadsheetUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
      return true;
    } catch (e) {
      console.error('Spreadsheet Sync Error:', e);
      return false;
    }
  }, [settings.spreadsheetUrl]);

  // Synchronize Offline Attendance Queue to Cloud & Sheets
  const syncOfflineQueue = useCallback(async (): Promise<{ success: boolean; syncedCount: number; failedCount: number }> => {
    const isCurrentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (!isCurrentlyOnline) {
      showToast('Tidak ada koneksi internet. Antrean presensi tetap tersimpan aman di perangkat lokal.', 'warning');
      return { success: false, syncedCount: 0, failedCount: 0 };
    }

    const itemsToProcess = offlineQueue.filter(item => item.status === 'pending' || item.status === 'failed');
    if (itemsToProcess.length === 0) {
      return { success: true, syncedCount: 0, failedCount: 0 };
    }

    setIsQueueSyncing(true);
    let synced = 0;
    let failed = 0;
    const nowIso = new Date().toISOString();

    for (const item of itemsToProcess) {
      try {
        setOfflineQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'syncing' } : q));

        // 1. Write to Firestore
        await setDoc(doc(db, 'attendance', item.record.id), sanitizeForFirestore(item.record));

        // 2. Write to Sheets (if configured)
        if (settings.spreadsheetUrl && settings.spreadsheetUrl.trim().startsWith('http')) {
          await syncRecordToSheets(item.record);
        }

        // 3. Mark as synced in queue
        setOfflineQueue(prev => prev.map(q => q.id === item.id ? { 
          ...q, 
          status: 'synced', 
          retryCount: q.retryCount + 1,
          errorMessage: undefined 
        } : q));

        // 4. Update attendance state record
        setAttendance(prev => prev.map(a => a.id === item.record.id ? { ...a, isOfflineQueued: false, syncedAt: nowIso } : a));

        synced++;
      } catch (err: any) {
        console.error('Queue sync error for item', item.id, err);
        failed++;
        setOfflineQueue(prev => prev.map(q => q.id === item.id ? { 
          ...q, 
          status: 'failed', 
          retryCount: q.retryCount + 1,
          errorMessage: err?.message || 'Gagal terhubung ke database cloud'
        } : q));
      }
    }

    setIsQueueSyncing(false);
    const syncTimeLabel = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastSyncTimestamp(syncTimeLabel);
    try {
      localStorage.setItem('qr_presensi_last_sync_time', syncTimeLabel);
    } catch {}

    if (synced > 0) {
      showToast(`Sinkronisasi Selesai! ${synced} data presensi offline berhasil dikirim ke Cloud Database.`, 'success');
      audioFeedback.playSuccess();
    }
    if (failed > 0) {
      showToast(`${failed} data presensi gagal disinkronkan. Akan dicoba ulang saat koneksi stabil.`, 'warning');
    }

    return { success: failed === 0, syncedCount: synced, failedCount: failed };
  }, [offlineQueue, settings.spreadsheetUrl, syncRecordToSheets, showToast]);

  const clearSyncedOfflineQueue = useCallback(() => {
    setOfflineQueue(prev => prev.filter(q => q.status !== 'synced'));
    showToast('Riwayat antrean yang telah tersinkron berhasil dibersihkan.', 'info');
  }, [showToast]);

  const removeOfflineQueueItem = useCallback((id: string) => {
    setOfflineQueue(prev => prev.filter(q => q.id !== id));
    showToast('Item antrean presensi berhasil dihapus.', 'info');
  }, [showToast]);

  const retryOfflineQueueItem = useCallback(async (id: string): Promise<boolean> => {
    const item = offlineQueue.find(q => q.id === id);
    if (!item) return false;

    setIsQueueSyncing(true);
    setOfflineQueue(prev => prev.map(q => q.id === id ? { ...q, status: 'syncing' } : q));

    try {
      await setDoc(doc(db, 'attendance', item.record.id), sanitizeForFirestore(item.record));
      if (settings.spreadsheetUrl && settings.spreadsheetUrl.trim().startsWith('http')) {
        await syncRecordToSheets(item.record);
      }
      const nowIso = new Date().toISOString();
      setOfflineQueue(prev => prev.map(q => q.id === id ? { ...q, status: 'synced', errorMessage: undefined } : q));
      setAttendance(prev => prev.map(a => a.id === item.record.id ? { ...a, isOfflineQueued: false, syncedAt: nowIso } : a));
      setIsQueueSyncing(false);
      showToast(`Presensi ${item.record.studentName} berhasil disinkronkan!`, 'success');
      return true;
    } catch (err: any) {
      setOfflineQueue(prev => prev.map(q => q.id === id ? { ...q, status: 'failed', errorMessage: err?.message || 'Gagal sinkron' } : q));
      setIsQueueSyncing(false);
      showToast(`Gagal menyinkronkan: ${err?.message || 'Koneksi bermasalah'}`, 'error');
      return false;
    }
  }, [offlineQueue, settings.spreadsheetUrl, syncRecordToSheets, showToast]);

  // Online / Offline Network Monitoring & Auto-Queue Flush
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast('Koneksi internet terhubung kembali. Memeriksa antrean sinkronisasi presensi...', 'info');
      setTimeout(() => {
        syncOfflineQueue();
      }, 1200);
    };

    const handleOffline = () => {
      setIsOnline(false);
      showToast('Koneksi internet terputus. Mode presensi offline & antrean lokal otomatis aktif.', 'warning');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue, showToast]);

  const pullDataFromSheets = useCallback(async (showNotification = false): Promise<boolean> => {
    if (!settings.spreadsheetUrl || !settings.spreadsheetUrl.trim().startsWith('http')) {
      if (showNotification) {
        showToast('URL Google Sheets Web App belum dikonfigurasi.', 'warning');
      }
      return false;
    }
    setIsPullingFromSheets(true);
    try {
      const res = await fetch(settings.spreadsheetUrl.trim(), { method: 'GET', redirect: 'follow' });
      if (!res.ok) {
        if (showNotification) showToast('Gagal terhubung ke Google Sheets API.', 'error');
        setIsPullingFromSheets(false);
        return false;
      }
      const json = await res.json();
      if (json.status === 'success') {
        let pulledStudentCount = 0;
        let pulledAttendanceCount = 0;
        let pulledSettingsCount = 0;

        // 1. Sync Data Siswa dari Google Sheets jika ada
        if (Array.isArray(json.students)) {
          setStudents(json.students);
          pulledStudentCount = json.students.length;
        }

        // 2. Sync Data Presensi dari Google Sheets jika ada
        if (Array.isArray(json.data)) {
          const studentList = Array.isArray(json.students) ? json.students : students;
          const map = new Map<string, AttendanceRecord>();

          json.data.forEach((item: any, idx: number) => {
            const cleanDate = cleanDateFormat(item.date || today);
            const cleanTime = cleanTimeFormat(item.time || '00:00:00');

            const cleanNisn = String(item.nisn || '').replace(/^'/, '').trim();
            const student = studentList.find((s: Student) => s.nisn === cleanNisn);

            // Format ID Presensi deterministik murni: NISN-Tanggal (Contoh: 20261001-2026-08-10)
            const recordId = (cleanNisn && cleanDate) ? `${cleanNisn}-${cleanDate}` : (item.id || `att-${idx}`);

            const record: AttendanceRecord = {
              id: recordId,
              studentId: student ? student.id : '',
              nisn: cleanNisn,
              studentName: item.studentName || (student ? student.name : 'Siswa'),
              class: item.class || (student ? student.class : '-'),
              date: cleanDate,
              time: cleanTime,
              status: (item.status as AttendanceStatus) || 'Hadir',
              method: (item.method as 'QR Code' | 'Manual') || 'QR Code',
              note: item.note || ''
            };

            // Map berdasarkan ID deterministik NISN-Tanggal untuk menghilangkan data ganda dari Spreadsheet
            map.set(recordId, record);
          });

          const updatedAttendance = Array.from(map.values());
          setAttendance(updatedAttendance);
          pulledAttendanceCount = updatedAttendance.length;

          // Auto update filterDate jika filterDate saat ini tidak memiliki data tapi ada data yang ditarik
          if (updatedAttendance.length > 0) {
            const datesAvailable = updatedAttendance.map(a => a.date);
            if (!datesAvailable.includes(filterDate)) {
              setFilterDate(datesAvailable[0]);
            }
          }
        }

        // 3. Sync Data Pengaturan & Logo dari Google Sheets jika ada
        if (json.settings && typeof json.settings === 'object' && Object.keys(json.settings).length > 0) {
          const rawPulled = { ...json.settings };
          if (rawPulled.jamMasuk) {
            rawPulled.jamMasuk = cleanTimeFormat(rawPulled.jamMasuk).slice(0, 5) || '07:00';
          }
          if (rawPulled.jamTerlambat) {
            rawPulled.jamTerlambat = cleanTimeFormat(rawPulled.jamTerlambat).slice(0, 5) || '07:15';
          }
          if (typeof rawPulled.enableSound === 'string') {
            rawPulled.enableSound = rawPulled.enableSound === 'true';
          }

          setSettings(prev => {
            const merged = { ...prev };
            (Object.keys(rawPulled) as (keyof AppSettings)[]).forEach(k => {
              const val = rawPulled[k];
              if (k === 'spreadsheetUrl') {
                if (typeof val === 'string' && val.trim().startsWith('http')) {
                  merged.spreadsheetUrl = val.trim();
                }
              } else if (val !== undefined && val !== null && val !== '') {
                (merged as any)[k] = val;
              }
            });

            try {
              localStorage.setItem('qr_presensi_settings', JSON.stringify(merged));
            } catch (e) {
              console.error('Failed to save pulled settings to localStorage:', e);
            }
            return merged;
          });
          pulledSettingsCount = Object.keys(json.settings).length;
        }

        if (showNotification) {
          showToast(`Berhasil menyinkronkan data dari Google Sheets (${pulledStudentCount} Siswa, ${pulledAttendanceCount} Presensi, ${pulledSettingsCount > 0 ? 'Pengaturan & Logo' : 'Default Pengaturan'}).`, 'success');
        }
        setIsPullingFromSheets(false);
        return true;
      } else if (showNotification) {
        showToast(json.message || 'Respons dari Google Sheets tidak valid.', 'error');
      }
    } catch (e) {
      console.error('Fetch from Sheets error:', e);
      if (showNotification) showToast('Terjadi kesalahan saat mengambil data dari Google Sheets.', 'error');
    }
    setIsPullingFromSheets(false);
    return false;
  }, [settings.spreadsheetUrl, students, today, showToast]);

  // Auto pull data from Sheets when app initializes
  useEffect(() => {
    if (settings.spreadsheetUrl && settings.spreadsheetUrl.trim().startsWith('http')) {
      pullDataFromSheets(false);
    }
  }, [settings.spreadsheetUrl]);

  const deleteRecordFromSheets = useCallback(async (record: AttendanceRecord): Promise<boolean> => {
    if (!settings.spreadsheetUrl || !settings.spreadsheetUrl.trim().startsWith('http')) {
      return false;
    }
    try {
      await fetch(settings.spreadsheetUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          id: record.id,
          nisn: record.nisn,
          studentName: record.studentName,
          date: record.date
        })
      });
      return true;
    } catch (e) {
      console.error('Spreadsheet Delete Error:', e);
      return false;
    }
  }, [settings.spreadsheetUrl]);

  const deleteStudentFromSheets = useCallback(async (student: Student): Promise<boolean> => {
    if (!settings.spreadsheetUrl || !settings.spreadsheetUrl.trim().startsWith('http')) {
      return false;
    }
    try {
      await fetch(settings.spreadsheetUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'deleteStudent',
          studentId: student.id,
          nisn: student.nisn,
          studentName: student.name
        })
      });
      return true;
    } catch (e) {
      console.error('Spreadsheet Delete Student Error:', e);
      return false;
    }
  }, [settings.spreadsheetUrl]);

  const computeAbsenceForClassAndDate = useCallback((
    targetDate: string,
    targetKelas: string,
    currentAttendance: AttendanceRecord[] = attendance,
    currentStudents: Student[] = students
  ) => {
    if (!targetKelas || !targetDate) return null;
    const cleanDate = cleanDateFormat(targetDate);
    const cleanClass = (targetKelas || '').trim().toLowerCase();
    
    const classStudents = currentStudents.filter(s => {
      if (!s.class || s.class.trim().toLowerCase() !== cleanClass) return false;
      // Kecualikan siswa pindahan yang tanggal efektif masuknya setelah tanggal pertemuan ini
      if (s.effectiveJoinDate && cleanDate < cleanDateFormat(s.effectiveJoinDate)) return false;
      return true;
    });
    const totalClassCount = classStudents.length || 30;

    const dateLogs = currentAttendance.filter(a => {
      const aDate = cleanDateFormat(a.date);
      if (aDate !== cleanDate) return false;
      const matchClass = a.class && a.class.trim().toLowerCase() === cleanClass;
      const matchStudent = classStudents.some(s => s.id === a.studentId || (s.nisn && s.nisn === a.nisn));
      return matchClass || matchStudent;
    });

    const absentList: string[] = [];
    let sakitCount = 0;
    let izinCount = 0;
    let alpaCount = 0;

    classStudents.forEach(s => {
      const record = dateLogs.find(a => a.studentId === s.id || (a.nisn && a.nisn === s.nisn));
      if (record) {
        if (record.status === 'Sakit') {
          sakitCount++;
          absentList.push(`${s.name} (Sakit)`);
        } else if (record.status === 'Izin') {
          izinCount++;
          absentList.push(`${s.name} (Izin)`);
        } else if (record.status === 'Alpa') {
          alpaCount++;
          absentList.push(`${s.name} (Alpa)`);
        }
      }
    });

    const totalAbsent = absentList.length;
    const ketParts: string[] = [];
    if (sakitCount > 0) ketParts.push(`S:${sakitCount}`);
    if (izinCount > 0) ketParts.push(`I:${izinCount}`);
    if (alpaCount > 0) ketParts.push(`A:${alpaCount}`);

    return {
      siswaTidakHadirNama: totalAbsent > 0 ? absentList.join(', ') : 'Nihil (Hadir Semua)',
      siswaTidakHadirKet: ketParts.length > 0 ? ketParts.join(', ') : 'Nihil',
      siswaTidakHadirJml: totalAbsent,
      totalSiswa: totalClassCount
    };
  }, [attendance, students]);

  const syncJournalAttendanceForClassAndDate = useCallback((
    targetDate: string,
    targetKelas: string,
    customAtt?: AttendanceRecord[],
    customStudents?: Student[]
  ): boolean => {
    if (!targetDate || !targetKelas) return false;
    const cleanDate = cleanDateFormat(targetDate);
    const cleanClass = (targetKelas || '').trim().toLowerCase();

    const currentAtt = customAtt || attendance;
    const currentStud = customStudents || students;

    const matching = journals.filter(j => cleanDateFormat(j.date) === cleanDate && (j.kelas || '').trim().toLowerCase() === cleanClass);
    if (matching.length === 0) return false;

    const absenceData = computeAbsenceForClassAndDate(cleanDate, targetKelas, currentAtt, currentStud);
    if (!absenceData) return false;

    let modified = false;
    const nextJournals = journals.map(j => {
      if (cleanDateFormat(j.date) === cleanDate && (j.kelas || '').trim().toLowerCase() === cleanClass) {
        // Jangan timpa catatan presensi pada hari Non-KBM netral (KS, DL, LB)
        if (isNeutralNonKbmSituation(resolveJournalSituation(j))) {
          return j;
        }
        if (
          j.siswaTidakHadirNama !== absenceData.siswaTidakHadirNama ||
          j.siswaTidakHadirKet !== absenceData.siswaTidakHadirKet ||
          j.siswaTidakHadirJml !== absenceData.siswaTidakHadirJml ||
          j.totalSiswa !== absenceData.totalSiswa
        ) {
          modified = true;
          safeFirestoreWrite(
            () => updateDoc(doc(db, 'journals', j.id), sanitizeForFirestore(absenceData)),
            OperationType.UPDATE,
            `journals/${j.id}`
          );
          return { ...j, ...absenceData };
        }
      }
      return j;
    });

    if (modified) {
      setJournals(nextJournals);
      try {
        localStorage.setItem('qr_presensi_journals', JSON.stringify(nextJournals));
      } catch (e) {}
    }
    return modified;
  }, [journals, attendance, students, computeAbsenceForClassAndDate]);

  const syncAllJournalsWithAttendance = useCallback((): number => {
    let syncedCount = 0;
    const nextJournals = journals.map(j => {
      // Lindungi jurnal Non-KBM netral (KS, DL, LB) agar tidak ditimpa status Alpa
      if (isNeutralNonKbmSituation(resolveJournalSituation(j))) {
        return j;
      }
      const cleanDate = cleanDateFormat(j.date);
      const absenceData = computeAbsenceForClassAndDate(cleanDate, j.kelas, attendance, students);
      if (absenceData) {
        if (
          j.siswaTidakHadirNama !== absenceData.siswaTidakHadirNama ||
          j.siswaTidakHadirKet !== absenceData.siswaTidakHadirKet ||
          j.siswaTidakHadirJml !== absenceData.siswaTidakHadirJml ||
          j.totalSiswa !== absenceData.totalSiswa
        ) {
          syncedCount++;
          safeFirestoreWrite(
            () => updateDoc(doc(db, 'journals', j.id), sanitizeForFirestore(absenceData)),
            OperationType.UPDATE,
            `journals/${j.id}`
          );
          return { ...j, ...absenceData };
        }
      }
      return j;
    });

    if (syncedCount > 0) {
      setJournals(nextJournals);
      try {
        localStorage.setItem('qr_presensi_journals', JSON.stringify(nextJournals));
      } catch (e) {}
      showToast(`Berhasil menyinkronkan ${syncedCount} catatan jurnal dengan data presensi siswa terkini.`, 'success');
    } else {
      showToast('Seluruh jurnal mengajar sudah sinkron dengan data presensi terkini.', 'info');
    }
    return syncedCount;
  }, [journals, attendance, students, computeAbsenceForClassAndDate, showToast]);

  const markAttendanceByNisn = useCallback((
    nisnInput: string,
    method: 'QR Code' | 'Manual' = 'QR Code',
    forceStatus?: AttendanceStatus,
    note?: string,
    customTime?: string,
    customDate?: string,
    allowOverwrite?: boolean
  ) => {
    const cleanedNisn = nisnInput.trim();
    const student = students.find(s => s.nisn === cleanedNisn || s.id === cleanedNisn);

    if (!student) {
      const msg = `NISN / Kode "${cleanedNisn}" tidak ditemukan dalam data siswa.`;
      showToast(msg, 'error');
      return { success: false, isDuplicate: false, message: msg };
    }

    // Siswa dengan status Mutasi atau Keluar tidak diperbolehkan presensi harian
    if (student.status && student.status !== 'Aktif') {
      const msg = `Siswa ${student.name} berstatus ${student.status.toUpperCase()}${student.statusDate ? ` (sejak ${student.statusDate})` : ''}. Presensi harian dinonaktifkan.`;
      showToast(msg, 'warning');
      return { success: false, isDuplicate: false, message: msg, student };
    }

    const targetDate = (customDate && customDate.trim()) ? customDate.trim() : getTodayString(settings?.timezone);
    const existingIndex = attendance.findIndex(a => (a.studentId === student.id || (a.nisn && a.nisn === student.nisn)) && a.date === targetDate);

    // Deteksi jika siswa sudah pernah presensi hari ini dan sedang scan lewat QR Code tanpa instruksi overwrite paksa
    if (existingIndex >= 0 && !allowOverwrite && method === 'QR Code') {
      const existing = attendance[existingIndex];
      const duplicateMsg = `Siswa ${student.name} (${student.class}) SUDAH melakukan presensi hari ini pada pukul ${existing.time} [Status: ${existing.status}].`;
      showToast(duplicateMsg, 'warning');
      return {
        success: false,
        isDuplicate: true,
        message: duplicateMsg,
        student,
        record: existing
      };
    }

    let timeString = getCurrentTimeInTimezone(settings?.timezone, true);

    if (customTime && customTime.trim()) {
      const parts = customTime.trim().split(':');
      const h = (parts[0] || '07').padStart(2, '0');
      const m = (parts[1] || '00').padStart(2, '0');
      const s = parts[2] ? parts[2].padStart(2, '0') : '00';
      timeString = `${h}:${m}:${s}`;
    }

    // Calculate Hadir vs Terlambat status automatically if forceStatus is not provided
    let status: AttendanceStatus = forceStatus || 'Hadir';
    if (!forceStatus) {
      // Prioritaskan settings.jamTerlambat (batas jam terlambat)
      const cutoffTime = (settings.jamTerlambat || settings.jamMasuk || '07:15').replace('.', ':');
      const [limitHour, limitMin] = cutoffTime.split(':').map(Number);

      const [userHour, userMin] = timeString.split(':').map(Number);
      const userMinutes = (isNaN(userHour) ? 7 : userHour) * 60 + (isNaN(userMin) ? 0 : userMin);
      const limitMinutes = (isNaN(limitHour) ? 7 : limitHour) * 60 + (isNaN(limitMin) ? 15 : limitMin);

      if (userMinutes > limitMinutes) {
        status = 'Terlambat';
      }
    }

    const isCurrentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const deterministicId = `${student.nisn}-${targetDate}`;

    if (existingIndex >= 0) {
      const existing = attendance[existingIndex];
      const updatedRecord: AttendanceRecord = {
        ...existing,
        id: deterministicId,
        date: targetDate,
        time: timeString,
        status,
        method,
        note: note || (status === 'Terlambat' ? 'Terlambat masuk sekolah' : undefined),
        isOfflineQueued: !isCurrentlyOnline,
        syncedAt: isCurrentlyOnline ? new Date().toISOString() : undefined
      };

      setAttendance(prev => {
        const copy = [...prev];
        const idx = copy.findIndex(a => a.id === existing.id || a.id === deterministicId || (a.nisn === student.nisn && a.date === targetDate));
        if (idx >= 0) {
          copy[idx] = updatedRecord;
        } else {
          copy.unshift(updatedRecord);
        }
        return copy;
      });

      if (!isCurrentlyOnline) {
        const queueItem: OfflineQueueItem = {
          id: `queue-${deterministicId}-${Date.now()}`,
          record: updatedRecord,
          queuedAt: new Date().toISOString(),
          retryCount: 0,
          status: 'pending',
          source: method === 'Manual' ? 'Manual' : 'ScannerModal'
        };
        setOfflineQueue(prev => {
          const filtered = prev.filter(q => q.record.id !== deterministicId);
          return [queueItem, ...filtered];
        });
      } else {
        safeFirestoreWrite(
          () => setDoc(doc(db, 'attendance', deterministicId), sanitizeForFirestore(updatedRecord)),
          OperationType.WRITE,
          `attendance/${deterministicId}`
        );
        syncRecordToSheets(updatedRecord);
      }

      // Auto-synchronize teaching journal on this date and class
      const updatedAttendance = attendance.map(a => (a.id === existing.id || a.id === deterministicId || (a.nisn === student.nisn && a.date === targetDate)) ? updatedRecord : a);
      syncJournalAttendanceForClassAndDate(targetDate, student.class, updatedAttendance);

      const updateMsg = !isCurrentlyOnline
        ? `[Mode Offline] Presensi diperbarui! ${student.name} (${student.class}) [${status.toUpperCase()}] tersimpan di antrean lokal.`
        : `Presensi diperbarui! ${student.name} (${student.class}) ditandai ${status.toUpperCase()} [${targetDate} ${timeString}]`;
      showToast(updateMsg, status === 'Terlambat' ? 'warning' : 'success');

      return { success: true, isDuplicate: false, message: updateMsg, student, record: updatedRecord };
    }

    const newRecord: AttendanceRecord = {
      id: deterministicId,
      studentId: student.id,
      studentName: student.name,
      nisn: student.nisn,
      class: student.class,
      date: targetDate,
      time: timeString,
      status,
      method,
      note: note || (status === 'Terlambat' ? 'Terlambat masuk sekolah' : undefined),
      isOfflineQueued: !isCurrentlyOnline,
      syncedAt: isCurrentlyOnline ? new Date().toISOString() : undefined
    };

    setAttendance(prev => [newRecord, ...prev]);

    if (!isCurrentlyOnline) {
      const queueItem: OfflineQueueItem = {
        id: `queue-${deterministicId}-${Date.now()}`,
        record: newRecord,
        queuedAt: new Date().toISOString(),
        retryCount: 0,
        status: 'pending',
        source: method === 'Manual' ? 'Manual' : 'ScannerModal'
      };
      setOfflineQueue(prev => {
        const filtered = prev.filter(q => q.record.id !== deterministicId);
        return [queueItem, ...filtered];
      });
    } else {
      safeFirestoreWrite(
        () => setDoc(doc(db, 'attendance', deterministicId), sanitizeForFirestore(newRecord)),
        OperationType.CREATE,
        `attendance/${deterministicId}`
      );
      syncRecordToSheets(newRecord);
    }

    // Auto-synchronize teaching journal on this date and class
    const nextAttendance = [newRecord, ...attendance];
    syncJournalAttendanceForClassAndDate(targetDate, student.class, nextAttendance);

    const successMsg = !isCurrentlyOnline
      ? `[Mode Offline] Presensi ${student.name} (${student.class}) [${status.toUpperCase()}] tersimpan di antrean perangkat.`
      : `Berhasil! ${student.name} (${student.class}) ditandai ${status.toUpperCase()} [${targetDate} ${timeString}]`;
    showToast(successMsg, status === 'Terlambat' ? 'warning' : 'success');

    return { success: true, isDuplicate: false, message: successMsg, student, record: newRecord };
  }, [students, attendance, settings.jamTerlambat, settings.jamMasuk, showToast, syncRecordToSheets, syncJournalAttendanceForClassAndDate]);

  const resetAttendanceByNisnAndDate = useCallback((nisnInput: string, dateInput?: string) => {
    const cleanedNisn = nisnInput.trim();
    const student = students.find(s => s.nisn === cleanedNisn || s.id === cleanedNisn);
    if (!student) {
      const msg = `Siswa dengan NISN/ID "${nisnInput}" tidak ditemukan.`;
      showToast(msg, 'error');
      return { success: false, message: msg };
    }

    const targetDate = (dateInput && dateInput.trim()) ? dateInput.trim() : getTodayString();
    const deterministicId = `${student.nisn}-${targetDate}`;

    const record = attendance.find(a => a.id === deterministicId || ((a.studentId === student.id || a.nisn === student.nisn) && a.date === targetDate));

    if (record) {
      deleteRecordFromSheets(record);
      const nextAtt = attendance.filter(a => a.id !== record.id && a.id !== deterministicId && !((a.studentId === student.id || a.nisn === student.nisn) && a.date === targetDate));
      setAttendance(nextAtt);
      safeFirestoreWrite(
        () => deleteDoc(doc(db, 'attendance', record.id)),
        OperationType.DELETE,
        `attendance/${record.id}`
      );
      if (record.id !== deterministicId) {
        safeFirestoreWrite(
          () => deleteDoc(doc(db, 'attendance', deterministicId)),
          OperationType.DELETE,
          `attendance/${deterministicId}`
        );
      }

      // Auto-synchronize teaching journal on reset
      syncJournalAttendanceForClassAndDate(targetDate, student.class, nextAtt);

      const msg = `Presensi ${student.name} (${student.class}) tanggal ${targetDate} berhasil di-reset ke BELUM ABSEN.`;
      showToast(msg, 'info');
      return { success: true, message: msg };
    } else {
      const msg = `${student.name} (${student.class}) sudah berstatus BELUM ABSEN pada tanggal ${targetDate}.`;
      showToast(msg, 'info');
      return { success: true, message: msg };
    }
  }, [students, attendance, deleteRecordFromSheets, showToast, syncJournalAttendanceForClassAndDate]);

  const backfillStudentAttendance = useCallback(async (
    studentId: string,
    entries: Array<{ date: string; status: AttendanceStatus; time?: string; note?: string }>,
    options?: { overwriteExisting?: boolean; syncJournals?: boolean; defaultNote?: string; defaultTime?: string }
  ): Promise<{ success: boolean; createdCount: number; updatedCount: number; skippedCount: number; syncedJournalsCount: number; message: string }> => {
    const student = students.find(s => s.id === studentId || s.nisn === studentId);
    if (!student) {
      const msg = 'Data siswa tidak ditemukan.';
      showToast(msg, 'error');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount: 0, syncedJournalsCount: 0, message: msg };
    }

    if (!entries || entries.length === 0) {
      const msg = 'Pilih minimal 1 tanggal pertemuan untuk disimpan.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount: 0, syncedJournalsCount: 0, message: msg };
    }

    const overwriteExisting = Boolean(options?.overwriteExisting);
    const shouldSyncJournals = options?.syncJournals !== false;
    const defaultNote = (options?.defaultNote || 'Presensi susulan oleh Admin').trim().slice(0, 500);

    // Normalisasi jam masuk default (HH:mm:ss) dari Pengaturan agar tidak memicu status terlambat palsu
    const normalizeTime = (rawTime?: string): string => {
      const fallback = (settings.jamMasuk || '07:00').replace('.', ':');
      const source = (rawTime && rawTime.trim() ? rawTime.trim() : fallback).replace('.', ':');
      const parts = source.split(':');
      const h = (parts[0] || '07').padStart(2, '0');
      const m = (parts[1] || '00').padStart(2, '0');
      const s = parts[2] ? parts[2].padStart(2, '0') : '00';
      return `${h}:${m}:${s}`;
    };

    const resolvedDefaultTime = normalizeTime(options?.defaultTime);
    const isCurrentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const nowIso = new Date().toISOString();
    const safeNisnKey = (student.nisn || student.id || 'siswa').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);

    // Peta indeks cepat presensi eksisting milik siswa ini berdasarkan tanggal
    const existingByDate = new Map<string, AttendanceRecord>();
    attendance.forEach(a => {
      if ((a.studentId === student.id || (a.nisn && a.nisn === student.nisn)) && a.date) {
        existingByDate.set(cleanDateFormat(a.date), a);
      }
    });

    const recordsToWrite: AttendanceRecord[] = [];
    const seenDates = new Set<string>();
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const entry of entries) {
      const cleanDate = cleanDateFormat(entry.date);
      if (!cleanDate || cleanDate.length !== 10 || seenDates.has(cleanDate)) {
        skippedCount++;
        continue;
      }
      seenDates.add(cleanDate);

      const existing = existingByDate.get(cleanDate);
      if (existing && !overwriteExisting) {
        skippedCount++;
        continue;
      }

      const deterministicId = `${safeNisnKey}-${cleanDate}`.slice(0, 128);
      const recordTime = normalizeTime(entry.time || resolvedDefaultTime);
      const recordNote = (entry.note !== undefined ? entry.note : defaultNote).trim().slice(0, 500) || defaultNote;

      const record: AttendanceRecord = {
        id: deterministicId,
        studentId: student.id,
        studentName: student.name,
        nisn: student.nisn,
        class: student.class,
        date: cleanDate,
        time: recordTime,
        status: entry.status,
        method: 'Manual',
        note: recordNote,
        isOfflineQueued: !isCurrentlyOnline,
        syncedAt: isCurrentlyOnline ? nowIso : undefined
      };

      recordsToWrite.push(record);
      if (existing) {
        updatedCount++;
      } else {
        createdCount++;
      }
    }

    if (recordsToWrite.length === 0) {
      const msg = skippedCount > 0
        ? `Semua ${skippedCount} tanggal terpilih sudah tercatat sebelumnya (tidak ada data baru yang ditulis).`
        : 'Tidak ada data presensi valid untuk disimpan.';
      showToast(msg, 'info');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount, syncedJournalsCount: 0, message: msg };
    }

    // Gabungkan dengan state attendance secara deterministik tanpa duplikasi
    const writeByDate = new Map<string, AttendanceRecord>();
    recordsToWrite.forEach(r => writeByDate.set(r.date, r));

    const filteredOld = attendance.filter(a => {
      const isSameStudent = a.studentId === student.id || (a.nisn && a.nisn === student.nisn);
      if (isSameStudent && writeByDate.has(cleanDateFormat(a.date))) {
        return false;
      }
      return true;
    });

    const nextAttendance = [...recordsToWrite, ...filteredOld].sort((a, b) => {
      const dCmp = (b.date || '').localeCompare(a.date || '');
      if (dCmp !== 0) return dCmp;
      return (b.time || '').localeCompare(a.time || '');
    });

    setAttendance(nextAttendance);
    try {
      localStorage.setItem('qr_presensi_attendance', JSON.stringify(nextAttendance));
    } catch (e) {
      console.warn('LocalStorage save error for backfill attendance:', e);
    }

    // Persistensi ke Firestore (chunked batch) atau Antrean Offline
    if (!isCurrentlyOnline) {
      const newQueueItems: OfflineQueueItem[] = recordsToWrite.map((rec, idx) => ({
        id: `queue-${rec.id}-${Date.now()}-${idx}`,
        record: rec,
        queuedAt: nowIso,
        retryCount: 0,
        status: 'pending',
        source: 'Manual'
      }));
      const writtenIds = new Set(recordsToWrite.map(r => r.id));
      setOfflineQueue(prev => [...newQueueItems, ...prev.filter(q => !writtenIds.has(q.record.id))]);
    } else {
      await executeChunkedBatch(
        recordsToWrite,
        (batch, rec) => {
          batch.set(doc(db, 'attendance', rec.id), sanitizeForFirestore(rec));
        },
        30,
        'attendance'
      );

      // Sinkronkan ke Google Sheets jika URL aktif (dijalankan di latar belakang secara ringan)
      if (settings.spreadsheetUrl) {
        recordsToWrite.forEach(rec => {
          syncRecordToSheets(rec);
        });
      }
    }

    // Sinkronisasi Jurnal Mengajar kelas untuk seluruh tanggal yang terdampak
    let syncedJournalsCount = 0;
    if (shouldSyncJournals && journals.length > 0) {
      const affectedDates = new Set(recordsToWrite.map(r => r.date));
      const cleanStudentClass = (student.class || '').trim().toLowerCase();
      const journalsToUpdate: Array<{ id: string; data: { siswaTidakHadirNama: string; siswaTidakHadirKet: string; siswaTidakHadirJml: number; totalSiswa: number } }> = [];

      const nextJournals = journals.map(j => {
        const jDate = cleanDateFormat(j.date);
        if (affectedDates.has(jDate) && (j.kelas || '').trim().toLowerCase() === cleanStudentClass) {
          const absenceData = computeAbsenceForClassAndDate(jDate, j.kelas, nextAttendance, students);
          if (
            absenceData && (
              j.siswaTidakHadirNama !== absenceData.siswaTidakHadirNama ||
              j.siswaTidakHadirKet !== absenceData.siswaTidakHadirKet ||
              j.siswaTidakHadirJml !== absenceData.siswaTidakHadirJml ||
              j.totalSiswa !== absenceData.totalSiswa
            )
          ) {
            syncedJournalsCount++;
            journalsToUpdate.push({ id: j.id, data: absenceData });
            return { ...j, ...absenceData };
          }
        }
        return j;
      });

      if (journalsToUpdate.length > 0) {
        setJournals(nextJournals);
        try {
          localStorage.setItem('qr_presensi_journals', JSON.stringify(nextJournals));
        } catch (e) {}

        if (isCurrentlyOnline) {
          await executeChunkedBatch(
            journalsToUpdate,
            (batch, item) => {
              batch.update(doc(db, 'journals', item.id), sanitizeForFirestore(item.data));
            },
            30,
            'journals'
          );
        }
      }
    }

    const parts: string[] = [];
    if (createdCount > 0) parts.push(`${createdCount} baru`);
    if (updatedCount > 0) parts.push(`${updatedCount} diperbarui`);
    if (skippedCount > 0) parts.push(`${skippedCount} dilewati`);
    const journalNote = syncedJournalsCount > 0 ? ` & ${syncedJournalsCount} jurnal kelas disinkronkan` : '';
    const offlinePrefix = !isCurrentlyOnline ? '[Mode Offline] ' : '';
    const msg = `${offlinePrefix}Presensi susulan ${student.name} berhasil disimpan (${parts.join(', ')})${journalNote}.`;
    showToast(msg, 'success');

    return {
      success: true,
      createdCount,
      updatedCount,
      skippedCount,
      syncedJournalsCount,
      message: msg
    };
  }, [students, attendance, journals, settings.jamMasuk, settings.spreadsheetUrl, showToast, syncRecordToSheets, computeAbsenceForClassAndDate]);

  const addStudent = useCallback((newStudent: Omit<Student, 'id'>): Student => {
    const student: Student = {
      ...newStudent,
      status: (newStudent.status || 'Aktif') as StudentStatus,
      id: 'std-' + Math.random().toString(36).substring(2, 8)
    };
    setStudents(prev => sortStudents([student, ...prev]));
    safeFirestoreWrite(
      () => setDoc(doc(db, 'students', student.id), sanitizeForFirestore(student)),
      OperationType.CREATE,
      `students/${student.id}`
    );
    syncStudentsToSheets([student, ...students]);
    showToast(`Siswa ${student.name} berhasil ditambahkan.`, 'success');
    return student;
  }, [students, showToast, syncStudentsToSheets]);

  const addStudentsBulk = useCallback((newStudents: Omit<Student, 'id'>[]): number => {
    if (!newStudents.length) return 0;
    const sortedInput = sortStudents(newStudents);
    const prepared: Student[] = sortedInput.map((s, idx) => ({
      ...s,
      status: (s.status || 'Aktif') as StudentStatus,
      id: 'std-' + Math.random().toString(36).substring(2, 7) + idx
    }));
    setStudents(prev => sortStudents([...prepared, ...prev]));
    executeChunkedBatch(
      prepared,
      (batch, st) => {
        batch.set(doc(db, 'students', st.id), sanitizeForFirestore(st));
      },
      30,
      'students'
    );
    syncStudentsToSheets([...prepared, ...students]);
    showToast(`Berhasil mengimpor ${prepared.length} data siswa.`, 'success');
    return prepared.length;
  }, [students, showToast, syncStudentsToSheets]);

  const updateStudent = useCallback((id: string, updatedFields: Partial<Student>, options?: { cascadeAttendance?: boolean }) => {
    const existingStudent = students.find(s => s.id === id);
    if (!existingStudent) return;

    const shouldCascadeAttendance = options?.cascadeAttendance !== false;
    const mergedStudent: Student = { ...existingStudent, ...updatedFields };
    const newStudents = sortStudents(students.map(s => s.id === id ? mergedStudent : s));
    
    setStudents(newStudents);
    try {
      localStorage.setItem('qr_presensi_students', JSON.stringify(newStudents));
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }

    safeFirestoreWrite(
      () => setDoc(doc(db, 'students', id), deepSanitizeForFirestore(mergedStudent), { merge: true }),
      OperationType.UPDATE,
      `students/${id}`
    );

    // If class, name, or nisn was updated, cascade to attendance only when explicitly allowed (default true for typo corrections; false for official promotions)
    if (shouldCascadeAttendance && (updatedFields.class !== undefined || updatedFields.name !== undefined || updatedFields.nisn !== undefined)) {
      const newClass = updatedFields.class !== undefined ? updatedFields.class : existingStudent.class;
      const newName = updatedFields.name !== undefined ? updatedFields.name : existingStudent.name;
      const newNisn = updatedFields.nisn !== undefined ? updatedFields.nisn : existingStudent.nisn;

      const nextAttendance = attendance.map(a => {
        if (a.studentId === id || a.nisn === existingStudent.nisn || (a.nisn === newNisn)) {
          return {
            ...a,
            studentId: id,
            studentName: newName,
            nisn: newNisn,
            class: newClass
          };
        }
        return a;
      });

      setAttendance(nextAttendance);
      try {
        localStorage.setItem('qr_presensi_attendance', JSON.stringify(nextAttendance));
      } catch (e) {}

      // Cascade update to Firestore attendance records in small chunks
      const affectedAttendance = attendance.filter(
        (a): a is AttendanceRecord => a.studentId === id || a.nisn === existingStudent.nisn || a.nisn === newNisn
      );
      if (affectedAttendance.length > 0) {
        executeChunkedBatch<AttendanceRecord>(
          affectedAttendance,
          (batch, a) => {
            const patch: Partial<AttendanceRecord> = {};
            if (updatedFields.class !== undefined) patch.class = newClass;
            if (updatedFields.name !== undefined) patch.studentName = newName;
            if (updatedFields.nisn !== undefined) patch.nisn = newNisn;
            batch.set(doc(db, 'attendance', a.id), sanitizeForFirestore(patch), { merge: true });
          },
          30,
          'attendance'
        );
      }
    }

    // If the student was currently selected for QR card preview, keep it in sync
    if (selectedStudentForCard && (selectedStudentForCard.id === id || selectedStudentForCard.nisn === existingStudent.nisn)) {
      setSelectedStudentForCard(mergedStudent);
    }

    syncStudentsToSheets(newStudents);
    showToast(`Data siswa "${mergedStudent.name}" berhasil diperbarui.`, 'success');
  }, [students, attendance, selectedStudentForCard, showToast, syncStudentsToSheets]);

  // ---------------------------------------------------------------------------
  // MASTER ROMBEL (CLASS GROUPS) & SAFE PROMOTION ENGINE (TAHAP 1)
  // ---------------------------------------------------------------------------
  const addClassGroup = useCallback((group: Omit<ClassGroup, 'id' | 'createdAt' | 'updatedAt'>): ClassGroup => {
    const nowIso = new Date().toISOString();
    const id = `cg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newGroup: ClassGroup = {
      ...group,
      id,
      name: (group.name || '').trim().slice(0, 50),
      specializationLabel: group.specializationLabel?.trim().slice(0, 120) || undefined,
      homeroomTeacher: group.homeroomTeacher?.trim().slice(0, 150) || undefined,
      academicYear: group.academicYear?.trim().slice(0, 50) || undefined,
      quota: typeof group.quota === 'number' && group.quota >= 1 ? Math.min(200, Math.round(group.quota)) : 36,
      isArchived: Boolean(group.isArchived),
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const next = [...classGroups, newGroup].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, 'id', { numeric: true })
    );
    setClassGroups(next);
    safeFirestoreWrite(
      () => setDoc(doc(db, 'class_groups', id), deepSanitizeForFirestore(newGroup)),
      OperationType.CREATE,
      `class_groups/${id}`
    );
    showToast(`Rombel "${newGroup.name}" berhasil ditambahkan.`, 'success');
    return newGroup;
  }, [classGroups, showToast]);

  const addClassGroupsBulk = useCallback((groups: Array<Omit<ClassGroup, 'id' | 'createdAt' | 'updatedAt'>>): ClassGroup[] => {
    const nowIso = new Date().toISOString();
    const created: ClassGroup[] = groups
      .filter(g => g.name && g.name.trim().length > 0)
      .map((g, idx) => ({
        ...g,
        id: `cg-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        name: g.name.trim().slice(0, 50),
        specializationLabel: g.specializationLabel?.trim().slice(0, 120) || undefined,
        homeroomTeacher: g.homeroomTeacher?.trim().slice(0, 150) || undefined,
        academicYear: g.academicYear?.trim().slice(0, 50) || undefined,
        quota: typeof g.quota === 'number' && g.quota >= 1 ? Math.min(200, Math.round(g.quota)) : 36,
        isArchived: Boolean(g.isArchived),
        createdAt: nowIso,
        updatedAt: nowIso
      }));

    if (created.length === 0) return [];
    const next = [...classGroups, ...created].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, 'id', { numeric: true })
    );
    setClassGroups(next);
    executeChunkedBatch(created, (batch, cg) => {
      batch.set(doc(db, 'class_groups', cg.id), deepSanitizeForFirestore(cg));
    }, 30, 'class_groups');
    showToast(`${created.length} rombel berhasil ditambahkan sekaligus.`, 'success');
    return created;
  }, [classGroups, showToast]);

  const updateClassGroup = useCallback((id: string, updatedFields: Partial<ClassGroup>) => {
    const existing = classGroups.find(g => g.id === id);
    if (!existing) return;
    const merged: ClassGroup = {
      ...existing,
      ...updatedFields,
      id: existing.id,
      createdAt: existing.createdAt,
      name: (updatedFields.name ?? existing.name).trim().slice(0, 50),
      specializationLabel: updatedFields.specializationLabel !== undefined
        ? (updatedFields.specializationLabel.trim().slice(0, 120) || undefined)
        : existing.specializationLabel,
      homeroomTeacher: updatedFields.homeroomTeacher !== undefined
        ? (updatedFields.homeroomTeacher.trim().slice(0, 150) || undefined)
        : existing.homeroomTeacher,
      quota: updatedFields.quota !== undefined
        ? Math.max(1, Math.min(200, Math.round(updatedFields.quota)))
        : existing.quota,
      updatedAt: new Date().toISOString()
    };

    const next = classGroups
      .map(g => (g.id === id ? merged : g))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, 'id', { numeric: true }));
    setClassGroups(next);
    safeFirestoreWrite(
      () => setDoc(doc(db, 'class_groups', id), deepSanitizeForFirestore(merged), { merge: true }),
      OperationType.UPDATE,
      `class_groups/${id}`
    );
    showToast(`Rombel "${merged.name}" berhasil diperbarui.`, 'success');
  }, [classGroups, showToast]);

  const deleteClassGroup = useCallback((id: string) => {
    const target = classGroups.find(g => g.id === id);
    if (!target) return;
    const next = classGroups.filter(g => g.id !== id);
    setClassGroups(next);
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'class_groups', id)),
      OperationType.DELETE,
      `class_groups/${id}`
    );
    showToast(`Rombel "${target.name}" berhasil dihapus dari Master Rombel.`, 'info');
  }, [classGroups, showToast]);

  // Eksekusi promosi/kenaikan kelas aman: TIDAK PERNAH menimpa riwayat attendance.class masa lalu
  const applyPromotionBatch = useCallback(async (params: {
    title: string;
    track: PromotionTrackType;
    fromAcademicYear: string;
    toAcademicYear: string;
    toSemester?: string;
    effectiveDate: string;
    decisions: Array<{
      studentId: string;
      action: PromotionDecisionAction;
      toClass: string;
      specializationLabel?: string;
      note?: string;
    }>;
    updateEffectiveJoinDate?: boolean;
    notes?: string;
  }): Promise<{ success: boolean; batch?: PromotionBatch; affectedCount: number; message: string }> => {
    try {
      const cleanEffectiveDate = cleanDateFormat(params.effectiveDate) || getTodayString(settings?.timezone);
      const nowIso = new Date().toISOString();
      const batchId = `pb-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const studentMap = new Map<string, Student>(students.map(s => [s.id, s]));

      const entries: PromotionBatchEntry[] = [];
      const updatedStudentsMap = new Map<string, Student>();
      const summaryCounts = { naik: 0, tinggal: 0, lulus: 0, pindah: 0, lainnya: 0 };

      for (const dec of params.decisions) {
        const st = studentMap.get(dec.studentId);
        if (!st) continue;

        const fromClass = st.class;
        const fromStatus: StudentStatus = st.status || 'Aktif';
        const targetClass = (dec.toClass || fromClass).trim().slice(0, 50);

        let toStatus: StudentStatus = 'Aktif';
        let historyAction: StudentClassHistoryEntry['action'] = 'naik';
        let badge: string | undefined = st.promotionBadge;
        let nextEffectiveJoin = st.effectiveJoinDate;

        if (dec.action === 'lulus') {
          toStatus = 'Lulus';
          historyAction = 'lulus';
          badge = `Lulus T.A. ${params.fromAcademicYear}`;
          summaryCounts.lulus += 1;
        } else if (dec.action === 'mutasi') {
          toStatus = 'Mutasi';
          historyAction = 'pindah';
          summaryCounts.lainnya += 1;
        } else if (dec.action === 'keluar') {
          toStatus = 'Keluar';
          historyAction = 'pindah';
          summaryCounts.lainnya += 1;
        } else if (dec.action === 'tinggal') {
          toStatus = 'Aktif';
          historyAction = 'tinggal';
          badge = `Mengulang di ${targetClass}`;
          if (params.updateEffectiveJoinDate !== false) nextEffectiveJoin = cleanEffectiveDate;
          summaryCounts.tinggal += 1;
        } else if (dec.action === 'pindah') {
          toStatus = 'Aktif';
          historyAction = 'pindah';
          badge = `Pindah dari ${fromClass}`;
          if (params.updateEffectiveJoinDate !== false) nextEffectiveJoin = cleanEffectiveDate;
          summaryCounts.pindah += 1;
        } else {
          toStatus = 'Aktif';
          historyAction = 'naik';
          badge = `Naik dari ${fromClass}`;
          if (params.updateEffectiveJoinDate !== false) nextEffectiveJoin = cleanEffectiveDate;
          summaryCounts.naik += 1;
        }

        const historyEntryId = `ch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const historyEntry: StudentClassHistoryEntry = {
          id: historyEntryId,
          academicYear: params.toAcademicYear,
          semester: params.toSemester,
          fromClass,
          toClass: dec.action === 'lulus' ? 'LULUS' : targetClass,
          action: historyAction,
          effectiveDate: cleanEffectiveDate,
          batchId,
          specializationLabel: dec.specializationLabel,
          notes: dec.note,
          createdAt: nowIso
        };

        const mergedStudent: Student = {
          ...st,
          class: dec.action === 'lulus' ? fromClass : targetClass,
          status: toStatus,
          statusDate: toStatus === 'Aktif' ? undefined : cleanEffectiveDate,
          statusReason: toStatus === 'Aktif' ? undefined : (dec.note || (toStatus === 'Lulus' ? `Lulus T.A. ${params.fromAcademicYear}` : st.statusReason)),
          effectiveJoinDate: nextEffectiveJoin,
          promotionBadge: badge,
          classHistory: [...(st.classHistory || []).slice(-19), historyEntry],
          updatedAt: nowIso
        };

        entries.push({
          studentId: st.id,
          studentName: st.name,
          nisn: st.nisn,
          fromClass,
          toClass: mergedStudent.class,
          fromStatus,
          toStatus,
          fromEffectiveJoinDate: st.effectiveJoinDate,
          toEffectiveJoinDate: nextEffectiveJoin,
          fromPromotionBadge: st.promotionBadge,
          action: dec.action,
          historyEntryId,
          note: dec.note
        });

        updatedStudentsMap.set(st.id, mergedStudent);
      }

      if (entries.length === 0) {
        const msg = 'Tidak ada siswa valid yang dapat diproses pada batch promosi ini.';
        showToast(msg, 'warning');
        return { success: false, affectedCount: 0, message: msg };
      }

      const batchRecord: PromotionBatch = {
        id: batchId,
        title: params.title.trim().slice(0, 160),
        track: params.track,
        fromAcademicYear: params.fromAcademicYear.slice(0, 50),
        toAcademicYear: params.toAcademicYear.slice(0, 50),
        toSemester: params.toSemester?.slice(0, 50),
        effectiveDate: cleanEffectiveDate,
        status: 'committed',
        totalAffected: entries.length,
        summaryCounts,
        entries,
        executedBy: settings?.namaGuru || 'Administrator',
        notes: params.notes?.slice(0, 500),
        createdAt: nowIso
      };

      const nextStudents = sortStudents(students.map(s => updatedStudentsMap.get(s.id) || s));
      const nextBatches = [batchRecord, ...promotionBatches];

      setStudents(nextStudents);
      setPromotionBatches(nextBatches);

      try {
        localStorage.setItem('qr_presensi_students', JSON.stringify(nextStudents));
        localStorage.setItem('qr_presensi_promotion_batches', JSON.stringify(nextBatches));
      } catch (e) {
        console.warn('LocalStorage save warning during promotion:', e);
      }

      // PENTING: Hanya memperbarui dokumen `students` (tidak menyentuh koleksi `attendance` agar arsip historis utuh)
      const affectedStudentDocs = Array.from(updatedStudentsMap.values());
      await executeChunkedBatch(affectedStudentDocs, (batch, st) => {
        batch.set(doc(db, 'students', st.id), deepSanitizeForFirestore(st), { merge: true });
      }, 30, 'students');

      await safeFirestoreWrite(
        () => setDoc(doc(db, 'promotion_batches', batchRecord.id), deepSanitizeForFirestore(batchRecord)),
        OperationType.CREATE,
        `promotion_batches/${batchRecord.id}`
      );

      syncStudentsToSheets(nextStudents);
      const msg = `Berhasil memproses "${batchRecord.title}" untuk ${entries.length} siswa tanpa mengubah riwayat presensi lama.`;
      showToast(msg, 'success');
      return { success: true, batch: batchRecord, affectedCount: entries.length, message: msg };
    } catch (err: any) {
      const msg = `Gagal memproses batch promosi: ${err?.message || 'Terjadi kesalahan'}`;
      showToast(msg, 'error');
      return { success: false, affectedCount: 0, message: msg };
    }
  }, [students, promotionBatches, settings, showToast, syncStudentsToSheets]);

  const rollbackPromotionBatch = useCallback(async (batchId: string): Promise<{ success: boolean; restoredCount: number; message: string }> => {
    const targetBatch = promotionBatches.find(b => b.id === batchId);
    if (!targetBatch) {
      const msg = 'Batch promosi tidak ditemukan.';
      showToast(msg, 'error');
      return { success: false, restoredCount: 0, message: msg };
    }
    if (targetBatch.status === 'rolled_back') {
      const msg = 'Batch promosi ini sudah pernah dibatalkan.';
      showToast(msg, 'warning');
      return { success: false, restoredCount: 0, message: msg };
    }

    try {
      const nowIso = new Date().toISOString();
      const entryByStudentId = new Map<string, PromotionBatchEntry>(
        targetBatch.entries.map(e => [e.studentId, e])
      );
      const restoredDocs: Student[] = [];

      const nextStudents = sortStudents(
        students.map(st => {
          const entry = entryByStudentId.get(st.id);
          if (!entry) return st;

          const restored: Student = {
            ...st,
            class: entry.fromClass,
            status: entry.fromStatus,
            statusDate: entry.fromStatus === 'Aktif' ? undefined : st.statusDate,
            statusReason: entry.fromStatus === 'Aktif' ? undefined : st.statusReason,
            effectiveJoinDate: entry.fromEffectiveJoinDate,
            promotionBadge: entry.fromPromotionBadge,
            classHistory: (st.classHistory || []).filter(h => h.id !== entry.historyEntryId),
            updatedAt: nowIso
          };
          restoredDocs.push(restored);
          return restored;
        })
      );

      const updatedBatch: PromotionBatch = {
        ...targetBatch,
        status: 'rolled_back',
        rolledBackAt: nowIso
      };
      const nextBatches = promotionBatches.map(b => (b.id === batchId ? updatedBatch : b));

      setStudents(nextStudents);
      setPromotionBatches(nextBatches);

      try {
        localStorage.setItem('qr_presensi_students', JSON.stringify(nextStudents));
        localStorage.setItem('qr_presensi_promotion_batches', JSON.stringify(nextBatches));
      } catch (e) {}

      await executeChunkedBatch(restoredDocs, (batch, st) => {
        batch.set(doc(db, 'students', st.id), deepSanitizeForFirestore(st));
      }, 30, 'students');

      await safeFirestoreWrite(
        () => setDoc(doc(db, 'promotion_batches', updatedBatch.id), deepSanitizeForFirestore(updatedBatch), { merge: true }),
        OperationType.UPDATE,
        `promotion_batches/${updatedBatch.id}`
      );

      syncStudentsToSheets(nextStudents);
      const msg = `Batch "${targetBatch.title}" berhasil dibatalkan. ${restoredDocs.length} siswa kembali ke kelas semula.`;
      showToast(msg, 'success');
      return { success: true, restoredCount: restoredDocs.length, message: msg };
    } catch (err: any) {
      const msg = `Gagal membatalkan batch: ${err?.message || 'Terjadi kesalahan'}`;
      showToast(msg, 'error');
      return { success: false, restoredCount: 0, message: msg };
    }
  }, [students, promotionBatches, showToast, syncStudentsToSheets]);

  // Pratinjau dampak penuh sebelum mengganti atau menggabungkan nama kelas lintas modul
  const previewRenameClass = useCallback((
    oldName: string,
    newName: string,
    options?: Partial<RenameClassScopeOptions>
  ): RenameClassImpactSummary => {
    return computeRenameClassImpact({
      oldName,
      newName,
      options,
      students,
      attendance,
      journals,
      gradeSheets,
      teachingSchedules,
      announcements,
      classGroups,
      settings
    });
  }, [students, attendance, journals, gradeSheets, teachingSchedules, announcements, classGroups, settings]);

  const studentsLatestRef = useRef<Student[]>(students);
  studentsLatestRef.current = students;
  const settingsLatestRef = useRef<AppSettings>(settings);
  settingsLatestRef.current = settings;

  // Mesin rename / rapikan nama kelas massal lintas modul (aman write-before-delete untuk leger nilai)
  const renameClassAcrossApp = useCallback(async (
    oldName: string,
    newName: string,
    options?: Partial<RenameClassScopeOptions>,
    meta?: { skipHistory?: boolean }
  ): Promise<RenameClassResult> => {
    const opts: RenameClassScopeOptions = { ...DEFAULT_RENAME_CLASS_SCOPE, ...(options || {}) };
    const impact = computeRenameClassImpact({
      oldName,
      newName,
      options: opts,
      students,
      attendance,
      journals,
      gradeSheets,
      teachingSchedules,
      announcements,
      classGroups,
      settings
    });

    const emptyUpdated = {
      students: 0,
      attendance: 0,
      journals: 0,
      gradeSheets: 0,
      gradeSheetsMerged: 0,
      schedules: 0,
      announcements: 0,
      settingsP5Keys: 0,
      classGroups: 0,
      localDraftRefs: 0
    };

    if (impact.validationError) {
      showToast(impact.validationError, 'error');
      return {
        success: false,
        oldName: impact.oldName,
        newName: impact.newName,
        isMerge: false,
        updatedCounts: emptyUpdated,
        totalUpdated: 0,
        message: impact.validationError
      };
    }

    if (impact.isNoOp) {
      const msg = 'Nama kelas baru sama persis dengan nama lama.';
      return {
        success: true,
        oldName: impact.oldName,
        newName: impact.newName,
        isMerge: false,
        updatedCounts: emptyUpdated,
        totalUpdated: 0,
        message: msg
      };
    }

    const oldTrimmed = trimClassName(oldName);
    const newTrimmed = trimClassName(newName);
    const oldLower = classKeyLower(oldTrimmed);
    const newLower = classKeyLower(newTrimmed);
    const nowIso = new Date().toISOString();

    const updatedCounts = { ...emptyUpdated };

    try {
      // 1. GRADE SHEETS — WAJIB WRITE-BEFORE-DELETE agar tidak ada satu pun nilai siswa yang hilang
      let nextGradeSheets = gradeSheets;
      if (opts.updateGradeSheets) {
        const sheetsToWrite: ClassGradeSheet[] = [];
        const docIdsToDelete: string[] = [];
        const oldSheetIdSet = new Set<string>();
        const targetById = new Map<string, ClassGradeSheet>();

        gradeSheets.forEach(gs => {
          const docId = gs.id || buildGradeSheetDocId(gs.kelas, gs.semester, gs.tahunAjaran);
          targetById.set(docId, gs);
        });

        const updatedById = new Map<string, ClassGradeSheet>(targetById);

        gradeSheets.forEach(gs => {
          if (classKeyLower(gs.kelas) !== oldLower) return;
          const oldId = gs.id || buildGradeSheetDocId(gs.kelas, gs.semester, gs.tahunAjaran);
          const newId = buildGradeSheetDocId(newTrimmed, gs.semester, gs.tahunAjaran);
          oldSheetIdSet.add(oldId);

          const existingTarget = !impact.isCaseOnlyChange && newId !== oldId
            ? updatedById.get(newId)
            : undefined;

          if (existingTarget && classKeyLower(existingTarget.kelas) === newLower) {
            const merged = mergeGradeSheetData(gs, existingTarget, newTrimmed, newId);
            updatedById.set(newId, merged);
            sheetsToWrite.push(merged);
            updatedCounts.gradeSheetsMerged += 1;
          } else {
            const migrated: ClassGradeSheet = {
              ...gs,
              id: newId,
              kelas: newTrimmed,
              updatedAt: nowIso
            };
            updatedById.set(newId, migrated);
            sheetsToWrite.push(migrated);
          }

          if (newId !== oldId) {
            updatedById.delete(oldId);
            docIdsToDelete.push(oldId);
          }
          updatedCounts.gradeSheets += 1;
        });

        if (sheetsToWrite.length > 0) {
          // Deduplikasi jika ada lebih dari satu source menuju ID baru yang sama
          const uniqueWritesMap = new Map<string, ClassGradeSheet>();
          sheetsToWrite.forEach(sh => uniqueWritesMap.set(sh.id, sh));
          const uniqueWrites = Array.from(uniqueWritesMap.values());

          await executeChunkedBatch(uniqueWrites, (batch, gs) => {
            batch.set(doc(db, 'gradeSheets', gs.id), deepSanitizeForFirestore(gs));
          }, 20, 'gradeSheets');

          const uniqueDeletes = Array.from(new Set(docIdsToDelete)).filter(id => !uniqueWritesMap.has(id));
          if (uniqueDeletes.length > 0) {
            await executeChunkedBatch(uniqueDeletes, (batch, oldId) => {
              batch.delete(doc(db, 'gradeSheets', oldId));
            }, 20, 'gradeSheets');
          }

          setGradeSheets(prev => {
            const nextById = new Map<string, ClassGradeSheet>(prev.map(s => [s.id, s]));
            uniqueDeletes.forEach(id => nextById.delete(id));
            uniqueWrites.forEach(sh => nextById.set(sh.id, sh));
            const next = Array.from(nextById.values());
            try {
              localStorage.setItem('qr_presensi_grade_sheets_all', JSON.stringify(next));
            } catch (e) {
              console.warn('LocalStorage save warning for gradeSheets rename:', e);
            }
            return next;
          });
        }
      }

      // 2. MASTER ROMBEL (class_groups) — rename atau merge tanpa duplikasi
      if (opts.updateClassGroups) {
        const sourceGroups = classGroups.filter(g => classKeyLower(g.name) === oldLower);
        if (sourceGroups.length > 0) {
          const targetGroup = !impact.isCaseOnlyChange
            ? classGroups.find(g => classKeyLower(g.name) === newLower && classKeyLower(g.name) !== oldLower)
            : undefined;

          let targetGroupRef: ClassGroup | undefined;
          let removedGroupIds = new Set<string>();
          let updatedGroupMap = new Map<string, ClassGroup>();

          if (targetGroup) {
            // Merge metadata kosong dari source ke target, lalu hapus source duplikat
            const primarySource = sourceGroups[0];
            const mergedTarget: ClassGroup = {
              ...targetGroup,
              specializationLabel: targetGroup.specializationLabel || primarySource.specializationLabel,
              homeroomTeacher: targetGroup.homeroomTeacher || primarySource.homeroomTeacher,
              academicYear: targetGroup.academicYear || primarySource.academicYear,
              updatedAt: nowIso
            };
            await safeFirestoreWrite(
              () => setDoc(doc(db, 'class_groups', mergedTarget.id), deepSanitizeForFirestore(mergedTarget), { merge: true }),
              OperationType.UPDATE,
              `class_groups/${mergedTarget.id}`
            );

            await executeChunkedBatch<ClassGroup>(sourceGroups, (batch, sg) => {
              batch.delete(doc(db, 'class_groups', sg.id));
            }, 20, 'class_groups');

            targetGroupRef = mergedTarget;
            removedGroupIds = new Set(sourceGroups.map(s => s.id));
            updatedCounts.classGroups = sourceGroups.length;
          } else {
            const updatedGroups: ClassGroup[] = sourceGroups.map(sg => ({
              ...sg,
              name: newTrimmed,
              updatedAt: nowIso
            }));
            await executeChunkedBatch<ClassGroup>(updatedGroups, (batch, ug) => {
              batch.set(doc(db, 'class_groups', ug.id), deepSanitizeForFirestore(ug), { merge: true });
            }, 20, 'class_groups');

            updatedGroupMap = new Map<string, ClassGroup>(updatedGroups.map(ug => [ug.id, ug]));
            updatedCounts.classGroups = updatedGroups.length;
          }

          setClassGroups(prev => {
            const next = targetGroupRef
              ? prev
                  .filter(g => !removedGroupIds.has(g.id))
                  .map(g => (g.id === targetGroupRef.id ? targetGroupRef : g))
              : prev.map(g => updatedGroupMap.get(g.id) || g);
            const sorted = next.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, 'id', { numeric: true }));
            try { localStorage.setItem('qr_presensi_class_groups', JSON.stringify(sorted)); } catch (e) { console.warn('LocalStorage save warning for classGroups rename:', e); }
            return sorted;
          });
        }
      }

      // 3. DATA SISWA (students)
      if (opts.updateStudents) {
        const affectedStudents: Student[] = [];
        const updatedMap = new Map<string, Student>();

        students.forEach(s => {
          if (classKeyLower(s.class) !== oldLower) return;
          if (!opts.includeInactiveStudents && isInactiveStudentStatus(s.status)) return;
          const updatedStudent: Student = {
            ...s,
            class: newTrimmed,
            updatedAt: nowIso
          };
          affectedStudents.push(updatedStudent);
          updatedMap.set(s.id, updatedStudent);
        });

        if (affectedStudents.length > 0) {
          await executeChunkedBatch<Student>(affectedStudents, (batch, st) => {
            batch.set(doc(db, 'students', st.id), deepSanitizeForFirestore(st), { merge: true });
          }, 30, 'students');

          const nextStudentsSnapshot = sortStudents(studentsLatestRef.current.map(s => updatedMap.get(s.id) || s));
          studentsLatestRef.current = nextStudentsSnapshot;
          setStudents(prev => {
            const next = sortStudents(prev.map(s => updatedMap.get(s.id) || s));
            try {
              localStorage.setItem('qr_presensi_students', JSON.stringify(next));
            } catch (e) {
              console.warn('LocalStorage save warning for students rename:', e);
            }
            return next;
          });
          updatedCounts.students = affectedStudents.length;
          syncStudentsToSheets(nextStudentsSnapshot);
        }
      }

      // 4. RIWAYAT PRESENSI (attendance)
      if (opts.updateAttendance) {
        const affectedAttendance = attendance
          .filter(a => classKeyLower(a.class) === oldLower)
          .map(a => ({ ...a, class: newTrimmed }));

        if (affectedAttendance.length > 0) {
          await executeChunkedBatch<AttendanceRecord>(affectedAttendance, (batch, rec) => {
            batch.set(doc(db, 'attendance', rec.id), sanitizeForFirestore(rec), { merge: true });
          }, 40, 'attendance');

          const updatedMap = new Map<string, AttendanceRecord>(affectedAttendance.map(a => [a.id, a]));
          setAttendance(prev => {
            const next = prev.map(a => updatedMap.get(a.id) || a);
            try { localStorage.setItem('qr_presensi_attendance', JSON.stringify(next)); } catch (e) { console.warn('LocalStorage save warning for attendance rename:', e); }
            return next;
          });
          updatedCounts.attendance = affectedAttendance.length;
        }
      }

      // 5. JURNAL MENGAJAR (journals)
      if (opts.updateJournals) {
        const affectedJournals = journals
          .filter(j => classKeyLower(j.kelas) === oldLower)
          .map(j => ({ ...j, kelas: newTrimmed }));

        if (affectedJournals.length > 0) {
          await executeChunkedBatch<TeachingJournal>(affectedJournals, (batch, jr) => {
            batch.set(doc(db, 'journals', jr.id), deepSanitizeForFirestore(jr), { merge: true });
          }, 30, 'journals');

          const updatedMap = new Map<string, TeachingJournal>(affectedJournals.map(j => [j.id, j]));
          setJournals(prev => {
            const next = prev.map(j => updatedMap.get(j.id) || j);
            try { localStorage.setItem('qr_presensi_journals', JSON.stringify(next)); } catch (e) { console.warn('LocalStorage save warning for journals rename:', e); }
            return next;
          });
          updatedCounts.journals = affectedJournals.length;
        }
      }

      // 6. JADWAL MENGAJAR (teaching_schedules)
      if (opts.updateSchedules) {
        const affectedSchedules = teachingSchedules
          .filter(sc => classKeyLower(sc.kelas) === oldLower)
          .map(sc => ({ ...sc, kelas: newTrimmed }));

        if (affectedSchedules.length > 0) {
          await executeChunkedBatch<TeachingScheduleItem>(affectedSchedules, (batch, sc) => {
            batch.set(doc(db, 'teaching_schedules', sc.id), deepSanitizeForFirestore(sc), { merge: true });
          }, 30, 'teaching_schedules');

          const updatedMap = new Map<string, TeachingScheduleItem>(affectedSchedules.map(sc => [sc.id, sc]));
          setTeachingSchedules(prev => {
            const next = prev.map(sc => updatedMap.get(sc.id) || sc);
            try { localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(next)); } catch (e) { console.warn('LocalStorage save warning for teaching_schedules rename:', e); }
            return next;
          });
          updatedCounts.schedules = affectedSchedules.length;
        }
      }

      // 7. PENGUMUMAN (announcements.targetClasses)
      if (opts.updateAnnouncements) {
        const affectedAnnouncements: Announcement[] = [];
        announcements.forEach(ann => {
          if (!Array.isArray(ann.targetClasses)) return;
          if (!ann.targetClasses.some(c => classKeyLower(c) === oldLower)) return;
          const nextTargets = Array.from(
            new Set(ann.targetClasses.map(c => (classKeyLower(c) === oldLower ? newTrimmed : c)))
          );
          affectedAnnouncements.push({
            ...ann,
            targetClasses: nextTargets,
            updatedAt: nowIso
          });
        });

        if (affectedAnnouncements.length > 0) {
          await executeChunkedBatch(affectedAnnouncements, (batch, ann) => {
            batch.set(doc(db, 'announcements', ann.id), deepSanitizeForFirestore(ann), { merge: true });
          }, 25, 'announcements');

          const updatedMap = new Map<string, Announcement>(affectedAnnouncements.map(a => [a.id, a]));
          setAnnouncements(prev => {
            const next = prev.map(a => updatedMap.get(a.id) || a);
            try { localStorage.setItem('qr_presensi_announcements', JSON.stringify(next)); } catch (e) { console.warn('LocalStorage save warning for announcements rename:', e); }
            return next;
          });
          updatedCounts.announcements = affectedAnnouncements.length;
        }
      }

      // 8. PENGATURAN KOKURIKULER / P5 (settings.classKokurikulerP5Map)
      if (opts.updateSettingsP5 && settingsLatestRef.current.classKokurikulerP5Map) {
        const { nextMap, changedKeys } = renameClassInKokurikulerMap(
          settingsLatestRef.current.classKokurikulerP5Map,
          oldTrimmed,
          newTrimmed
        );
        if (changedKeys > 0) {
          const nextSettingsSnapshot: AppSettings = {
            ...settingsLatestRef.current,
            classKokurikulerP5Map: nextMap
          };
          settingsLatestRef.current = nextSettingsSnapshot;
          setSettings(prev => {
            const { nextMap: mergedMap } = renameClassInKokurikulerMap(
              prev.classKokurikulerP5Map,
              oldTrimmed,
              newTrimmed
            );
            const next: AppSettings = {
              ...prev,
              classKokurikulerP5Map: mergedMap
            };
            try {
              localStorage.setItem('qr_presensi_settings', JSON.stringify(next));
            } catch (e) {
              console.warn('LocalStorage save warning for settings P5 rename:', e);
            }
            return next;
          });
          updatedCounts.settingsP5Keys = changedKeys;
          await safeFirestoreWrite(
            () => setDoc(doc(db, 'settings', 'app_settings'), deepSanitizeForFirestore(nextSettingsSnapshot), { merge: true }),
            OperationType.UPDATE,
            'settings/app_settings'
          );
          syncSettingsToSheets(nextSettingsSnapshot);
        }
      }

      // 9. DRAFT PEMETAAN LOKAL (localStorage)
      if (opts.updateLocalDraft) {
        updatedCounts.localDraftRefs = renameClassInLocalDraft(oldTrimmed, newTrimmed);
      }

      const totalUpdated =
        updatedCounts.students +
        updatedCounts.attendance +
        updatedCounts.journals +
        updatedCounts.gradeSheets +
        updatedCounts.schedules +
        updatedCounts.announcements +
        updatedCounts.settingsP5Keys +
        updatedCounts.classGroups +
        updatedCounts.localDraftRefs;

      if (!meta?.skipHistory && totalUpdated > 0) {
        appendRenameHistoryEntry({
          executedBy: settings?.namaGuru || 'Administrator',
          items: [
            {
              oldName: oldTrimmed,
              newName: newTrimmed,
              isMerge: impact.isMerge,
              totalUpdated,
              scope: opts
            }
          ]
        });
      }

      const msg = impact.isMerge
        ? `Kelas "${oldTrimmed}" berhasil digabungkan ke "${newTrimmed}" (${totalUpdated} data disinkronkan dengan aman).`
        : `Nama kelas "${oldTrimmed}" berhasil diubah menjadi "${newTrimmed}" (${totalUpdated} data disinkronkan tanpa kehilangan riwayat).`;
      showToast(msg, 'success');

      return {
        success: true,
        oldName: oldTrimmed,
        newName: newTrimmed,
        isMerge: impact.isMerge,
        updatedCounts,
        totalUpdated,
        message: msg
      };
    } catch (err: any) {
      const msg = `Gagal mengganti nama kelas "${oldTrimmed}": ${err?.message || 'Terjadi kesalahan'}`;
      showToast(msg, 'error');
      return {
        success: false,
        oldName: oldTrimmed,
        newName: newTrimmed,
        isMerge: impact.isMerge,
        updatedCounts,
        totalUpdated: 0,
        message: msg
      };
    }
  }, [
    students,
    attendance,
    journals,
    gradeSheets,
    teachingSchedules,
    announcements,
    classGroups,
    settings,
    showToast,
    syncStudentsToSheets,
    syncSettingsToSheets
  ]);

  const updateStudentStatus = useCallback((
    id: string,
    status: StudentStatus,
    statusReason?: string,
    statusDate?: string
  ) => {
    const existingStudent = students.find(s => s.id === id);
    if (!existingStudent) return;
    const targetDate = statusDate || getTodayString(settings?.timezone);
    updateStudent(id, {
      status,
      statusDate: status === 'Aktif' ? undefined : targetDate,
      statusReason: status === 'Aktif' ? undefined : (statusReason || undefined),
      updatedAt: new Date().toISOString()
    });
    showToast(`Status siswa "${existingStudent.name}" diubah menjadi: ${status.toUpperCase()}`, 'success');
  }, [students, settings?.timezone, updateStudent, showToast]);

  const updateStudentProfile = useCallback(async (studentId: string, profileData: Partial<Student>): Promise<boolean> => {
    try {
      updateStudent(studentId, {
        ...profileData,
        updatedAt: new Date().toISOString()
      });
      return true;
    } catch (err) {
      console.error('Failed to update student profile', err);
      showToast('Gagal memperbarui profil siswa.', 'error');
      return false;
    }
  }, [updateStudent, showToast]);

  const resetStudentPin = useCallback((studentId: string, customPin?: string): { success: boolean; pin: string } => {
    const target = students.find(s => s.id === studentId);
    if (!target) return { success: false, pin: '' };

    // Default to last 6 digits of NISN or '123456'
    const defaultPin = target.nisn && target.nisn.length >= 6 
      ? target.nisn.slice(-6) 
      : (target.nisn || '123456');
    const finalPin = customPin !== undefined ? customPin : defaultPin;

    updateStudent(studentId, {
      studentPin: finalPin,
      updatedAt: new Date().toISOString()
    });

    showToast(`PIN Akun Siswa ${target.name} berhasil di-reset menjadi: ${finalPin}`, 'success');
    return { success: true, pin: finalPin };
  }, [students, updateStudent, showToast]);

  const deleteStudent = useCallback((id: string) => {
    const target = students.find(s => s.id === id);
    if (target) {
      deleteStudentFromSheets(target);
      setAttendance(prev => prev.filter(a => a.studentId !== id && a.nisn !== target.nisn));
    }
    setStudents(prev => prev.filter(s => s.id !== id));
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'students', id)),
      OperationType.DELETE,
      `students/${id}`
    );
    syncStudentsToSheets(students.filter(s => s.id !== id));
    showToast(`Data siswa ${target ? target.name : ''} & riwayat presensinya berhasil dihapus.`, 'info');
  }, [students, deleteStudentFromSheets, syncStudentsToSheets, showToast]);

  const deleteStudentsBulk = useCallback((ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const targetSet = new Set(ids);
    const targets = students.filter(s => targetSet.has(s.id));
    const targetNisns = new Set(targets.map(s => s.nisn).filter(Boolean));

    // 1. Remove from Google Sheets
    targets.forEach(t => {
      deleteStudentFromSheets(t);
    });

    // 2. Cascade remove related attendance records in local state
    const nextAttendance = attendance.filter(a => !targetSet.has(a.studentId) && !targetNisns.has(a.nisn));
    setAttendance(nextAttendance);

    // 3. Remove from students local state
    const remainingStudents = students.filter(s => !targetSet.has(s.id));
    setStudents(remainingStudents);

    // 4. Batch delete from Firestore students collection
    executeChunkedBatch<Student>(
      targets,
      (batch, st) => {
        batch.delete(doc(db, 'students', st.id));
      },
      30,
      'students'
    );

    // 5. Batch delete cascading attendance from Firestore
    const affectedAttendance = attendance.filter(a => targetSet.has(a.studentId) || targetNisns.has(a.nisn));
    if (affectedAttendance.length > 0) {
      executeChunkedBatch<AttendanceRecord>(
        affectedAttendance,
        (batch, att) => {
          batch.delete(doc(db, 'attendance', att.id));
        },
        30,
        'attendance'
      );
    }

    // 6. Sync remaining students to Sheets
    syncStudentsToSheets(remainingStudents);

    showToast(`Berhasil menghapus ${targets.length} data siswa beserta riwayat presensinya.`, 'info');
  }, [students, attendance, deleteStudentFromSheets, syncStudentsToSheets, showToast]);

  const deleteAttendance = useCallback((id: string) => {
    const target = attendance.find(a => a.id === id);
    if (target) {
      deleteRecordFromSheets(target);
    }
    const nextAtt = attendance.filter(a => a.id !== id);
    setAttendance(nextAtt);
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'attendance', id)),
      OperationType.DELETE,
      `attendance/${id}`
    );
    if (target) {
      syncJournalAttendanceForClassAndDate(target.date, target.class, nextAtt);
    }
    showToast('Catatan presensi berhasil dihapus & jurnal disinkronkan.', 'info');
  }, [attendance, deleteRecordFromSheets, showToast, syncJournalAttendanceForClassAndDate]);

  const clearAttendanceForClassAndDate = useCallback((targetDate: string, targetKelas: string): { count: number; success: boolean } => {
    if (!targetDate) return { count: 0, success: false };
    const cleanDate = cleanDateFormat(targetDate);
    const cleanClass = targetKelas ? targetKelas.trim().toLowerCase() : '';
    const isAllClasses = !cleanClass || cleanClass === 'semua' || cleanClass === 'semua kelas';

    // Map students for class matching fallback
    const studentClassMap = new Map<string, string>();
    students.forEach(s => {
      if (s.id && s.class) studentClassMap.set(s.id, s.class.trim().toLowerCase());
      if (s.nisn && s.class) studentClassMap.set(s.nisn, s.class.trim().toLowerCase());
    });

    const matchingRecords = attendance.filter(a => {
      const aDateClean = cleanDateFormat(a.date);
      const isDateMatch = aDateClean === cleanDate || (a.date && a.date.startsWith(cleanDate)) || a.date === targetDate;
      if (!isDateMatch) return false;
      if (isAllClasses) return true;

      const directClass = a.class ? a.class.trim().toLowerCase() : '';
      const mappedClass = (a.studentId && studentClassMap.get(a.studentId)) || (a.nisn && studentClassMap.get(a.nisn)) || '';
      return directClass === cleanClass || mappedClass === cleanClass;
    });

    if (matchingRecords.length === 0) {
      showToast(`Tidak ditemukan data presensi pada tanggal ${cleanDate}${!isAllClasses ? ` kelas ${targetKelas}` : ''}.`, 'info');
      return { count: 0, success: true };
    }

    const matchingIds = new Set(matchingRecords.map(r => r.id));
    const nextAtt = attendance.filter(a => !matchingIds.has(a.id));
    setAttendance(nextAtt);
    try {
      localStorage.setItem('qr_presensi_attendance', JSON.stringify(nextAtt));
    } catch (e) {}

    // Batch delete from Firestore
    executeChunkedBatch<AttendanceRecord>(
      matchingRecords,
      (batch, r) => {
        batch.delete(doc(db, 'attendance', r.id));
      },
      30,
      'attendance'
    );

    // Sync deletion with sheets
    matchingRecords.forEach(r => {
      deleteRecordFromSheets(r);
    });

    // Update journal absence recomputation
    if (isAllClasses) {
      const distinctClasses = Array.from(new Set(matchingRecords.map(r => r.class))).filter(Boolean);
      distinctClasses.forEach(cls => {
        syncJournalAttendanceForClassAndDate(cleanDate, cls, nextAtt);
      });
    } else {
      syncJournalAttendanceForClassAndDate(cleanDate, targetKelas, nextAtt);
    }

    const msg = `Berhasil mengosongkan ${matchingRecords.length} log presensi pada tanggal ${cleanDate}${!isAllClasses ? ` kelas ${targetKelas}` : ''}.`;
    showToast(msg, 'success');
    return { count: matchingRecords.length, success: true };
  }, [attendance, students, deleteRecordFromSheets, showToast, syncJournalAttendanceForClassAndDate]);

  const updateAttendanceStatus = useCallback((id: string, newStatus: AttendanceStatus, note?: string) => {
    let updatedRecord: AttendanceRecord | null = null;
    const nextAtt = attendance.map(a => {
      if (a.id === id) {
        updatedRecord = { ...a, status: newStatus, note: note !== undefined ? note : a.note };
        return updatedRecord;
      }
      return a;
    });
    setAttendance(nextAtt);
    if (updatedRecord) {
      const rec = updatedRecord as AttendanceRecord;
      safeFirestoreWrite(
        () => updateDoc(doc(db, 'attendance', id), sanitizeForFirestore({ status: newStatus, note: note || '' })),
        OperationType.UPDATE,
        `attendance/${id}`
      );
      syncRecordToSheets(rec);
      syncJournalAttendanceForClassAndDate(rec.date, rec.class, nextAtt);
    }
    showToast('Status presensi telah diperbarui & jurnal disinkronkan.', 'success');
  }, [attendance, syncRecordToSheets, showToast, syncJournalAttendanceForClassAndDate]);

  const editAttendanceRecord = useCallback((id: string, updatedFields: Partial<AttendanceRecord>) => {
    let updatedRecord: AttendanceRecord | null = null;
    const oldRecord = attendance.find(a => a.id === id);
    const nextAtt = attendance.map(a => {
      if (a.id === id) {
        updatedRecord = { ...a, ...updatedFields };
        return updatedRecord;
      }
      return a;
    });
    setAttendance(nextAtt);
    if (updatedRecord) {
      const rec = updatedRecord as AttendanceRecord;
      safeFirestoreWrite(
        () => updateDoc(doc(db, 'attendance', id), sanitizeForFirestore(updatedFields)),
        OperationType.UPDATE,
        `attendance/${id}`
      );
      syncRecordToSheets(rec);

      // Auto cross-synchronize journals on edited date/class
      if (oldRecord) {
        syncJournalAttendanceForClassAndDate(oldRecord.date, oldRecord.class, nextAtt);
        if (rec.date !== oldRecord.date || rec.class !== oldRecord.class) {
          syncJournalAttendanceForClassAndDate(rec.date, rec.class, nextAtt);
        }
      } else {
        syncJournalAttendanceForClassAndDate(rec.date, rec.class, nextAtt);
      }
    }
    showToast('Data riwayat presensi & jurnal terkait berhasil diperbarui.', 'success');
  }, [attendance, syncRecordToSheets, showToast, syncJournalAttendanceForClassAndDate]);

  const updateSettings = useCallback((newSettings: Partial<AppSettings>) => {
    setSettings(prev => {
      const updated = { ...prev, ...newSettings };
      if ((!updated.spreadsheetUrl || !updated.spreadsheetUrl.trim()) && prev.spreadsheetUrl) {
        updated.spreadsheetUrl = prev.spreadsheetUrl;
      }
      try {
        localStorage.setItem('qr_presensi_settings', JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to save settings to localStorage:', e);
      }
      safeFirestoreWrite(
        () => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(updated), { merge: true }),
        OperationType.WRITE,
        'settings/app_settings'
      );
      syncSettingsToSheets(updated);
      return updated;
    });
    showToast('Pengaturan aplikasi & profil guru berhasil disimpan & disinkronkan.', 'success');
  }, [showToast, syncSettingsToSheets]);

  const addJournal = useCallback((newJournal: Omit<TeachingJournal, 'id'>): TeachingJournal => {
    const patchedFields = { ...newJournal };
    if (patchedFields.date && !patchedFields.day) {
      patchedFields.day = formatIndonesianDayAndDate(patchedFields.date).day;
    }

    const journal: TeachingJournal = {
      ...patchedFields,
      id: 'jrn-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString()
    };
    setJournals(prev => [journal, ...prev]);
    safeFirestoreWrite(
      () => setDoc(doc(db, 'journals', journal.id), sanitizeForFirestore(journal)),
      OperationType.CREATE,
      `journals/${journal.id}`
    );
    showToast('Jurnal mengajar berhasil ditambahkan.', 'success');
    return journal;
  }, [showToast]);

  const updateJournal = useCallback((id: string, updatedFields: Partial<TeachingJournal>) => {
    const prevJournal = journals.find(j => j.id === id);
    const patchedFields = { ...updatedFields };
    if (patchedFields.date && !patchedFields.day) {
      patchedFields.day = formatIndonesianDayAndDate(patchedFields.date).day;
    }

    setJournals(prev => prev.map(j => j.id === id ? { ...j, ...patchedFields } : j));
    safeFirestoreWrite(
      () => updateDoc(doc(db, 'journals', id), sanitizeForFirestore(patchedFields)),
      OperationType.UPDATE,
      `journals/${id}`
    );

    const targetDate = patchedFields.date || prevJournal?.date;
    const targetKelas = patchedFields.kelas || prevJournal?.kelas;
    if (targetDate && targetKelas) {
      setTimeout(() => {
        syncJournalAttendanceForClassAndDate(targetDate, targetKelas);
        if (prevJournal && (prevJournal.date !== targetDate || prevJournal.kelas !== targetKelas)) {
          syncJournalAttendanceForClassAndDate(prevJournal.date, prevJournal.kelas);
        }
      }, 100);
    }

    showToast('Jurnal mengajar berhasil diperbarui & disinkronkan.', 'success');
  }, [journals, showToast, syncJournalAttendanceForClassAndDate]);

  const deleteJournal = useCallback((id: string) => {
    setJournals(prev => prev.filter(j => j.id !== id));
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'journals', id)),
      OperationType.DELETE,
      `journals/${id}`
    );
    showToast('Jurnal mengajar berhasil dihapus.', 'info');
  }, [showToast]);

  const markClassMeetingSituation = useCallback(async (params: {
    date: string;
    targetClasses: string[];
    situationCode: MeetingSituationCode;
    title?: string;
    metode?: string;
    note?: string;
    mapel?: string;
    clearExistingAttendance?: boolean;
  }): Promise<{ success: boolean; createdCount: number; updatedCount: number; clearedAttendanceCount: number; message: string }> => {
    const cleanDate = cleanDateFormat(params.date);
    if (!cleanDate || cleanDate.length !== 10) {
      const msg = 'Tanggal pertemuan tidak valid.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, clearedAttendanceCount: 0, message: msg };
    }

    const uniqueClasses = Array.from(new Set<string>(params.targetClasses.map(c => c.trim()).filter(Boolean)));
    if (uniqueClasses.length === 0) {
      const msg = 'Pilih minimal 1 kelas sasaran.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, clearedAttendanceCount: 0, message: msg };
    }

    const meta = MEETING_SITUATION_META[params.situationCode] || MEETING_SITUATION_META.NORMAL;
    const isNeutral = isNeutralNonKbmSituation(params.situationCode);
    const dayInfo = formatIndonesianDayAndDate(cleanDate);
    const defaultMapel = (params.mapel || settings.mataPelajaran || 'Agenda Sekolah').trim().slice(0, 100);
    const cleanTitle = (params.title || meta.defaultMateri || meta.label).trim().slice(0, 500);
    const cleanMetode = (params.metode || meta.defaultMetode).trim().slice(0, 200);
    const cleanNote = (params.note || meta.defaultCatatan).trim().slice(0, 1000);
    const cleanSituationNote = (params.note || params.title || meta.label).trim().slice(0, 500);

    let createdCount = 0;
    let updatedCount = 0;
    const nextJournals = [...journals];
    const firestoreDocsToWrite: Array<{ id: string; data: TeachingJournal; isUpdate: boolean }> = [];

    uniqueClasses.forEach((cls, idx) => {
      const normalizedCls = cls.toLowerCase();
      const existingIdx = nextJournals.findIndex(
        j => cleanDateFormat(j.date) === cleanDate && (j.kelas || '').trim().toLowerCase() === normalizedCls
      );
      const classStudentCount = students.filter(
        s => (s.class || '').trim().toLowerCase() === normalizedCls && s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'
      ).length || 30;

      if (existingIdx >= 0) {
        const existing = nextJournals[existingIdx];
        const updated: TeachingJournal = {
          ...existing,
          date: cleanDate,
          day: dayInfo.day || existing.day,
          materi: cleanTitle || existing.materi,
          metode: cleanMetode || existing.metode,
          catatan: cleanNote || existing.catatan,
          sessionSituation: params.situationCode,
          sessionSituationNote: cleanSituationNote,
          totalSiswa: classStudentCount,
          ...(isNeutral
            ? {
                siswaTidakHadirNama: '-',
                siswaTidakHadirKet: params.situationCode,
                siswaTidakHadirJml: 0
              }
            : {})
        };
        nextJournals[existingIdx] = updated;
        firestoreDocsToWrite.push({ id: updated.id, data: updated, isUpdate: true });
        updatedCount++;
      } else {
        const safeClsSlug = cls.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24);
        const docId = `jrn-sit-${cleanDate}-${safeClsSlug}-${Date.now().toString(36)}${idx}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const absenceData = !isNeutral ? computeAbsenceForClassAndDate(cleanDate, cls, attendance, students) : null;
        const created: TeachingJournal = {
          id: docId,
          date: cleanDate,
          day: dayInfo.day || '',
          kelas: cls.slice(0, 50),
          mapel: defaultMapel,
          materi: cleanTitle,
          metode: cleanMetode,
          siswaTidakHadirNama: isNeutral ? '-' : (absenceData?.siswaTidakHadirNama || '-'),
          siswaTidakHadirKet: isNeutral ? params.situationCode : (absenceData?.siswaTidakHadirKet || '-'),
          siswaTidakHadirJml: isNeutral ? 0 : (absenceData?.siswaTidakHadirJml || 0),
          totalSiswa: absenceData?.totalSiswa || classStudentCount,
          paraf: 'Paraf',
          catatan: cleanNote,
          sessionSituation: params.situationCode,
          sessionSituationNote: cleanSituationNote,
          createdAt: new Date().toISOString()
        };
        nextJournals.unshift(created);
        firestoreDocsToWrite.push({ id: created.id, data: created, isUpdate: false });
        createdCount++;
      }
    });

    setJournals(nextJournals);
    try {
      localStorage.setItem('qr_presensi_journals', JSON.stringify(nextJournals));
    } catch (e) {}

    // Persist journals via chunked batch
    await executeChunkedBatch(
      firestoreDocsToWrite,
      (batch, item) => {
        const ref = doc(db, 'journals', item.id);
        batch.set(ref, sanitizeForFirestore(item.data), { merge: true });
      },
      30,
      'journals/situation-batch'
    );

    // Opsional bersihkan presensi siswa yang terlanjur tercatat pada hari Non-KBM netral (KS/DL/LB)
    let clearedAttendanceCount = 0;
    if (isNeutral && params.clearExistingAttendance) {
      const targetClassSet = new Set(uniqueClasses.map(c => c.toLowerCase()));
      const matchingAtts = attendance.filter(
        a => cleanDateFormat(a.date) === cleanDate && targetClassSet.has((a.class || '').trim().toLowerCase())
      );
      if (matchingAtts.length > 0) {
        clearedAttendanceCount = matchingAtts.length;
        const removeIds = new Set(matchingAtts.map(a => a.id));
        const remainingAtt = attendance.filter(a => !removeIds.has(a.id));
        setAttendance(remainingAtt);
        try {
          localStorage.setItem('qr_presensi_attendance', JSON.stringify(remainingAtt));
        } catch (e) {}

        await executeChunkedBatch<AttendanceRecord>(
          matchingAtts,
          (batch, attItem) => {
            batch.delete(doc(db, 'attendance', attItem.id));
          },
          30,
          'attendance/clear-nonkbm-batch'
        );
      }
    }

    const scopeText = uniqueClasses.length === 1 ? `Kelas ${uniqueClasses[0]}` : `${uniqueClasses.length} kelas`;
    const clearText = clearedAttendanceCount > 0 ? ` (${clearedAttendanceCount} log presensi dikosongkan)` : '';
    const msg = `Situasi [${params.situationCode}] ${meta.label} diterapkan pada ${dayInfo.day}, ${dayInfo.formattedDate} untuk ${scopeText}${clearText}.`;
    showToast(msg, 'success');

    return { success: true, createdCount, updatedCount, clearedAttendanceCount, message: msg };
  }, [journals, attendance, students, settings.mataPelajaran, computeAbsenceForClassAndDate, showToast]);

  const fillClassAttendanceForTp = useCallback(async (params: {
    date: string;
    targetClasses: string[];
    defaultStatus?: AttendanceStatus;
    exceptions?: Record<string, AttendanceStatus>;
    note?: string;
    time?: string;
    overwriteExisting?: boolean;
    syncJournals?: boolean;
  }): Promise<{ success: boolean; createdCount: number; updatedCount: number; skippedCount: number; message: string }> => {
    const cleanDate = cleanDateFormat(params.date);
    if (!cleanDate || cleanDate.length !== 10) {
      const msg = 'Tanggal pertemuan tidak valid.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount: 0, message: msg };
    }

    const uniqueClasses = Array.from(new Set<string>(params.targetClasses.map(c => c.trim()).filter(Boolean)));
    if (uniqueClasses.length === 0) {
      const msg = 'Pilih minimal 1 kelas sasaran untuk rekap presensi TP.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount: 0, message: msg };
    }

    const targetClassSet = new Set(uniqueClasses.map(c => c.toLowerCase()));
    const targetStudents = students.filter(
      s => s.class && targetClassSet.has(s.class.trim().toLowerCase()) && s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'
    );

    if (targetStudents.length === 0) {
      const msg = 'Tidak ditemukan siswa aktif pada kelas sasaran.';
      showToast(msg, 'warning');
      return { success: false, createdCount: 0, updatedCount: 0, skippedCount: 0, message: msg };
    }

    const defaultStatus: AttendanceStatus = params.defaultStatus || 'Hadir';
    const exceptions = params.exceptions || {};
    const overwriteExisting = Boolean(params.overwriteExisting);
    const shouldSyncJournals = params.syncJournals !== false;
    const cleanTime = cleanTimeFormat(params.time || normalizeDefaultJamMasuk(settings.jamMasuk)).slice(0, 20);
    const baseNote = (params.note || 'Tugas Mandiri / Guru Piket (TP)').trim().slice(0, 500);

    const existingMap = new Map<string, number>();
    attendance.forEach((a, idx) => {
      if (cleanDateFormat(a.date) !== cleanDate) return;
      if (a.studentId) existingMap.set(`id:${a.studentId}`, idx);
      if (a.nisn) existingMap.set(`nisn:${a.nisn}`, idx);
    });

    const nextAttendance = [...attendance];
    const recordsToWrite: AttendanceRecord[] = [];
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    targetStudents.forEach((st, idx) => {
      const explicitException = exceptions[st.id];
      const joinDate = st.effectiveJoinDate ? cleanDateFormat(st.effectiveJoinDate) : '';
      if (joinDate && cleanDate < joinDate && !explicitException) {
        skippedCount++;
        return;
      }

      const desiredStatus: AttendanceStatus = explicitException || defaultStatus;
      const recordNote = explicitException
        ? `${baseNote} (${explicitException})`.slice(0, 500)
        : baseNote;

      const existingIdx =
        existingMap.get(`id:${st.id}`) ??
        (st.nisn ? existingMap.get(`nisn:${st.nisn}`) : undefined);

      if (existingIdx !== undefined) {
        const existingRec = nextAttendance[existingIdx];
        if (!overwriteExisting && !explicitException) {
          skippedCount++;
          return;
        }
        if (existingRec.status === desiredStatus && (existingRec.note || '') === recordNote) {
          skippedCount++;
          return;
        }
        const updatedRec: AttendanceRecord = {
          ...existingRec,
          date: cleanDate,
          time: existingRec.time || cleanTime,
          status: desiredStatus,
          method: 'Manual',
          note: recordNote,
          isOfflineQueued: !isOnline ? true : existingRec.isOfflineQueued
        };
        nextAttendance[existingIdx] = updatedRec;
        recordsToWrite.push(updatedRec);
        updatedCount++;
      } else {
        const safeStId = (st.id || st.nisn || `st${idx}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
        const recId = `att-tp-${cleanDate}-${safeStId}-${Date.now().toString(36)}${idx}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const newRec: AttendanceRecord = {
          id: recId,
          studentId: (st.id || st.nisn).slice(0, 128),
          studentName: (st.name || 'Siswa').slice(0, 150),
          nisn: (st.nisn || '').slice(0, 50),
          class: (st.class || '').slice(0, 50),
          date: cleanDate,
          time: cleanTime,
          status: desiredStatus,
          method: 'Manual',
          note: recordNote,
          isOfflineQueued: !isOnline ? true : undefined
        };
        nextAttendance.unshift(newRec);
        recordsToWrite.push(newRec);
        createdCount++;
      }
    });

    if (recordsToWrite.length === 0) {
      const msg = 'Seluruh siswa pada kelas & tanggal tersebut sudah memiliki catatan presensi.';
      showToast(msg, 'info');
      return { success: true, createdCount: 0, updatedCount: 0, skippedCount, message: msg };
    }

    setAttendance(nextAttendance);
    try {
      localStorage.setItem('qr_presensi_attendance', JSON.stringify(nextAttendance));
    } catch (e) {}

    if (!isOnline) {
      const nowIso = new Date().toISOString();
      const newQueueItems: OfflineQueueItem[] = recordsToWrite.map((rec, idx) => ({
        id: `queue-${rec.id}-${Date.now()}-${idx}`,
        record: rec,
        queuedAt: nowIso,
        retryCount: 0,
        status: 'pending',
        source: 'Manual'
      }));
      const writtenIds = new Set(recordsToWrite.map(r => r.id));
      setOfflineQueue(prev => [...newQueueItems, ...prev.filter(q => !writtenIds.has(q.record.id))]);
    } else {
      await executeChunkedBatch<AttendanceRecord>(
        recordsToWrite,
        (batch, rec) => {
          batch.set(doc(db, 'attendance', rec.id), sanitizeForFirestore(rec), { merge: true });
        },
        30,
        'attendance/tp-batch'
      );

      if (settings.spreadsheetUrl) {
        recordsToWrite.forEach(rec => {
          syncRecordToSheets(rec);
        });
      }
    }

    // Sinkronkan rekap ketidakhadiran di Jurnal Mengajar kelas terdampak (aman terhadap update state beruntun)
    if (shouldSyncJournals) {
      const journalPatches: Array<{ id: string; patch: Partial<TeachingJournal> }> = [];
      setJournals(prevJournals => {
        let changed = false;
        const nextJournals = prevJournals.map(j => {
          const jDate = cleanDateFormat(j.date);
          const jCls = (j.kelas || '').trim();
          if (jDate !== cleanDate || !targetClassSet.has(jCls.toLowerCase())) return j;
          if (isNeutralNonKbmSituation(resolveJournalSituation(j))) return j;

          const absence = computeAbsenceForClassAndDate(cleanDate, jCls, nextAttendance, students);
          const patch: Partial<TeachingJournal> = {
            siswaTidakHadirNama: absence.siswaTidakHadirNama,
            siswaTidakHadirKet: absence.siswaTidakHadirKet,
            siswaTidakHadirJml: absence.siswaTidakHadirJml,
            totalSiswa: absence.totalSiswa
          };
          changed = true;
          journalPatches.push({ id: j.id, patch });
          return { ...j, ...patch };
        });

        if (changed) {
          try {
            localStorage.setItem('qr_presensi_journals', JSON.stringify(nextJournals));
          } catch (e) {}
          return nextJournals;
        }
        return prevJournals;
      });

      if (isOnline && journalPatches.length > 0) {
        await executeChunkedBatch(
          journalPatches,
          (batch, item) => {
            batch.set(doc(db, 'journals', item.id), sanitizeForFirestore(item.patch), { merge: true });
          },
          30,
          'journals/tp-sync-batch'
        );
      }
    }

    const exceptionCount = Object.keys(exceptions).length;
    const scopeText = uniqueClasses.length === 1 ? `Kelas ${uniqueClasses[0]}` : `${uniqueClasses.length} kelas`;
    const excText = exceptionCount > 0 ? ` (${exceptionCount} pengecualian S/I/A/T)` : '';
    const msg = `Presensi Tugas Mandiri [TP] berhasil direkap untuk ${scopeText}: ${createdCount} baru, ${updatedCount} diperbarui${excText}.`;
    showToast(msg, 'success');

    return { success: true, createdCount, updatedCount, skippedCount, message: msg };
  }, [attendance, students, settings.jamMasuk, settings.spreadsheetUrl, isOnline, computeAbsenceForClassAndDate, syncRecordToSheets, showToast]);

  const addTeachingSchedule = useCallback((item: Omit<TeachingScheduleItem, 'id'>): TeachingScheduleItem => {
    const newSchedule: TeachingScheduleItem = {
      ...item,
      id: 'sch-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6)
    };
    setTeachingSchedules(prev => {
      const next = [...prev, newSchedule];
      next.sort((a, b) => (a.dayIndex - b.dayIndex) || a.startTime.localeCompare(b.startTime));
      try {
        localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    safeFirestoreWrite(
      () => setDoc(doc(db, 'teaching_schedules', newSchedule.id), sanitizeForFirestore(newSchedule)),
      OperationType.CREATE,
      `teaching_schedules/${newSchedule.id}`
    );
    showToast(`Jadwal mengajar kelas ${newSchedule.kelas} (${newSchedule.day}) berhasil ditambahkan.`, 'success');
    return newSchedule;
  }, [showToast]);

  const updateTeachingSchedule = useCallback((id: string, updatedFields: Partial<TeachingScheduleItem>) => {
    setTeachingSchedules(prev => {
      const next = prev.map(s => s.id === id ? { ...s, ...updatedFields } : s);
      next.sort((a, b) => (a.dayIndex - b.dayIndex) || a.startTime.localeCompare(b.startTime));
      try {
        localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    safeFirestoreWrite(
      () => updateDoc(doc(db, 'teaching_schedules', id), sanitizeForFirestore(updatedFields)),
      OperationType.UPDATE,
      `teaching_schedules/${id}`
    );
    showToast('Jadwal mengajar berhasil diperbarui.', 'success');
  }, [showToast]);

  const deleteTeachingSchedule = useCallback((id: string) => {
    const target = teachingSchedules.find(s => s.id === id);
    setTeachingSchedules(prev => {
      const next = prev.filter(s => s.id !== id);
      try {
        localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'teaching_schedules', id)),
      OperationType.DELETE,
      `teaching_schedules/${id}`
    );
    showToast(`Jadwal mengajar ${target ? `${target.day} ${target.kelas}` : ''} berhasil dihapus.`, 'info');
  }, [teachingSchedules, showToast]);

  const resetTeachingSchedules = useCallback(() => {
    setTeachingSchedules(INITIAL_TEACHING_SCHEDULES);
    try {
      localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(INITIAL_TEACHING_SCHEDULES));
    } catch (e) {}
    executeChunkedBatch(
      INITIAL_TEACHING_SCHEDULES,
      (batch, sch) => {
        batch.set(doc(db, 'teaching_schedules', sch.id), sanitizeForFirestore(sch));
      },
      30,
      'teaching_schedules'
    );
    showToast('Jadwal mengajar telah direset ke default contoh.', 'info');
  }, [showToast]);

  const setThemeMode = useCallback((newMode: ThemeMode) => {
    themeCtx.setThemeMode(newMode);
    updateSettings({ themeMode: newMode });
  }, [themeCtx, updateSettings]);

  const setThemeAccent = useCallback((newAccent: ThemeAccent) => {
    themeCtx.setThemeAccent(newAccent);
    updateSettings({ themeAccent: newAccent });
  }, [themeCtx, updateSettings]);

  const setThemeCustomAccent = useCallback((newHex: string) => {
    themeCtx.setThemeAccent('custom');
    themeCtx.setThemeCustomAccent(newHex);
    updateSettings({ themeAccent: 'custom', themeCustomAccent: newHex });
  }, [themeCtx, updateSettings]);

  const setThemeFont = useCallback((newFont: ThemeFont) => {
    themeCtx.setThemeFont(newFont);
    updateSettings({ themeFont: newFont });
  }, [themeCtx, updateSettings]);

  const setThemeFontSize = useCallback((newSize: ThemeFontSize) => {
    themeCtx.setThemeFontSize(newSize);
    updateSettings({ themeFontSize: newSize });
  }, [themeCtx, updateSettings]);

  const setThemeContrastMode = useCallback((newMode: ThemeContrastMode) => {
    themeCtx.setThemeContrastMode(newMode);
    updateSettings({ themeContrastMode: newMode });
  }, [themeCtx, updateSettings]);

  const setThemeFontWeight = useCallback((newWeight: ThemeFontWeight) => {
    themeCtx.setThemeFontWeight(newWeight);
    updateSettings({ themeFontWeight: newWeight });
  }, [themeCtx, updateSettings]);

  const activeAcademicYear = academicYears.find(ay => ay.isCurrent) || academicYears.find(ay => !ay.isArchived) || academicYears[0];

  const addAcademicYear = useCallback((newYear: Omit<AcademicYear, 'id' | 'createdAt'>): AcademicYear => {
    const created: AcademicYear = {
      ...newYear,
      id: 'ay-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString()
    };
    
    setAcademicYears(prev => {
      let nextList = [created, ...prev];
      if (created.isCurrent) {
        nextList = nextList.map(y => y.id === created.id ? y : { ...y, isCurrent: false });
        updateSettings({ tahunAjaran: created.name, semester: created.semester });
      }
      return nextList;
    });

    safeFirestoreWrite(
      () => setDoc(doc(db, 'academic_years', created.id), sanitizeForFirestore(created)),
      OperationType.CREATE,
      `academic_years/${created.id}`
    );
    showToast(`Tahun Ajaran ${created.name} (${created.semester}) berhasil ditambahkan.`, 'success');
    return created;
  }, [showToast, updateSettings]);

  const updateAcademicYear = useCallback((id: string, updatedFields: Partial<AcademicYear>) => {
    setAcademicYears(prev => {
      const nextList = prev.map(y => {
        if (y.id === id) {
          const updated = { ...y, ...updatedFields };
          if (updated.isCurrent) {
            updateSettings({ tahunAjaran: updated.name, semester: updated.semester });
          }
          return updated;
        }
        if (updatedFields.isCurrent) {
          return { ...y, isCurrent: false };
        }
        return y;
      });
      return nextList;
    });

    safeFirestoreWrite(
      () => updateDoc(doc(db, 'academic_years', id), sanitizeForFirestore(updatedFields)),
      OperationType.UPDATE,
      `academic_years/${id}`
    );
    showToast('Tahun Ajaran berhasil diperbarui.', 'success');
  }, [showToast, updateSettings]);

  const deleteAcademicYear = useCallback((id: string) => {
    const target = academicYears.find(y => y.id === id);
    if (target?.isCurrent) {
      showToast('Tidak dapat menghapus Tahun Ajaran yang sedang aktif saat ini. Silakan aktifkan tahun ajaran lain terlebih dahulu.', 'warning');
      return;
    }
    setAcademicYears(prev => prev.filter(y => y.id !== id));
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'academic_years', id)),
      OperationType.DELETE,
      `academic_years/${id}`
    );
    showToast(`Tahun Ajaran ${target?.name || ''} berhasil dihapus.`, 'info');
  }, [academicYears, showToast]);

  const setActiveAcademicYear = useCallback((id: string) => {
    const target = academicYears.find(y => y.id === id);
    if (!target) return;

    setAcademicYears(prev => prev.map(y => ({
      ...y,
      isCurrent: y.id === id,
      isArchived: y.id === id ? false : y.isArchived
    })));

    executeChunkedBatch<AcademicYear>(
      academicYears,
      (batch, y) => {
        const isNowCurrent = y.id === id;
        const isNowArchived = isNowCurrent ? false : y.isArchived;
        batch.update(doc(db, 'academic_years', y.id), { isCurrent: isNowCurrent, isArchived: isNowArchived });
      },
      50,
      'academic_years'
    );

    updateSettings({ tahunAjaran: target.name, semester: target.semester });
    showToast(`Tahun Ajaran aktif diubah ke ${target.name} - Semester ${target.semester}.`, 'success');
  }, [academicYears, showToast, updateSettings]);

  const toggleArchiveAcademicYear = useCallback((id: string) => {
    const target = academicYears.find(y => y.id === id);
    if (!target) return;

    if (target.isCurrent && !target.isArchived) {
      showToast('Tahun Ajaran yang sedang aktif tidak dapat langsung diarsipkan. Pindahkan status aktif ke tahun ajaran lain terlebih dahulu.', 'warning');
      return;
    }

    const nextArchived = !target.isArchived;
    setAcademicYears(prev => prev.map(y => y.id === id ? { ...y, isArchived: nextArchived } : y));
    safeFirestoreWrite(() => updateDoc(doc(db, 'academic_years', id), { isArchived: nextArchived }), OperationType.UPDATE, `academic_years/${id}`);
    
    showToast(
      nextArchived 
        ? `Tahun Ajaran ${target.name} (${target.semester}) berhasil dimasukkan ke ARSIP.` 
        : `Tahun Ajaran ${target.name} (${target.semester}) berhasil dipulihkan dari arsip.`,
      'info'
    );
  }, [academicYears, showToast]);

  const getGradeSheet = useCallback((kelas: string, semester: string, tahunAjaran: string): ClassGradeSheet | undefined => {
    const docId = getGradeSheetDocId(kelas, semester, tahunAjaran);
    const legacyKey = `qr_presensi_grades_${kelas}_${semester}_${tahunAjaran.replace('/', '-')}`;
    
    const found = gradeSheets.find(g => 
      g.id === docId || 
      g.id === legacyKey ||
      (g.kelas === kelas && g.semester === semester && g.tahunAjaran === tahunAjaran)
    );
    if (found) return found;

    try {
      const localData = localStorage.getItem(legacyKey) || localStorage.getItem(docId);
      if (localData) return JSON.parse(localData);
    } catch (e) {}

    return undefined;
  }, [gradeSheets]);

  const saveGradeSheet = useCallback(async (gradeSheet: ClassGradeSheet): Promise<{ success: boolean; message: string }> => {
    try {
      const docId = getGradeSheetDocId(gradeSheet.kelas, gradeSheet.semester, gradeSheet.tahunAjaran);
      const legacyKey = `qr_presensi_grades_${gradeSheet.kelas}_${gradeSheet.semester}_${gradeSheet.tahunAjaran.replace('/', '-')}`;
      
      const completeSheet: ClassGradeSheet = {
        ...gradeSheet,
        id: docId,
        updatedAt: new Date().toISOString()
      };

      const sanitized = deepSanitizeForFirestore(completeSheet);

      // 1. Optimistic local state update
      setGradeSheets(prev => {
        const next = prev.filter(g => 
          g.id !== docId && 
          g.id !== legacyKey && 
          !(g.kelas === gradeSheet.kelas && g.semester === gradeSheet.semester && g.tahunAjaran === gradeSheet.tahunAjaran)
        );
        return [...next, completeSheet];
      });

      // 2. Cache in localStorage
      try {
        localStorage.setItem(docId, JSON.stringify(completeSheet));
        localStorage.setItem(legacyKey, JSON.stringify(completeSheet));
      } catch (e) {}

      // 3. Persist to Firestore Cloud safely with fallback
      await safeFirestoreWrite(
        () => setDoc(doc(db, 'gradeSheets', docId), sanitized),
        OperationType.WRITE,
        `gradeSheets/${docId}`
      );

      showToast(`Data Nilai Harian Kelas ${gradeSheet.kelas} tersimpan & disinkronkan!`, 'success');
      return { success: true, message: 'Berhasil disimpan' };
    } catch (err: any) {
      console.warn('GradeSheet save note:', err);
      showToast('Data Nilai Harian tersimpan di penyimpanan lokal.', 'info');
      return { success: true, message: 'Tersimpan lokal' };
    }
  }, [showToast]);

  // ---------------------------------------------------------------------------
  // ANNOUNCEMENTS & BROADCAST LOGIC
  // ---------------------------------------------------------------------------
  const addAnnouncement = useCallback((newAnn: Omit<Announcement, 'id' | 'createdAt' | 'date' | 'time'> & { date?: string; time?: string }): Announcement => {
    const tz = settings.timezone || 'WIB';
    const nowTime = getCurrentTimeInTimezone(tz);
    const nowDate = getCurrentDateInTimezone(tz);
    const nowIso = new Date().toISOString();

    const created: Announcement = {
      ...newAnn,
      id: 'ann-' + Math.random().toString(36).substring(2, 9),
      date: newAnn.date || nowDate,
      time: newAnn.time || nowTime,
      createdAt: nowIso,
      isPinned: newAnn.isPinned ?? false,
      priority: newAnn.priority ?? 'normal',
      readBy: newAnn.readBy || {}
    };

    setAnnouncements(prev => [created, ...prev]);

    safeFirestoreWrite(
      () => setDoc(doc(db, 'announcements', created.id), sanitizeForFirestore(created)),
      OperationType.CREATE,
      `announcements/${created.id}`
    );

    const targetDesc = created.targetType === 'all' 
      ? 'semua kelas' 
      : created.targetType === 'class' 
        ? `kelas ${(created.targetClasses || []).join(', ')}` 
        : `siswa pilihan (${(created.targetStudentNames || []).length} siswa)`;
    
    showToast(`Pengumuman broadcast berhasil dikirim ke ${targetDesc}!`, 'success');
    return created;
  }, [settings.timezone, showToast]);

  const updateAnnouncement = useCallback((id: string, updatedFields: Partial<Announcement>) => {
    setAnnouncements(prev => prev.map(ann => {
      if (ann.id !== id) return ann;
      return {
        ...ann,
        ...updatedFields,
        updatedAt: new Date().toISOString()
      };
    }));

    safeFirestoreWrite(
      () => updateDoc(doc(db, 'announcements', id), sanitizeForFirestore({ ...updatedFields, updatedAt: new Date().toISOString() })),
      OperationType.UPDATE,
      `announcements/${id}`
    );

    showToast('Pengumuman / broadcast berhasil diperbarui.', 'success');
  }, [showToast]);

  const deleteAnnouncement = useCallback((id: string) => {
    setAnnouncements(prev => prev.filter(ann => ann.id !== id));
    safeFirestoreWrite(
      () => deleteDoc(doc(db, 'announcements', id)),
      OperationType.DELETE,
      `announcements/${id}`
    );
    showToast('Pengumuman berhasil dihapus.', 'info');
  }, [showToast]);

  const markAnnouncementAsRead = useCallback((
    announcementId: string, 
    readerKey: string, 
    readerName?: string, 
    readerClass?: string, 
    role: 'student' | 'admin' | 'teacher' = 'student'
  ) => {
    if (!announcementId || !readerKey) return;
    const nowIso = new Date().toISOString();

    // 1. Cache di LocalStorage agar instan & tidak trigger popup lagi
    try {
      const cacheKey = `qr_read_announcements_${readerKey}`;
      const existingCache: string[] = JSON.parse(localStorage.getItem(cacheKey) || '[]');
      if (!existingCache.includes(announcementId)) {
        existingCache.push(announcementId);
        localStorage.setItem(cacheKey, JSON.stringify(existingCache));
      }
    } catch (e) {}

    // 2. Perbarui state React
    setAnnouncements(prev => prev.map(ann => {
      if (ann.id !== announcementId) return ann;
      const currentReadBy = ann.readBy || {};
      if (currentReadBy[readerKey]) return ann;
      return {
        ...ann,
        readBy: {
          ...currentReadBy,
          [readerKey]: {
            readAt: nowIso,
            readerName: readerName || '',
            readerClass: readerClass || '',
            role
          }
        }
      };
    }));

    // 3. Persist ke Firestore
    safeFirestoreWrite(async () => {
      const annRef = doc(db, 'announcements', announcementId);
      await updateDoc(annRef, {
        [`readBy.${readerKey}`]: {
          readAt: nowIso,
          readerName: readerName || '',
          readerClass: readerClass || '',
          role
        }
      });
    }, OperationType.UPDATE, `announcements/${announcementId}`);
  }, []);

  const getUnreadAnnouncementsForStudent = useCallback((student: Student): Announcement[] => {
    if (!student) return [];
    
    let localReadIds: string[] = [];
    try {
      const byId = JSON.parse(localStorage.getItem(`qr_read_announcements_${student.id}`) || '[]');
      const byNisn = JSON.parse(localStorage.getItem(`qr_read_announcements_${student.nisn}`) || '[]');
      localReadIds = Array.from(new Set([...byId, ...byNisn]));
    } catch (e) {}

    return announcements.filter(ann => {
      // 1. Apakah pengumuman ini ditujukan untuk siswa ini?
      const isTargetAll = ann.targetType === 'all';
      const isTargetClass = ann.targetType === 'class' && Array.isArray(ann.targetClasses) && ann.targetClasses.includes(student.class);
      const isTargetStudent = ann.targetType === 'student' && Array.isArray(ann.targetStudentIds) && (
        ann.targetStudentIds.includes(student.id) || 
        ann.targetStudentIds.includes(student.nisn)
      );

      if (!isTargetAll && !isTargetClass && !isTargetStudent) {
        return false;
      }

      // 2. Apakah sudah dibaca di doc atau di cache lokal?
      const isReadInDoc = Boolean(ann.readBy && (ann.readBy[student.id] || ann.readBy[student.nisn]));
      const isReadInCache = localReadIds.includes(ann.id);

      return !isReadInDoc && !isReadInCache;
    });
  }, [announcements]);

  const getUnreadAnnouncementsForAdmin = useCallback((): Announcement[] => {
    let localReadIds: string[] = [];
    try {
      localReadIds = JSON.parse(localStorage.getItem('qr_read_announcements_admin') || '[]');
    } catch (e) {}

    return announcements.filter(ann => {
      const isReadInDoc = Boolean(ann.readBy && ann.readBy['admin']);
      const isReadInCache = localReadIds.includes(ann.id);
      return !isReadInDoc && !isReadInCache;
    });
  }, [announcements]);

  const getAnnouncementsForStudent = useCallback((student: Student): Announcement[] => {
    if (!student) return [];
    return announcements.filter(ann => {
      const isTargetAll = ann.targetType === 'all';
      const isTargetClass = ann.targetType === 'class' && Array.isArray(ann.targetClasses) && ann.targetClasses.includes(student.class);
      const isTargetStudent = ann.targetType === 'student' && Array.isArray(ann.targetStudentIds) && (
        ann.targetStudentIds.includes(student.id) || 
        ann.targetStudentIds.includes(student.nisn)
      );
      return isTargetAll || isTargetClass || isTargetStudent;
    });
  }, [announcements]);

  const markAllAnnouncementsAsReadForStudent = useCallback((student: Student) => {
    if (!student) return;
    const unread = getUnreadAnnouncementsForStudent(student);
    unread.forEach(ann => {
      markAnnouncementAsRead(ann.id, student.id, student.name, student.class, 'student');
      markAnnouncementAsRead(ann.id, student.nisn, student.name, student.class, 'student');
    });
    try {
      const byId = JSON.parse(localStorage.getItem(`qr_read_announcements_${student.id}`) || '[]');
      const allIds = Array.from(new Set([...byId, ...announcements.map(a => a.id)]));
      localStorage.setItem(`qr_read_announcements_${student.id}`, JSON.stringify(allIds));
      localStorage.setItem(`qr_read_announcements_${student.nisn}`, JSON.stringify(allIds));
    } catch {}
    audioFeedback.playSuccess();
    showToast('Semua pengumuman telah ditandai sebagai dibaca.', 'success');
  }, [getUnreadAnnouncementsForStudent, markAnnouncementAsRead, announcements, showToast]);

  const markAllAnnouncementsAsReadForAdmin = useCallback(() => {
    const unread = getUnreadAnnouncementsForAdmin();
    unread.forEach(ann => {
      markAnnouncementAsRead(ann.id, 'admin', 'Administrator / Guru', 'Admin', 'admin');
    });
    try {
      const allIds = announcements.map(a => a.id);
      localStorage.setItem('qr_read_announcements_admin', JSON.stringify(allIds));
    } catch {}
    audioFeedback.playSuccess();
    showToast('Semua notifikasi pengumuman telah ditandai sebagai dibaca.', 'success');
  }, [getUnreadAnnouncementsForAdmin, markAnnouncementAsRead, announcements, showToast]);

  const exportBackupJson = useCallback(() => {
    const payload = createBackupPayload(students, attendance, journals, academicYears, settings, gradeSheets, teachingSchedules, announcements, classGroups, promotionBatches);
    downloadBackupJson(payload, settings.sekolah);
    showToast('Cadangan data sistem (JSON) berhasil diunduh.', 'success');
  }, [students, attendance, journals, academicYears, settings, gradeSheets, teachingSchedules, announcements, classGroups, promotionBatches, showToast]);

  const restoreFullBackup = useCallback(async (payload: FullBackupPayload, mode: 'overwrite' | 'merge'): Promise<{ success: boolean; message: string }> => {
    try {
      if (!payload || !payload.data) {
        throw new Error('Format data cadangan tidak lengkap.');
      }

      const incomingStudents: Student[] = Array.isArray(payload.data.students) ? payload.data.students : [];
      const incomingAttendance: AttendanceRecord[] = Array.isArray(payload.data.attendance) ? payload.data.attendance : [];
      const incomingJournals: TeachingJournal[] = Array.isArray(payload.data.journals) ? payload.data.journals : [];
      const incomingAcademicYears: AcademicYear[] = Array.isArray(payload.data.academicYears) ? payload.data.academicYears : [];
      const incomingGradeSheets: ClassGradeSheet[] = Array.isArray(payload.data.gradeSheets) ? payload.data.gradeSheets : [];
      const incomingSchedules: TeachingScheduleItem[] = Array.isArray(payload.data.teachingSchedules) ? payload.data.teachingSchedules : [];
      const incomingAnnouncements: Announcement[] = Array.isArray(payload.data.announcements) ? payload.data.announcements : [];
      const incomingClassGroups: ClassGroup[] = Array.isArray(payload.data.classGroups) ? payload.data.classGroups : [];
      const incomingPromotionBatches: PromotionBatch[] = Array.isArray(payload.data.promotionBatches) ? payload.data.promotionBatches : [];
      const incomingSettings: AppSettings = payload.data.settings || DEFAULT_SETTINGS;

      let finalStudents: Student[] = [];
      let finalAttendance: AttendanceRecord[] = [];
      let finalJournals: TeachingJournal[] = [];
      let finalAcademicYears: AcademicYear[] = [];
      let finalGradeSheets: ClassGradeSheet[] = [];
      let finalSchedules: TeachingScheduleItem[] = [];
      let finalAnnouncements: Announcement[] = [];
      let finalClassGroups: ClassGroup[] = [];
      let finalPromotionBatches: PromotionBatch[] = [];
      let finalSettings: AppSettings = settings;

      if (mode === 'overwrite') {
        finalStudents = sortStudents(incomingStudents);
        finalAttendance = incomingAttendance;
        finalJournals = incomingJournals;
        finalAcademicYears = incomingAcademicYears.length > 0 ? incomingAcademicYears : INITIAL_ACADEMIC_YEARS;
        finalGradeSheets = incomingGradeSheets;
        finalSchedules = incomingSchedules.length > 0 ? incomingSchedules : INITIAL_TEACHING_SCHEDULES;
        finalAnnouncements = incomingAnnouncements.length > 0 ? incomingAnnouncements : INITIAL_ANNOUNCEMENTS;
        finalClassGroups = incomingClassGroups;
        finalPromotionBatches = incomingPromotionBatches;
        finalSettings = { ...DEFAULT_SETTINGS, ...incomingSettings };
      } else {
        // Mode 'merge'
        const studentMap = new Map<string, Student>();
        students.forEach(s => studentMap.set(s.nisn || s.id, s));
        incomingStudents.forEach(s => studentMap.set(s.nisn || s.id, s));
        finalStudents = sortStudents(Array.from(studentMap.values()));

        const attMap = new Map<string, AttendanceRecord>();
        attendance.forEach(a => attMap.set(a.id || `${a.nisn}-${a.date}`, a));
        incomingAttendance.forEach(a => attMap.set(a.id || `${a.nisn}-${a.date}`, a));
        finalAttendance = Array.from(attMap.values()).sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));

        const jrnMap = new Map<string, TeachingJournal>();
        journals.forEach(j => jrnMap.set(j.id, j));
        incomingJournals.forEach(j => jrnMap.set(j.id, j));
        finalJournals = Array.from(jrnMap.values()).sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));

        const ayMap = new Map<string, AcademicYear>();
        academicYears.forEach(ay => ayMap.set(ay.id || ay.name, ay));
        incomingAcademicYears.forEach(ay => ayMap.set(ay.id || ay.name, ay));
        finalAcademicYears = Array.from(ayMap.values()).sort((a, b) => b.name.localeCompare(a.name));

        const gsMap = new Map<string, ClassGradeSheet>();
        gradeSheets.forEach(g => gsMap.set(g.id || `${g.kelas}-${g.semester}-${g.tahunAjaran}`, g));
        incomingGradeSheets.forEach(g => gsMap.set(g.id || `${g.kelas}-${g.semester}-${g.tahunAjaran}`, g));
        finalGradeSheets = Array.from(gsMap.values());

        const schMap = new Map<string, TeachingScheduleItem>();
        teachingSchedules.forEach(s => schMap.set(s.id || `${s.day}-${s.jamKe}-${s.kelas}`, s));
        incomingSchedules.forEach(s => schMap.set(s.id || `${s.day}-${s.jamKe}-${s.kelas}`, s));
        finalSchedules = Array.from(schMap.values()).sort((a, b) => (a.dayIndex - b.dayIndex) || a.startTime.localeCompare(b.startTime));

        const annMap = new Map<string, Announcement>();
        announcements.forEach(an => annMap.set(an.id, an));
        incomingAnnouncements.forEach(an => annMap.set(an.id, an));
        finalAnnouncements = Array.from(annMap.values()).sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));

        const cgMap = new Map<string, ClassGroup>();
        classGroups.forEach(cg => cgMap.set(cg.id || cg.name.toLowerCase(), cg));
        incomingClassGroups.forEach(cg => cgMap.set(cg.id || cg.name.toLowerCase(), cg));
        finalClassGroups = Array.from(cgMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));

        const pbMap = new Map<string, PromotionBatch>();
        promotionBatches.forEach(pb => pbMap.set(pb.id, pb));
        incomingPromotionBatches.forEach(pb => pbMap.set(pb.id, pb));
        finalPromotionBatches = Array.from(pbMap.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

        finalSettings = { ...settings, ...incomingSettings };
      }

      // 1. Perbarui state lokal React
      setStudents(finalStudents);
      setAttendance(finalAttendance);
      setJournals(finalJournals);
      setAcademicYears(finalAcademicYears);
      setGradeSheets(finalGradeSheets);
      setTeachingSchedules(finalSchedules);
      setAnnouncements(finalAnnouncements);
      setClassGroups(finalClassGroups);
      setPromotionBatches(finalPromotionBatches);
      setSettings(finalSettings);

      // 2. Perbarui LocalStorage
      try {
        localStorage.setItem('qr_presensi_students', JSON.stringify(finalStudents));
        localStorage.setItem('qr_presensi_attendance', JSON.stringify(finalAttendance));
        localStorage.setItem('qr_presensi_journals', JSON.stringify(finalJournals));
        localStorage.setItem('qr_presensi_academic_years', JSON.stringify(finalAcademicYears));
        localStorage.setItem('qr_presensi_grade_sheets_all', JSON.stringify(finalGradeSheets));
        localStorage.setItem('qr_presensi_teaching_schedules', JSON.stringify(finalSchedules));
        localStorage.setItem('qr_presensi_announcements', JSON.stringify(finalAnnouncements));
        localStorage.setItem('qr_presensi_class_groups', JSON.stringify(finalClassGroups));
        localStorage.setItem('qr_presensi_promotion_batches', JSON.stringify(finalPromotionBatches));
        localStorage.setItem('qr_presensi_settings', JSON.stringify(finalSettings));
      } catch (e) {
        console.warn('LocalStorage save warning during restore:', e);
      }

      // 3. Safe chunked batch commit ke Firestore
      try {
        await executeChunkedBatch(finalStudents, (batch, st) => {
          batch.set(doc(db, 'students', st.id), deepSanitizeForFirestore(st));
        });

        await executeChunkedBatch(finalAttendance.slice(0, 500), (batch, att) => {
          batch.set(doc(db, 'attendance', att.id), sanitizeForFirestore(att));
        });

        await executeChunkedBatch(finalJournals, (batch, jrn) => {
          batch.set(doc(db, 'journals', jrn.id), sanitizeForFirestore(jrn));
        });

        await executeChunkedBatch(finalAcademicYears, (batch, ay) => {
          batch.set(doc(db, 'academic_years', ay.id), sanitizeForFirestore(ay));
        });

        await executeChunkedBatch(finalGradeSheets, (batch, gs) => {
          const docId = gs.id || getGradeSheetDocId(gs.kelas, gs.semester, gs.tahunAjaran);
          batch.set(doc(db, 'gradeSheets', docId), deepSanitizeForFirestore(gs));
        });

        await executeChunkedBatch(finalSchedules, (batch, sch) => {
          batch.set(doc(db, 'teaching_schedules', sch.id), sanitizeForFirestore(sch));
        });

        await executeChunkedBatch(finalAnnouncements, (batch, ann) => {
          batch.set(doc(db, 'announcements', ann.id), sanitizeForFirestore(ann));
        });

        await executeChunkedBatch(finalClassGroups, (batch, cg) => {
          batch.set(doc(db, 'class_groups', cg.id), deepSanitizeForFirestore(cg));
        });

        await executeChunkedBatch(finalPromotionBatches, (batch, pb) => {
          batch.set(doc(db, 'promotion_batches', pb.id), deepSanitizeForFirestore(pb));
        });

        await safeFirestoreWrite(() => setDoc(doc(db, 'settings', 'app_settings'), sanitizeForFirestore(finalSettings)), OperationType.WRITE, 'settings/app_settings');
      } catch (fbErr) {
        console.warn('Firestore restore batch warning (offline or permissions):', fbErr);
      }

      syncStudentsToSheets(finalStudents);
      syncSettingsToSheets(finalSettings);

      const msg = mode === 'overwrite'
        ? `Pemulihan selesai! ${finalStudents.length} siswa, ${finalAttendance.length} log presensi, ${finalJournals.length} jurnal, ${finalGradeSheets.length} rekap nilai, ${finalAnnouncements.length} pengumuman, ${finalClassGroups.length} rombel berhasil dipulihkan.`
        : `Penggabungan selesai! Total kini ${finalStudents.length} siswa, ${finalAttendance.length} log presensi, ${finalJournals.length} jurnal, ${finalGradeSheets.length} rekap nilai, ${finalAnnouncements.length} pengumuman, ${finalClassGroups.length} rombel aktif.`;

      showToast(msg, 'success');
      return { success: true, message: msg };
    } catch (err: any) {
      const errMsg = `Gagal memulihkan cadangan: ${err?.message || 'Terjadi kesalahan'}`;
      showToast(errMsg, 'error');
      return { success: false, message: errMsg };
    }
  }, [students, attendance, journals, academicYears, gradeSheets, teachingSchedules, announcements, classGroups, promotionBatches, settings, showToast, syncStudentsToSheets, syncSettingsToSheets]);

  const resetToSampleData = useCallback(() => {
    setStudents(sortStudents(INITIAL_STUDENTS));
    const sampleAtt = generateSampleAttendance(INITIAL_STUDENTS, getTodayString());
    setAttendance(sampleAtt);
    showToast('Data telah direset ke data contoh (dummy).', 'info');
  }, [showToast]);

  return (
    <AppContext.Provider value={{
      today,
      students,
      attendance,
      journals,
      academicYears,
      activeAcademicYear,
      settings,
      gradeSheets,
      getGradeSheet,
      saveGradeSheet,
      activeTab,
      setActiveTab,
      previousTab,
      navigateBack,
      navigateToDashboard,
      canNavigateBack,
      activeSubTabs,
      getActiveSubTab,
      setActiveSubTab,
      navigateToSubTab,
      cameraModalOpen,
      setCameraModalOpen,
      isKioskMode,
      setIsKioskMode,
      filterDate,
      setFilterDate,
      toast,
      showToast,
      markAttendanceByNisn,
      resetAttendanceByNisnAndDate,
      backfillStudentAttendance,
      backfillTargetStudentId,
      setBackfillTargetStudentId,
      openBackfillForStudent,
      addStudent,
      addStudentsBulk,
      updateStudent,
      updateStudentStatus,
      deleteStudent,
      deleteStudentsBulk,
      classGroups,
      addClassGroup,
      addClassGroupsBulk,
      updateClassGroup,
      deleteClassGroup,
      previewRenameClass,
      renameClassAcrossApp,
      promotionBatches,
      applyPromotionBatch,
      rollbackPromotionBatch,
      deleteAttendance,
      clearAttendanceForClassAndDate,
      updateAttendanceStatus,
      editAttendanceRecord,
      addJournal,
      updateJournal,
      deleteJournal,
      markClassMeetingSituation,
      fillClassAttendanceForTp,
      syncJournalAttendanceForClassAndDate,
      syncAllJournalsWithAttendance,
      teachingSchedules,
      addTeachingSchedule,
      updateTeachingSchedule,
      deleteTeachingSchedule,
      resetTeachingSchedules,
      addAcademicYear,
      updateAcademicYear,
      deleteAcademicYear,
      setActiveAcademicYear,
      toggleArchiveAcademicYear,
      targetJournalClass,
      setTargetJournalClass,
      openJournalForClass,
      updateSettings,
      setThemeMode,
      setThemeAccent,
      setThemeCustomAccent,
      setThemeFont,
      setThemeFontSize,
      setThemeContrastMode,
      setThemeFontWeight,
      effectiveTheme,
      resetToSampleData,
      announcements,
      addAnnouncement,
      updateAnnouncement,
      deleteAnnouncement,
      markAnnouncementAsRead,
      getUnreadAnnouncementsForStudent,
      getUnreadAnnouncementsForAdmin,
      getAnnouncementsForStudent,
      markAllAnnouncementsAsReadForStudent,
      markAllAnnouncementsAsReadForAdmin,
      exportBackupJson,
      restoreFullBackup,
      autoSnapshot,
      refreshAutoSnapshot,
      syncRecordToSheets,
      syncStudentsToSheets,
      syncSettingsToSheets,
      pullDataFromSheets,
      isPullingFromSheets,
      selectedStudentForCard,
      setSelectedStudentForCard,
      isLoggedIn,
      login,
      loginWithGoogle,
      verify2FA,
      cancel2FA,
      is2FAPending,
      logout,
      cloudUser,
      isAuthReady,
      activeAccountUid,
      biometricDevices,
      localBiometricDeviceUid,
      linkGoogleCloudAccount,
      unlinkGoogleCloudAccount,
      registerNewBiometricDevice,
      updateBiometricDevice,
      deleteBiometricDevice,
      verifyAdminPin,
      saveAdminSecurityPin,
      loggedInStudent,
      isStudentLoggedIn,
      studentLogin,
      studentLogout,
      updateStudentProfile,
      resetStudentPin,
      // Offline Presence Scanner & Queue Synchronization
      isOnline,
      offlineQueue,
      isQueueSyncing,
      lastSyncTimestamp,
      syncOfflineQueue,
      clearSyncedOfflineQueue,
      removeOfflineQueueItem,
      retryOfflineQueueItem,
      isOfflineQueueModalOpen,
      setIsOfflineQueueModalOpen
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

// Re-export modular domain contexts for modern, decoupled consumers
export { useTheme, ThemeProvider } from './ThemeContext';
export type { ThemeContextType } from './ThemeContext';
