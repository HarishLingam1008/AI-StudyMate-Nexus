import {
  CheckCircle2,
  Download,
  Mic,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import { deleteAudioNote, loadAudioNotes, saveAudioNote } from '../../lib/extendedStore';
import { exportMarkdownToPdf } from '../../lib/pdfExporter';
import type { AudioNoteRecord } from '../../types/app';
import { MarkdownView } from '../MarkdownView';

interface AudioQuizQ {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

const ACCEPTED_MIMES = new Set([
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/m4a',
  'audio/mp4',
  'audio/flac',
  'audio/aac',
]);

export const AudioNotesView: React.FC = () => {
  const { user, preferredLanguage, recordLearningActivity, showToast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [transcript, setTranscript] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [notesList, setNotesList] = useState<AudioNoteRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<AudioQuizQ[]>([]);
  const [quizAns, setQuizAns] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadAudioNotes(user.uid)
      .then((list) => {
        setNotesList(list);
        if (list.length > 0) setActiveId(list[0].id);
      })
      .catch(() => {});
  }, [user]);

  const active = notesList.find((n) => n.id === activeId) || notesList[0] || null;

  const handleAudioFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const mime = file.type.toLowerCase() === 'audio/x-m4a' ? 'audio/m4a' : file.type.toLowerCase();
    if (!ACCEPTED_MIMES.has(mime)) {
      setError('Supported formats: MP3, WAV, WebM, M4A, OGG, FLAC, AAC.');
      return;
    }
    const isLocalOrRunHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname.endsWith('.run.app'));
    const maxAudioBytes = isLocalOrRunHost ? 10 * 1024 * 1024 : 3 * 1024 * 1024;
    if (file.size > maxAudioBytes) {
      setError(
        isLocalOrRunHost
          ? 'Audio file must be under 10 MB.'
          : 'Audio file must be under 3 MB on serverless hosting. Compress the clip or paste the transcript below.'
      );
      return;
    }
    setFileName(file.name);
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ''));

    const reader = new FileReader();
    reader.onload = async () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      const b64 = url.split(',')[1] || '';
      if (!b64) {
        setError('Could not read audio file bytes.');
        return;
      }
      setTranscribing(true);
      try {
        const data = await postJson<{ transcript: string }>('/api/audio/transcribe', {
          mimeType: mime,
          data: b64,
        });
        setTranscript(data.transcript);
        showToast('Audio transcribed successfully.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Audio transcription failed.');
      } finally {
        setTranscribing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const generateNotes = async () => {
    if (transcript.trim().length < 20) {
      setError('Upload an audio file or paste a transcript (minimum 20 characters).');
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      const data = await postJson<{
        summary: string;
        notes: string;
        concepts: string[];
        quiz: AudioQuizQ[];
      }>('/api/audio/analyze', {
        title: title.trim() || 'Lecture Recording',
        transcript: transcript.trim(),
        language: preferredLanguage,
      });
      const rec: AudioNoteRecord = {
        id: `aud-${Date.now()}`,
        title: title.trim() || 'Lecture Recording',
        transcript: transcript.trim(),
        summary: data.summary,
        notes: data.notes,
        concepts: data.concepts || [],
        createdAt: new Date().toISOString(),
      };
      setNotesList((prev) => [rec, ...prev]);
      setActiveId(rec.id);
      setQuiz(data.quiz || []);
      setQuizAns({});
      if (user) await saveAudioNote(user.uid, rec).catch(() => {});
      await recordLearningActivity({
        type: 'audio',
        title: `Audio Notes: ${rec.title}`,
        detail: `${rec.concepts.length} key concepts extracted`,
        xpEarned: 20,
        studyMinutesAdd: 5,
      });
      showToast('Structured notes & quiz generated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Note generation failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const exportPdf = async (rec: AudioNoteRecord) => {
    const md = [
      `# ${rec.title}`,
      `## Summary\n${rec.summary}`,
      rec.concepts.length ? `## Key Concepts\n${rec.concepts.map((c) => `- ${c}`).join('\n')}` : '',
      `## Structured Notes\n${rec.notes}`,
      `## Full Transcript\n${rec.transcript}`,
    ].filter(Boolean).join('\n\n');
    await exportMarkdownToPdf({
      title: rec.title,
      subtitle: 'Audio-to-Notes transcription & study guide',
      fileNameBase: `Audio_${rec.title}`,
      markdown: md,
    });
    showToast('Audio notes exported to PDF.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Audio-to-Notes
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Upload lecture or voice recordings to transcribe accurately, then create summaries, structured notes, key concepts, and quizzes.
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-700/70 dark:bg-[#182235]">
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => handleAudioFile(e.target.files?.[0])}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Recording Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Data Structures Lecture 4 — Trees"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
            />
          </div>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={transcribing}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            {transcribing ? 'Transcribing…' : fileName ? 'Change Audio' : 'Upload Audio (max 10 MB)'}
          </button>
        </div>

        {fileName && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Selected file: <span className="font-medium text-slate-700 dark:text-slate-200">{fileName}</span>
          </p>
        )}

        <textarea
          rows={5}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Transcript appears here after uploading an audio recording (or paste a lecture transcript manually)…"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
        />

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {transcript.length.toLocaleString()} chars
          </span>
          <button
            onClick={() => void generateNotes()}
            disabled={analyzing || transcribing || transcript.trim().length < 20}
            className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
          >
            {analyzing ? 'Building Notes & Quiz…' : 'Generate Notes & Quiz'}
          </button>
        </div>
      </section>

      {active ? (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-700/60">
              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={active.id}
                  onChange={(e) => setActiveId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-[#131B2A] dark:text-white"
                >
                  {notesList.map((n) => (
                    <option key={n.id} value={n.id}>{n.title}</option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    setNotesList((prev) => prev.filter((x) => x.id !== active.id));
                    if (user) void deleteAudioNote(user.uid, active.id).catch(() => {});
                  }}
                  className="p-1 text-slate-400 hover:text-red-600"
                  aria-label="Delete audio note"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                onClick={() => void exportPdf(active)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Summary</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{active.summary}</p>
            </div>

            {active.concepts.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Key Concepts</h3>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{active.concepts.join(' · ')}</p>
              </div>
            )}

            <div className="border-t border-slate-100 pt-4 dark:border-slate-700/60">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Structured Notes</h3>
              <MarkdownView content={active.notes} className="text-sm" />
            </div>
          </section>

          {quiz.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Lecture Check Quiz
              </h2>
              {quiz.map((q, idx) => {
                const chosen = quizAns[idx];
                return (
                  <div key={idx} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/60">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{idx + 1}. {q.question}</p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt) => {
                        const isSel = chosen === opt;
                        const isRight = opt === q.correctAnswer;
                        let cls = 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-200';
                        if (chosen) {
                          if (isRight) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200';
                          else if (isSel) cls = 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200';
                        }
                        return (
                          <button
                            key={opt}
                            disabled={Boolean(chosen)}
                            onClick={() => setQuizAns((prev) => ({ ...prev, [idx]: opt }))}
                            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium ${cls}`}
                          >
                            <span>{opt}</span>
                            {chosen && isRight && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                            {chosen && isSel && !isRight && <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />}
                          </button>
                        );
                      })}
                    </div>
                    {chosen && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{q.explanation}</p>}
                  </div>
                );
              })}
            </section>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-[#182235]">
          <Mic className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Upload a lecture recording to generate notes
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            MP3, WAV, M4A, WebM, OGG, FLAC, and AAC recordings up to 10 MB are supported.
          </p>
        </div>
      )}
    </div>
  );
};
