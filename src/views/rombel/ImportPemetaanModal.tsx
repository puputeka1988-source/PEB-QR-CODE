import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { ClassGroup, PromotionDecisionAction, Student } from '../../types';
import { normalizeClassKey } from './rombelUtils';
import { DraftDecisionEntry } from './PemetaanTrackPanel';
import {
  FileSpreadsheet,
  Upload,
  ClipboardPaste,
  Download,
  CheckCircle2,
  AlertTriangle,
  X,
  Users
} from 'lucide-react';

type ImportSourceTab = 'file' | 'paste';
type MatchStatus = 'matched-nisn' | 'matched-name' | 'ambiguous' | 'not-found' | 'missing-target';

interface ParsedRow {
  rowNum: number;
  rawNisn: string;
  rawName: string;
  rawTarget: string;
  rawAction: string;
  rawSpec: string;
}

interface MatchedRow extends ParsedRow {
  status: MatchStatus;
  student?: Student;
  action: PromotionDecisionAction;
  resolvedTarget: string;
  isNewClassGroup: boolean;
}

interface ImportPemetaanModalProps {
  isOpen: boolean;
  onClose: () => void;
  eligibleStudents: Student[];
  allActiveStudents: Student[];
  classGroups: ClassGroup[];
  toAcademicYear: string;
  onApplyDraftEntries: (
    entries: Array<{ studentId: string; entry: DraftDecisionEntry }>,
    newClassNames: Array<{ name: string; specializationLabel?: string }>
  ) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const normalizeName = (val: string): string =>
  (val || '').toLowerCase().replace(/\s+/g, ' ').trim();

const normalizeNisn = (val: string): string =>
  (val || '').replace(/\s+/g, '').replace(/^'+/, '').trim();

const parseActionFromText = (raw: string): PromotionDecisionAction => {
  const s = (raw || '').toLowerCase().trim();
  if (s.includes('tinggal') || s.includes('ulang')) return 'tinggal';
  if (s.includes('mutasi') || s.includes('pindah keluar')) return 'mutasi';
  if (s.includes('keluar') || s.includes('do')) return 'keluar';
  if (s.includes('lulus')) return 'lulus';
  return 'naik';
};

export const ImportPemetaanModal: React.FC<ImportPemetaanModalProps> = ({
  isOpen,
  onClose,
  eligibleStudents,
  allActiveStudents,
  classGroups,
  toAcademicYear,
  onApplyDraftEntries,
  showToast
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceTab, setSourceTab] = useState<ImportSourceTab>('file');
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [pasteDefaultTarget, setPasteDefaultTarget] = useState('');
  const [autoRegisterNewGroups, setAutoRegisterNewGroups] = useState(true);
  const [searchAllGrades, setSearchAllGrades] = useState(false);

  const nonArchivedGroups = useMemo(
    () =>
      classGroups
        .filter(g => !g.isArchived)
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true })),
    [classGroups]
  );

  // Gunakan pemetaan normalisasi nama kelas yang sudah terdaftar
  const existingClassByKey = useMemo(() => {
    const map = new Map<string, ClassGroup>();
    nonArchivedGroups.forEach(g => map.set(normalizeClassKey(g.name), g));
    return map;
  }, [nonArchivedGroups]);

  const studentPool = useMemo(
    () => (searchAllGrades ? allActiveStudents : eligibleStudents),
    [searchAllGrades, allActiveStudents, eligibleStudents]
  );

  const studentsByNisn = useMemo(() => {
    const map = new Map<string, Student>();
    studentPool.forEach(s => {
      const key = normalizeNisn(s.nisn);
      if (key) map.set(key, s);
    });
    return map;
  }, [studentPool]);

  const studentsByName = useMemo(() => {
    const map = new Map<string, Student[]>();
    studentPool.forEach(s => {
      const key = normalizeName(s.name);
      if (!key) return;
      const arr = map.get(key) || [];
      arr.push(s);
      map.set(key, arr);
    });
    return map;
  }, [studentPool]);

  // Parsing teks tempel secara langsung saat user mengetik/tempel
  const parsedFromPaste = useMemo<ParsedRow[]>(() => {
    if (!pasteText.trim()) return [];
    const lines = pasteText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    return lines.map((line, idx) => {
      // Deteksi delimiter tab / titik koma / koma
      const hasTab = line.includes('\t');
      const hasSemi = line.includes(';');
      const parts = hasTab
        ? line.split('\t').map(p => p.trim())
        : hasSemi
          ? line.split(';').map(p => p.trim())
          : line.includes(',')
            ? line.split(',').map(p => p.trim())
            : [line];

      // Jika 1 kolom: anggap daftar nama atau NISN untuk kelas default
      if (parts.length === 1) {
        const val = parts[0];
        const looksLikeNisn = /^\d{6,}$/.test(val.replace(/\s+/g, ''));
        return {
          rowNum: idx + 1,
          rawNisn: looksLikeNisn ? val : '',
          rawName: looksLikeNisn ? '' : val,
          rawTarget: pasteDefaultTarget.trim(),
          rawAction: 'naik',
          rawSpec: ''
        };
      }

      // Jika 2 kolom: bisa (NISN, Kelas Baru) atau (Nama, Kelas Baru) atau (NISN, Nama)
      if (parts.length === 2) {
        const [a, b] = parts;
        const aIsNisn = /^\d{6,}$/.test(a.replace(/\s+/g, ''));
        const bLooksLikeClass = /^(X|XI|XII|10|11|12)\b/i.test(b) || existingClassByKey.has(normalizeClassKey(b));
        if (bLooksLikeClass) {
          return {
            rowNum: idx + 1,
            rawNisn: aIsNisn ? a : '',
            rawName: aIsNisn ? '' : a,
            rawTarget: b,
            rawAction: 'naik',
            rawSpec: ''
          };
        }
        return {
          rowNum: idx + 1,
          rawNisn: aIsNisn ? a : '',
          rawName: aIsNisn ? b : a,
          rawTarget: pasteDefaultTarget.trim(),
          rawAction: 'naik',
          rawSpec: ''
        };
      }

      // 3+ kolom: NISN | Nama | Kelas Baru | (Status/Peminatan opsional)
      return {
        rowNum: idx + 1,
        rawNisn: parts[0] || '',
        rawName: parts[1] || '',
        rawTarget: parts[2] || pasteDefaultTarget.trim(),
        rawAction: parts[3] || 'naik',
        rawSpec: parts[4] || ''
      };
    });
  }, [pasteText, pasteDefaultTarget, existingClassByKey]);

  const activeRows = sourceTab === 'file' ? parsedRows : parsedFromPaste;

  // Cocokkan setiap baris dengan data siswa
  const matchedRows = useMemo<MatchedRow[]>(() => {
    return activeRows.map(row => {
      const action = parseActionFromText(row.rawAction);
      const nisnKey = normalizeNisn(row.rawNisn);
      const nameKey = normalizeName(row.rawName);

      let student: Student | undefined;
      let status: MatchStatus = 'not-found';

      if (nisnKey && studentsByNisn.has(nisnKey)) {
        student = studentsByNisn.get(nisnKey);
        status = 'matched-nisn';
      } else if (nameKey && studentsByName.has(nameKey)) {
        const list = studentsByName.get(nameKey)!;
        if (list.length === 1) {
          student = list[0];
          status = 'matched-name';
        } else {
          status = 'ambiguous';
        }
      }

      const rawTarget = (row.rawTarget || '').trim();
      const matchedGroup = rawTarget ? existingClassByKey.get(normalizeClassKey(rawTarget)) : undefined;
      const resolvedTarget = action === 'naik' ? (matchedGroup?.name || rawTarget) : (student?.class || rawTarget);

      if ((status === 'matched-nisn' || status === 'matched-name') && action === 'naik' && !resolvedTarget) {
        status = 'missing-target';
      }

      return {
        ...row,
        status,
        student,
        action,
        resolvedTarget,
        isNewClassGroup: Boolean(action === 'naik' && resolvedTarget && !matchedGroup)
      };
    });
  }, [activeRows, studentsByNisn, studentsByName, existingClassByKey]);

  const summary = useMemo(() => {
    const valid = matchedRows.filter(r => r.status === 'matched-nisn' || r.status === 'matched-name');
    const notFound = matchedRows.filter(r => r.status === 'not-found').length;
    const ambiguous = matchedRows.filter(r => r.status === 'ambiguous').length;
    const missingTarget = matchedRows.filter(r => r.status === 'missing-target').length;

    const newClassesMap = new Map<string, { name: string; specializationLabel?: string }>();
    valid.forEach(r => {
      if (r.isNewClassGroup && r.resolvedTarget) {
        const key = normalizeClassKey(r.resolvedTarget);
        if (!newClassesMap.has(key)) {
          newClassesMap.set(key, {
            name: r.resolvedTarget,
            specializationLabel: r.rawSpec.trim() || undefined
          });
        }
      }
    });

    return {
      total: matchedRows.length,
      valid,
      validCount: valid.length,
      notFound,
      ambiguous,
      missingTarget,
      newClasses: Array.from(newClassesMap.values())
    };
  }, [matchedRows]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

        if (!json || json.length === 0) {
          showToast('File kosong atau tidak memiliki baris data.', 'warning');
          setParsedRows([]);
          return;
        }

        const findValue = (obj: Record<string, unknown>, candidates: string[]): string => {
          const keys = Object.keys(obj);
          for (const candidate of candidates) {
            const found = keys.find(k => k.toLowerCase().trim().includes(candidate));
            if (found && obj[found] !== undefined && obj[found] !== null) {
              return String(obj[found]).trim();
            }
          }
          return '';
        };

        const rows: ParsedRow[] = json
          .map((obj, idx) => ({
            rowNum: idx + 2,
            rawNisn: findValue(obj, ['nisn', 'nis']),
            rawName: findValue(obj, ['nama', 'student', 'siswa']),
            rawTarget: findValue(obj, ['kelas baru', 'kelas tujuan', 'rombel baru', 'rombel tujuan', 'tujuan', 'rombel', 'kelas']),
            rawAction: findValue(obj, ['status', 'aksi', 'keputusan', 'keterangan']),
            rawSpec: findValue(obj, ['peminatan', 'jurusan', 'paket', 'mapel'])
          }))
          .filter(r => r.rawNisn || r.rawName);

        setParsedRows(rows);
        showToast(`${rows.length} baris berhasil dibaca dari "${file.name}".`, 'success');
      } catch {
        showToast('Gagal membaca file. Pastikan formatnya .xlsx, .xls, atau .csv.', 'error');
        setParsedRows([]);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadTemplate = () => {
    const templateRows = eligibleStudents.map(s => ({
      NISN: s.nisn || '',
      'Nama Siswa': s.name,
      'Kelas Lama': s.class || '',
      'Kelas Baru': '',
      Peminatan: '',
      Keterangan: 'Naik'
    }));

    const finalRows =
      templateRows.length > 0
        ? templateRows
        : [
            {
              NISN: '0091234567',
              'Nama Siswa': 'Contoh Siswa',
              'Kelas Lama': 'X-1',
              'Kelas Baru': 'XI A',
              Peminatan: 'Matematika & Fisika',
              Keterangan: 'Naik'
            }
          ];

    const ws = XLSX.utils.json_to_sheet(finalRows);
    ws['!cols'] = [
      { wch: 15 },
      { wch: 30 },
      { wch: 14 },
      { wch: 16 },
      { wch: 24 },
      { wch: 14 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pemetaan Wakakur');
    XLSX.writeFile(wb, `Template_Pemetaan_Kelas_${toAcademicYear.replace('/', '-')}.xlsx`);
    showToast('Template Excel pemetaan berhasil diunduh.', 'success');
  };

  const handleApply = () => {
    if (summary.validCount === 0) {
      showToast('Tidak ada baris siswa yang valid untuk dimasukkan ke Draft.', 'warning');
      return;
    }

    const entries = summary.valid.map(r => {
      const existingGrp = existingClassByKey.get(normalizeClassKey(r.resolvedTarget));
      return {
        studentId: r.student!.id,
        entry: {
          action: r.action,
          toClass: r.action === 'naik' ? r.resolvedTarget : r.student!.class,
          specializationLabel: r.rawSpec.trim() || existingGrp?.specializationLabel || undefined
        }
      };
    });

    const newClasses = autoRegisterNewGroups
      ? summary.newClasses.map(c => ({
          name: c.name,
          specializationLabel: c.specializationLabel
        }))
      : [];

    onApplyDraftEntries(entries, newClasses);
    setParsedRows([]);
    setFileName('');
    setPasteText('');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto scrollbar-thin">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <span>Impor Pemetaan Wakakur (Ke Mode Draft)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Masukkan daftar pembagian kelas dari Excel/CSV atau salin-tempel daftar nama. Data hanya masuk ke <strong>Draft</strong> dan belum mengubah data siswa asli.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Switcher Tab */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-slate-950 border border-slate-800 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setSourceTab('file')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                sourceTab === 'file' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('paste')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                sourceTab === 'paste' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Tempel Daftar Nama</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Template Excel</span>
          </button>
        </div>

        {/* Opsi Pencocokan */}
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded-2xl px-3.5 py-2.5">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRegisterNewGroups}
              onChange={(e) => setAutoRegisterNewGroups(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <span>Daftarkan otomatis nama rombel baru ke Master Rombel</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={searchAllGrades}
              onChange={(e) => setSearchAllGrades(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <span>Cocokkan ke seluruh siswa aktif (bukan hanya kelas 10)</span>
          </label>
        </div>

        {/* Panel Input File */}
        {sourceTab === 'file' ? (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-950/50 hover:bg-emerald-950/15 rounded-2xl py-8 px-4 text-center space-y-2 transition-colors cursor-pointer"
            >
              <Upload className="w-7 h-7 text-emerald-400 mx-auto" />
              <div className="text-xs font-bold text-white">
                {fileName ? `File dimuat: ${fileName}` : 'Klik untuk memilih file Excel (.xlsx / .xls) atau CSV'}
              </div>
              <p className="text-[11px] text-slate-400">
                Kolom yang dikenali otomatis: <strong>NISN</strong>, <strong>Nama Siswa</strong>, <strong>Kelas Baru</strong>, <strong>Peminatan</strong> (opsional), <strong>Keterangan</strong> (Naik/Tinggal/Mutasi/Keluar).
              </p>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Kelas Tujuan Default (dipakai bila baris tidak mencantumkan kelas baru)
              </label>
              <input
                type="text"
                list="rombel-import-options"
                value={pasteDefaultTarget}
                onChange={(e) => setPasteDefaultTarget(e.target.value)}
                placeholder="Contoh: XI A"
                maxLength={50}
                className="w-full sm:w-64 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-emerald-300 focus:outline-none"
              />
              <datalist id="rombel-import-options">
                {nonArchivedGroups.map(g => (
                  <option key={g.id} value={g.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Tempel Daftar Nama / NISN (dari Excel, WhatsApp, atau Google Sheets)
              </label>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={6}
                placeholder={`Contoh format 1 (cukup nama / NISN per baris):\nAhmad Fauzi\nSiti Aminah\n\nContoh format 2 (salin dari Excel):\n0091234567\tAhmad Fauzi\tXI A\n0091234568\tSiti Aminah\tXI B`}
                className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-2xl p-3 text-xs font-mono text-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Preview Hasil Pencocokan */}
        {matchedRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {summary.validCount} Cocok & siap masuk Draft
              </span>
              {summary.notFound > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {summary.notFound} Tidak ditemukan
                </span>
              )}
              {summary.ambiguous > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                  {summary.ambiguous} Nama ganda (gunakan NISN)
                </span>
              )}
              {summary.missingTarget > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                  {summary.missingTarget} Belum ada kelas baru
                </span>
              )}
              {autoRegisterNewGroups && summary.newClasses.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold">
                  +{summary.newClasses.length} rombel baru: {summary.newClasses.map(c => c.name).slice(0, 4).join(', ')}
                  {summary.newClasses.length > 4 ? ', ...' : ''}
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 max-h-56 overflow-y-auto scrollbar-thin">
              <table className="w-full text-left text-[11px] text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 w-12">Baris</th>
                    <th className="py-2 px-3">Input</th>
                    <th className="py-2 px-3">Hasil Cocok</th>
                    <th className="py-2 px-3">Tujuan / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {matchedRows.slice(0, 150).map((row, idx) => (
                    <tr key={`${row.rowNum}-${idx}`}>
                      <td className="py-1.5 px-3 font-mono text-slate-500">{row.rowNum}</td>
                      <td className="py-1.5 px-3">
                        <div className="text-slate-200 font-semibold">{row.rawName || row.rawNisn || '-'}</div>
                        {row.rawNisn && row.rawName && (
                          <div className="text-[10px] font-mono text-slate-500">{row.rawNisn}</div>
                        )}
                      </td>
                      <td className="py-1.5 px-3">
                        {row.student ? (
                          <div>
                            <span className="font-bold text-white">{row.student.name}</span>
                            <span className="text-slate-500 ml-1">({row.student.class})</span>
                            <span className="ml-1.5 text-[9px] uppercase font-bold text-emerald-400">
                              {row.status === 'matched-nisn' ? 'NISN' : 'Nama'}
                            </span>
                          </div>
                        ) : row.status === 'ambiguous' ? (
                          <span className="text-amber-300 font-bold">Nama ganda — sertakan NISN</span>
                        ) : (
                          <span className="text-rose-400 font-semibold">Tidak ditemukan</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3">
                        {row.status === 'missing-target' ? (
                          <span className="text-amber-300 font-semibold">Kelas baru kosong</span>
                        ) : row.action === 'naik' ? (
                          <span className="font-bold text-emerald-300">
                            {row.resolvedTarget || '-'}
                            {row.isNewClassGroup && autoRegisterNewGroups && (
                              <span className="ml-1 text-[9px] text-sky-300">(baru)</span>
                            )}
                          </span>
                        ) : (
                          <span className="font-bold text-amber-300 uppercase">{row.action}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {matchedRows.length > 150 && (
                <div className="text-center text-[10px] text-slate-500 py-2 bg-slate-950/60">
                  Menampilkan 150 dari {matchedRows.length} baris. Seluruh baris valid tetap akan diterapkan.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-500" />
            <span>
              Pool pencocokan: <strong>{studentPool.length} siswa aktif</strong> ({searchAllGrades ? 'semua tingkat' : 'tingkat sumber aktif'})
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={summary.validCount === 0}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-40"
            >
              Masukkan ke Draft ({summary.validCount} Siswa)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
