import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import type { FlashcardItem } from '../../types/app';

export const FlashcardsView: React.FC = () => {
  const {
    flashcardSets,
    documents,
    allSubjects,
    customSubjects,
    saveFlashcards,
    updateFlashcardStatus,
    removeFlashcardSet,
    preferredLanguage,
    showToast,
  } = useApp();

  const [activeSetId, setActiveSetId] = useState<string | null>(flashcardSets[0]?.id || null);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<number[] | null>(null);

  // Generator state
  const [showGenerator, setShowGenerator] = useState(flashcardSets.length === 0);
  const [sourceType, setSourceType] = useState<'subject' | 'document'>('subject');
  const [subjectId, setSubjectId] = useState('computer-science');
  const [docId, setDocId] = useState(documents[0]?.id || '');
  const [count, setCount] = useState(8);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!docId && documents.length > 0) {
      setDocId(documents[0].id);
    }
  }, [documents, docId]);

  const activeSet = flashcardSets.find((s) => s.id === activeSetId) || flashcardSets[0] || null;
  const displayCards: FlashcardItem[] = activeSet
    ? shuffledOrder
      ? shuffledOrder.map((i) => activeSet.cards[i]).filter(Boolean)
      : activeSet.cards
    : [];
  const currentCard = displayCards[cardIdx] || null;

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      let title = '';
      let content = '';
      if (sourceType === 'document') {
        const d = documents.find((x) => x.id === docId) || documents[0];
        if (!d) throw new Error('Upload a PDF document first to generate document flashcards.');
        title = d.title;
        content = d.chunks.slice(0, 10).map((c) => c.text).join('\n\n').slice(0, 16000) || d.previewText;
      } else {
        const s = allSubjects.find((x) => x.id === subjectId) || allSubjects[0];
        title = s.name;
        content = s.starterNotes;
      }

      const data = await postJson<{ cards?: Array<{ front: string; back: string; hint?: string }> }>(
        '/api/flashcards/generate',
        { title, sourceType, content, count, language: preferredLanguage }
      );

      const cards: FlashcardItem[] = (data.cards || []).map(
        (c, idx: number) => ({
          id: `fc-${Date.now()}-${idx}`,
          front: c.front,
          back: c.back,
          hint: c.hint || '',
          status: 'new',
        })
      );

      if (!cards.length) throw new Error('No flashcards returned. Try again.');

      const newSet = {
        id: `set-${Date.now()}`,
        title,
        sourceType,
        learnedCount: 0,
        cards,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveFlashcards(newSet);
      setActiveSetId(newSet.id);
      setCardIdx(0);
      setFlipped(false);
      setShuffledOrder(null);
      setShowGenerator(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      setError(msg);
      showToast(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleShuffle = () => {
    if (!activeSet) return;
    const indices = activeSet.cards.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    setShuffledOrder(indices);
    setCardIdx(0);
    setFlipped(false);
    showToast('Deck shuffled.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Flashcards
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Active-recall study decks generated from any subject or uploaded PDF document.
          </p>
        </div>
        <button
          onClick={() => setShowGenerator((v) => !v)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Deck
        </button>
      </div>

      {showGenerator && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Generate Flashcard Set
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Source Type
              </label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as 'subject' | 'document')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="subject">Subject Topic</option>
                <option value="document" disabled={documents.length === 0}>
                  Uploaded PDF ({documents.length})
                </option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                {sourceType === 'subject' ? 'Subject' : 'Document'}
              </label>
              {sourceType === 'subject' ? (
                <select
                  value={allSubjects.some((s) => s.id === subjectId) ? subjectId : allSubjects[0]?.id || ''}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {customSubjects.length > 0 && (
                    <optgroup label="My Custom Subjects">
                      {allSubjects
                        .filter((s) => s.isCustom)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <optgroup label="Built-in Subjects">
                    {allSubjects
                      .filter((s) => !s.isCustom)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </optgroup>
                </select>
              ) : (
                <select
                  value={docId}
                  onChange={(e) => setDocId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Number of Cards
              </label>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {[5, 8, 12, 16].map((n) => (
                  <option key={n} value={n}>
                    {n} cards
                  </option>
                ))}
              </select>
            </div>
          </div>
          {error && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            {flashcardSets.length > 0 && (
              <button
                onClick={() => setShowGenerator(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            )}
            <button
              disabled={generating}
              onClick={() => void handleGenerate()}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {generating ? 'Generating…' : 'Create Flashcards'}
            </button>
          </div>
        </div>
      )}

      {flashcardSets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <Layers className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 font-display text-base font-semibold text-slate-800 dark:text-slate-200">
            No saved flashcard sets yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Generate your first set above from any subject or uploaded PDF.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
          {/* Deck Selector */}
          <div className="space-y-2">
            {flashcardSets.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSetId(s.id);
                  setCardIdx(0);
                  setFlipped(false);
                  setShuffledOrder(null);
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                  activeSet?.id === s.id
                    ? 'border-blue-600/40 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-950/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {s.title}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {s.learnedCount}/{s.cards.length} learned · {s.sourceType}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeFlashcardSet(s.id);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  aria-label="Delete deck"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Interactive 3D Flip Card Stage */}
          {activeSet && currentCard && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums font-medium">
                  Card {cardIdx + 1} of {displayCards.length} · {activeSet.learnedCount}/{activeSet.cards.length} Learned
                </span>
                <button
                  onClick={handleShuffle}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Shuffle
                </button>
              </div>

              <div
                onClick={() => setFlipped((f) => !f)}
                className="perspective-1000 h-72 cursor-pointer select-none sm:h-80"
              >
                <div
                  className={`preserve-3d relative h-full w-full transition-transform duration-500 ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  {/* Front */}
                  <div className="backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                      Question · {currentCard.status === 'learned' ? 'Learned' : currentCard.status === 'revision' ? 'Marked for Revision' : 'Tap to flip'}
                    </p>
                    <h2 className="mt-4 max-w-xl font-display text-xl font-bold leading-snug text-slate-900 dark:text-white sm:text-2xl">
                      {currentCard.front}
                    </h2>
                    {currentCard.hint && (
                      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                        Hint: {currentCard.hint}
                      </p>
                    )}
                  </div>

                  {/* Back */}
                  <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-blue-200 bg-blue-50/70 p-8 text-center shadow-sm dark:border-blue-900/60 dark:bg-blue-950/40">
                    <p className="text-xs font-medium text-blue-700 dark:text-blue-400">Answer</p>
                    <p className="mt-4 max-w-xl text-base leading-relaxed font-medium text-slate-900 dark:text-slate-100 sm:text-lg">
                      {currentCard.back}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    disabled={cardIdx === 0}
                    onClick={() => {
                      setFlipped(false);
                      setCardIdx((i) => Math.max(0, i - 1));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <button
                    disabled={cardIdx >= displayCards.length - 1}
                    onClick={() => {
                      setFlipped(false);
                      setCardIdx((i) => Math.min(displayCards.length - 1, i + 1));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Next <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void updateFlashcardStatus(activeSet.id, currentCard.id, 'revision')}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      currentCard.status === 'revision'
                        ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Mark for Revision
                  </button>
                  <button
                    onClick={() => void updateFlashcardStatus(activeSet.id, currentCard.id, 'learned')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      currentCard.status === 'learned'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark as Learned
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
