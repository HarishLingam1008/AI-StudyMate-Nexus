import {
  Activity,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  Compass,
  FileSearch,
  FileText,
  GitFork,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Menu,
  Mic,
  Moon,
  Settings,
  Sun,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LevelUpModal } from './components/LevelUpModal';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { AnalyticsView } from './components/views/AnalyticsView';
import { AnswerEvaluatorView } from './components/views/AnswerEvaluatorView';
import { AudioNotesView } from './components/views/AudioNotesView';
import { DailyChallengeView } from './components/views/DailyChallengeView';
import { DashboardView } from './components/views/DashboardView';
import { FlashcardsView } from './components/views/FlashcardsView';
import { ImageLearnView } from './components/views/ImageLearnView';
import { LeaderboardView } from './components/views/LeaderboardView';
import { LibraryView } from './components/views/LibraryView';
import { MindMapView } from './components/views/MindMapView';
import { ProfileView } from './components/views/ProfileView';
import { PyqAnalyzerView } from './components/views/PyqAnalyzerView';
import { QuizView } from './components/views/QuizView';
import { RemindersView } from './components/views/RemindersView';
import { SettingsView } from './components/views/SettingsView';
import { SocialView } from './components/views/SocialView';
import { StudyPlannerView } from './components/views/StudyPlannerView';
import { SubjectsView } from './components/views/SubjectsView';
import { TutorView } from './components/views/TutorView';
import { YouTubeAssistantView } from './components/views/YouTubeAssistantView';
import { AppProvider, useApp } from './context/AppContext';
import { getLevelInfo } from './data/gamification';
import { navLabel } from './data/i18n';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type { NavSection } from './types/app';

interface NavItemDef {
  id: NavSection;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItemDef[] }> = [
  {
    title: 'Core',
    items: [
      { id: 'overview', icon: LayoutDashboard },
      { id: 'tutor', icon: GraduationCap },
      { id: 'planner', icon: CalendarDays },
      { id: 'reminders', icon: Bell },
      { id: 'library', icon: FileText },
    ],
  },
  {
    title: 'AI Studio',
    items: [
      { id: 'pyq', icon: FileSearch },
      { id: 'evaluator', icon: CheckSquare },
      { id: 'youtube', icon: Youtube },
      { id: 'image', icon: ImageIcon },
      { id: 'mindmap', icon: GitFork },
      { id: 'audio', icon: Mic },
    ],
  },
  {
    title: 'Practice & Insights',
    items: [
      { id: 'subjects', icon: Compass },
      { id: 'quizzes', icon: BookOpen },
      { id: 'flashcards', icon: Layers },
      { id: 'analytics', icon: Activity },
      { id: 'daily', icon: CalendarCheck },
    ],
  },
  {
    title: 'Community',
    items: [
      { id: 'social', icon: Users },
      { id: 'leaderboard', icon: Trophy },
      { id: 'profile', icon: User },
      { id: 'settings', icon: Settings },
    ],
  },
];

const MOBILE_TABS: Array<{ id: NavSection; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'tutor', shortLabel: 'Tutor', icon: GraduationCap },
  { id: 'planner', shortLabel: 'Plan', icon: CalendarDays },
  { id: 'library', shortLabel: 'PDFs', icon: FileText },
  { id: 'quizzes', shortLabel: 'Quiz', icon: BookOpen },
];

const StudyMateShell: React.FC = () => {
  const {
    user,
    profile,
    activeNav,
    setActiveNav,
    openAuthModal,
    theme,
    setTheme,
    preferredLanguage,
    setPreferredLanguage,
    toast,
  } = useApp();

  const isOnline = useOnlineStatus();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 620);
    return () => clearTimeout(t);
  }, []);

  const levelInfo = getLevelInfo(profile?.totalXp || 0);
  const isDarkActive =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const navigate = (id: NavSection) => {
    setActiveNav(id);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderNavContent = (isMobile = false) => (
    <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {group.title}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigate(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 ${
                    isMobile ? 'py-2.5' : 'py-2'
                  } text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{navLabel(item.id, preferredLanguage)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F8FB] text-slate-900 dark:bg-[#131B2A] dark:text-slate-100">
      {/* Crisp brief PWA splash experience */}
      {showSplash && (
        <div
          aria-hidden="true"
          className="animate-splash-exit pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#131B2A] text-white"
        >
          <img src="/icon.svg" alt="" className="h-16 w-16 rounded-2xl shadow-xl" />
          <p className="mt-4 font-display text-xl font-bold tracking-tight">AI StudyMate</p>
        </div>
      )}

      {/* Desktop Left Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/80 bg-white lg:flex dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5 dark:border-slate-700/70">
          <img src="/icon.svg" alt="AI StudyMate" className="h-8 w-8 rounded-lg" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            AI StudyMate
          </span>
        </div>

        {renderNavContent(false)}

        {user && profile && (
          <div className="border-t border-slate-100 p-4 dark:border-slate-700/70">
            <button
              onClick={() => navigate('profile')}
              className="w-full rounded-xl bg-slate-50 p-3 text-left transition-colors hover:bg-slate-100 dark:bg-[#131B2A] dark:hover:bg-slate-800/80"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Lv. {levelInfo.level} {levelInfo.title}
                </span>
                <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                  {profile.totalXp} XP
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-blue-700"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[84vw] flex-col bg-white shadow-2xl dark:bg-[#182235]">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5 dark:border-slate-700/70">
              <div className="flex items-center gap-2.5">
                <img src="/icon.svg" alt="" className="h-7 w-7 rounded-lg" />
                <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                  AI StudyMate
                </span>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:h-16 dark:border-slate-700/70 dark:bg-[#131B2A]/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              {navLabel(activeNav, preferredLanguage)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPreferredLanguage(preferredLanguage === 'Tamil' ? 'English' : 'Tamil')}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              title="Switch English / Tamil"
            >
              {preferredLanguage === 'Tamil' ? 'EN' : 'தமிழ்'}
            </button>

            <button
              onClick={() => setTheme(isDarkActive ? 'light' : 'dark')}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle color theme"
            >
              {isDarkActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {user && profile ? (
              <button
                onClick={() => navigate('profile')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#182235] dark:text-slate-100 whitespace-nowrap"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-700 text-[11px] font-bold text-white">
                  {profile.displayName.charAt(0).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[120px] truncate">{profile.displayName}</span>
              </button>
            ) : (
              <button
                onClick={() => openAuthModal()}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1260px] flex-1 px-4 py-5 pb-24 sm:px-6 lg:py-7 lg:pb-10">
          <PWAInstallBanner />

          <div key={activeNav} className="animate-fade-up">
            {activeNav === 'overview' && <DashboardView />}
            {activeNav === 'tutor' && <TutorView />}
            {activeNav === 'planner' && <StudyPlannerView />}
            {activeNav === 'reminders' && <RemindersView />}
            {activeNav === 'library' && <LibraryView />}
            {activeNav === 'pyq' && <PyqAnalyzerView />}
            {activeNav === 'evaluator' && <AnswerEvaluatorView />}
            {activeNav === 'youtube' && <YouTubeAssistantView />}
            {activeNav === 'image' && <ImageLearnView />}
            {activeNav === 'mindmap' && <MindMapView />}
            {activeNav === 'audio' && <AudioNotesView />}
            {activeNav === 'subjects' && <SubjectsView />}
            {activeNav === 'quizzes' && <QuizView />}
            {activeNav === 'flashcards' && <FlashcardsView />}
            {activeNav === 'analytics' && <AnalyticsView />}
            {activeNav === 'daily' && <DailyChallengeView />}
            {activeNav === 'social' && <SocialView />}
            {activeNav === 'leaderboard' && <LeaderboardView />}
            {activeNav === 'profile' && <ProfileView />}
            {activeNav === 'settings' && <SettingsView />}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-700/70 dark:bg-[#182235]/95">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => navigate(tab.id)}
              className={`flex min-w-[60px] flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors ${
                active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {!isOnline && (
        <div className="no-print fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg lg:bottom-5">
          <WifiOff className="h-4 w-4" />
          Offline Mode — Cached resources remain available
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-20 right-4 z-40 max-w-xs rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl lg:bottom-5 dark:bg-white dark:text-slate-900 animate-fade-up">
          {toast}
        </div>
      )}

      <AuthModal />
      <LevelUpModal />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <StudyMateShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
