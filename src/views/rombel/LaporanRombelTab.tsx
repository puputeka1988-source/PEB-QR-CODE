import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { printHtmlDocument } from '../../utils/printHelper';
import { detectGradeLevel, normalizeClassKey } from './rombelUtils';
import {
  FileBarChart2,
  Printer,
  FileSpreadsheet,
  GitBranch,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  QrCode,
  Layers,
  Download,
  ChevronDown,
  ChevronUp,
  ArrowRight
} from 'lucide-react';

type ReportSubView = 'daftar-sk' | 'matriks' | 'pengingat';

const escapeHtml = (val: string): string =>
  (val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const LaporanRombelTab: React.FC = () => {
  const {
    students,
    classGroups,
    promotionBatches,
    teachingSchedules,
    settings,
    activeAcademicYear,
    setActiveTab,
    setActiveSubTab,
    exportBackupJson,
    showToast
  } = useApp();

  const [subView, setSubView] = useState<ReportSubView>('daftar-sk');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | '10' | '11' | '12' | 'Lainnya'>('ALL');
  const [expandedClass, setExpandedClass] = useState<string | null>(null);

  // Atribut cetak SK / Berita Acara
  const [skNumber, setSkNumber] = useState('');
  const [skDate, setSkDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [includeStudentNamesOnPrint, setIncludeStudentNamesOnPrint] = useState(true);

  const committedBatches = useMemo(
    () => promotionBatches.filter(b => b.status === 'committed'),
    [promotionBatches]
  );

  const [selectedBatchId, setSelectedBatchId] = useState<string>(() => {
    const firstPemetaan = committedBatches.find(b => b.track === 'pemetaan');
    return firstPemetaan?.id || committedBatches[0]?.id || '';
  });

  const activeBatch = useMemo(() => {
    if (selectedBatchId) {
      const found = committedBatches.find(b => b.id === selectedBatchId);
      if (found) return found;
    }
    return committedBatches.find(b => b.track === 'pemetaan') || committedBatches[0] || null;
  }, [committedBatches, selectedBatchId]);

  const activeStudents = useMemo(
    () => students.filter(s => s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus'),
    [students]
  );

  // Komposisi seluruh rombel aktif
  const rombelRows = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        gradeLevel: string;
        specializationLabel?: string;
        homeroomTeacher?: string;
        quota?: number;
        isRegistered: boolean;
        students: typeof activeStudents;
        male: number;
        female: number;
      }
    >();

    classGroups
      .filter(g => !g.isArchived)
      .forEach(g => {
        const key = g.name.trim().toLowerCase();
        map.set(key, {
          name: g.name,
          gradeLevel: g.gradeLevel || detectGradeLevel(g.name),
          specializationLabel: g.specializationLabel,
          homeroomTeacher: g.homeroomTeacher,
          quota: g.quota,
          isRegistered: true,
          students: [],
          male: 0,
          female: 0
        });
      });

    activeStudents.forEach(s => {
      const cls = (s.class || '').trim();
      if (!cls) return;
      const key = cls.toLowerCase();
      const entry = map.get(key) || {
        name: cls,
        gradeLevel: detectGradeLevel(cls),
        isRegistered: false,
        students: [],
        male: 0,
        female: 0
      };
      entry.students.push(s);
      if (s.gender === 'P') entry.female += 1;
      else entry.male += 1;
      map.set(key, entry);
    });

    return Array.from(map.values())
      .map(r => ({
        ...r,
        students: [...r.students].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  }, [classGroups, activeStudents]);

  const filteredRombelRows = useMemo(() => {
    if (gradeFilter === 'ALL') return rombelRows;
    return rombelRows.filter(r => r.gradeLevel === gradeFilter);
  }, [rombelRows, gradeFilter]);

  const totals = useMemo(() => {
    return filteredRombelRows.reduce(
      (acc, r) => {
        acc.male += r.male;
        acc.female += r.female;
        acc.total += r.students.length;
        return acc;
      },
      { male: 0, female: 0, total: 0 }
    );
  }, [filteredRombelRows]);

  // Matriks sebaran kelas lama -> kelas baru untuk batch terpilih
  const matrixData = useMemo(() => {
    if (!activeBatch) return null;
    const fromClassesSet = new Set<string>();
    const toClassesSet = new Set<string>();
    const counts: Record<string, Record<string, number>> = {};
    const statusCols = { tinggal: {} as Record<string, number>, lulus: {} as Record<string, number>, lainnya: {} as Record<string, number> };

    activeBatch.entries.forEach(entry => {
      const fromCls = (entry.fromClass || '-').trim();
      fromClassesSet.add(fromCls);
      if (!counts[fromCls]) counts[fromCls] = {};

      if (entry.action === 'naik' || entry.action === 'pindah') {
        const toCls = (entry.toClass || '-').trim();
        toClassesSet.add(toCls);
        counts[fromCls][toCls] = (counts[fromCls][toCls] || 0) + 1;
      } else if (entry.action === 'tinggal') {
        statusCols.tinggal[fromCls] = (statusCols.tinggal[fromCls] || 0) + 1;
      } else if (entry.action === 'lulus') {
        statusCols.lulus[fromCls] = (statusCols.lulus[fromCls] || 0) + 1;
      } else {
        statusCols.lainnya[fromCls] = (statusCols.lainnya[fromCls] || 0) + 1;
      }
    });

    const fromClasses = Array.from(fromClassesSet).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    const toClasses = Array.from(toClassesSet).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

    const hasTinggal = Object.values(statusCols.tinggal).some(v => v > 0);
    const hasLulus = Object.values(statusCols.lulus).some(v => v > 0);
    const hasLainnya = Object.values(statusCols.lainnya).some(v => v > 0);

    return { fromClasses, toClasses, counts, statusCols, hasTinggal, hasLulus, hasLainnya };
  }, [activeBatch]);

  // Pengingat operasional pasca promosi
  const reminders = useMemo(() => {
    const activeClassKeys = new Set(activeStudents.map(s => normalizeClassKey(s.class || '')));
    const scheduleClasses = Array.from(new Set<string>(teachingSchedules.map(s => (s.kelas || '').trim()).filter(Boolean)));
    const outdatedScheduleClasses = scheduleClasses.filter(cls => !activeClassKeys.has(normalizeClassKey(cls)));
    const unregisteredActiveClasses = rombelRows.filter(r => !r.isRegistered && r.students.length > 0).map(r => r.name);
    const promotedStudentsCount = activeStudents.filter(s => Boolean(s.promotionBadge)).length;

    return {
      outdatedScheduleClasses,
      unregisteredActiveClasses,
      promotedStudentsCount,
      hasCommittedBatches: committedBatches.length > 0
    };
  }, [activeStudents, teachingSchedules, rombelRows, committedBatches]);

  const formatDateIndo = (isoDate: string) => {
    try {
      const d = new Date(isoDate + 'T00:00:00');
      return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
      return isoDate;
    }
  };

  // Kop Surat HTML untuk cetak resmi
  const buildKopHtml = () => {
    const logoLeft = settings.logoKiriUrl || settings.logoUrl || '';
    const logoRight = settings.logoKananUrl || '';
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:3px double #111;padding-bottom:10px;margin-bottom:16px;">
        <div style="width:72px;text-align:center;">
          ${logoLeft ? `<img src="${escapeHtml(logoLeft)}" style="width:62px;height:62px;object-fit:contain;" />` : ''}
        </div>
        <div style="flex:1;text-align:center;padding:0 12px;">
          ${settings.instansiProvinsi ? `<div style="font-size:11px;font-weight:700;text-transform:uppercase;">${escapeHtml(settings.instansiProvinsi)}</div>` : ''}
          ${settings.instansiKabupaten ? `<div style="font-size:11px;font-weight:700;text-transform:uppercase;">${escapeHtml(settings.instansiKabupaten)}</div>` : ''}
          <div style="font-size:16px;font-weight:900;text-transform:uppercase;margin:2px 0;">${escapeHtml(settings.sekolah || 'NAMA SEKOLAH')}</div>
          ${settings.alamat ? `<div style="font-size:10px;color:#333;">${escapeHtml(settings.alamat)}${settings.npsn ? ` • NPSN: ${escapeHtml(settings.npsn)}` : ''}</div>` : ''}
        </div>
        <div style="width:72px;text-align:center;">
          ${logoRight ? `<img src="${escapeHtml(logoRight)}" style="width:62px;height:62px;object-fit:contain;" />` : ''}
        </div>
      </div>
    `;
  };

  const buildSignatureHtml = () => {
    const city = settings.kotaTandaTangan || '.................';
    const principalName = settings.namaKepalaSekolah || '.................................';
    const principalNip = settings.nipKepalaSekolah || '-';
    const principalTitle = settings.jabatanKepalaSekolah || 'Kepala Sekolah';
    return `
      <div style="margin-top:28px;display:flex;justify-content:flex-end;page-break-inside:avoid;">
        <div style="width:260px;text-align:left;font-size:11px;line-height:1.5;">
          <div>${escapeHtml(city)}, ${escapeHtml(formatDateIndo(skDate))}</div>
          <div style="font-weight:700;">${escapeHtml(principalTitle)}</div>
          <div style="height:56px;display:flex;align-items:center;">
            ${settings.ttdKepalaSekolahUrl ? `<img src="${escapeHtml(settings.ttdKepalaSekolahUrl)}" style="max-height:52px;object-fit:contain;" />` : ''}
          </div>
          <div style="font-weight:800;text-decoration:underline;">${escapeHtml(principalName)}</div>
          <div>NIP. ${escapeHtml(principalNip)}</div>
        </div>
      </div>
    `;
  };

  // Cetak SK / Berita Acara Pembagian Rombel Baru
  const handlePrintSkRombel = () => {
    const yearLabel = activeAcademicYear?.name || settings.tahunAjaran || '-';
    const semLabel = activeAcademicYear?.semester || settings.semester || '-';
    const summaryRowsHtml = filteredRombelRows
      .map(
        (r, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escapeHtml(r.name)}</td>
            <td>${escapeHtml(r.specializationLabel || `Tingkat ${r.gradeLevel}`)}</td>
            <td>${escapeHtml(r.homeroomTeacher || '-')}</td>
            <td style="text-align:center;">${r.male}</td>
            <td style="text-align:center;">${r.female}</td>
            <td style="text-align:center;font-weight:700;">${r.students.length}</td>
          </tr>
        `
      )
      .join('');

    const detailSectionsHtml = includeStudentNamesOnPrint
      ? filteredRombelRows
          .filter(r => r.students.length > 0)
          .map(
            r => `
              <div style="margin-top:20px;page-break-inside:avoid;">
                <div style="font-size:12px;font-weight:800;margin-bottom:6px;border-left:4px solid #111;padding-left:8px;">
                  Kelas ${escapeHtml(r.name)}${r.specializationLabel ? ` — ${escapeHtml(r.specializationLabel)}` : ''} (${r.students.length} siswa)
                  ${r.homeroomTeacher ? `<span style="font-weight:400;font-size:10px;color:#444;"> • Wali Kelas: ${escapeHtml(r.homeroomTeacher)}</span>` : ''}
                </div>
                <table>
                  <thead>
                    <tr>
                      <th style="width:32px;text-align:center;">No</th>
                      <th style="width:105px;">NISN</th>
                      <th>Nama Siswa</th>
                      <th style="width:45px;text-align:center;">L/P</th>
                      <th style="width:155px;">Keterangan / Asal</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${r.students
                      .map(
                        (s, idx) => `
                          <tr>
                            <td style="text-align:center;">${idx + 1}</td>
                            <td style="font-family:monospace;">${escapeHtml(s.nisn || '-')}</td>
                            <td>${escapeHtml(s.name)}</td>
                            <td style="text-align:center;">${s.gender === 'P' ? 'P' : 'L'}</td>
                            <td>${escapeHtml(s.promotionBadge || s.status || 'Aktif')}</td>
                          </tr>
                        `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
          )
          .join('')
      : '';

    const html = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>SK & Daftar Rombel - ${escapeHtml(yearLabel)}</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11px; line-height: 1.4; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
          th, td { border: 1px solid #333; padding: 4px 6px; }
          th { background: #f1f5f9; font-weight: 700; text-transform: uppercase; font-size: 9px; }
        </style>
      </head>
      <body>
        ${buildKopHtml()}
        <div style="text-align:center;margin-bottom:14px;">
          <div style="font-size:14px;font-weight:900;text-transform:uppercase;text-decoration:underline;">
            BERITA ACARA &amp; DAFTAR PEMBAGIAN ROMBONGAN BELAJAR
          </div>
          ${skNumber ? `<div style="font-size:11px;margin-top:2px;">Nomor: ${escapeHtml(skNumber)}</div>` : ''}
          <div style="font-size:11px;margin-top:2px;">Tahun Ajaran ${escapeHtml(yearLabel)} • Semester ${escapeHtml(semLabel)}</div>
        </div>
        <p style="font-size:11px;margin-bottom:10px;text-align:justify;">
          Pada hari ini telah ditetapkan komposisi pembagian rombongan belajar (rombel) ${escapeHtml(settings.sekolah || 'sekolah')} untuk Tahun Ajaran <strong>${escapeHtml(yearLabel)}</strong> dengan total <strong>${filteredRombelRows.length} rombel</strong> dan <strong>${totals.total} siswa aktif</strong> (Laki-laki: ${totals.male}, Perempuan: ${totals.female}).
        </p>
        <table>
          <thead>
            <tr>
              <th style="width:32px;text-align:center;">No</th>
              <th>Nama Rombel</th>
              <th>Peminatan / Tingkat</th>
              <th>Wali Kelas</th>
              <th style="width:45px;text-align:center;">L</th>
              <th style="width:45px;text-align:center;">P</th>
              <th style="width:55px;text-align:center;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${summaryRowsHtml}
            <tr style="background:#f8fafc;font-weight:800;">
              <td colspan="4" style="text-align:right;">JUMLAH TOTAL</td>
              <td style="text-align:center;">${totals.male}</td>
              <td style="text-align:center;">${totals.female}</td>
              <td style="text-align:center;">${totals.total}</td>
            </tr>
          </tbody>
        </table>
        ${detailSectionsHtml}
        ${buildSignatureHtml()}
      </body>
      </html>
    `;

    printHtmlDocument(html, `Berita_Acara_Rombel_${yearLabel}`);
  };

  // Export Excel Pembagian Rombel Baru
  const handleExportExcelRombel = () => {
    const wb = XLSX.utils.book_new();
    const rekap = filteredRombelRows.map((r, idx) => ({
      No: idx + 1,
      'Nama Rombel': r.name,
      Tingkat: r.gradeLevel,
      Peminatan: r.specializationLabel || '-',
      'Wali Kelas': r.homeroomTeacher || '-',
      'Laki-laki (L)': r.male,
      'Perempuan (P)': r.female,
      Total: r.students.length,
      Kuota: r.quota || '-'
    }));
    const wsRekap = XLSX.utils.json_to_sheet(rekap);
    wsRekap['!cols'] = [{ wch: 5 }, { wch: 16 }, { wch: 10 }, { wch: 24 }, { wch: 22 }, { wch: 13 }, { wch: 14 }, { wch: 10 }, { wch: 9 }];
    XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Rombel');

    const detailRows = filteredRombelRows.flatMap(r =>
      r.students.map((s, idx) => ({
        Rombel: r.name,
        No: idx + 1,
        NISN: s.nisn || '',
        'Nama Siswa': s.name,
        'L/P': s.gender === 'P' ? 'P' : 'L',
        Status: s.status || 'Aktif',
        'Keterangan Promosi': s.promotionBadge || '-'
      }))
    );
    if (detailRows.length > 0) {
      const wsDetail = XLSX.utils.json_to_sheet(detailRows);
      wsDetail['!cols'] = [{ wch: 14 }, { wch: 5 }, { wch: 15 }, { wch: 30 }, { wch: 6 }, { wch: 12 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, wsDetail, 'Daftar Siswa');
    }

    const yearTag = (activeAcademicYear?.name || 'Rombel').replace('/', '-');
    XLSX.writeFile(wb, `Daftar_Rombel_${yearTag}.xlsx`);
    showToast('File Excel daftar rombel berhasil diunduh.', 'success');
  };

  // Cetak Matriks Sebaran Kelas Lama -> Baru
  const handlePrintMatrix = () => {
    if (!activeBatch || !matrixData) return;
    const headerCols = matrixData.toClasses.map(c => `<th style="text-align:center;">${escapeHtml(c)}</th>`).join('');
    const rowsHtml = matrixData.fromClasses
      .map(fromCls => {
        let rowTotal = 0;
        const cells = matrixData.toClasses
          .map(toCls => {
            const v = matrixData.counts[fromCls]?.[toCls] || 0;
            rowTotal += v;
            return `<td style="text-align:center;${v > 0 ? 'font-weight:700;' : 'color:#bbb;'}">${v || '-'}</td>`;
          })
          .join('');
        const tVal = matrixData.statusCols.tinggal[fromCls] || 0;
        const lVal = matrixData.statusCols.lulus[fromCls] || 0;
        const oVal = matrixData.statusCols.lainnya[fromCls] || 0;
        rowTotal += tVal + lVal + oVal;
        return `
          <tr>
            <td style="font-weight:700;">${escapeHtml(fromCls)}</td>
            ${cells}
            ${matrixData.hasTinggal ? `<td style="text-align:center;">${tVal || '-'}</td>` : ''}
            ${matrixData.hasLulus ? `<td style="text-align:center;">${lVal || '-'}</td>` : ''}
            ${matrixData.hasLainnya ? `<td style="text-align:center;">${oVal || '-'}</td>` : ''}
            <td style="text-align:center;font-weight:800;background:#f8fafc;">${rowTotal}</td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>Matriks Sebaran - ${escapeHtml(activeBatch.title)}</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10px; }
          th, td { border: 1px solid #333; padding: 5px 6px; }
          th { background: #f1f5f9; font-weight: 700; text-transform: uppercase; font-size: 9px; }
        </style>
      </head>
      <body>
        ${buildKopHtml()}
        <div style="text-align:center;margin-bottom:10px;">
          <div style="font-size:14px;font-weight:900;text-transform:uppercase;text-decoration:underline;">
            MATRIKS SEBARAN PERPINDAHAN KELAS (LAMA → BARU)
          </div>
          <div style="font-size:11px;margin-top:2px;">${escapeHtml(activeBatch.title)} • Efektif: ${escapeHtml(formatDateIndo(activeBatch.effectiveDate))}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Kelas Asal</th>
              ${headerCols}
              ${matrixData.hasTinggal ? '<th style="text-align:center;">Tinggal</th>' : ''}
              ${matrixData.hasLulus ? '<th style="text-align:center;">Lulus</th>' : ''}
              ${matrixData.hasLainnya ? '<th style="text-align:center;">Mutasi/Lainnya</th>' : ''}
              <th style="text-align:center;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        ${buildSignatureHtml()}
      </body>
      </html>
    `;
    printHtmlDocument(html, `Matriks_Sebaran_${activeBatch.toAcademicYear}`);
  };

  // Export Excel Matriks Sebaran
  const handleExportExcelMatrix = () => {
    if (!activeBatch || !matrixData) return;
    const wb = XLSX.utils.book_new();
    const rows = matrixData.fromClasses.map(fromCls => {
      const row: Record<string, string | number> = { 'Kelas Asal': fromCls };
      let total = 0;
      matrixData.toClasses.forEach(toCls => {
        const v = matrixData.counts[fromCls]?.[toCls] || 0;
        row[toCls] = v;
        total += v;
      });
      if (matrixData.hasTinggal) {
        const v = matrixData.statusCols.tinggal[fromCls] || 0;
        row['Tinggal'] = v;
        total += v;
      }
      if (matrixData.hasLulus) {
        const v = matrixData.statusCols.lulus[fromCls] || 0;
        row['Lulus'] = v;
        total += v;
      }
      if (matrixData.hasLainnya) {
        const v = matrixData.statusCols.lainnya[fromCls] || 0;
        row['Mutasi/Lainnya'] = v;
        total += v;
      }
      row['Total'] = total;
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Matriks Sebaran');

    const detail = activeBatch.entries.map((e, i) => ({
      No: i + 1,
      NISN: e.nisn,
      'Nama Siswa': e.studentName,
      'Kelas Lama': e.fromClass,
      'Kelas Baru': e.toClass,
      Keputusan: e.action.toUpperCase(),
      Catatan: e.note || '-'
    }));
    const wsDetail = XLSX.utils.json_to_sheet(detail);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Siswa');
    XLSX.writeFile(wb, `Matriks_Sebaran_${activeBatch.toAcademicYear.replace('/', '-')}.xlsx`);
    showToast('Excel matriks sebaran berhasil diunduh.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Sub-view Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <FileBarChart2 className="w-4 h-4 text-emerald-400" />
            <span>Laporan, SK Rombel & Pengingat Operasional</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Cetak berita acara pembagian kelas baru, pantau matriks perpindahan kelas lama → baru, dan cek kesiapan operasional pasca kenaikan kelas.
          </p>
        </div>

        <div className="inline-flex bg-slate-950 border border-slate-800 p-1 rounded-xl gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => setSubView('daftar-sk')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              subView === 'daftar-sk' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Daftar & Cetak SK
          </button>
          <button
            type="button"
            onClick={() => setSubView('matriks')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              subView === 'matriks' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Matriks Sebaran
          </button>
          <button
            type="button"
            onClick={() => setSubView('pengingat')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${
              subView === 'pengingat' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <span>Pengingat</span>
            {(reminders.outdatedScheduleClasses.length > 0 || reminders.unregisteredActiveClasses.length > 0) && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  subView === 'pengingat' ? 'bg-slate-950 text-emerald-400' : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {reminders.outdatedScheduleClasses.length + reminders.unregisteredActiveClasses.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* === SUBVIEW 1: DAFTAR ROMBEL & CETAK SK / BERITA ACARA === */}
      {subView === 'daftar-sk' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end border-b border-slate-800 pb-4">
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Filter Tingkat
              </label>
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value as typeof gradeFilter)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="ALL">Semua Tingkat ({rombelRows.length})</option>
                <option value="10">Kelas 10</option>
                <option value="11">Kelas 11</option>
                <option value="12">Kelas 12</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Nomor SK / Surat (Opsional)
              </label>
              <input
                type="text"
                value={skNumber}
                onChange={(e) => setSkNumber(e.target.value)}
                placeholder="421.3/045/SMA/2026"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Tanggal Berita Acara
              </label>
              <input
                type="date"
                value={skDate}
                onChange={(e) => setSkDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="md:col-span-4 flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={handleExportExcelRombel}
                className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={handlePrintSkRombel}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak SK / Berita Acara</span>
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeStudentNamesOnPrint}
              onChange={(e) => setIncludeStudentNamesOnPrint(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <span>Sertakan lampiran daftar nama siswa per rombel saat mencetak</span>
          </label>

          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 w-10">No</th>
                  <th className="py-3 px-4">Nama Rombel</th>
                  <th className="py-3 px-4">Peminatan / Keterangan</th>
                  <th className="py-3 px-4">Wali Kelas</th>
                  <th className="py-3 px-3 text-center">L</th>
                  <th className="py-3 px-3 text-center">P</th>
                  <th className="py-3 px-3 text-center">Total</th>
                  <th className="py-3 px-3 text-center w-20">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRombelRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-slate-500">
                      Belum ada data rombel pada filter tingkat ini.
                    </td>
                  </tr>
                ) : (
                  filteredRombelRows.map((cls, idx) => {
                    const isOpen = expandedClass === cls.name;
                    return (
                      <React.Fragment key={cls.name}>
                        <tr className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4 font-bold text-white">{cls.name}</td>
                          <td className="py-3 px-4 text-slate-400">
                            {cls.specializationLabel || `Tingkat ${cls.gradeLevel}`}
                          </td>
                          <td className="py-3 px-4 text-slate-400">{cls.homeroomTeacher || '-'}</td>
                          <td className="py-3 px-3 text-center font-mono text-sky-400">{cls.male}</td>
                          <td className="py-3 px-3 text-center font-mono text-pink-400">{cls.female}</td>
                          <td className="py-3 px-3 text-center font-black text-emerald-400">
                            {cls.students.length}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setExpandedClass(isOpen ? null : cls.name)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            >
                              {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-950/70">
                            <td colSpan={8} className="p-4">
                              {cls.students.length === 0 ? (
                                <p className="text-xs text-slate-500">Belum ada siswa aktif di rombel ini.</p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto scrollbar-thin">
                                  {cls.students.map((s, sIdx) => (
                                    <div
                                      key={s.id}
                                      className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <div className="min-w-0">
                                        <span className="text-slate-500 font-mono mr-1.5">{sIdx + 1}.</span>
                                        <span className="font-bold text-white truncate">{s.name}</span>
                                        {s.promotionBadge && (
                                          <div className="text-[10px] text-emerald-400/90 pl-4 truncate">
                                            {s.promotionBadge}
                                          </div>
                                        )}
                                      </div>
                                      <span className="font-mono text-slate-400 shrink-0">
                                        {s.gender === 'P' ? 'P' : 'L'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
              {filteredRombelRows.length > 0 && (
                <tfoot className="bg-slate-950 border-t border-slate-800 font-black text-xs">
                  <tr>
                    <td colSpan={4} className="py-3 px-4 text-right text-slate-300 uppercase">
                      Total Keseluruhan
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sky-400">{totals.male}</td>
                    <td className="py-3 px-3 text-center font-mono text-pink-400">{totals.female}</td>
                    <td className="py-3 px-3 text-center text-emerald-400">{totals.total}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* === SUBVIEW 2: MATRIKS SEBARAN KELAS LAMA -> BARU === */}
      {subView === 'matriks' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-4">
          {committedBatches.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2 bg-slate-950/50 rounded-2xl border border-slate-800/80">
              <GitBranch className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-white">Belum ada data batch promosi aktif</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Jalankan proses kenaikan atau pemetaan kelas di submenu <strong>Kenaikan & Pemetaan</strong> terlebih dahulu agar matriks sebaran kelas lama → baru otomatis terbentuk.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex-1 max-w-md">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Pilih Batch Promosi
                  </label>
                  <select
                    value={activeBatch?.id || ''}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-emerald-500"
                  >
                    {committedBatches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b.totalAffected} siswa)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportExcelMatrix}
                    className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintMatrix}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Matriks</span>
                  </button>
                </div>
              </div>

              {matrixData && (
                <div className="overflow-x-auto rounded-2xl border border-slate-800">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-4">Kelas Asal → Baru</th>
                        {matrixData.toClasses.map(toCls => (
                          <th key={toCls} className="py-3 px-3 text-center text-emerald-300">
                            {toCls}
                          </th>
                        ))}
                        {matrixData.hasTinggal && <th className="py-3 px-3 text-center text-amber-300">Tinggal</th>}
                        {matrixData.hasLulus && <th className="py-3 px-3 text-center text-indigo-300">Lulus</th>}
                        {matrixData.hasLainnya && <th className="py-3 px-3 text-center text-rose-300">Mutasi/Lain</th>}
                        <th className="py-3 px-3 text-center">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {matrixData.fromClasses.map(fromCls => {
                        let rowTotal = 0;
                        const tVal = matrixData.statusCols.tinggal[fromCls] || 0;
                        const lVal = matrixData.statusCols.lulus[fromCls] || 0;
                        const oVal = matrixData.statusCols.lainnya[fromCls] || 0;
                        return (
                          <tr key={fromCls} className="hover:bg-slate-800/40">
                            <td className="py-3 px-4 font-bold text-white whitespace-nowrap">{fromCls}</td>
                            {matrixData.toClasses.map(toCls => {
                              const val = matrixData.counts[fromCls]?.[toCls] || 0;
                              rowTotal += val;
                              return (
                                <td
                                  key={toCls}
                                  className={`py-3 px-3 text-center font-mono ${
                                    val > 0 ? 'font-black text-emerald-300 bg-emerald-500/5' : 'text-slate-600'
                                  }`}
                                >
                                  {val || '—'}
                                </td>
                              );
                            })}
                            {matrixData.hasTinggal && (
                              <td className="py-3 px-3 text-center font-mono text-amber-300">{tVal || '—'}</td>
                            )}
                            {matrixData.hasLulus && (
                              <td className="py-3 px-3 text-center font-mono text-indigo-300">{lVal || '—'}</td>
                            )}
                            {matrixData.hasLainnya && (
                              <td className="py-3 px-3 text-center font-mono text-rose-300">{oVal || '—'}</td>
                            )}
                            <td className="py-3 px-3 text-center font-black text-white bg-slate-950/60">
                              {rowTotal + tVal + lVal + oVal}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === SUBVIEW 3: CHECKLIST & PENGINGAT OPERASIONAL PASCA PROMOSI === */}
      {subView === 'pengingat' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Jadwal Mengajar */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                  <Calendar className="w-5 h-5" />
                </div>
                {reminders.outdatedScheduleClasses.length > 0 ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Perlu Diperbarui
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Sesuai
                  </span>
                )}
              </div>
              <h4 className="text-sm font-black text-white">Pembaruan Jadwal Mengajar</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                {reminders.outdatedScheduleClasses.length > 0
                  ? `Ditemukan ${reminders.outdatedScheduleClasses.length} kelas di jadwal yang tidak lagi memiliki siswa aktif: ${reminders.outdatedScheduleClasses.join(', ')}.`
                  : 'Seluruh kelas pada jadwal mengajar sudah cocok dengan rombel aktif saat ini.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('Jadwal Mengajar')}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-sky-500 hover:text-slate-950 text-sky-300 border border-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Buka Jadwal Mengajar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Cetak Ulang Kartu QR */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <QrCode className="w-5 h-5" />
                </div>
                {reminders.promotedStudentsCount > 0 ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                    {reminders.promotedStudentsCount} Siswa Naik Kelas
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400">
                    Opsional
                  </span>
                )}
              </div>
              <h4 className="text-sm font-black text-white">Cetak Ulang Kartu QR Kelas Baru</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                {reminders.promotedStudentsCount > 0
                  ? `Terdapat ${reminders.promotedStudentsCount} siswa aktif yang memiliki riwayat perpindahan kelas terbaru. Disarankan mencetak ulang kartu QR agar label kelas tercetak terbaru.`
                  : 'Kode QR siswa tetap berfungsi tanpa perubahan; cetak ulang hanya diperlukan bila label nama kelas pada kartu fisik berubah.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('Kartu QR')}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border border-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Buka Menu Kartu QR</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Sinkronisasi Master Rombel */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <Layers className="w-5 h-5" />
                </div>
                {reminders.unregisteredActiveClasses.length > 0 ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> {reminders.unregisteredActiveClasses.length} Belum Terdaftar
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Lengkap
                  </span>
                )}
              </div>
              <h4 className="text-sm font-black text-white">Kelengkapan Master Rombel</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                {reminders.unregisteredActiveClasses.length > 0
                  ? `Rombel aktif berikut belum terdaftar di Master Rombel: ${reminders.unregisteredActiveClasses.join(', ')}.`
                  : 'Semua rombel aktif sudah terdaftar rapi di Master Rombel beserta kuota dan tingkatnya.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('Rombel & Promosi', 'master-rombel')}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-indigo-500 hover:text-white text-indigo-300 border border-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Kelola Master Rombel</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Arsip Backup JSON */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Download className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Arsip Aman
                </span>
              </div>
              <h4 className="text-sm font-black text-white">Simpan Arsip Backup Tahunan</h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Unduh cadangan lengkap JSON mencakup data siswa, riwayat kelas, batch promosi, nilai, dan presensi sebagai arsip akhir tahun ajaran.
              </p>
            </div>
            <button
              type="button"
              onClick={exportBackupJson}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-300 border border-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Backup JSON</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
