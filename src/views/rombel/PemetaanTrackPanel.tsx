import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ClassGroup, PromotionDecisionAction, Student } from '../../types';
import { detectGradeLevel, normalizeClassKey } from './rombelUtils';
import { ImportPemetaanModal } from './ImportPemetaanModal';
import {
  Users,
  Search,
  CheckCircle2,
  Plus,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Download,
  ShieldCheck,
  GitBranch,
  Layers,
  Filter,
  ArrowRight,
  ExternalLink,
  CheckSquare,
  Square,
  FileSpreadsheet
} from 'lucide-react';

export const PROMOTION_DRAFT_STORAGE_KEY = 'qr_presensi_promotion_draft_pemetaan';

export interface DraftDecisionEntry {
  action: PromotionDecisionAction;
  toClass: string;
  specializationLabel?: string;
  note?: string;
}

export type PromotionDraftMap = Record<string, DraftDecisionEntry>;

type SmartMode = 'student-first' | 'class-first' | 'source-first';
type DraftStatusFilter = 'ALL' | 'UNMAPPED' | 'MAPPED' | 'EXCEPTION';

interface PemetaanTrackPanelProps {
  fromAcademicYear: string;
  toAcademicYear: string;
  toSemester: string;
  effectiveDate: string;
  updateEffectiveJoinDate: boolean;
  onSuccess: () => void;
  onOpenMasterRombel: () => void;
  onDraftCountChange?: (count: number) => void;
}

const loadInitialDraft = (): PromotionDraftMap => {
  try {
    const raw = localStorage.getItem(PROMOTION_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as PromotionDraftMap;
    }
  } catch {
    // abaikan jika JSON rusak
  }
  return {};
};

export const PemetaanTrackPanel: React.FC<PemetaanTrackPanelProps> = ({
  fromAcademicYear,
  toAcademicYear,
  toSemester,
  effectiveDate,
  updateEffectiveJoinDate,
  onSuccess,
  onOpenMasterRombel,
  onDraftCountChange
}) => {
  const {
    students,
    classGroups,
    addClassGroup,
    applyPromotionBatch,
    exportBackupJson,
    showToast
  } = useApp();

  const [mode, setMode] = useState<SmartMode>('student-first');
  const [draft, setDraft] = useState<PromotionDraftMap>(() => loadInitialDraft());
  const [showAllSourceGrades, setShowAllSourceGrades] = useState(false);
  const [showAllTargetGroups, setShowAllTargetGroups] = useState(false);

  // Filter & seleksi bersama
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceClassFilter, setSourceClassFilter] = useState<string>('ALL');
  const [draftStatusFilter, setDraftStatusFilter] = useState<DraftStatusFilter>('ALL');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Record<string, boolean>>({});
  const [bulkTargetClass, setBulkTargetClass] = useState('');

  // Mode B (class-first)
  const [activeTargetClass, setActiveTargetClass] = useState('');

  // Mode C (source-first)
  const [focusedSourceClass, setFocusedSourceClass] = useState('');

  // Tambah cepat rombel tujuan
  const [quickClassName, setQuickClassName] = useState('');
  const [quickClassSpec, setQuickClassSpec] = useState('');
  const [quickClassQuota, setQuickClassQuota] = useState(36);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  // Modal review, impor & konfirmasi
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isResetDraftConfirmOpen, setIsResetDraftConfirmOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  // Simpan draft otomatis ke localStorage (hemat kuota Firestore)
  useEffect(() => {
    try {
      const keys = Object.keys(draft);
      if (keys.length === 0) {
        localStorage.removeItem(PROMOTION_DRAFT_STORAGE_KEY);
      } else {
        localStorage.setItem(PROMOTION_DRAFT_STORAGE_KEY, JSON.stringify(draft));
      }
      onDraftCountChange?.(keys.length);
    } catch {
      // abaikan quota localStorage
    }
  }, [draft, onDraftCountChange]);

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  const activeStudentMap = useMemo(() => {
    const map = new Map<string, Student>();
    activeStudents.forEach(s => map.set(s.id, s));
    return map;
  }, [activeStudents]);

  const groupGradeMap = useMemo(() => {
    const map = new Map<string, string>();
    classGroups.forEach(g => {
      if (g.gradeLevel) map.set(g.name.trim().toLowerCase(), g.gradeLevel);
    });
    return map;
  }, [classGroups]);

  // Siswa sumber (default: kelas 10 aktif)
  const eligibleStudents = useMemo(() => {
    return activeStudents
      .filter(s => {
        if (showAllSourceGrades) return true;
        const cls = (s.class || '').trim();
        const grade = groupGradeMap.get(cls.toLowerCase()) || detectGradeLevel(cls);
        return grade === '10';
      })
      .sort((a, b) => {
        const clsCmp = (a.class || '').localeCompare(b.class || '', 'id', { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [activeStudents, showAllSourceGrades, groupGradeMap]);

  // Daftar kelas asal unik untuk filter & Mode C
  const sourceClassesSummary = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; mapped: number; exception: number; unmapped: number; students: Student[] }
    >();

    eligibleStudents.forEach(s => {
      const cls = (s.class || '').trim() || 'Tanpa Kelas';
      const entry = map.get(cls) || { name: cls, total: 0, mapped: 0, exception: 0, unmapped: 0, students: [] };
      entry.total += 1;
      entry.students.push(s);

      const d = draft[s.id];
      if (!d) entry.unmapped += 1;
      else if (d.action === 'naik') entry.mapped += 1;
      else entry.exception += 1;

      map.set(cls, entry);
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  }, [eligibleStudents, draft]);

  // Rombel tujuan dari Master Rombel (prioritas kelas 11)
  const nonArchivedGroups = useMemo(
    () =>
      classGroups
        .filter(g => !g.isArchived)
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name, 'id', { numeric: true })),
    [classGroups]
  );

  const grade11Groups = useMemo(
    () => nonArchivedGroups.filter(g => (g.gradeLevel || detectGradeLevel(g.name)) === '11'),
    [nonArchivedGroups]
  );

  const targetGroups: ClassGroup[] = useMemo(() => {
    if (showAllTargetGroups) return nonArchivedGroups;
    return grade11Groups.length > 0 ? grade11Groups : nonArchivedGroups;
  }, [showAllTargetGroups, grade11Groups, nonArchivedGroups]);

  const targetGroupMap = useMemo(() => {
    const map = new Map<string, ClassGroup>();
    targetGroups.forEach(g => map.set(g.name, g));
    return map;
  }, [targetGroups]);

  // Sinkronisasi default rombel tujuan & kelas asal fokus
  useEffect(() => {
    if (targetGroups.length > 0) {
      if (!bulkTargetClass || !targetGroups.some(g => g.name === bulkTargetClass)) {
        setBulkTargetClass(targetGroups[0].name);
      }
      if (!activeTargetClass || !targetGroups.some(g => g.name === activeTargetClass)) {
        setActiveTargetClass(targetGroups[0].name);
      }
    }
  }, [targetGroups, bulkTargetClass, activeTargetClass]);

  useEffect(() => {
    if (sourceClassesSummary.length > 0) {
      if (!focusedSourceClass || !sourceClassesSummary.some(c => c.name === focusedSourceClass)) {
        setFocusedSourceClass(sourceClassesSummary[0].name);
      }
    } else {
      setFocusedSourceClass('');
    }
  }, [sourceClassesSummary, focusedSourceClass]);

  // Statistik draft keseluruhan untuk siswa eligible
  const draftStats = useMemo(() => {
    let naik = 0;
    let tinggal = 0;
    let mutasi = 0;
    let keluar = 0;
    let unmapped = 0;

    eligibleStudents.forEach(s => {
      const d = draft[s.id];
      if (!d) unmapped += 1;
      else if (d.action === 'naik') naik += 1;
      else if (d.action === 'tinggal') tinggal += 1;
      else if (d.action === 'mutasi') mutasi += 1;
      else if (d.action === 'keluar') keluar += 1;
    });

    const allValidDraftEntries = Object.entries(draft).filter(([studentId]) => activeStudentMap.has(studentId));

    return {
      totalEligible: eligibleStudents.length,
      naik,
      tinggal,
      mutasi,
      keluar,
      unmapped,
      totalAssignedInCohort: naik + tinggal + mutasi + keluar,
      totalValidDraftCount: allValidDraftEntries.length
    };
  }, [eligibleStudents, draft, activeStudentMap]);

  // Sebaran draft per rombel tujuan (Total, L, P, kuota)
  const targetDistribution = useMemo(() => {
    const map = new Map<string, { name: string; total: number; male: number; female: number; quota?: number; spec?: string }>();
    targetGroups.forEach(g => {
      map.set(g.name, {
        name: g.name,
        total: 0,
        male: 0,
        female: 0,
        quota: g.quota,
        spec: g.specializationLabel
      });
    });

    (Object.entries(draft) as Array<[string, DraftDecisionEntry]>).forEach(([studentId, entry]) => {
      const student = activeStudentMap.get(studentId);
      if (!student || entry.action !== 'naik') return;
      const existing = map.get(entry.toClass) || {
        name: entry.toClass,
        total: 0,
        male: 0,
        female: 0
      };
      existing.total += 1;
      if (student.gender === 'P') existing.female += 1;
      else existing.male += 1;
      map.set(entry.toClass, existing);
    });

    return map;
  }, [targetGroups, draft, activeStudentMap]);

  // Daftar siswa yang lolos filter untuk tampilan aktif
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return eligibleStudents.filter(s => {
      if (mode === 'source-first' && focusedSourceClass && (s.class || '').trim() !== focusedSourceClass) {
        return false;
      }
      if (mode !== 'source-first' && sourceClassFilter !== 'ALL' && (s.class || '').trim() !== sourceClassFilter) {
        return false;
      }
      if (q) {
        const hay = `${s.name} ${s.nisn} ${s.class}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const d = draft[s.id];
      if (draftStatusFilter === 'UNMAPPED' && d) return false;
      if (draftStatusFilter === 'MAPPED' && (!d || d.action !== 'naik')) return false;
      if (draftStatusFilter === 'EXCEPTION' && (!d || d.action === 'naik')) return false;
      return true;
    });
  }, [eligibleStudents, mode, focusedSourceClass, sourceClassFilter, searchQuery, draftStatusFilter, draft]);

  const selectedIdsList = useMemo(
    () => Object.keys(selectedStudentIds).filter(id => selectedStudentIds[id] && activeStudentMap.has(id)),
    [selectedStudentIds, activeStudentMap]
  );

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectAllFiltered = () => {
    const allSelected = filteredStudents.length > 0 && filteredStudents.every(s => selectedStudentIds[s.id]);
    if (allSelected) {
      setSelectedStudentIds(prev => {
        const next = { ...prev };
        filteredStudents.forEach(s => delete next[s.id]);
        return next;
      });
    } else {
      setSelectedStudentIds(prev => {
        const next = { ...prev };
        filteredStudents.forEach(s => {
          next[s.id] = true;
        });
        return next;
      });
    }
  };

  const assignStudentsToDraft = (ids: string[], entry: DraftDecisionEntry | null) => {
    if (ids.length === 0) {
      showToast('Pilih minimal 1 siswa terlebih dahulu.', 'warning');
      return;
    }

    setDraft(prev => {
      const next = { ...prev };
      ids.forEach(id => {
        const s = activeStudentMap.get(id);
        if (!s) return;
        if (!entry) {
          delete next[id];
        } else {
          next[id] = {
            ...entry,
            toClass: entry.action === 'naik' ? entry.toClass : (s.class || entry.toClass)
          };
        }
      });
      return next;
    });

    if (entry?.action === 'naik') {
      showToast(`${ids.length} siswa dipetakan ke Draft ${entry.toClass}.`, 'success');
    } else if (entry?.action === 'tinggal') {
      showToast(`${ids.length} siswa ditandai Tinggal Kelas pada Draft.`, 'info');
    } else if (entry?.action === 'mutasi' || entry?.action === 'keluar') {
      showToast(`${ids.length} siswa ditandai ${entry.action === 'mutasi' ? 'Mutasi' : 'Keluar'} pada Draft.`, 'info');
    } else {
      showToast(`${ids.length} siswa dihapus dari Draft.`, 'info');
    }

    setSelectedStudentIds(prev => {
      const next = { ...prev };
      ids.forEach(id => delete next[id]);
      return next;
    });
  };

  const handleBulkAssignTarget = () => {
    if (!bulkTargetClass) {
      showToast('Buat atau pilih rombel tujuan terlebih dahulu.', 'warning');
      return;
    }
    const spec = targetGroupMap.get(bulkTargetClass)?.specializationLabel;
    assignStudentsToDraft(selectedIdsList, {
      action: 'naik',
      toClass: bulkTargetClass,
      specializationLabel: spec
    });
  };

  // Toggle langsung di Mode B (class-first)
  const handleToggleInClassFirst = (student: Student) => {
    if (!activeTargetClass) {
      showToast('Pilih rombel tujuan di sebelah kiri terlebih dahulu.', 'warning');
      return;
    }
    const current = draft[student.id];
    const spec = targetGroupMap.get(activeTargetClass)?.specializationLabel;

    setDraft(prev => {
      const next = { ...prev };
      if (current && current.action === 'naik' && current.toClass === activeTargetClass) {
        delete next[student.id];
      } else {
        next[student.id] = {
          action: 'naik',
          toClass: activeTargetClass,
          specializationLabel: spec
        };
      }
      return next;
    });
  };

  // Pilih cepat semua siswa yang belum dipetakan pada filter saat ini ke rombel aktif (Mode B)
  const handleAssignAllUnmappedToActive = () => {
    if (!activeTargetClass) {
      showToast('Pilih rombel tujuan terlebih dahulu.', 'warning');
      return;
    }
    const unmappedIds = filteredStudents.filter(s => !draft[s.id]).map(s => s.id);
    if (unmappedIds.length === 0) {
      showToast('Tidak ada siswa yang belum dipetakan pada filter saat ini.', 'info');
      return;
    }
    const spec = targetGroupMap.get(activeTargetClass)?.specializationLabel;
    assignStudentsToDraft(unmappedIds, {
      action: 'naik',
      toClass: activeTargetClass,
      specializationLabel: spec
    });
  };

  // Tambah cepat rombel tujuan langsung dari layar pemetaan
  const handleQuickAddClass = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickClassName.trim();
    if (!trimmed) {
      showToast('Nama rombel tujuan wajib diisi.', 'warning');
      return;
    }
    const normalized = normalizeClassKey(trimmed);
    const duplicate = nonArchivedGroups.find(g => normalizeClassKey(g.name) === normalized);
    if (duplicate) {
      showToast(`Rombel "${duplicate.name}" sudah ada di Master Rombel.`, 'warning');
      return;
    }

    const detected = detectGradeLevel(trimmed);
    const created = addClassGroup({
      name: trimmed,
      gradeLevel: detected === 'Lainnya' ? '11' : detected,
      specializationLabel: quickClassSpec.trim() || undefined,
      quota: Math.max(1, Math.min(80, Number(quickClassQuota) || 36)),
      academicYear: toAcademicYear,
      isArchived: false,
      sortOrder: nonArchivedGroups.length + 1
    });

    setBulkTargetClass(created.name);
    setActiveTargetClass(created.name);
    setQuickClassName('');
    setQuickClassSpec('');
    setShowQuickAdd(false);
    showToast(`Rombel "${created.name}" ditambahkan ke Master Rombel.`, 'success');
  };

  // Reset seluruh draft
  const handleClearAllDraft = () => {
    setDraft({});
    setSelectedStudentIds({});
    setIsResetDraftConfirmOpen(false);
    showToast('Draft pemetaan berhasil dikosongkan.', 'info');
  };

  // Eksekusi akhir dari modal Review
  const handleExecuteCommit = async () => {
    const decisions = (Object.entries(draft) as Array<[string, DraftDecisionEntry]>)
      .filter(([studentId]) => activeStudentMap.has(studentId))
      .map(([studentId, entry]) => {
        const s = activeStudentMap.get(studentId)!;
        return {
          studentId,
          action: entry.action,
          toClass: entry.action === 'naik' ? entry.toClass : s.class,
          specializationLabel: entry.specializationLabel,
          note:
            entry.note ||
            (entry.action === 'tinggal'
              ? `Tinggal kelas di ${s.class}`
              : entry.action === 'mutasi'
                ? `Mutasi saat pemetaan T.A. ${toAcademicYear}`
                : entry.action === 'keluar'
                  ? `Keluar saat pemetaan T.A. ${toAcademicYear}`
                  : undefined)
        };
      });

    if (decisions.length === 0) {
      showToast('Belum ada siswa yang dipetakan di Draft.', 'warning');
      return;
    }

    setIsExecuting(true);
    try {
      const targetClassesCount = new Set(decisions.filter(d => d.action === 'naik').map(d => d.toClass)).size;
      const res = await applyPromotionBatch({
        title: `Pemetaan Kelas 10 → 11 (${targetClassesCount} Rombel) — T.A. ${toAcademicYear}`,
        track: 'pemetaan',
        fromAcademicYear,
        toAcademicYear,
        toSemester,
        effectiveDate,
        decisions,
        updateEffectiveJoinDate,
        notes: `Pemetaan lintas kelas Kurikulum Merdeka (${decisions.length} siswa diproses)`
      });

      if (res.success) {
        // Bersihkan siswa yang berhasil dieksekusi dari Draft
        setDraft(prev => {
          const next = { ...prev };
          decisions.forEach(d => delete next[d.studentId]);
          return next;
        });
        setSelectedStudentIds({});
        setIsReviewOpen(false);
        onSuccess();
      }
    } finally {
      setIsExecuting(false);
    }
  };

  // Ringkasan distribution untuk modal Review
  const reviewDistributionList = useMemo(() => {
    const map = new Map<string, { name: string; total: number; male: number; female: number; quota?: number }>();
    (Object.entries(draft) as Array<[string, DraftDecisionEntry]>).forEach(([studentId, entry]) => {
      const s = activeStudentMap.get(studentId);
      if (!s || entry.action !== 'naik') return;
      const grp = targetGroupMap.get(entry.toClass);
      const item = map.get(entry.toClass) || {
        name: entry.toClass,
        total: 0,
        male: 0,
        female: 0,
        quota: grp?.quota
      };
      item.total += 1;
      if (s.gender === 'P') item.female += 1;
      else item.male += 1;
      map.set(entry.toClass, item);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  }, [draft, activeStudentMap, targetGroupMap]);

  const draftBadgeForStudent = (studentId: string) => {
    const d = draft[studentId];
    if (!d) {
      return (
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700/80 whitespace-nowrap">
          Belum dipetakan
        </span>
      );
    }
    if (d.action === 'naik') {
      return (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
          → {d.toClass}
        </span>
      );
    }
    if (d.action === 'tinggal') {
      return (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
          Tinggal Kelas
        </span>
      );
    }
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 whitespace-nowrap">
        {d.action === 'mutasi' ? 'Mutasi' : 'Keluar / DO'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar Atas: Progress Draft + Pengaturan Sumber & Rombel Tujuan */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-emerald-400" />
              <span>Pemetaan Lintas Kelas (Kelas 10 → Kelas 11)</span>
            </h4>
            <p className="text-xs text-slate-400">
              Seluruh centang tersimpan otomatis sebagai <strong>Draft</strong> di perangkat ini sebelum Anda menekan <strong>Tinjau & Eksekusi</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={showAllSourceGrades}
                onChange={(e) => setShowAllSourceGrades(e.target.checked)}
                className="rounded accent-emerald-500"
              />
              <span>Semua tingkat asal</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={showAllTargetGroups}
                onChange={(e) => setShowAllTargetGroups(e.target.checked)}
                className="rounded accent-emerald-500"
              />
              <span>Semua rombel tujuan</span>
            </label>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Impor Excel / Paste</span>
            </button>
            <button
              type="button"
              onClick={() => setShowQuickAdd(prev => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Rombel</span>
            </button>
          </div>
        </div>

        {/* Form Tambah Cepat Rombel Tujuan */}
        {showQuickAdd && (
          <form
            onSubmit={handleQuickAddClass}
            className="bg-slate-950/80 border border-emerald-500/30 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Nama Rombel Tujuan (Bebas)
              </label>
              <input
                type="text"
                value={quickClassName}
                onChange={(e) => setQuickClassName(e.target.value)}
                placeholder="Contoh: XI A / XI Saintek"
                maxLength={50}
                className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Label Peminatan (Opsional)
              </label>
              <input
                type="text"
                value={quickClassSpec}
                onChange={(e) => setQuickClassSpec(e.target.value)}
                placeholder="Contoh: Matematika & Fisika"
                maxLength={60}
                className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Kuota</label>
              <input
                type="number"
                min={1}
                max={80}
                value={quickClassQuota}
                onChange={(e) => setQuickClassQuota(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex gap-1.5">
              <button
                type="submit"
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="py-2 px-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </form>
        )}

        {/* Progress Bar Draft */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-white">
                Progress Draft: {draftStats.totalAssignedInCohort} / {draftStats.totalEligible} siswa
              </span>
              <span className="text-emerald-400 font-semibold">• {draftStats.naik} Naik</span>
              {draftStats.tinggal > 0 && (
                <span className="text-amber-400 font-semibold">• {draftStats.tinggal} Tinggal</span>
              )}
              {draftStats.mutasi + draftStats.keluar > 0 && (
                <span className="text-rose-400 font-semibold">• {draftStats.mutasi + draftStats.keluar} Mutasi/Keluar</span>
              )}
              {draftStats.unmapped > 0 && (
                <span className="text-slate-400 font-semibold">• {draftStats.unmapped} Belum dipetakan</span>
              )}
            </div>

            {draftStats.totalValidDraftCount > 0 && (
              <button
                type="button"
                onClick={() => setIsResetDraftConfirmOpen(true)}
                className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Kosongkan Draft</span>
              </button>
            )}
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{
                width: `${
                  draftStats.totalEligible > 0
                    ? Math.min(100, Math.round((draftStats.totalAssignedInCohort / draftStats.totalEligible) * 100))
                    : 0
                }%`
              }}
            />
          </div>
        </div>

        {/* Peringatan jika belum ada rombel tujuan */}
        {targetGroups.length === 0 && (
          <div className="bg-amber-950/35 border border-amber-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Belum ada rombel tujuan (Kelas 11) yang terdaftar. Tambahkan cepat lewat tombol <strong>+ Tambah Rombel</strong> atau buat sekaligus di menu <strong>Master Rombel</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenMasterRombel}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 font-bold flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka Master Rombel</span>
            </button>
          </div>
        )}

        {/* Switcher 3 Mode Cerdas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setMode('student-first')}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              mode === 'student-first'
                ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-sm'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <div className="text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5">
              <CheckSquare className={`w-3.5 h-3.5 ${mode === 'student-first' ? 'text-emerald-400' : ''}`} />
              <span>Mode A • Siswa → Kelas</span>
            </div>
            <p className="text-[11px] opacity-80 mt-0.5">Ceklist banyak siswa, lalu pilih kelas baru</p>
          </button>

          <button
            type="button"
            onClick={() => setMode('class-first')}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              mode === 'class-first'
                ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-sm'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <div className="text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5">
              <Layers className={`w-3.5 h-3.5 ${mode === 'class-first' ? 'text-emerald-400' : ''}`} />
              <span>Mode B • Kelas → Siswa</span>
            </div>
            <p className="text-[11px] opacity-80 mt-0.5">Pilih rombel baru, lalu ceklist anggotanya</p>
          </button>

          <button
            type="button"
            onClick={() => setMode('source-first')}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              mode === 'source-first'
                ? 'bg-emerald-500/15 border-emerald-500/50 text-white shadow-sm'
                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <div className="text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5">
              <Filter className={`w-3.5 h-3.5 ${mode === 'source-first' ? 'text-emerald-400' : ''}`} />
              <span>Mode C • Kelas Lama → Baru</span>
            </div>
            <p className="text-[11px] opacity-80 mt-0.5">Buka per kelas lama, lalu sebar ke kelas baru</p>
          </button>
        </div>
      </div>

      {/* Empty State jika tidak ada siswa kelas 10 */}
      {eligibleStudents.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl py-12 px-6 text-center space-y-2">
          <Users className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-white">Tidak ditemukan siswa kelas 10 aktif</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Pastikan data siswa kelas 10 berstatus Aktif, atau centang opsi &ldquo;Semua tingkat asal&rdquo; di kanan atas.
          </p>
        </div>
      ) : (
        <>
          {/* ========== MODE C: KARTU KELAS ASAL ========== */}
          {mode === 'source-first' && (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                  1. Pilih Kelas Lama (Sumber)
                </h5>
                <span className="text-[11px] text-slate-500">
                  {sourceClassesSummary.length} kelas asal terdeteksi
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {sourceClassesSummary.map(cls => {
                  const done = cls.mapped + cls.exception;
                  const pct = cls.total > 0 ? Math.round((done / cls.total) * 100) : 0;
                  const isActive = focusedSourceClass === cls.name;
                  return (
                    <button
                      key={cls.name}
                      type="button"
                      onClick={() => setFocusedSourceClass(cls.name)}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                        isActive
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black truncate">{cls.name}</span>
                        <span
                          className={`text-[10px] font-mono font-bold ${
                            cls.unmapped === 0 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {done}/{cls.total}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${cls.unmapped === 0 ? 'bg-emerald-500' : 'bg-amber-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {cls.unmapped === 0 ? 'Selesai dipetakan' : `${cls.unmapped} belum dipetakan`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ========== MODE B: SPLIT LAYOUT ROMBEL TUJUAN -> SISWA ========== */}
          {mode === 'class-first' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Pane Kiri: Kartu Rombel Tujuan */}
              <div className="lg:col-span-4 space-y-2.5">
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                      1. Pilih Kelas Baru
                    </h5>
                    <span className="text-[11px] text-slate-500">{targetGroups.length} rombel</span>
                  </div>

                  {targetGroups.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">Belum ada rombel tujuan.</p>
                  ) : (
                    <div className="space-y-2 max-h-[520px] overflow-y-auto scrollbar-thin pr-1">
                      {targetGroups.map(grp => {
                        const dist = targetDistribution.get(grp.name) || { total: 0, male: 0, female: 0 };
                        const quota = grp.quota || 36;
                        const pct = Math.min(100, Math.round((dist.total / quota) * 100));
                        const over = dist.total > quota;
                        const isActive = activeTargetClass === grp.name;

                        return (
                          <button
                            key={grp.id}
                            type="button"
                            onClick={() => setActiveTargetClass(grp.name)}
                            className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                              isActive
                                ? 'bg-emerald-500/15 border-emerald-500/60 shadow-sm'
                                : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-black text-white truncate">{grp.name}</div>
                                {grp.specializationLabel && (
                                  <div className="text-[10px] text-slate-400 truncate">{grp.specializationLabel}</div>
                                )}
                              </div>
                              <span
                                className={`text-xs font-mono font-black shrink-0 ${
                                  over ? 'text-rose-400' : isActive ? 'text-emerald-300' : 'text-slate-300'
                                }`}
                              >
                                {dist.total}/{quota}
                              </span>
                            </div>

                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all ${over ? 'bg-rose-500' : 'bg-emerald-500'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                              <span>
                                L:{dist.male} / P:{dist.female}
                              </span>
                              {over && <span className="text-rose-400 font-sans font-bold">Melebihi kuota!</span>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Pane Kanan: Checklist Siswa ke Rombel Aktif */}
              <div className="lg:col-span-8">
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                        2. Ceklist Anggota untuk{' '}
                        <span className="text-emerald-400">{activeTargetClass || '—'}</span>
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Klik siswa untuk memasukkan atau mengeluarkan dari Draft <strong>{activeTargetClass || '—'}</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAssignAllUnmappedToActive}
                      disabled={!activeTargetClass}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold cursor-pointer disabled:opacity-40 self-start sm:self-center shrink-0"
                    >
                      Masukkan Semua Belum Dipetakan
                    </button>
                  </div>

                  {/* Filter Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="relative sm:col-span-1">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama / NISN..."
                        className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <select
                      value={sourceClassFilter}
                      onChange={(e) => setSourceClassFilter(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="ALL">Semua Kelas Asal</option>
                      {sourceClassesSummary.map(c => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.total})
                        </option>
                      ))}
                    </select>
                    <select
                      value={draftStatusFilter}
                      onChange={(e) => setDraftStatusFilter(e.target.value as DraftStatusFilter)}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="ALL">Semua Status Draft</option>
                      <option value="UNMAPPED">Belum Dipetakan</option>
                      <option value="MAPPED">Sudah Dipetakan</option>
                      <option value="EXCEPTION">Tinggal / Mutasi / Keluar</option>
                    </select>
                  </div>

                  {/* List Siswa */}
                  <div className="space-y-1.5 max-h-[460px] overflow-y-auto scrollbar-thin pr-1">
                    {filteredStudents.length === 0 ? (
                      <p className="text-center text-xs text-slate-500 py-10">
                        Tidak ada siswa yang sesuai dengan filter.
                      </p>
                    ) : (
                      filteredStudents.map(s => {
                        const d = draft[s.id];
                        const isInThisTarget = Boolean(d && d.action === 'naik' && d.toClass === activeTargetClass);
                        const isInOtherTarget = Boolean(d && d.action === 'naik' && d.toClass !== activeTargetClass);

                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleToggleInClassFirst(s)}
                            className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                              isInThisTarget
                                ? 'bg-emerald-500/15 border-emerald-500/45'
                                : isInOtherTarget
                                  ? 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700'
                                  : 'bg-slate-950/80 border-slate-800 hover:border-emerald-500/30'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {isInThisTarget ? (
                                <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-600 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">
                                  {s.name}{' '}
                                  <span className="text-[10px] font-mono font-normal text-slate-500">
                                    ({s.gender === 'P' ? 'P' : 'L'})
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {s.class} • {s.nisn}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isInThisTarget ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                                  Terpilih di sini
                                </span>
                              ) : isInOtherTarget ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                  Di {d?.toClass}
                                </span>
                              ) : (
                                draftBadgeForStudent(s.id)
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ========== MODE A & MODE C: CHECKLIST SISWA -> PILIH KELAS BARU ========== */
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama / NISN siswa..."
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>

                {mode === 'student-first' ? (
                  <select
                    value={sourceClassFilter}
                    onChange={(e) => setSourceClassFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">Semua Kelas Asal</option>
                    {sourceClassesSummary.map(c => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.total} siswa)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-emerald-300 flex items-center gap-2">
                    <Filter className="w-3.5 h-3.5" />
                    <span>Kelas Fokus: {focusedSourceClass || '—'}</span>
                  </div>
                )}

                <select
                  value={draftStatusFilter}
                  onChange={(e) => setDraftStatusFilter(e.target.value as DraftStatusFilter)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                >
                  <option value="ALL">Semua Status Draft</option>
                  <option value="UNMAPPED">Belum Dipetakan</option>
                  <option value="MAPPED">Sudah Dipetakan</option>
                  <option value="EXCEPTION">Tinggal / Mutasi / Keluar</option>
                </select>

                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="bg-slate-950 hover:bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {filteredStudents.length > 0 && filteredStudents.every(s => selectedStudentIds[s.id])
                      ? 'Batalkan Semua Terfilter'
                      : `Pilih Semua (${filteredStudents.length})`}
                  </span>
                </button>
              </div>

              {/* Action Bar Massal (muncul menonjol saat ada siswa dicentang) */}
              <div
                className={`rounded-2xl p-3.5 border flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-all ${
                  selectedIdsList.length > 0
                    ? 'bg-emerald-950/35 border-emerald-500/45'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono ${
                      selectedIdsList.length > 0
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {selectedIdsList.length}
                  </span>
                  <span>siswa dicentang siap dipetakan</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkTargetClass}
                    onChange={(e) => setBulkTargetClass(e.target.value)}
                    disabled={targetGroups.length === 0}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-500"
                  >
                    {targetGroups.length === 0 ? (
                      <option value="">Belum ada rombel tujuan</option>
                    ) : (
                      targetGroups.map(g => {
                        const dist = targetDistribution.get(g.name)?.total || 0;
                        return (
                          <option key={g.id} value={g.name}>
                            {g.name} ({dist}/{g.quota || 36})
                          </option>
                        );
                      })
                    )}
                  </select>

                  <button
                    type="button"
                    onClick={handleBulkAssignTarget}
                    disabled={selectedIdsList.length === 0 || !bulkTargetClass}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>Masukkan ke Kelas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      assignStudentsToDraft(selectedIdsList, { action: 'tinggal', toClass: '' })
                    }
                    disabled={selectedIdsList.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    Tinggal
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      assignStudentsToDraft(selectedIdsList, { action: 'mutasi', toClass: '' })
                    }
                    disabled={selectedIdsList.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    Mutasi
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      assignStudentsToDraft(selectedIdsList, { action: 'keluar', toClass: '' })
                    }
                    disabled={selectedIdsList.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    Keluar
                  </button>

                  <button
                    type="button"
                    onClick={() => assignStudentsToDraft(selectedIdsList, null)}
                    disabled={selectedIdsList.length === 0}
                    title="Hapus pilihan dari Draft"
                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Tabel Siswa dengan Dropdown Satuan Cepat */}
              <div className="overflow-x-auto rounded-2xl border border-slate-800 max-h-[460px] overflow-y-auto scrollbar-thin">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                      <th className="py-2.5 px-3">Nama Siswa</th>
                      <th className="py-2.5 px-3 w-28">Kelas Lama</th>
                      <th className="py-2.5 px-3 w-16 text-center">L/P</th>
                      <th className="py-2.5 px-3 w-36">Status Draft</th>
                      <th className="py-2.5 px-3 w-48">Atur Cepat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-10 text-slate-500">
                          Tidak ada siswa yang sesuai dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map(s => {
                        const isChecked = Boolean(selectedStudentIds[s.id]);
                        const d = draft[s.id];
                        const quickVal = !d
                          ? ''
                          : d.action === 'naik'
                            ? `naik:${d.toClass}`
                            : d.action;

                        return (
                          <tr
                            key={s.id}
                            className={`transition-colors ${
                              isChecked ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleStudentSelection(s.id)}
                                className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                              />
                            </td>
                            <td
                              className="py-2.5 px-3 cursor-pointer"
                              onClick={() => toggleStudentSelection(s.id)}
                            >
                              <div className="font-bold text-white">{s.name}</div>
                              <div className="text-[10px] font-mono text-slate-500">{s.nisn}</div>
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-300">{s.class}</td>
                            <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                              {s.gender === 'P' ? 'P' : 'L'}
                            </td>
                            <td className="py-2.5 px-3">{draftBadgeForStudent(s.id)}</td>
                            <td className="py-2.5 px-3">
                              <select
                                value={quickVal}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (!v) {
                                    setDraft(prev => {
                                      const next = { ...prev };
                                      delete next[s.id];
                                      return next;
                                    });
                                  } else if (v.startsWith('naik:')) {
                                    const targetName = v.slice(5);
                                    setDraft(prev => ({
                                      ...prev,
                                      [s.id]: {
                                        action: 'naik',
                                        toClass: targetName,
                                        specializationLabel: targetGroupMap.get(targetName)?.specializationLabel
                                      }
                                    }));
                                  } else {
                                    setDraft(prev => ({
                                      ...prev,
                                      [s.id]: {
                                        action: v as PromotionDecisionAction,
                                        toClass: s.class
                                      }
                                    }));
                                  }
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-emerald-500"
                              >
                                <option value="">— Belum diatur —</option>
                                {targetGroups.map(g => (
                                  <option key={g.id} value={`naik:${g.name}`}>
                                    Naik → {g.name}
                                  </option>
                                ))}
                                <option value="tinggal">Tinggal Kelas</option>
                                <option value="mutasi">Mutasi</option>
                                <option value="keluar">Keluar / DO</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Ringkasan Mini Kuota Rombel Tujuan (Tampil di Mode A & C) */}
          {mode !== 'class-first' && targetGroups.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                  Simulasi Sebaran & Kuota Rombel Tujuan (Live Draft)
                </h5>
                <span className="text-[11px] text-slate-500">{targetGroups.length} rombel</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {targetGroups.map(g => {
                  const dist = targetDistribution.get(g.name) || { total: 0, male: 0, female: 0 };
                  const quota = g.quota || 36;
                  const pct = Math.min(100, Math.round((dist.total / quota) * 100));
                  const over = dist.total > quota;
                  return (
                    <div
                      key={g.id}
                      className={`p-3 rounded-2xl border space-y-1.5 ${
                        over ? 'bg-rose-950/25 border-rose-500/40' : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black text-white truncate">{g.name}</span>
                        <span className={`text-[11px] font-mono font-bold ${over ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {dist.total}/{quota}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${over ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        L:{dist.male} / P:{dist.female}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer Eksekusi */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
              <span className="font-bold text-white">{draftStats.totalValidDraftCount} siswa di Draft</span>
              <span className="text-emerald-400 font-bold">• {draftStats.naik} Naik</span>
              {draftStats.tinggal > 0 && (
                <span className="text-amber-400 font-bold">• {draftStats.tinggal} Tinggal</span>
              )}
              {draftStats.mutasi + draftStats.keluar > 0 && (
                <span className="text-rose-400 font-bold">• {draftStats.mutasi + draftStats.keluar} Mutasi/Keluar</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsReviewOpen(true)}
              disabled={draftStats.totalValidDraftCount === 0}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Tinjau & Eksekusi Pemetaan</span>
            </button>
          </div>
        </>
      )}

      {/* Modal Konfirmasi Kosongkan Draft */}
      {isResetDraftConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
              <span>Kosongkan Draft Pemetaan?</span>
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Seluruh <strong className="text-white">{draftStats.totalValidDraftCount}</strong> pemetaan sementara di perangkat ini akan dihapus. Data siswa asli belum berubah sama sekali.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsResetDraftConfirmOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClearAllDraft}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black cursor-pointer"
              >
                Ya, Kosongkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Review & Eksekusi Final */}
      {isReviewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto scrollbar-thin">
            <div className="space-y-1 border-b border-slate-800 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <span>Tinjau Akhir & Eksekusi Pemetaan</span>
              </h3>
              <p className="text-xs text-slate-400">
                Periode: <strong className="text-white">{fromAcademicYear}</strong> →{' '}
                <strong className="text-emerald-300">{toAcademicYear} ({toSemester})</strong> • Efektif:{' '}
                <strong className="text-white">{effectiveDate}</strong>
              </p>
            </div>

            {draftStats.unmapped > 0 && (
              <div className="bg-amber-950/35 border border-amber-500/40 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Masih ada <strong>{draftStats.unmapped} siswa</strong> pada daftar sumber yang belum dipetakan. Jika dilanjutkan, hanya <strong>{draftStats.totalValidDraftCount} siswa di Draft</strong> yang akan dieksekusi sekarang.
                </span>
              </div>
            )}

            {/* Tabel Sebaran Tujuan */}
            {reviewDistributionList.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-slate-800">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Kelas Baru</th>
                      <th className="py-2.5 px-3 text-center">L</th>
                      <th className="py-2.5 px-3 text-center">P</th>
                      <th className="py-2.5 px-3 text-center">Total</th>
                      <th className="py-2.5 px-3 text-center">Kuota</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {reviewDistributionList.map(row => {
                      const over = row.quota !== undefined && row.total > row.quota;
                      return (
                        <tr key={row.name}>
                          <td className="py-2 px-3 font-bold text-white">{row.name}</td>
                          <td className="py-2 px-3 text-center font-mono text-sky-400">{row.male}</td>
                          <td className="py-2 px-3 text-center font-mono text-pink-400">{row.female}</td>
                          <td className="py-2 px-3 text-center font-black text-emerald-400">{row.total}</td>
                          <td
                            className={`py-2 px-3 text-center font-mono ${
                              over ? 'text-rose-400 font-bold' : 'text-slate-400'
                            }`}
                          >
                            {row.quota ?? '-'}
                            {over ? ' (!)' : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {(draftStats.tinggal > 0 || draftStats.mutasi > 0 || draftStats.keluar > 0) && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 text-xs text-slate-300 flex flex-wrap gap-3">
                {draftStats.tinggal > 0 && (
                  <span>
                    Tinggal Kelas: <strong className="text-amber-300">{draftStats.tinggal}</strong>
                  </span>
                )}
                {draftStats.mutasi > 0 && (
                  <span>
                    Mutasi: <strong className="text-rose-300">{draftStats.mutasi}</strong>
                  </span>
                )}
                {draftStats.keluar > 0 && (
                  <span>
                    Keluar: <strong className="text-rose-300">{draftStats.keluar}</strong>
                  </span>
                )}
              </div>
            )}

            <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-3 text-[11px] text-emerald-200">
              <span>Disarankan unduh cadangan JSON sebelum eksekusi.</span>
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
              Riwayat presensi & nilai kelas lama <strong className="text-emerald-300">tidak akan tertimpa</strong>. Seluruh batch juga dapat dibatalkan (rollback) kapan saja dari tab <strong>Riwayat Promosi</strong>.
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setIsReviewOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Kembali Edit
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleExecuteCommit}
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {isExecuting ? 'Memproses...' : `Eksekusi Sekarang (${draftStats.totalValidDraftCount} Siswa)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Impor Excel/CSV & Paste Daftar Nama Wakakur */}
      <ImportPemetaanModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        eligibleStudents={eligibleStudents}
        allActiveStudents={activeStudents}
        classGroups={classGroups}
        toAcademicYear={toAcademicYear}
        showToast={showToast}
        onApplyDraftEntries={(entries, newClassNames) => {
          // Daftarkan otomatis rombel tujuan baru jika belum ada
          newClassNames.forEach((cls, idx) => {
            const exists = nonArchivedGroups.some(
              g => normalizeClassKey(g.name) === normalizeClassKey(cls.name)
            );
            if (!exists) {
              const detected = detectGradeLevel(cls.name);
              addClassGroup({
                name: cls.name,
                gradeLevel: detected === 'Lainnya' ? '11' : detected,
                specializationLabel: cls.specializationLabel,
                quota: 36,
                academicYear: toAcademicYear,
                isArchived: false,
                sortOrder: nonArchivedGroups.length + idx + 1
              });
            }
          });

          // Gabungkan ke Draft lokal (tanpa menulis siswa ke Firestore)
          setDraft(prev => {
            const next = { ...prev };
            entries.forEach(({ studentId, entry }) => {
              next[studentId] = entry;
            });
            return next;
          });

          showToast(
            `${entries.length} siswa dimasukkan ke Draft${
              newClassNames.length > 0 ? ` (+${newClassNames.length} rombel baru terdaftar)` : ''
            }.`,
            'success'
          );
        }}
      />
    </div>
  );
};
