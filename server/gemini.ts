import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

export const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite';
export const FAST_TEXT_MODEL = process.env.GEMINI_FAST_MODEL || 'gemini-3.5-flash-lite';
export const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
export const TRANSCRIBE_MODEL = process.env.GEMINI_TRANSCRIBE_MODEL || 'gemini-3.5-transcribe';
export const FAST_THINKING_LEVEL: 'minimal' | 'low' =
  FAST_TEXT_MODEL === 'gemini-helium' || FAST_TEXT_MODEL === 'gemini-3.5-flash-lite'
    ? 'minimal'
    : 'low';

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'MODEL_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_SERVER_ERROR';

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

export class GeminiServiceError extends Error {
  status: number;
  errorCode: GeminiErrorCode;
  quotaExhausted: boolean;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    status = 500,
    errorCode: GeminiErrorCode = 'INTERNAL_SERVER_ERROR',
    quotaExhausted = false,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.status = status;
    this.errorCode = errorCode;
    this.quotaExhausted = quotaExhausted;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured in the server environment variables.',
      503,
      'MISSING_API_KEY',
      false
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

// Dedicated v1beta client for audio transcription (gemini-3.5-transcribe)
export function getAudioGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured in the server environment variables.',
      503,
      'MISSING_API_KEY',
      false
    );
  }
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

function extractErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const candidate = err as { status?: unknown; statusCode?: unknown; code?: unknown; error?: { code?: unknown } };
  if (typeof candidate.status === 'number') return candidate.status;
  if (typeof candidate.statusCode === 'number') return candidate.statusCode;
  if (typeof candidate.code === 'number') return candidate.code;
  if (typeof candidate.error?.code === 'number') return candidate.error.code;
  return undefined;
}

function extractErrorDetailsText(err: unknown): string {
  const parts: string[] = [];
  if (err instanceof Error && err.message) parts.push(err.message);
  else parts.push(String(err));
  if (err && typeof err === 'object') {
    const obj = err as { status?: unknown; error?: unknown; details?: unknown };
    if (typeof obj.status === 'string') parts.push(obj.status);
    if (obj.error) {
      try { parts.push(JSON.stringify(obj.error)); } catch { /* ignore */ }
    }
    if (obj.details) {
      try { parts.push(JSON.stringify(obj.details)); } catch { /* ignore */ }
    }
  }
  return parts.join(' ').toLowerCase();
}

function extractRetryAfterSeconds(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const headers = (err as { headers?: { get?: (k: string) => string | null } }).headers;
    const headerVal = typeof headers?.get === 'function' ? headers.get('retry-after') : null;
    if (headerVal) {
      const parsed = Number(headerVal);
      if (Number.isFinite(parsed) && parsed > 0) return Math.min(60, Math.ceil(parsed));
    }
  }
  const text = extractErrorDetailsText(err);
  const match = text.match(/retry\s*(?:in|after|delay)?[^0-9]{0,12}(\d+(?:\.\d+)?)\s*s/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(60, Math.ceil(parsed));
  }
  return undefined;
}

function isQuotaError(err: unknown): boolean {
  const msg = extractErrorDetailsText(err);
  return (
    msg.includes('resource_exhausted') ||
    msg.includes('exceeded your current quota') ||
    msg.includes('quota exceeded') ||
    msg.includes('limit: 0') ||
    msg.includes('quota') ||
    msg.includes('billing')
  );
}

function isRateLimitError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  const msg = extractErrorDetailsText(err);
  return (
    (status === 429 || /\b429\b/.test(msg) || msg.includes('rate limit') || msg.includes('too many requests')) &&
    !isQuotaError(err)
  );
}

function isTransientError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  const msg = extractErrorDetailsText(err);
  return (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /\b(500|502|503|504)\b/.test(msg) ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('deadline') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed') ||
    isRateLimitError(err)
  );
}

function classifyGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const status = extractErrorStatus(err);
  const lower = extractErrorDetailsText(err);
  const retryAfterSeconds = extractRetryAfterSeconds(err);

  if (isQuotaError(err)) {
    return new GeminiServiceError(
      'Gemini API quota has been exhausted for the current API key. Check your billing/quota limits or retry after quota resets.',
      429,
      'QUOTA_EXHAUSTED',
      true,
      retryAfterSeconds ?? 60
    );
  }
  if (isRateLimitError(err)) {
    const waitHint = retryAfterSeconds ? `${retryAfterSeconds} seconds` : 'a few seconds';
    return new GeminiServiceError(
      `Temporary AI rate limit reached. Please wait ${waitHint} and try again.`,
      429,
      'RATE_LIMIT_EXCEEDED',
      false,
      retryAfterSeconds ?? 10
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    /\b(401|403)\b/.test(lower)
  ) {
    return new GeminiServiceError(
      'Gemini API key is invalid or unauthorized. Please verify GEMINI_API_KEY in your server environment variables.',
      401,
      'INVALID_API_KEY',
      false
    );
  }
  if (
    status === 404 ||
    lower.includes('not_found') ||
    (lower.includes('model') && lower.includes('not found')) ||
    /\b404\b/.test(lower)
  ) {
    return new GeminiServiceError(
      'The configured AI model is currently unavailable. Please try again later.',
      503,
      'MODEL_UNAVAILABLE',
      false
    );
  }
  if (
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound') ||
    lower.includes('network') ||
    lower.includes('fetch failed') ||
    lower.includes('socket hang up')
  ) {
    return new GeminiServiceError(
      'Network error while contacting the AI service. Please check your connection and retry.',
      502,
      'NETWORK_ERROR',
      false
    );
  }
  if (status === 503 || status === 504 || /\b(503|504)\b/.test(lower) || lower.includes('unavailable') || lower.includes('overloaded')) {
    return new GeminiServiceError(
      'The AI service is temporarily unavailable or busy. Please retry in a moment.',
      503,
      'SERVICE_UNAVAILABLE',
      false
    );
  }
  return new GeminiServiceError(
    'The AI service encountered an unexpected error. Please try again.',
    500,
    'INTERNAL_SERVER_ERROR',
    false
  );
}

export async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  const safeMaxRetries = Math.min(Math.max(0, maxRetries), 2);
  let attempt = 0;
  let rateLimitRetried = false;
  let lastError: unknown;
  while (attempt <= safeMaxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      // Never retry quota exhaustion
      if (isQuotaError(err)) {
        throw classifyGeminiError(err);
      }
      // Retry temporary 429 rate limits at most once with a bounded delay
      if (isRateLimitError(err)) {
        if (rateLimitRetried || attempt === safeMaxRetries) break;
        rateLimitRetried = true;
        const hintedMs = (extractRetryAfterSeconds(err) ?? 1) * 1000;
        const delayMs = Math.min(2500, Math.max(800, hintedMs)) + Math.floor(Math.random() * 250);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        attempt += 1;
        continue;
      }
      if (!isTransientError(err) || attempt === safeMaxRetries) {
        break;
      }
      const delayMs = 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw classifyGeminiError(lastError);
}

export function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

// Simple bounded in-memory LRU cache and in-flight deduplicator to prevent duplicate Gemini API requests
const responseCache = new Map<string, { value: unknown; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 250;

export function runDeduplicated<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export function makeCacheKey(prefix: string, payload: unknown): string {
  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return `${prefix}:${hash}`;
}

export function getCached<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs = 1000 * 60 * 60 * 6): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export interface TextChunk {
  id: string;
  page: number;
  text: string;
  embedding?: number[];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export function lexicalScore(queryText: string, chunkText: string): number {
  const qTerms = queryText
    .toLowerCase()
    .replace(/[^a-z0-9\s\u0b80-\u0bff]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
  if (!qTerms.length) return 0;
  const hay = chunkText.toLowerCase();
  let score = 0;
  for (const term of qTerms) {
    const parts = hay.split(term).length - 1;
    if (parts > 0) score += 1 + Math.min(3, parts * 0.4);
  }
  return score / qTerms.length;
}

export function buildExtractiveFallbackSummary(chunks: TextChunk[], mode: string, language: string): string {
  const sample = chunks.slice(0, 8);
  const sentences: Array<{ page: number; text: string }> = [];
  for (const c of sample) {
    const raw = (c.text || '')
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 35 && s.length < 300);
    for (const s of raw.slice(0, 3)) {
      sentences.push({ page: c.page, text: s });
    }
  }
  const selected = sentences.slice(0, 8);
  const note =
    language === 'Tamil'
      ? 'குறிப்பு: AI ஒதுக்கீடு எட்டப்பட்டதால் ஆவணத்தின் மூல வாக்கியங்கள் கீழே நேரடியாகக் காட்டப்படுகின்றன.'
      : 'Note: AI generation quota was reached, so this extractive fallback lists key sentences directly from your uploaded document.';
  if (!selected.length) {
    return `${note}\n\nNo readable text sentences were available for extraction.`;
  }
  const bullets = selected.map((s) => `- **Page ${s.page}:** ${s.text}`).join('\n');
  return `### ${mode} (Extractive Fallback)\n\n${note}\n\n${bullets}`;
}
