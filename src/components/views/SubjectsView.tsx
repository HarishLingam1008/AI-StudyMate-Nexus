import { ArrowRight, BookOpen, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import {
  SUBJECT_CATEGORIES,
  SUBJECT_IMAGES,
  type SubjectCategory,
  type SubjectInfo,
} from '../../data/subjects';
import type { CustomSubject, DifficultyLevel } from '../../types/app';
import { CustomSubjectModal } from '../CustomSubjectModal';

export const SubjectsView: React.FC = () => {
  const {
    user,
    openAuthModal,
    quizAttempts,
    profile,
    updatePreferences,
    setActiveNav,
    setQuizPreset,
    saveFlashcards,
    preferredLanguage,
    showToast,
    customSubjects,
    allSubjects,
    saveCustomSubject,
    removeCustomSubject,
  } = useApp();

  const [category, setCategory] = useState<'All' | 'Custom' | SubjectCategory>('All');
  const [search, setSearch] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedDiff, setSelectedDiff] = useState<DifficultyLevel>('Beginner');
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<CustomSubject | null>(null);
  const [quickTopic, setQuickTopic] = useState('');
  const [topicActionBusy, setTopicActionBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const selectedSubject = useMemo(
    () => (selectedSubjectId ? allSubjects.find((s) => s.id === selectedSubjectId) || null : null),
    [selectedSubjectId, allSubjects]
  );

  const selectedCustomRecord = useMemo(
    () => (selectedSubject?.isCustom ? customSubjects.find((c) => c.id === selectedSubject.id) || null : null),
    [selectedSubject, customSubjects]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSubjects.filter((s) => {
      if (category === 'Custom' && !s.isCustom) return false;
      if (category !== 'All' && category !== 'Custom' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.topics.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allSubjects, category, search]);

  const statsForSubject = (name: string) => {
    const matching = quizAttempts.filter((a) => a.subject.toLowerCase() === name.toLowerCase());
    if (!matching.length) return { quizzes: 0, accuracy: 0 };
    const avg = Math.round(matching.reduce((acc, a) => acc + a.accuracy, 0) / matching.length);
    return { quizzes: matching.length, accuracy: avg };
  };

  const toggleFocusSubject = (subjectId: string) => {
    if (!profile) return;
    const set = new Set(profile.selectedSubjects);
    if (set.has(subjectId)) set.delete(subjectId);
    else set.add(subjectId);
    void updatePreferences({ selectedSubjects: Array.from(set) });
  };

  const handleGenerateFlashcards = async (subject: SubjectInfo) => {
    setCreatingDeck(true);
    try {
      const data = await postJson<{ cards?: Array<{ front: string; back: string; hint?: string }> }>(
        '/api/flashcards/generate',
        {
          title: subject.name,
          sourceType: 'subject',
          content: `${subject.starterNotes} Focus on ${selectedDiff} level concepts across: ${subject.topics.join(', ')}.`,
          count: 8,
          language: preferredLanguage,
        }
      );
      const cards = (data.cards || []).map((c, i: number) => ({
        id: `fc-${Date.now()}-${i}`,
        front: c.front,
        back: c.back,
        hint: c.hint || '',
        status: 'new' as const,
      }));
      if (cards.length) {
        await saveFlashcards({
          id: `set-${Date.now()}`,
          title: `${subject.name} (${selectedDiff})`,
          sourceType: 'subject',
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
      setCreatingDeck(false);
    }
  };

  const handleQuickAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomRecord) return;
    const raw = quickTopic.trim().slice(0, 100);
    if (!raw) return;
    if (selectedCustomRecord.topics.length >= 40) {
      setActionError('You can add up to 40 topics per custom subject.');
      return;
    }
    if (selectedCustomRecord.topics.some((t) => t.toLowerCase() === raw.toLowerCase())) {
      setActionError('That topic is already in this subject.');
      return;
    }
    setActionError(null);
    setTopicActionBusy(true);
    try {
      await saveCustomSubject(
        {
          ...selectedCustomRecord,
          topics: [...selectedCustomRecord.topics, raw],
          updatedAt: new Date().toISOString(),
        },
        false
      );
      setQuickTopic('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to add topic.');
    } finally {
      setTopicActionBusy(false);
    }
  };

  const handleQuickRemoveTopic = async (topicToRemove: string) => {
    if (!selectedCustomRecord) return;
    if (selectedCustomRecord.topics.length <= 1) {
      setActionError('Keep at least one topic in this subject, or delete the subject instead.');
      return;
    }
    setActionError(null);
    setTopicActionBusy(true);
    try {
      await saveCustomSubject(
        {
          ...selectedCustomRecord,
          topics: selectedCustomRecord.topics.filter((t) => t !== topicToRemove),
          updatedAt: new Date().toISOString(),
        },
        false
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove topic.');
    } finally {
      setTopicActionBusy(false);
    }
  };

  const handleDeleteCustom = async (subjectId: string) => {
    setActionError(null);
    try {
      await removeCustomSubject(subjectId);
      setConfirmDeleteId(null);
      if (selectedSubjectId === subjectId) setSelectedSubjectId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete custom subject.');
    }
  };

  const handleSaveInlineNotes = async () => {
    if (!selectedCustomRecord) return;
    setActionError(null);
    setSavingNotes(true);
    try {
      await saveCustomSubject(
        {
          ...selectedCustomRecord,
          notes: notesDraft.trim().slice(0, 2000),
          updatedAt: new Date().toISOString(),
        },
        false
      );
      setEditingNotes(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save study notes.');
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Explore Subjects
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Browse {allSubjects.length} subjects ({customSubjects.length} custom) across Science, Technology, Math, Languages, Engineering, and General Education.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subjects or topics…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            onClick={() => {
              setEditingSubject(null);
              setModalOpen(true);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New Subject
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['All', 'Custom', ...SUBJECT_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              category === cat
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {cat === 'Custom'
              ? `My Subjects (${customSubjects.length})`
              : cat}
          </button>
        ))}
      </div>

      {/* Category Featured Visual Banners */}
      {category === 'All' && !search && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { cat: 'Science' as const, img: SUBJECT_IMAGES.science, title: 'Science & Labs', desc: 'Physics, Chemistry, Biology, Biotech & Astronomy' },
            { cat: 'Computer and Technology' as const, img: SUBJECT_IMAGES.cs, title: 'Computer & AI', desc: 'CS, Machine Learning, Analytics, Security & Cloud' },
            { cat: 'Mathematics' as const, img: SUBJECT_IMAGES.math, title: 'Math & Engineering', desc: 'Calculus, Statistics, Civil, Mechanical & Electrical' },
          ].map((b) => (
            <button
              key={b.cat}
              onClick={() => setCategory(b.cat)}
              className="group relative h-44 overflow-hidden rounded-2xl border border-slate-200 text-left dark:border-slate-800"
            >
              <img
                src={b.img}
                alt={b.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-5 flex flex-col justify-end">
                <p className="font-display text-lg font-bold text-white">{b.title}</p>
                <p className="mt-0.5 text-xs text-slate-200">{b.desc}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Subject Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 font-display text-base font-semibold text-slate-800 dark:text-slate-200">
            {category === 'Custom'
              ? 'No custom subjects yet'
              : 'No matching subjects found'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {category === 'Custom'
              ? 'Create a custom subject with your own topic list to use across Quizzes, Flashcards, and AI Tutor.'
              : 'Try a different search term or create a custom subject.'}
          </p>
          <button
            onClick={() => {
              setEditingSubject(null);
              setModalOpen(true);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Custom Subject
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((subject) => {
            const st = statsForSubject(subject.name);
            const isFocused = profile?.selectedSubjects.includes(subject.id);
            return (
              <div
                key={subject.id}
                onClick={() => {
                  setActionError(null);
                  setConfirmDeleteId(null);
                  setQuickTopic('');
                  setEditingNotes(false);
                  setNotesDraft('');
                  setSelectedSubjectId(subject.id);
                }}
                className="flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-500/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {subject.category}
                      {subject.isCustom ? ' · Custom' : ''}
                    </span>
                    <span>
                      {st.quizzes > 0
                        ? `${st.accuracy}% avg`
                        : isFocused
                          ? 'Saved'
                          : `${subject.topics.length} topic${subject.topics.length === 1 ? '' : 's'}`}
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {subject.name}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {subject.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500 tabular-nums dark:text-slate-400">
                    {st.quizzes > 0 ? `${st.quizzes} quizzes taken` : 'Ready to practice'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400">
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subject Detail Modal */}
      {selectedSubject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setSelectedSubjectId(null);
            setConfirmDeleteId(null);
            setActionError(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-scale-pop"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  {selectedSubject.category}
                  {selectedSubject.isCustom
                    ? user
                      ? ' · Custom Subject (Firestore)'
                      : ' · Custom Subject (Local Storage)'
                    : ''}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {selectedSubject.name}
                </h2>
              </div>
              {selectedCustomRecord && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => {
                      setEditingSubject(selectedCustomRecord);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    aria-label="Edit custom subject"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() =>
                      setConfirmDeleteId((prev) =>
                        prev === selectedCustomRecord.id ? null : selectedCustomRecord.id
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    aria-label="Delete custom subject"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>

            {confirmDeleteId === selectedSubject.id && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <span>Delete &ldquo;{selectedSubject.name}&rdquo; and its custom topic list?</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-lg px-2.5 py-1 font-medium hover:bg-red-100 dark:hover:bg-red-900/40"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => void handleDeleteCustom(selectedSubject.id)}
                    className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}

            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {selectedSubject.description}
            </p>
            {selectedCustomRecord && !user && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Stored in this browser&rsquo;s local storage.{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('Sign in to sync your custom subjects to Firestore.')}
                  className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  Sign in to sync to Firestore
                </button>
                .
              </p>
            )}

            {/* Difficulty selector */}
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Select Difficulty Level
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['Beginner', 'Intermediate', 'Advanced', 'Expert'] as DifficultyLevel[]).map((diff) => (
                  <button
                    key={diff}
                    onClick={() => setSelectedDiff(diff)}
                    className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                      selectedDiff === diff
                        ? 'bg-blue-700 text-white'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>

            {/* Topics list */}
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                {selectedSubject.isCustom ? 'Your Topic List' : 'Core Topics & Practice Modules'} ({selectedSubject.topics.length})
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {selectedSubject.topics.map((topic) => (
                  <div
                    key={topic}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <span className="min-w-0 flex-1 font-medium text-slate-800 dark:text-slate-200">
                      {topic}
                    </span>
                    <div className="flex shrink-0 items-center gap-3">
                      <button
                        onClick={() => {
                          setQuizPreset({
                            subjectId: selectedSubject.id,
                            topic,
                            difficulty: selectedDiff,
                          });
                          setSelectedSubjectId(null);
                          setActiveNav('quizzes');
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                      >
                        Practice Quiz
                      </button>
                      {selectedCustomRecord && (
                        <button
                          disabled={topicActionBusy || selectedCustomRecord.topics.length <= 1}
                          onClick={() => void handleQuickRemoveTopic(topic)}
                          aria-label={`Remove ${topic}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {selectedCustomRecord && (
                <form
                  onSubmit={(e) => void handleQuickAddTopic(e)}
                  className="mt-2.5 flex gap-2"
                >
                  <input
                    type="text"
                    maxLength={100}
                    value={quickTopic}
                    onChange={(e) => setQuickTopic(e.target.value)}
                    placeholder="Quick-add another topic…"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={topicActionBusy || !quickTopic.trim()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Topic
                  </button>
                </form>
              )}

              {actionError && (
                <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {actionError}
                </p>
              )}
            </div>

            {/* Custom Subject Study Notes */}
            {selectedCustomRecord && (
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Study Notes &amp; Key Context
                  </p>
                  {!editingNotes ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNotesDraft(selectedCustomRecord.notes || '');
                        setEditingNotes(true);
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      {selectedCustomRecord.notes ? 'Edit Notes' : 'Add Notes'}
                    </button>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {notesDraft.length}/2000
                    </span>
                  )}
                </div>

                {editingNotes ? (
                  <div className="space-y-2">
                    <textarea
                      rows={4}
                      maxLength={2000}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Add formulas, definitions, or exam focus notes to ground your AI quizzes and flashcards…"
                      className="w-full resize-none rounded-xl border border-blue-500 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 outline-none dark:bg-slate-800 dark:text-slate-100"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNotes(false);
                          setNotesDraft(selectedCustomRecord.notes || '');
                        }}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingNotes}
                        onClick={() => void handleSaveInlineNotes()}
                        className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                      >
                        {savingNotes ? 'Saving…' : 'Save Notes'}
                      </button>
                    </div>
                  </div>
                ) : selectedCustomRecord.notes ? (
                  <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                    {selectedCustomRecord.notes}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    No study notes yet. Add notes so AI quizzes and flashcards stay aligned with your syllabus.
                  </p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => {
                  setQuizPreset({
                    subjectId: selectedSubject.id,
                    topic: 'All Topics',
                    difficulty: selectedDiff,
                  });
                  setSelectedSubjectId(null);
                  setActiveNav('quizzes');
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                Start {selectedDiff} Quiz
              </button>
              <button
                disabled={creatingDeck}
                onClick={() => void handleGenerateFlashcards(selectedSubject)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Layers className="h-4 w-4" />
                {creatingDeck ? 'Generating…' : 'Flashcards'}
              </button>
              {profile && (
                <button
                  onClick={() => toggleFocusSubject(selectedSubject.id)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {profile.selectedSubjects.includes(selectedSubject.id) ? 'Saved' : 'Save Subject'}
                </button>
              )}
              <button
                onClick={() => {
                  setSelectedSubjectId(null);
                  setConfirmDeleteId(null);
                  setActionError(null);
                }}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomSubjectModal
        open={modalOpen}
        initialSubject={editingSubject}
        isCloudSynced={Boolean(user)}
        onClose={() => {
          setModalOpen(false);
          setEditingSubject(null);
        }}
        onSave={async (subject, isNew) => {
          await saveCustomSubject(subject, isNew);
          if (isNew) {
            setSelectedSubjectId(subject.id);
          }
        }}
      />
    </div>
  );
};
