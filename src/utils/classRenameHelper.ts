import {
  Announcement,
  AppSettings,
  AttendanceRecord,
  ClassGradeSheet,
  ClassGroup,
  ClassKokurikulerP5,
  DailyGradeItem,
  RenameClassImpactSummary,
  RenameClassScopeOptions,
  RenameHistoryBatch,
  RenameHistoryItem,
  Student,
  TeachingJournal,
  TeachingScheduleItem
} from '../types';

export const PROMOTION_DRAFT_STORAGE_KEY = 'qr_presensi_promotion_draft_pemetaan';
export const RENAME_HISTORY_STORAGE_KEY = 'qr_presensi_class_rename_history';
const MAX_RENAME_HISTORY_ITEMS = 30;

export type RenameFormatPreset = 'upper-space' | 'roman-space' | 'number-space' | 'roman-dash';

/**
 * Menyarankan format penamaan kelas yang seragam untuk mode "Rapikan Banyak Kelas Sekaligus".
 */
export const suggestFormattedClassName = (raw: string, preset: RenameFormatPreset): string => {
  const cleaned = (raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[_./]+/g, ' ')
    .toUpperCase();
  if (!cleaned) return '';

  // Deteksi prefix tingkat (XII/12, XI/11, X/10) diikuti sisa nama (mis. "A", "IPA 1", "-B")
  const match = cleaned.match(/^(XII|XI|X|12|11|10)[\s\-]*(.*)$/);
  if (!match) {
    return cleaned.slice(0, 50);
  }

  const rawGrade = match[1];
  const rest = (match[2] || '').replace(/^[\s\-]+/, '').replace(/\s+/g, ' ').trim();

  const toRoman = (g: string) => {
    if (g === '12' || g === 'XII') return 'XII';
    if (g === '11' || g === 'XI') return 'XI';
    return 'X';
  };
  const toNumber = (g: string) => {
    if (g === '12' || g === 'XII') return '12';
    if (g === '11' || g === 'XI') return '11';
    return '10';
  };

  if (preset === 'upper-space') {
    return (rest ? `${rawGrade} ${rest}` : rawGrade).slice(0, 50);
  }
  if (preset === 'roman-space') {
    const r = toRoman(rawGrade);
    return (rest ? `${r} ${rest}` : r).slice(0, 50);
  }
  if (preset === 'number-space') {
    const n = toNumber(rawGrade);
    return (rest ? `${n} ${rest}` : n).slice(0, 50);
  }
  // roman-dash
  const r = toRoman(rawGrade);
  const restDash = rest.replace(/\s+/g, '-');
  return (restDash ? `${r}-${restDash}` : r).slice(0, 50);
};

export const loadRenameHistory = (): RenameHistoryBatch[] => {
  try {
    const raw = localStorage.getItem(RENAME_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RenameHistoryBatch[]) : [];
  } catch {
    return [];
  }
};

export const saveRenameHistory = (history: RenameHistoryBatch[]): void => {
  try {
    localStorage.setItem(
      RENAME_HISTORY_STORAGE_KEY,
      JSON.stringify(history.slice(0, MAX_RENAME_HISTORY_ITEMS))
    );
  } catch {
    // abaikan quota localStorage
  }
};

export const appendRenameHistoryEntry = (params: {
  items: RenameHistoryItem[];
  executedBy?: string;
}): RenameHistoryBatch[] => {
  const entry: RenameHistoryBatch = {
    id: `rh-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    executedBy: params.executedBy,
    status: 'applied',
    items: params.items
  };
  const next = [entry, ...loadRenameHistory()].slice(0, MAX_RENAME_HISTORY_ITEMS);
  saveRenameHistory(next);
  return next;
};

export const markRenameHistoryRolledBack = (id: string): RenameHistoryBatch[] => {
  const next = loadRenameHistory().map(batch =>
    batch.id === id
      ? { ...batch, status: 'rolled_back' as const, rolledBackAt: new Date().toISOString() }
      : batch
  );
  saveRenameHistory(next);
  return next;
};

export const DEFAULT_RENAME_CLASS_SCOPE: RenameClassScopeOptions = {
  updateStudents: true,
  includeInactiveStudents: true,
  updateAttendance: true,
  updateJournals: true,
  updateGradeSheets: true,
  updateSchedules: true,
  updateAnnouncements: true,
  updateSettingsP5: true,
  updateClassGroups: true,
  updateLocalDraft: true
};

/** Normalisasi ketat (hanya trim) untuk membedakan perubahan huruf besar/kecil. */
export const trimClassName = (raw: string): string => (raw || '').trim().slice(0, 50);

/** Normalisasi case-insensitive untuk pencocokan nama kelas lama. */
export const classKeyLower = (raw: string): string => (raw || '').trim().toLowerCase();

/** Cek apakah status siswa tergolong non-aktif (Lulus, Mutasi, atau Keluar). */
export const isInactiveStudentStatus = (status?: Student['status']): boolean =>
  status === 'Lulus' || status === 'Mutasi' || status === 'Keluar';

/** Builder ID dokumen Firestore leger nilai (sinkron dengan getGradeSheetDocId di AppContext). */
export const buildGradeSheetDocId = (kelas: string, semester: string, tahunAjaran: string): string => {
  const raw = `grades_${kelas}_${semester}_${tahunAjaran}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
};

/**
 * Menggabungkan dua dokumen DailyGradeItem tanpa menimpa nilai non-kosong di target.
 * Nilai kosong pada target otomatis dilengkapi dari source.
 */
const mergeDailyGradeItem = (source?: DailyGradeItem, target?: DailyGradeItem): DailyGradeItem => {
  const result: DailyGradeItem = { ...(target || {}) };
  if (!source) return result;
  Object.keys(source).forEach((k) => {
    const key = k as keyof DailyGradeItem;
    const targetVal = result[key];
    const sourceVal = source[key];
    const targetEmpty = targetVal === undefined || targetVal === null || String(targetVal).trim() === '';
    const sourceHasVal = sourceVal !== undefined && sourceVal !== null && String(sourceVal).trim() !== '';
    if (targetEmpty && sourceHasVal) {
      result[key] = sourceVal;
    }
  });
  return result;
};

/**
 * Menggabungkan dua leger nilai (source -> target) secara aman tanpa kehilangan satu pun nilai siswa.
 */
export const mergeGradeSheetData = (
  source: ClassGradeSheet,
  target: ClassGradeSheet,
  newKelas: string,
  newDocId: string
): ClassGradeSheet => {
  const mergedUhMeta: ClassGradeSheet['uhMeta'] = { ...(target.uhMeta || {}) };
  Object.entries(source.uhMeta || {}).forEach(([k, meta]) => {
    const idx = Number(k);
    const existing = mergedUhMeta[idx];
    if (!existing) {
      mergedUhMeta[idx] = { ...meta };
    } else {
      mergedUhMeta[idx] = {
        date: existing.date?.trim() ? existing.date : (meta.date || ''),
        materi: existing.materi?.trim() ? existing.materi : (meta.materi || '')
      };
    }
  });

  const mergedStudentGrades: ClassGradeSheet['studentGrades'] = { ...(target.studentGrades || {}) };
  Object.entries(source.studentGrades || {}).forEach(([studentId, gradeItem]) => {
    if (!mergedStudentGrades[studentId]) {
      mergedStudentGrades[studentId] = { ...gradeItem };
    } else {
      mergedStudentGrades[studentId] = mergeDailyGradeItem(gradeItem, mergedStudentGrades[studentId]);
    }
  });

  const mergedAssessmentStatus = {
    ...(source.studentAssessmentStatus || {}),
    ...(target.studentAssessmentStatus || {})
  };

  return {
    ...source,
    ...target,
    id: newDocId,
    kelas: newKelas,
    semester: target.semester || source.semester,
    tahunAjaran: target.tahunAjaran || source.tahunAjaran,
    mapel: target.mapel?.trim() ? target.mapel : source.mapel,
    weights: target.weights || source.weights,
    ptsDate: target.ptsDate?.trim() ? target.ptsDate : source.ptsDate,
    pasDate: target.pasDate?.trim() ? target.pasDate : source.pasDate,
    isBlindScoreEnabled: target.isBlindScoreEnabled !== undefined
      ? target.isBlindScoreEnabled
      : source.isBlindScoreEnabled,
    uhMeta: mergedUhMeta,
    studentAssessmentStatus: Object.keys(mergedAssessmentStatus).length > 0 ? mergedAssessmentStatus : undefined,
    studentGrades: mergedStudentGrades,
    updatedAt: new Date().toISOString()
  };
};

/** Mengubah key dan field `kelas` pada peta Kokurikuler/P5 dengan aman (mendukung merge). */
export const renameClassInKokurikulerMap = (
  map: AppSettings['classKokurikulerP5Map'],
  oldName: string,
  newName: string
): { nextMap: { [kelas: string]: ClassKokurikulerP5 }; changedKeys: number } => {
  if (!map || typeof map !== 'object') {
    return { nextMap: {}, changedKeys: 0 };
  }
  const oldKeyLower = classKeyLower(oldName);
  const nextMap: { [kelas: string]: ClassKokurikulerP5 } = {};
  let changedKeys = 0;

  // Salin dulu semua entri non-source
  Object.entries(map).forEach(([key, value]) => {
    if (classKeyLower(key) !== oldKeyLower) {
      nextMap[key] = value;
    }
  });

  // Pindahkan entri source ke newName (gabung jika target sudah ada)
  Object.entries(map).forEach(([key, value]) => {
    if (classKeyLower(key) === oldKeyLower) {
      changedKeys += 1;
      const existingTarget = nextMap[newName];
      if (!existingTarget) {
        nextMap[newName] = { ...value, kelas: newName };
      } else {
        nextMap[newName] = {
          ...value,
          ...existingTarget,
          kelas: newName,
          projectName: existingTarget.projectName || value.projectName,
          theme: existingTarget.theme || value.theme,
          role: existingTarget.role || value.role,
          notes: existingTarget.notes || value.notes
        };
      }
    }
  });

  return { nextMap, changedKeys };
};

/** Menghitung referensi kelas lama di Draft pemetaan lokal (localStorage). */
export const countLocalDraftClassRefs = (oldName: string): number => {
  try {
    const raw = localStorage.getItem(PROMOTION_DRAFT_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 0;
    const oldLower = classKeyLower(oldName);
    let count = 0;
    Object.values(parsed as Record<string, { toClass?: string }>).forEach((entry) => {
      if (entry?.toClass && classKeyLower(entry.toClass) === oldLower) {
        count += 1;
      }
    });
    return count;
  } catch {
    return 0;
  }
};

/** Memperbarui referensi `toClass` di Draft pemetaan lokal (localStorage). */
export const renameClassInLocalDraft = (oldName: string, newName: string): number => {
  try {
    const raw = localStorage.getItem(PROMOTION_DRAFT_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 0;
    const oldLower = classKeyLower(oldName);
    let count = 0;
    const next: Record<string, any> = { ...parsed };
    Object.entries(next).forEach(([studentId, entry]) => {
      if (entry?.toClass && classKeyLower(entry.toClass) === oldLower) {
        next[studentId] = { ...entry, toClass: newName };
        count += 1;
      }
    });
    if (count > 0) {
      localStorage.setItem(PROMOTION_DRAFT_STORAGE_KEY, JSON.stringify(next));
    }
    return count;
  } catch {
    return 0;
  }
};

/**
 * Menghitung pratinjau dampak penuh sebelum rename/merge nama kelas dijalankan.
 * Fungsi murni (tidak mengubah state maupun Firestore).
 */
export const computeRenameClassImpact = (params: {
  oldName: string;
  newName: string;
  options?: Partial<RenameClassScopeOptions>;
  students: Student[];
  attendance: AttendanceRecord[];
  journals: TeachingJournal[];
  gradeSheets: ClassGradeSheet[];
  teachingSchedules: TeachingScheduleItem[];
  announcements: Announcement[];
  classGroups: ClassGroup[];
  settings: AppSettings;
}): RenameClassImpactSummary => {
  const opts: RenameClassScopeOptions = { ...DEFAULT_RENAME_CLASS_SCOPE, ...(params.options || {}) };
  const oldTrimmed = trimClassName(params.oldName);
  const newTrimmed = trimClassName(params.newName);
  const oldLower = classKeyLower(oldTrimmed);
  const newLower = classKeyLower(newTrimmed);

  const emptyCounts = {
    activeStudents: 0,
    inactiveStudents: 0,
    attendance: 0,
    journals: 0,
    gradeSheets: 0,
    gradeSheetsToMerge: 0,
    schedules: 0,
    announcements: 0,
    settingsP5Keys: 0,
    classGroups: 0,
    localDraftRefs: 0
  };

  if (!oldTrimmed) {
    return {
      oldName: oldTrimmed,
      newName: newTrimmed,
      isNoOp: true,
      isCaseOnlyChange: false,
      isMerge: false,
      validationError: 'Nama kelas lama tidak valid.',
      counts: emptyCounts,
      totalAffected: 0
    };
  }

  if (!newTrimmed) {
    return {
      oldName: oldTrimmed,
      newName: newTrimmed,
      isNoOp: true,
      isCaseOnlyChange: false,
      isMerge: false,
      validationError: 'Nama kelas baru wajib diisi.',
      counts: emptyCounts,
      totalAffected: 0
    };
  }

  if (oldTrimmed === newTrimmed) {
    return {
      oldName: oldTrimmed,
      newName: newTrimmed,
      isNoOp: true,
      isCaseOnlyChange: false,
      isMerge: false,
      counts: emptyCounts,
      totalAffected: 0
    };
  }

  const isCaseOnlyChange = oldLower === newLower && oldTrimmed !== newTrimmed;

  // Hitung dampak per modul
  const activeStudents = params.students.filter(
    s => classKeyLower(s.class) === oldLower && !isInactiveStudentStatus(s.status)
  ).length;
  const inactiveStudents = params.students.filter(
    s => classKeyLower(s.class) === oldLower && isInactiveStudentStatus(s.status)
  ).length;

  const attendanceCount = params.attendance.filter(a => classKeyLower(a.class) === oldLower).length;
  const journalsCount = params.journals.filter(j => classKeyLower(j.kelas) === oldLower).length;

  const matchingGradeSheets = params.gradeSheets.filter(g => classKeyLower(g.kelas) === oldLower);
  const targetDocIdSet = new Set(
    params.gradeSheets
      .filter(g => !isCaseOnlyChange && classKeyLower(g.kelas) === newLower)
      .map(g => g.id || buildGradeSheetDocId(g.kelas, g.semester, g.tahunAjaran))
  );
  const gradeSheetsToMerge = matchingGradeSheets.filter(g => {
    const newId = buildGradeSheetDocId(newTrimmed, g.semester, g.tahunAjaran);
    return targetDocIdSet.has(newId);
  }).length;

  const schedulesCount = params.teachingSchedules.filter(sc => classKeyLower(sc.kelas) === oldLower).length;
  const announcementsCount = params.announcements.filter(
    ann => Array.isArray(ann.targetClasses) && ann.targetClasses.some(c => classKeyLower(c) === oldLower)
  ).length;

  const p5Map = params.settings?.classKokurikulerP5Map || {};
  const settingsP5Keys = Object.keys(p5Map).filter(k => classKeyLower(k) === oldLower).length;

  const matchingClassGroups = params.classGroups.filter(g => classKeyLower(g.name) === oldLower);
  const existingTargetGroup = !isCaseOnlyChange
    ? params.classGroups.find(g => classKeyLower(g.name) === newLower && classKeyLower(g.name) !== oldLower)
    : undefined;

  const existingTargetInOtherModules =
    !isCaseOnlyChange &&
    (Boolean(existingTargetGroup) ||
      params.students.some(s => classKeyLower(s.class) === newLower) ||
      params.attendance.some(a => classKeyLower(a.class) === newLower) ||
      params.journals.some(j => classKeyLower(j.kelas) === newLower) ||
      params.gradeSheets.some(g => classKeyLower(g.kelas) === newLower) ||
      params.teachingSchedules.some(sc => classKeyLower(sc.kelas) === newLower));

  const localDraftRefs = opts.updateLocalDraft ? countLocalDraftClassRefs(oldTrimmed) : 0;

  const counts = {
    activeStudents,
    inactiveStudents,
    attendance: attendanceCount,
    journals: journalsCount,
    gradeSheets: matchingGradeSheets.length,
    gradeSheetsToMerge,
    schedules: schedulesCount,
    announcements: announcementsCount,
    settingsP5Keys,
    classGroups: matchingClassGroups.length,
    localDraftRefs
  };

  const totalAffected =
    (opts.updateStudents ? activeStudents + (opts.includeInactiveStudents ? inactiveStudents : 0) : 0) +
    (opts.updateAttendance ? attendanceCount : 0) +
    (opts.updateJournals ? journalsCount : 0) +
    (opts.updateGradeSheets ? matchingGradeSheets.length : 0) +
    (opts.updateSchedules ? schedulesCount : 0) +
    (opts.updateAnnouncements ? announcementsCount : 0) +
    (opts.updateSettingsP5 ? settingsP5Keys : 0) +
    (opts.updateClassGroups ? matchingClassGroups.length : 0) +
    (opts.updateLocalDraft ? localDraftRefs : 0);

  return {
    oldName: oldTrimmed,
    newName: newTrimmed,
    isNoOp: false,
    isCaseOnlyChange,
    isMerge: existingTargetInOtherModules,
    existingTargetGroupId: existingTargetGroup?.id,
    counts,
    totalAffected
  };
};
