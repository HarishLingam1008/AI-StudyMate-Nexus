import { CheckSquare, Download, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import {
  deleteAnswerEvaluation,
  saveAnswerEvaluation,
} from '../../lib/extendedStore';
import { exportMarkdownToPdf } from '../../lib/pdfExporter';
import type { AnswerEvaluation } from '../../types/app';
import { MarkdownView } from '../MarkdownView';

const MARK_TIERS: Array<2 | 5 | 10 | 13> = [2, 5, 10, 13];

export const AnswerEvaluatorView: React.FC = () => {
  const {
    user,
    preferredLanguage,
    evaluations,
    setEvaluations,
    recordLearningActivity,
    showToast,
  } = useApp();

  const [subject, setSubject] = useState('Computer Science');
  const [maxMarks, setMaxMarks] = useState<2 | 5 | 10 | 13>(5);
  const [question, setQuestion] = useState('');
  const [studentAnswer, setStudentAnswer] = useState('');
  const [weights, setWeights] = useState({
    correctness: 40,
    relevance: 20,
    completeness: 25,
    clarity: 15,
  });
  const [activeId, setActiveId] = useState<string | null>(evaluations[0]?.id || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = evaluations.find((e) => e.id === activeId) || evaluations[0] || null;

  const evaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 5 || studentAnswer.trim().length < 5) {
      setError('Enter both a question and your answer (at least 5 characters each).');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const data = await postJson<{
        score: number;
        maxMarks: number;
        verdict: string;
        modelAnswer: string;
        missingPoints: string[];
        factualMistakes: string[];
        improvementTips: string[];
        breakdown: AnswerEvaluation['breakdown'];
      }>('/api/evaluate-answer', {
        subject: subject.trim() || 'General',
        question: question.trim(),
        studentAnswer: studentAnswer.trim(),
        maxMarks,
        rubricWeights: weights,
        language: preferredLanguage,
      });

      const ev: AnswerEvaluation = {
        id: `ev-${Date.now()}`,
        subject: subject.trim() || 'General',
        question: question.trim(),
        studentAnswer: studentAnswer.trim(),
        maxMarks,
        score: Number(data.score || 0),
        verdict: data.verdict || '',
        modelAnswer: data.modelAnswer || '',
        missingPoints: data.missingPoints || [],
        factualMistakes: data.factualMistakes || [],
        improvementTips: data.improvementTips || [],
        breakdown: data.breakdown || { correctness: 0, relevance: 0, completeness: 0, clarity: 0 },
        createdAt: new Date().toISOString(),
      };
      setEvaluations((prev) => [ev, ...prev]);
      setActiveId(ev.id);
      if (user) {
        try {
          await saveAnswerEvaluation(user.uid, ev);
        } catch {
          setError('Answer graded, but saving the evaluation to your account failed.');
        }
      }
      await recordLearningActivity({
        type: 'evaluation',
        title: `Evaluated Answer (${ev.score}/${ev.maxMarks})`,
        detail: `${ev.subject} · ${ev.question.slice(0, 70)}`,
        xpEarned: 15,
        studyMinutesAdd: 4,
      });
      showToast(`Graded: ${ev.score}/${ev.maxMarks} marks`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Answer evaluation failed.');
    } finally {
      setLoading(false);
    }
  };

  const exportEvaluation = async (ev: AnswerEvaluation) => {
    const md = [
      `# Answer Evaluation — ${ev.subject}`,
      `**Score:** ${ev.score} / ${ev.maxMarks}`,
      `## Question\n${ev.question}`,
      `## Your Answer\n${ev.studentAnswer}`,
      `## Examiner Verdict\n${ev.verdict}`,
      `## Rubric Breakdown\n- Correctness: ${ev.breakdown.correctness}\n- Relevance: ${ev.breakdown.relevance}\n- Completeness: ${ev.breakdown.completeness}\n- Clarity: ${ev.breakdown.clarity}`,
      ev.missingPoints.length ? `## Missing Points\n${ev.missingPoints.map((p) => `- ${p}`).join('\n')}` : '',
      ev.factualMistakes.length ? `## Factual Mistakes\n${ev.factualMistakes.map((p) => `- ${p}`).join('\n')}` : '',
      ev.improvementTips.length ? `## Improvement Tips\n${ev.improvementTips.map((p) => `- ${p}`).join('\n')}` : '',
      `## Improved Model Answer\n${ev.modelAnswer}`,
    ].filter(Boolean).join('\n\n');

    await exportMarkdownToPdf({
      title: `Answer Evaluation (${ev.score}/${ev.maxMarks})`,
      subtitle: ev.subject,
      fileNameBase: `Evaluation_${ev.subject}`,
      markdown: md,
    });
    showToast('Evaluation exported to PDF.');
  };

  const pctScore = active ? Math.round((active.score / active.maxMarks) * 100) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          AI Answer Evaluator
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Submit written exam answers for 2, 5, 10, or 13 marks with customizable grading weights, missing-point checks, and model answers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Input Form */}
        <form
          onSubmit={(e) => void evaluate(e)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-700/70 dark:bg-[#182235]"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Mark Scheme</label>
              <div className="grid grid-cols-4 gap-1.5">
                {MARK_TIERS.map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setMaxMarks(m)}
                    className={`rounded-xl border py-2 font-mono text-xs font-bold tabular-nums transition-colors ${
                      maxMarks === m
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-200'
                    }`}
                  >
                    {m}M
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Question
            </label>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Enter the exact exam question…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Your Written Answer
            </label>
            <textarea
              rows={6}
              value={studentAnswer}
              onChange={(e) => setStudentAnswer(e.target.value)}
              placeholder="Type your answer as you would write it in an exam…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
            />
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 dark:border-slate-700/60 dark:bg-[#131B2A]">
            <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Grading Rubric Weights (auto-normalized)
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(['correctness', 'relevance', 'completeness', 'clarity'] as const).map((k) => (
                <label key={k} className="block text-[11px] capitalize text-slate-600 dark:text-slate-300">
                  <div className="flex justify-between">
                    <span>{k}</span>
                    <span className="font-mono tabular-nums">{weights[k]}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={weights[k]}
                    onChange={(e) => setWeights((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                    className="mt-1 w-full accent-blue-700"
                  />
                </label>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {loading ? 'Grading Answer…' : `Evaluate Out of ${maxMarks} Marks`}
          </button>
        </form>

        {/* Result Panel */}
        <section className="space-y-4">
          {active ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {active.subject} · {active.maxMarks} Marks Rubric
                  </p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                      {active.score}/{active.maxMarks}
                    </span>
                    <span className="font-mono text-sm tabular-nums text-slate-500 dark:text-slate-400">
                      ({pctScore}%)
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => void exportEvaluation(active)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
              </div>

              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{active.verdict}</p>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(['correctness', 'relevance', 'completeness', 'clarity'] as const).map((k) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-2.5 text-center dark:bg-[#131B2A]">
                    <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">{k}</p>
                    <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {active.breakdown[k]}
                    </p>
                  </div>
                ))}
              </div>

              {active.missingPoints.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-amber-700 dark:text-amber-400">Missing Points</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                    {active.missingPoints.map((pt, i) => <li key={i}>{pt}</li>)}
                  </ul>
                </div>
              )}

              {active.factualMistakes.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-red-700 dark:text-red-400">Factual Mistakes</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                    {active.factualMistakes.map((pt, i) => <li key={i}>{pt}</li>)}
                  </ul>
                </div>
              )}

              {active.improvementTips.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-emerald-700 dark:text-emerald-400">How to Improve</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                    {active.improvementTips.map((pt, i) => <li key={i}>{pt}</li>)}
                  </ul>
                </div>
              )}

              <div className="border-t border-slate-100 pt-4 dark:border-slate-700/60">
                <h3 className="mb-2 text-xs font-bold text-slate-900 dark:text-white">Improved Model Answer</h3>
                <MarkdownView content={active.modelAnswer} className="text-xs leading-relaxed" />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#182235]">
              <CheckSquare className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                Evaluation report appears here
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Submit a question and answer to get a rubric score, missing points, and model answer.
              </p>
            </div>
          )}

          {evaluations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Recent Evaluations ({evaluations.length})
              </p>
              <div className="max-h-52 space-y-1.5 overflow-y-auto">
                {evaluations.map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 ${
                      active?.id === ev.id
                        ? 'bg-blue-50 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <button
                      onClick={() => setActiveId(ev.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {ev.question}
                      </p>
                      <p className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {ev.subject} · {ev.score}/{ev.maxMarks} marks
                      </p>
                    </button>
                    <button
                      onClick={() => {
                        void (async () => {
                          setError(null);
                          if (user) {
                            try {
                              await deleteAnswerEvaluation(user.uid, ev.id);
                            } catch {
                              setError('Unable to delete evaluation from your account.');
                              return;
                            }
                          }
                          setEvaluations((prev) => prev.filter((x) => x.id !== ev.id));
                          if (activeId === ev.id) setActiveId(null);
                        })();
                      }}
                      className="p-1 text-slate-400 hover:text-red-600"
                      aria-label="Delete evaluation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
