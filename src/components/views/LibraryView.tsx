import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Layers,
  Lock,
  MessageSquare,
  Printer,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ApiClientError, postJson } from '../../lib/apiClient';
import { exportSummariesToPdf } from '../../lib/pdfExporter';
import { formatBytes, processPdfFile, type PdfProgress } from '../../lib/pdfProcessor';
import {
  SUMMARY_MODES,
  type AnswerStyle,
  type ChatMessage,
  type DocumentSummary,
  type SummaryMode,
  type SupportedLanguage,
} from '../../types/app';
import { MarkdownView } from '../MarkdownView';

export const LibraryView: React.FC = () => {
  const {
    user,
    documents,
    activeDocId,
    openDocument,
    addDocument,
    removeDocument,
    addSummaryToDoc,
    addMessageToDoc,
    preferredLanguage,
    openAuthModal,
    consumePendingQuestion,
    setActiveNav,
    setQuizPreset,
    saveFlashcards,
    showToast,
    getIdToken,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [processingList, setProcessingList] = useState<Array<{ name: string; progress: PdfProgress }>>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'summary' | 'chat' | 'preview'>('summary');

  // Summarizer state
  const [summaryMode, setSummaryMode] = useState<SummaryMode>('Quick Summary');
  const [summaryLang, setSummaryLang] = useState<SupportedLanguage>(preferredLanguage);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryWarning, setSummaryWarning] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [exportingPdf, setExportingPdf] = useState<'single' | 'all' | null>(null);

  // Q&A state
  const [question, setQuestion] = useState('');
  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>('Detailed');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeDoc = documents.find((d) => d.id === activeDocId) || documents[0] || null;
  const activeSummary =
    activeDoc?.summaries.find((s) => s.mode === summaryMode && s.language === summaryLang) || null;

  useEffect(() => {
    setSummaryLang(preferredLanguage);
  }, [preferredLanguage]);

  // Execute pending question after guest signs in and returns to the same document
  const executeQuestion = async (docId: string, qText: string) => {
    const docObj = documents.find((d) => d.id === docId);
    if (!docObj || !qText.trim()) return;
    setTab('chat');
    setQaError(null);
    setAsking(true);

    const userMsg: ChatMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      content: qText.trim(),
      style: answerStyle,
      sources: [],
      createdAt: new Date().toISOString(),
    };
    await addMessageToDoc(docId, userMsg);
    setQuestion('');

    try {
      const token = await getIdToken();
      const data = await postJson<{ answer?: string; sources?: ChatMessage['sources'] }>(
        '/api/qa',
        {
          docTitle: docObj.title,
          question: qText.trim(),
          style: answerStyle,
          language: summaryLang,
          chunks: docObj.chunks.slice(0, 80).map((c) => ({
            id: c.id,
            page: c.page,
            text: c.text,
            ...(c.embedding ? { embedding: c.embedding } : {}),
          })),
          history: docObj.messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );

      const aiMsg: ChatMessage = {
        id: `m-a-${Date.now()}`,
        role: 'assistant',
        content: data.answer || 'No grounded answer found in the document excerpts.',
        style: answerStyle,
        sources: Array.isArray(data.sources) ? data.sources : [],
        createdAt: new Date().toISOString(),
      };
      await addMessageToDoc(docId, aiMsg);
    } catch (err) {
      if (err instanceof ApiClientError && err.authRequired) {
        openAuthModal(
          'Unlock AI-powered learning. Sign in to ask questions and explore your documents.',
          { view: 'library', docId, pendingQuestion: qText.trim() }
        );
        return;
      }
      setQaError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setAsking(false);
    }
  };

  useEffect(() => {
    if (user && activeDoc) {
      const pendingQ = consumePendingQuestion();
      if (pendingQ) {
        void executeQuestion(activeDoc.id, pendingQ);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeDoc?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeDoc?.messages.length, asking]);

  const generateSummary = async (
    docObj = activeDoc,
    mode = summaryMode,
    language = summaryLang,
    forceRefresh = false
  ) => {
    if (!docObj) return;
    if (!docObj.chunks.length) {
      setSummaryWarning(
        'No extracted text chunks are available for this document yet. Please wait for processing to finish or re-upload the PDF.'
      );
      return;
    }
    setSummarizing(true);
    setSummaryWarning(null);
    try {
      // Sample representative chunks evenly across the document to keep payload compact and cover all sections
      const maxChunks = 22;
      const maxTotalChars = 36000;
      const sourceChunks = docObj.chunks;
      const picked: Array<{ id: string; page: number; text: string }> = [];
      let totalChars = 0;
      if (sourceChunks.length <= maxChunks) {
        for (const c of sourceChunks) {
          if (totalChars >= maxTotalChars) break;
          const remaining = maxTotalChars - totalChars;
          const text = c.text.slice(0, remaining);
          picked.push({ id: c.id, page: c.page, text });
          totalChars += text.length;
        }
      } else {
        const step = (sourceChunks.length - 1) / (maxChunks - 1);
        for (let i = 0; i < maxChunks; i++) {
          if (totalChars >= maxTotalChars) break;
          const c = sourceChunks[Math.round(i * step)];
          const remaining = maxTotalChars - totalChars;
          const text = c.text.slice(0, remaining);
          picked.push({ id: c.id, page: c.page, text });
          totalChars += text.length;
        }
      }

      const data = await postJson<{
        summary?: string;
        content?: string;
        document_id?: string;
        sourcePages?: number[];
        fallbackUsed?: boolean;
        cached?: boolean;
        warning?: string;
      }>('/api/summarize', {
        docHash: docObj.docHash,
        document_id: docObj.id,
        title: docObj.title,
        mode,
        language,
        chunks: picked,
        forceRefresh,
      });

      const summaryText =
        (typeof data.summary === 'string' && data.summary.trim()) ||
        (typeof data.content === 'string' && data.content.trim()) ||
        '';
      if (!summaryText) {
        throw new Error('The server returned an empty summary. Please try again.');
      }

      if (data.warning) {
        setSummaryWarning(data.warning);
      }
      const summary: DocumentSummary = {
        id: `sum-${mode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${language.toLowerCase().replace(/\s+/g, '-')}`,
        mode,
        language,
        content: summaryText,
        sourcePages: Array.isArray(data.sourcePages) ? data.sourcePages : [],
        fallbackUsed: Boolean(data.fallbackUsed),
        cached: Boolean(data.cached),
        createdAt: new Date().toISOString(),
      };
      await addSummaryToDoc(docObj.id, summary);
      if (data.cached) showToast('Loaded cached summary (saved API quota).');
    } catch (err) {
      setSummaryWarning(err instanceof Error ? err.message : 'Unable to summarize this PDF.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploadError(null);
    const existingHashes = new Set(documents.map((d) => d.docHash));
    const list = Array.from(files);

    for (const file of list) {
      setProcessingList((prev) => [
        ...prev.filter((x) => x.name !== file.name),
        { name: file.name, progress: { stage: 'Starting…', pct: 2 } },
      ]);
      try {
        const res = await processPdfFile(file, existingHashes, (p) => {
          setProcessingList((prev) =>
            prev.map((x) => (x.name === file.name ? { ...x, progress: p } : x))
          );
        });
        if (res.duplicateHash) {
          const existing = documents.find((d) => d.docHash === res.duplicateHash);
          if (existing) await openDocument(existing.id);
          showToast(`"${file.name}" is already in your library — reopened without reprocessing.`);
        } else if (res.document) {
          existingHashes.add(res.document.docHash);
          await addDocument(res.document);
          showToast(`Processed "${res.document.title}" (${res.document.pageCount} pages).`);
          setTab('summary');
          void generateSummary(res.document, 'Quick Summary', summaryLang, false);
        }
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Failed to process ${file.name}`);
      } finally {
        setProcessingList((prev) => prev.filter((x) => x.name !== file.name));
      }
    }
  };

  const handleAskClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    const trimmed = question.trim();
    if (!user) {
      openAuthModal(
        'Unlock AI-powered learning. Sign in to ask questions and explore your documents.',
        { view: 'library', docId: activeDoc.id, pendingQuestion: trimmed || undefined }
      );
      return;
    }
    if (!trimmed) return;
    void executeQuestion(activeDoc.id, trimmed);
  };

  const handleCopySummary = async () => {
    if (!activeSummary) return;
    await navigator.clipboard.writeText(activeSummary.content);
    setCopiedId(activeSummary.id);
    showToast('Summary copied to clipboard.');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownloadSummary = () => {
    if (!activeDoc || !activeSummary) return;
    const blob = new Blob(
      [`# ${activeDoc.title}\n## ${activeSummary.mode} (${activeSummary.language})\n\n${activeSummary.content}`],
      { type: 'text/markdown;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDoc.title.replace(/[^a-zA-Z0-9]+/g, '_')}_${activeSummary.mode.replace(/\s+/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async (scope: 'single' | 'all') => {
    if (!activeDoc) return;
    const list = scope === 'all' ? activeDoc.summaries : activeSummary ? [activeSummary] : [];
    if (!list.length) return;
    setExportingPdf(scope);
    try {
      const { fileName, pageCount } = await exportSummariesToPdf(activeDoc, list);
      showToast(`Exported ${fileName} (${pageCount} page${pageCount === 1 ? '' : 's'}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF export failed. Please try again.');
    } finally {
      setExportingPdf(null);
    }
  };

  const handleCreateFlashcardsFromDoc = async () => {
    if (!activeDoc || !activeDoc.chunks.length) return;
    setGeneratingCards(true);
    try {
      const sampleText = activeDoc.chunks
        .slice(0, 10)
        .map((c) => `[p. ${c.page}] ${c.text}`)
        .join('\n\n');
      const data = await postJson<{ cards?: Array<{ front: string; back: string; hint?: string }> }>(
        '/api/flashcards/generate',
        {
          title: activeDoc.title,
          sourceType: 'document',
          content: sampleText.slice(0, 16000),
          count: 8,
          language: summaryLang,
        }
      );
      const cards = (data.cards || []).map((c, i: number) => ({
        id: `fc-${Date.now()}-${i}`,
        front: c.front,
        back: c.back,
        hint: c.hint || '',
        status: 'new' as const,
      }));
      if (cards.length > 0) {
        await saveFlashcards({
          id: `set-${Date.now()}`,
          title: activeDoc.title,
          sourceType: 'document',
          learnedCount: 0,
          cards,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        setActiveNav('flashcards');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Flashcard generation failed.');
    } finally {
      setGeneratingCards(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Dropzone */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Document Library
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload textbooks, research papers, or lecture notes in PDF format for structured summaries and source-cited Q&amp;A.
          </p>
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="no-print inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" />
          Upload PDFs
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Drag & drop area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`no-print cursor-pointer rounded-2xl border border-dashed px-6 py-7 text-center transition-colors ${
          dragging
            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
            : 'border-slate-300 bg-white hover:border-blue-500/70 dark:border-slate-700 dark:bg-slate-900/60'
        }`}
      >
        <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Drag and drop one or more PDF files here, or click to browse
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Supports multi-page &amp; scanned PDFs (auto OCR) · Duplicate detection · Max 45 MB per file
        </p>
      </div>

      {/* Active processing progress bars */}
      {processingList.length > 0 && (
        <div className="space-y-2.5">
          {processingList.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between text-sm">
                <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                  {item.name}
                </span>
                <span className="ml-3 shrink-0 font-mono text-xs tabular-nums text-blue-700 dark:text-blue-400">
                  {item.progress.pct}%
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {item.progress.stage}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${item.progress.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {uploadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {uploadError}
        </div>
      )}

      {/* Library + Workspace split */}
      {documents.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            No documents uploaded yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Upload any textbook, syllabus, lecture PDF, or research paper to unlock 12 summary modes, Tamil or Simple English notes, flashcards, quizzes, and cited Q&amp;A.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
          {/* Document list rail */}
          <div className="no-print space-y-2">
            <p className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Your Library ({documents.length})
            </p>
            <div className="space-y-1.5">
              {documents.map((d) => {
                const selected = activeDoc?.id === d.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => void openDocument(d.id)}
                    className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      selected
                        ? 'border-blue-600/40 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {d.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {d.pageCount} pg · {formatBytes(d.fileSize)}
                        {d.hasOcr ? ' · OCR' : ''}
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeDocument(d.id);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 opacity-70 hover:bg-red-50 hover:text-red-600 hover:opacity-100 dark:hover:bg-red-950/40"
                      aria-label={`Delete ${d.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Document Workspace */}
          {activeDoc && (
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              {/* Top workspace bar */}
              <div className="border-b border-slate-200 p-5 dark:border-slate-800">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-xl font-bold text-slate-900 dark:text-white">
                      {activeDoc.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {activeDoc.fileName} · {activeDoc.pageCount} pages · {formatBytes(activeDoc.fileSize)} · {activeDoc.chunkCount || activeDoc.chunks.length} chunks
                    </p>
                  </div>
                  <div className="no-print flex flex-wrap items-center gap-2">
                    <button
                      disabled={generatingCards}
                      onClick={() => void handleCreateFlashcardsFromDoc()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {generatingCards ? 'Creating…' : 'Flashcards'}
                    </button>
                    <button
                      onClick={() => {
                        setQuizPreset({ docId: activeDoc.id, topic: activeDoc.title });
                        setActiveNav('quizzes');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Quiz from PDF
                    </button>
                  </div>
                </div>

                {/* Segmented Tabs */}
                <div className="no-print mt-4 inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  {[
                    { id: 'summary' as const, label: 'AI Summarizer' },
                    { id: 'chat' as const, label: 'Ask AI', locked: !user },
                    { id: 'preview' as const, label: 'Preview' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.id === 'chat' && !user) {
                          openAuthModal(
                            'Unlock AI-powered learning. Sign in to ask questions and explore your documents.',
                            { view: 'library', docId: activeDoc.id }
                          );
                          return;
                        }
                        setTab(item.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        tab === item.id
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {item.locked && <Lock className="h-3 w-3" />}
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tab 1: Summarizer */}
              {tab === 'summary' && (
                <div className="p-5">
                  <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                          Summary Mode
                        </label>
                        <select
                          value={summaryMode}
                          onChange={(e) => setSummaryMode(e.target.value as SummaryMode)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {SUMMARY_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                          Language
                        </label>
                        <select
                          value={summaryLang}
                          onChange={(e) => setSummaryLang(e.target.value as SupportedLanguage)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="English">English</option>
                          <option value="Tamil">Tamil (தமிழ்)</option>
                          <option value="Simple English">Simple English</option>
                        </select>
                      </div>
                    </div>

                    <button
                      disabled={summarizing}
                      onClick={() => void generateSummary(activeDoc, summaryMode, summaryLang, Boolean(activeSummary))}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw className={`h-4 w-4 ${summarizing ? 'animate-spin' : ''}`} />
                      {summarizing
                        ? 'Generating…'
                        : activeSummary
                          ? 'Regenerate'
                          : 'Generate Summary'}
                    </button>
                  </div>

                  {summaryWarning && (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                      {summaryWarning}
                    </div>
                  )}

                  {activeSummary ? (
                    <div className="mt-5">
                      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {activeSummary.mode} · {activeSummary.language}
                          {activeSummary.cached ? ' · Cached' : ''}
                          {activeSummary.fallbackUsed ? ' · Extractive fallback' : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            disabled={exportingPdf !== null}
                            onClick={() => void handleExportPdf('single')}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                          >
                            {exportingPdf === 'single' ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileDown className="h-3.5 w-3.5" />
                            )}
                            {exportingPdf === 'single' ? 'Exporting…' : 'Export PDF'}
                          </button>
                          {activeDoc.summaries.length > 1 && (
                            <button
                              disabled={exportingPdf !== null}
                              onClick={() => void handleExportPdf('all')}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70 whitespace-nowrap"
                            >
                              {exportingPdf === 'all' ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileDown className="h-3.5 w-3.5" />
                              )}
                              {exportingPdf === 'all'
                                ? 'Building…'
                                : `Export All (${activeDoc.summaries.length})`}
                            </button>
                          )}
                          <button
                            onClick={() => void handleCopySummary()}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {copiedId === activeSummary.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                            Copy
                          </button>
                          <button
                            onClick={handleDownloadSummary}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            MD
                          </button>
                          <button
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Print
                          </button>
                        </div>
                      </div>
                      <MarkdownView content={activeSummary.content} />
                    </div>
                  ) : (
                    <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/70 px-5 py-10 text-center dark:border-slate-800 dark:bg-slate-800/40">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {summarizing
                          ? `Reading ${activeDoc.title} and crafting ${summaryMode} in ${summaryLang}…`
                          : `Click Generate Summary to produce ${summaryMode} in ${summaryLang}.`}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Every generated summary is strictly grounded in your uploaded PDF content and saved automatically.
                      </p>
                    </div>
                  )}

                  {/* Quick Ask AI CTA below summary */}
                  <div className="no-print mt-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center gap-3">
                      <MessageSquare className="h-5 w-5 shrink-0 text-blue-700 dark:text-blue-400" />
                      <p className="text-sm text-slate-700 dark:text-slate-300">
                        Need clarification on a specific concept or formula in this PDF?
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        if (!user) {
                          openAuthModal(
                            'Unlock AI-powered learning. Sign in to ask questions and explore your documents.',
                            { view: 'library', docId: activeDoc.id }
                          );
                        } else {
                          setTab('chat');
                        }
                      }}
                      className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 whitespace-nowrap"
                    >
                      Ask AI
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 2: Document Q&A */}
              {tab === 'chat' && (
                <div className="flex h-[540px] flex-col">
                  <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Grounded answers cite exact page numbers from {activeDoc.title}
                    </p>
                    <select
                      value={answerStyle}
                      onChange={(e) => setAnswerStyle(e.target.value as AnswerStyle)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="Simple">Simple explanation</option>
                      <option value="Detailed">Detailed explanation</option>
                      <option value="Exam-oriented">Exam-oriented answer</option>
                    </select>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto p-5">
                    {activeDoc.messages.length === 0 && (
                      <div className="py-12 text-center">
                        <p className="font-display text-base font-semibold text-slate-800 dark:text-slate-200">
                          Ask anything about this document
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Try: &ldquo;Summarize the key methodology&rdquo; or &ldquo;Define the main terms with page references&rdquo;
                        </p>
                      </div>
                    )}

                    {activeDoc.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                            m.role === 'user'
                              ? 'bg-blue-700 text-white'
                              : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100'
                          }`}
                        >
                          {m.role === 'user' ? (
                            <p className="text-sm leading-relaxed">{m.content}</p>
                          ) : (
                            <>
                              <MarkdownView content={m.content} />
                              {m.sources && m.sources.length > 0 && (
                                <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    Sources · {m.sources[0].docTitle}
                                  </p>
                                  <div className="mt-1.5 space-y-1.5">
                                    {m.sources.map((src, i) => (
                                      <p
                                        key={i}
                                        className="rounded-lg bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-900 dark:text-slate-300"
                                      >
                                        <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                                          p. {src.page}
                                        </span>{' '}
                                        {src.excerpt}
                                      </p>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}

                    {asking && (
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Searching relevant excerpts and drafting a grounded answer…
                      </div>
                    )}
                    {qaError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                        {qaError}
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={handleAskClick}
                    className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
                  >
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Ask a question about this document…"
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={asking || !question.trim()}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50"
                      aria-label="Send question"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              )}

              {/* Tab 3: Document Text Preview */}
              {tab === 'preview' && (
                <div className="max-h-[540px] space-y-4 overflow-y-auto p-5">
                  {activeDoc.chunks.slice(0, 12).map((chunk) => (
                    <div
                      key={chunk.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/30"
                    >
                      <p className="mb-1.5 font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                        Page {chunk.page}
                      </p>
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                        {chunk.text}
                      </p>
                    </div>
                  ))}
                  {activeDoc.chunks.length === 0 && (
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {activeDoc.previewText}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
