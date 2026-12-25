import {
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  Loader2,
  RefreshCw,
  Trophy,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getTodayKey } from '../../data/gamification';
import { ApiClientError, postJson } from '../../lib/apiClient';

interface DailyQuestion {
  subject: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

interface StoredDailySession {
  date: string;
  theme: string;
  questions: DailyQuestion[];
  idx: number;
  answers: Record<number, string>;
  startMs: number;
}

const DAILY_CACHE_PREFIX = 'studymate_daily_challenge_v1';

function readStoredChallenge(key: string, today: string): StoredDailySession | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDailySession>;
    if (
      parsed.date !== today ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length === 0
    ) {
      return null;
    }
    return {
      date: parsed.date,
      theme: typeof parsed.theme === 'string' && parsed.theme ? parsed.theme : 'Daily Cross-Subject Challenge',
      questions: parsed.questions,
      idx: typeof parsed.idx === 'number' ? Math.max(0, Math.min(parsed.questions.length - 1, parsed.idx)) : 0,
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      startMs: typeof parsed.startMs === 'number' && parsed.startMs > 0 ? parsed.startMs : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeStoredChallenge(key: string, session: StoredDailySession): void {
  try {
    localStorage.setItem(key, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredChallenge(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function formatFriendlyError(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.errorCode === 'TIMEOUT_ERROR') {
      return 'Preparing today’s challenge took too long. Please tap Retry to try again.';
    }
    if (err.errorCode === 'NOT_FOUND') {
      return 'The Daily Challenge API endpoint (/api/daily-challenge) could not be found. Ensure the backend is deployed and refresh the app.';
    }
    if (err.errorCode === 'MISSING_API_KEY') {
      return 'The AI service is not configured on the server yet (missing GEMINI_API_KEY).';
    }
    return err.message;
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Unable to start today’s challenge. Please try again.';
}

export const DailyChallengeView: React.FC = () => {
  const { quizAttempts, recordQuizCompletion, user, authReady, getIdToken, openAuthModal } = useApp();
  const today = getTodayKey();
  const storageKey = `${DAILY_CACHE_PREFIX}:${user?.uid || 'guest'}:${today}`;

  const alreadyCompleted = quizAttempts.find(
    (a) => a.isDailyChallenge && a.challengeDate === today
  );

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState('');
  const [questions, setQuestions] = useState<DailyQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [done, setDone] = useState<{ correct: number; total: number; xpEarned: number } | null>(null);
  const [startMs, setStartMs] = useState(0);

  const inFlightRef = useRef(false);

  // Restore any in-progress real challenge session for today after refresh/re-login
  useEffect(() => {
    if (!authReady || alreadyCompleted) return;
    const saved = readStoredChallenge(storageKey, today);
    if (saved) {
      setTheme(saved.theme);
      setQuestions(saved.questions);
      setIdx(saved.idx);
      setAnswers(saved.answers);
      setStartMs(saved.startMs);
    } else {
      setTheme('');
      setQuestions([]);
      setIdx(0);
      setAnswers({});
      setStartMs(0);
    }
  }, [authReady, storageKey, today, alreadyCompleted]);

  // Persist mid-challenge progress locally so page refresh resumes without re-generating
  useEffect(() => {
    if (!authReady || questions.length === 0 || done || alreadyCompleted) return;
    writeStoredChallenge(storageKey, {
      date: today,
      theme,
      questions,
      idx,
      answers,
      startMs: startMs || Date.now(),
    });
  }, [authReady, storageKey, today, theme, questions, idx, answers, startMs, done, alreadyCompleted]);

  const loadChallenge = useCallback(async () => {
    // Guard against duplicate concurrent generation requests
    if (inFlightRef.current || alreadyCompleted) return;

    // Reuse cached real challenge generated today if present
    const cached = readStoredChallenge(storageKey, today);
    if (cached && cached.questions.length > 0) {
      setError(null);
      setTheme(cached.theme);
      setQuestions(cached.questions);
      setIdx(cached.idx);
      setAnswers(cached.answers);
      setStartMs(cached.startMs);
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (user) {
        try {
          const token = await getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Proceed cleanly without blocking if token refresh transiently fails
        }
      }

      const data = await postJson<{ theme?: string; questions?: DailyQuestion[] }>(
        '/api/daily-challenge',
        { date: today },
        { headers, timeoutMs: 40000, retries: 2 }
      );

      const loadedQuestions = Array.isArray(data.questions) ? data.questions : [];
      if (loadedQuestions.length === 0) {
        throw new ApiClientError(
          'No challenge questions were returned by the server. Please try again.',
          502,
          'EMPTY_CHALLENGE'
        );
      }

      const nextTheme =
        typeof data.theme === 'string' && data.theme.trim()
          ? data.theme.trim()
          : 'Daily Cross-Subject Challenge';
      const nowMs = Date.now();

      setTheme(nextTheme);
      setQuestions(loadedQuestions);
      setIdx(0);
      setAnswers({});
      setDone(null);
      setStartMs(nowMs);
      writeStoredChallenge(storageKey, {
        date: today,
        theme: nextTheme,
        questions: loadedQuestions,
        idx: 0,
        answers: {},
        startMs: nowMs,
      });
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [alreadyCompleted, getIdToken, storageKey, today, user]);

  const finishChallenge = async () => {
    if (submitting || alreadyCompleted || questions.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      let correct = 0;
      questions.forEach((q, i) => {
        if (answers[i] === q.correctAnswer) correct += 1;
      });
      const res = await recordQuizCompletion({
        subject: 'Daily Challenge',
        topic: theme || 'Mixed Subjects',
        difficulty: 'Intermediate',
        totalQuestions: questions.length,
        correctCount: correct,
        durationSeconds: Math.max(1, Math.round((Date.now() - (startMs || Date.now())) / 1000)),
        isDailyChallenge: true,
        sessionKey: `daily-${today}`,
        throwOnSyncError: Boolean(user),
      });
      clearStoredChallenge(storageKey);
      setDone({ correct, total: questions.length, xpEarned: res.xpEarned });
    } catch (err) {
      console.error('[Daily Challenge Save Error]', err);
      setError(
        'Could not save your Daily Challenge progress to your account. Please check your connection and tap Complete Challenge again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Daily Knowledge Challenge
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {today} · Five varied questions across multiple subjects to build your daily streak.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-blue-700 dark:text-blue-400" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Loading your daily challenge status…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Daily Knowledge Challenge
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {today} · Five varied questions across multiple subjects to build your daily streak.
        </p>
      </div>

      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          {!alreadyCompleted && questions.length === 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadChallenge()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Retry
            </button>
          )}
        </div>
      )}

      {alreadyCompleted && !done ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-8 text-center dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <h2 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
            Daily Challenge Complete!
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            You scored {alreadyCompleted.correctCount}/{alreadyCompleted.totalQuestions} ({alreadyCompleted.accuracy}%) and earned +{alreadyCompleted.xpEarned} XP today.
          </p>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Progress saved to your account. Return tomorrow for a fresh set of questions and keep your streak alive.
          </p>
        </div>
      ) : done ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <Trophy className="mx-auto h-12 w-12 text-blue-700 dark:text-blue-400" />
            <h2 className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Challenge Complete: {done.correct}/{done.total}
            </h2>
            <p className="mt-1 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              +{done.xpEarned} XP Earned
            </p>
            {user && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Your score and streak have been saved to your account.
              </p>
            )}
            {!user && (
              <button
                type="button"
                onClick={() => openAuthModal('Sign in to save your daily streak and leaderboard rank.')}
                className="mt-4 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Sign in to Save Streak
              </button>
            )}
          </div>

          <div className="space-y-3">
            {questions.map((q, i) => {
              const ok = answers[i] === q.correctAnswer;
              return (
                <div
                  key={i}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start gap-2.5">
                    {ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    )}
                    <div>
                      <p className="text-xs text-slate-500">{q.subject} · {q.difficulty}</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{q.question}</p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Correct: <strong>{q.correctAnswer}</strong> — {q.explanation}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : questions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
            <CalendarCheck className="h-7 w-7" />
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Your Daily Knowledge Challenge is Ready!
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
            Answer 5 curated questions spanning Science, Computing, Math, History, and Logical Reasoning to earn bonus XP and extend your streak.
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadChallenge()}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? 'Preparing Challenge…' : 'Start Today’s Challenge'}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{theme}</span>
            <span className="tabular-nums font-medium">
              {idx + 1} / {questions.length}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-700 transition-all dark:bg-blue-500"
              style={{ width: `${Math.round(((idx + 1) / questions.length) * 100)}%` }}
            />
          </div>
          <p className="mt-4 text-xs font-medium text-blue-700 dark:text-blue-400">
            {questions[idx].subject} · {questions[idx].difficulty}
          </p>
          <h2 className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-white">
            {questions[idx].question}
          </h2>
          <div className="mt-5 space-y-2.5">
            {questions[idx].options.map((opt) => {
              const selected = answers[idx] === opt;
              return (
                <button
                  type="button"
                  key={opt}
                  onClick={() => setAnswers((prev) => ({ ...prev, [idx]: opt }))}
                  className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${
                    selected
                      ? 'border-blue-700 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100'
                      : 'border-slate-200 text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:text-slate-200'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={idx === 0 || submitting}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            {idx < questions.length - 1 ? (
              <button
                type="button"
                disabled={!answers[idx]}
                onClick={() => setIdx((i) => i + 1)}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
              >
                Next Question
              </button>
            ) : (
              <button
                type="button"
                disabled={!answers[idx] || submitting}
                onClick={() => void finishChallenge()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? 'Saving Progress…' : 'Complete Challenge'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
