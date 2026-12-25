import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  EMBEDDING_MODEL,
  FAST_TEXT_MODEL,
  FAST_THINKING_LEVEL,
  GeminiServiceError,
  TEXT_MODEL,
  buildExtractiveFallbackSummary,
  cosineSimilarity,
  getCached,
  getGeminiClient,
  lexicalScore,
  makeCacheKey,
  runDeduplicated,
  safeParseJson,
  setCached,
  withGeminiRetry,
} from './gemini.ts';
import { EXTENDED_API_METHODS, registerExtendedRoutes } from './extendedRoutes.ts';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);

export const app = express();

const allowedOrigins = new Set<string>(
  [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ]
    .map((v) => (v || '').trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

// Ensure every /api/* response declares application/json explicitly and supports safe configured CORS
app.use('/api', (req, res, next) => {
  const origin = (req.headers.origin || '').replace(/\/+$/, '');
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  next();
});

// Support both raw Node/Express requests and serverless runtimes (e.g. Vercel) that pre-parse req.body
const jsonParser = express.json({ limit: '20mb' });
app.use((req, res, next) => {
  if (req.body !== undefined && typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body)) {
    next();
    return;
  }
  jsonParser(req, res, next);
});

function sendApiError(
  res: Response,
  status: number,
  error: string,
  errorCode: string,
  extra?: Record<string, unknown>
) {
  res.status(status).json({
    success: false,
    error,
    error_code: errorCode,
    ...(extra || {}),
  });
}

function sendGeminiError(res: Response, err: GeminiServiceError) {
  if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
  }
  sendApiError(res, err.status, err.message, err.errorCode, {
    quotaExhausted: err.quotaExhausted,
    ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
  });
}

// Load Firebase public config for server-side ID token verification (supports Node, Cloud Run, and Vercel)
function resolveFirebaseConfig(): { apiKey: string; projectId: string } {
  const envApiKey = (process.env.FIREBASE_API_KEY || '').trim();
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envApiKey && envProjectId) {
    return { apiKey: envApiKey, projectId: envProjectId };
  }
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(currentDir, 'firebase-applet-config.json'),
    path.resolve(currentDir, '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
          apiKey?: string;
          projectId?: string;
        };
        return {
          apiKey: envApiKey || (cfg.apiKey || '').trim(),
          projectId: envProjectId || (cfg.projectId || '').trim(),
        };
      }
    } catch {
      // Try next candidate
    }
  }
  return { apiKey: envApiKey, projectId: envProjectId };
}

const { apiKey: firebaseApiKey, projectId: firebaseProjectId } = resolveFirebaseConfig();

async function verifyFirebaseBearerToken(req: Request): Promise<{ uid: string; email?: string } | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;
  if (!firebaseApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { users?: Array<{ localId?: string; email?: string }> };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return { uid: user.localId, email: user.email };
  } catch {
    return null;
  }
}

const chunkSchema = z.object({
  id: z.string().max(128),
  page: z.number().int().min(1).max(5000),
  text: z.string().trim().min(1).max(12000),
  embedding: z.array(z.number()).max(4096).optional(),
});

const SUMMARY_MODES = [
  'Quick Summary',
  'Short Summary',
  'Detailed Summary',
  'Chapter-wise Summary',
  'Topic-wise Summary',
  'Exam Preparation Notes',
  'Important Points',
  'Key Definitions',
  'Advantages and Disadvantages',
  'Important Formulas',
  'Conclusion',
  'Revision Notes',
] as const;

const LANGUAGES = ['English', 'Tamil', 'Simple English'] as const;

// Health check (safe diagnostics — never exposes secrets)
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    ok: true,
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
    mode: process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production' ? 'production' : 'development',
    model: TEXT_MODEL,
    embeddingModel: EMBEDDING_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    firebaseConfigured: Boolean(firebaseApiKey),
    firebaseProjectId: firebaseProjectId || null,
  });
});

// 1. OCR for scanned PDF pages only
app.post('/api/ocr', async (req, res) => {
  try {
    const schema = z.object({
      pages: z
        .array(
          z.object({
            page: z.number().int().min(1).max(5000),
            mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
            data: z.string().min(10).max(8_000_000),
          })
        )
        .min(1)
        .max(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'Invalid OCR payload. Please provide valid scanned page images.', 'INVALID_OCR_PAYLOAD');
      return;
    }

    const ai = getGeminiClient();
    const results: Array<{ page: number; text: string }> = [];

    for (const pg of parsed.data.pages) {
      const cacheKey = makeCacheKey('ocr', { page: pg.page, dataLen: pg.data.length, head: pg.data.slice(0, 64) });
      const cached = getCached<string>(cacheKey);
      if (cached) {
        results.push({ page: pg.page, text: cached });
        continue;
      }

      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          input: [
            {
              type: 'image',
              mime_type: pg.mimeType,
              data: pg.data,
            },
            {
              type: 'text',
              text: 'Transcribe all visible educational text, headings, equations, and table content accurately from this scanned page. Do not add commentary or invent missing text.',
            },
          ],
          generation_config: { thinking_level: 'low' },
          store: false,
        })
      );
      const text = (interaction.output_text || '').trim();
      setCached(cacheKey, text);
      results.push({ page: pg.page, text });
    }

    res.json({ success: true, pages: results });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      sendGeminiError(res, err);
      return;
    }
    sendApiError(res, 500, 'OCR extraction failed.', 'OCR_ERROR');
  }
});

// 2. Batch embeddings for document chunks
app.post('/api/embed', async (req, res) => {
  try {
    const schema = z.object({
      texts: z.array(z.string().min(1).max(6000)).min(1).max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'Invalid embedding request.', 'INVALID_EMBED_PAYLOAD');
      return;
    }

    const cacheKey = makeCacheKey('embed', parsed.data.texts.map((t) => t.slice(0, 120)));
    const cached = getCached<number[][]>(cacheKey);
    if (cached) {
      res.json({ success: true, embeddings: cached, cached: true, fallbackUsed: false });
      return;
    }

    const ai = getGeminiClient();
    const embeddings = await runDeduplicated(cacheKey, async () => {
      const result = await withGeminiRetry(() =>
        ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: parsed.data.texts,
        })
      );
      const vectors = (result.embeddings || []).map((e) => e.values || []);
      setCached(cacheKey, vectors);
      return vectors;
    });
    res.json({ success: true, embeddings, cached: false, fallbackUsed: false });
  } catch (err) {
    if (err instanceof GeminiServiceError && err.quotaExhausted) {
      res.status(200).json({
        success: true,
        embeddings: [],
        cached: false,
        fallbackUsed: true,
        warning: err.message,
      });
      return;
    }
    res.status(200).json({
      success: true,
      embeddings: [],
      cached: false,
      fallbackUsed: true,
      warning: 'Semantic embeddings unavailable; keyword retrieval will be used automatically.',
    });
  }
});

// 3. Universal AI Document Summarizer (12 modes, 3 languages, cached)
app.post('/api/summarize', async (req, res) => {
  try {
    const schema = z.object({
      docHash: z.string().min(4).max(128),
      document_id: z.string().max(128).optional(),
      title: z.string().min(1).max(200),
      mode: z.enum(SUMMARY_MODES),
      language: z.enum(LANGUAGES),
      chunks: z.array(chunkSchema).min(1).max(60),
      forceRefresh: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        'Invalid summarize payload. Ensure the PDF contains extracted text chunks.',
        'INVALID_SUMMARY_PAYLOAD'
      );
      return;
    }

    const { docHash, document_id, title, mode, language, chunks, forceRefresh } = parsed.data;
    const resolvedDocId = document_id || `doc-${docHash.slice(0, 16)}`;
    const cacheKey = makeCacheKey('summary', { docHash, mode, language });
    if (!forceRefresh) {
      const cached = getCached<{ content: string; sourcePages: number[] }>(cacheKey);
      if (cached) {
        res.json({
          success: true,
          document_id: resolvedDocId,
          summary: cached.content,
          ...cached,
          cached: true,
          fallbackUsed: false,
        });
        return;
      }
    }

    // Select representative chunks preserving coverage across the entire document
    const maxChars = 40000;
    let total = 0;
    const step = Math.max(1, Math.floor(chunks.length / 22));
    const chosen: typeof chunks = [];
    for (let i = 0; i < chunks.length; i += step) {
      const c = chunks[i];
      if (total + c.text.length > maxChars) break;
      chosen.push(c);
      total += c.text.length;
    }
    if (!chosen.length) chosen.push(chunks[0]);

    const sourcePages = Array.from(new Set(chosen.map((c) => c.page))).sort((a, b) => a - b);
    const contextText = chosen.map((c) => `[Page ${c.page}]\n${c.text}`).join('\n\n---\n\n');

    const modeGuidance: Record<(typeof SUMMARY_MODES)[number], string> = {
      'Quick Summary': 'Provide 4-6 concise bullet takeaways and a 2-sentence overview.',
      'Short Summary': 'Provide a focused 1-2 paragraph executive overview plus 5 core bullets.',
      'Detailed Summary': 'Provide a thorough, structured summary covering all major concepts, sub-sections, mechanisms, and conclusions with page citations like (p. X).',
      'Chapter-wise Summary': 'Group the content chronologically into sections/chapters based on actual document headings and page ranges.',
      'Topic-wise Summary': 'Organize all content by distinct conceptual topics discovered in the document.',
      'Exam Preparation Notes': 'Format as crisp exam revision notes with high-yield concepts, likely exam questions, and quick memory hooks grounded in the text.',
      'Important Points': 'List the 10-15 highest-impact factual points with exact page citations.',
      'Key Definitions': 'Extract key terms and write clear definitions using only what the document states.',
      'Advantages and Disadvantages': 'Present structured pros/benefits and cons/limitations stated in the document. If a side is not stated in the source, explicitly note that.',
      'Important Formulas': 'Extract all formulas, equations, algorithms, or quantitative relationships present in the text. If none appear, state that clearly without inventing formulas.',
      'Conclusion': 'Synthesize the document’s main conclusions, takeaways, and implications strictly from the text.',
      'Revision Notes': 'Create ultra-scannable flashcards/cue-sheet style revision bullets ideal for last-minute review.',
    };

    const langInstruction =
      language === 'Tamil'
        ? 'Write the entire output in clear, natural academic Tamil (keep standard technical symbols/formulas readable in Latin/math notation where appropriate).'
        : language === 'Simple English'
          ? 'Write in plain, beginner-friendly simple English with short sentences and everyday analogies while remaining strictly accurate.'
          : 'Write in clear, precise academic English.';

    const ai = getGeminiClient();
    const content = await runDeduplicated(cacheKey, async () => {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            'You are AI StudyMate, a grounded academic assistant. Strictly base every statement, definition, formula, and citation on the provided document excerpts. Never fabricate facts outside the document. Use clean Markdown formatting (headings, bullet lists, bold key terms). Include page references like (p. 2) where helpful.',
          input: `Document Title: ${title}\nRequested Mode: ${mode}\nMode Instructions: ${modeGuidance[mode]}\nLanguage: ${langInstruction}\n\nSOURCE EXCERPTS:\n${contextText}`,
          generation_config: { thinking_level: 'low' },
          store: false,
        })
      );
      return (interaction.output_text || '').trim();
    });
    if (!content) {
      sendApiError(res, 502, 'The AI model returned an empty summary. Please try again.', 'EMPTY_SUMMARY_RESPONSE');
      return;
    }

    const resultPayload = { content, sourcePages };
    setCached(cacheKey, resultPayload);
    res.json({
      success: true,
      document_id: resolvedDocId,
      summary: content,
      ...resultPayload,
      cached: false,
      fallbackUsed: false,
    });
  } catch (err) {
    if (err instanceof GeminiServiceError && err.quotaExhausted) {
      // Preserve a previously cached AI summary if one exists rather than degrading to extractive fallback
      const docHash = typeof req.body?.docHash === 'string' ? req.body.docHash : '';
      const mode = typeof req.body?.mode === 'string' ? req.body.mode : '';
      const language = typeof req.body?.language === 'string' ? req.body.language : '';
      if (docHash && mode && language) {
        const prevKey = makeCacheKey('summary', { docHash, mode, language });
        const prevCached = getCached<{ content: string; sourcePages: number[] }>(prevKey);
        if (prevCached) {
          res.status(200).json({
            success: true,
            document_id: typeof req.body?.document_id === 'string' ? req.body.document_id : '',
            summary: prevCached.content,
            ...prevCached,
            cached: true,
            fallbackUsed: false,
            error_code: 'QUOTA_EXHAUSTED',
            warning: err.message,
          });
          return;
        }
      }
      const rawChunks = Array.isArray(req.body?.chunks) ? (req.body.chunks as unknown[]) : [];
      const parsedChunks: Array<{ id: string; page: number; text: string }> = rawChunks
        .filter(
          (c): c is { id?: string; page: number; text: string } =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof (c as { page?: unknown }).page === 'number' &&
            typeof (c as { text?: unknown }).text === 'string'
        )
        .map((c, idx) => ({ id: typeof c.id === 'string' ? c.id : `c-${idx}`, page: c.page, text: c.text }));
      const fallbackText = buildExtractiveFallbackSummary(
        parsedChunks,
        String(req.body?.mode || 'Summary'),
        String(req.body?.language || 'English')
      );
      const sourcePages: number[] = Array.from(new Set(parsedChunks.map((c) => c.page))).sort((a, b) => a - b);
      res.status(200).json({
        success: true,
        document_id: typeof req.body?.document_id === 'string' ? req.body.document_id : '',
        summary: fallbackText,
        content: fallbackText,
        sourcePages,
        cached: false,
        fallbackUsed: true,
        error_code: 'QUOTA_EXHAUSTED',
        warning: err.message,
      });
      return;
    }
    if (err instanceof GeminiServiceError) {
      sendGeminiError(res, err);
      return;
    }
    sendApiError(res, 500, 'Summary generation failed.', 'SUMMARY_ERROR');
  }
});

// 4. Authenticated AI Document Q&A (RAG with source page citations & excerpts)
app.post('/api/qa', async (req, res) => {
  try {
    const authUser = await verifyFirebaseBearerToken(req);
    if (!authUser) {
      sendApiError(
        res,
        401,
        'Sign in required. Please sign in to ask questions about your documents.',
        'UNAUTHORIZED',
        { authRequired: true }
      );
      return;
    }

    const schema = z.object({
      docTitle: z.string().min(1).max(200),
      question: z.string().min(1).max(2000),
      style: z.enum(['Simple', 'Detailed', 'Exam-oriented']).default('Detailed'),
      language: z.enum(LANGUAGES).default('English'),
      chunks: z.array(chunkSchema).min(1).max(120),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            content: z.string().max(4000),
          })
        )
        .max(12)
        .default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'Invalid Q&A request.', 'INVALID_QA_PAYLOAD');
      return;
    }

    const { docTitle, question, style, language, chunks, history } = parsed.data;
    const ai = getGeminiClient();

    let queryEmbedding: number[] | null = null;
    const hasChunkEmbeddings = chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
    if (hasChunkEmbeddings) {
      try {
        const embRes = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: [question],
        });
        queryEmbedding = embRes.embeddings?.[0]?.values || null;
      } catch {
        queryEmbedding = null;
      }
    }

    const scored = chunks
      .map((chunk) => {
        const sem =
          queryEmbedding && chunk.embedding?.length
            ? cosineSimilarity(queryEmbedding, chunk.embedding)
            : 0;
        const lex = lexicalScore(question, chunk.text);
        return { chunk, score: queryEmbedding ? sem * 0.72 + Math.min(1, lex) * 0.28 : lex };
      })
      .sort((a, b) => b.score - a.score);

    const topChunks = scored.slice(0, 6).map((s) => s.chunk);
    const contextBlock = topChunks
      .map((c, idx) => `[Excerpt ${idx + 1} | Page ${c.page}]\n${c.text}`)
      .join('\n\n---\n\n');

    const convo = history
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'Student' : 'Tutor'}: ${h.content}`)
      .join('\n');

    const styleNote =
      style === 'Simple'
        ? 'Give a very clear, approachable explanation with a simple example if consistent with the source.'
        : style === 'Exam-oriented'
          ? 'Structure the answer like a high-scoring exam response: Definition, Key Points, Explanation, and Summary.'
          : 'Provide a thorough, well-structured explanation citing exact page numbers.';

    const langNote =
      language === 'Tamil'
        ? 'Respond in clear natural Tamil.'
        : language === 'Simple English'
          ? 'Respond in simple, easy-to-read English.'
          : 'Respond in clear academic English.';

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          'You are AI StudyMate Document Tutor. Answer ONLY using the provided source excerpts from the uploaded document. Cite page numbers inline (e.g., Page 3). If the answer cannot be found in the excerpts, honestly state that the document does not contain enough information to answer that question.',
        input: `Document: ${docTitle}\nAnswer Style: ${styleNote}\nLanguage: ${langNote}\n\nSOURCE EXCERPTS:\n${contextBlock}\n\n${convo ? `RECENT CONVERSATION:\n${convo}\n\n` : ''}STUDENT QUESTION:\n${question}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const answer = (interaction.output_text || '').trim();
    if (!answer) {
      sendApiError(res, 502, 'The AI model returned an empty answer. Please try again.', 'EMPTY_QA_RESPONSE');
      return;
    }
    const sources = topChunks.slice(0, 4).map((c) => ({
      docTitle,
      page: c.page,
      excerpt: c.text.replace(/\s+/g, ' ').trim().slice(0, 220) + (c.text.length > 220 ? '…' : ''),
    }));

    res.json({
      success: true,
      answer,
      sources,
      retrievalMode: queryEmbedding ? 'semantic' : 'keyword',
    });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      sendGeminiError(res, err);
      return;
    }
    sendApiError(res, 500, 'Unable to answer document question right now.', 'QA_ERROR');
  }
});

// 5. Smart Quiz Question Generator (varied, non-duplicate, structured JSON)
app.post('/api/quiz/generate', async (req, res) => {
  try {
    const schema = z.object({
      subject: z.string().min(1).max(120),
      topic: z.string().max(160).default('General'),
      difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
      count: z.number().int().min(1).max(15).default(5),
      types: z
        .array(z.enum(['mcq', 'true_false', 'fill_blank', 'match', 'short_answer']))
        .min(1)
        .default(['mcq']),
      excludeQuestions: z.array(z.string().max(300)).max(60).default([]),
      docContext: z.string().max(12000).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'Invalid quiz request.', 'INVALID_QUIZ_PAYLOAD');
      return;
    }

    const { subject, topic, difficulty, count, types, excludeQuestions, docContext } = parsed.data;
    const ai = getGeminiClient();

    const avoidBlock = excludeQuestions.length
      ? `\nDO NOT repeat or paraphrase these previously asked questions:\n${excludeQuestions.slice(0, 25).map((q) => `- ${q}`).join('\n')}`
      : '';

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: FAST_TEXT_MODEL,
        system_instruction:
          'You are a rigorous academic assessment author. Generate factually accurate, unambiguous quiz questions with verified correct answers and clear explanations. Vary question phrasing and subtopics every time. For match questions, provide 3-4 pairs in matchPairs and set correctAnswer to "matched". For fill_blank, include "____" in the question text and give the exact short target word/phrase as correctAnswer. For true_false, options must be ["True", "False"]. For mcq, provide exactly 4 distinct options and correctAnswer must match one option verbatim.',
        input: `Subject: ${subject}\nTopic: ${topic}\nDifficulty: ${difficulty}\nQuantity: ${count}\nAllowed Question Types: ${types.join(', ')}\nRandom Seed Hint: ${Date.now()}-${Math.floor(Math.random() * 10000)}${docContext ? `\nDocument Source Context:\n${docContext}` : ''}${avoidBlock}\n\nGenerate exactly ${count} unique questions.`,
        generation_config: { thinking_level: FAST_THINKING_LEVEL },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: ['mcq', 'true_false', 'fill_blank', 'match', 'short_answer'],
                },
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                matchPairs: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      left: { type: 'string' },
                      right: { type: 'string' },
                    },
                    required: ['left', 'right'],
                  },
                },
                correctAnswer: { type: 'string' },
                explanation: { type: 'string' },
                topic: { type: 'string' },
              },
              required: ['type', 'question', 'correctAnswer', 'explanation', 'topic'],
            },
          },
        },
      })
    );

    const questions = safeParseJson<unknown[] | null>(interaction.output_text, null);
    if (!Array.isArray(questions) || questions.length === 0) {
      sendApiError(res, 502, 'The AI model returned an invalid quiz format. Please try again.', 'INVALID_MODEL_OUTPUT');
      return;
    }
    res.json({ success: true, questions: questions.slice(0, count) });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      sendGeminiError(res, err);
      return;
    }
    sendApiError(res, 500, 'Quiz generation failed.', 'QUIZ_ERROR');
  }
});

// 6. Flashcard Generator (PDF or Subject)
app.post('/api/flashcards/generate', async (req, res) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(200),
      sourceType: z.enum(['subject', 'document']),
      content: z.string().min(5).max(20000),
      count: z.number().int().min(3).max(20).default(8),
      language: z.enum(LANGUAGES).default('English'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'Invalid flashcard request.', 'INVALID_FLASHCARD_PAYLOAD');
      return;
    }

    const { title, sourceType, content, count, language } = parsed.data;
    const cacheKey = makeCacheKey('flashcards', { title, sourceType, content: content.slice(0, 800), count, language });
    const cached = getCached<Array<{ front: string; back: string; hint?: string }>>(cacheKey);
    if (cached) {
      res.json({ success: true, cards: cached, cached: true });
      return;
    }

    const ai = getGeminiClient();
    const cards = await runDeduplicated(cacheKey, async () => {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: FAST_TEXT_MODEL,
          system_instruction:
            'Generate concise, high-retention study flashcards. Each front should ask one focused question or name a concept. Each back should give an accurate, crisp answer. Stay grounded strictly in the provided document when sourceType is document.',
          input: `Title: ${title}\nSource Type: ${sourceType}\nLanguage: ${language}\nCount: ${count}\n\nSOURCE CONTENT:\n${content}`,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  front: { type: 'string' },
                  back: { type: 'string' },
                  hint: { type: 'string' },
                },
                required: ['front', 'back'],
              },
            },
          },
        })
      );
      const parsedCards = safeParseJson<Array<{ front: string; back: string; hint?: string }> | null>(
        interaction.output_text,
        null
      );
      if (!Array.isArray(parsedCards) || parsedCards.length === 0) {
        return null;
      }
      setCached(cacheKey, parsedCards);
      return parsedCards;
    });
    if (!cards) {
      sendApiError(res, 502, 'The AI model returned an invalid flashcard format. Please try again.', 'INVALID_MODEL_OUTPUT');
      return;
    }
    res.json({ success: true, cards: cards.slice(0, count), cached: false });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      sendGeminiError(res, err);
      return;
    }
    sendApiError(res, 500, 'Flashcard generation failed.', 'FLASHCARD_ERROR');
  }
});

// 7. Daily Knowledge Challenge (cached per UTC date)

interface RawDailyQuestion {
  subject?: unknown;
  difficulty?: unknown;
  question?: unknown;
  options?: unknown;
  correctAnswer?: unknown;
  explanation?: unknown;
}

function normalizeDailyQuestions(raw: unknown[]): Array<{
  subject: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}> {
  const valid: Array<{
    subject: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    question: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
  }> = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const q = item as RawDailyQuestion;
    const question = typeof q.question === 'string' ? q.question.trim() : '';
    const options = Array.isArray(q.options)
      ? Array.from(new Set(q.options.map((o) => String(o).trim()).filter(Boolean)))
      : [];
    const correctAnswer = typeof q.correctAnswer === 'string' ? q.correctAnswer.trim() : '';
    if (!question || options.length < 2 || !correctAnswer) continue;
    // Ensure correctAnswer matches one of the rendered options verbatim for reliable scoring
    const matchedOption =
      options.find((o) => o === correctAnswer) ||
      options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
    if (!matchedOption) continue;

    const difficulty =
      q.difficulty === 'Beginner' || q.difficulty === 'Intermediate' || q.difficulty === 'Advanced'
        ? q.difficulty
        : 'Intermediate';

    valid.push({
      subject: typeof q.subject === 'string' && q.subject.trim() ? q.subject.trim() : 'General Knowledge',
      difficulty,
      question,
      options,
      correctAnswer: matchedOption,
      explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
    });
  }
  return valid.slice(0, 5);
}

app.post('/api/daily-challenge', async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `daily:${today}`;
    const cached = getCached<{ date: string; theme: string; questions: unknown[] }>(cacheKey);
    if (cached) {
      res.json({ success: true, ...cached, cached: true });
      return;
    }

    // Optional token check: never blocks guests, lets server logs distinguish authenticated traffic
    if (req.headers.authorization?.startsWith('Bearer ')) {
      await verifyFirebaseBearerToken(req).catch(() => null);
    }

    const ai = getGeminiClient();
    const payload = await runDeduplicated(cacheKey, async () => {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: FAST_TEXT_MODEL,
          system_instruction:
            'Generate a crisp 5-question cross-subject Daily Knowledge Challenge mixing Science, Computer Science, Mathematics, History/Geography, and Logical Reasoning. Each question must be an accurate MCQ with exactly 4 distinct options, a correctAnswer matching one option verbatim, and a clear concise explanation.',
          input: `Date: ${today}\nCreate 5 varied multiple-choice questions for today's Daily Knowledge Challenge.`,
          generation_config: { thinking_level: FAST_THINKING_LEVEL },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                theme: { type: 'string' },
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      subject: { type: 'string' },
                      difficulty: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
                      question: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctAnswer: { type: 'string' },
                      explanation: { type: 'string' },
                    },
                    required: ['subject', 'difficulty', 'question', 'options', 'correctAnswer', 'explanation'],
                  },
                },
              },
              required: ['theme', 'questions'],
            },
          },
        })
      );

      const parsed = safeParseJson<{ theme?: string; questions?: unknown[] } | null>(interaction.output_text, null);
      const questions = parsed && Array.isArray(parsed.questions) ? normalizeDailyQuestions(parsed.questions) : [];
      if (!questions.length) {
        return null;
      }
      const nextPayload = {
        date: today,
        theme: (typeof parsed?.theme === 'string' && parsed.theme.trim()) || 'Cross-Disciplinary Mastery',
        questions,
      };
      setCached(cacheKey, nextPayload, 1000 * 60 * 60 * 24);
      return nextPayload;
    });
    if (!payload) {
      sendApiError(res, 502, 'The AI model returned an empty daily challenge. Please try again.', 'INVALID_MODEL_OUTPUT');
      return;
    }
    res.json({ success: true, ...payload, cached: false });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      console.error('[Daily Challenge Gemini Error]', {
        status: err.status,
        errorCode: err.errorCode,
        quotaExhausted: err.quotaExhausted,
      });
      sendGeminiError(res, err);
      return;
    }
    console.error('[Daily Challenge Error]', err instanceof Error ? err.message : String(err));
    sendApiError(res, 500, 'Unable to load daily challenge.', 'DAILY_CHALLENGE_ERROR');
  }
});

registerExtendedRoutes(app, sendApiError, sendGeminiError);

const ALLOWED_API_METHODS: Record<string, string[]> = {
  '/api/health': ['GET'],
  '/api/ocr': ['POST'],
  '/api/embed': ['POST'],
  '/api/summarize': ['POST'],
  '/api/qa': ['POST'],
  '/api/quiz/generate': ['POST'],
  '/api/flashcards/generate': ['POST'],
  '/api/daily-challenge': ['POST'],
  ...EXTENDED_API_METHODS,
};

// Explicit JSON 405/404 handler for /api and any unmatched /api/* route (prevents SPA HTML fallback!)
app.use('/api', (req, res) => {
  const cleanPath = (req.originalUrl.split('?')[0] || '').replace(/\/+$/, '');
  const allowed = ALLOWED_API_METHODS[cleanPath];
  if (allowed && !allowed.includes(req.method)) {
    res.setHeader('Allow', allowed.join(', '));
    sendApiError(
      res,
      405,
      `Method ${req.method} is not allowed on ${cleanPath}. Use ${allowed.join(', ')}.`,
      'METHOD_NOT_ALLOWED'
    );
    return;
  }
  sendApiError(
    res,
    404,
    `API endpoint not found: ${req.method} ${req.originalUrl}`,
    'NOT_FOUND'
  );
});

// Global Express JSON error handler (prevents HTML pages for 400 malformed JSON, 413 oversized payload, 415 charset/encoding, or 500)
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const isApi = /^\/api(?:\/|\?|$)/.test(req.originalUrl);
  if (!isApi) {
    res.status(500).send('Internal server error.');
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
  const rawStatus =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : 500;

  if (errObj?.type === 'entity.too.large' || rawStatus === 413) {
    sendApiError(
      res,
      413,
      'Request payload is too large. Try uploading a smaller PDF or processing fewer pages.',
      'PAYLOAD_TOO_LARGE'
    );
    return;
  }
  if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && rawStatus === 400)) {
    sendApiError(res, 400, 'Invalid JSON in request body.', 'INVALID_JSON');
    return;
  }
  if (errObj?.type === 'charset.unsupported' || errObj?.type === 'encoding.unsupported' || rawStatus === 415) {
    sendApiError(res, 415, 'Unsupported Content-Type encoding or charset. Send UTF-8 JSON.', 'UNSUPPORTED_MEDIA_TYPE');
    return;
  }
  if (rawStatus >= 500) {
    console.error('[API Unhandled Error]', {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: rawStatus,
      type: errObj?.type || 'unknown',
    });
  }
  const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  sendApiError(
    res,
    status,
    status >= 500 ? 'Internal server error.' : errObj?.message || 'Request failed.',
    status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'
  );
});
