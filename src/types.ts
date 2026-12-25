export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ThemeAccent = 
  | 'emerald' 
  | 'forest'
  | 'mint'
  | 'olive'
  | 'blue' 
  | 'sky'
  | 'cobalt'
  | 'navy' 
  | 'cyan' 
  | 'teal' 
  | 'indigo' 
  | 'purple'
  | 'violet' 
  | 'fuchsia'
  | 'crimson'
  | 'maroon' 
  | 'rose' 
  | 'amber' 
  | 'gold'
  | 'orange' 
  | 'copper'
  | 'brown' 
  | 'slate' 
  | 'zinc'
  | 'charcoal'
  | 'custom';
export type ThemeFont = 'plus-jakarta' | 'inter' | 'lexend' | 'rubik' | 'poppins' | 'outfit' | 'system';
export type ThemeFontSize = 'compact' | 'normal' | 'comfortable' | 'spacious';
export type ThemeContrastMode = 'normal' | 'high';
export type ThemeFontWeight = 'normal' | 'medium' | 'bold';

export type StudentStatus = 'Aktif' | 'Mutasi' | 'Keluar' | 'Lulus';

export type PromotionTrackType = 'pemetaan' | 'otomatis' | 'kelulusan' | 'pindah-satuan';
export type PromotionDecisionAction = 'naik' | 'tinggal' | 'lulus' | 'mutasi' | 'keluar' | 'pindah';

export interface StudentClassHistoryEntry {
  id: string;
  academicYear: string; // e.g. "2025/2026"
  semester?: string; // e.g. "1 (Ganjil)"
  fromClass: string; // e.g. "X-1"
  toClass: string; // e.g. "XI A" or "LULUS"
  action: 'naik' | 'tinggal' | 'lulus' | 'pindah' | 'koreksi';
  effectiveDate: string; // YYYY-MM-DD
  batchId?: string;
  specializationLabel?: string;
  notes?: string;
  createdAt: string; // ISO string
}

export interface ClassGroup {
  id: string;
  name: string; // Bebas/manual e.g. "XI A", "11 A", "XI-A Saintek"
  gradeLevel?: '10' | '11' | '12' | 'Lainnya';
  specializationLabel?: string; // Label peminatan / paket mapel pilihan (opsional)
  quota?: number; // Kuota maksimal siswa (default 36)
  homeroomTeacher?: string; // Nama wali kelas (opsional)
  academicYear?: string; // Tahun ajaran target/berjalan
  isArchived?: boolean;
  sortOrder?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface PromotionBatchEntry {
  studentId: string;
  studentName: string;
  nisn: string;
  fromClass: string;
  toClass: string;
  fromStatus: StudentStatus;
  toStatus: StudentStatus;
  fromEffectiveJoinDate?: string;
  toEffectiveJoinDate?: string;
  fromPromotionBadge?: string;
  action: PromotionDecisionAction;
  historyEntryId: string;
  note?: string;
}

export interface PromotionBatch {
  id: string;
  title: string;
  track: PromotionTrackType;
  fromAcademicYear: string;
  toAcademicYear: string;
  toSemester?: string;
  effectiveDate: string; // YYYY-MM-DD
  status: 'committed' | 'rolled_back';
  totalAffected: number;
  summaryCounts: {
    naik: number;
    tinggal: number;
    lulus: number;
    pindah: number;
    lainnya: number;
  };
  entries: PromotionBatchEntry[];
  executedBy?: string;
  notes?: string;
  createdAt: string;
  rolledBackAt?: string;
}

export interface PromotionDraft {
  id: string;
  track: PromotionTrackType;
  fromAcademicYear: string;
  toAcademicYear: string;
  toSemester?: string;
  effectiveDate: string;
  assignments: Record<string, {
    action: PromotionDecisionAction;
    toClass: string;
    note?: string;
  }>;
  updatedAt: string;
}

export interface Student {
  id: string;
  name: string;
  nisn: string;
  class: string;
  gender?: 'L' | 'P';
  photoUrl?: string;
  phone?: string;
  parentPhone?: string; // No WhatsApp Orang Tua / Wali
  address?: string; // Alamat Tempat Tinggal
  birthPlace?: string; // Tempat Lahir
  birthDate?: string; // Tanggal Lahir (YYYY-MM-DD)
  bloodType?: string; // Golongan Darah (A, B, AB, O)
  guardianName?: string; // Nama Orang Tua / Wali
  studentPin?: string; // PIN Keamanan / Password Akun Siswa di HP
  email?: string;
  status?: StudentStatus; // 'Aktif' | 'Mutasi' | 'Keluar' | 'Lulus' (Default: 'Aktif')
  statusDate?: string; // Tanggal Mutasi / Keluar / Lulus (YYYY-MM-DD)
  statusReason?: string; // Alasan Mutasi / Sekolah Tujuan / Keterangan Lulus
  effectiveJoinDate?: string; // Tanggal Efektif Masuk (YYYY-MM-DD) — kosong = sejak awal semester; terisi = siswa pindahan / mulai kelas baru
  classHistory?: StudentClassHistoryEntry[]; // Rekam jejak kelas per tahun ajaran
  promotionBadge?: string; // Keterangan singkat asal kelas mis. "Naik dari X-1"
  updatedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  nisn: string;
  class: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  status: AttendanceStatus;
  method: 'QR Code' | 'Manual';
  note?: string;
  isOfflineQueued?: boolean;
  syncedAt?: string;
}

export interface OfflineQueueItem {
  id: string;
  record: AttendanceRecord;
  queuedAt: string; // ISO string
  retryCount: number;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  errorMessage?: string;
  source: 'ScannerModal' | 'KioskMode' | 'Manual';
}

export interface NetworkStatusState {
  isOnline: boolean;
  lastOnlineAt: string | null;
  pendingCount: number;
  isSyncing: boolean;
  lastSyncAt: string | null;
}

export interface AppSettings {
  // Kop Sekolah & Instansi Pembina
  instansiProvinsi?: string; // e.g. "PEMERINTAH PROVINSI JAWA BARAT / DINAS PENDIDIKAN" or "KEMENTERIAN AGAMA RI"
  instansiKabupaten?: string; // e.g. "CABANG DINAS PENDIDIKAN WILAYAH VII" or "KANTOR KEMENAG KABUPATEN ..."
  sekolah: string;
  npsn?: string;
  alamat?: string;
  kontakSekolah?: string;
  teleponSekolah?: string;
  logoKiriUrl?: string; // Logo Kop Kiri (Lambang Pemda / Provinsi / Kementerian / Tut Wuri Handayani)
  logoKananUrl?: string; // Logo Kop Kanan (Logo Resmi Sekolah)
  logoUrl?: string; // Fallback / Global Logo Sekolah
  jamMasuk: string; // e.g. "07:00"
  jamTerlambat: string; // e.g. "07:15"
  timezone?: 'WIB' | 'WITA' | 'WIT'; // Zona Waktu: WIB (UTC+7), WITA (UTC+8), WIT (UTC+9)
  spreadsheetUrl: string;
  enableSound: boolean;
  adminUsername?: string;
  adminPassword?: string;
  // Profil Guru / Admin
  namaGuru?: string;
  nip?: string;
  mataPelajaran?: string;
  jabatan?: string;
  guruPhone?: string;
  guruPhotoUrl?: string;
  guruBio?: string;
  ttdGuruUrl?: string; // Data URL or Image URL for teacher signature PNG, JPEG, JPG
  // Profil Kepala Sekolah
  namaKepalaSekolah?: string;
  nipKepalaSekolah?: string;
  jabatanKepalaSekolah?: string;
  ttdKepalaSekolahUrl?: string; // Data URL or Image URL for principal signature PNG, JPEG, JPG
  kotaTandaTangan?: string; // e.g. "Bula", "Kec. Bula"
  semester?: string; // e.g. "1 (Ganjil)"
  tahunAjaran?: string; // e.g. "2025/2026"
  // Bobot Penilaian Default (UH, UTS, UAS)
  defaultGradeWeights?: GradeWeights;
  // Kustomisasi Tema & Tampilan
  themeMode?: ThemeMode; // 'dark' | 'light' | 'system'
  themeAccent?: ThemeAccent; // 'emerald' | 'blue' | 'navy' | 'cyan' | 'teal' | 'indigo' | 'violet' | 'amber' | 'orange' | 'maroon' | 'rose' | 'brown' | 'slate' | 'custom'
  themeCustomAccent?: string; // Custom Hex Color (e.g. "#1e40af") for specific school brand identity
  themeFont?: ThemeFont; // 'plus-jakarta' | 'inter' | 'lexend' | 'rubik' | 'poppins' | 'outfit' | 'system'
  themeFontSize?: ThemeFontSize; // 'compact' | 'normal' | 'comfortable' | 'spacious'
  themeContrastMode?: ThemeContrastMode; // 'normal' | 'high' (Ultra-crisp text anti-blur for low-res monitors & projectors)
  themeFontWeight?: ThemeFontWeight; // 'normal' | 'medium' | 'bold'
  // Keamanan 2 Langkah (Biometrik Multi-Perangkat & PIN Keamanan)
  twoFactorEnabled?: boolean;
  securityPin?: string; // Legacy fallback 6-digit PIN
  securityPinHash?: string; // SHA-256 hashed 6-digit PIN
  biometricEnabled?: boolean;
  biometricCredentialId?: string; // Legacy single-slot fallback
  biometricDeviceName?: string; // Legacy single-slot fallback
  biometricDevices?: BiometricDeviceRecord[]; // Multi-device biometric registry (UID unik per device)
  // Akun Cloud Firebase Authentication
  linkedCloudUid?: string;
  linkedCloudEmail?: string;
  linkedCloudDisplayName?: string;
  // Batas Waktu Idle / Sesi Berakhir Otomatis (Keamanan Akun)
  idleTimeoutAdminMinutes?: number; // Durasi idle Admin sebelum sesi berakhir (menit, 0 = nonaktif, default: 20)
  idleTimeoutStudentMinutes?: number; // Durasi idle Portal Siswa sebelum sesi berakhir (menit, 0 = nonaktif, default: 10)
  idleTimeoutWarningSeconds?: number; // Hitung mundur peringatan sebelum logout (detik, default: 60)
  // Beban Mengajar & Tugas Tambahan Guru
  additionalDuties?: TeacherAdditionalDuty[];
  hourlyRatePerJp?: number; // Estimasi honor per JP (opsional)
  // Kokurikuler / P5 / P5P2RA Per Kelas
  classKokurikulerP5Map?: { [kelas: string]: ClassKokurikulerP5 };
}

export type BiometricDeviceType = 'mobile' | 'tablet' | 'desktop';

export interface BiometricDeviceRecord {
  id: string; // UID Biometrik unik per perangkat (berbeda tiap device)
  accountUid: string; // UID Akun Induk (sama untuk semua device pada akun yang sama)
  credentialId: string; // WebAuthn Base64URL Credential ID
  label: string; // Nama label custom (misal: "Laptop Kantor", "HP Pribadi")
  notes?: string; // Catatan singkat perangkat
  deviceType: BiometricDeviceType;
  os: string;
  browser: string;
  isActive: boolean; // true = aktif, false = dijeda sementara
  rpId?: string; // Domain/origin tempat perangkat didaftarkan
  registeredAt: string; // ISO timestamp
  lastUsedAt?: string; // ISO timestamp
}

export interface CloudAdminUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified?: boolean;
}

export interface ClassKokurikulerP5 {
  kelas: string;
  jp: number; // e.g. 1, 2, 3 JP per minggu
  projectName?: string; // e.g. "Projek Pengolahan Kompos & Gaya Hidup Berkelanjutan"
  theme?: string; // Tema P5 / P5P2RA
  category?: 'P5' | 'P5P2RA' | 'Kokurikuler';
  role?: string; // e.g. "Fasilitator Utama", "Koordinator Projek", "Anggota Tim Fasilitator"
  notes?: string;
  isEnabled?: boolean;
}

export interface TeacherAdditionalDuty {
  id: string;
  name: string; // e.g. "Wali Kelas", "Pembina OSIS / Ekstrakurikuler", "Kepala Laboratorium", "Guru Piket", "Tim Pengembang Kurikulum"
  jtmEquivalent: number; // e.g. 2, 12, 1
  skNumber?: string; // e.g. "SK.800/012/SMK-2025"
  notes?: string;
  isActive: boolean;
}

export interface GradeWeights {
  uh: number; // Nilai Harian / Ulangan Harian (e.g. 40 or 2)
  uts: number; // Nilai Tengah Semester (e.g. 30 or 1)
  uas: number; // Nilai Akhir Semester (e.g. 30 or 1)
}

export interface DailyGradeItem {
  uh1?: string;
  uh2?: string;
  uh3?: string;
  uh4?: string;
  uh5?: string;
  uh6?: string;
  uts?: string;
  uas?: string;
  finalGrade?: string;
}

export type AssessmentType = 'uh1' | 'uh2' | 'uh3' | 'uh4' | 'uh5' | 'uh6' | 'uts' | 'uas';
export type AssessmentParticipationStatus = 'Sudah Mengikuti' | 'Belum Mengikuti' | 'Perlu Susulan' | 'Izin / Sakit';

export interface StudentAssessmentStatus {
  status: AssessmentParticipationStatus;
  date?: string; // Tanggal pelaksanaan / pengambilan nilai
  notes?: string; // Catatan guru / jadwal susulan
  updatedAt?: string;
}

export interface ClassGradeSheet {
  id: string; // e.g. "grades-X IPA 1-Ganjil-2025/2026"
  kelas: string;
  semester: string;
  tahunAjaran: string;
  mapel: string;
  weights?: GradeWeights;
  uhMeta: {
    [key: number]: {
      date: string;
      materi: string;
    };
  };
  ptsDate?: string; // Tanggal pelaksanaan PTS / UTS (format YYYY-MM-DD atau DD-MM-YYYY)
  pasDate?: string; // Tanggal pelaksanaan PAS / SAS (format YYYY-MM-DD atau DD-MM-YYYY)
  // Status partisipasi ulangan siswa per penilaian (Key format: `${studentId}_${assessmentKey}`)
  studentAssessmentStatus?: {
    [key: string]: StudentAssessmentStatus;
  };
  // Mode Kerahasiaan Nilai Angka untuk Siswa (Blind Score Protocol - Default: true)
  isBlindScoreEnabled?: boolean;
  studentGrades: {
    [studentId: string]: DailyGradeItem;
  };
  updatedAt?: string;
}

export type MeetingSituationCode = 'NORMAL' | 'KS' | 'DL' | 'TP' | 'LB';

export interface TeachingJournal {
  id: string;
  date: string; // YYYY-MM-DD
  day: string; // e.g. "Senin"
  kelas: string; // e.g. "X IPA 1"
  mapel: string; // e.g. "Matematika"
  materi: string; // Pokok Bahasan KD / Judul Materi
  metode: string; // Jenis Kegiatan / Metode Pemb
  siswaTidakHadirNama?: string; // Nama siswa tidak hadir e.g. "Ahmad (Sakit), Budi (Alpa)"
  siswaTidakHadirKet?: string; // Ket e.g. "S:1, A:1" atau kode situasi "KS"/"DL"/"LB"
  siswaTidakHadirJml?: number; // Jumlah siswa tidak hadir
  totalSiswa?: number; // Jumlah total siswa di kelas / hadir
  paraf?: string; // Paraf / Status (e.g. "Paraf")
  catatan?: string; // Catatan
  sessionSituation?: MeetingSituationCode; // 'NORMAL' | 'KS' | 'DL' | 'TP' | 'LB'
  sessionSituationNote?: string; // Ringkasan keterangan situasi pertemuan khusus
  createdAt?: string;
}

export interface TeachingScheduleItem {
  id: string;
  day: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu' | string;
  dayIndex: number; // 1: Senin, 2: Selasa, 3: Rabu, 4: Kamis, 5: Jumat, 6: Sabtu, 7: Minggu
  jamKe: string; // e.g. "1 - 2" or "3 - 4"
  startTime: string; // e.g. "07:15"
  endTime: string; // e.g. "08:35"
  kelas: string; // e.g. "X IPA 2", "XI IPS 1", "XI IPS 2"
  mapel: string; // e.g. "Informatika"
  ruang?: string; // e.g. "Lab Komputer 1"
  room?: string; // alias for ruang
  jtm?: number; // Jumlah Jam Tatap Muka (e.g. 2)
  notes?: string; // e.g. "Materi Teori / Praktikum"
  color?: string;
}

export interface ToastNotification {
  id: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  timestamp: number;
}

export interface AcademicYear {
  id: string;
  name: string; // e.g. "2024/2025", "2025/2026", "2026/2027"
  semester: '1 (Ganjil)' | '2 (Genap)' | string;
  isCurrent: boolean;
  isArchived: boolean;
  startDate?: string;
  endDate?: string;
  notes?: string;
  createdAt: string;
}

export type PaperSize = 'A4' | 'F4' | 'Letter' | 'Legal' | 'A3' | 'Custom';
export type PaperOrientation = 'portrait' | 'landscape';
export type MarginPreset = 'normal' | 'tight' | 'moderate' | 'wide' | 'none' | 'custom';
export type CutLineStyle = 'dashed' | 'solid' | 'dotted';

export interface CardPrintLayoutSettings {
  paperSize: PaperSize;
  customPaperWidthMm: number;
  customPaperHeightMm: number;
  orientation: PaperOrientation;
  marginPreset: MarginPreset;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  cardWidthMm: number;
  cardHeightMm: number;
  gapHorizontalMm: number;
  gapVerticalMm: number;
  columnsCount: number; // 0 = Auto
  showCutLines: boolean;
  cutLineStyle: CutLineStyle;
  showPunchHole: boolean;
  showSchoolLogo: boolean;
  printSideMode: 'both' | 'front-only' | 'back-only';
  scalePercent: number; // 80 to 120
  customFooterText?: string;
}

export type IDCardPrintLayout = 
  | 'grid-a4' // Standar Grid A4 (8-10 Kartu per Lembar dengan Garis Potong)
  | 'cr80-pvc-landscape' // Standar PVC/ATM Landscape (85.6mm x 54mm)
  | 'cr80-pvc-portrait' // Standar PVC/ATM Portrait (54mm x 85.6mm)
  | 'badge-lanyard' // Lanyard Badge Holder Sedang (70mm x 100mm)
  | 'pocket-mini'; // Kartu Saku Kompak (60mm x 90mm)

export interface IDCardPrintConfig {
  layout: IDCardPrintLayout;
  showCutLines: boolean;
  showBackSide: boolean;
  showSchoolLogo: boolean;
  showPhotoOrAvatar: boolean;
  showGenderBadge: boolean;
  customCardHeader?: string;
  customCardFooter?: string;
  schoolContactInfo?: string;
}

export type TabType = 'Dashboard' | 'Siswa' | 'Rombel & Promosi' | 'Kartu QR' | 'Riwayat' | 'Pengumuman' | 'Jadwal Mengajar' | 'Jurnal Mengajar' | 'Penilaian Harian' | 'Pusat Cetak' | 'Pengaturan';

export type DashboardSubTab = 'ringkasan' | 'manual' | 'kiosk-scanner';
export type SiswaSubTab = 'daftar' | 'tambah' | 'impor-ekspor';
export type RombelPromosiSubTab = 'master-rombel' | 'kenaikan-kelas' | 'riwayat-promosi' | 'laporan-rombel';
export type KartuQrSubTab = 'cetak-massal' | 'desain-kustom' | 'pratinjau-individu';
export type RiwayatSubTab = 'log-presensi' | 'rekap-statistik' | 'kelola-koreksi';
export type PengumumanSubTab = 'daftar-pengumuman' | 'buat-broadcast' | 'riwayat-penerima';
export type JadwalMengajarSubTab = 'jadwal-hari-ini' | 'kelola-jadwal' | 'beban-mengajar' | 'cetak-jadwal';
export type JurnalMengajarSubTab = 'daftar-jurnal' | 'isi-jurnal' | 'cetak-laporan';
export type PenilaianHarianSubTab = 'input-nilai' | 'status-penilaian' | 'laporan-wali-kelas' | 'bobot-materi' | 'cetak-rekap';
export type PusatCetakSubTab = 'presensi' | 'kartu-siswa' | 'perangkat-guru' | 'penilaian';
export type PengaturanSubTab = 'profil-sekolah' | 'jam-absensi' | 'tahun-ajaran' | 'keamanan-2fa' | 'pengaturan-perangkat' | 'tema-tampilan' | 'backup-restore' | 'changelog';

export type SubTabType = 
  | DashboardSubTab
  | SiswaSubTab
  | RombelPromosiSubTab
  | KartuQrSubTab
  | RiwayatSubTab
  | PengumumanSubTab
  | JadwalMengajarSubTab
  | JurnalMengajarSubTab
  | PenilaianHarianSubTab
  | PusatCetakSubTab
  | PengaturanSubTab;

export type AnnouncementCategory = 'info' | 'penting' | 'darurat' | 'akademik' | 'kegiatan';
export type AnnouncementTargetType = 'all' | 'class' | 'student';

export interface AnnouncementReader {
  readAt: string; // ISO or formatted date-time
  readerName?: string;
  readerClass?: string;
  role?: 'student' | 'admin' | 'teacher';
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory; // 'info' | 'penting' | 'darurat' | 'akademik' | 'kegiatan'
  targetType: AnnouncementTargetType; // 'all' (Semua Kelas), 'class' (Kelas Tertentu), 'student' (Siswa Tertentu)
  targetClasses?: string[]; // e.g. ['X IPA 2', 'XI IPS 1']
  targetStudentIds?: string[]; // e.g. ['std-003', 'std-004']
  targetStudentNames?: string[]; // for preview
  authorName: string;
  authorRole?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  createdAt: string; // ISO string
  updatedAt?: string;
  isPinned?: boolean;
  priority?: 'normal' | 'high' | 'urgent';
  attachmentUrl?: string;
  attachmentName?: string;
  readBy?: {
    [readerKey: string]: AnnouncementReader;
  };
}

export interface SubMenuItem {
  id: string;
  label: string;
  description?: string;
  iconName: string;
  badge?: string | number;
}

export interface RenameClassScopeOptions {
  updateStudents: boolean;          // Default true (siswa aktif)
  includeInactiveStudents: boolean; // Default true (ikutkan Lulus/Mutasi/Keluar bila sekadar rapikan typo nama kelas)
  updateAttendance: boolean;        // Default true
  updateJournals: boolean;          // Default true
  updateGradeSheets: boolean;       // Default true (migrasi ID dokumen leger nilai aman)
  updateSchedules: boolean;         // Default true
  updateAnnouncements: boolean;     // Default true
  updateSettingsP5: boolean;        // Default true
  updateClassGroups: boolean;       // Default true (update / gabung Master Rombel)
  updateLocalDraft: boolean;        // Default true (sinkronkan draft lokal pemetaan)
}

export interface RenameClassImpactSummary {
  oldName: string;
  newName: string;
  isNoOp: boolean;
  isCaseOnlyChange: boolean;
  isMerge: boolean; // true jika nama baru sudah dipakai rombel/data lain
  existingTargetGroupId?: string;
  validationError?: string;
  counts: {
    activeStudents: number;
    inactiveStudents: number;
    attendance: number;
    journals: number;
    gradeSheets: number;
    gradeSheetsToMerge: number;
    schedules: number;
    announcements: number;
    settingsP5Keys: number;
    classGroups: number;
    localDraftRefs: number;
  };
  totalAffected: number;
}

export interface RenameClassResult {
  success: boolean;
  oldName: string;
  newName: string;
  isMerge: boolean;
  updatedCounts: {
    students: number;
    attendance: number;
    journals: number;
    gradeSheets: number;
    gradeSheetsMerged: number;
    schedules: number;
    announcements: number;
    settingsP5Keys: number;
    classGroups: number;
    localDraftRefs: number;
  };
  totalUpdated: number;
  message: string;
}

export interface RenameHistoryItem {
  oldName: string;
  newName: string;
  isMerge: boolean;
  totalUpdated: number;
  scope: RenameClassScopeOptions;
}

export interface RenameHistoryBatch {
  id: string;
  timestamp: string;
  executedBy?: string;
  status: 'applied' | 'rolled_back';
  rolledBackAt?: string;
  items: RenameHistoryItem[];
}


