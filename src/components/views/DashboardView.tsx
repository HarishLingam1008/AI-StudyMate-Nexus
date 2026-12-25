import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  Target,
  TrendingUp,
  Trophy,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { BADGES, getLevelInfo, getTodayKey } from '../../data/gamification';
import { uiStr } from '../../data/i18n';
import { HERO_IMAGE } from '../../data/subjects';
import type { DifficultyLevel } from '../../types/app';

const STREAK_CELEBRATED_KEY = 'studymate_streak_celebrated_date_v1';

const STREAK_SPARKS: ReadonlyArray<{ x: string; y: string; color: string; delay: string }> = [
  { x: '-22px', y: '-18px', color: 'bg-amber-400', delay: '0ms' },
  { x: '0px', y: '-26px', color: 'bg-orange-500', delay: '40ms' },
  { x: '22px', y: '-16px', color: 'bg-amber-300', delay: '70ms' },
  { x: '25px', y: '8px', color: 'bg-emerald-400', delay: '50ms' },
  { x: '-24px', y: '10px', color: 'bg-orange-400', delay: '90ms' },
  { x: '0px', y: '24px', color: 'bg-amber-500', delay: '60ms' },
];

export const DashboardView: React.FC = () => {
  const {
    user,
    profile,
    documents,
    allSubjects,
    quizAttempts,
    studyPlans,
    evaluations,
    activities,
    preferredLanguage,
    toggleStudyTask,
    setActiveNav,
    setQuizPreset,
    openAuthModal,
  } = useApp();

  const todayKey = getTodayKey();
  const totalXp = profile?.totalXp || 0;
  const levelInfo = getLevelInfo(totalXp);
  const dailyGoalXp = profile?.dailyGoalXp || 100;
  const dailyGoalMinutes = profile?.dailyGoalMinutes || 60;
  const accuracy =
    profile && profile.totalQuestions > 0
      ? Math.round((profile.correctAnswers / profile.totalQuestions) * 100)
      : 0;
  const todayCompleted = quizAttempts.some(
    (a) => a.isDailyChallenge && a.challengeDate === todayKey
  );

  const [celebratingStreak, setCelebratingStreak] = useState(false);
  const [celebrationTick, setCelebrationTick] = useState(0);

  const triggerStreakCelebration = useCallback(() => {
    setCelebrationTick((tick) => tick + 1);
    setCelebratingStreak(true);
  }, []);

  useEffect(() => {
    if (!todayCompleted) return;
    let alreadyCelebrated = false;
    try {
      alreadyCelebrated = localStorage.getItem(STREAK_CELEBRATED_KEY) === todayKey;
      if (!alreadyCelebrated) {
        localStorage.setItem(STREAK_CELEBRATED_KEY, todayKey);
      }
    } catch {
      // Ignore storage access errors in restricted browser contexts
    }
    if (!alreadyCelebrated) {
      triggerStreakCelebration();
    }
  }, [todayCompleted, todayKey, triggerStreakCelebration]);

  useEffect(() => {
    if (!celebratingStreak) return;
    const timer = window.setTimeout(() => setCelebratingStreak(false), 1450);
    return () => window.clearTimeout(timer);
  }, [celebratingStreak, celebrationTick]);

  // Today's real XP earned from activities
  const todayXp = useMemo(() => {
    return activities
      .filter((a) => a.createdAt.slice(0, 10) === todayKey)
      .reduce((s, a) => s + a.xpEarned, 0);
  }, [activities, todayKey]);
  const goalPct = Math.min(100, Math.round((todayXp / Math.max(1, dailyGoalXp)) * 100));

  // Today's scheduled planner tasks
  const todayTasks = useMemo(() => {
    return studyPlans.flatMap((p) =>
      p.tasks
        .filter((t) => t.date === todayKey)
        .map((t) => ({ planId: p.id, task: t }))
    );
  }, [studyPlans, todayKey]);

  const totalCompletedLessons = useMemo(() => {
    return studyPlans.reduce((sum, p) => sum + p.tasks.filter((t) => t.completed).length, 0);
  }, [studyPlans]);

  const totalStudyHours = ((profile?.studyMinutes || 0) / 60).toFixed(1);

  // Weekly XP chart from actual activities/quizzes
  const weeklySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; xp: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      const matching = quizAttempts.filter((a) => a.createdAt.slice(0, 10) === key);
      const actXp = activities
        .filter((a) => a.createdAt.slice(0, 10) === key && a.type !== 'quiz' && a.type !== 'daily')
        .reduce((s, a) => s + a.xpEarned, 0);
      days.push({
        key,
        label,
        xp: matching.reduce((s, a) => s + a.xpEarned, 0) + actXp,
      });
    }
    return days;
  }, [quizAttempts, activities]);

  // Weekly challenge progress
  const weeklyQuizzes = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
    return quizAttempts.filter((a) => new Date(a.createdAt).getTime() >= cutoff).length;
  }, [quizAttempts]);

  // Real subject performance from quizAttempts + evaluations
  const subjectStats = useMemo(() => {
    const map = new Map<string, { subject: string; totalQ: number; correct: number; quizzes: number }>();
    for (const a of quizAttempts) {
      const prev = map.get(a.subject) || { subject: a.subject, totalQ: 0, correct: 0, quizzes: 0 };
      prev.totalQ += a.totalQuestions;
      prev.correct += a.correctCount;
      prev.quizzes += 1;
      map.set(a.subject, prev);
    }
    return Array.from(map.values())
      .map((s) => ({
        fullSubject: s.subject,
        accuracy: s.totalQ > 0 ? Math.round((s.correct / s.totalQ) * 100) : 0,
        quizzes: s.quizzes,
      }))
      .sort((a, b) => b.quizzes - a.quizzes);
  }, [quizAttempts]);

  const accuracyTrend = useMemo(() => {
    return [...quizAttempts]
      .slice(0, 10)
      .reverse()
      .map((a, i) => ({
        attempt: `#${i + 1}`,
        accuracy: a.accuracy,
      }));
  }, [quizAttempts]);

  const strong = subjectStats.filter((s) => s.accuracy >= 80);
  const weak = subjectStats.filter((s) => s.accuracy < 65);
  const nextDiff = (acc: number): DifficultyLevel =>
    acc >= 85 ? 'Advanced' : acc >= 70 ? 'Intermediate' : 'Beginner';

  return (
    <div className="space-y-6">
      {/* Hero Split */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {user && profile
                  ? `Level ${levelInfo.level} · ${levelInfo.title}`
                  : 'AI-Powered Learning Platform'}
              </p>
              <h1
                className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                {user && profile
                  ? `${uiStr('welcomeBack', preferredLanguage)}, ${profile.displayName.split(' ')[0]}`
                  : uiStr('heroTitle', preferredLanguage)}
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Study with your AI Tutor in English or Tamil, build daily exam schedules, analyze PYQs, evaluate written answers, turn images, audio, and videos into notes, and track real mastery.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={() => setActiveNav('tutor')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                <GraduationCap className="h-4 w-4" />
                Ask AI Tutor
              </button>
              <button
                onClick={() => setActiveNav('library')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-[#131B2A] dark:text-slate-100 whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Upload PDF
              </button>
              <button
                onClick={() => setActiveNav('quizzes')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-[#131B2A] dark:text-slate-100 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                Smart Quiz
              </button>
              {!user && (
                <button
                  onClick={() => openAuthModal()}
                  className="text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400 px-1 whitespace-nowrap"
                >
                  {uiStr('signInToSync', preferredLanguage)}
                </button>
              )}
            </div>
          </div>

          <div className="relative min-h-[200px] overflow-hidden bg-slate-100 dark:bg-slate-800">
            <img
              src={HERO_IMAGE}
              alt="AI StudyMate learning workspace"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Daily Goal + Weekly Challenge */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {uiStr('todayGoal', preferredLanguage)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Target: {dailyGoalXp} XP · {dailyGoalMinutes} min/day
              </p>
            </div>
            <span className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {todayXp}/{dailyGoalXp} XP
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-700 transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {goalPct >= 100
              ? 'Daily XP goal reached! Keep building momentum.'
              : `Weekly challenge: ${Math.min(5, weeklyQuizzes)}/5 quizzes completed this week.`}
          </p>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {todayCompleted ? "Today's Challenge Done" : 'Daily Knowledge Challenge Ready'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {todayCompleted
                  ? 'Streak protected. Check back tomorrow for fresh questions.'
                  : '5 mixed questions to earn bonus XP and maintain your streak.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveNav('daily')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 whitespace-nowrap"
          >
            {todayCompleted ? 'View' : 'Start'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* KPI Strip — 100% real data */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Total XP',
            value: totalXp.toLocaleString(),
            sub: `Lv. ${levelInfo.level} · ${levelInfo.title}`,
            icon: Trophy,
          },
          {
            label: uiStr('totalStudyHours', preferredLanguage),
            value: `${totalStudyHours}h`,
            sub: `${profile?.studyMinutes || 0} min · ${totalCompletedLessons} ${uiStr('completedTasks', preferredLanguage).toLowerCase()}`,
            icon: Clock,
          },
          {
            label: 'Overall Accuracy',
            value: `${accuracy}%`,
            sub: `${profile?.totalQuizzes || quizAttempts.length} quizzes · ${evaluations.length} evals`,
            icon: TrendingUp,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{kpi.label}</span>
                <Icon className="h-4 w-4" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {kpi.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {kpi.sub}
              </p>
            </div>
          );
        })}

        {/* Learning Streak KPI with celebratory pulse & replay micro-interaction */}
        <div
          role={todayCompleted ? 'button' : undefined}
          tabIndex={todayCompleted ? 0 : undefined}
          onClick={() => {
            if (todayCompleted) triggerStreakCelebration();
          }}
          onKeyDown={(e) => {
            if (todayCompleted && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              triggerStreakCelebration();
            }
          }}
          aria-label={
            todayCompleted
              ? `Learning Streak ${profile?.streakDays || 0} days, protected today. Press Enter or click to replay celebration.`
              : undefined
          }
          title={todayCompleted ? 'Click to replay streak celebration' : undefined}
          className={`group relative overflow-visible rounded-2xl border p-5 text-left transition-colors ${
            todayCompleted
              ? 'cursor-pointer border-amber-300/90 bg-gradient-to-br from-amber-50/80 via-white to-orange-50/40 hover:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 dark:border-amber-500/45 dark:from-[#262019] dark:via-[#182235] dark:to-[#1d2233] dark:hover:border-amber-400/70'
              : 'border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-medium ${
                todayCompleted ? 'text-amber-800 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Learning Streak
            </span>

            <span className="relative flex h-7 w-7 shrink-0 items-center justify-center">
              {todayCompleted && (
                <span
                  aria-hidden="true"
                  className="animate-streak-ambient pointer-events-none absolute inset-0 rounded-full bg-amber-400/35 dark:bg-amber-400/25"
                />
              )}
              {celebratingStreak && (
                <React.Fragment key={`fx-${celebrationTick}`}>
                  <span
                    aria-hidden="true"
                    className="animate-streak-ring pointer-events-none absolute inset-0 rounded-full border-2 border-amber-500/80 dark:border-amber-400/80"
                  />
                  <span
                    aria-hidden="true"
                    className="animate-streak-ring-delay pointer-events-none absolute inset-0 rounded-full border border-orange-400/70 dark:border-orange-300/60"
                  />
                  {STREAK_SPARKS.map((spark, idx) => (
                    <span
                      key={idx}
                      aria-hidden="true"
                      className={`animate-streak-spark pointer-events-none absolute h-1.5 w-1.5 rounded-full ${spark.color}`}
                      style={
                        {
                          '--spark-x': spark.x,
                          '--spark-y': spark.y,
                          animationDelay: spark.delay,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </React.Fragment>
              )}
              <span
                key={celebratingStreak ? `badge-${celebrationTick}` : 'badge-idle'}
                className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full transition-transform duration-200 ${
                  todayCompleted
                    ? `bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm shadow-amber-500/30 group-hover:scale-110 group-hover:-rotate-6 ${
                        celebratingStreak ? 'animate-streak-pop' : ''
                      }`
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Flame
                  className={`h-4 w-4 ${
                    todayCompleted ? 'fill-amber-200/80 text-white' : ''
                  }`}
                />
              </span>
            </span>
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <p
              key={celebratingStreak ? `num-${celebrationTick}` : 'num-idle'}
              className={`font-mono text-2xl font-bold tabular-nums ${
                todayCompleted
                  ? `text-amber-700 dark:text-amber-300 ${celebratingStreak ? 'animate-streak-number' : ''}`
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {profile?.streakDays || 0}d
            </p>
            {todayCompleted && (
              <span
                aria-live="polite"
                className={`text-[11px] font-semibold transition-colors ${
                  celebratingStreak
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700/90 dark:text-amber-300/90'
                }`}
              >
                {celebratingStreak ? 'Streak locked in!' : 'Protected today'}
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Best {profile?.longestStreak || 0}d · {profile?.badges.length || 0}/{BADGES.length} badges
          </p>
        </div>
      </section>

      {/* Today's Scheduled Tasks + Quick Tool Launch */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {uiStr('todaySchedule', preferredLanguage)}
            </h3>
            <button
              onClick={() => setActiveNav('planner')}
              className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              Open Planner
            </button>
          </div>
          {todayTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No tasks scheduled for today. Generate a personalized exam plan in Study Planner.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {todayTasks.slice(0, 6).map(({ planId, task }) => (
                <button
                  key={task.id}
                  onClick={() => void toggleStudyTask(planId, task.id)}
                  className="flex w-full items-start gap-3 py-2.5 text-left"
                >
                  {task.completed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-medium ${
                        task.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.topic}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {task.subject} · {task.durationMinutes} min · {task.taskType}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {uiStr('recommendedNext', preferredLanguage)}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Jump into any AI learning studio or revise detected weak topics
          </p>

          <div className="mt-3 space-y-2.5">
            {weak.slice(0, 2).map((w) => (
              <div
                key={w.fullSubject}
                className="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/20"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Revise {w.fullSubject}</p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">{w.accuracy}% accuracy — practice fundamentals</p>
                </div>
                <button
                  onClick={() => {
                    const found = allSubjects.find((s) => s.name === w.fullSubject);
                    setQuizPreset({ subjectId: found?.id, difficulty: nextDiff(w.accuracy) });
                    setActiveNav('quizzes');
                  }}
                  className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  Practice
                </button>
              </div>
            ))}
            {[
              { id: 'pyq' as const, title: 'PYQ Analyzer', sub: 'Upload past papers & inspect frequency' },
              { id: 'evaluator' as const, title: 'AI Answer Evaluator', sub: 'Grade 2/5/10/13 mark written answers' },
              { id: 'mindmap' as const, title: 'Mind Map Generator', sub: 'Visualize topics & PDFs interactively' },
              { id: 'audio' as const, title: 'Audio-to-Notes', sub: 'Transcribe lecture recordings into notes' },
            ].slice(0, weak.length > 0 ? 2 : 4).map((tool) => (
              <button
                key={tool.id}
                onClick={() => setActiveNav(tool.id)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 dark:border-slate-700/60 dark:bg-[#131B2A] dark:hover:border-blue-700"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tool.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{tool.sub}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Weekly Learning Progress
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">XP earned across quizzes and study tools</p>
          <div className="mt-4 h-52 w-full">
            {weeklySeries.every((d) => d.xp === 0) ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Complete a quiz, tutor chat, or task to plot weekly XP.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={34} />
                  <Tooltip />
                  <Bar dataKey="xp" name="XP Earned" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Accuracy Trend
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Recent quiz performance</p>
            </div>
            <button
              onClick={() => setActiveNav('analytics')}
              className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              Weakness Report
            </button>
          </div>
          <div className="mt-4 h-52 w-full">
            {accuracyTrend.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Your accuracy trend will appear after completing quizzes.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={accuracyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="attempt" tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={34} />
                  <Tooltip />
                  <Line type="monotone" dataKey="accuracy" name="Accuracy %" stroke="#059669" strokeWidth={2.5} dot={{ r: 4, fill: '#059669' }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Strong/Weak Snapshot + Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {uiStr('strongTopics', preferredLanguage)} &amp; {uiStr('weakTopics', preferredLanguage)}
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-emerald-50/60 p-3.5 dark:bg-emerald-950/20">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                {uiStr('strongTopics', preferredLanguage)} (≥80%)
              </p>
              {strong.length ? (
                <ul className="mt-1.5 space-y-1 text-xs text-slate-800 dark:text-slate-200">
                  {strong.slice(0, 4).map((s) => (
                    <li key={s.fullSubject} className="flex justify-between">
                      <span className="truncate">{s.fullSubject}</span>
                      <span className="font-mono tabular-nums font-semibold">{s.accuracy}%</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">None recorded yet</p>
              )}
            </div>
            <div className="rounded-xl bg-amber-50/60 p-3.5 dark:bg-amber-950/20">
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                {uiStr('weakTopics', preferredLanguage)} (&lt;65%)
              </p>
              {weak.length ? (
                <ul className="mt-1.5 space-y-1 text-xs text-slate-800 dark:text-slate-200">
                  {weak.slice(0, 4).map((w) => (
                    <li key={w.fullSubject} className="flex justify-between">
                      <span className="truncate">{w.fullSubject}</span>
                      <span className="font-mono tabular-nums font-semibold">{w.accuracy}%</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">None detected yet</p>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Recent Activity
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {documents.length} PDFs · {profile?.badges.length || 0}/{BADGES.length} badges
              </p>
            </div>
            <button
              onClick={() => setActiveNav('profile')}
              className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              Profile
            </button>
          </div>
          {activities.length === 0 ? (
            <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Your learning activities will appear here.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-700/60">
              {activities.slice(0, 5).map((act) => (
                <div key={act.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {act.type === 'document' ? (
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : act.type === 'badge' || act.type === 'level' ? (
                      <Award className="h-4 w-4 shrink-0 text-amber-500" />
                    ) : (
                      <Target className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{act.title}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{act.detail}</p>
                    </div>
                  </div>
                  {act.xpEarned > 0 && (
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{act.xpEarned} XP
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
