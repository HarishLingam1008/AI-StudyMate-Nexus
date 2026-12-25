import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { SUBJECT_CATEGORIES, type SubjectCategory } from '../data/subjects';
import type { CustomSubject } from '../types/app';

interface CustomSubjectModalProps {
  open: boolean;
  initialSubject?: CustomSubject | null;
  isCloudSynced?: boolean;
  onClose: () => void;
  onSave: (subject: CustomSubject, isNew: boolean) => Promise<void>;
}

const MAX_TOPICS = 40;

export const CustomSubjectModal: React.FC<CustomSubjectModalProps> = ({
  open,
  initialSubject,
  isCloudSynced = false,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialSubject);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SubjectCategory>('Computer and Technology');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [topics, setTopics] = useState<string[]>([]);
  const [topicInput, setTopicInput] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTopicInput('');
    setEditingIdx(null);
    setEditingText('');
    if (initialSubject) {
      setName(initialSubject.name);
      setCategory(
        (SUBJECT_CATEGORIES as string[]).includes(initialSubject.category)
          ? (initialSubject.category as SubjectCategory)
          : 'General Education'
      );
      setDescription(initialSubject.description);
      setNotes(initialSubject.notes || '');
      setTopics([...initialSubject.topics]);
    } else {
      setName('');
      setCategory('Computer and Technology');
      setDescription('');
      setNotes('');
      setTopics([]);
    }
  }, [open, initialSubject]);

  if (!open) return null;

  const addTopicsFromInput = () => {
    const rawItems = topicInput
      .split(/[\n,]+/)
      .map((t) => t.trim().slice(0, 100))
      .filter(Boolean);
    if (!rawItems.length) return;

    const existingLower = new Set(topics.map((t) => t.toLowerCase()));
    const next = [...topics];
    let skipped = 0;

    for (const item of rawItems) {
      if (next.length >= MAX_TOPICS) break;
      if (existingLower.has(item.toLowerCase())) {
        skipped += 1;
        continue;
      }
      existingLower.add(item.toLowerCase());
      next.push(item);
    }

    setTopics(next);
    setTopicInput('');
    if (skipped > 0) {
      setError(`Skipped ${skipped} duplicate topic(s).`);
    } else if (rawItems.length > 0 && next.length === MAX_TOPICS) {
      setError(`Reached the maximum of ${MAX_TOPICS} topics per subject.`);
    } else {
      setError(null);
    }
  };

  const moveTopic = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= topics.length) return;
    setTopics((prev) => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const removeTopic = (index: number) => {
    setTopics((prev) => prev.filter((_, i) => i !== index));
    if (editingIdx === index) {
      setEditingIdx(null);
      setEditingText('');
    }
  };

  const commitTopicEdit = (index: number) => {
    const trimmed = editingText.trim().slice(0, 100);
    if (!trimmed) return;
    const duplicate = topics.some(
      (t, i) => i !== index && t.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setError('Another topic already uses that name.');
      return;
    }
    setTopics((prev) => prev.map((t, i) => (i === index ? trimmed : t)));
    setEditingIdx(null);
    setEditingText('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Enter a subject name (at least 2 characters).');
      return;
    }

    // Allow users who typed a topic without clicking Add to include it automatically
    let finalTopics = [...topics];
    if (topicInput.trim()) {
      const pending = topicInput
        .split(/[\n,]+/)
        .map((t) => t.trim().slice(0, 100))
        .filter(Boolean);
      const existingLower = new Set(finalTopics.map((t) => t.toLowerCase()));
      for (const item of pending) {
        if (finalTopics.length >= MAX_TOPICS) break;
        if (!existingLower.has(item.toLowerCase())) {
          existingLower.add(item.toLowerCase());
          finalTopics.push(item);
        }
      }
    }

    if (finalTopics.length === 0) {
      setError('Add at least one topic to personalize this subject.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const subject: CustomSubject = {
        id:
          initialSubject?.id ||
          `csub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName.slice(0, 100),
        category,
        description: description.trim().slice(0, 400),
        topics: finalTopics.slice(0, MAX_TOPICS),
        notes: notes.trim().slice(0, 2000),
        createdAt: initialSubject?.createdAt || now,
        updatedAt: now,
      };
      await onSave(subject, !isEditing);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save this subject right now. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-subject-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-scale-pop"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="custom-subject-modal-title"
              className="font-display text-xl font-bold text-slate-900 dark:text-white"
            >
              {isEditing ? 'Edit Custom Subject' : 'Create Custom Subject'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add your syllabus topics once to practice them in Quizzes, Flashcards, and AI Tutor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[1.35fr_0.95fr]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Subject Name *
              </label>
              <input
                type="text"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Compiler Design, Microeconomics II"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SubjectCategory)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {SUBJECT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Short Description
            </label>
            <input
              type="text"
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of what this course or exam covers…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Personalized Topic List Manager */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Personalized Topic List * ({topics.length}/{MAX_TOPICS})
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Separate multiple topics with commas
              </span>
            </div>

            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text');
                  if (text.includes('\n')) {
                    e.preventDefault();
                    const normalized = text
                      .split(/\r?\n+/)
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .join(', ');
                    setTopicInput((prev) => (prev.trim() ? `${prev.trim()}, ${normalized}` : normalized));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTopicsFromInput();
                  }
                }}
                placeholder="e.g., Lexical Analysis, Parsing, Syntax Trees"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={addTopicsFromInput}
                disabled={!topicInput.trim() || topics.length >= MAX_TOPICS}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {topics.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                No topics added yet. Add your chapters, units, or exam concepts above.
              </p>
            ) : (
              <ul className="mt-3 max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                {topics.map((topic, idx) => (
                  <li
                    key={`${topic}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    {editingIdx === idx ? (
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={editingText}
                          maxLength={100}
                          autoFocus
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitTopicEdit(idx);
                            } else if (e.key === 'Escape') {
                              setEditingIdx(null);
                            }
                          }}
                          className="flex-1 rounded-lg border border-blue-500 bg-slate-50 px-2.5 py-1 text-xs text-slate-900 outline-none dark:bg-slate-800 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => commitTopicEdit(idx)}
                          aria-label="Save topic"
                          className="rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        <span className="mr-2 font-mono text-[11px] text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        {topic}
                      </span>
                    )}

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTopic(idx, -1)}
                        aria-label="Move topic up"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === topics.length - 1}
                        onClick={() => moveTopic(idx, 1)}
                        aria-label="Move topic down"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIdx(idx);
                          setEditingText(topic);
                        }}
                        aria-label="Edit topic"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTopic(idx)}
                        aria-label="Remove topic"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Study Notes / Key Context (Optional)
              </label>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {notes.length}/2000
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paste key formulas, syllabus objectives, or definitions so AI flashcards & quizzes stay tightly aligned…"
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs leading-relaxed text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isCloudSynced
                ? 'Saves to Firestore (synced to your account)'
                : 'Saves to local storage (this browser only)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Subject'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
