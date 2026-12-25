import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { StudentHeader } from '../components/student/StudentHeader';
import { StudentQrCardTab } from '../components/student/StudentQrCardTab';
import { StudentAttendanceTab } from '../components/student/StudentAttendanceTab';
import { StudentScheduleTab } from '../components/student/StudentScheduleTab';
import { StudentProfileTab } from '../components/student/StudentProfileTab';
import { StudentInstallPwaTab } from '../components/student/StudentInstallPwaTab';
import { StudentAnnouncementTab } from '../components/student/StudentAnnouncementTab';
import { StudentAssessmentTab } from '../components/student/StudentAssessmentTab';
import { AnnouncementPopupModal } from '../components/modals/AnnouncementPopupModal';
import { 
  QrCode as QrIcon, FileText, Calendar, 
  User, Smartphone, Sparkles, LogOut, Megaphone, Award, X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getGradeSheetDocId } from '../context/AppContext';

type StudentTab = 'kartu' | 'penilaian' | 'pengumuman' | 'riwayat' | 'jadwal' | 'profil' | 'pasang';

export const StudentPortalView: React.FC = () => {
  const { loggedInStudent, studentLogout, getUnreadAnnouncementsForStudent, gradeSheets, activeAcademicYear, settings } = useApp();
  
  // Persist active tab across reloads (default: 'kartu')
  const [activeTab, setActiveTab] = useState<StudentTab>(() => {
    try {
      const saved = localStorage.getItem('qr_presensi_student_active_tab') as StudentTab;
      const validTabs: StudentTab[] = ['kartu', 'penilaian', 'pengumuman', 'riwayat', 'jadwal', 'profil', 'pasang'];
      if (saved && validTabs.includes(saved)) {
        return saved;
      }
    } catch (e) {
      console.error('Failed to parse student active tab from localStorage:', e);
    }
    return 'kartu';
  });

  // Popup logic saat login pertama kali jika ada pengumuman belum dibaca
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [unreadForPopup, setUnreadForPopup] = useState<any[]>([]);
  const [dismissedPromoKey, setDismissedPromoKey] = useState<string>('');

  const promoNoticeKey = loggedInStudent?.promotionBadge
    ? `qr_presensi_promo_seen_${loggedInStudent.id}_${loggedInStudent.class}_${loggedInStudent.promotionBadge}`
    : '';

  const showPromoNotice = React.useMemo(() => {
    if (!promoNoticeKey || dismissedPromoKey === promoNoticeKey) return false;
    try {
      return localStorage.getItem(promoNoticeKey) !== '1';
    } catch {
      return true;
    }
  }, [promoNoticeKey, dismissedPromoKey]);

  const handleDismissPromoNotice = () => {
    if (!promoNoticeKey) return;
    try {
      localStorage.setItem(promoNoticeKey, '1');
    } catch {
      // abaikan quota
    }
    setDismissedPromoKey(promoNoticeKey);
  };

  useEffect(() => {
    if (loggedInStudent) {
      const unreadList = getUnreadAnnouncementsForStudent(loggedInStudent);
      if (unreadList.length > 0) {
        setUnreadForPopup(unreadList);
        setIsPopupOpen(true);
      }
    }
  }, [loggedInStudent, getUnreadAnnouncementsForStudent]);

  useEffect(() => {
    try {
      localStorage.setItem('qr_presensi_student_active_tab', activeTab);
    } catch (e) {
      console.error('Failed to save student active tab to localStorage:', e);
    }
  }, [activeTab]);

  // Check missed assessment count to display a notification badge on 'penilaian' tab
  const missedAssessmentCount = React.useMemo(() => {
    if (!loggedInStudent) return 0;
    const sem = activeAcademicYear?.semester || settings.semester || '1 (Ganjil)';
    const ta = activeAcademicYear?.name || settings.tahunAjaran || '2025/2026';
    const docId = getGradeSheetDocId(loggedInStudent.class, sem, ta);
    const legacyKey = `qr_presensi_grades_${loggedInStudent.class}_${sem}_${ta.replace('/', '-')}`;
    
    let sheet = gradeSheets.find(g => 
      g.id === docId || 
      g.id === legacyKey || 
      (g.kelas === loggedInStudent.class && g.semester === sem && g.tahunAjaran === ta)
    );
    if (!sheet) {
      try {
        const local = localStorage.getItem(legacyKey) || localStorage.getItem(docId);
        if (local) sheet = JSON.parse(local);
      } catch (e) {}
    }
    if (!sheet) return 0;

    const studentGrades = sheet.studentGrades?.[loggedInStudent.id];
    const uhMeta = sheet.uhMeta || {};
    const statusMap = sheet.studentAssessmentStatus || {};

    let missed = 0;
    const allStudentGrades = sheet.studentGrades || {};
    const uhIndices = [1, 2, 3, 4, 5, 6];
    uhIndices.forEach(idx => {
      const key = `uh${idx}` as const;
      const metaDate = uhMeta[idx]?.date;
      const hasDate = Boolean(metaDate && metaDate.trim() !== '');
      if (!hasDate) return;

      const hasAnyClassScore = Object.values(allStudentGrades).some(g => {
        const sc = g?.[key];
        return sc !== undefined && sc !== null && sc.trim() !== '';
      });
      const explicit = statusMap[`${loggedInStudent.id}_${key}`];
      const isUhActive = hasDate && (hasAnyClassScore || Boolean(explicit?.status));

      if (isUhActive) {
        if (explicit) {
          if (explicit.status === 'Belum Mengikuti' || explicit.status === 'Perlu Susulan') missed++;
        } else {
          const score = studentGrades?.[key];
          if (!score || score.trim() === '') missed++;
        }
      }
    });

    ['uts', 'uas'].forEach(key => {
      const explicit = statusMap[`${loggedInStudent.id}_${key}`];
      if (explicit) {
        if (explicit.status === 'Belum Mengikuti' || explicit.status === 'Perlu Susulan') missed++;
      }
    });

    return missed;
  }, [loggedInStudent, gradeSheets, activeAcademicYear, settings]);

  if (!loggedInStudent) {
    return null;
  }

  const unreadCount = getUnreadAnnouncementsForStudent(loggedInStudent).length;

  const TABS: { id: StudentTab; label: string; icon: React.FC<{ className?: string }>; badge?: number }[] = [
    { id: 'kartu', label: 'Kartu QR', icon: QrIcon },
    { id: 'penilaian', label: 'Status Ulangan', icon: Award, badge: missedAssessmentCount },
    { id: 'pengumuman', label: 'Pengumuman', icon: Megaphone, badge: unreadCount },
    { id: 'riwayat', label: 'Riwayat Presensi', icon: FileText },
    { id: 'jadwal', label: 'Jadwal & Agenda', icon: Calendar },
    { id: 'profil', label: 'Profil Saya', icon: User },
    { id: 'pasang', label: 'Pasang App', icon: Smartphone },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-slate-950 pb-20 sm:pb-8 relative">
      {/* Full-Page Dynamic Atmospheric Ambient Glows */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div 
          className="absolute -top-40 -right-40 w-[550px] h-[550px] rounded-full blur-3xl opacity-10 dark:opacity-20 transition-all duration-700 ease-in-out pointer-events-none"
          style={{ backgroundColor: 'var(--color-accent)' }}
        />
        <div 
          className="absolute top-1/3 -left-48 w-[450px] h-[450px] rounded-full blur-3xl opacity-5 dark:opacity-15 transition-all duration-700 ease-in-out pointer-events-none"
          style={{ backgroundColor: 'var(--color-accent)' }}
        />
      </div>

      {/* Auto Popup Modal on Login if there are unread announcements */}
      <AnnouncementPopupModal
        isOpen={isPopupOpen}
        onClose={() => setIsPopupOpen(false)}
        announcements={unreadForPopup}
        currentStudent={loggedInStudent}
      />

      {/* Top Student Header */}
      <div className="relative z-10">
        <StudentHeader 
          student={loggedInStudent}
          onOpenProfile={() => setActiveTab('profil')}
          onOpenInstall={() => setActiveTab('pasang')}
          onNavigateToTab={(tab) => setActiveTab(tab)}
        />
      </div>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-6 relative z-10">
        {/* Desktop / Tablet Navigation Pills */}
        <div className="hidden sm:flex items-center justify-center">
          <div className="flex bg-white/90 dark:bg-slate-900 backdrop-blur-md p-1.5 rounded-2xl border border-slate-300 dark:border-slate-700/80 shadow-md gap-1.5">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive 
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/50' 
                      : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-200 dark:hover:text-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {Boolean(tab.badge && tab.badge > 0) && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500 text-white animate-pulse">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notifikasi Penempatan / Kenaikan Kelas Baru */}
        {showPromoNotice && loggedInStudent.promotionBadge && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 rounded-2xl p-4 flex items-start justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200">
                  Pembaruan Kelas: Anda kini terdaftar di kelas <span className="underline">{loggedInStudent.class}</span>
                </p>
                <p className="text-[11px] sm:text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  {loggedInStudent.promotionBadge}. Silakan cek kembali Kartu QR dan menu Jadwal &amp; Agenda terbaru Anda.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismissPromoNotice}
              aria-label="Tutup pemberitahuan"
              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-200/60 dark:text-emerald-300 dark:hover:bg-emerald-800/50 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Tab Content with Motion transitions */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === 'kartu' && <StudentQrCardTab student={loggedInStudent} />}
            {activeTab === 'penilaian' && <StudentAssessmentTab student={loggedInStudent} />}
            {activeTab === 'pengumuman' && <StudentAnnouncementTab student={loggedInStudent} />}
            {activeTab === 'riwayat' && <StudentAttendanceTab student={loggedInStudent} />}
            {activeTab === 'jadwal' && <StudentScheduleTab student={loggedInStudent} />}
            {activeTab === 'profil' && <StudentProfileTab student={loggedInStudent} />}
            {activeTab === 'pasang' && <StudentInstallPwaTab />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation Bar (App Experience) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/98 backdrop-blur-lg border-t border-slate-200 dark:border-slate-700 px-2 py-2 flex items-center justify-around shadow-2xl">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center py-1 px-2 rounded-xl text-[10px] font-semibold transition-all cursor-pointer ${
                isActive 
                  ? 'text-emerald-700 dark:text-emerald-400 font-black scale-105' 
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <div className={`p-1.5 rounded-xl relative ${
                isActive 
                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-500/25 dark:text-emerald-400 dark:border-emerald-500/40' 
                  : ''
              }`}>
                <Icon className="w-5 h-5" />
                {Boolean(tab.badge && tab.badge > 0) && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
                )}
              </div>
              <span className="mt-1 leading-tight">{tab.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
