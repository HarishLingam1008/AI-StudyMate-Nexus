export class ApiClientError extends Error {
  status: number;
  errorCode: string;
  quotaExhausted: boolean;
  authRequired: boolean;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    status: number,
    errorCode = 'API_ERROR',
    opts?: { quotaExhausted?: boolean; authRequired?: boolean; retryAfterSeconds?: number }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.errorCode = errorCode;
    this.quotaExhausted = Boolean(opts?.quotaExhausted);
    this.authRequired = Boolean(opts?.authRequired);
    this.retryAfterSeconds = opts?.retryAfterSeconds;
  }
}

function messageForNonJsonStatus(status: number): { message: string; errorCode: string } {
  switch (status) {
    case 400:
      return { message: 'The request was invalid. Please verify your document and try again.', errorCode: 'BAD_REQUEST' };
    case 401:
      return { message: 'Please sign in to perform this action.', errorCode: 'UNAUTHORIZED' };
    case 404:
      return {
        message: 'The requested API endpoint could not be found. Ensure the backend server is deployed and running, then refresh the app.',
        errorCode: 'NOT_FOUND',
      };
    case 413:
      return { message: 'The document payload is too large for the server. Try a smaller PDF or fewer pages.', errorCode: 'PAYLOAD_TOO_LARGE' };
    case 429:
      return { message: 'AI quota or rate limit was reached. Please wait and try again.', errorCode: 'RATE_LIMIT_OR_QUOTA' };
    case 502:
      return { message: 'The server gateway returned an invalid response. Please try again shortly.', errorCode: 'BAD_GATEWAY' };
    case 503:
      return { message: 'The service is temporarily unavailable. Please try again shortly.', errorCode: 'SERVICE_UNAVAILABLE' };
    case 504:
      return { message: 'The request timed out before the server finished processing. Try a shorter summary mode or smaller PDF.', errorCode: 'GATEWAY_TIMEOUT' };
    default:
      return {
        message: 'The server returned an unexpected HTML response instead of JSON. Please retry.',
        errorCode: 'NON_JSON_RESPONSE',
      };
  }
}

function isSameOriginFullStackHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    ((host.startsWith('ais-dev-') || host.startsWith('ais-pre-')) && host.endsWith('.run.app'))
  );
}

export function resolveApiUrl(endpoint: string): string {
  if (/^https?:\/\//i.test(endpoint)) return endpoint;
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  // AI Studio preview/shared hosts and localhost run their own co-located /api/* backend
  if (normalizedPath.startsWith('/api/') && isSameOriginFullStackHost()) {
    return normalizedPath;
  }

  const configuredBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!configuredBase) return normalizedPath;

  // Avoid unnecessary absolute URLs/CORS when VITE_API_BASE_URL matches the current origin
  if (typeof window !== 'undefined') {
    try {
      const configuredOrigin = new URL(configuredBase).origin;
      if (configuredOrigin === window.location.origin) {
        return normalizedPath;
      }
    } catch {
      return normalizedPath;
    }
  }

  return `${configuredBase}${normalizedPath}`;
}

function isCrossOriginUrl(url: string): boolean {
  if (typeof window === 'undefined' || !/^https?:\/\//i.test(url)) return false;
  try {
    return new URL(url).origin !== window.location.origin;
  } catch {
    return false;
  }
}

const DEFAULT_TIMEOUT_MS = 45000;
const TRANSIENT_STATUSES = new Set([502, 503, 504]);

function isCallerAborted(externalSignal?: AbortSignal): boolean {
  return Boolean(externalSignal?.aborted);
}

function buildTimedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void } {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`));
  }, timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason ?? new Error('Request cancelled'));
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason ?? new Error('Request cancelled'));
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface PostJsonOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
}

export async function postJson<T extends Record<string, unknown>>(
  endpoint: string,
  body?: unknown,
  options?: PostJsonOptions
): Promise<T> {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  let targetUrl = resolveApiUrl(endpoint);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.max(0, Math.min(2, options?.retries ?? 1));
  // Always send valid JSON payload so strict proxies/serverless handlers never stall on empty JSON POSTs
  const serializedBody = JSON.stringify(body !== undefined ? body : {});

  let triedSameOriginFallback = false;
  let lastError: ApiClientError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const timed = buildTimedSignal(timeoutMs, options?.signal);
    let resp: Response;
    try {
      resp = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(options?.headers || {}),
        },
        body: serializedBody,
        signal: timed.signal,
      });
    } catch (err) {
      timed.cleanup();
      if (isCallerAborted(options?.signal)) {
        throw new ApiClientError('Request was cancelled.', 0, 'ABORTED');
      }
      const isTimeout = timed.didTimeout();
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      console.error('[API Network Error]', {
        endpoint,
        targetUrl,
        attempt,
        isTimeout,
        isOffline,
        error: err instanceof Error ? err.message : String(err),
      });

      // If a cross-origin VITE_API_BASE_URL is blocked by CORS/network, try the co-located /api/* backend once
      if (!isTimeout && !isOffline && !triedSameOriginFallback && isCrossOriginUrl(targetUrl) && normalizedPath.startsWith('/api/')) {
        triedSameOriginFallback = true;
        targetUrl = normalizedPath;
        attempt -= 1;
        continue;
      }

      lastError = isTimeout
        ? new ApiClientError(
            'The server took too long to respond. Please try again in a moment.',
            504,
            'TIMEOUT_ERROR'
          )
        : isOffline
          ? new ApiClientError(
              'You appear to be offline. Please check your internet connection and try again.',
              0,
              'OFFLINE_ERROR'
            )
          : new ApiClientError(
              'Could not connect to the backend API server. Verify the server is running and accessible, then try again.',
              0,
              'NETWORK_ERROR'
            );

      if (attempt < maxRetries && !isOffline && !isTimeout) {
        await delay(700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }
      throw lastError;
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const isJsonHeader = contentType.includes('application/json') || contentType.includes('+json');

    let rawText = '';
    try {
      rawText = await resp.text();
    } catch (err) {
      timed.cleanup();
      if (isCallerAborted(options?.signal)) {
        throw new ApiClientError('Request was cancelled.', 0, 'ABORTED');
      }
      const isTimeout = timed.didTimeout();
      lastError = isTimeout
        ? new ApiClientError('The server took too long to finish responding. Please try again.', 504, 'TIMEOUT_ERROR')
        : new ApiClientError(
            'Connection interrupted while reading the server response. Please try again.',
            0,
            'NETWORK_ERROR'
          );
      if (attempt < maxRetries && !isTimeout) {
        await delay(700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }
      throw lastError;
    } finally {
      timed.cleanup();
    }

    const looksLikeHtml = /^\s*(?:<!doctype|<html|<head|<body)/i.test(rawText);

    if (!isJsonHeader || looksLikeHtml) {
      console.error('[API Non-JSON Response]', {
        endpoint,
        targetUrl,
        status: resp.status,
        contentType,
        bodyPreview: rawText.slice(0, 160).replace(/\s+/g, ' '),
      });
      const mapped = messageForNonJsonStatus(resp.status);
      const retryAfter = Number(resp.headers.get('retry-after'));
      lastError = new ApiClientError(mapped.message, resp.status, mapped.errorCode, {
        quotaExhausted: false,
        authRequired: resp.status === 401,
        retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : undefined,
      });
      if (attempt < maxRetries && TRANSIENT_STATUSES.has(resp.status)) {
        await delay(700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }
      throw lastError;
    }

    let data: Record<string, unknown>;
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      console.error('[API Malformed JSON]', {
        endpoint,
        targetUrl,
        status: resp.status,
        contentType,
        bodyPreview: rawText.slice(0, 160).replace(/\s+/g, ' '),
      });
      throw new ApiClientError(
        'Received malformed JSON from the server. Please try again.',
        resp.status,
        'MALFORMED_JSON'
      );
    }

    if (!resp.ok || data.success === false) {
      const serverMsg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : messageForNonJsonStatus(resp.status).message;
      const errorCode = typeof data.error_code === 'string' ? data.error_code : 'API_ERROR';
      const headerRetry = Number(resp.headers.get('retry-after'));
      const bodyRetry = typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
      const retryAfterSeconds =
        bodyRetry ?? (Number.isFinite(headerRetry) && headerRetry > 0 ? Math.ceil(headerRetry) : undefined);
      const isQuota = Boolean(data.quotaExhausted) || errorCode === 'QUOTA_EXHAUSTED';
      console.error('[API Error]', { endpoint, status: resp.status, errorCode, quotaExhausted: isQuota });
      lastError = new ApiClientError(serverMsg, resp.status, errorCode, {
        quotaExhausted: isQuota,
        authRequired: Boolean(data.authRequired) || resp.status === 401,
        retryAfterSeconds,
      });
      if (attempt < maxRetries && !isQuota && TRANSIENT_STATUSES.has(resp.status)) {
        await delay(700 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }
      throw lastError;
    }

    return data as T;
  }

  throw (
    lastError ||
    new ApiClientError(
      'Could not connect to the backend API server. Verify the server is running and try again.',
      0,
      'NETWORK_ERROR'
    )
  );
}
