import { Activity, AlertTriangle, ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react';
import React, { useMemo, useState } from 'react';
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
import type { DifficultyLevel } from '../../types/app';

export const AnalyticsView: React.FC = () => {
  const { allSubjects, quizAttempts, evaluations, studyPlans, setActiveNav, setQuizPreset } = useApp();
  const [range, setRange] = useState<'weekly' | 'monthly'>('weekly');

  const daysBack = range === 'weekly' ? 7 : 30;

  const seriesData = useMemo(() => {
    const out: Array<{ label: string; quizzes: number; accuracy: number; xp: number }> = [];
    for (let i = daysBack - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label =
        range === 'weekly'
          ? d.toLocaleDateString(undefined, { weekday: 'short' })
          : `${d.getMonth() + 1}/${d.getDate()}`;
      const dayAttempts = quizAttempts.filter((a) => a.createdAt.slice(0, 10) === key);
      const avgAcc =
        dayAttempts.length > 0
          ? Math.round(dayAttempts.reduce((s, a) => s + a.accuracy, 0) / dayAttempts.length)
          : 0;
      out.push({
        label,
        quizzes: dayAttempts.length,
        accuracy: avgAcc,
        xp: dayAttempts.reduce((s, a) => s + a.xpEarned, 0),
      });
    }
    return out;
  }, [quizAttempts, daysBack, range]);

  const topicReport = useMemo(() => {
    const map = new Map<string, { subject: string; topic: string; totalQ: number; correctQ: number; count: number; evalPctSum: number; evalCount: number }>();
    for (const a of quizAttempts) {
      const key = `${a.subject}::${a.topic || 'General'}`;
      const cur = map.get(key) || {
        subject: a.subject,
        topic: a.topic || 'General',
        totalQ: 0,
        correctQ: 0,
        count: 0,
        evalPctSum: 0,
        evalCount: 0,
      };
      cur.totalQ += a.totalQuestions;
      cur.correctQ += a.correctCount;
      cur.count += 1;
      map.set(key, cur);
    }
    for (const ev of evaluations) {
      const key = `${ev.subject}::Written Answers`;
      const cur = map.get(key) || {
        subject: ev.subject,
        topic: 'Written Answers',
        totalQ: 0,
        correctQ: 0,
        count: 0,
        evalPctSum: 0,
        evalCount: 0,
      };
      cur.evalPctSum += ev.maxMarks > 0 ? (ev.score / ev.maxMarks) * 100 : 0;
      cur.evalCount += 1;
      map.set(key, cur);
    }
    const items = Array.from(map.values()).map((x) => {
      const quizAcc = x.totalQ > 0 ? (x.correctQ / x.totalQ) * 100 : null;
      const evalAcc = x.evalCount > 0 ? x.evalPctSum / x.evalCount : null;
      const combined =
        quizAcc !== null && evalAcc !== null
          ? (quizAcc + evalAcc) / 2
          : quizAcc ?? evalAcc ?? 0;
      return {
        ...x,
        score: Math.round(combined),
        label: x.topic === 'All Topics' ? x.subject : `${x.subject} · ${x.topic}`,
      };
    });
    const weak = items.filter((i) => i.score < 65).sort((a, b) => a.score - b.score);
    const moderate = items.filter((i) => i.score >= 65 && i.score < 80);
    const strong = items.filter((i) => i.score >= 80).sort((a, b) => b.score - a.score);
    return { items, weak, moderate, strong };
  }, [quizAttempts, evaluations]);

  const planCompletion = useMemo(() => {
    const allTasks = studyPlans.flatMap((p) => p.tasks);
    const completed = allTasks.filter((t) => t.completed).length;
    return { total: allTasks.length, completed, pct: allTasks.length ? Math.round((completed / allTasks.length) * 100) : 0 };
  }, [studyPlans]);

  const hasData = quizAttempts.length > 0 || evaluations.length > 0 || planCompletion.total > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            AI Weakness Detector &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Real performance insights calculated strictly from your completed quizzes, answer evaluations, and study plans.
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#182235]">
          <button
            onClick={() => setRange('weekly')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              range === 'weekly' ? 'bg-blue-700 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Weekly (7d)
          </button>
          <button
            onClick={() => setRange('monthly')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              range === 'monthly' ? 'bg-blue-700 text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Monthly (30d)
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Quizzes Analyzed</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {quizAttempts.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Written Evaluations</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {evaluations.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Weak Topics (&lt;65%)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {topicReport.weak.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Plan Completion</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {planCompletion.pct}%
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {planCompletion.completed}/{planCompletion.total} tasks
          </p>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#182235]">
          <Activity className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
            No learning history yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Complete a quiz, evaluate a written answer, or finish a study planner task to unlock real accuracy trends and weak-topic diagnostics.
          </p>
          <button
            onClick={() => setActiveNav('quizzes')}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Start Diagnostic Quiz <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                XP Activity ({range === 'weekly' ? 'Last 7 Days' : 'Last 30 Days'})
              </h2>
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={seriesData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip />
                    <Bar dataKey="xp" name="XP Earned" fill="#2563EB" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Accuracy Trend (%)
              </h2>
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={seriesData.filter((d) => d.quizzes > 0)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip />
                    <Line type="monotone" dataKey="accuracy" name="Avg Accuracy %" stroke="#059669" strokeWidth={2.5} dot={{ r: 4, fill: '#059669' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Weak Topics Needing Revision
                </h2>
              </div>
              {topicReport.weak.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No weak topics detected under 65%. Keep up the steady momentum!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {topicReport.weak.map((w) => (
                    <div
                      key={w.label}
                      className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/20"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{w.label}</p>
                        <p className="text-xs text-amber-800 tabular-nums dark:text-amber-300">
                          {w.score}% average — review concepts and retry at Beginner level
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          const found = allSubjects.find((s) => s.name === w.subject);
                          setQuizPreset({ subjectId: found?.id, topic: w.topic, difficulty: 'Beginner' as DifficultyLevel });
                          setActiveNav('quizzes');
                        }}
                        className="shrink-0 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        Practice
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Strong Topics (≥80%)
                </h2>
              </div>
              {topicReport.strong.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Score 80% or higher on a topic to highlight it here as a strength.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {topicReport.strong.map((s) => (
                    <div
                      key={s.label}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{s.label}</p>
                        <p className="text-xs text-emerald-800 tabular-nums dark:text-emerald-300">
                          {s.score}% average — ready for Advanced challenges
                        </p>
                      </div>
                      <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
