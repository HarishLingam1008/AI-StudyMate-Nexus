import {
  Download,
  GraduationCap,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ApiClientError, postJson } from '../../lib/apiClient';
import {
  deleteTutorThread,
  loadTutorThreads,
  saveTutorThread,
} from '../../lib/extendedStore';
import { exportMarkdownToPdf } from '../../lib/pdfExporter';
import type { SupportedLanguage, TutorMessage, TutorThread } from '../../types/app';
import { MarkdownView } from '../MarkdownView';

const LEVELS: Array<'Beginner' | 'Intermediate' | 'Advanced'> = [
  'Beginner',
  'Intermediate',
  'Advanced',
];

const QUICK_PROMPTS = [
  'Explain this concept step by step with an analogy',
  'Give me a worked numerical example',
  'How is this used in real-world engineering?',
  'Summarize key exam points to remember',
];

export const TutorView: React.FC = () => {
  const {
    user,
    allSubjects,
    customSubjects,
    preferredLanguage,
    openAuthModal,
    recordLearningActivity,
    showToast,
  } = useApp();

  const [threads, setThreads] = useState<TutorThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [subject, setSubject] = useState<string>('Computer Science');
  const [customSubject, setCustomSubject] = useState('');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [language, setLanguage] = useState<SupportedLanguage>(preferredLanguage);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryWait, setRetryWait] = useState(0);
  const [exporting, setExporting] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const persistedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setLanguage(preferredLanguage);
  }, [preferredLanguage]);

  useEffect(() => {
    if (!user) {
      setThreads([]);
      setActiveId(null);
      persistedIdsRef.current.clear();
      return;
    }
    let mounted = true;
    setLoadingThreads(true);
    loadTutorThreads(user.uid)
      .then((list) => {
        if (!mounted) return;
        persistedIdsRef.current = new Set(list.map((t) => t.id));
        setThreads(list);
        setActiveId((prev) => prev || list[0]?.id || null);
      })
      .catch(() => {
        if (!mounted) return;
        setError('Unable to load saved tutor conversations right now.');
      })
      .finally(() => {
        if (mounted) setLoadingThreads(false);
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (retryWait <= 0) return;
    const t = setTimeout(() => setRetryWait((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [retryWait]);

  const activeThread = threads.find((t) => t.id === activeId) || null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, loading]);

  const startNewChat = () => {
    setActiveId(null);
    setError(null);
    setInput('');
  };

  const handleSend = async (overrideText?: string) => {
    const question = (overrideText ?? input).trim();
    if (!question || loading || retryWait > 0) return;
    setError(null);

    const chosenSubject = (customSubject.trim() || subject).slice(0, 120);
    const nowIso = new Date().toISOString();
    const userMsg: TutorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: nowIso,
    };

    const workingThread: TutorThread = activeThread
      ? {
          ...activeThread,
          level,
          language,
          messages: [...activeThread.messages, userMsg],
          updatedAt: nowIso,
        }
      : {
          id: `tutor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: question.slice(0, 64),
          subject: chosenSubject,
          level,
          language,
          messages: [userMsg],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    setThreads((prev) => [workingThread, ...prev.filter((t) => t.id !== workingThread.id)]);
    setActiveId(workingThread.id);
    if (!overrideText) setInput('');
    setLoading(true);

    try {
      const historyPayload = (activeThread?.messages || [])
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 3500) }));

      const data = await postJson<{ answer: string }>('/api/tutor', {
        subject: workingThread.subject,
        question,
        level,
        language,
        history: historyPayload,
      });

      const assistantMsg: TutorMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        createdAt: new Date().toISOString(),
      };

      const completedThread: TutorThread = {
        ...workingThread,
        messages: [...workingThread.messages, assistantMsg],
        updatedAt: assistantMsg.createdAt,
      };
      setThreads((prev) => [completedThread, ...prev.filter((t) => t.id !== completedThread.id)]);

      if (user) {
        const shouldCreate = !persistedIdsRef.current.has(completedThread.id);
        try {
          await saveTutorThread(user.uid, completedThread, shouldCreate);
          persistedIdsRef.current.add(completedThread.id);
        } catch {
          setError('Answer generated, but saving this conversation to your account failed.');
        }
      }
      await recordLearningActivity({
        type: 'tutor',
        title: `Tutor: ${completedThread.subject}`,
        detail: `${level} · ${language} · ${question.slice(0, 70)}`,
        xpEarned: 5,
        studyMinutesAdd: 2,
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.retryAfterSeconds) {
        setRetryWait(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : 'Unable to reach AI Tutor right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteThread = async (id: string) => {
    setError(null);
    const wasPersisted = persistedIdsRef.current.has(id);
    if (user && wasPersisted) {
      try {
        await deleteTutorThread(user.uid, id);
      } catch {
        setError('Unable to delete conversation from your account. Please try again.');
        return;
      }
    }
    persistedIdsRef.current.delete(id);
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeId === id) setActiveId(null);
    showToast('Conversation removed.');
  };

  const handleExportPdf = async () => {
    if (!activeThread || activeThread.messages.length === 0) return;
    setExporting(true);
    try {
      const md = activeThread.messages
        .map((m) => `## ${m.role === 'user' ? 'Student Question' : 'AI Tutor Explanation'}\n\n${m.content}`)
        .join('\n\n---\n\n');
      await exportMarkdownToPdf({
        title: activeThread.title,
        subtitle: `${activeThread.subject} · ${activeThread.level} · ${activeThread.language}`,
        fileNameBase: `Tutor_${activeThread.subject}`,
        markdown: md,
      });
      showToast('Tutor notes exported to PDF.');
    } catch {
      showToast('Failed to export PDF.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            AI Tutor
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Ask any academic question for step-by-step explanations, worked examples, and real-world applications in English or Tamil.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeThread && activeThread.messages.length > 0 && (
            <button
              onClick={() => void handleExportPdf()}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#182235] dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting…' : 'Export PDF'}
            </button>
          )}
          <button
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            New Chat
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[270px_1fr]">
        {/* History & Controls Rail */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Subject</label>
              <select
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  if (customSubject) setCustomSubject('');
                }}
                disabled={Boolean(activeThread)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
              >
                {customSubjects.length > 0 && (
                  <optgroup label="My Custom Subjects">
                    {allSubjects
                      .filter((s) => s.isCustom)
                      .map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                  </optgroup>
                )}
                <optgroup label="Built-in Subjects">
                  {allSubjects
                    .filter((s) => !s.isCustom)
                    .map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                </optgroup>
              </select>
              {!activeThread && (
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  placeholder="Or type any custom subject…"
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Explanation Level</label>
              <div className="grid grid-cols-3 gap-1">
                {LEVELS.map((lv) => (
                  <button
                    key={lv}
                    onClick={() => setLevel(lv)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                      level === lv
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
              >
                <option value="English">English</option>
                <option value="Tamil">Tamil (தமிழ்)</option>
                <option value="Simple English">Simple English</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Conversation History</p>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">{threads.length}</span>
            </div>
            {!user && (
              <button
                onClick={() => openAuthModal('Sign in to save your AI Tutor conversations across devices.')}
                className="mb-2 w-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-left text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300"
              >
                Sign in to persist chat history
              </button>
            )}
            {loadingThreads ? (
              <div className="space-y-2 py-2">
                <div className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
              </div>
            ) : threads.length === 0 ? (
              <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
                No conversations yet. Ask your first question!
              </p>
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {threads.map((t) => (
                  <div
                    key={t.id}
                    className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      activeId === t.id
                        ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setActiveId(t.id);
                        setLevel(t.level);
                        setLanguage(t.language);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-semibold">{t.title}</p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {t.subject} · {t.level}
                      </p>
                    </button>
                    <button
                      onClick={() => void handleDeleteThread(t.id)}
                      className="rounded p-1 text-slate-400 opacity-70 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Main Chat Area */}
        <section className="flex min-h-[540px] flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-700/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {activeThread ? activeThread.title : `New ${customSubject.trim() || subject} Session`}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeThread ? activeThread.subject : customSubject.trim() || subject} · {level} · {language}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 max-h-[520px]">
            {!activeThread || activeThread.messages.length === 0 ? (
              <div className="py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                  Ask anything, learn step by step
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Every response includes the core idea, structured steps, a worked example, and a real-world application. Ask follow-ups seamlessly with full conversation memory.
                </p>
                <div className="mx-auto mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      onClick={() => setInput(q)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-300 dark:hover:border-blue-500"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeThread.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm sm:max-w-[82%] ${
                      m.role === 'user'
                        ? 'bg-blue-700 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700/70 dark:bg-[#131B2A] dark:text-slate-100'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                    ) : (
                      <MarkdownView content={m.content} className="text-sm" />
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700/70 dark:bg-[#131B2A]">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-600" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-600 [animation-delay:0.15s]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-blue-600 [animation-delay:0.3s]" />
                    Preparing step-by-step explanation…
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {error}
                {retryWait > 0 && <span className="ml-2 font-mono font-semibold">Retry in {retryWait}s</span>}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-slate-100 p-4 dark:border-slate-700/70"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={`Ask a ${customSubject.trim() || subject} question in ${language}…`}
                className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={loading || !input.trim() || retryWait > 0}
                className="inline-flex h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Ask</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
