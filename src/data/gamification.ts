import type { DifficultyLevel, UserProfile } from '../types/app';

export interface LevelDef {
  level: number;
  title: string;
  minXp: number;
}

export const LEVELS: LevelDef[] = [
  { level: 1, title: 'Beginner', minXp: 0 },
  { level: 2, title: 'Learner', minXp: 150 },
  { level: 3, title: 'Explorer', minXp: 400 },
  { level: 4, title: 'Achiever', minXp: 800 },
  { level: 5, title: 'Knowledge Seeker', minXp: 1400 },
  { level: 6, title: 'Scholar', minXp: 2200 },
  { level: 7, title: 'Expert', minXp: 3300 },
  { level: 8, title: 'Master', minXp: 4800 },
  { level: 9, title: 'Champion', minXp: 6800 },
  { level: 10, title: 'Grandmaster', minXp: 9500 },
];

export const XP_PER_CORRECT: Record<DifficultyLevel, number> = {
  Beginner: 10,
  Intermediate: 20,
  Advanced: 30,
  Expert: 50,
};

export const QUIZ_COMPLETION_BONUS = 20;
export const PERFECT_QUIZ_BONUS = 50;
export const DAILY_ACTIVITY_BONUS = 10;

export function getLevelInfo(totalXp: number) {
  let current = LEVELS[0];
  for (const lvl of LEVELS) {
    if (totalXp >= lvl.minXp) current = lvl;
  }
  const next = LEVELS.find((l) => l.level === current.level + 1) || null;
  const span = next ? next.minXp - current.minXp : 1;
  const progressPct = next ? Math.min(100, Math.round(((totalXp - current.minXp) / span) * 100)) : 100;
  return {
    level: current.level,
    title: current.title,
    currentMinXp: current.minXp,
    nextMinXp: next ? next.minXp : current.minXp,
    nextTitle: next ? next.title : null,
    xpToNext: next ? Math.max(0, next.minXp - totalXp) : 0,
    progressPct,
  };
}

export function calculateQuizXp(params: {
  difficulty: DifficultyLevel;
  correctCount: number;
  totalQuestions: number;
  isFirstActivityToday: boolean;
  alreadyRewardedSession?: boolean;
}): { questionXp: number; completionBonus: number; perfectBonus: number; dailyBonus: number; total: number } {
  if (params.alreadyRewardedSession) {
    return { questionXp: 0, completionBonus: 0, perfectBonus: 0, dailyBonus: 0, total: 0 };
  }
  const questionXp = params.correctCount * XP_PER_CORRECT[params.difficulty];
  const completionBonus = params.totalQuestions > 0 ? QUIZ_COMPLETION_BONUS : 0;
  const perfectBonus = params.totalQuestions > 0 && params.correctCount === params.totalQuestions ? PERFECT_QUIZ_BONUS : 0;
  const dailyBonus = params.isFirstActivityToday ? DAILY_ACTIVITY_BONUS : 0;
  return {
    questionXp,
    completionBonus,
    perfectBonus,
    dailyBonus,
    total: questionXp + completionBonus + perfectBonus + dailyBonus,
  };
}

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold';
}

export const BADGES: BadgeDef[] = [
  { id: 'first-quiz', title: 'First Quiz Completed', description: 'Complete your very first quiz session.', tier: 'bronze' },
  { id: 'first-perfect', title: 'First Perfect Score', description: 'Score 100% on any quiz.', tier: 'silver' },
  { id: 'q-100', title: '100 Questions Answered', description: 'Attempt 100 questions across subjects.', tier: 'bronze' },
  { id: 'q-500', title: '500 Questions Answered', description: 'Attempt 500 questions across subjects.', tier: 'silver' },
  { id: 'q-1000', title: '1000 Questions Answered', description: 'Attempt 1,000 questions across subjects.', tier: 'gold' },
  { id: 'streak-5', title: '5-Day Learning Streak', description: 'Study 5 consecutive days in a row.', tier: 'bronze' },
  { id: 'streak-7', title: '7-Day Learning Streak', description: 'Maintain a full week of daily learning.', tier: 'silver' },
  { id: 'streak-30', title: '30-Day Learning Streak', description: 'Keep studying for 30 straight days.', tier: 'gold' },
  { id: 'subject-master', title: 'Subject Master', description: 'Score 90%+ accuracy on 3+ quizzes in one subject.', tier: 'gold' },
  { id: 'consistent-learner', title: 'Consistent Learner', description: 'Complete at least 10 quiz sessions.', tier: 'silver' },
  { id: 'quiz-champion', title: 'Quiz Champion', description: 'Reach Level 6 (Scholar) or higher.', tier: 'gold' },
  { id: 'knowledge-explorer', title: 'Knowledge Explorer', description: 'Practice across 5 or more distinct subjects.', tier: 'silver' },
];

export function evaluateNewBadges(
  profile: UserProfile,
  opts: {
    justScoredPerfect: boolean;
    distinctSubjectsCount: number;
    hasSubjectMastery: boolean;
  }
): string[] {
  const existing = new Set(profile.badges);
  const unlocked: string[] = [];
  const check = (id: string, condition: boolean) => {
    if (condition && !existing.has(id)) unlocked.push(id);
  };

  check('first-quiz', profile.totalQuizzes >= 1);
  check('first-perfect', opts.justScoredPerfect);
  check('q-100', profile.totalQuestions >= 100);
  check('q-500', profile.totalQuestions >= 500);
  check('q-1000', profile.totalQuestions >= 1000);
  check('streak-5', profile.longestStreak >= 5);
  check('streak-7', profile.longestStreak >= 7);
  check('streak-30', profile.longestStreak >= 30);
  check('subject-master', opts.hasSubjectMastery);
  check('consistent-learner', profile.totalQuizzes >= 10);
  check('quiz-champion', profile.level >= 6);
  check('knowledge-explorer', opts.distinctSubjectsCount >= 5);

  return unlocked;
}

export function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getYesterdayKey(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
