import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ClassGroup } from '../../types';
import { RenameClassModal } from './RenameClassModal';
import { BulkRenameClassesModal } from './BulkRenameClassesModal';
import { loadRenameHistory } from '../../utils/classRenameHelper';
import {
  Layers,
  Plus,
  Sparkles,
  Search,
  Edit3,
  Trash2,
  Archive,
  ArchiveRestore,
  AlertTriangle,
  CheckCircle2,
  X,
  User,
  Wand2,
  DownloadCloud,
  ArrowRightLeft,
  History
} from 'lucide-react';

type GradeFilter = 'ALL' | '10' | '11' | '12' | 'Lainnya' | 'ARCHIVED';
type PresetPattern = 'roman-letter' | 'number-letter' | 'roman-dash-letter' | 'roman-number';

const normalizeClassKey = (raw: string): string => {
  return (raw || '')
    .toUpperCase()
    .replace(/\bXII\b/g, '12')
    .replace(/\bXI\b/g, '11')
    .replace(/\bX\b/g, '10')
    .replace(/[\s\-_./]+/g, '')
    .trim();
};

const detectGradeLevel = (name: string): ClassGroup['gradeLevel'] => {
  const upper = (name || '').toUpperCase().trim();
  if (/^(XII|12)\b/.test(upper) || /^(XII|12)[\s\-_A-Z0-9]/.test(upper)) return '12';
  if (/^(XI|11)\b/.test(upper) || /^(XI|11)[\s\-_A-Z0-9]/.test(upper)) return '11';
  if (/^(X|10)\b/.test(upper) || /^(X|10)[\s\-_A-Z0-9]/.test(upper)) return '10';
  return 'Lainnya';
};

const toRomanGrade = (g: '10' | '11' | '12'): string => {
  if (g === '10') return 'X';
  if (g === '11') return 'XI';
  return 'XII';
};

const generatePresetNames = (
  grade: '10' | '11' | '12',
  pattern: PresetPattern,
  count: number
): string[] => {
  const safeCount = Math.max(1, Math.min(16, count));
  const roman = toRomanGrade(grade);
  const results: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    const letter = String.fromCharCode(65 + i); // A, B, C, ...
    const num = i + 1;
    if (pattern === 'roman-letter') results.push(`${roman} ${letter}`);
    else if (pattern === 'number-letter') results.push(`${grade} ${letter}`);
    else if (pattern === 'roman-dash-letter') results.push(`${roman}-${letter}`);
    else results.push(`${roman} ${num}`);
  }
  return results;
};

interface CombinedRombelItem {
  key: string;
  id?: string;
  name: string;
  gradeLevel: NonNullable<ClassGroup['gradeLevel']>;
  specializationLabel?: string;
  homeroomTeacher?: string;
  academicYear?: string;
  quota: number;
  isArchived: boolean;
  isRegistered: boolean;
  total: number;
  male: number;
  female: number;
  raw?: ClassGroup;
}

export const MasterRombelTab: React.FC = () => {
  const {
    students,
    classGroups,
    activeAcademicYear,
    addClassGroup,
    addClassGroupsBulk,
    updateClassGroup,
    deleteClassGroup,
    showToast
  } = useApp();

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('ALL');

  // Modal Tambah / Edit Manual
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ClassGroup | null>(null);
  const [formName, setFormName] = useState('');
  const [formGrade, setFormGrade] = useState<NonNullable<ClassGroup['gradeLevel']>>('11');
  const [formSpec, setFormSpec] = useState('');
  const [formQuota, setFormQuota] = useState<number>(36);
  const [formTeacher, setFormTeacher] = useState('');
  const [formYear, setFormYear] = useState('');
  const [allowDuplicateOverride, setAllowDuplicateOverride] = useState(false);

  // Modal Preset Rekomendasi
  const [isPresetOpen, setIsPresetOpen] = useState(false);
  const [presetGrade, setPresetGrade] = useState<'10' | '11' | '12'>('11');
  const [presetPattern, setPresetPattern] = useState<PresetPattern>('roman-letter');
  const [presetCount, setPresetCount] = useState<number>(4);
  const [presetQuota, setPresetQuota] = useState<number>(36);
  const [presetYear, setPresetYear] = useState('');

  // Modal Konfirmasi Hapus
  const [deletingItem, setDeletingItem] = useState<CombinedRombelItem | null>(null);

  // Modal Ganti Nama Kelas Lintas Modul
  const [renameTarget, setRenameTarget] = useState<{ oldName: string; suggestedNewName?: string } | null>(null);

  // Modal Rapikan Banyak Kelas Sekaligus & Riwayat Undo
  const [isBulkRenameOpen, setIsBulkRenameOpen] = useState(false);
  const [renameHistoryCount, setRenameHistoryCount] = useState<number>(() => loadRenameHistory().length);

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  // Gabungkan Master Rombel tersimpan dengan kelas yang terdeteksi dari siswa aktif
  const allRombels = useMemo<CombinedRombelItem[]>(() => {
    const map = new Map<string, CombinedRombelItem>();

    classGroups.forEach(g => {
      const key = g.name.trim().toLowerCase();
      map.set(key, {
        key,
        id: g.id,
        name: g.name,
        gradeLevel: g.gradeLevel || detectGradeLevel(g.name) || 'Lainnya',
        specializationLabel: g.specializationLabel,
        homeroomTeacher: g.homeroomTeacher,
        academicYear: g.academicYear,
        quota: g.quota || 36,
        isArchived: Boolean(g.isArchived),
        isRegistered: true,
        total: 0,
        male: 0,
        female: 0,
        raw: g
      });
    });

    activeStudents.forEach(s => {
      const cls = (s.class || '').trim();
      if (!cls) return;
      const key = cls.toLowerCase();
      const existing = map.get(key) || {
        key,
        name: cls,
        gradeLevel: detectGradeLevel(cls) || 'Lainnya',
        quota: 36,
        isArchived: false,
        isRegistered: false,
        total: 0,
        male: 0,
        female: 0
      };
      existing.total += 1;
      if (s.gender === 'P') existing.female += 1;
      else existing.male += 1;
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { numeric: true })
    );
  }, [classGroups, activeStudents]);

  const unregisteredItems = useMemo(
    () => allRombels.filter(item => !item.isRegistered),
    [allRombels]
  );

  const gradeCounts = useMemo(() => {
    const counts = { all: 0, '10': 0, '11': 0, '12': 0, Lainnya: 0, archived: 0 };
    allRombels.forEach(r => {
      if (r.isArchived) {
        counts.archived += 1;
      } else {
        counts.all += 1;
        counts[r.gradeLevel] += 1;
      }
    });
    return counts;
  }, [allRombels]);

  const filteredRombels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRombels.filter(r => {
      if (gradeFilter === 'ARCHIVED') {
        if (!r.isArchived) return false;
      } else {
        if (r.isArchived) return false;
        if (gradeFilter !== 'ALL' && r.gradeLevel !== gradeFilter) return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.specializationLabel || '').toLowerCase().includes(q) ||
        (r.homeroomTeacher || '').toLowerCase().includes(q)
      );
    });
  }, [allRombels, gradeFilter, search]);

  // Deteksi kemiripan nama anti-duplikat saat tambah/edit manual
  const duplicateWarning = useMemo(() => {
    const trimmed = formName.trim();
    if (!trimmed) return null;
    const normInput = normalizeClassKey(trimmed);
    const exactMatch = classGroups.find(
      g => g.id !== editingGroup?.id && g.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exactMatch) {
      return { type: 'exact' as const, name: exactMatch.name };
    }
    const similarMatch = classGroups.find(
      g => g.id !== editingGroup?.id && normalizeClassKey(g.name) === normInput
    );
    if (similarMatch) {
      return { type: 'similar' as const, name: similarMatch.name };
    }
    return null;
  }, [formName, classGroups, editingGroup]);

  // Preview nama rombel dari generator preset
  const presetPreview = useMemo(() => {
    const names = generatePresetNames(presetGrade, presetPattern, presetCount);
    const existingKeys = new Set(classGroups.map(g => normalizeClassKey(g.name)));
    return names.map(name => ({
      name,
      exists: existingKeys.has(normalizeClassKey(name))
    }));
  }, [presetGrade, presetPattern, presetCount, classGroups]);

  const openAddManual = () => {
    setEditingGroup(null);
    setFormName('');
    setFormGrade('11');
    setFormSpec('');
    setFormQuota(36);
    setFormTeacher('');
    setFormYear(activeAcademicYear?.name || '');
    setAllowDuplicateOverride(false);
    setIsFormOpen(true);
  };

  const openEditRombel = (item: CombinedRombelItem) => {
    setEditingGroup(item.raw || null);
    setFormName(item.name);
    setFormGrade(item.gradeLevel);
    setFormSpec(item.specializationLabel || '');
    setFormQuota(item.quota || 36);
    setFormTeacher(item.homeroomTeacher || '');
    setFormYear(item.academicYear || activeAcademicYear?.name || '');
    setAllowDuplicateOverride(false);
    setIsFormOpen(true);
  };

  const openPresetModal = () => {
    const prevGradeCount = Math.max(
      1,
      allRombels.filter(r => !r.isArchived && r.gradeLevel === '10').length || 4
    );
    setPresetGrade('11');
    setPresetPattern('roman-letter');
    setPresetCount(Math.min(16, prevGradeCount));
    setPresetQuota(36);
    setPresetYear(activeAcademicYear?.name || '');
    setIsPresetOpen(true);
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      showToast('Nama rombel wajib diisi.', 'error');
      return;
    }

    // Jika sedang mengedit rombel yang sudah terdaftar dan namanya berubah,
    // simpan metadata lalu arahkan ke modal Ganti Nama Kelas aman (dengan pratinjau & merge guard).
    if (editingGroup && cleanName !== editingGroup.name) {
      updateClassGroup(editingGroup.id, {
        name: editingGroup.name,
        gradeLevel: formGrade,
        specializationLabel: formSpec,
        quota: formQuota,
        homeroomTeacher: formTeacher,
        academicYear: formYear
      });
      const oldName = editingGroup.name;
      setIsFormOpen(false);
      setEditingGroup(null);
      setRenameTarget({ oldName, suggestedNewName: cleanName });
      return;
    }

    if (duplicateWarning?.type === 'exact') {
      showToast(`Rombel "${duplicateWarning.name}" sudah terdaftar. Gunakan nama lain.`, 'error');
      return;
    }
    if (duplicateWarning?.type === 'similar' && !allowDuplicateOverride) {
      showToast(`Nama mirip dengan "${duplicateWarning.name}". Centang konfirmasi jika tetap ingin menyimpan.`, 'warning');
      return;
    }

    if (editingGroup) {
      updateClassGroup(editingGroup.id, {
        name: cleanName,
        gradeLevel: formGrade,
        specializationLabel: formSpec,
        quota: formQuota,
        homeroomTeacher: formTeacher,
        academicYear: formYear
      });
    } else {
      addClassGroup({
        name: cleanName,
        gradeLevel: formGrade,
        specializationLabel: formSpec,
        quota: formQuota,
        homeroomTeacher: formTeacher,
        academicYear: formYear,
        isArchived: false
      });
    }
    setIsFormOpen(false);
    setEditingGroup(null);
  };

  const handleApplyPreset = () => {
    const toCreate = presetPreview
      .filter(p => !p.exists)
      .map((p, idx) => ({
        name: p.name,
        gradeLevel: presetGrade,
        quota: presetQuota,
        academicYear: presetYear || activeAcademicYear?.name || undefined,
        isArchived: false,
        sortOrder: idx + 1
      }));

    if (toCreate.length === 0) {
      showToast('Semua rombel pada pola tersebut sudah terdaftar.', 'info');
      return;
    }

    addClassGroupsBulk(toCreate);
    setIsPresetOpen(false);
  };

  const handleSyncUnregistered = () => {
    if (unregisteredItems.length === 0) return;
    addClassGroupsBulk(
      unregisteredItems.map((item, idx) => ({
        name: item.name,
        gradeLevel: item.gradeLevel,
        quota: Math.max(36, item.total),
        academicYear: activeAcademicYear?.name || undefined,
        isArchived: false,
        sortOrder: idx + 1
      }))
    );
  };

  const handleToggleArchive = (item: CombinedRombelItem) => {
    if (!item.raw) return;
    updateClassGroup(item.raw.id, { isArchived: !item.isArchived });
  };

  const handleConfirmDelete = () => {
    if (!deletingItem?.raw) return;
    deleteClassGroup(deletingItem.raw.id);
    setDeletingItem(null);
  };

  return (
    <div className="space-y-5">
      {/* Banner Sinkronisasi Kelas Otomatis */}
      {unregisteredItems.length > 0 && (
        <div className="bg-gradient-to-r from-sky-950/40 via-slate-900 to-slate-900 border border-sky-500/30 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
              <DownloadCloud className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-white">
                {unregisteredItems.length} kelas aktif dari data siswa belum didaftarkan
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Daftarkan otomatis agar Anda bisa mengatur kuota, wali kelas, dan label peminatan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSyncUnregistered}
            className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>Daftarkan Semua ({unregisteredItems.length})</span>
          </button>
        </div>
      )}

      {/* Toolbar Aksi & Filter */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari rombel, peminatan, atau wali kelas..."
              className="w-full bg-slate-950 border border-slate-800 pl-10 pr-4 py-2 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsBulkRenameOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-sky-400" />
              <span>Rapikan Massal{renameHistoryCount > 0 ? ` (${renameHistoryCount})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={openPresetModal}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Generator Rekomendasi</span>
            </button>
            <button
              type="button"
              onClick={openAddManual}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Rombel Manual</span>
            </button>
          </div>
        </div>

        {/* Filter Tingkat */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-t border-slate-800/70 pt-3 scrollbar-thin">
          {(
            [
              { id: 'ALL', label: `Semua (${gradeCounts.all})` },
              { id: '10', label: `Kelas 10 (${gradeCounts['10']})` },
              { id: '11', label: `Kelas 11 (${gradeCounts['11']})` },
              { id: '12', label: `Kelas 12 (${gradeCounts['12']})` },
              { id: 'Lainnya', label: `Lainnya (${gradeCounts.Lainnya})` },
              { id: 'ARCHIVED', label: `Arsip (${gradeCounts.archived})` }
            ] as Array<{ id: GradeFilter; label: string }>
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGradeFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                gradeFilter === tab.id
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid Kartu Master Rombel */}
      {filteredRombels.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl py-14 px-6 text-center space-y-3">
          <Layers className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">Tidak ada rombel pada filter ini</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Tambahkan kelas secara manual sesuai SK sekolah, atau gunakan Generator Rekomendasi untuk membuat beberapa rombel sekaligus.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRombels.map(item => {
            const pct = Math.min(100, Math.round((item.total / Math.max(1, item.quota)) * 100));
            const isOver = item.total > item.quota;
            const isNear = !isOver && pct >= 90;

            return (
              <div
                key={item.key}
                className={`bg-slate-900 border rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all ${
                  item.isArchived
                    ? 'border-slate-800 opacity-70'
                    : isOver
                    ? 'border-rose-500/40 hover:border-rose-500/60'
                    : 'border-slate-800 hover:border-emerald-500/40'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-lg font-black text-white truncate">{item.name}</h4>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                          {item.gradeLevel === 'Lainnya' ? 'Umum' : `Kls ${item.gradeLevel}`}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-300/90 mt-0.5 truncate">
                        {item.specializationLabel || 'Belum ada label peminatan'}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                        item.isArchived
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                          : item.isRegistered
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-sky-500/10 text-sky-300 border-sky-500/25'
                      }`}
                    >
                      {item.isArchived ? 'Arsip' : item.isRegistered ? 'Master' : 'Otomatis'}
                    </span>
                  </div>

                  {item.homeroomTeacher && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate">Wali: {item.homeroomTeacher}</span>
                    </div>
                  )}

                  {/* Kapasitas Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">
                        {item.total} <span className="text-slate-500 font-medium">/ {item.quota} siswa</span>
                      </span>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          isOver ? 'text-rose-400' : isNear ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {isOver ? `+${item.total - item.quota} lebih` : `${pct}%`}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOver ? 'bg-rose-500' : isNear ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer Kartu */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold">
                    <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      L: {item.male}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-pink-500/10 text-pink-400 border border-pink-500/20">
                      P: {item.female}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setRenameTarget({ oldName: item.name })}
                      className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/25 transition-colors cursor-pointer"
                      title="Ganti / Rapikan Nama Kelas (Sinkron Semua Modul)"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditRombel(item)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
                      title={item.isRegistered ? 'Edit Rombel' : 'Daftarkan & Edit'}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {item.isRegistered && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(item)}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
                          title={item.isArchived ? 'Pulihkan dari Arsip' : 'Arsipkan Rombel'}
                        >
                          {item.isArchived ? (
                            <ArchiveRestore className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Archive className="w-3.5 h-3.5 text-amber-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500 text-rose-400 hover:text-white border border-rose-500/20 transition-colors cursor-pointer"
                          title="Hapus dari Master Rombel"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Rombel Manual */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <span>{editingGroup ? 'Edit Master Rombel' : 'Tambah Rombel Manual'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nama Rombel / Kelas *
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFormName(v);
                    setAllowDuplicateOverride(false);
                    if (!editingGroup) {
                      const detected = detectGradeLevel(v);
                      if (detected && detected !== 'Lainnya') setFormGrade(detected);
                    }
                  }}
                  placeholder="Contoh: XI A, 11 A, XI-A, atau XI Saintek 1"
                  maxLength={50}
                  required
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-bold rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  {editingGroup
                    ? 'Jika nama diubah, sistem akan membuka pratinjau sinkronisasi otomatis ke Data Siswa, Presensi, Jurnal, Nilai, dan Jadwal.'
                    : 'Format bebas sesuai SK sekolah Anda (Romawi, angka, atau tambah nama jurusan).'}
                </p>

                {duplicateWarning && (
                  <div
                    className={`mt-2 p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                      duplicateWarning.type === 'exact'
                        ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                        : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p>
                        {duplicateWarning.type === 'exact'
                          ? `Rombel "${duplicateWarning.name}" sudah ada di Master Rombel.`
                          : `Nama ini sangat mirip dengan "${duplicateWarning.name}" yang sudah terdaftar. Sebaiknya seragamkan penamaan agar laporan tidak terpecah.`}
                      </p>
                      {duplicateWarning.type === 'similar' && (
                        <label className="flex items-center gap-1.5 cursor-pointer text-amber-200 font-semibold">
                          <input
                            type="checkbox"
                            checked={allowDuplicateOverride}
                            onChange={(e) => setAllowDuplicateOverride(e.target.checked)}
                            className="rounded accent-amber-500"
                          />
                          <span>Saya paham, tetap simpan nama ini</span>
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tingkat</label>
                  <select
                    value={formGrade}
                    onChange={(e) => setFormGrade(e.target.value as NonNullable<ClassGroup['gradeLevel']>)}
                    className="w-full bg-slate-950 border border-slate-800 text-white text-xs rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="10">Kelas 10 (Fase E)</option>
                    <option value="11">Kelas 11 (Fase F)</option>
                    <option value="12">Kelas 12 (Fase F)</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Kuota Siswa</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={formQuota}
                    onChange={(e) => setFormQuota(Number(e.target.value) || 36)}
                    className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-mono rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Label Peminatan / Paket Pilihan (Opsional)
                </label>
                <input
                  type="text"
                  value={formSpec}
                  onChange={(e) => setFormSpec(e.target.value)}
                  placeholder="Contoh: Saintek (Biologi, Kimia, Matematika Lanjut)"
                  maxLength={120}
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Wali Kelas (Opsional)</label>
                  <input
                    type="text"
                    value={formTeacher}
                    onChange={(e) => setFormTeacher(e.target.value)}
                    placeholder="Nama Wali Kelas"
                    maxLength={150}
                    className="w-full bg-slate-950 border border-slate-800 text-white text-xs rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tahun Ajaran</label>
                  <input
                    type="text"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    placeholder="Contoh: 2026/2027"
                    maxLength={50}
                    className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-mono rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={duplicateWarning?.type === 'exact'}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingGroup ? 'Simpan Perubahan' : 'Simpan Rombel'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Generator Preset Rekomendasi */}
      {isPresetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Generator Rombel Rekomendasi</h3>
                  <p className="text-[11px] text-slate-400">Buat seri kelas otomatis dalam 1 klik</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPresetOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Tingkat Kelas</label>
                <select
                  value={presetGrade}
                  onChange={(e) => setPresetGrade(e.target.value as '10' | '11' | '12')}
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                >
                  <option value="10">Kelas 10 (X)</option>
                  <option value="11">Kelas 11 (XI)</option>
                  <option value="12">Kelas 12 (XII)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Format Penamaan</label>
                <select
                  value={presetPattern}
                  onChange={(e) => setPresetPattern(e.target.value as PresetPattern)}
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                >
                  <option value="roman-letter">Romawi + Huruf (mis. XI A, XI B)</option>
                  <option value="number-letter">Angka + Huruf (mis. 11 A, 11 B)</option>
                  <option value="roman-dash-letter">Romawi + Strip (mis. XI-A, XI-B)</option>
                  <option value="roman-number">Romawi + Angka (mis. XI 1, XI 2)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Jumlah Rombel (1–16)</label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={presetCount}
                  onChange={(e) => setPresetCount(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-mono rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Kuota Default / Rombel</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={presetQuota}
                  onChange={(e) => setPresetQuota(Math.max(1, Math.min(200, Number(e.target.value) || 36)))}
                  className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-mono rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Tahun Ajaran Target (Opsional)</label>
              <input
                type="text"
                value={presetYear}
                onChange={(e) => setPresetYear(e.target.value)}
                placeholder="Contoh: 2026/2027"
                maxLength={50}
                className="w-full bg-slate-950 border border-slate-800 text-white text-xs font-mono rounded-xl p-2.5 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Pratinjau Chips */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-300 uppercase">Pratinjau Rombel</span>
                <span className="text-emerald-400 font-semibold">
                  {presetPreview.filter(p => !p.exists).length} baru akan dibuat
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {presetPreview.map(p => (
                  <span
                    key={p.name}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                      p.exists
                        ? 'bg-slate-800/70 text-slate-500 border-slate-700 line-through'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                    title={p.exists ? 'Sudah ada — akan dilewati' : 'Akan dibuat'}
                  >
                    {p.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsPresetOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPreset}
                disabled={presetPreview.every(p => p.exists)}
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Wand2 className="w-4 h-4" />
                <span>Buat {presetPreview.filter(p => !p.exists).length} Rombel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Rombel */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Hapus Master Rombel?</h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Hapus <strong className="text-white">{deletingItem.name}</strong> dari Master Rombel?
                  {deletingItem.total > 0 && (
                    <span className="block text-amber-300 mt-1.5 font-semibold">
                      Catatan: Data {deletingItem.total} siswa aktif dan riwayat presensi mereka tidak akan terhapus.
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ganti / Rapikan Nama Kelas Lintas Modul */}
      <RenameClassModal
        isOpen={Boolean(renameTarget)}
        oldClassName={renameTarget?.oldName || ''}
        suggestedNewName={renameTarget?.suggestedNewName}
        onClose={() => setRenameTarget(null)}
        onSuccess={() => setRenameHistoryCount(loadRenameHistory().length)}
      />

      {/* Modal Rapikan Banyak Kelas Sekaligus & Riwayat Undo */}
      <BulkRenameClassesModal
        isOpen={isBulkRenameOpen}
        onClose={() => setIsBulkRenameOpen(false)}
        onHistoryCountChange={setRenameHistoryCount}
      />
    </div>
  );
};
