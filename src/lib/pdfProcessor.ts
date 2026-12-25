import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { DocumentChunk, StudyDocument } from '../types/app';
import { postJson } from './apiClient';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface PdfProgress {
  stage: string;
  pct: number;
}

const MAX_FILE_SIZE_BYTES = 45 * 1024 * 1024; // 45 MB
const CHUNK_TARGET_CHARS = 1200;
const CHUNK_OVERLAP_CHARS = 150;

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function splitIntoChunks(pages: Array<{ page: number; text: string }>): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  let idx = 0;

  for (const pg of pages) {
    const clean = pg.text.replace(/\s+/g, ' ').trim();
    if (!clean) continue;

    if (clean.length <= CHUNK_TARGET_CHARS) {
      chunks.push({ id: `c-${idx}`, page: pg.page, index: idx, text: clean });
      idx += 1;
      continue;
    }

    let start = 0;
    while (start < clean.length && chunks.length < 180) {
      const end = Math.min(clean.length, start + CHUNK_TARGET_CHARS);
      let cut = end;
      if (end < clean.length) {
        const lastPeriod = clean.lastIndexOf('.', end);
        if (lastPeriod > start + CHUNK_TARGET_CHARS * 0.6) {
          cut = lastPeriod + 1;
        }
      }
      const slice = clean.slice(start, cut).trim();
      if (slice.length > 20) {
        chunks.push({ id: `c-${idx}`, page: pg.page, index: idx, text: slice });
        idx += 1;
      }
      if (cut >= clean.length) break;
      start = Math.max(0, cut - CHUNK_OVERLAP_CHARS);
    }
  }

  return chunks;
}

function validatePdfSignature(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer.slice(0, 5));
  const sig = String.fromCharCode(...bytes);
  return sig === '%PDF-';
}

export async function processPdfFile(
  file: File,
  existingHashes: Set<string>,
  onProgress?: (p: PdfProgress) => void
): Promise<{ duplicateHash?: string; document?: StudyDocument }> {
  onProgress?.({ stage: 'Validating PDF file…', pct: 8 });

  if (file.size === 0) {
    throw new Error('The selected PDF file is empty.');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('PDF exceeds the 45 MB limit. Please upload a smaller file.');
  }
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Only PDF documents are supported.');
  }

  const buffer = await file.arrayBuffer();
  if (!validatePdfSignature(buffer)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }

  onProgress?.({ stage: 'Checking for duplicates…', pct: 16 });
  const docHash = await sha256Hex(buffer);
  if (existingHashes.has(docHash)) {
    return { duplicateHash: docHash };
  }

  onProgress?.({ stage: 'Extracting text and page metadata…', pct: 28 });
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const extractedPages: Array<{ page: number; text: string }> = [];
  const scannedPagesToOcr: Array<{ page: number; mimeType: 'image/jpeg'; data: string }> = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    extractedPages.push({ page: p, text: pageText });

    // Detect scanned pages (very little selectable text) — cap OCR batch at 6 pages
    if (pageText.length < 40 && scannedPagesToOcr.length < 6) {
      const viewport = page.getViewport({ scale: 1.15 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          scannedPagesToOcr.push({ page: p, mimeType: 'image/jpeg', data: base64 });
        }
      }
    }

    const extractPct = 28 + Math.round((p / pageCount) * 32);
    onProgress?.({ stage: `Reading page ${p} of ${pageCount}…`, pct: extractPct });
  }

  let hasOcr = false;
  if (scannedPagesToOcr.length > 0) {
    for (let i = 0; i < scannedPagesToOcr.length; i++) {
      const pg = scannedPagesToOcr[i];
      onProgress?.({
        stage: `Scanned content detected — running OCR on page ${pg.page} (${i + 1}/${scannedPagesToOcr.length})…`,
        pct: 62 + Math.round(((i + 1) / scannedPagesToOcr.length) * 10),
      });
      try {
        const ocrData = await postJson<{ pages?: Array<{ page: number; text: string }> }>('/api/ocr', {
          pages: [pg],
        });
        for (const resPage of ocrData.pages || []) {
          const target = extractedPages.find((ep) => ep.page === resPage.page);
          if (target && resPage.text) {
            target.text = resPage.text;
            hasOcr = true;
          }
        }
      } catch {
        // OCR best effort — keep any extracted text from other pages
      }
    }
  }

  onProgress?.({ stage: 'Splitting document into searchable chunks…', pct: 76 });
  const chunks = splitIntoChunks(extractedPages);
  if (chunks.length === 0) {
    throw new Error('Could not extract readable text from this PDF. Try a clearer scan or text-based PDF.');
  }

  // Generate semantic embeddings in one bounded batch (gracefully falls back to keyword retrieval if unavailable)
  onProgress?.({ stage: 'Indexing semantic search vectors…', pct: 86 });
  const embedSlice = chunks.slice(0, 32);
  try {
    const embData = await postJson<{ embeddings?: number[][] }>('/api/embed', {
      texts: embedSlice.map((c) => c.text.slice(0, 2000)),
    });
    const vectors = embData.embeddings || [];
    for (let i = 0; i < Math.min(vectors.length, embedSlice.length); i++) {
      if (Array.isArray(vectors[i]) && vectors[i].length > 0) {
        embedSlice[i].embedding = vectors[i];
      }
    }
  } catch {
    // Graceful keyword-retrieval fallback
  }

  const title = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled Document';
  const previewText = extractedPages
    .map((p) => p.text)
    .filter(Boolean)
    .join(' ')
    .slice(0, 1200);

  onProgress?.({ stage: 'Ready for study!', pct: 100 });

  const documentObj: StudyDocument = {
    id: `doc-${docHash.slice(0, 16)}`,
    docHash,
    title: title.slice(0, 180),
    fileName: file.name.slice(0, 200),
    fileSize: file.size,
    pageCount,
    chunkCount: chunks.length,
    hasOcr,
    previewText,
    chunks,
    summaries: [],
    messages: [],
    syncedToCloud: false,
    createdAt: new Date().toISOString(),
  };

  return { document: documentObj };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
