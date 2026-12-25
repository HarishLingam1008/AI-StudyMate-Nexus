import type { DocumentSummary, StudyDocument } from '../types/app';

const PAGE_WIDTH_PX = 794; // A4 width at 96 DPI (210mm)
const PAGE_HEIGHT_PX = 1123; // A4 height at 96 DPI (297mm)
const PAGE_PAD_X = 48;
const PAGE_TOP_PAD = 40;
const PAGE_BOTTOM_PAD = 48;
const CONTENT_WIDTH_PX = PAGE_WIDTH_PX - PAGE_PAD_X * 2;
const FONT_FAMILY =
  "'DM Sans', 'Noto Sans Tamil', 'Segoe UI', system-ui, -apple-system, sans-serif";
const DISPLAY_FONT =
  "'Plus Jakarta Sans', 'Noto Sans Tamil', 'Segoe UI', system-ui, -apple-system, sans-serif";
const MONO_FONT = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineHtml(raw: string): string {
  const escaped = escapeHtml(raw);
  // Process code spans first so asterisks inside code aren't treated as bold/italic
  const codeSegments = escaped.split(/(`[^`]+`)/g);
  return codeSegments
    .map((seg) => {
      if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
        return `<code style="font-family:${MONO_FONT};font-size:12px;background:#f1f5f9;color:#0f172a;padding:1px 5px;border-radius:4px;border:1px solid #e2e8f0;">${seg.slice(1, -1)}</code>`;
      }
      return seg
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong style="font-weight:700;color:#0f172a;">$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em style="font-style:italic;color:#1e293b;">$1</em>');
    })
    .join('');
}

interface ParsedBlock {
  html: string;
  isHeading?: boolean;
}

function parseMarkdownToBlocks(markdown: string): ParsedBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const langBadge = lang
        ? `<div style="font-family:${MONO_FONT};font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-bottom:6px;">${escapeHtml(lang)}</div>`
        : '';
      blocks.push({
        html: `<div style="margin:10px 0 12px 0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">${langBadge}<pre style="margin:0;white-space:pre-wrap;word-break:break-word;font-family:${MONO_FONT};font-size:11.5px;line-height:1.55;color:#0f172a;">${escapeHtml(codeLines.join('\n'))}</pre></div>`,
      });
      continue;
    }

    // Horizontal rule
    if (/^([-*_]){3,}$/.test(trimmed)) {
      blocks.push({
        html: `<hr style="border:none;border-top:1px solid #cbd5e1;margin:14px 0;" />`,
      });
      i += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      blocks.push({
        isHeading: true,
        html: `<h2 style="font-family:${DISPLAY_FONT};font-size:20px;font-weight:700;color:#0f172a;margin:18px 0 8px 0;padding-bottom:6px;border-bottom:1px solid #e2e8f0;line-height:1.3;">${formatInlineHtml(trimmed.slice(2))}</h2>`,
      });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({
        isHeading: true,
        html: `<h3 style="font-family:${DISPLAY_FONT};font-size:16.5px;font-weight:700;color:#1e3a8a;margin:16px 0 6px 0;line-height:1.35;">${formatInlineHtml(trimmed.slice(3))}</h3>`,
      });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ') || trimmed.startsWith('#### ')) {
      const content = trimmed.replace(/^#{3,4}\s+/, '');
      blocks.push({
        isHeading: true,
        html: `<h4 style="font-family:${DISPLAY_FONT};font-size:14.5px;font-weight:700;color:#0f172a;margin:13px 0 5px 0;line-height:1.35;">${formatInlineHtml(content)}</h4>`,
      });
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        bodyRows.push(parseRow(lines[i]));
        i += 1;
      }

      const thHtml = headers
        .map(
          (h) =>
            `<th style="text-align:left;padding:8px 10px;background:#f1f5f9;color:#0f172a;font-size:12px;font-weight:700;border:1px solid #cbd5e1;">${formatInlineHtml(h)}</th>`
        )
        .join('');
      const trHtml = bodyRows
        .map((r, rowIdx) => {
          const bg = rowIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
          const tds = headers
            .map(
              (_, colIdx) =>
                `<td style="padding:7px 10px;background:${bg};color:#334155;font-size:12px;line-height:1.45;border:1px solid #e2e8f0;vertical-align:top;">${formatInlineHtml(r[colIdx] || '')}</td>`
            )
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');

      blocks.push({
        html: `<div style="margin:10px 0 12px 0;"><table style="width:100%;border-collapse:collapse;font-family:${FONT_FAMILY};"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></div>`,
      });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        html: `<blockquote style="margin:10px 0;padding:10px 14px;border-left:3px solid #1d4ed8;background:#eff6ff;color:#1e293b;font-size:13.5px;line-height:1.6;border-radius:0 6px 6px 0;">${quoteLines.map((q) => formatInlineHtml(q)).join('<br />')}</blockquote>`,
      });
      continue;
    }

    // Unordered list items — emitted individually so long lists paginate smoothly without awkward gaps
    if (/^[-*•]\s+/.test(trimmed)) {
      const itemText = trimmed.replace(/^[-*•]\s+/, '');
      blocks.push({
        html: `<div style="display:flex;align-items:flex-start;gap:9px;margin:4px 0 4px 4px;font-size:13.5px;line-height:1.62;color:#334155;"><span style="color:#1d4ed8;font-weight:700;font-size:14px;line-height:1.52;flex-shrink:0;">•</span><div style="flex:1;min-width:0;">${formatInlineHtml(itemText)}</div></div>`,
      });
      i += 1;
      continue;
    }

    // Ordered list items
    const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numMatch) {
      blocks.push({
        html: `<div style="display:flex;align-items:flex-start;gap:8px;margin:4px 0 4px 4px;font-size:13.5px;line-height:1.62;color:#334155;"><span style="color:#1d4ed8;font-family:${MONO_FONT};font-size:12px;font-weight:700;line-height:1.85;min-width:20px;flex-shrink:0;">${numMatch[1]}.</span><div style="flex:1;min-width:0;">${formatInlineHtml(numMatch[2])}</div></div>`,
      });
      i += 1;
      continue;
    }

    // Regular paragraph (merge consecutive plain lines into one paragraph block)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('#') ||
        next.startsWith('```') ||
        next.startsWith('>') ||
        /^[-*•]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        /^([-*_]){3,}$/.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({
      html: `<p style="margin:6px 0 8px 0;font-size:13.5px;line-height:1.65;color:#334155;">${paraLines.map((p) => formatInlineHtml(p)).join(' ')}</p>`,
    });
  }

  return blocks;
}

function sanitizeFilePart(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60) || 'StudyMate';
}

function buildFirstPageHeaderHtml(
  doc: StudyDocument,
  summaries: DocumentSummary[],
  customBadgeLabel?: string
): string {
  const isPacket = summaries.length > 1;
  const primary = summaries[0];
  const dateLabel = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const modeLabel =
    customBadgeLabel ||
    (isPacket
      ? `Complete Study Packet (${summaries.length} Sections)`
      : `${primary.mode} · ${primary.language}`);

  const metaItems = [
    `Source: ${escapeHtml(doc.fileName)}`,
    `${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}`,
    `Exported ${escapeHtml(dateLabel)}`,
  ];
  if (!isPacket && primary.sourcePages.length > 0) {
    metaItems.push(`Cited: p. ${primary.sourcePages.join(', ')}`);
  }

  return `
    <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:2px solid #1d4ed8;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="width:24px;height:24px;border-radius:6px;background:#1d4ed8;color:#ffffff;display:flex;align-items:center;justify-content:center;font-family:${DISPLAY_FONT};font-size:12px;font-weight:800;">S</div>
          <span style="font-family:${DISPLAY_FONT};font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#1d4ed8;">AI StudyMate</span>
        </div>
        <span style="font-family:${FONT_FAMILY};font-size:11px;font-weight:600;color:#334155;background:#f1f5f9;padding:4px 10px;border-radius:999px;border:1px solid #e2e8f0;">${escapeHtml(modeLabel)}</span>
      </div>
      <h1 style="margin:0;font-family:${DISPLAY_FONT};font-size:24px;font-weight:800;line-height:1.25;color:#0f172a;">${escapeHtml(doc.title)}</h1>
      <p style="margin:8px 0 0 0;font-family:${FONT_FAMILY};font-size:11.5px;color:#64748b;line-height:1.5;">${metaItems.join('  ·  ')}</p>
    </div>
  `;
}

function buildSectionBannerHtml(summary: DocumentSummary): string {
  const created = new Date(summary.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const fallbackNote = summary.fallbackUsed
    ? `<div style="margin-top:6px;font-size:11px;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;padding:5px 9px;border-radius:6px;">Extractive fallback summary (generated directly from document excerpts).</div>`
    : '';

  return `
    <div style="margin:14px 0 12px 0;padding:10px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #1d4ed8;border-radius:0 8px 8px 0;">
      <div style="font-family:${DISPLAY_FONT};font-size:16px;font-weight:700;color:#0f172a;">${escapeHtml(summary.mode)}</div>
      <div style="margin-top:2px;font-family:${FONT_FAMILY};font-size:11px;color:#64748b;">
        Language: ${escapeHtml(summary.language)} · Generated ${escapeHtml(created)}${summary.sourcePages.length ? ` · Pages ${summary.sourcePages.join(', ')}` : ''}
      </div>
      ${fallbackNote}
    </div>
  `;
}

function createPageShell(
  pageIndex: number,
  totalPages: number,
  docTitle: string,
  subtitle: string
): { pageEl: HTMLDivElement; bodyEl: HTMLDivElement } {
  const pageEl = document.createElement('div');
  pageEl.style.width = `${PAGE_WIDTH_PX}px`;
  pageEl.style.height = `${PAGE_HEIGHT_PX}px`;
  pageEl.style.background = '#ffffff';
  pageEl.style.color = '#0f172a';
  pageEl.style.fontFamily = FONT_FAMILY;
  pageEl.style.boxSizing = 'border-box';
  pageEl.style.padding = `${PAGE_TOP_PAD}px ${PAGE_PAD_X}px ${PAGE_BOTTOM_PAD}px ${PAGE_PAD_X}px`;
  pageEl.style.display = 'flex';
  pageEl.style.flexDirection = 'column';
  pageEl.style.justifyContent = 'space-between';
  pageEl.style.overflow = 'hidden';

  const topGroup = document.createElement('div');
  topGroup.style.display = 'flex';
  topGroup.style.flexDirection = 'column';
  topGroup.style.flex = '1';
  topGroup.style.minHeight = '0';

  if (pageIndex > 0) {
    const runningHeader = document.createElement('div');
    runningHeader.style.display = 'flex';
    runningHeader.style.alignItems = 'center';
    runningHeader.style.justifyContent = 'space-between';
    runningHeader.style.paddingBottom = '8px';
    runningHeader.style.marginBottom = '14px';
    runningHeader.style.borderBottom = '1px solid #e2e8f0';
    runningHeader.style.fontSize = '10.5px';
    runningHeader.style.color = '#64748b';
    runningHeader.innerHTML = `<span style="font-weight:600;color:#334155;">${escapeHtml(docTitle)}</span><span>${escapeHtml(subtitle)}</span>`;
    topGroup.appendChild(runningHeader);
  }

  const bodyEl = document.createElement('div');
  bodyEl.style.flex = '1';
  bodyEl.style.minHeight = '0';
  topGroup.appendChild(bodyEl);

  const footer = document.createElement('div');
  footer.style.display = 'flex';
  footer.style.alignItems = 'center';
  footer.style.justifyContent = 'space-between';
  footer.style.paddingTop = '10px';
  footer.style.marginTop = '10px';
  footer.style.borderTop = '1px solid #e2e8f0';
  footer.style.fontSize = '10.5px';
  footer.style.color = '#64748b';
  footer.innerHTML = `<span>AI StudyMate · Study Guide</span><span style="font-family:${MONO_FONT};">Page ${pageIndex + 1} of ${totalPages}</span>`;

  pageEl.appendChild(topGroup);
  pageEl.appendChild(footer);

  return { pageEl, bodyEl };
}

export async function exportSummariesToPdf(
  doc: StudyDocument,
  summaries: DocumentSummary[],
  options?: { customFileName?: string; customBadgeLabel?: string }
): Promise<{ fileName: string; pageCount: number }> {
  if (!summaries.length) {
    throw new Error('No summary or revision notes available to export.');
  }

  // Lazy-load PDF dependencies so the initial mobile bundle stays light
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with available system fonts
    }
  }

  const isPacket = summaries.length > 1;
  const subtitle =
    options?.customBadgeLabel ||
    (isPacket
      ? `Complete Study Packet (${summaries.length} sections)`
      : `${summaries[0].mode} (${summaries[0].language})`);

  // Build ordered blocks to paginate cleanly across A4 pages
  const allBlocks: ParsedBlock[] = [
    { html: buildFirstPageHeaderHtml(doc, summaries, options?.customBadgeLabel) },
  ];

  summaries.forEach((summary, idx) => {
    if (isPacket || summary.fallbackUsed) {
      allBlocks.push({
        isHeading: true,
        html: buildSectionBannerHtml(summary),
      });
    } else if (idx === 0) {
      // Clean subtle spacer before first block
    }
    allBlocks.push(...parseMarkdownToBlocks(summary.content));
  });

  // Off-screen measurement host with classic hex colors only (avoids html2canvas Tailwind v4 oklch parsing errors)
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${PAGE_WIDTH_PX}px`;
  host.style.background = '#ffffff';
  host.style.color = '#0f172a';
  host.style.fontFamily = FONT_FAMILY;
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  try {
    // Measure each block's exact rendered height at A4 content width
    const measurer = document.createElement('div');
    measurer.style.width = `${CONTENT_WIDTH_PX}px`;
    measurer.style.boxSizing = 'border-box';
    host.appendChild(measurer);

    const measured: Array<{ html: string; height: number; isHeading: boolean }> = [];
    for (const block of allBlocks) {
      const wrapper = document.createElement('div');
      wrapper.style.display = 'flow-root'; // ensures vertical margins are included in offsetHeight
      wrapper.innerHTML = block.html;
      measurer.appendChild(wrapper);
      const height = wrapper.getBoundingClientRect().height || wrapper.offsetHeight || 20;
      measured.push({ html: block.html, height, isHeading: Boolean(block.isHeading) });
    }
    host.removeChild(measurer);

    // Pack blocks into pages without splitting lines or leaving orphaned headings
    const FOOTER_RESERVE = 36;
    const RUNNING_HEADER_RESERVE = 34;
    const firstPageMaxH = PAGE_HEIGHT_PX - PAGE_TOP_PAD - PAGE_BOTTOM_PAD - FOOTER_RESERVE;
    const nextPageMaxH = firstPageMaxH - RUNNING_HEADER_RESERVE;

    const pages: string[][] = [[]];
    let currentH = 0;

    for (let i = 0; i < measured.length; i++) {
      const item = measured[i];
      const maxH = pages.length === 1 ? firstPageMaxH : nextPageMaxH;
      const nextH = i + 1 < measured.length ? Math.min(measured[i + 1].height, 70) : 0;
      const requiredH = item.isHeading ? item.height + nextH : item.height;

      if (pages[pages.length - 1].length > 0 && currentH + requiredH > maxH) {
        pages.push([]);
        currentH = 0;
      }

      pages[pages.length - 1].push(item.html);
      currentH += item.height;
    }

    const totalPages = pages.length;
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pdfWidthMm = pdf.internal.pageSize.getWidth();
    const pdfHeightMm = pdf.internal.pageSize.getHeight();

    for (let p = 0; p < totalPages; p++) {
      const { pageEl, bodyEl } = createPageShell(p, totalPages, doc.title, subtitle);
      bodyEl.innerHTML = pages[p].join('');
      host.appendChild(pageEl);

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        width: PAGE_WIDTH_PX,
        height: PAGE_HEIGHT_PX,
        windowWidth: PAGE_WIDTH_PX,
        windowHeight: PAGE_HEIGHT_PX,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      if (p > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidthMm, pdfHeightMm, undefined, 'FAST');

      host.removeChild(pageEl);
    }

    const baseTitle = sanitizeFilePart(doc.title);
    const suffix = isPacket
      ? 'Study_Packet'
      : `${sanitizeFilePart(summaries[0].mode)}_${sanitizeFilePart(summaries[0].language)}`;
    const fileName = options?.customFileName || `${baseTitle}_${suffix}.pdf`;

    pdf.save(fileName);
    return { fileName, pageCount: totalPages };
  } finally {
    host.remove();
  }
}

export async function exportMarkdownToPdf(params: {
  title: string;
  subtitle: string;
  fileNameBase: string;
  markdown: string;
  badgeLabel?: string;
}): Promise<{ fileName: string; pageCount: number }> {
  const safeBase = sanitizeFilePart(params.fileNameBase || params.title);
  const badge = params.badgeLabel || 'Revision Notes';
  const dummyDoc: StudyDocument = {
    id: 'export',
    docHash: 'export',
    title: params.title,
    fileName: params.subtitle,
    fileSize: 0,
    pageCount: 1,
    chunkCount: 0,
    hasOcr: false,
    previewText: '',
    chunks: [],
    summaries: [],
    messages: [],
    syncedToCloud: false,
    createdAt: new Date().toISOString(),
  };
  const summary: DocumentSummary = {
    id: 'export-sum',
    mode: 'Revision Notes',
    language: 'English',
    content: params.markdown,
    sourcePages: [],
    createdAt: new Date().toISOString(),
  };
  const result = await exportSummariesToPdf(dummyDoc, [summary], {
    customFileName: `${safeBase}.pdf`,
    customBadgeLabel: badge,
  });
  return result;
}

