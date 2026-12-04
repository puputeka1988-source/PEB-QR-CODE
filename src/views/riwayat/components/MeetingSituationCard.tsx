import React, { useState, useMemo } from 'react';
import { useApp } from '../../../context/AppContext';
import { MeetingSituationCode } from '../../../types';
import {
  MEETING_SITUATION_META,
  SPECIAL_SITUATION_CODES,
  EmptyTpMeetingItem,
  detectEmptyTpMeetings,
  isNeutralNonKbmSituation,
  isSpecialSituation,
  normalizeDefaultJamMasuk,
  resolveJournalSituation
} from '../../../utils/meetingDetector';
import {
  TpModeAEmbeddedPanel,
  TpModeAQuickFillModal,
  TpModeAState
} from '../../../components/tp/TpModeAQuickFillPanel';
import { cleanDateFormat, formatIndonesianDayAndDate } from '../../../utils/formatters';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Info,
  Save,
  Sparkles,
  Trash2,
  AlertTriangle,
  UserCheck
} from 'lucide-react';

export const MeetingSituationCard: React.FC = () => {
  const {
    today,
    students,
    attendance,
    journals,
    settings,
    markClassMeetingSituation,
    fillClassAttendanceForTp,
    showToast
  } = useApp();

  const availableClasses = useMemo(() => {
    const DUMMY_SET = new Set(['X IPA 1', 'X IPA 2', 'XI IPS 1', 'XI IPS 2']);
    const set = new Set<string>();
    students.forEach(s => {
      if (s.class && !DUMMY_SET.has(s.class.trim())) set.add(s.class.trim());
    });
    if (set.size === 0) {
      students.forEach(s => {
        if (s.class) set.add(s.class.trim());
      });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  const [date, setDate] = useState<string>(today);
  const [targetScope, setTargetScope] = useState<string>('SEMUA');
  const [situationCode, setSituationCode] = useState<MeetingSituationCode>('KS');
  const [title, setTitle] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [clearStrayAttendance, setClearStrayAttendance] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [tpModeA, setTpModeA] = useState<TpModeAState>({
    enabled: true,
    exceptions: {},
    note: 'Tugas Mandiri / Guru Piket (TP)',
    time: normalizeDefaultJamMasuk(settings?.jamMasuk),
    overwriteExisting: false
  });
  const [tpModalTarget, setTpModalTarget] = useState<EmptyTpMeetingItem | null>(null);
  const [quickFillingTpKey, setQuickFillingTpKey] = useState<string | null>(null);

  const targetClasses = useMemo(() => {
    if (targetScope === 'SEMUA') return availableClasses;
    return [targetScope];
  }, [targetScope, availableClasses]);

  // Deteksi otomatis seluruh pertemuan TP yang belum memiliki catatan presensi siswa
  const emptyTpMeetings = useMemo(
    () => detectEmptyTpMeetings(journals, attendance, students),
    [journals, attendance, students]
  );

  const matchingAttendanceCount = useMemo(() => {
    const cleanD = cleanDateFormat(date);
    if (!cleanD) return 0;
    const clsSet = new Set(targetClasses.map(c => c.toLowerCase()));
    return attendance.filter(
      a => cleanDateFormat(a.date) === cleanD && clsSet.has((a.class || '').trim().toLowerCase())
    ).length;
  }, [attendance, date, targetClasses]);

  // Daftar riwayat terbaru tanggal bersimbol khusus (KS/DL/TP/LB)
  const recentSpecialDates = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        code: MeetingSituationCode;
        title: string;
        classes: string[];
      }
    >();

    journals.forEach(j => {
      const code = resolveJournalSituation(j);
      if (!isSpecialSituation(code)) return;
      const cleanD = cleanDateFormat(j.date);
      const key = `${cleanD}_${code}`;
      const existing = map.get(key);
      if (existing) {
        if (j.kelas && !existing.classes.includes(j.kelas)) {
          existing.classes.push(j.kelas);
        }
      } else {
        map.set(key, {
          date: cleanD,
          code,
          title: j.materi || MEETING_SITUATION_META[code].label,
          classes: j.kelas ? [j.kelas] : []
        });
      }
    });

    return Array.from(map.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [journals]);

  const activeMeta = MEETING_SITUATION_META[situationCode];
  const isNeutral = isNeutralNonKbmSituation(situationCode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      showToast('Pilih tanggal pertemuan terlebih dahulu.', 'warning');
      return;
    }
    if (targetClasses.length === 0) {
      showToast('Belum ada data kelas yang tersedia.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      await markClassMeetingSituation({
        date,
        targetClasses,
        situationCode,
        title: title.trim() || undefined,
        note: note.trim() || undefined,
        clearExistingAttendance: isNeutral && clearStrayAttendance
      });

      if (situationCode === 'TP' && tpModeA.enabled) {
        await fillClassAttendanceForTp({
          date,
          targetClasses,
          defaultStatus: 'Hadir',
          exceptions: tpModeA.exceptions,
          note: tpModeA.note,
          time: tpModeA.time,
          overwriteExisting: tpModeA.overwriteExisting,
          syncJournals: true
        });
        setTpModeA(prev => ({ ...prev, exceptions: {} }));
      }

      setTitle('');
      setNote('');
    } finally {
      setIsSaving(false);
    }
  };

  const handleInstantFillEmptyTp = async (item: EmptyTpMeetingItem) => {
    const key = `${item.date}_${item.kelas}`;
    setQuickFillingTpKey(key);
    try {
      await fillClassAttendanceForTp({
        date: item.date,
        targetClasses: [item.kelas],
        defaultStatus: 'Hadir',
        note: 'Tugas Mandiri / Guru Piket (TP)',
        time: normalizeDefaultJamMasuk(settings?.jamMasuk),
        overwriteExisting: false,
        syncJournals: true
      });
    } finally {
      setQuickFillingTpKey(null);
    }
  };

  return (
    <div className="bg-slate-900 p-5 sm:p-6 rounded-3xl border border-cyan-500/30 space-y-5 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-2xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                Penanda Situasi Pertemuan Khusus
              </h3>
              <span className="px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-mono font-bold">
                KS • DL • TP • LB
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tandai hari kegiatan sekolah, guru dinas luar, piket/tugas mandiri, atau libur resmi secara serentak untuk 1 kelas atau seluruh kelas. Otomatis sinkron ke Jurnal Mengajar, Log Siswa, Rekap Matriks & Cetak.
            </p>
          </div>
        </div>
      </div>

      {/* Deteksi Otomatis Kelas TP (Tugas Mandiri) yang Masih Kosong Presensinya */}
      {emptyTpMeetings.length > 0 && (
        <div className="bg-teal-950/35 border border-teal-500/40 rounded-2xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <UserCheck className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-teal-200">
                Terdeteksi {emptyTpMeetings.length} Pertemuan Tugas Mandiri [TP] Belum Ada Presensi Siswa
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Gunakan <strong>Mode A (1-Klik)</strong> untuk langsung merekap <strong>Hadir (H)</strong> sekelas atau atur pengecualian <strong>S/I/A</strong> bila ada siswa yang tidak hadir/tidak mengumpulkan tugas.
              </p>
            </div>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {emptyTpMeetings.map(item => {
              const key = `${item.date}_${item.kelas}`;
              const isBusy = quickFillingTpKey === key;
              return (
                <div
                  key={key}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/35 font-mono font-black text-[10px]">
                        TP
                      </span>
                      <span className="font-bold text-white">Kelas {item.kelas}</span>
                      <span className="text-slate-400 font-mono text-[10.5px]">
                        {item.dayName}, {item.formattedDate}
                      </span>
                      <span className="text-[10px] text-slate-500">({item.activeStudentCount} siswa)</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 truncate mt-0.5">{item.materi}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleInstantFillEmptyTp(item)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-[10.5px] flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{isBusy ? 'Mengisi...' : 'Isi Hadir Semua (H)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTpModalTarget(item)}
                      className="px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-500/40 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Atur Pengecualian S/I/A
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Pilihan 4 Simbol Khusus + Reset KBM Normal */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {([...SPECIAL_SITUATION_CODES, 'NORMAL'] as MeetingSituationCode[]).map(code => {
            const meta = MEETING_SITUATION_META[code];
            const selected = situationCode === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSituationCode(code)}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selected
                    ? `${meta.badgeClass} ring-2 ring-white/20 shadow-md`
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono font-black text-xs px-2 py-0.5 rounded-md border ${
                    selected ? 'bg-slate-950/50 border-current' : meta.badgeClass
                  }`}>
                    {meta.shortLabel}
                  </span>
                  {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
                <div>
                  <div className="font-bold text-[11px] leading-snug">{meta.label}</div>
                  <div className="text-[9.5px] opacity-80">
                    {meta.isNeutralNonKbm ? 'Netral (% aman)' : 'Presensi aktif'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className={`p-3 rounded-2xl border text-[11px] flex items-start gap-2 ${activeMeta.badgeClass}`}>
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>[{activeMeta.shortLabel}] {activeMeta.label}:</strong> {activeMeta.description}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block font-bold text-slate-300 mb-1.5">1. Tanggal Pertemuan</label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              required
              className="w-full bg-slate-950 border border-slate-800 text-white font-mono rounded-2xl p-3 focus:outline-none focus:border-cyan-500"
            />
            {date && (
              <span className="text-[10px] text-cyan-400 font-medium mt-1 block">
                {formatIndonesianDayAndDate(date).day}, {formatIndonesianDayAndDate(date).formattedDate}
              </span>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block font-bold text-slate-300 mb-1.5">2. Sasaran Kelas</label>
            <select
              value={targetScope}
              onChange={e => setTargetScope(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 text-white font-semibold rounded-2xl p-3 focus:outline-none focus:border-cyan-500 cursor-pointer"
            >
              <option value="SEMUA">Semua Kelas ({availableClasses.length} Rombel)</option>
              {availableClasses.map(cls => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6">
            <label className="block font-bold text-slate-300 mb-1.5">3. Judul Agenda / Keterangan Utama</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={450}
              placeholder={activeMeta.defaultMateri || 'Contoh: Peringatan Hari Guru / Rapat MGMP Kabupaten'}
              className="w-full bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-300 mb-1.5">4. Catatan Tambahan / Nomor Surat Tugas (Opsional)</label>
          <input
            type="text"
            value={note}
            onChange={e => setNote(e.target.value)}
            maxLength={500}
            placeholder={activeMeta.defaultCatatan}
            className="w-full bg-slate-950 border border-slate-800 text-white rounded-2xl p-3 focus:outline-none focus:border-cyan-500"
          />
        </div>

        {/* Panel Mode A otomatis muncul saat memilih TP */}
        {situationCode === 'TP' && (
          <TpModeAEmbeddedPanel
            date={date}
            targetClasses={targetClasses}
            value={tpModeA}
            onChange={setTpModeA}
          />
        )}

        {/* Peringatan jika ada log presensi yang terlanjur masuk pada tanggal Non-KBM */}
        {isNeutral && matchingAttendanceCount > 0 && (
          <div className="bg-amber-950/35 border border-amber-500/35 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-start gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="text-[11px]">
                Ditemukan <strong className="font-mono text-amber-300">{matchingAttendanceCount} log presensi siswa</strong> pada tanggal{' '}
                <strong className="font-mono">{cleanDateFormat(date)}</strong> ({targetScope === 'SEMUA' ? 'Semua Kelas' : `Kelas ${targetScope}`}).
              </span>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-amber-300 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={clearStrayAttendance}
                onChange={e => setClearStrayAttendance(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer"
              />
              <span className="flex items-center gap-1">
                <Trash2 className="w-3 h-3" />
                <span>Kosongkan {matchingAttendanceCount} log presensi tersebut agar kolom bersih menjadi [{situationCode}]</span>
              </span>
            </label>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-400">
            Target: <strong className="text-white">{targetScope === 'SEMUA' ? `${availableClasses.length} Kelas` : `Kelas ${targetScope}`}</strong> • Simbol:{' '}
            <strong className="font-mono text-white">[{activeMeta.shortLabel}]</strong>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Menyimpan...'
                : `Terapkan Simbol [${activeMeta.shortLabel}] ke ${targetScope === 'SEMUA' ? 'Semua Kelas' : `Kelas ${targetScope}`}`}
            </span>
          </button>
        </div>
      </form>

      {/* Riwayat Singkat Hari Bersimbol Khusus */}
      {recentSpecialDates.length > 0 && (
        <div className="pt-4 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
            <CalendarDays className="w-3.5 h-3.5 text-cyan-400" />
            <span>Tanggal Bersimbol Khusus Tercatat (Terbaru):</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSpecialDates.map(item => {
              const meta = MEETING_SITUATION_META[item.code];
              return (
                <button
                  key={`${item.date}_${item.code}`}
                  type="button"
                  onClick={() => {
                    setDate(item.date);
                    setSituationCode(item.code);
                    setTitle(item.title);
                    if (item.classes.length === 1) {
                      setTargetScope(item.classes[0]);
                    } else {
                      setTargetScope('SEMUA');
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] flex items-center gap-2 transition-colors cursor-pointer"
                  title={`${item.title} (${item.classes.join(', ')}) — klik untuk memuat ke form`}
                >
                  <span className={`font-mono font-black text-[10px] px-1.5 py-0.5 rounded border ${meta.badgeClass}`}>
                    {item.code}
                  </span>
                  <span className="font-mono text-slate-300">{item.date}</span>
                  <span className="text-slate-400 truncate max-w-[140px]">{item.title}</span>
                  <span className="text-[10px] text-slate-500">
                    ({item.classes.length} kls)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {/* Modal Atur Pengecualian Mode A untuk Kelas TP Kosong */}
      <TpModeAQuickFillModal
        isOpen={Boolean(tpModalTarget)}
        date={tpModalTarget?.date || date}
        targetClasses={tpModalTarget ? [tpModalTarget.kelas] : []}
        materi={tpModalTarget?.materi}
        onClose={() => setTpModalTarget(null)}
      />
    </div>
  );
};
