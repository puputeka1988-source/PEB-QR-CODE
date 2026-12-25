import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { AttendanceStatus } from '../../types';
import { cleanDateFormat, formatIndonesianDayAndDate } from '../../utils/formatters';
import { normalizeDefaultJamMasuk } from '../../utils/meetingDetector';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X
} from 'lucide-react';

export interface TpModeAState {
  enabled: boolean;
  exceptions: Record<string, AttendanceStatus>;
  note: string;
  time: string;
  overwriteExisting: boolean;
}

const EXCEPTION_OPTIONS: Array<{
  status: AttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
  idleClass: string;
}> = [
  {
    status: 'Sakit',
    short: 'S',
    label: 'Sakit',
    activeClass: 'bg-purple-500 text-white border-purple-400',
    idleClass: 'bg-slate-950 text-slate-400 border-slate-800 hover:border-purple-500/50 hover:text-purple-300'
  },
  {
    status: 'Izin',
    short: 'I',
    label: 'Izin',
    activeClass: 'bg-sky-500 text-slate-950 border-sky-400',
    idleClass: 'bg-slate-950 text-slate-400 border-slate-800 hover:border-sky-500/50 hover:text-sky-300'
  },
  {
    status: 'Alpa',
    short: 'A',
    label: 'Alpa',
    activeClass: 'bg-rose-500 text-white border-rose-400',
    idleClass: 'bg-slate-950 text-slate-400 border-slate-800 hover:border-rose-500/50 hover:text-rose-300'
  },
  {
    status: 'Terlambat',
    short: 'T',
    label: 'Telat',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-400',
    idleClass: 'bg-slate-950 text-slate-400 border-slate-800 hover:border-amber-500/50 hover:text-amber-300'
  }
];

interface TpModeAEmbeddedPanelProps {
  date: string;
  targetClasses: string[];
  value: TpModeAState;
  onChange: (next: TpModeAState) => void;
  title?: string;
}

/**
 * Panel Mode A tertanam (digunakan di dalam form Jurnal Mengajar & Penanda Situasi Khusus saat memilih TP).
 * Default mengisi Hadir (H) untuk seluruh siswa aktif kelas sasaran, dengan pemilih cepat pengecualian S/I/A/T.
 */
export const TpModeAEmbeddedPanel: React.FC<TpModeAEmbeddedPanelProps> = ({
  date,
  targetClasses,
  value,
  onChange,
  title = 'Mode A: Rekap Cepat Presensi Tugas Mandiri (Hadir Semua + Pengecualian S/I/A)'
}) => {
  const { students, attendance } = useApp();
  const [showExceptionsPicker, setShowExceptionsPicker] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const cleanD = cleanDateFormat(date);

  const targetStudents = useMemo(() => {
    const clsSet = new Set(targetClasses.map(c => c.trim().toLowerCase()).filter(Boolean));
    return students
      .filter(s => s.class && clsSet.has(s.class.trim().toLowerCase()) && s.status !== 'Mutasi' && s.status !== 'Keluar' && s.status !== 'Lulus')
      .filter(s => {
        if (!s.effectiveJoinDate || !cleanD) return true;
        return cleanDateFormat(s.effectiveJoinDate) <= cleanD;
      })
      .sort((a, b) => {
        const clsCmp = (a.class || '').localeCompare(b.class || '', 'id', { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return (a.name || '').localeCompare(b.name || '', 'id');
      });
  }, [students, targetClasses, cleanD]);

  const existingRecordsCount = useMemo(() => {
    if (!cleanD || targetStudents.length === 0) return 0;
    const idSet = new Set(targetStudents.map(s => s.id));
    const nisnSet = new Set(targetStudents.map(s => s.nisn).filter(Boolean));
    return attendance.filter(
      a => cleanDateFormat(a.date) === cleanD && (idSet.has(a.studentId) || (a.nisn && nisnSet.has(a.nisn)))
    ).length;
  }, [attendance, cleanD, targetStudents]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return targetStudents;
    return targetStudents.filter(
      s =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.nisn || '').includes(q) ||
        (s.class || '').toLowerCase().includes(q)
    );
  }, [targetStudents, searchQuery]);

  const counts = useMemo(() => {
    let s = 0;
    let i = 0;
    let a = 0;
    let t = 0;
    targetStudents.forEach(st => {
      const exc = value.exceptions[st.id];
      if (exc === 'Sakit') s++;
      else if (exc === 'Izin') i++;
      else if (exc === 'Alpa') a++;
      else if (exc === 'Terlambat') t++;
    });
    const h = Math.max(0, targetStudents.length - s - i - a - t);
    return { h, t, s, i, a, totalExceptions: s + i + a + t };
  }, [targetStudents, value.exceptions]);

  const toggleException = (studentId: string, status: AttendanceStatus) => {
    const nextExceptions = { ...value.exceptions };
    if (nextExceptions[studentId] === status) {
      delete nextExceptions[studentId];
    } else {
      nextExceptions[studentId] = status;
    }
    onChange({ ...value, exceptions: nextExceptions });
  };

  return (
    <div className="bg-teal-950/35 border border-teal-500/35 rounded-2xl p-4 space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={value.enabled}
            onChange={e => onChange({ ...value, enabled: e.target.checked })}
            className="w-4 h-4 rounded accent-teal-500 mt-0.5 cursor-pointer shrink-0"
          />
          <div>
            <div className="font-extrabold text-teal-200 flex items-center gap-1.5 flex-wrap">
              <Sparkles className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>{title}</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              Seluruh <strong className="text-white font-mono">{targetStudents.length} siswa aktif</strong> akan otomatis dicatat <strong className="text-emerald-300">Hadir (H)</strong> saat disimpan agar tidak menyisakan presensi kosong. Cukup tandai siswa yang tidak hadir saja bila ada laporan dari guru piket/ketua kelas.
            </p>
          </div>
        </label>
      </div>

      {value.enabled && (
        <div className="space-y-3 pt-2 border-t border-teal-500/25">
          {/* Ringkasan Live Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono">
                Hadir (H): {counts.h}
              </span>
              {counts.t > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono">
                  Telat (T): {counts.t}
                </span>
              )}
              {counts.s > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30 font-mono">
                  Sakit (S): {counts.s}
                </span>
              )}
              {counts.i > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 font-mono">
                  Izin (I): {counts.i}
                </span>
              )}
              {counts.a > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/30 font-mono">
                  Alpa (A): {counts.a}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {counts.totalExceptions > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...value, exceptions: {} })}
                  className="text-[10px] text-slate-400 hover:text-rose-300 flex items-center gap-1 font-semibold cursor-pointer"
                  title="Reset seluruh pengecualian ke Hadir semua"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowExceptionsPicker(prev => !prev)}
                className="px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 border border-teal-500/40 font-bold text-[10.5px] flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Users className="w-3 h-3" />
                <span>
                  {showExceptionsPicker
                    ? 'Tutup Daftar Pengecualian'
                    : `Atur Siswa Tidak Hadir / Pengecualian${counts.totalExceptions > 0 ? ` (${counts.totalExceptions})` : ''}`}
                </span>
                {showExceptionsPicker ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {/* Jam & Catatan Presensi TP */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-4">
              <label className="block text-[10.5px] font-bold text-slate-300 mb-1">Jam Presensi Default</label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={value.time}
                  onChange={e => onChange({ ...value, time: e.target.value })}
                  placeholder="07:00:00"
                  className="w-full bg-slate-950 border border-slate-800 text-white font-mono text-[11px] rounded-xl pl-8 pr-3 py-2 focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>
            <div className="sm:col-span-8">
              <label className="block text-[10.5px] font-bold text-slate-300 mb-1">Catatan Audit Presensi</label>
              <input
                type="text"
                value={value.note}
                onChange={e => onChange({ ...value, note: e.target.value })}
                maxLength={450}
                placeholder="Tugas Mandiri / Guru Piket (TP)"
                className="w-full bg-slate-950 border border-slate-800 text-white text-[11px] rounded-xl px-3 py-2 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          {existingRecordsCount > 0 && (
            <label className="flex items-center gap-2 text-[10.5px] text-amber-300 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={value.overwriteExisting}
                onChange={e => onChange({ ...value, overwriteExisting: e.target.checked })}
                className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer"
              />
              <span>
                Timpa {existingRecordsCount} log presensi yang sudah ada pada tanggal ini (jika tidak dicentang, hanya mengisi siswa yang masih kosong + pengecualian)
              </span>
            </label>
          )}

          {/* Daftar Pemilih Pengecualian Siswa */}
          {showExceptionsPicker && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300">
                  Klik S / I / A / T hanya pada siswa yang tidak hadir (selain itu otomatis Hadir):
                </span>
                <div className="relative sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Cari nama / kelas..."
                    className="w-full bg-slate-900 border border-slate-800 text-white text-[11px] rounded-lg pl-8 pr-2.5 py-1.5 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70 pr-1">
                {filteredStudents.length === 0 ? (
                  <p className="text-[11px] text-slate-500 text-center py-4">
                    Tidak ada siswa yang cocok dengan filter.
                  </p>
                ) : (
                  filteredStudents.map((st, idx) => {
                    const exc = value.exceptions[st.id];
                    return (
                      <div key={st.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white truncate flex items-center gap-1.5">
                            <span className="text-slate-500 font-mono text-[10px]">{idx + 1}.</span>
                            <span className="truncate">{st.name}</span>
                            {targetClasses.length > 1 && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] font-mono shrink-0">
                                {st.class}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (!exc) return;
                              const next = { ...value.exceptions };
                              delete next[st.id];
                              onChange({ ...value, exceptions: next });
                            }}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                              !exc
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-emerald-300'
                            }`}
                            title="Hadir (Default)"
                          >
                            H
                          </button>
                          {EXCEPTION_OPTIONS.map(opt => {
                            const isSelected = exc === opt.status;
                            return (
                              <button
                                key={opt.status}
                                type="button"
                                onClick={() => toggleException(st.id, opt.status)}
                                className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                                  isSelected ? opt.activeClass : opt.idleClass
                                }`}
                                title={`Tandai ${opt.label}`}
                              >
                                {opt.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface TpModeAQuickFillModalProps {
  isOpen: boolean;
  date: string;
  targetClasses: string[];
  materi?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

/**
 * Modal cepat Mode A untuk melengkapi presensi kelas bertanda TP yang masih kosong
 * (bisa dibuka dari RiwayatView, MeetingSituationCard, maupun JurnalMengajarView).
 */
export const TpModeAQuickFillModal: React.FC<TpModeAQuickFillModalProps> = ({
  isOpen,
  date,
  targetClasses,
  materi,
  onClose,
  onSuccess
}) => {
  const { settings, fillClassAttendanceForTp } = useApp();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modeAState, setModeAState] = useState<TpModeAState>({
    enabled: true,
    exceptions: {},
    note: 'Tugas Mandiri / Guru Piket (TP)',
    time: normalizeDefaultJamMasuk(settings?.jamMasuk),
    overwriteExisting: false
  });

  useEffect(() => {
    if (isOpen) {
      setModeAState({
        enabled: true,
        exceptions: {},
        note: 'Tugas Mandiri / Guru Piket (TP)',
        time: normalizeDefaultJamMasuk(settings?.jamMasuk),
        overwriteExisting: false
      });
    }
  }, [isOpen, date, targetClasses.join(','), settings?.jamMasuk]);

  if (!isOpen) return null;

  const dayInfo = formatIndonesianDayAndDate(date);
  const classLabel = targetClasses.length === 1 ? `Kelas ${targetClasses[0]}` : `${targetClasses.length} Kelas`;

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      const res = await fillClassAttendanceForTp({
        date,
        targetClasses,
        defaultStatus: 'Hadir',
        exceptions: modeAState.exceptions,
        note: modeAState.note,
        time: modeAState.time,
        overwriteExisting: modeAState.overwriteExisting,
        syncJournals: true
      });
      if (res.success) {
        onSuccess?.();
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-teal-500/40 rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-teal-500/15 text-teal-300 border border-teal-500/35 shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  Rekap Cepat Presensi Tugas Mandiri (Mode A)
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-teal-500/15 text-teal-300 border border-teal-500/35 font-mono font-black text-[10px]">
                  TP
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {classLabel} • {dayInfo.day}, {dayInfo.formattedDate} ({cleanDateFormat(date)})
                {materi ? ` • "${materi}"` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <TpModeAEmbeddedPanel
          date={date}
          targetClasses={targetClasses}
          value={{ ...modeAState, enabled: true }}
          onChange={next => setModeAState({ ...next, enabled: true })}
          title="Isi Hadir (H) Sekelas + Atur Pengecualian (Sakit / Izin / Alpa / Terlambat)"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-teal-500/20 transition-all cursor-pointer"
          >
            {isSubmitting ? (
              <span>Menyimpan Presensi...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Simpan Presensi {classLabel} &amp; Sinkron Jurnal</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
