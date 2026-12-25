import type { Express, Response } from 'express';
import { z } from 'zod';
import {
  FAST_TEXT_MODEL,
  FAST_THINKING_LEVEL,
  GeminiServiceError,
  TEXT_MODEL,
  TRANSCRIBE_MODEL,
  getAudioGeminiClient,
  getCached,
  getGeminiClient,
  makeCacheKey,
  runDeduplicated,
  safeParseJson,
  setCached,
  withGeminiRetry,
} from './gemini.ts';

const LANGUAGES = ['English', 'Tamil', 'Simple English'] as const;

type SendApiErrorFn = (
  res: Response,
  status: number,
  error: string,
  errorCode: string,
  extra?: Record<string, unknown>
) => void;

type SendGeminiErrorFn = (res: Response, err: GeminiServiceError) => void;

function langDirective(language: (typeof LANGUAGES)[number]): string {
  if (language === 'Tamil') {
    return 'Write in clear, natural academic Tamil (keep standard math symbols, formulas, and technical terms readable where appropriate).';
  }
  if (language === 'Simple English') {
    return 'Write in plain, beginner-friendly simple English with short sentences and everyday analogies.';
  }
  return 'Write in clear, precise academic English.';
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let id = '';
  if (host === 'youtu.be') {
    id = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      id = parsed.searchParams.get('v') || '';
    } else if (
      parsed.pathname.startsWith('/embed/') ||
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/live/')
    ) {
      id = parsed.pathname.split('/').filter(Boolean)[1] || '';
    }
  } else {
    return null;
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function isAllowedYouTubeCaptionHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    return (
      h === 'www.youtube.com' ||
      h === 'youtube.com' ||
      h.endsWith('.youtube.com') ||
      h.endsWith('.googlevideo.com')
    );
  } catch {
    return false;
  }
}

function extractBalancedJsonObject(source: string, marker: string): string | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return null;
}

export const EXTENDED_API_METHODS: Record<string, string[]> = {
  '/api/tutor': ['POST'],
  '/api/planner/generate': ['POST'],
  '/api/pyq/analyze': ['POST'],
  '/api/evaluate-answer': ['POST'],
  '/api/youtube/transcript': ['POST'],
  '/api/youtube/analyze': ['POST'],
  '/api/image-learn': ['POST'],
  '/api/mindmap/generate': ['POST'],
  '/api/audio/transcribe': ['POST'],
  '/api/audio/analyze': ['POST'],
};

export function registerExtendedRoutes(
  app: Express,
  sendApiError: SendApiErrorFn,
  sendGeminiError: SendGeminiErrorFn
): void {
  // 1. AI Tutor (multi-turn, step-by-step, English / Tamil, 3 levels)
  app.post('/api/tutor', async (req, res) => {
    try {
      const schema = z.object({
        subject: z.string().trim().min(1).max(120),
        question: z.string().trim().min(2).max(2500),
        level: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
        language: z.enum(LANGUAGES).default('English'),
        history: z
          .array(
            z.object({
              role: z.enum(['user', 'assistant']),
              content: z.string().max(4000),
            })
          )
          .max(16)
          .default([]),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please enter a valid academic question (2-2500 characters).', 'INVALID_TUTOR_PAYLOAD');
        return;
      }

      const { subject, question, level, language, history } = parsed.data;
      const convo = history
        .slice(-8)
        .map((h) => `${h.role === 'user' ? 'Student' : 'Tutor'}: ${h.content}`)
        .join('\n\n');

      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are AI StudyMate Tutor, an expert, patient educator for ${subject}. Explain concepts accurately at the ${level} level. ${langDirective(language)} Always structure explanations cleanly in Markdown with: 1) Direct Answer / Core Idea, 2) Step-by-Step Explanation, 3) Worked Example, 4) Real-World Application, and 5) Quick Check Question or Key Takeaway. Maintain factual accuracy and build logically on previous conversation turns.`,
          input: `${convo ? `CONVERSATION HISTORY:\n${convo}\n\n` : ''}STUDENT QUESTION (${subject}, ${level}):\n${question}`,
          generation_config: { thinking_level: 'low' },
          store: false,
        })
      );

      const answer = (interaction.output_text || '').trim();
      if (!answer) {
        sendApiError(res, 502, 'The AI Tutor returned an empty response. Please try again.', 'EMPTY_TUTOR_RESPONSE');
        return;
      }
      res.json({ success: true, answer });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'AI Tutor could not answer right now.', 'TUTOR_ERROR');
    }
  });

  // 2. AI Study Planner Generator
  app.post('/api/planner/generate', async (req, res) => {
    try {
      const schema = z.object({
        subjects: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(100),
              topics: z.string().trim().min(1).max(800),
              difficulty: z.enum(['Easy', 'Medium', 'Hard']),
              examDate: z.string().trim().min(4).max(24),
            })
          )
          .min(1)
          .max(12),
        hoursPerDay: z.number().min(0.5).max(16),
        startDate: z.string().trim().max(24).optional(),
        daysCount: z.number().int().min(3).max(14).default(7),
        incompleteTopics: z.array(z.string().max(160)).max(30).default([]),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please add at least one valid subject with topics, exam date, and study hours.', 'INVALID_PLANNER_PAYLOAD');
        return;
      }

      const { subjects, hoursPerDay, startDate, daysCount, incompleteTopics, language } = parsed.data;
      const start = startDate || new Date().toISOString().slice(0, 10);

      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: FAST_TEXT_MODEL,
          system_instruction: `You are an academic study planner. Build a realistic, balanced ${daysCount}-day daily and weekly study schedule starting ${start} with at most ${Math.round(hoursPerDay * 60)} minutes per day. Prioritize Hard subjects, sooner exam dates, and any unfinished topics. Include dedicated Revision sessions every 2-3 days and before exam dates. ${langDirective(language)}`,
          input: `Subjects & Exam Dates:\n${subjects.map((s) => `- ${s.name} (Difficulty: ${s.difficulty}, Exam: ${s.examDate}): ${s.topics}`).join('\n')}${incompleteTopics.length ? `\n\nUnfinished / Priority Topics:\n${incompleteTopics.map((t) => `- ${t}`).join('\n')}` : ''}\n\nDaily Capacity: ${hoursPerDay} hours/day\nStart Date: ${start}\nSchedule Days: ${daysCount}\nGenerate realistic tasks with ISO date strings (YYYY-MM-DD), day label, subject, topic, taskType (study | revision | practice), difficulty (Easy | Medium | Hard), priority (high | medium | low), durationMinutes (20-120), and concise notes.`,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                strategy: { type: 'string' },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      date: { type: 'string' },
                      subject: { type: 'string' },
                      topic: { type: 'string' },
                      taskType: { type: 'string', enum: ['study', 'revision', 'practice'] },
                      difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
                      priority: { type: 'string', enum: ['high', 'medium', 'low'] },
                      durationMinutes: { type: 'integer' },
                      notes: { type: 'string' },
                    },
                    required: ['date', 'subject', 'topic', 'taskType', 'difficulty', 'priority', 'durationMinutes'],
                  },
                },
              },
              required: ['strategy', 'tasks'],
            },
          },
        })
      );

      const data = safeParseJson<{ strategy?: string; tasks?: unknown[] } | null>(interaction.output_text, null);
      if (!data || !Array.isArray(data.tasks) || data.tasks.length === 0) {
        sendApiError(res, 502, 'Could not generate a structured study schedule. Please try again.', 'INVALID_MODEL_OUTPUT');
        return;
      }
      res.json({
        success: true,
        strategy: data.strategy || 'Prioritized schedule based on exam dates and difficulty.',
        tasks: data.tasks.slice(0, 60),
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Study plan generation failed.', 'PLANNER_ERROR');
    }
  });

  // 3. Previous Year Question (PYQ) Analyzer
  app.post('/api/pyq/analyze', async (req, res) => {
    try {
      const schema = z.object({
        subject: z.string().trim().min(1).max(120),
        papers: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(120),
              text: z.string().trim().min(20).max(20000),
            })
          )
          .min(1)
          .max(6),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Upload at least one readable question paper PDF.', 'INVALID_PYQ_PAYLOAD');
        return;
      }

      const { subject, papers, language } = parsed.data;
      const combined = papers
        .map((p, idx) => `=== PAPER ${idx + 1}: ${p.label} ===\n${p.text.slice(0, 12000)}`)
        .join('\n\n');

      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are an academic Previous Year Question (PYQ) analyst for ${subject}. Extract ACTUAL questions present in the uploaded papers—never invent fake historical questions. Group semantically similar/repeated questions carefully and compute historical frequency counts STRICTLY based on how many uploaded papers contain them. Categorize each by unit, topic, and marks (e.g., 2, 5, 10, 13, 16, or inferred). Separately generate suggested practice questions for high-coverage topics and clearly label them as practice recommendations, NEVER guaranteed exam predictions. ${langDirective(language)}`,
          input: `Analyze these ${papers.length} uploaded paper(s) for ${subject}:\n\n${combined}`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                overview: { type: 'string' },
                disclaimer: { type: 'string' },
                extractedQuestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      unit: { type: 'string' },
                      topic: { type: 'string' },
                      marks: { type: 'string' },
                      paperLabels: { type: 'array', items: { type: 'string' } },
                      frequency: { type: 'integer' },
                    },
                    required: ['question', 'unit', 'topic', 'marks', 'paperLabels', 'frequency'],
                  },
                },
                topicFrequency: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      topic: { type: 'string' },
                      unit: { type: 'string' },
                      count: { type: 'integer' },
                      totalMarks: { type: 'string' },
                      importance: { type: 'string', enum: ['High', 'Medium', 'Standard'] },
                    },
                    required: ['topic', 'unit', 'count', 'importance'],
                  },
                },
                practiceQuestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      topic: { type: 'string' },
                      marks: { type: 'string' },
                      rationale: { type: 'string' },
                    },
                    required: ['question', 'topic', 'marks', 'rationale'],
                  },
                },
              },
              required: ['overview', 'extractedQuestions', 'topicFrequency', 'practiceQuestions'],
            },
          },
        })
      );

      const data = safeParseJson<Record<string, unknown> | null>(interaction.output_text, null);
      if (!data || !Array.isArray(data.extractedQuestions)) {
        sendApiError(res, 502, 'Could not parse PYQ analysis output. Please retry.', 'INVALID_MODEL_OUTPUT');
        return;
      }

      res.json({
        success: true,
        overview: typeof data.overview === 'string' ? data.overview : '',
        disclaimer:
          'Historical frequency reflects only the uploaded question papers and does not guarantee which questions will appear in future exams.',
        extractedQuestions: (data.extractedQuestions as unknown[]).slice(0, 80),
        topicFrequency: Array.isArray(data.topicFrequency) ? data.topicFrequency.slice(0, 30) : [],
        practiceQuestions: Array.isArray(data.practiceQuestions) ? data.practiceQuestions.slice(0, 15) : [],
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'PYQ analysis failed.', 'PYQ_ERROR');
    }
  });

  // 4. AI Answer Evaluator (2, 5, 10, 13 marks with configurable rubric weights)
  app.post('/api/evaluate-answer', async (req, res) => {
    try {
      const schema = z.object({
        subject: z.string().trim().min(1).max(120).default('General'),
        question: z.string().trim().min(5).max(2000),
        studentAnswer: z.string().trim().min(5).max(8000),
        maxMarks: z.union([z.literal(2), z.literal(5), z.literal(10), z.literal(13)]),
        rubricWeights: z
          .object({
            correctness: z.number().min(0).max(100),
            relevance: z.number().min(0).max(100),
            completeness: z.number().min(0).max(100),
            clarity: z.number().min(0).max(100),
          })
          .default({ correctness: 40, relevance: 20, completeness: 25, clarity: 15 }),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please enter both the question and your answer (at least 5 characters each).', 'INVALID_EVAL_PAYLOAD');
        return;
      }

      const { subject, question, studentAnswer, maxMarks, rubricWeights, language } = parsed.data;
      const weightSum =
        rubricWeights.correctness +
        rubricWeights.relevance +
        rubricWeights.completeness +
        rubricWeights.clarity;
      const norm = weightSum > 0
        ? {
            correctness: Math.round((rubricWeights.correctness / weightSum) * 100),
            relevance: Math.round((rubricWeights.relevance / weightSum) * 100),
            completeness: Math.round((rubricWeights.completeness / weightSum) * 100),
            clarity: Math.round((rubricWeights.clarity / weightSum) * 100),
          }
        : { correctness: 40, relevance: 20, completeness: 25, clarity: 15 };

      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are a fair, rigorous university examiner for ${subject}. Grade strictly out of ${maxMarks} marks using these rubric weights: Correctness ${norm.correctness}%, Relevance ${norm.relevance}%, Completeness ${norm.completeness}%, Clarity ${norm.clarity}%. Penalize factual errors and missing key concepts fairly. Expected depth scales with marks (${maxMarks === 2 ? 'concise definition/key point' : maxMarks === 5 ? 'clear structured points + brief example' : 'comprehensive structured answer with headings, examples/diagrams, and conclusion'}). ${langDirective(language)}`,
          input: `Question (${maxMarks} marks):\n${question}\n\nStudent Answer:\n${studentAnswer}\n\nEvaluate fairly and return JSON.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                score: { type: 'number' },
                maxMarks: { type: 'integer' },
                breakdown: {
                  type: 'object',
                  properties: {
                    correctness: { type: 'number' },
                    relevance: { type: 'number' },
                    completeness: { type: 'number' },
                    clarity: { type: 'number' },
                  },
                  required: ['correctness', 'relevance', 'completeness', 'clarity'],
                },
                verdict: { type: 'string' },
                missingPoints: { type: 'array', items: { type: 'string' } },
                factualMistakes: { type: 'array', items: { type: 'string' } },
                improvementTips: { type: 'array', items: { type: 'string' } },
                modelAnswer: { type: 'string' },
              },
              required: ['score', 'maxMarks', 'breakdown', 'verdict', 'missingPoints', 'factualMistakes', 'improvementTips', 'modelAnswer'],
            },
          },
        })
      );

      const data = safeParseJson<Record<string, unknown> | null>(interaction.output_text, null);
      if (!data || typeof data.score !== 'number') {
        sendApiError(res, 502, 'Could not evaluate the answer properly. Please try again.', 'INVALID_MODEL_OUTPUT');
        return;
      }

      const clampedScore = Math.max(0, Math.min(maxMarks, Math.round(data.score * 2) / 2));
      res.json({
        success: true,
        ...data,
        score: clampedScore,
        maxMarks,
        rubricWeights: norm,
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Answer evaluation failed.', 'EVAL_ERROR');
    }
  });

  // 5a. YouTube Transcript Extractor (strict host allowlist, honest unavailable error)
  app.post('/api/youtube/transcript', async (req, res) => {
    try {
      const schema = z.object({
        url: z.string().trim().min(10).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please enter a valid YouTube video URL.', 'INVALID_YOUTUBE_URL');
        return;
      }

      const videoId = extractYouTubeVideoId(parsed.data.url);
      if (!videoId) {
        sendApiError(res, 400, 'Only valid youtube.com or youtu.be video URLs are supported.', 'INVALID_YOUTUBE_URL');
        return;
      }

      const cacheKey = makeCacheKey('yt-transcript', { videoId });
      const cached = getCached<{ videoId: string; title: string; transcript: string; language: string }>(cacheKey);
      if (cached) {
        res.json({ success: true, ...cached, cached: true });
        return;
      }

      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
      const pageRes = await fetch(watchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AIStudyMate/1.0)',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!pageRes.ok) {
        sendApiError(
          res,
          422,
          'Could not retrieve captions from YouTube right now. Paste the transcript manually to continue.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }
      const html = await pageRes.text();
      const playerJsonStr = extractBalancedJsonObject(html, 'ytInitialPlayerResponse =');
      if (!playerJsonStr) {
        sendApiError(
          res,
          422,
          'No captions metadata was exposed for this video. YouTube may restrict automated caption fetching for this video—please paste the transcript manually to analyze it.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }

      const player = safeParseJson<{
        videoDetails?: { title?: string };
        captions?: {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: Array<{ baseUrl?: string; languageCode?: string; name?: { simpleText?: string } }>;
          };
        };
      } | null>(playerJsonStr, null);

      const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      if (!tracks.length) {
        sendApiError(
          res,
          422,
          'This video does not have available captions or transcripts. Paste a transcript manually to analyze it.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }

      const chosen =
        tracks.find((t) => (t.languageCode || '').startsWith('en')) ||
        tracks.find((t) => (t.languageCode || '').startsWith('ta')) ||
        tracks[0];

      if (!chosen?.baseUrl || !isAllowedYouTubeCaptionHost(chosen.baseUrl)) {
        sendApiError(
          res,
          422,
          'Caption track URL was unavailable or unsupported. Please paste the transcript manually.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }

      const capRes = await fetch(chosen.baseUrl, { signal: AbortSignal.timeout(10000) });
      if (!capRes.ok) {
        sendApiError(
          res,
          422,
          'Failed to download video captions. Please paste the transcript manually.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }

      const xml = await capRes.text();
      const textParts: string[] = [];
      const regex = /<text[^>]*>([\s\S]*?)<\/text>/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(xml)) !== null) {
        const cleaned = decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
        if (cleaned) textParts.push(cleaned);
      }

      const transcript = textParts.join(' ').trim();
      if (!transcript || transcript.length < 20) {
        sendApiError(
          res,
          422,
          'Captions were empty for this video. Please paste the transcript manually.',
          'TRANSCRIPT_UNAVAILABLE'
        );
        return;
      }

      const payload = {
        videoId,
        title: (player?.videoDetails?.title || `YouTube Video (${videoId})`).slice(0, 200),
        transcript: transcript.slice(0, 45000),
        language: chosen.name?.simpleText || chosen.languageCode || 'auto',
      };
      setCached(cacheKey, payload, 1000 * 60 * 60 * 6);
      res.json({ success: true, ...payload, cached: false });
    } catch {
      sendApiError(
        res,
        422,
        'Unable to extract transcript from this YouTube URL automatically. You can copy and paste the transcript manually to analyze it.',
        'TRANSCRIPT_UNAVAILABLE'
      );
    }
  });

  // 5b. YouTube Transcript Analysis (summary, notes, concepts, quiz, or Q&A)
  app.post('/api/youtube/analyze', async (req, res) => {
    try {
      const schema = z.object({
        title: z.string().trim().min(1).max(200),
        transcript: z.string().trim().min(30).max(45000),
        action: z.enum(['summary', 'quiz', 'qa']),
        question: z.string().trim().max(1500).optional(),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please provide a valid transcript (minimum 30 characters).', 'INVALID_YT_ANALYZE_PAYLOAD');
        return;
      }

      const { title, transcript, action, question, language } = parsed.data;
      const ai = getGeminiClient();

      if (action === 'quiz') {
        const interaction = await withGeminiRetry(() =>
          ai.interactions.create({
            model: TEXT_MODEL,
            system_instruction: `Create 5 accurate MCQ questions strictly grounded in this video transcript. Each option must be distinct and correctAnswer must match one option verbatim. ${langDirective(language)}`,
            input: `Video Title: ${title}\n\nTRANSCRIPT:\n${transcript.slice(0, 24000)}`,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctAnswer: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctAnswer', 'explanation'],
                },
              },
            },
          })
        );
        const questions = safeParseJson<unknown[] | null>(interaction.output_text, null);
        if (!Array.isArray(questions) || !questions.length) {
          sendApiError(res, 502, 'Could not generate quiz questions from this transcript.', 'INVALID_MODEL_OUTPUT');
          return;
        }
        res.json({ success: true, questions: questions.slice(0, 8) });
        return;
      }

      if (action === 'qa') {
        if (!question || question.trim().length < 2) {
          sendApiError(res, 400, 'Please enter a question about the video transcript.', 'INVALID_QUESTION');
          return;
        }
        const interaction = await withGeminiRetry(() =>
          ai.interactions.create({
            model: TEXT_MODEL,
            system_instruction: `Answer strictly based on the provided video transcript. If the transcript does not cover the question, clearly say so. ${langDirective(language)}`,
            input: `Video Title: ${title}\n\nTRANSCRIPT:\n${transcript.slice(0, 28000)}\n\nQUESTION: ${question}`,
            generation_config: { thinking_level: 'low' },
            store: false,
          })
        );
        res.json({ success: true, answer: (interaction.output_text || '').trim() });
        return;
      }

      const cacheKey = makeCacheKey('yt-summary', { title, len: transcript.length, head: transcript.slice(0, 200), language });
      const result = await runDeduplicated(cacheKey, async () => {
        const cached = getCached<{ summary: string; notes: string; concepts: string[] }>(cacheKey);
        if (cached) return cached;
        const interaction = await withGeminiRetry(() =>
          ai.interactions.create({
            model: TEXT_MODEL,
            system_instruction: `Analyze this video transcript thoroughly. Base everything strictly on the transcript text without inventing unmentioned details. ${langDirective(language)}`,
            input: `Video Title: ${title}\n\nTRANSCRIPT:\n${transcript.slice(0, 28000)}`,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  summary: { type: 'string' },
                  notes: { type: 'string' },
                  concepts: { type: 'array', items: { type: 'string' } },
                },
                required: ['summary', 'notes', 'concepts'],
              },
            },
          })
        );
        const data = safeParseJson<{ summary?: string; notes?: string; concepts?: string[] } | null>(
          interaction.output_text,
          null
        );
        if (!data?.summary) return null;
        const normalized = {
          summary: data.summary,
          notes: data.notes || '',
          concepts: Array.isArray(data.concepts) ? data.concepts.slice(0, 18) : [],
        };
        setCached(cacheKey, normalized);
        return normalized;
      });
      if (!result) {
        sendApiError(res, 502, 'Could not analyze the transcript right now.', 'INVALID_MODEL_OUTPUT');
        return;
      }
      res.json({ success: true, ...result });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'YouTube analysis failed.', 'YOUTUBE_ANALYZE_ERROR');
    }
  });

  // 6. Image-to-Learning (Gemini multimodal)
  app.post('/api/image-learn', async (req, res) => {
    try {
      const schema = z.object({
        mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
        data: z.string().min(20).max(10_000_000),
        task: z.enum(['solve', 'explain', 'extract_notes']).default('explain'),
        prompt: z.string().trim().max(1000).optional(),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Upload a valid PNG, JPEG, or WebP image (max ~7 MB).', 'INVALID_IMAGE_PAYLOAD');
        return;
      }

      const { mimeType, data, task, prompt, language } = parsed.data;
      const taskInstruction =
        task === 'solve'
          ? 'Extract any question(s) in the image verbatim, then solve each step by step with final answers clearly marked.'
          : task === 'extract_notes'
            ? 'Transcribe all readable text accurately, then organize it into clean structured Markdown study notes with key terms and summary bullets.'
            : 'Transcribe visible text/labels, explain any diagram, equation, chart, or concept shown, and provide real-world intuition.';

      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are AI StudyMate Multimodal Vision Tutor. Never fabricate text that is not visible or unreadable—note unclear handwriting honestly. ${langDirective(language)}`,
          input: [
            { type: 'image', mime_type: mimeType, data },
            {
              type: 'text',
              text: `${taskInstruction}${prompt ? `\n\nStudent extra instruction: ${prompt}` : ''}`,
            },
          ],
          generation_config: { thinking_level: 'low' },
          store: false,
        })
      );
      const output = (interaction.output_text || '').trim();
      if (!output) {
        sendApiError(res, 502, 'The vision model returned an empty response. Try a clearer image.', 'EMPTY_IMAGE_RESPONSE');
        return;
      }
      res.json({ success: true, result: output });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Image analysis failed.', 'IMAGE_LEARN_ERROR');
    }
  });

  // 7. AI Mind Map Generator
  app.post('/api/mindmap/generate', async (req, res) => {
    try {
      const schema = z.object({
        topic: z.string().trim().min(2).max(200),
        context: z.string().trim().max(24000).optional(),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please enter a valid topic (2-200 characters).', 'INVALID_MINDMAP_PAYLOAD');
        return;
      }

      const { topic, context, language } = parsed.data;
      const cacheKey = makeCacheKey('mindmap', { topic, ctxLen: context?.length || 0, ctxHead: context?.slice(0, 120) || '', language });
      const cached = getCached<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ success: true, root: cached, cached: true });
        return;
      }

      const ai = getGeminiClient();
      const rootNode = await runDeduplicated(cacheKey, async () => {
        const interaction = await withGeminiRetry(() =>
          ai.interactions.create({
            model: TEXT_MODEL,
            system_instruction: `Create a clean hierarchical educational mind map in strict JSON. Root node is the central topic with 4-6 main branches, each having 2-4 subtopics (with concise optional detail and leaf concepts). ${langDirective(language)}`,
            input: `Central Topic: ${topic}${context ? `\n\nSOURCE DOCUMENT EXCERPTS (ground strictly in this):\n${context}` : ''}`,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  note: { type: 'string' },
                  children: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        label: { type: 'string' },
                        note: { type: 'string' },
                        children: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              id: { type: 'string' },
                              label: { type: 'string' },
                              note: { type: 'string' },
                              children: {
                                type: 'array',
                                items: {
                                  type: 'object',
                                  properties: {
                                    id: { type: 'string' },
                                    label: { type: 'string' },
                                    note: { type: 'string' },
                                  },
                                  required: ['id', 'label'],
                                },
                              },
                            },
                            required: ['id', 'label'],
                          },
                        },
                      },
                      required: ['id', 'label'],
                    },
                  },
                },
                required: ['id', 'label', 'children'],
              },
            },
          })
        );
        const data = safeParseJson<Record<string, unknown> | null>(interaction.output_text, null);
        if (!data || typeof data.label !== 'string') return null;
        setCached(cacheKey, data);
        return data;
      });
      if (!rootNode) {
        sendApiError(res, 502, 'Could not generate a valid mind map structure.', 'INVALID_MODEL_OUTPUT');
        return;
      }
      res.json({ success: true, root: rootNode, cached: false });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Mind map generation failed.', 'MINDMAP_ERROR');
    }
  });

  // 8a. Audio-to-Notes: Transcribe using gemini-3.5-transcribe (v1beta)
  app.post('/api/audio/transcribe', async (req, res) => {
    try {
      const schema = z.object({
        mimeType: z.enum([
          'audio/mp3',
          'audio/mpeg',
          'audio/wav',
          'audio/webm',
          'audio/ogg',
          'audio/m4a',
          'audio/mp4',
          'audio/flac',
          'audio/aac',
        ]),
        data: z.string().min(40).max(14_000_000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Please upload a valid audio recording (MP3, WAV, WebM, M4A, OGG, FLAC).', 'INVALID_AUDIO_PAYLOAD');
        return;
      }

      const normalizedMime = parsed.data.mimeType === 'audio/mpeg' ? 'audio/mp3' : parsed.data.mimeType;
      const audioAi = getAudioGeminiClient();
      const interaction = await withGeminiRetry(() =>
        audioAi.interactions.create({
          model: TRANSCRIBE_MODEL,
          input: [
            { type: 'audio', mime_type: normalizedMime, data: parsed.data.data },
            { type: 'text', text: 'Transcribe this educational audio accurately.' },
          ],
          store: false,
        })
      );

      const transcript = (interaction.output_text || '').trim();
      if (!transcript) {
        sendApiError(res, 422, 'No intelligible speech was detected in the audio file.', 'EMPTY_TRANSCRIPT');
        return;
      }
      res.json({ success: true, transcript });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Audio transcription failed.', 'AUDIO_TRANSCRIBE_ERROR');
    }
  });

  // 8b. Audio-to-Notes: Structured notes, concepts & quiz from transcript
  app.post('/api/audio/analyze', async (req, res) => {
    try {
      const schema = z.object({
        title: z.string().trim().min(1).max(200),
        transcript: z.string().trim().min(20).max(45000),
        language: z.enum(LANGUAGES).default('English'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(res, 400, 'Transcript is too short to generate study notes.', 'INVALID_AUDIO_ANALYZE_PAYLOAD');
        return;
      }

      const { title, transcript, language } = parsed.data;
      const ai = getGeminiClient();
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `Convert this audio lecture transcript into a concise summary, structured Markdown notes, key concepts, and 5 MCQ quiz questions strictly grounded in the transcript. ${langDirective(language)}`,
          input: `Recording Title: ${title}\n\nTRANSCRIPT:\n${transcript.slice(0, 30000)}`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                notes: { type: 'string' },
                concepts: { type: 'array', items: { type: 'string' } },
                quiz: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctAnswer: { type: 'string' },
                      explanation: { type: 'string' },
                    },
                    required: ['question', 'options', 'correctAnswer', 'explanation'],
                  },
                },
              },
              required: ['summary', 'notes', 'concepts', 'quiz'],
            },
          },
        })
      );

      const data = safeParseJson<{ summary?: string; notes?: string; concepts?: string[]; quiz?: unknown[] } | null>(
        interaction.output_text,
        null
      );
      if (!data?.summary) {
        sendApiError(res, 502, 'Could not structure notes from the transcript.', 'INVALID_MODEL_OUTPUT');
        return;
      }
      res.json({
        success: true,
        summary: data.summary,
        notes: data.notes || '',
        concepts: Array.isArray(data.concepts) ? data.concepts.slice(0, 18) : [],
        quiz: Array.isArray(data.quiz) ? data.quiz.slice(0, 6) : [],
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        sendGeminiError(res, err);
        return;
      }
      sendApiError(res, 500, 'Audio note generation failed.', 'AUDIO_ANALYZE_ERROR');
    }
  });
}
