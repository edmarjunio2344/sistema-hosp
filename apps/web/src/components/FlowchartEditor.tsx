import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Diamond,
  Edit3,
  FileText,
  Flag,
  Link2,
  Play,
  Plus,
  Save,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  FLOWCHART_NODE_TYPE_LABELS,
  FLOWCHART_NODE_TYPES,
  FlowchartDataDto,
  FlowchartEdgeDto,
  FlowchartNodeDto,
  FlowchartNodeType,
  NC_RISK_LABELS,
  NcRiskLevel,
  ProcessActivityDto,
} from '@rdt/shared';

interface FlowchartEditorProps {
  flowchart: FlowchartDataDto;
  activities: ProcessActivityDto[];
  canEdit: boolean;
  saving: boolean;
  generating: boolean;
  dirty: boolean;
  onChange: (next: FlowchartDataDto) => void;
  onSave: () => void;
  onGenerateAllActivities: () => void;
  onGenerateNodeActivity: (nodeId: string) => void;
  onOpenActivity: (activityId: string) => void;
}

type HandleSide = 'top' | 'right' | 'bottom' | 'left';

const NODE_WIDTH = 204;
const NODE_HEIGHT = 82;
const GRID_SIZE = 16;

const RISK_RANK: Record<NcRiskLevel, number> = {
  BAIXO: 1,
  MODERADO: 2,
  ALTO: 3,
  CRITICO: 4,
};

const RISK_PILL: Record<NcRiskLevel, string> = {
  BAIXO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300',
  MODERADO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300',
  ALTO: 'bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-300',
  CRITICO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300',
};

const NODE_CARD_STYLE: Record<FlowchartNodeType, string> = {
  START:
    'rounded-full border-emerald-400/90 bg-emerald-50/95 dark:bg-emerald-950/75 dark:border-emerald-600 text-emerald-950 dark:text-emerald-100',
  STEP:
    'rounded-2xl border-indigo-400/90 bg-white/95 dark:bg-slate-900/95 dark:border-indigo-500 text-slate-900 dark:text-slate-100',
  DECISION:
    'rounded-2xl border-amber-400/90 bg-amber-50/95 dark:bg-amber-950/65 dark:border-amber-500 text-amber-950 dark:text-amber-100',
  DOCUMENT:
    'rounded-2xl border-violet-400/90 bg-violet-50/95 dark:bg-violet-950/65 dark:border-violet-500 text-violet-950 dark:text-violet-100',
  END:
    'rounded-full border-rose-400/90 bg-rose-50/95 dark:bg-rose-950/75 dark:border-rose-600 text-rose-950 dark:text-rose-100',
};

const NODE_ICON: Record<FlowchartNodeType, React.ElementType> = {
  START: Play,
  STEP: Square,
  DECISION: Diamond,
  DOCUMENT: FileText,
  END: Flag,
};

function snap(val: number): number {
  return Math.max(16, Math.round(val / GRID_SIZE) * GRID_SIZE);
}

function getHandleCoords(node: FlowchartNodeDto, side: HandleSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + NODE_WIDTH / 2, y: node.y };
    case 'right':
      return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 };
    case 'bottom':
      return { x: node.x + NODE_WIDTH / 2, y: node.y + NODE_HEIGHT };
    case 'left':
      return { x: node.x, y: node.y + NODE_HEIGHT / 2 };
  }
}

function getEdgePath(
  source: FlowchartNodeDto,
  target: FlowchartNodeDto,
): { d: string; midX: number; midY: number } {
  const sxCenter = source.x + NODE_WIDTH / 2;
  const syCenter = source.y + NODE_HEIGHT / 2;
  const txCenter = target.x + NODE_WIDTH / 2;
  const tyCenter = target.y + NODE_HEIGHT / 2;

  const dx = txCenter - sxCenter;
  const dy = tyCenter - syCenter;

  let x1 = sxCenter;
  let y1 = syCenter;
  let x2 = txCenter;
  let y2 = tyCenter;

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      x1 = source.x + NODE_WIDTH;
      x2 = target.x;
    } else {
      x1 = source.x;
      x2 = target.x + NODE_WIDTH;
    }
    const curve = Math.max(48, Math.abs(x2 - x1) * 0.45);
    const c1x = dx >= 0 ? x1 + curve : x1 - curve;
    const c2x = dx >= 0 ? x2 - curve : x2 + curve;
    return {
      d: `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`,
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
    };
  } else {
    if (dy >= 0) {
      y1 = source.y + NODE_HEIGHT;
      y2 = target.y;
    } else {
      y1 = source.y;
      y2 = target.y + NODE_HEIGHT;
    }
    const curve = Math.max(42, Math.abs(y2 - y1) * 0.45);
    const c1y = dy >= 0 ? y1 + curve : y1 - curve;
    const c2y = dy >= 0 ? y2 - curve : y2 + curve;
    return {
      d: `M ${x1} ${y1} C ${x1} ${c1y}, ${x2} ${c2y}, ${x2} ${y2}`,
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
    };
  }
}

function getLiveDragPath(
  x1: number,
  y1: number,
  side: HandleSide,
  x2: number,
  y2: number,
): string {
  const dist = Math.max(48, Math.hypot(x2 - x1, y2 - y1) * 0.4);
  let c1x = x1;
  let c1y = y1;
  if (side === 'right') c1x += dist;
  else if (side === 'left') c1x -= dist;
  else if (side === 'bottom') c1y += dist;
  else if (side === 'top') c1y -= dist;

  const c2x = x2 + (x1 - x2) * 0.25;
  const c2y = y2 + (y1 - y2) * 0.25;
  return `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
}

export const FlowchartEditor: React.FC<FlowchartEditorProps> = ({
  flowchart,
  activities,
  canEdit,
  saving,
  generating,
  dirty,
  onChange,
  onSave,
  onGenerateAllActivities,
  onGenerateNodeActivity,
  onOpenActivity,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const suppressCanvasClickRef = useRef(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    flowchart.nodes[0]?.id || null,
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [inlineEditNodeId, setInlineEditNodeId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState('');

  // Arrastar posição do bloco
  const [draggingNode, setDraggingNode] = useState<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);

  // Arrastar setinha de conexão a partir de uma bolinha (handle) até outro bloco
  const [connectingDrag, setConnectingDrag] = useState<{
    sourceId: string;
    sourceSide: HandleSide;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    hoverTargetId: string | null;
  } | null>(null);

  const activityByNodeId = useMemo(() => {
    const map = new Map<string, ProcessActivityDto>();
    for (const act of activities) {
      if (act.flowchartNodeId) {
        map.set(act.flowchartNodeId, act);
      }
    }
    return map;
  }, [activities]);

  const nodeById = useMemo(() => {
    const map = new Map<string, FlowchartNodeDto>();
    for (const n of flowchart.nodes) map.set(n.id, n);
    return map;
  }, [flowchart.nodes]);

  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;
  const selectedEdge = selectedEdgeId
    ? flowchart.edges.find((e) => e.id === selectedEdgeId) || null
    : null;

  const canvasDimensions = useMemo(() => {
    let maxX = 1220;
    let maxY = 540;
    for (const n of flowchart.nodes) {
      maxX = Math.max(maxX, n.x + NODE_WIDTH + 160);
      maxY = Math.max(maxY, n.y + NODE_HEIGHT + 140);
    }
    return { width: maxX, height: maxY };
  }, [flowchart.nodes]);

  const createEdge = (sourceId: string, targetId: string) => {
    if (!canEdit || sourceId === targetId) return;
    const exists = flowchart.edges.some(
      (ed) => ed.source === sourceId && ed.target === targetId,
    );
    if (exists) return;

    const sourceNode = nodeById.get(sourceId);
    const outgoingCount = flowchart.edges.filter((ed) => ed.source === sourceId).length;
    let defaultLabel: string | undefined;
    if (sourceNode?.type === 'DECISION') {
      defaultLabel = outgoingCount === 0 ? 'Sim' : outgoingCount === 1 ? 'Não' : undefined;
    }

    const newEdge: FlowchartEdgeDto = {
      id: `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      source: sourceId,
      target: targetId,
      label: defaultLabel,
    };

    onChange({
      ...flowchart,
      edges: [...flowchart.edges, newEdge],
    });
    setSelectedEdgeId(newEdge.id);
    setSelectedNodeId(null);
  };

  const addNode = (type: FlowchartNodeType) => {
    if (!canEdit) return;
    const id = `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const count = flowchart.nodes.length;
    const anchor = selectedNode || flowchart.nodes[flowchart.nodes.length - 1];
    const x = anchor ? snap(anchor.x + 240) : 80 + (count % 4) * 240;
    const y = anchor ? snap(anchor.y) : 112 + Math.floor(count / 4) * 144;

    const defaultLabels: Record<FlowchartNodeType, string> = {
      START: 'Início',
      STEP: `Nova Etapa ${count + 1}`,
      DECISION: 'Ponto de Decisão?',
      DOCUMENT: 'Registro / Documento',
      END: 'Fim',
    };

    const newNode: FlowchartNodeDto = {
      id,
      type,
      label: defaultLabels[type],
      x,
      y,
    };

    const nextEdges = [...flowchart.edges];
    if (selectedNode && selectedNode.type !== 'END' && type !== 'START') {
      const outgoing = flowchart.edges.filter((e) => e.source === selectedNode.id).length;
      nextEdges.push({
        id: `edge-${Date.now().toString(36)}`,
        source: selectedNode.id,
        target: id,
        label:
          selectedNode.type === 'DECISION'
            ? outgoing === 0
              ? 'Sim'
              : 'Não'
            : undefined,
      });
    }

    onChange({
      nodes: [...flowchart.nodes, newNode],
      edges: nextEdges,
    });
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const updateNode = (id: string, patch: Partial<FlowchartNodeDto>) => {
    onChange({
      ...flowchart,
      nodes: flowchart.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });
  };

  const deleteNode = (id: string) => {
    if (!canEdit) return;
    onChange({
      nodes: flowchart.nodes.filter((n) => n.id !== id),
      edges: flowchart.edges.filter((e) => e.source !== id && e.target !== id),
    });
    if (selectedNodeId === id) setSelectedNodeId(null);
    if (inlineEditNodeId === id) setInlineEditNodeId(null);
  };

  const updateEdge = (id: string, patch: Partial<FlowchartEdgeDto>) => {
    onChange({
      ...flowchart,
      edges: flowchart.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  };

  const deleteEdge = (id: string) => {
    if (!canEdit) return;
    onChange({
      ...flowchart,
      edges: flowchart.edges.filter((e) => e.id !== id),
    });
    if (selectedEdgeId === id) setSelectedEdgeId(null);
  };

  const startInlineEdit = (node: FlowchartNodeDto) => {
    if (!canEdit) return;
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setInlineEditNodeId(node.id);
    setInlineDraft(node.label);
  };

  const commitInlineEdit = () => {
    if (!inlineEditNodeId) return;
    const trimmed = inlineDraft.trim();
    if (trimmed.length > 0) {
      updateNode(inlineEditNodeId, { label: trimmed });
    }
    setInlineEditNodeId(null);
  };

  const getCanvasPoint = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const findNodeAtPoint = (x: number, y: number, excludeId: string): FlowchartNodeDto | null => {
    // Margem de 14px ao redor do bloco facilita soltar a seta com precisão
    const pad = 14;
    for (let i = flowchart.nodes.length - 1; i >= 0; i--) {
      const n = flowchart.nodes[i];
      if (n.id === excludeId) continue;
      if (
        x >= n.x - pad &&
        x <= n.x + NODE_WIDTH + pad &&
        y >= n.y - pad &&
        y <= n.y + NODE_HEIGHT + pad
      ) {
        return n;
      }
    }
    return null;
  };

  // Inicia arrasto da setinha a partir de qualquer uma das 4 bolinhas de conexão do bloco
  const handleConnectorPointerDown = (
    e: React.PointerEvent,
    node: FlowchartNodeDto,
    side: HandleSide,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (!canEdit) return;

    const start = getHandleCoords(node, side);
    const pt = getCanvasPoint(e);
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setInlineEditNodeId(null);
    setConnectingDrag({
      sourceId: node.id,
      sourceSide: side,
      startX: start.x,
      startY: start.y,
      currX: pt.x,
      currY: pt.y,
      hoverTargetId: null,
    });
  };

  // Inicia arrasto do próprio bloco para reposicioná-lo
  const handleNodePointerDown = (e: React.PointerEvent, node: FlowchartNodeDto) => {
    e.stopPropagation();
    if (inlineEditNodeId === node.id) return;

    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);

    if (!canEdit) return;
    const pt = getCanvasPoint(e);
    setDraggingNode({
      nodeId: node.id,
      offsetX: pt.x - node.x,
      offsetY: pt.y - node.y,
      moved: false,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (connectingDrag) {
      const pt = getCanvasPoint(e);
      const hit = findNodeAtPoint(pt.x, pt.y, connectingDrag.sourceId);
      setConnectingDrag((prev) =>
        prev
          ? {
              ...prev,
              currX: pt.x,
              currY: pt.y,
              hoverTargetId: hit?.id || null,
            }
          : null,
      );
      return;
    }

    if (draggingNode) {
      const pt = getCanvasPoint(e);
      const nextX = snap(pt.x - draggingNode.offsetX);
      const nextY = snap(pt.y - draggingNode.offsetY);
      const current = nodeById.get(draggingNode.nodeId);
      if (current && (current.x !== nextX || current.y !== nextY)) {
        updateNode(draggingNode.nodeId, { x: nextX, y: nextY });
        if (!draggingNode.moved) {
          setDraggingNode((prev) => (prev ? { ...prev, moved: true } : null));
        }
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    if (connectingDrag) {
      const pt = getCanvasPoint(e);
      const target =
        findNodeAtPoint(pt.x, pt.y, connectingDrag.sourceId) ||
        (connectingDrag.hoverTargetId ? nodeById.get(connectingDrag.hoverTargetId) || null : null);

      if (target && target.id !== connectingDrag.sourceId) {
        createEdge(connectingDrag.sourceId, target.id);
      }
      suppressCanvasClickRef.current = true;
      setConnectingDrag(null);
      return;
    }

    if (draggingNode) {
      if (draggingNode.moved) {
        suppressCanvasClickRef.current = true;
      }
      setDraggingNode(null);
    }
  };

  const getHighestRisk = (act?: ProcessActivityDto): NcRiskLevel | null => {
    if (!act || act.risks.length === 0) return null;
    let best: NcRiskLevel | null = null;
    for (const r of act.risks) {
      if (!best || RISK_RANK[r.riskLevel] > RISK_RANK[best]) {
        best = r.riskLevel;
      }
    }
    return best;
  };

  const actionableNodesCount = flowchart.nodes.filter(
    (n) => n.type === 'STEP' || n.type === 'DECISION' || n.type === 'DOCUMENT',
  ).length;

  const HANDLE_POSITIONS: Array<{ side: HandleSide; className: string; title: string }> = [
    {
      side: 'right',
      className: '-right-2 top-1/2 -translate-y-1/2',
      title: 'Arraste a partir daqui para ligar a outra etapa',
    },
    {
      side: 'bottom',
      className: '-bottom-2 left-1/2 -translate-x-1/2',
      title: 'Arraste a partir daqui para ligar a outra etapa',
    },
    {
      side: 'left',
      className: '-left-2 top-1/2 -translate-y-1/2',
      title: 'Arraste a partir daqui para ligar a outra etapa',
    },
    {
      side: 'top',
      className: '-top-2 left-1/2 -translate-x-1/2',
      title: 'Arraste a partir daqui para ligar a outra etapa',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Barra de Ferramentas do Fluxograma */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Adicionar:
          </span>
          {FLOWCHART_NODE_TYPES.map((type) => {
            const Icon = NODE_ICON[type];
            return (
              <button
                key={type}
                type="button"
                disabled={!canEdit}
                onClick={() => addNode(type)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-900 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-45"
              >
                <Plus className="w-3 h-3 text-indigo-500" />
                <Icon className="w-3.5 h-3.5" />
                <span>{FLOWCHART_NODE_TYPE_LABELS[type]}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={onSave}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border ${
                  dirty
                    ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                } disabled:opacity-50`}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Salvando...' : dirty ? 'Salvar Fluxograma*' : 'Fluxograma Salvo'}
              </button>

              <button
                type="button"
                disabled={generating || actionableNodesCount === 0}
                onClick={onGenerateAllActivities}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm disabled:opacity-45"
                title="Gera automaticamente uma atividade para cada Etapa, Decisão ou Documento do fluxograma"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generating ? 'Gerando...' : `Gerar Atividades (${actionableNodesCount})`}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Área Principal: Canvas + Painel de Propriedades lado a lado já em lg+ */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] xl:grid-cols-[1fr_320px] gap-4 items-start">
        {/* Canvas Visual Interativo */}
        <div className="surface-card overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong className="text-indigo-600 dark:text-indigo-400">Ligar etapas:</strong>{' '}
                arraste a partir de qualquer <strong>bolinha azul</strong> na borda do bloco até outro bloco.
              </span>
              <span>
                <strong className="text-emerald-600 dark:text-emerald-400">Editar texto:</strong>{' '}
                duplo clique no bloco.
              </span>
            </div>
            <span className="font-mono shrink-0">
              {flowchart.nodes.length} nós • {flowchart.edges.length} setas
            </span>
          </div>

          <div className="overflow-auto max-h-[640px] bg-slate-50/75 dark:bg-slate-950/75">
            <div
              ref={canvasRef}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              onClick={() => {
                if (suppressCanvasClickRef.current) {
                  suppressCanvasClickRef.current = false;
                  return;
                }
                if (inlineEditNodeId) {
                  commitInlineEdit();
                }
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              style={{
                width: `${canvasDimensions.width}px`,
                height: `${canvasDimensions.height}px`,
                backgroundImage:
                  'radial-gradient(circle, rgba(148,163,184,0.35) 1px, transparent 1px)',
                backgroundSize: '16px 16px',
              }}
              className={`relative select-none ${connectingDrag ? 'cursor-crosshair' : ''}`}
            >
              {/* Camada SVG: Setas Salvas + Seta ao vivo durante arrasto */}
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                width={canvasDimensions.width}
                height={canvasDimensions.height}
              >
                <defs>
                  <marker
                    id="flow-arrow"
                    markerWidth="10"
                    markerHeight="8"
                    refX="9"
                    refY="4"
                    orient="auto"
                  >
                    <polygon points="0 0, 10 4, 0 8" fill="#64748b" />
                  </marker>
                  <marker
                    id="flow-arrow-active"
                    markerWidth="10"
                    markerHeight="8"
                    refX="9"
                    refY="4"
                    orient="auto"
                  >
                    <polygon points="0 0, 10 4, 0 8" fill="#0088cc" />
                  </marker>
                  <marker
                    id="flow-arrow-live"
                    markerWidth="10"
                    markerHeight="8"
                    refX="9"
                    refY="4"
                    orient="auto"
                  >
                    <polygon points="0 0, 10 4, 0 8" fill="#10b981" />
                  </marker>
                </defs>

                {flowchart.edges.map((edge) => {
                  const source = nodeById.get(edge.source);
                  const target = nodeById.get(edge.target);
                  if (!source || !target) return null;
                  const { d, midX, midY } = getEdgePath(source, target);
                  const isSelected = selectedEdgeId === edge.id;
                  return (
                    <g key={edge.id} className="pointer-events-auto cursor-pointer">
                      <path
                        d={d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={18}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEdgeId(edge.id);
                          setSelectedNodeId(null);
                          setInlineEditNodeId(null);
                        }}
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={isSelected ? '#0088cc' : '#64748b'}
                        strokeWidth={isSelected ? 3 : 2.1}
                        markerEnd={isSelected ? 'url(#flow-arrow-active)' : 'url(#flow-arrow)'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEdgeId(edge.id);
                          setSelectedNodeId(null);
                          setInlineEditNodeId(null);
                        }}
                      />
                      {edge.label && (
                        <g
                          transform={`translate(${midX}, ${midY})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEdgeId(edge.id);
                            setSelectedNodeId(null);
                          }}
                        >
                          <rect
                            x={-36}
                            y={-11}
                            width={72}
                            height={22}
                            rx={8}
                            fill={isSelected ? '#0088cc' : '#ffffff'}
                            stroke={isSelected ? '#006da6' : '#cbd5e1'}
                            strokeWidth={1.2}
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={10}
                            fontWeight={600}
                            fill={isSelected ? '#ffffff' : '#334155'}
                          >
                            {edge.label.slice(0, 12)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Seta dinâmica seguindo o mouse ao arrastar de uma bolinha de conexão */}
                {connectingDrag && (
                  <path
                    d={getLiveDragPath(
                      connectingDrag.startX,
                      connectingDrag.startY,
                      connectingDrag.sourceSide,
                      connectingDrag.currX,
                      connectingDrag.currY,
                    )}
                    fill="none"
                    stroke={connectingDrag.hoverTargetId ? '#10b981' : '#0088cc'}
                    strokeWidth={2.75}
                    strokeDasharray="6 4"
                    markerEnd={
                      connectingDrag.hoverTargetId
                        ? 'url(#flow-arrow-live)'
                        : 'url(#flow-arrow-active)'
                    }
                  />
                )}
              </svg>

              {/* Nós / Etapas do Fluxograma */}
              {flowchart.nodes.map((node) => {
                const Icon = NODE_ICON[node.type];
                const isSelected = selectedNodeId === node.id;
                const isInlineEditing = inlineEditNodeId === node.id;
                const isDropTarget = connectingDrag?.hoverTargetId === node.id;
                const isConnectSource = connectingDrag?.sourceId === node.id;
                const linkedActivity = activityByNodeId.get(node.id);
                const highestRisk = getHighestRisk(linkedActivity);

                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startInlineEdit(node);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      left: `${node.x}px`,
                      top: `${node.y}px`,
                      width: `${NODE_WIDTH}px`,
                      minHeight: `${NODE_HEIGHT}px`,
                    }}
                    className={`group absolute border-2 px-3.5 py-2.5 shadow-sm transition-shadow flex flex-col justify-center ${
                      NODE_CARD_STYLE[node.type]
                    } ${
                      canEdit && !isInlineEditing
                        ? 'cursor-grab active:cursor-grabbing'
                        : 'cursor-default'
                    } ${
                      isDropTarget
                        ? 'ring-4 ring-emerald-500/60 border-emerald-500 scale-[1.03] shadow-xl z-30'
                        : isSelected || isConnectSource
                          ? 'ring-4 ring-indigo-500/25 shadow-lg z-20'
                          : 'hover:shadow-md z-10'
                    }`}
                  >
                    {/* Ações rápidas no canto superior direito do bloco */}
                    {canEdit && !isInlineEditing && (
                      <div
                        className={`absolute -top-3 right-2 flex items-center gap-1 transition-opacity ${
                          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            startInlineEdit(node);
                          }}
                          title="Editar nome da etapa"
                          className="p-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-200 hover:text-indigo-600 shadow-sm"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNode(node.id);
                          }}
                          title="Excluir etapa"
                          className="p-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 shadow-sm"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {/* 4 Bolinhas de Conexão (arraste qualquer uma até outro bloco para gerar a seta!) */}
                    {canEdit &&
                      HANDLE_POSITIONS.map((h) => (
                        <button
                          key={h.side}
                          type="button"
                          title={h.title}
                          onPointerDown={(e) => handleConnectorPointerDown(e, node, h.side)}
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute ${h.className} w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 bg-indigo-500 hover:bg-emerald-500 hover:scale-125 shadow-md cursor-crosshair transition-all flex items-center justify-center z-30 ${
                            isSelected || isDropTarget || connectingDrag
                              ? 'opacity-100'
                              : 'opacity-70 group-hover:opacity-100'
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        </button>
                      ))}

                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-75">
                      <Icon className="w-3 h-3 shrink-0" />
                      <span className="truncate">{FLOWCHART_NODE_TYPE_LABELS[node.type]}</span>
                    </div>

                    {isInlineEditing ? (
                      <div
                        className="mt-1 flex items-center gap-1"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          autoFocus
                          value={inlineDraft}
                          onChange={(e) => setInlineDraft(e.target.value)}
                          onBlur={commitInlineEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitInlineEdit();
                            if (e.key === 'Escape') setInlineEditNodeId(null);
                          }}
                          className="w-full px-2 py-1 text-xs font-semibold rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white border border-indigo-400 outline-none ring-2 ring-indigo-500/20"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            commitInlineEdit();
                          }}
                          className="p-1 rounded-lg bg-indigo-600 text-white shrink-0"
                          title="Confirmar"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs font-bold leading-snug line-clamp-2 mt-0.5">
                        {node.label}
                      </div>
                    )}

                    {node.responsibleRole && !isInlineEditing && (
                      <div className="text-[10px] opacity-70 truncate mt-0.5">
                        {node.responsibleRole}
                      </div>
                    )}

                    {/* Indicador ao soltar seta sobre este bloco */}
                    {isDropTarget && (
                      <div className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Solte para conectar seta aqui
                      </div>
                    )}

                    {/* Selos de Atividade Gerada e Maior Risco Mapeado */}
                    {!isDropTarget && (linkedActivity || highestRisk) && (
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        {linkedActivity && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-300">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Atividade
                          </span>
                        )}
                        {highestRisk && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold ${RISK_PILL[highestRisk]}`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {NC_RISK_LABELS[highestRisk]}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {flowchart.nodes.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <Sparkles className="w-8 h-8 mb-2 opacity-50" />
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    Fluxograma vazio
                  </p>
                  <p className="text-xs mt-1">
                    Use os botões acima para adicionar Início, Etapas, Decisões, Documentos e Fim.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Painel Lateral de Propriedades */}
        <aside className="surface-card p-4 space-y-4">
          {selectedNode ? (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Editar Etapa
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => deleteNode(selectedNode.id)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Remover etapa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tipo do Bloco
                  </label>
                  <select
                    disabled={!canEdit}
                    value={selectedNode.type}
                    onChange={(e) =>
                      updateNode(selectedNode.id, {
                        type: e.target.value as FlowchartNodeType,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {FLOWCHART_NODE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {FLOWCHART_NODE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nome da Etapa
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={selectedNode.label}
                    onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Cargo / Papel Responsável
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    placeholder="Ex.: Enfermeira, Recepcionista, Analista..."
                    value={selectedNode.responsibleRole || ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, { responsibleRole: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Descrição / Instrução
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    placeholder="Detalhe o que ocorre nesta etapa do fluxo..."
                    value={selectedNode.description || ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, { description: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs input-clean resize-none"
                  />
                </div>

                {/* Conectar também via lista rápida (além de arrastar a bolinha) */}
                {canEdit && flowchart.nodes.length > 1 && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <Link2 className="w-3 h-3 inline mr-1" />
                      Ligar seta para outra etapa
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) createEdge(selectedNode.id, e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">Escolher etapa destino...</option>
                      {flowchart.nodes
                        .filter(
                          (n) =>
                            n.id !== selectedNode.id &&
                            !flowchart.edges.some(
                              (ed) => ed.source === selectedNode.id && ed.target === n.id,
                            ),
                        )
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.label} ({FLOWCHART_NODE_TYPE_LABELS[n.type]})
                          </option>
                        ))}
                    </select>
                    <p className="text-[10px] text-slate-400">
                      Dica: você também pode arrastar diretamente da bolinha azul na borda deste bloco até o destino.
                    </p>
                  </div>
                )}
              </div>

              {/* Integração Etapa -> Atividade & Riscos */}
              {selectedNode.type !== 'START' && selectedNode.type !== 'END' && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Atividade & Riscos
                  </div>
                  {(() => {
                    const act = activityByNodeId.get(selectedNode.id);
                    if (act) {
                      return (
                        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 p-3 space-y-2">
                          <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Atividade vinculada
                            </span>
                            <span className="text-[11px]">
                              {act.risks.length} {act.risks.length === 1 ? 'risco' : 'riscos'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenActivity(act.id)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            Gerenciar Atividade & Riscos
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          Esta etapa ainda não possui uma atividade gerada para gestão e mapeamento de riscos.
                        </p>
                        {canEdit && (
                          <button
                            type="button"
                            disabled={generating}
                            onClick={() => onGenerateNodeActivity(selectedNode.id)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Gerar Atividade desta Etapa
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </>
          ) : selectedEdge ? (
            <>
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Seta / Conexão
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => deleteEdge(selectedEdge.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remover
                  </button>
                )}
              </div>
              <div className="space-y-3 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
                  <div>
                    <span className="text-slate-400">De:</span>{' '}
                    <strong>{nodeById.get(selectedEdge.source)?.label}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Para:</span>{' '}
                    <strong>{nodeById.get(selectedEdge.target)?.label}</strong>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Rótulo da Seta (opcional)
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    placeholder="Ex.: Sim, Não, Aprovado, Reprovado"
                    value={selectedEdge.label || ''}
                    onChange={(e) => updateEdge(selectedEdge.id, { label: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                  {canEdit && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {['Sim', 'Não', 'Aprovado', 'Ajuste'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateEdge(selectedEdge.id, { label: preset })}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] hover:border-indigo-400 hover:text-indigo-600"
                        >
                          {preset}
                        </button>
                      ))}
                      {selectedEdge.label && (
                        <button
                          type="button"
                          onClick={() => updateEdge(selectedEdge.id, { label: '' })}
                          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" /> Limpar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-8 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                <Square className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Como editar e ligar o fluxograma
              </div>
              <ul className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-left space-y-1.5 px-2 pt-1">
                <li>
                  • <strong>Ligar blocos:</strong> clique na <strong>bolinha azul</strong> na borda de uma etapa e arraste a seta até outra etapa.
                </li>
                <li>
                  • <strong>Editar texto:</strong> dê <strong>duplo clique</strong> no bloco (ou clique nele para abrir os campos aqui).
                </li>
                <li>
                  • <strong>Mover:</strong> arraste o corpo do bloco livremente na grade.
                </li>
                <li>
                  • <strong>Editar/excluir seta:</strong> clique sobre a linha da seta.
                </li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
