import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MeetingSituationCode } from '../../../types';
import { MEETING_SITUATION_META } from '../../../utils/meetingDetector';
import {
  X, BookOpen, Sparkles, FileText
} from 'lucide-react';

export interface SpecialPreset {
  id: string;
  scenarioNumber: 1 | 2 | 3 | 4;
  situationCode: MeetingSituationCode;
  title: string;
  shortTitle: string;
  badge: string;
  badgeColor: string;
  materiTemplate: string;
  metodeTemplate: string;
  catatanTemplate: string;
  presensiStatus: 'empty' | 'normal';
  presensiExplanation: string;
  jurnalExplanation: string;
  contohContoh: string[];
}

export const SPECIAL_PRESETS: SpecialPreset[] = [
  {
    id: 'situasi-ks',
    scenarioNumber: 1,
    situationCode: 'KS',
    title: 'Kegiatan Sekolah Non-KBM (KS)',
    shortTitle: 'Kegiatan Sekolah',
    badge: 'KS • Kegiatan Sekolah',
    badgeColor: MEETING_SITUATION_META.KS.badgeClass,
    materiTemplate: 'Kegiatan Sekolah: [Nama Agenda, misal: Peringatan Hari Besar / Classmeeting / Lomba]',
    metodeTemplate: 'Pendampingan siswa dalam agenda kegiatan bersama sekolah (Non-KBM)',
    catatanTemplate: 'KBM reguler dialihkan ke kegiatan sekolah; presensi ditandai KS (netral).',
    presensiStatus: 'empty',
    presensiExplanation: 'Kolom presensi kelas otomatis diisi simbol KS (netral) dan TIDAK dihitung sebagai Alpa maupun mempengaruhi % kehadiran.',
    jurnalExplanation: 'Catat nama kegiatan sekolah pada materi/agenda, otomatis berlabel [KS] dan tersinkron ke Rekap Matriks.',
    contohContoh: ['Peringatan Hari Besar / Upacara', 'Classmeeting / Porseni', 'Lomba Antar Kelas', 'Gladi / Pelaksanaan ANBK']
  },
  {
    id: 'situasi-dl',
    scenarioNumber: 2,
    situationCode: 'DL',
    title: 'Guru Dinas Luar / Rapat Tanpa KBM (DL)',
    shortTitle: 'Guru Dinas Luar',
    badge: 'DL • Dinas Luar',
    badgeColor: MEETING_SITUATION_META.DL.badgeClass,
    materiTemplate: 'Guru Dinas Luar / Rapat Dinas: [Nama Kegiatan / Pelatihan / Surat Tugas]',
    metodeTemplate: 'Tidak ada KBM tatap muka di kelas (Guru melaksanakan dinas luar / rapat)',
    catatanTemplate: 'Guru melaksanakan tugas dinas luar/rapat; presensi kelas ditandai DL (netral).',
    presensiStatus: 'empty',
    presensiExplanation: 'Kolom presensi kelas otomatis diisi simbol DL (netral) sehingga siswa tidak dirugikan atau ditandai Alpa.',
    jurnalExplanation: 'Catat nama kegiatan dinas luar/rapat dinas agar terdokumentasi rapi di Jurnal Mengajar & Rekap Cetak.',
    contohContoh: ['Rapat Dinas / MGMP', 'Diklat / Bimtek / Workshop', 'Tugas Luar Sekolah (Surat Tugas)', 'Pendampingan Lomba Luar']
  },
  {
    id: 'situasi-tp',
    scenarioNumber: 3,
    situationCode: 'TP',
    title: 'Dinas Luar + Guru Piket / Tugas Mandiri (TP)',
    shortTitle: 'Piket / Tugas Mandiri',
    badge: 'TP • Piket / Tugas',
    badgeColor: MEETING_SITUATION_META.TP.badgeClass,
    materiTemplate: '[Nama Materi Pokok] (Penugasan Mandiri Terstruktur / Didampingi Guru Piket)',
    metodeTemplate: 'Pemberian modul materi & penugasan terstruktur via LKS / LMS bersama Guru Piket',
    catatanTemplate: 'Guru dinas luar; pembelajaran kelas tetap berjalan dengan tugas mandiri / guru piket (TP).',
    presensiStatus: 'normal',
    presensiExplanation: 'Presensi siswa TETAP AKTIF (H/T/S/I/A) dan dihitung normal ke % kehadiran; kolom pertemuan diberi lencana TP.',
    jurnalExplanation: 'Catat pokok materi yang ditugaskan serta nama guru piket/metode pengumpulan tugas.',
    contohContoh: ['Guru dinas luar dengan guru piket pengganti', 'Penugasan lembar kerja mandiri terstruktur', 'Pembelajaran daring / asinkron terpantau']
  },
  {
    id: 'situasi-lb',
    scenarioNumber: 4,
    situationCode: 'LB',
    title: 'Hari Libur Nasional / Cuti Bersama / Tanggal Merah (LB)',
    shortTitle: 'Hari Libur Resmi',
    badge: 'LB • Hari Libur',
    badgeColor: MEETING_SITUATION_META.LB.badgeClass,
    materiTemplate: 'Hari Libur Nasional: [Nama Hari Libur / Cuti Bersama]',
    metodeTemplate: 'Tidak ada kegiatan KBM (Libur Resmi Sesuai Kalender Pendidikan)',
    catatanTemplate: 'Sesuai SKB / Kalender Pendidikan Resmi; presensi ditandai LB (netral).',
    presensiStatus: 'empty',
    presensiExplanation: 'Kolom presensi kelas otomatis diisi simbol LB (netral) dan tidak mengurangi persentase kehadiran siswa.',
    jurnalExplanation: 'Catat nama hari libur resmi agar alur pertemuan di jurnal dan matriks tetap runtut tanpa celah.',
    contohContoh: ['Libur Hari Raya / Nasional', 'Cuti Bersama Resmi', 'Libur Awal/Akhir Semester', 'Libur Khusus Sekolah']
  }
];

interface SpecialConditionGuidanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPreset?: (preset: SpecialPreset) => void;
}

export const SpecialConditionGuidanceModal: React.FC<SpecialConditionGuidanceModalProps> = ({
  isOpen,
  onClose,
  onApplyPreset
}) => {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden z-10 my-8 max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="p-5 sm:p-6 border-b border-slate-800 flex items-start justify-between gap-4 bg-slate-950">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold shrink-0 shadow-inner">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 font-mono">
                    Panduan Simbol Situasi Pertemuan
                  </span>
                  <span className="text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full font-mono">
                    KS • DL • TP • LB
                  </span>
                </div>
                <h3 className="text-lg font-black text-white mt-0.5">
                  Panduan Pengisian Presensi & Jurnal Kondisi Khusus
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Satu pintu tersinkron antara Jurnal Mengajar, Log Presensi Siswa, Rekap Matriks, CSV, dan Cetak Resmi.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Tutup Panduan"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-6 text-slate-300 text-xs">

            {/* Quick Summary Table */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h4 className="text-xs font-black text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>Daftar Kode Simbol & Dampak ke Persentase Kehadiran</span>
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-2 px-2.5 w-16 text-center">Simbol</th>
                      <th className="py-2 px-2.5">Situasi Pertemuan</th>
                      <th className="py-2 px-2.5">Dampak Presensi & %</th>
                      <th className="py-2 px-2.5">Tampilan di Rekap & Jurnal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-sans">
                    <tr className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-2.5 text-center">
                        <span className={`inline-block font-mono font-black text-xs px-2 py-0.5 rounded-lg border ${MEETING_SITUATION_META.KS.badgeClass}`}>KS</span>
                      </td>
                      <td className="py-2.5 px-2.5 font-bold text-cyan-300">Kegiatan Sekolah (Non-KBM)</td>
                      <td className="py-2.5 px-2.5 text-slate-300">Netral (tidak dihitung ke %)</td>
                      <td className="py-2.5 px-2.5 text-slate-400">Sel kelas berisi KS + catatan agenda di kaki tabel</td>
                    </tr>
                    <tr className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-2.5 text-center">
                        <span className={`inline-block font-mono font-black text-xs px-2 py-0.5 rounded-lg border ${MEETING_SITUATION_META.DL.badgeClass}`}>DL</span>
                      </td>
                      <td className="py-2.5 px-2.5 font-bold text-orange-300">Guru Dinas Luar / Rapat (Non-KBM)</td>
                      <td className="py-2.5 px-2.5 text-slate-300">Netral (tidak dihitung ke %)</td>
                      <td className="py-2.5 px-2.5 text-slate-400">Sel kelas berisi DL + keterangan dinas luar</td>
                    </tr>
                    <tr className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-2.5 text-center">
                        <span className={`inline-block font-mono font-black text-xs px-2 py-0.5 rounded-lg border ${MEETING_SITUATION_META.TP.badgeClass}`}>TP</span>
                      </td>
                      <td className="py-2.5 px-2.5 font-bold text-teal-300">Dinas Luar + Guru Piket / Tugas</td>
                      <td className="py-2.5 px-2.5 text-emerald-300 font-semibold">Aktif (H/T/S/I/A dihitung normal)</td>
                      <td className="py-2.5 px-2.5 text-slate-400">Header pertemuan berlabel P# • TP, sel tetap H/T/S/I/A</td>
                    </tr>
                    <tr className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-2.5 text-center">
                        <span className={`inline-block font-mono font-black text-xs px-2 py-0.5 rounded-lg border ${MEETING_SITUATION_META.LB.badgeClass}`}>LB</span>
                      </td>
                      <td className="py-2.5 px-2.5 font-bold text-slate-200">Hari Libur / Tanggal Merah</td>
                      <td className="py-2.5 px-2.5 text-slate-300">Netral (tidak dihitung ke %)</td>
                      <td className="py-2.5 px-2.5 text-slate-400">Sel kelas berisi LB + keterangan tanggal merah</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detailed Cards for 4 Situations */}
            <div className="space-y-4">
              <h4 className="text-xs font-black text-white uppercase tracking-wider font-mono">
                Rincian Situasi & Template Cepat
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SPECIAL_PRESETS.map((preset) => (
                  <div
                    key={preset.id}
                    className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <span className={`w-10 h-10 rounded-xl border font-mono font-black text-sm flex items-center justify-center shrink-0 ${preset.badgeColor}`}>
                          {preset.situationCode}
                        </span>
                        <div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${preset.badgeColor}`}>
                            {preset.badge}
                          </span>
                          <h5 className="text-sm font-black text-white mt-1">
                            {preset.title}
                          </h5>
                        </div>
                      </div>

                      <div className="space-y-2 text-[11px] bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                        <div>
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Presensi Siswa:</span>
                          <p className="text-slate-200 mt-0.5">{preset.presensiExplanation}</p>
                        </div>
                        <div className="pt-1 border-t border-slate-800">
                          <span className="font-bold text-slate-400 block text-[10px] uppercase">Jurnal Mengajar:</span>
                          <p className="text-slate-200 mt-0.5">{preset.jurnalExplanation}</p>
                        </div>
                      </div>

                      <div className="text-[11px] space-y-1">
                        <span className="font-bold text-slate-400 block text-[10px] uppercase">Contoh Penggunaan:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {preset.contohContoh.map(ex => (
                            <span key={ex} className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] text-slate-300">
                              {ex}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {onApplyPreset && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(preset);
                          onClose();
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Terapkan [{preset.situationCode}] {preset.shortTitle}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

          </div>

          {/* Footer */}
          <div className="p-4 sm:p-5 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-950">
            <span className="text-[11px] text-slate-400">
              Kode 2 huruf (KS, DL, TP, LB) tidak bentrok dengan status siswa (H, T, S, I, A) dan tetap jelas saat dicetak hitam-putih.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer shrink-0"
            >
              Tutup Panduan
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
