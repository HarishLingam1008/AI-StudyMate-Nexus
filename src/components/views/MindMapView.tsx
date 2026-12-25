import {
  Download,
  GitFork,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { postJson } from '../../lib/apiClient';
import { deleteMindMap, loadMindMaps, saveMindMap } from '../../lib/extendedStore';
import { exportMarkdownToPdf } from '../../lib/pdfExporter';
import type { MindMapNode, MindMapRecord } from '../../types/app';

interface LayoutNode {
  id: string;
  label: string;
  note?: string;
  x: number;
  y: number;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
}

interface LayoutEdge {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

const NODE_W = 190;
const NODE_H = 44;
const COL_GAP = 250;
const ROW_GAP = 64;

const BRANCH_COLORS = ['#1D4ED8', '#0D9488', '#7C3AED', '#D97706', '#BE123C', '#0369A1'];

function computeTreeLayout(
  root: MindMapNode,
  collapsedSet: Set<string>
): { nodes: LayoutNode[]; edges: LayoutEdge[]; width: number; height: number } {
  let nextLeafY = 0;
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];

  const visit = (node: MindMapNode, depth: number): number => {
    const children = node.children || [];
    const collapsed = collapsedSet.has(node.id);
    const x = 40 + depth * COL_GAP;
    let y: number;

    if (!children.length || collapsed) {
      y = 40 + nextLeafY * ROW_GAP;
      nextLeafY += 1;
    } else {
      const childYs = children.map((ch) => visit(ch, depth + 1));
      y = (childYs[0] + childYs[childYs.length - 1]) / 2;
      for (const cy of childYs) {
        edges.push({
          fromX: x + NODE_W,
          fromY: y + NODE_H / 2,
          toX: x + COL_GAP,
          toY: cy + NODE_H / 2,
        });
      }
    }

    nodes.push({
      id: node.id,
      label: node.label,
      note: node.note,
      x,
      y,
      depth,
      hasChildren: children.length > 0,
      collapsed,
    });
    return y;
  };

  visit(root, 0);
  const maxX = Math.max(...nodes.map((n) => n.x + NODE_W + 60), 640);
  const maxY = Math.max(...nodes.map((n) => n.y + NODE_H + 60), 380);
  return { nodes, edges, width: maxX, height: maxY };
}

function mindMapToMarkdown(node: MindMapNode, depth = 0): string {
  const indent = '  '.repeat(depth);
  const line = `${indent}- **${node.label}**${node.note ? ` — ${node.note}` : ''}`;
  const kids = (node.children || []).map((c) => mindMapToMarkdown(c, depth + 1));
  return [line, ...kids].join('\n');
}

export const MindMapView: React.FC = () => {
  const { user, documents, preferredLanguage, recordLearningActivity, showToast } = useApp();
  const svgRef = useRef<SVGSVGElement>(null);

  const [sourceType, setSourceType] = useState<'topic' | 'document'>('topic');
  const [topic, setTopic] = useState('');
  const [selectedDocId, setSelectedDocId] = useState(documents[0]?.id || '');
  const [maps, setMaps] = useState<MindMapRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDocId && documents.length > 0) {
      setSelectedDocId(documents[0].id);
    }
  }, [documents, selectedDocId]);

  useEffect(() => {
    if (!user) {
      setMaps([]);
      setActiveId(null);
      return;
    }
    let mounted = true;
    loadMindMaps(user.uid)
      .then((list) => {
        if (!mounted) return;
        setMaps(list);
        setActiveId((prev) => prev || list[0]?.id || null);
      })
      .catch(() => {
        if (!mounted) return;
        setError('Unable to load saved mind maps right now.');
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  const activeMap = maps.find((m) => m.id === activeId) || maps[0] || null;

  const layout = useMemo(() => {
    if (!activeMap) return null;
    return computeTreeLayout(activeMap.root, collapsed);
  }, [activeMap, collapsed]);

  const generateMap = async (e: React.FormEvent) => {
    e.preventDefault();
    const docObj = sourceType === 'document' ? documents.find((d) => d.id === selectedDocId) : null;
    const chosenTopic = ((sourceType === 'document' ? docObj?.title : topic) || '').trim();
    if (!chosenTopic || chosenTopic.length < 2) {
      setError('Enter a topic or pick an uploaded PDF document.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const context = docObj
        ? (
            docObj.chunks.slice(0, 12).map((c) => c.text).join('\n').slice(0, 18000) ||
            docObj.previewText ||
            ''
          ).trim() || undefined
        : undefined;
      const data = await postJson<{ root: MindMapNode }>('/api/mindmap/generate', {
        topic: chosenTopic,
        context,
        language: preferredLanguage,
      });
      const rec: MindMapRecord = {
        id: `mm-${Date.now()}`,
        topic: chosenTopic,
        sourceType,
        language: preferredLanguage,
        root: data.root,
        createdAt: new Date().toISOString(),
      };
      setMaps((prev) => [rec, ...prev]);
      setActiveId(rec.id);
      setCollapsed(new Set());
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (user) {
        try {
          await saveMindMap(user.uid, rec);
        } catch {
          setError('Mind map generated, but saving it to your account failed.');
        }
      }
      await recordLearningActivity({
        type: 'mindmap',
        title: `Mind Map: ${rec.topic}`,
        detail: `${sourceType === 'document' ? 'From PDF' : 'Topic map'} · ${preferredLanguage}`,
        xpEarned: 15,
        studyMinutesAdd: 3,
      });
      showToast('Interactive mind map generated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mind map generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const toggleNode = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const downloadSvg = () => {
    if (!svgRef.current || !activeMap) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeMap.topic.replace(/\W+/g, '_')}_MindMap.svg`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Mind map downloaded as SVG.');
  };

  const downloadPng = () => {
    if (!svgRef.current || !layout || !activeMap) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = layout.width * 2;
      canvas.height = layout.height * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${activeMap.topic.replace(/\W+/g, '_')}_MindMap.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
      showToast('Mind map downloaded as PNG.');
    };
    img.src = url;
  };

  const downloadPdf = async () => {
    if (!activeMap) return;
    const md = `# Mind Map: ${activeMap.topic}\n\n${mindMapToMarkdown(activeMap.root)}`;
    await exportMarkdownToPdf({
      title: `Mind Map - ${activeMap.topic}`,
      subtitle: `${activeMap.sourceType === 'document' ? 'Document' : 'Topic'} outline`,
      fileNameBase: `MindMap_${activeMap.topic}`,
      markdown: md,
    });
    showToast('Mind map outline exported to PDF.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          AI Mind Map Generator
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Turn any topic or uploaded PDF into an interactive hierarchical mind map with pan, zoom, branch collapse, and image/PDF export.
        </p>
      </div>

      <form
        onSubmit={(e) => void generateMap(e)}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]"
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSourceType('topic')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
              sourceType === 'topic' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            From Topic
          </button>
          <button
            type="button"
            onClick={() => setSourceType('document')}
            disabled={documents.length === 0}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
              sourceType === 'document' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            From PDF ({documents.length})
          </button>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          {sourceType === 'topic' ? (
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Operating System Deadlocks, Photosynthesis, Machine Learning…"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
            />
          ) : (
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-[#131B2A] dark:text-slate-100"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
          >
            {loading ? 'Generating…' : 'Generate Mind Map'}
          </button>
        </div>
        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </p>
        )}
      </form>

      {activeMap && layout ? (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700/60">
            <div className="flex items-center gap-2 min-w-0">
              <select
                value={activeMap.id}
                onChange={(e) => { setActiveId(e.target.value); setCollapsed(new Set()); }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-[#131B2A] dark:text-white"
              >
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>{m.topic}</option>
                ))}
              </select>
              <button
                onClick={() => {
                  void (async () => {
                    setError(null);
                    if (user) {
                      try {
                        await deleteMindMap(user.uid, activeMap.id);
                      } catch {
                        setError('Unable to delete mind map from your account.');
                        return;
                      }
                    }
                    setMaps((prev) => prev.filter((x) => x.id !== activeMap.id));
                    if (activeId === activeMap.id) setActiveId(null);
                  })();
                }}
                className="p-1 text-slate-400 hover:text-red-600"
                aria-label="Delete mind map"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300" aria-label="Zoom out"><Minus className="h-3.5 w-3.5" /></button>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 w-10 text-center">{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300" aria-label="Zoom in"><Plus className="h-3.5 w-3.5" /></button>
              <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300" aria-label="Reset view"><RotateCcw className="h-3.5 w-3.5" /></button>
              <button onClick={downloadPng} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"><Download className="h-3 w-3" /> PNG</button>
              <button onClick={downloadSvg} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">SVG</button>
              <button onClick={() => void downloadPdf()} className="rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white">PDF</button>
            </div>
          </div>

          <div
            className="relative h-[480px] w-full cursor-grab overflow-hidden bg-slate-50 active:cursor-grabbing dark:bg-[#131B2A]"
            onMouseDown={(e) => {
              dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current) return;
              setPan({
                x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
              });
            }}
            onMouseUp={() => { dragRef.current = null; }}
            onMouseLeave={() => { dragRef.current = null; }}
          >
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
              }}
            >
              <svg
                ref={svgRef}
                width={layout.width}
                height={layout.height}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                xmlns="http://www.w3.org/2000/svg"
              >
                {layout.edges.map((ed, i) => {
                  const mx = (ed.fromX + ed.toX) / 2;
                  return (
                    <path
                      key={i}
                      d={`M ${ed.fromX} ${ed.fromY} C ${mx} ${ed.fromY}, ${mx} ${ed.toY}, ${ed.toX} ${ed.toY}`}
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth="1.8"
                    />
                  );
                })}
                {layout.nodes.map((node) => {
                  const fill =
                    node.depth === 0
                      ? '#1D4ED8'
                      : node.depth === 1
                        ? BRANCH_COLORS[Math.abs(node.label.length) % BRANCH_COLORS.length]
                        : '#FFFFFF';
                  const textFill = node.depth <= 1 ? '#FFFFFF' : '#0F172A';
                  const stroke = node.depth <= 1 ? 'none' : '#CBD5E1';
                  const shortLabel = node.label.length > 24 ? `${node.label.slice(0, 23)}…` : node.label;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (node.hasChildren) toggleNode(node.id);
                      }}
                      style={{ cursor: node.hasChildren ? 'pointer' : 'default' }}
                    >
                      <title>{node.label}{node.note ? ` — ${node.note}` : ''}</title>
                      <rect
                        width={NODE_W}
                        height={NODE_H}
                        rx="12"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth="1.2"
                      />
                      <text
                        x={node.hasChildren ? NODE_W / 2 - 8 : NODE_W / 2}
                        y={NODE_H / 2 + 4}
                        textAnchor="middle"
                        fill={textFill}
                        fontSize="12"
                        fontWeight={node.depth === 0 ? '700' : '600'}
                        fontFamily="DM Sans, system-ui, sans-serif"
                      >
                        {shortLabel}
                      </text>
                      {node.hasChildren && (
                        <text
                          x={NODE_W - 14}
                          y={NODE_H / 2 + 4}
                          textAnchor="middle"
                          fill={textFill}
                          fontSize="13"
                          fontWeight="700"
                        >
                          {node.collapsed ? '+' : '−'}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/85 px-2.5 py-1 text-[11px] text-slate-600 backdrop-blur dark:bg-slate-900/80 dark:text-slate-300">
              Drag to pan · Click a node with − / + to collapse or expand branches
            </p>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#182235]">
          <GitFork className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Generate your first visual mind map
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enter a subject topic or choose an uploaded PDF to visualize key relationships.
          </p>
        </div>
      )}
    </div>
  );
};
