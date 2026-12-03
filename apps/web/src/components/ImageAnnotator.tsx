import React, { useEffect, useRef, useState } from 'react';
import { EyeOff, Square, Trash2, CircleDot } from 'lucide-react';
import { ImageHighlightAnnotation } from '@rdt/shared';
import { getAccessToken } from '../lib/api';

interface ImageAnnotatorProps {
  attachmentId: string;
  highlights: ImageHighlightAnnotation[];
  editable?: boolean;
  onChange?: (next: ImageHighlightAnnotation[]) => void;
}

export const ImageAnnotator: React.FC<ImageAnnotatorProps> = ({
  attachmentId,
  highlights,
  editable = false,
  onChange,
}) => {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [tool, setTool] = useState<'rect' | 'badge' | 'blur'>('rect');
  const [drawing, setDrawing] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const token = getAccessToken();

    fetch(`/api/v1/attachments/${attachmentId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.blob() : Promise.reject()))
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImgUrl(objectUrl);
      })
      .catch(() => {
        if (active) setImgUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachmentId]);

  const toPct = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!editable || !onChange) return;
    e.preventDefault();
    const pt = toPct(e.clientX, e.clientY);
    if (tool === 'badge') {
      const nextNum = highlights.filter((h) => h.type === 'badge').length + 1;
      onChange([
        ...highlights,
        {
          id: crypto.randomUUID(),
          type: 'badge',
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
          color: '#ef4444',
          label: String(nextNum),
        },
      ]);
      return;
    }
    setDrawing({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!drawing) return;
    const pt = toPct(e.clientX, e.clientY);
    setDrawing({ ...drawing, curX: pt.x, curY: pt.y });
  };

  const handleMouseUp = () => {
    if (!drawing || !onChange) return;
    const x = Math.min(drawing.startX, drawing.curX);
    const y = Math.min(drawing.startY, drawing.curY);
    const w = Math.abs(drawing.curX - drawing.startX);
    const h = Math.abs(drawing.curY - drawing.startY);
    setDrawing(null);

    if (w < 1.5 || h < 1.5) return;
    onChange([
      ...highlights,
      {
        id: crypto.randomUUID(),
        type: tool,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        w: Number(w.toFixed(2)),
        h: Number(h.toFixed(2)),
        color: tool === 'blur' ? '#0f172a' : '#ef4444',
      },
    ]);
  };

  if (!imgUrl) {
    return (
      <div className="p-4 text-xs text-slate-400 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center">
        Carregando imagem autenticada...
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 rounded-lg">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 mr-1">Marcar área no print:</span>
            <button
              type="button"
              onClick={() => setTool('rect')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded ${
                tool === 'rect'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
              }`}
            >
              <Square className="w-3.5 h-3.5" />
              Destaque
            </button>
            <button
              type="button"
              onClick={() => setTool('badge')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded ${
                tool === 'badge'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
              }`}
            >
              <CircleDot className="w-3.5 h-3.5" />
              Número
            </button>
            <button
              type="button"
              onClick={() => setTool('blur')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded ${
                tool === 'blur'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              Tarja LGPD
            </button>
          </div>
          {highlights.length > 0 && onChange && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="inline-flex items-center gap-1 text-rose-600 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar marcações ({highlights.length})
            </button>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`relative inline-block w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 select-none ${
          editable ? 'cursor-crosshair' : ''
        }`}
      >
        <img
          src={imgUrl}
          alt="Captura de tela do passo"
          draggable={false}
          className="w-full h-auto block"
        />

        {highlights.map((h) => {
          if (h.type === 'badge') {
            return (
              <div
                key={h.id}
                style={{ left: `${h.x}%`, top: `${h.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-rose-600 text-white font-bold text-xs flex items-center justify-center shadow-lg border-2 border-white"
              >
                {h.label || '•'}
              </div>
            );
          }
          if (h.type === 'blur') {
            return (
              <div
                key={h.id}
                style={{
                  left: `${h.x}%`,
                  top: `${h.y}%`,
                  width: `${h.w}%`,
                  height: `${h.h}%`,
                }}
                className="absolute bg-slate-950/95 backdrop-blur-md rounded flex items-center justify-center text-[9px] text-slate-400 font-mono"
              >
                LGPD
              </div>
            );
          }
          return (
            <div
              key={h.id}
              style={{
                left: `${h.x}%`,
                top: `${h.y}%`,
                width: `${h.w}%`,
                height: `${h.h}%`,
                borderColor: h.color || '#ef4444',
              }}
              className="absolute border-[3px] rounded bg-rose-500/10 shadow-sm"
            />
          );
        })}

        {drawing && (
          <div
            style={{
              left: `${Math.min(drawing.startX, drawing.curX)}%`,
              top: `${Math.min(drawing.startY, drawing.curY)}%`,
              width: `${Math.abs(drawing.curX - drawing.startX)}%`,
              height: `${Math.abs(drawing.curY - drawing.startY)}%`,
            }}
            className={`absolute border-2 border-dashed ${
              tool === 'blur'
                ? 'border-slate-900 bg-slate-900/50'
                : 'border-rose-500 bg-rose-500/20'
            }`}
          />
        )}
      </div>
    </div>
  );
};
