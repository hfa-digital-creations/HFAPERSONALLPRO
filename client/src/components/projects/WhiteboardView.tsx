import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MousePointer2,
  StickyNote,
  Square,
  Circle,
  Minus,
  Pencil,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { Card } from '@/components/ui/Card';

type Tool = 'select' | 'sticky' | 'rect' | 'ellipse' | 'line' | 'pen';

interface Element {
  id: string;
  type: 'sticky' | 'rect' | 'ellipse' | 'line' | 'pen';
  x: number;
  y: number;
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  points?: number[];
  color: string;
  text?: string;
}

const COLORS = ['#facc15', '#f97316', '#22c55e', '#38bdf8', '#a855f7', '#f43f5e'];
const TOOLS: { key: Tool; icon: typeof MousePointer2; label: string }[] = [
  { key: 'select', icon: MousePointer2, label: 'Select' },
  { key: 'sticky', icon: StickyNote, label: 'Sticky Note' },
  { key: 'rect', icon: Square, label: 'Rectangle' },
  { key: 'ellipse', icon: Circle, label: 'Ellipse' },
  { key: 'line', icon: Minus, label: 'Line' },
  { key: 'pen', icon: Pencil, label: 'Pen' },
];

function uid() {
  return `el_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function pointsToPath(points: number[]) {
  if (points.length < 2) return '';
  let d = `M ${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length; i += 2) d += ` L ${points[i]} ${points[i + 1]}`;
  return d;
}

interface WhiteboardViewProps {
  projectId: string;
}

export function WhiteboardView({ projectId }: WhiteboardViewProps) {
  const queryClient = useQueryClient();
  const svgRef = useRef<SVGSVGElement>(null);
  const [elements, setElements] = useState<Element[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [color, setColor] = useState(COLORS[0]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const dragState = useRef<{ mode: 'draw' | 'move' | 'pan'; startX: number; startY: number; elementId?: string; origX?: number; origY?: number } | null>(null);
  const loadedRef = useRef(false);

  const { data } = useQuery<{ whiteboard: { elements: Element[] } }>({
    queryKey: ['whiteboard', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/whiteboard`)).data,
  });

  useEffect(() => {
    if (data && !loadedRef.current) {
      setElements(data.whiteboard.elements);
      loadedRef.current = true;
    }
  }, [data]);

  // Realtime sync: another tab/user saved changes, so replace the local
  // canvas with theirs — same whole-array last-write-wins model as the
  // save itself, not a merge.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    socket.emit('project:join', projectId);
    const handler = (payload: { elements: Element[] }) => {
      setElements(payload.elements);
    };
    socket.on('project:whiteboard:update', handler);
    return () => {
      socket.emit('project:leave', projectId);
      socket.off('project:whiteboard:update', handler);
    };
  }, [projectId]);

  const saveMutation = useMutation({
    mutationFn: async (els: Element[]) => {
      const socketId = getSocket()?.id;
      return (
        await api.put(
          `/projects/${projectId}/whiteboard`,
          { elements: els },
          socketId ? { headers: { 'x-socket-id': socketId } } : undefined
        )
      ).data;
    },
  });

  // Debounced autosave — fires 800ms after the last change, not on every
  // mousemove while dragging.
  useEffect(() => {
    if (!loadedRef.current) return;
    const timer = setTimeout(() => saveMutation.mutate(elements), 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements]);

  function screenToCanvas(clientX: number, clientY: number) {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  }

  function handleMouseDown(e: React.MouseEvent) {
    const { x, y } = screenToCanvas(e.clientX, e.clientY);
    const target = e.target as SVGElement;
    const clickedElementId = target.getAttribute('data-el-id');

    if (tool === 'select') {
      if (clickedElementId) {
        const el = elements.find((el) => el.id === clickedElementId);
        setSelectedId(clickedElementId);
        dragState.current = { mode: 'move', startX: x, startY: y, elementId: clickedElementId, origX: el?.x, origY: el?.y };
      } else {
        setSelectedId(null);
        dragState.current = { mode: 'pan', startX: e.clientX, startY: e.clientY };
      }
      return;
    }

    if (tool === 'sticky') {
      const newEl: Element = { id: uid(), type: 'sticky', x, y, width: 160, height: 120, color, text: '' };
      setElements((prev) => [...prev, newEl]);
      setSelectedId(newEl.id);
      setTool('select');
      // Deferred: entering edit mode synchronously in the same click that
      // created the element races the click's own trailing mouseup — the
      // textarea would mount and grab focus, then immediately lose it to
      // that same click's native event tail, leaving it visibly focused
      // for one frame and then blurred before a user (or a test) could
      // type anything.
      setTimeout(() => setEditingId(newEl.id), 0);
      return;
    }

    if (tool === 'pen') {
      dragState.current = { mode: 'draw', startX: x, startY: y, elementId: uid() };
      setElements((prev) => [...prev, { id: dragState.current!.elementId!, type: 'pen', x, y, points: [x, y], color }]);
      return;
    }

    // rect / ellipse / line
    const newEl: Element = { id: uid(), type: tool, x, y, width: 0, height: 0, x2: x, y2: y, color };
    setElements((prev) => [...prev, newEl]);
    dragState.current = { mode: 'draw', startX: x, startY: y, elementId: newEl.id };
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (!dragState.current) return;
    const { x, y } = screenToCanvas(e.clientX, e.clientY);

    if (dragState.current.mode === 'pan') {
      const dx = e.clientX - dragState.current.startX;
      const dy = e.clientY - dragState.current.startY;
      setViewport((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      dragState.current.startX = e.clientX;
      dragState.current.startY = e.clientY;
      return;
    }

    if (dragState.current.mode === 'move' && dragState.current.elementId) {
      const dx = x - dragState.current.startX;
      const dy = y - dragState.current.startY;
      setElements((prev) =>
        prev.map((el) =>
          el.id === dragState.current!.elementId
            ? { ...el, x: (dragState.current!.origX ?? el.x) + dx, y: (dragState.current!.origY ?? el.y) + dy }
            : el
        )
      );
      return;
    }

    if (dragState.current.mode === 'draw' && dragState.current.elementId) {
      setElements((prev) =>
        prev.map((el) => {
          if (el.id !== dragState.current!.elementId) return el;
          if (el.type === 'pen') return { ...el, points: [...(el.points ?? []), x, y] };
          if (el.type === 'line') return { ...el, x2: x, y2: y };
          return {
            ...el,
            x: Math.min(dragState.current!.startX, x),
            y: Math.min(dragState.current!.startY, y),
            width: Math.abs(x - dragState.current!.startX),
            height: Math.abs(y - dragState.current!.startY),
          };
        })
      );
    }
  }

  function handleMouseUp() {
    if (dragState.current?.mode === 'draw') setTool('select');
    dragState.current = null;
  }

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setViewport((v) => ({ ...v, zoom: Math.min(3, Math.max(0.3, v.zoom * factor)) }));
  }

  function deleteSelected() {
    if (!selectedId) return;
    setElements((prev) => prev.filter((el) => el.id !== selectedId));
    setSelectedId(null);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && editingId !== selectedId) {
        deleteSelected();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, editingId]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-surface-border bg-surface-raised p-1">
          {TOOLS.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              title={label}
              onClick={() => setTool(key)}
              className={`rounded p-2 ${tool === key ? 'bg-accent/20 text-accent-hover' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <Icon size={16} />
            </button>
          ))}
          <div className="mx-1 h-5 w-px bg-surface-border" />
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`h-5 w-5 rounded-full ${color === c ? 'ring-2 ring-offset-2 ring-offset-surface-raised ring-accent' : ''}`}
              style={{ backgroundColor: c }}
            />
          ))}
          <div className="mx-1 h-5 w-px bg-surface-border" />
          <button onClick={deleteSelected} disabled={!selectedId} title="Delete selected" className="rounded p-2 text-slate-400 hover:text-red-400 disabled:opacity-30">
            <Trash2 size={16} />
          </button>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-surface-border bg-surface-raised p-1">
          <button onClick={() => setViewport((v) => ({ ...v, zoom: Math.max(0.3, v.zoom * 0.9) }))} className="rounded p-2 text-slate-400 hover:text-slate-200">
            <ZoomOut size={16} />
          </button>
          <span className="w-12 text-center text-xs text-slate-500">{Math.round(viewport.zoom * 100)}%</span>
          <button onClick={() => setViewport((v) => ({ ...v, zoom: Math.min(3, v.zoom * 1.1) }))} className="rounded p-2 text-slate-400 hover:text-slate-200">
            <ZoomIn size={16} />
          </button>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <svg
          ref={svgRef}
          width="100%"
          height={560}
          className="cursor-crosshair bg-surface"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        >
          <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
            {elements.map((el) => {
              const isSelected = el.id === selectedId;
              if (el.type === 'sticky') {
                return (
                  <foreignObject
                    key={el.id}
                    data-el-id={el.id}
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    style={{ outline: isSelected ? '2px solid #f97316' : 'none' }}
                  >
                    <div
                      data-el-id={el.id}
                      onDoubleClick={() => setEditingId(el.id)}
                      style={{ backgroundColor: el.color, width: '100%', height: '100%', padding: 8, boxSizing: 'border-box', fontSize: 12, color: '#1e293b', overflow: 'hidden' }}
                    >
                      {editingId === el.id ? (
                        <textarea
                          ref={(node) => node?.focus()}
                          value={el.text}
                          onChange={(e) =>
                            setElements((prev) => prev.map((p) => (p.id === el.id ? { ...p, text: e.target.value } : p)))
                          }
                          onBlur={() => setEditingId(null)}
                          style={{ width: '100%', height: '100%', background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 12 }}
                        />
                      ) : (
                        <span style={{ whiteSpace: 'pre-wrap' }}>{el.text || 'Double-click to edit'}</span>
                      )}
                    </div>
                  </foreignObject>
                );
              }
              if (el.type === 'rect') {
                return (
                  <rect
                    key={el.id}
                    data-el-id={el.id}
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    fill="none"
                    stroke={el.color}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                );
              }
              if (el.type === 'ellipse') {
                return (
                  <ellipse
                    key={el.id}
                    data-el-id={el.id}
                    cx={el.x + (el.width ?? 0) / 2}
                    cy={el.y + (el.height ?? 0) / 2}
                    rx={(el.width ?? 0) / 2}
                    ry={(el.height ?? 0) / 2}
                    fill="none"
                    stroke={el.color}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                );
              }
              if (el.type === 'line') {
                return (
                  <line
                    key={el.id}
                    data-el-id={el.id}
                    x1={el.x}
                    y1={el.y}
                    x2={el.x2}
                    y2={el.y2}
                    stroke={el.color}
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                );
              }
              if (el.type === 'pen') {
                return (
                  <path
                    key={el.id}
                    data-el-id={el.id}
                    d={pointsToPath(el.points ?? [])}
                    fill="none"
                    stroke={el.color}
                    strokeWidth={isSelected ? 4 : 2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              }
              return null;
            })}
          </g>
        </svg>
      </Card>
      <p className="text-xs text-slate-600">
        Drag to draw, click Select then drag to move, Delete/Backspace to remove. No resize handles yet — delete and
        redraw instead.
      </p>
    </div>
  );
}
