import React, { useEffect, useMemo, useState } from 'react';
import { Columns3, Download, Info, ListOrdered, Printer, RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { AppSettings, Student, DailyGradeItem } from '../../../types';
import { OfficialKopSurat } from '../../../components/print/OfficialKopSurat';
import { OfficialSignatureBlock } from '../../../components/print/OfficialSignatureBlock';
import { formatIndonesianDayAndDate, formatDateDMY } from '../../../utils/formatters';

type ColumnMode = 'filled' | 'all';
type OrientationMode = 'auto' | 'portrait' | 'landscape';
type RowMode = 'students' | 'min30';

const STORAGE_KEYS = {
  columnMode: 'qr_presensi_print_nilai_column_mode',
  orientationMode: 'qr_presensi_print_nilai_orientation',
  rowMode: 'qr_presensi_print_nilai_row_mode'
} as const;

const readStoredValue = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const val = localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
};

const UH_INDICES = [1, 2, 3, 4, 5, 6] as const;

const hasNonEmptyText = (val: unknown): boolean =>
  val !== undefined && val !== null && String(val).trim() !== '';

const formatGradeCell = (val: unknown): string =>
  hasNonEmptyText(val) ? String(val).trim() : '';

interface PenilaianPrintDocumentProps {
  settings: AppSettings;
  selectedClass: string;
  setSelectedClass: (cls: string) => void;
  availableClasses: string[];
  semester: string;
  tahunAjaran: string;
  mapel: string;
  uhMeta: { [key: number]: { date: string; materi: string } };
  ptsDate?: string;
  pasDate?: string;
  tableRows: { rows: Student[]; totalDisplay: number };
  studentGrades: { [studentId: string]: DailyGradeItem };
  weightPercentages: { uh: number; uts: number; uas: number };
  customKotaTandaTangan: string;
  setCustomKotaTandaTangan: (val: string) => void;
  today: string;
  onExportCSV: (options?: {
    activeUhIndices?: number[];
    showUTS?: boolean;
    showUAS?: boolean;
    onlyFilled?: boolean;
  }) => void;
  onPrint: (orientation: 'portrait' | 'landscape') => void;
}

export const PenilaianPrintDocument: React.FC<PenilaianPrintDocumentProps> = ({
  settings,
  selectedClass,
  setSelectedClass,
  availableClasses,
  semester,
  tahunAjaran,
  mapel,
  uhMeta,
  ptsDate,
  pasDate,
  tableRows,
  studentGrades,
  weightPercentages,
  customKotaTandaTangan,
  setCustomKotaTandaTangan,
  today,
  onExportCSV,
  onPrint
}) => {
  const [columnMode, setColumnMode] = useState<ColumnMode>(() =>
    readStoredValue(STORAGE_KEYS.columnMode, ['filled', 'all'] as const, 'filled')
  );
  const [orientationMode, setOrientationMode] = useState<OrientationMode>(() =>
    readStoredValue(STORAGE_KEYS.orientationMode, ['auto', 'portrait', 'landscape'] as const, 'auto')
  );
  const [rowMode, setRowMode] = useState<RowMode>(() =>
    readStoredValue(STORAGE_KEYS.rowMode, ['students', 'min30'] as const, 'students')
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.columnMode, columnMode);
    } catch {
      // ignore storage errors
    }
  }, [columnMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.orientationMode, orientationMode);
    } catch {
      // ignore storage errors
    }
  }, [orientationMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.rowMode, rowMode);
    } catch {
      // ignore storage errors
    }
  }, [rowMode]);

  const dayDate = formatIndonesianDayAndDate(today);
  const signatureDate = `${customKotaTandaTangan || settings.kotaTandaTangan || 'Bula'}, ${dayDate.fullString.split(', ')[1] || today}`;

  // Deteksi kolom yang memiliki tanggal, materi, atau minimal 1 nilai siswa (termasuk nilai 0)
  const {
    filledUhCount,
    activeUhIndices,
    hiddenLabels,
    hiddenUhLabels,
    missingComponents,
    activeLabels,
    showUTS,
    showUAS,
    totalAssessmentCols,
    columnWidths
  } = useMemo(() => {
    const classStudents = tableRows.rows;
    const filledUh: number[] = [];
    const hidden: string[] = [];
    const hiddenUh: string[] = [];
    const activeFilled: string[] = [];

    UH_INDICES.forEach(i => {
      const meta = uhMeta[i];
      const hasDate = hasNonEmptyText(meta?.date);
      const hasMateri = hasNonEmptyText(meta?.materi);
      const gradeKey = `uh${i}` as 'uh1' | 'uh2' | 'uh3' | 'uh4' | 'uh5' | 'uh6';
      const hasScore = classStudents.some(st => hasNonEmptyText(studentGrades[st.id]?.[gradeKey]));

      if (hasDate || hasMateri || hasScore) {
        filledUh.push(i);
        activeFilled.push(`UH ${i}`);
      } else {
        hidden.push(`UH ${i}`);
        hiddenUh.push(`UH ${i}`);
      }
    });

    const utsFilled =
      hasNonEmptyText(ptsDate) ||
      classStudents.some(st => hasNonEmptyText(studentGrades[st.id]?.uts));
    if (utsFilled) {
      activeFilled.push('UTS');
    } else {
      hidden.push('UTS');
    }

    const uasFilled =
      hasNonEmptyText(pasDate) ||
      classStudents.some(st => hasNonEmptyText(studentGrades[st.id]?.uas));
    if (uasFilled) {
      activeFilled.push('UAS');
    } else {
      hidden.push('UAS');
    }

    const resolvedUhIndices = columnMode === 'all' ? [...UH_INDICES] : filledUh;
    const resolvedShowUTS = columnMode === 'all' ? true : utsFilled;
    const resolvedShowUAS = columnMode === 'all' ? true : uasFilled;
    const count = resolvedUhIndices.length + (resolvedShowUTS ? 1 : 0) + (resolvedShowUAS ? 1 : 0);

    // Hitung distribusi lebar kolom proporsional (total selalu 100%)
    const noPct = 4;
    const lpPct = 5;
    const finalPct = 9;
    const perAssessmentPct =
      count === 0
        ? 0
        : count <= 2
          ? 12
          : count <= 4
            ? 10.5
            : count <= 6
              ? 8.5
              : 7;

    const uhPct = perAssessmentPct;
    const examPct = count >= 7 ? 7.5 : perAssessmentPct;
    const usedPct =
      noPct +
      lpPct +
      finalPct +
      resolvedUhIndices.length * uhPct +
      (resolvedShowUTS ? examPct : 0) +
      (resolvedShowUAS ? examPct : 0);
    const namePct = Math.max(24, Number((100 - usedPct).toFixed(2)));

    const missing: string[] = [];
    if (filledUh.length === 0) missing.push('UH');
    if (!utsFilled) missing.push('UTS');
    if (!uasFilled) missing.push('UAS');

    return {
      filledUhCount: filledUh.length,
      activeUhIndices: resolvedUhIndices,
      hiddenLabels: columnMode === 'all' ? [] : hidden,
      hiddenUhLabels: columnMode === 'all' ? [] : hiddenUh,
      missingComponents: columnMode === 'all' ? [] : missing,
      activeLabels: columnMode === 'all' ? ['UH 1–6', 'UTS', 'UAS'] : activeFilled,
      showUTS: resolvedShowUTS,
      showUAS: resolvedShowUAS,
      totalAssessmentCols: count,
      columnWidths: {
        no: `${noPct}%`,
        name: `${namePct}%`,
        lp: `${lpPct}%`,
        uh: `${uhPct}%`,
        exam: `${examPct}%`,
        final: `${finalPct}%`
      }
    };
  }, [tableRows.rows, uhMeta, ptsDate, pasDate, studentGrades, columnMode]);

  const recommendedOrientation: 'portrait' | 'landscape' =
    totalAssessmentCols <= 4 ? 'portrait' : 'landscape';
  const resolvedOrientation: 'portrait' | 'landscape' =
    orientationMode === 'auto' ? recommendedOrientation : orientationMode;

  const displayRowCount =
    rowMode === 'min30'
      ? Math.max(30, tableRows.rows.length)
      : Math.max(1, tableRows.rows.length);

  const hasAnyUh = activeUhIndices.length > 0;
  const headerRowSpan = hasAnyUh ? 3 : 1;

  return (
    <div className="space-y-6">
      {/* Control bar */}
      <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-3xl space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400 font-bold mr-1">Kelas Cetak:</span>
            {availableClasses.map(cls => (
              <button
                key={cls}
                type="button"
                onClick={() => setSelectedClass(cls)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  selectedClass === cls
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                Kelas {cls}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Kota TTD */}
            <div className="flex items-center gap-2 bg-slate-950 px-3 py-2 rounded-2xl border border-slate-800">
              <span className="text-xs text-slate-400 font-semibold">Kota TTD:</span>
              <input
                type="text"
                value={customKotaTandaTangan}
                onChange={(e) => setCustomKotaTandaTangan(e.target.value)}
                placeholder="Bula"
                className="bg-transparent text-emerald-400 font-bold text-xs w-24 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                onExportCSV({
                  activeUhIndices,
                  showUTS,
                  showUAS,
                  onlyFilled: columnMode === 'filled'
                })
              }
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs px-4 py-2.5 rounded-2xl border border-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Download className="w-4 h-4 text-sky-400" />
              <span>{columnMode === 'filled' ? 'Unduh CSV (Aktif)' : 'Unduh CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => onPrint(resolvedOrientation)}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs px-5 py-2.5 rounded-2xl flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 stroke-[2.5]" />
              <span>Cetak / Cetak PDF</span>
            </button>
          </div>
        </div>

        {/* Kontrol Tata Letak Cetak Hemat Kertas */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-800">
          {/* Mode Kolom */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-2xl p-1">
            <span className="text-[11px] font-bold text-slate-400 pl-2 pr-1 flex items-center gap-1">
              <Columns3 className="w-3.5 h-3.5" />
              <span>Kolom:</span>
            </span>
            <button
              type="button"
              onClick={() => setColumnMode('filled')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                columnMode === 'filled'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Hanya Terisi
            </button>
            <button
              type="button"
              onClick={() => setColumnMode('all')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                columnMode === 'all'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Semua Kolom
            </button>
          </div>

          {/* Orientasi Kertas */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-2xl p-1">
            <span className="text-[11px] font-bold text-slate-400 pl-2 pr-1">Kertas:</span>
            <button
              type="button"
              onClick={() => setOrientationMode('auto')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                orientationMode === 'auto'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Otomatis ({recommendedOrientation === 'portrait' ? 'Portrait' : 'Landscape'})
            </button>
            <button
              type="button"
              onClick={() => setOrientationMode('portrait')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                orientationMode === 'portrait'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <RectangleVertical className="w-3 h-3" />
              <span>Portrait</span>
            </button>
            <button
              type="button"
              onClick={() => setOrientationMode('landscape')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                orientationMode === 'landscape'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <RectangleHorizontal className="w-3 h-3" />
              <span>Landscape</span>
            </button>
          </div>

          {/* Jumlah Baris */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-2xl p-1">
            <span className="text-[11px] font-bold text-slate-400 pl-2 pr-1 flex items-center gap-1">
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Baris:</span>
            </span>
            <button
              type="button"
              onClick={() => setRowMode('students')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                rowMode === 'students'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Sesuai Siswa ({tableRows.rows.length})
            </button>
            <button
              type="button"
              onClick={() => setRowMode('min30')}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                rowMode === 'min30'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Min. 30 Baris
            </button>
          </div>
        </div>

        {/* Ringkasan Kolom Otomatis */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
          <div className="flex items-start sm:items-center gap-2 text-slate-300">
            <Info className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {columnMode === 'all' ? (
                <>
                  <strong className="text-white">Mode Blangko Penuh:</strong> Menampilkan seluruh kolom (UH 1–6, UTS, UAS)
                </>
              ) : (
                <>
                  <strong className="text-white">
                    Menampilkan {filledUhCount} dari {UH_INDICES.length} UH
                  </strong>
                  {activeLabels.length > 0 ? (
                    <span> ({activeLabels.join(', ')})</span>
                  ) : (
                    <span> (belum ada kolom nilai yang terisi)</span>
                  )}
                  {hiddenLabels.length > 0 && (
                    <span className="text-slate-400">
                      {' '}• Disembunyikan karena kosong: {hiddenLabels.join(', ')}
                    </span>
                  )}
                </>
              )}
            </span>
          </div>
          <span className="text-[10px] font-semibold text-emerald-400 shrink-0">
            {resolvedOrientation === 'portrait' ? 'Portrait' : 'Landscape'}
            {orientationMode === 'auto' ? ' (Otomatis)' : ''} • {displayRowCount} baris
          </span>
        </div>
      </div>

      {/* Printable Canvas */}
      <div className="bg-white text-black p-8 sm:p-12 rounded-3xl shadow-2xl border border-slate-200 overflow-x-auto font-serif leading-tight">
        
        <div 
          id="printable-nilai-area" 
          className={`${resolvedOrientation === 'portrait' ? 'max-w-[760px] min-w-[600px]' : 'min-w-[850px]'} w-full text-black bg-white mx-auto font-serif text-[11px] leading-tight`}
        >
          {/* Kop Sekolah Resmi (Dual Logo) */}
          <OfficialKopSurat settings={settings} />
          
          {/* Title Centered */}
          <h1 className="text-center font-bold text-base uppercase tracking-wider mb-4 underline">
            DAFTAR NILAI HARIAN SISWA
          </h1>

          {/* Header Information (Left and Right aligned to page edges) */}
          <table 
            className="meta-container-table w-full mb-3 text-xs border-none font-sans" 
            style={{ width: '100%', borderCollapse: 'collapse', border: 'none', marginBottom: '14px' }}
          >
            <tbody>
              <tr>
                {/* Kolom Kiri - Rata Kiri */}
                <td style={{ width: '50%', verticalAlign: 'top', border: 'none', padding: 0, textAlign: 'left' }}>
                  <table className="meta-table meta-table-left" style={{ width: 'auto', borderCollapse: 'collapse', border: 'none', marginLeft: 0, marginRight: 'auto', display: 'table' }}>
                    <tbody>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>Kelas</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left', fontWeight: 'bold' }}>{selectedClass}</td>
                      </tr>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>Semester</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left' }}>{semester}</td>
                      </tr>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>Guru Pengampu</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left' }}>{settings.namaGuru || settings.guru || '-'}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>

                {/* Kolom Kanan - Mentok ke Batas Kanan Tabel */}
                <td style={{ width: '50%', verticalAlign: 'top', border: 'none', padding: 0, textAlign: 'right' }}>
                  <table className="meta-table meta-table-right" style={{ width: 'auto', borderCollapse: 'collapse', border: 'none', marginLeft: 'auto', marginRight: 0, display: 'table' }}>
                    <tbody>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>Mata Pelajaran</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left', fontWeight: 'bold', whiteSpace: 'nowrap' }}>{mapel}</td>
                      </tr>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>Tahun Ajaran</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left', whiteSpace: 'nowrap' }}>{tahunAjaran}</td>
                      </tr>
                      <tr>
                        <td style={{ width: '105px', border: 'none', padding: '2px 0', textAlign: 'left', fontWeight: 'bold' }}>NIP / NUPTK</td>
                        <td style={{ width: '12px', border: 'none', padding: '2px 0', textAlign: 'center' }}>:</td>
                        <td style={{ border: 'none', padding: '2px 0 2px 4px', textAlign: 'left', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{settings.nip || '-'}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>

          {columnMode === 'filled' && totalAssessmentCols === 0 && (
            <div style={{ border: '1px dashed #94a3b8', backgroundColor: '#f8fafc', padding: '8px 12px', marginBottom: '10px', textAlign: 'center', fontSize: '10px', color: '#475569' }}>
              Belum ada kolom UH, UTS, atau UAS yang memiliki tanggal, materi, maupun nilai siswa pada kelas ini. Gunakan tombol <strong>Semua Kolom</strong> jika ingin mencetak blangko kosong.
            </div>
          )}

          {/* Main Print Grid Table */}
          <table 
            style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', textAlign: 'center', marginTop: '8px', marginBottom: '16px' }}
            className="w-full text-center border-collapse border border-black"
          >
            <colgroup>
              <col style={{ width: columnWidths.no }} />
              <col style={{ width: columnWidths.name }} />
              <col style={{ width: columnWidths.lp }} />
              {activeUhIndices.map(i => (
                <col key={`col-uh-${i}`} style={{ width: columnWidths.uh }} />
              ))}
              {showUTS && <col style={{ width: columnWidths.exam }} />}
              {showUAS && <col style={{ width: columnWidths.exam }} />}
              <col style={{ width: columnWidths.final }} />
            </colgroup>

            <thead>
              <tr style={{ backgroundColor: '#f8fafc' }}>
                <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>NO</th>
                <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px 6px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>NAMA SISWA</th>
                <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>L/P</th>
                {hasAnyUh && (
                  <th colSpan={activeUhIndices.length} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>
                    NILAI HARIAN
                  </th>
                )}
                {showUTS && (
                  <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>
                    <div style={{ fontWeight: 'bold' }}>NILAI UTS</div>
                    {hasNonEmptyText(ptsDate) && (
                      <div style={{ fontSize: '8px', color: '#475569', marginTop: '2px', fontWeight: 'normal' }}>
                        Tgl: {formatDateDMY(ptsDate)}
                      </div>
                    )}
                  </th>
                )}
                {showUAS && (
                  <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>
                    <div style={{ fontWeight: 'bold' }}>NILAI UAS</div>
                    {hasNonEmptyText(pasDate) && (
                      <div style={{ fontSize: '8px', color: '#475569', marginTop: '2px', fontWeight: 'normal' }}>
                        Tgl: {formatDateDMY(pasDate)}
                      </div>
                    )}
                  </th>
                )}
                <th rowSpan={headerRowSpan} style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>NILAI AKHIR</th>
              </tr>

              {hasAnyUh && (
                <tr>
                  {activeUhIndices.map(i => (
                    <th key={i} style={{ border: '1px solid #000', padding: '3px 4px', fontSize: '9px', textAlign: 'center', verticalAlign: 'middle', fontWeight: 'normal', wordBreak: 'break-word' }}>
                      <div style={{ fontWeight: 'bold' }}>
                        Tgl: {hasNonEmptyText(uhMeta[i]?.date) ? formatDateDMY(uhMeta[i]?.date) : '-'}
                      </div>
                      <div style={{ fontSize: '8.5px', color: '#334155', marginTop: '1px' }}>
                        {hasNonEmptyText(uhMeta[i]?.materi) ? uhMeta[i]?.materi : '-'}
                      </div>
                    </th>
                  ))}
                </tr>
              )}

              {hasAnyUh && (
                <tr style={{ backgroundColor: '#f1f5f9' }}>
                  {activeUhIndices.map(i => (
                    <th key={i} style={{ border: '1px solid #000', padding: '3px 2px', textAlign: 'center', verticalAlign: 'middle', fontWeight: 'bold' }}>
                      UH {i}
                    </th>
                  ))}
                </tr>
              )}
            </thead>

            <tbody>
              {Array.from({ length: displayRowCount }).map((_, idx) => {
                const student: Student | undefined = tableRows.rows[idx];
                const grades: DailyGradeItem = student ? (studentGrades[student.id] || {}) : {};

                return (
                  <tr key={idx} style={{ height: '22px' }}>
                    <td style={{ border: '1px solid #000', padding: '2px', textAlign: 'center' }}>{idx + 1}</td>
                    <td style={{ border: '1px solid #000', padding: '2px 6px', textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {student ? student.name : ''}
                    </td>
                    <td style={{ border: '1px solid #000', padding: '2px', textAlign: 'center' }}>
                      {student ? (student.gender || 'L') : ''}
                    </td>
                    
                    {activeUhIndices.map(i => {
                      const gradeKey = `uh${i}` as 'uh1' | 'uh2' | 'uh3' | 'uh4' | 'uh5' | 'uh6';
                      return (
                        <td key={i} style={{ border: '1px solid #000', padding: '2px', textAlign: 'center' }}>
                          {formatGradeCell(grades[gradeKey])}
                        </td>
                      );
                    })}
                    
                    {showUTS && (
                      <td style={{ border: '1px solid #000', padding: '2px', textAlign: 'center' }}>
                        {formatGradeCell(grades.uts)}
                      </td>
                    )}
                    {showUAS && (
                      <td style={{ border: '1px solid #000', padding: '2px', textAlign: 'center' }}>
                        {formatGradeCell(grades.uas)}
                      </td>
                    )}
                    <td style={{ border: '1px solid #000', padding: '2px', textAlign: 'center', fontWeight: 'bold' }}>
                      {formatGradeCell(grades.finalGrade)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Footnote on Applied Weights & Active Columns */}
          <div style={{ marginTop: '6px', marginBottom: '14px', fontSize: '9px', color: '#475569', fontStyle: 'italic', lineHeight: 1.45 }}>
            <div>
              *Keterangan Bobot Penilaian: Nilai Harian / UH ({weightPercentages.uh}%), Nilai UTS ({weightPercentages.uts}%), Nilai UAS ({weightPercentages.uas}%). Nilai Akhir dihitung berdasarkan akumulasi pembobotan resmi.
            </div>
            {missingComponents.length > 0 && (
              <div style={{ marginTop: '2px' }}>
                *Catatan: Nilai Akhir bersifat sementara karena komponen{' '}
                {missingComponents.length === 1
                  ? missingComponents[0]
                  : missingComponents.length === 2
                    ? `${missingComponents[0]} dan ${missingComponents[1]}`
                    : `${missingComponents.slice(0, -1).join(', ')}, serta ${missingComponents[missingComponents.length - 1]}`}{' '}
                belum dilaksanakan/diisi.
              </div>
            )}
            {filledUhCount > 0 && hiddenUhLabels.length > 0 && (
              <div style={{ marginTop: '2px' }}>
                *Kolom penilaian harian yang belum terisi ({hiddenUhLabels.join(', ')}) disembunyikan pada cetakan ini agar rapi dan hemat kertas.
              </div>
            )}
          </div>

          {/* Dual Signatures */}
          <OfficialSignatureBlock settings={settings} customDate={signatureDate} />

        </div>
      </div>
    </div>
  );
};
