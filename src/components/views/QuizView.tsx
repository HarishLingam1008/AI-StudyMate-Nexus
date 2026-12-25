import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Play,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import { XP_PER_CORRECT } from '../../data/gamification';
import type { DifficultyLevel, QuestionType, QuizQuestion } from '../../types/app';

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple Choice',
  true_false: 'True or False',
  fill_blank: 'Fill in the Blanks',
  match: 'Match the Following',
  short_answer: 'Short Answer',
};

function isAnswerCorrect(q: QuizQuestion, userAnswer: string): boolean {
  const a = userAnswer.trim().toLowerCase();
  const c = q.correctAnswer.trim().toLowerCase();
  if (!a) return false;
  if (q.type === 'match') return a === 'matched';
  if (q.type === 'short_answer') {
    const keywords = c.split(/[\s,;]+/).filter((w) => w.length > 3);
    if (!keywords.length) return a === c;
    const hits = keywords.filter((kw) => a.includes(kw)).length;
    return hits >= Math.max(1, Math.ceil(keywords.length * 0.45));
  }
  return a === c;
}

export const QuizView: React.FC = () => {
  const {
    documents,
    allSubjects,
    customSubjects,
    quizPreset,
    setQuizPreset,
    seenQuestions,
    markQuestionsSeen,
    recordQuizCompletion,
    user,
    openAuthModal,
    showToast,
  } = useApp();

  const [subjectId, setSubjectId] = useState(quizPreset?.subjectId || 'computer-science');
  const [sourceDocId, setSourceDocId] = useState<string>(quizPreset?.docId || '');
  const [topic, setTopic] = useState(quizPreset?.topic || 'All Topics');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(quizPreset?.difficulty || 'Beginner');
  const [questionCount, setQuestionCount] = useState(5);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(['mcq', 'true_false']);
  const [instantFeedback, setInstantFeedback] = useState(true);
  const [adaptiveMode, setAdaptiveMode] = useState(false);
  const [adaptiveTier, setAdaptiveTier] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [correctStreak, setCorrectStreak] = useState(0);
  const [wrongStreak, setWrongStreak] = useState(0);

  const [phase, setPhase] = useState<'setup' | 'loading' | 'active' | 'results'>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [matchSelections, setMatchSelections] = useState<Record<string, Record<string, string>>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [sessionKey, setSessionKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    correct: number;
    total: number;
    xpEarned: number;
    accuracy: number;
  } | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (quizPreset) {
      if (quizPreset.subjectId) setSubjectId(quizPreset.subjectId);
      if (quizPreset.docId) setSourceDocId(quizPreset.docId);
      else setSourceDocId('');
      if (quizPreset.topic) setTopic(quizPreset.topic);
      if (quizPreset.difficulty) setDifficulty(quizPreset.difficulty);
      setQuizPreset(null);
    }
  }, [quizPreset, setQuizPreset]);

  const activeSubject = allSubjects.find((s) => s.id === subjectId) || allSubjects[0];
  const activeDoc = sourceDocId ? documents.find((d) => d.id === sourceDocId) : null;

  const toggleType = (t: QuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((x) => x !== t) : prev;
      }
      return [...prev, t];
    });
  };

  const startQuiz = async () => {
    setError(null);
    setPhase('loading');
    try {
      const docContext = activeDoc
        ? activeDoc.chunks.slice(0, 8).map((c) => `[p. ${c.page}] ${c.text}`).join('\n') ||
          activeDoc.previewText ||
          undefined
        : activeSubject?.isCustom
          ? activeSubject.starterNotes
          : undefined;

      const data = await postJson<{ questions?: Array<Omit<QuizQuestion, 'id'>> }>(
        '/api/quiz/generate',
        {
          subject: activeDoc ? activeDoc.title : activeSubject.name,
          topic: topic || 'General',
          difficulty,
          count: questionCount,
          types: selectedTypes,
          excludeQuestions: seenQuestions.slice(0, 30),
          docContext,
        }
      );

      const generated: QuizQuestion[] = (data.questions || []).map(
        (q, idx: number) => ({
          ...q,
          id: `q-${Date.now()}-${idx}`,
          options:
            q.type === 'true_false'
              ? ['True', 'False']
              : Array.isArray(q.options)
                ? q.options
                : undefined,
        })
      );

      if (!generated.length) {
        throw new Error('No quiz questions were returned. Please try again.');
      }

      setQuestions(generated);
      setAnswers({});
      setMatchSelections({});
      setRevealed({});
      setCurrentIdx(0);
      setCorrectStreak(0);
      setWrongStreak(0);
      setAdaptiveTier(
        difficulty === 'Beginner' ? 'Easy' : difficulty === 'Intermediate' ? 'Medium' : 'Hard'
      );
      setResultSummary(null);
      setSessionKey(`qs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      startTimeRef.current = Date.now();
      markQuestionsSeen(generated.map((g) => g.question.slice(0, 140)));
      setPhase('active');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start quiz.');
      setPhase('setup');
    }
  };

  const handleMatchSelect = (q: QuizQuestion, leftVal: string, rightVal: string) => {
    setMatchSelections((prev) => {
      const nextMap = { ...(prev[q.id] || {}), [leftVal]: rightVal };
      const allMatched =
        q.matchPairs &&
        q.matchPairs.length > 0 &&
        q.matchPairs.every((pair) => nextMap[pair.left] === pair.right);
      const allFilled =
        q.matchPairs && q.matchPairs.every((pair) => Boolean(nextMap[pair.left]));
      if (allFilled) {
        setAnswers((a) => ({ ...a, [q.id]: allMatched ? 'matched' : 'mismatch' }));
      }
      return { ...prev, [q.id]: nextMap };
    });
  };

  const submitQuiz = async () => {
    const durationSeconds = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
    let correct = 0;
    for (const q of questions) {
      if (isAnswerCorrect(q, answers[q.id] || '')) correct += 1;
    }
    const accuracy = Math.round((correct / questions.length) * 100);
    const res = await recordQuizCompletion({
      subject: activeDoc ? activeDoc.title : activeSubject.name,
      topic: topic || 'General',
      difficulty,
      totalQuestions: questions.length,
      correctCount: correct,
      durationSeconds,
      sessionKey,
    });
    setResultSummary({ correct, total: questions.length, xpEarned: res.xpEarned, accuracy });
    setPhase('results');
    if (!user) {
      showToast('Sign in to save your XP, streaks, and quiz history to the cloud.');
    }
  };

  if (phase === 'loading') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-20 text-center dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-blue-700 dark:border-slate-700 dark:border-t-blue-400" />
        <h2 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
          Generating fresh {difficulty} questions…
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Prioritizing unseen concepts in {activeDoc ? activeDoc.title : activeSubject.name}
        </p>
      </div>
    );
  }

  if (phase === 'results' && resultSummary) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
            <Trophy className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            {resultSummary.accuracy === 100
              ? 'Perfect Score!'
              : resultSummary.accuracy >= 70
                ? 'Strong Performance'
                : 'Good Practice Round'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {activeDoc ? activeDoc.title : activeSubject.name} · {difficulty}
          </p>

          <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-4 border-y border-slate-100 py-5 dark:border-slate-800">
            <div>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {resultSummary.correct}/{resultSummary.total}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Score</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                {resultSummary.accuracy}%
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                +{resultSummary.xpEarned}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">XP Earned</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => void startQuiz()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              <RotateCcw className="h-4 w-4" />
              New Unique Quiz
            </button>
            <button
              onClick={() => setPhase('setup')}
              className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Change Settings
            </button>
            {!user && (
              <button
                onClick={() =>
                  openAuthModal('Sign in to save quiz XP, streaks, and climb the leaderboard.')
                }
                className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-400"
              >
                Sign in to Save XP
              </button>
            )}
          </div>
        </div>

        {/* Full answer review */}
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Answer Review
          </h2>
          {questions.map((q, i) => {
            const userAns = answers[q.id] || '';
            const ok = isAnswerCorrect(q, userAns);
            return (
              <div
                key={q.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start gap-3">
                  {ok ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Question {i + 1} · {QUESTION_TYPE_LABELS[q.type]} · {ok ? 'Correct' : 'Needs Review'}
                    </p>
                    <p className="mt-1 font-medium text-slate-900 dark:text-white">{q.question}</p>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                      Your answer:{' '}
                      <strong className={ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                        {q.type === 'match' ? (ok ? 'All matched correctly' : 'Some pairs mismatched') : userAns || 'Skipped'}
                      </strong>
                      {q.type !== 'match' && !ok && (
                        <>
                          {' '}· Correct answer:{' '}
                          <strong className="text-slate-900 dark:text-white">{q.correctAnswer}</strong>
                        </>
                      )}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {q.explanation}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (phase === 'active' && questions[currentIdx]) {
    const q = questions[currentIdx];
    const userAns = answers[q.id] || '';
    const isRevealed = Boolean(revealed[q.id]);
    const ok = isAnswerCorrect(q, userAns);
    const pct = Math.round(((currentIdx + 1) / questions.length) * 100);
    const rightOptions = q.matchPairs
      ? [...q.matchPairs.map((p) => p.right)].sort((a, b) => a.localeCompare(b))
      : [];

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Progress bar header */}
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums font-medium">
              Question {currentIdx + 1} of {questions.length} · {QUESTION_TYPE_LABELS[q.type]}
            </span>
            <span>
              {adaptiveMode ? `Adaptive: ${adaptiveTier}` : difficulty} · +{XP_PER_CORRECT[difficulty]} XP each
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-700 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Question card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{q.topic}</p>
          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-slate-900 dark:text-white">
            {q.question}
          </h2>

          {/* Options / Inputs */}
          <div className="mt-6 space-y-2.5">
            {(q.type === 'mcq' || q.type === 'true_false') &&
              (q.options || []).map((opt) => {
                const selected = userAns === opt;
                const isCorrectOpt = opt === q.correctAnswer;
                let cls =
                  'border-slate-200 bg-white text-slate-800 hover:border-blue-500/60 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-100';
                if (isRevealed) {
                  if (isCorrectOpt) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200';
                  else if (selected) cls = 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200';
                } else if (selected) {
                  cls = 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100';
                }
                return (
                  <button
                    key={opt}
                    disabled={isRevealed}
                    onClick={() => {
                      setAnswers((prev) => ({ ...prev, [q.id]: opt }));
                      if (adaptiveMode) {
                        const hit = isAnswerCorrect(q, opt);
                        if (hit) {
                          const ns = correctStreak + 1;
                          setCorrectStreak(ns);
                          setWrongStreak(0);
                          if (ns >= 2) {
                            setAdaptiveTier((t) => (t === 'Easy' ? 'Medium' : 'Hard'));
                          }
                        } else {
                          const ws = wrongStreak + 1;
                          setWrongStreak(ws);
                          setCorrectStreak(0);
                          if (ws >= 1) {
                            setAdaptiveTier((t) => (t === 'Hard' ? 'Medium' : 'Easy'));
                          }
                        }
                      }
                      if (instantFeedback) setRevealed((prev) => ({ ...prev, [q.id]: true }));
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3.5 text-left text-sm font-medium transition-colors ${cls}`}
                  >
                    <span>{opt}</span>
                    {isRevealed && isCorrectOpt && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                    {isRevealed && selected && !isCorrectOpt && <XCircle className="h-4 w-4 text-red-600 shrink-0" />}
                  </button>
                );
              })}

            {(q.type === 'fill_blank' || q.type === 'short_answer') && (
              <div className="space-y-3">
                <input
                  type="text"
                  disabled={isRevealed}
                  value={userAns}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder={q.type === 'fill_blank' ? 'Type the missing term…' : 'Write a concise answer…'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {instantFeedback && !isRevealed && (
                  <button
                    disabled={!userAns.trim()}
                    onClick={() => setRevealed((prev) => ({ ...prev, [q.id]: true }))}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-slate-900"
                  >
                    Check Answer
                  </button>
                )}
              </div>
            )}

            {q.type === 'match' && q.matchPairs && (
              <div className="space-y-3">
                {q.matchPairs.map((pair) => (
                  <div
                    key={pair.left}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2 sm:items-center dark:border-slate-700"
                  >
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {pair.left}
                    </span>
                    <select
                      disabled={isRevealed}
                      value={matchSelections[q.id]?.[pair.left] || ''}
                      onChange={(e) => handleMatchSelect(q, pair.left, e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">Select match…</option>
                      {rightOptions.map((ro) => (
                        <option key={ro} value={ro}>
                          {ro}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {instantFeedback && !isRevealed && userAns && (
                  <button
                    onClick={() => setRevealed((prev) => ({ ...prev, [q.id]: true }))}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
                  >
                    Check Matches
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Instant Feedback Explanation */}
          {isRevealed && (
            <div
              className={`mt-5 rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
              }`}
            >
              <p className="font-semibold">{ok ? 'Correct!' : `Correct answer: ${q.correctAnswer}`}</p>
              <p className="mt-1 text-xs opacity-90">{q.explanation}</p>
            </div>
          )}
        </div>

        {/* Navigation controls */}
        <div className="flex items-center justify-between">
          <button
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Previous
          </button>

          {currentIdx < questions.length - 1 ? (
            <button
              onClick={() => setCurrentIdx((i) => i + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={() => void submitQuiz()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Submit Quiz
            </button>
          )}
        </div>
      </div>
    );
  }

  // Setup Phase
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Smart Quiz Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Fresh, non-repeating AI questions calibrated to your chosen subject, topic, difficulty, and format.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                1. Subject
              </label>
              <select
                value={sourceDocId ? '__doc__' : activeSubject.id}
                onChange={(e) => {
                  if (e.target.value === '__doc__') return;
                  setSourceDocId('');
                  setSubjectId(e.target.value);
                  setTopic('All Topics');
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {documents.length > 0 && sourceDocId && (
                  <option value="__doc__">Uploaded PDF: {activeDoc?.title}</option>
                )}
                {customSubjects.length > 0 && (
                  <optgroup label="My Custom Subjects">
                    {allSubjects
                      .filter((s) => s.isCustom)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.category})
                        </option>
                      ))}
                  </optgroup>
                )}
                <optgroup label="Built-in Subjects">
                  {allSubjects
                    .filter((s) => !s.isCustom)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.category})
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                2. Topic Focus
              </label>
              {activeDoc ? (
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              ) : (
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="All Topics">All Topics (Mixed)</option>
                  {activeSubject.topics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Difficulty */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              3. Difficulty Level
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['Beginner', 'Intermediate', 'Advanced', 'Expert'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                    difficulty === d
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div>{d}</div>
                  <div className="mt-0.5 font-mono text-[10px] opacity-80">+{XP_PER_CORRECT[d]} XP</div>
                </button>
              ))}
            </div>
          </div>

          {/* Question Count */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span>4. Number of Questions</span>
              <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
                {questionCount} questions
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={15}
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          {/* Question Types */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              Question Formats
            </label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => {
                const active = selectedTypes.includes(qt);
                return (
                  <button
                    key={qt}
                    onClick={() => toggleType(qt)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {QUESTION_TYPE_LABELS[qt]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Instant feedback & Adaptive Mode toggles */}
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex cursor-pointer items-center justify-between text-sm">
              <div>
                <span className="text-slate-700 dark:text-slate-200">Adaptive Mode</span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adjusts difficulty live (Easy / Medium / Hard) based on your answer streak
                </p>
              </div>
              <input
                type="checkbox"
                checked={adaptiveMode}
                onChange={(e) => setAdaptiveMode(e.target.checked)}
                className="h-4 w-4 accent-blue-700"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-sm">
              <span className="text-slate-700 dark:text-slate-300">Show instant feedback after each question</span>
              <input
                type="checkbox"
                checked={instantFeedback}
                onChange={(e) => setInstantFeedback(e.target.checked)}
                className="h-4 w-4 accent-blue-700"
              />
            </label>
          </div>
        </div>

        {/* Summary & Start card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Session Rewards
            </p>
            <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
              Up to {questionCount * XP_PER_CORRECT[difficulty] + 70} XP
            </h3>
            <ul className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li className="flex justify-between">
                <span>Correct ({difficulty})</span>
                <span className="font-mono tabular-nums">+{XP_PER_CORRECT[difficulty]} XP</span>
              </li>
              <li className="flex justify-between">
                <span>Quiz completion bonus</span>
                <span className="font-mono tabular-nums">+20 XP</span>
              </li>
              <li className="flex justify-between">
                <span>Perfect score bonus</span>
                <span className="font-mono tabular-nums">+50 XP</span>
              </li>
              <li className="flex justify-between">
                <span>Daily first activity</span>
                <span className="font-mono tabular-nums">+10 XP</span>
              </li>
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Avoids {seenQuestions.length} recently seen questions automatically so every attempt feels fresh.
            </p>
          </div>

          <button
            onClick={() => void startQuiz()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <Play className="h-4 w-4" />
            Start Quiz
          </button>
        </div>
      </div>
    </div>
  );
};
