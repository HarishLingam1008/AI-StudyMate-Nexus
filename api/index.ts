import type { IncomingMessage, ServerResponse } from 'http';
import { app } from '../server/app.ts';

type VercelRequest = IncomingMessage & {
  url?: string;
  originalUrl?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
};

function normalizeVercelApiUrl(req: VercelRequest): void {
  const rawUrl = req.url || '/api';
  const parsed = new URL(rawUrl, 'http://localhost');

  if (
    parsed.pathname === '/api/index' ||
    parsed.pathname === '/api/index.ts' ||
    parsed.pathname === '/api/index.js'
  ) {
    const queryPath = req.query?.__vercel_path;
    const fallbackSub = Array.isArray(queryPath) ? queryPath[0] : queryPath;
    const rewrittenPath = parsed.searchParams.get('__vercel_path') || fallbackSub || '';
    parsed.searchParams.delete('__vercel_path');
    const cleanSub = rewrittenPath ? `/${rewrittenPath.replace(/^\/+/, '')}` : '';
    const qs = parsed.searchParams.toString();
    req.url = `/api${cleanSub}${qs ? `?${qs}` : ''}`;
    req.originalUrl = req.url;
  }
}

export default function handler(req: VercelRequest, res: ServerResponse): void {
  try {
    normalizeVercelApiUrl(req);

    // Guard against runtimes that provide raw string/Buffer req.body without setting Express's _body flag
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
      const rawText = Buffer.isBuffer(req.body) ? req.body.toString('utf-8') : req.body;
      const trimmed = rawText.trim();
      if (trimmed) {
        try {
          req.body = JSON.parse(trimmed);
        } catch {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              success: false,
              error: 'Invalid JSON in request body.',
              error_code: 'INVALID_JSON',
            })
          );
          return;
        }
      } else {
        req.body = {};
      }
    }

    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    console.error('[Vercel API Handler Error]', err instanceof Error ? err.message : String(err));
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          error: 'Internal server error.',
          error_code: 'INTERNAL_SERVER_ERROR',
        })
      );
    }
  }
}
