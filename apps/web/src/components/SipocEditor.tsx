import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Box,
  GitBranch,
  LogIn,
  LogOut,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { SipocDataDto } from '@rdt/shared';

interface SipocEditorProps {
  sipoc: SipocDataDto;
  canEdit: boolean;
  saving: boolean;
  generatingFlow: boolean;
  dirty: boolean;
  hasExistingFlowchart: boolean;
  onChange: (next: SipocDataDto) => void;
  onSave: () => void;
  onGenerateFlowchart: () => void;
  onNextToFlowchart: () => void;
}

type SipocListKey = 'suppliers' | 'inputs' | 'processSteps' | 'outputs' | 'customers';

interface SipocColumnDef {
  key: SipocListKey;
  letter: string;
  title: string;
  subtitle: string;
  placeholder: string;
  icon: React.ElementType;
  headerBg: string;
  badgeBg: string;
  borderAccent: string;
}

const SIPOC_COLUMNS: SipocColumnDef[] = [
  {
    key: 'suppliers',
    letter: 'S',
    title: 'Fornecedores',
    subtitle: 'Quem fornece insumos ou inicia o processo',
    placeholder: 'Ex.: Recepção, Médico, Convênio...',
    icon: Truck,
    headerBg: 'from-sky-600 to-sky-500',
    badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
    borderAccent: 'border-sky-200/80 dark:border-sky-900/70',
  },
  {
    key: 'inputs',
    letter: 'I',
    title: 'Entradas',
    subtitle: 'Documentos, dados, materiais ou gatilhos',
    placeholder: 'Ex.: Pedido médico, Guia TISS, NF...',
    icon: LogIn,
    headerBg: 'from-indigo-600 to-indigo-500',
    badgeBg: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
    borderAccent: 'border-indigo-200/80 dark:border-indigo-900/70',
  },
  {
    key: 'processSteps',
    letter: 'P',
    title: 'Processo (Macroetapas)',
    subtitle: 'Passos macro (4 a 7 etapas de alto nível)',
    placeholder: 'Ex.: 1. Validar documentação...',
    icon: Box,
    headerBg: 'from-emerald-600 to-teal-500',
    badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    borderAccent: 'border-emerald-300/90 dark:border-emerald-800/80',
  },
  {
    key: 'outputs',
    letter: 'O',
    title: 'Saídas',
    subtitle: 'Entregas, registros, laudos ou resultados',
    placeholder: 'Ex.: Senha autorizada, Laudo emitido...',
    icon: LogOut,
    headerBg: 'from-amber-600 to-amber-500',
    badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    borderAccent: 'border-amber-200/80 dark:border-amber-900/70',
  },
  {
    key: 'customers',
    letter: 'C',
    title: 'Clientes',
    subtitle: 'Quem recebe ou consome as saídas',
    placeholder: 'Ex.: Paciente, Bloco Cirúrgico, Faturamento...',
    icon: Users,
    headerBg: 'from-violet-600 to-purple-500',
    badgeBg: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
    borderAccent: 'border-violet-200/80 dark:border-violet-900/70',
  },
];

export const SipocEditor: React.FC<SipocEditorProps> = ({
  sipoc,
  canEdit,
  saving,
  generatingFlow,
  dirty,
  hasExistingFlowchart,
  onChange,
  onSave,
  onGenerateFlowchart,
  onNextToFlowchart,
}) => {
  const [drafts, setDrafts] = useState<Record<SipocListKey, string>>({
    suppliers: '',
    inputs: '',
    processSteps: '',
    outputs: '',
    customers: '',
  });

  const addItem = (key: SipocListKey) => {
    if (!canEdit) return;
    const text = drafts[key].trim();
    if (!text) return;
    onChange({
      ...sipoc,
      [key]: [...sipoc[key], text],
    });
    setDrafts((prev) => ({ ...prev, [key]: '' }));
  };

  const updateItem = (key: SipocListKey, index: number, value: string) => {
    const nextList = [...sipoc[key]];
    nextList[index] = value;
    onChange({ ...sipoc, [key]: nextList });
  };

  const removeItem = (key: SipocListKey, index: number) => {
    if (!canEdit) return;
    onChange({
      ...sipoc,
      [key]: sipoc[key].filter((_, i) => i !== index),
    });
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    if (!canEdit) return;
    const target = index + direction;
    if (target < 0 || target >= sipoc.processSteps.length) return;
    const next = [...sipoc.processSteps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ ...sipoc, processSteps: next });
  };

  const handleGenerateClick = () => {
    if (
      hasExistingFlowchart &&
      !window.confirm(
        'Isso substituirá o esboço atual do fluxograma pelas macroetapas cadastradas na coluna P (Processo). Deseja continuar?',
      )
    ) {
      return;
    }
    onGenerateFlowchart();
  };

  return (
    <div className="space-y-4">
      {/* Barra superior da Visão Macro SIPOC */}
      <div className="surface-card p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            SIPOC — Visão Macro do Processo
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Defina primeiro o contorno macro do processo (Fornecedores, Entradas, Macroetapas, Saídas e Clientes) antes de detalhar o fluxograma, atividades e riscos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={onSave}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border ${
                  dirty
                    ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                } disabled:opacity-50`}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Salvando...' : dirty ? 'Salvar SIPOC*' : 'SIPOC Salvo'}
              </button>

              <button
                type="button"
                disabled={generatingFlow || sipoc.processSteps.length === 0}
                onClick={handleGenerateClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm disabled:opacity-45"
                title="Cria automaticamente os blocos conectados do fluxograma a partir das Macroetapas (P)"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generatingFlow
                  ? 'Gerando...'
                  : `Gerar Fluxograma das Macroetapas (${sipoc.processSteps.length})`}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onNextToFlowchart}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <GitBranch className="w-3.5 h-3.5 text-emerald-600" />
            Ir para Fluxograma
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quadro 5 Colunas S -> I -> P -> O -> C */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 items-stretch">
        {SIPOC_COLUMNS.map((col) => {
          const Icon = col.icon;
          const items = sipoc[col.key] || [];
          const isProcessCol = col.key === 'processSteps';

          return (
            <div
              key={col.key}
              className={`surface-card overflow-hidden flex flex-col border ${col.borderAccent}`}
            >
              {/* Cabeçalho colorido da letra S / I / P / O / C */}
              <div className={`bg-gradient-to-r ${col.headerBg} px-3.5 py-3 text-white`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-sm font-black text-sm flex items-center justify-center shrink-0">
                      {col.letter}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{col.title}</div>
                      <div className="text-[10px] text-white/85 leading-tight line-clamp-2">
                        {col.subtitle}
                      </div>
                    </div>
                  </div>
                  <Icon className="w-4 h-4 text-white/80 shrink-0" />
                </div>
              </div>

              {/* Lista de itens */}
              <div className="p-3 space-y-2 flex-1 flex flex-col">
                {items.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center py-6 text-center text-[11px] text-slate-400">
                    Nenhum item adicionado
                  </div>
                ) : (
                  <ul className="space-y-1.5 flex-1">
                    {items.map((item, idx) => (
                      <li
                        key={`${col.key}-${idx}`}
                        className="group flex items-start gap-1.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/75 dark:border-slate-800 px-2.5 py-1.5"
                      >
                        {isProcessCol && (
                          <span className="mt-0.5 w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                        )}
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={item}
                          onChange={(e) => updateItem(col.key, idx, e.target.value)}
                          className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-100 outline-none focus:text-indigo-700 dark:focus:text-indigo-300 py-0.5"
                        />
                        {canEdit && (
                          <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                            {isProcessCol && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveStep(idx, -1)}
                                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                                  title="Mover para cima"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === items.length - 1}
                                  onClick={() => moveStep(idx, 1)}
                                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
                                  title="Mover para baixo"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => removeItem(col.key, idx)}
                              className="p-0.5 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              title="Remover"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {/* Input rápido para adicionar item */}
                {canEdit && (
                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/80 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={drafts[col.key]}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [col.key]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addItem(col.key);
                        }
                      }}
                      placeholder={col.placeholder}
                      className="flex-1 px-2.5 py-1.5 text-xs input-clean"
                    />
                    <button
                      type="button"
                      onClick={() => addItem(col.key)}
                      disabled={!drafts[col.key].trim()}
                      className="p-1.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-90 disabled:opacity-35 shrink-0"
                      title={`Adicionar em ${col.title}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Requisitos de Qualidade / Critérios do Cliente (CTQ) */}
      <div className="surface-card p-4 space-y-2">
        <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
          Requisitos Críticos de Qualidade / Expectativas do Cliente (opcional)
        </label>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Registre SLA esperado, normas regulatórias (ANVISA/ONA/LGPD), indicadores de qualidade ou critérios de aceitação da entrega.
        </p>
        <textarea
          rows={3}
          disabled={!canEdit}
          value={sipoc.requirements || ''}
          onChange={(e) => onChange({ ...sipoc, requirements: e.target.value })}
          placeholder="Ex.: Autorização conferida em até 72h úteis antes da cirurgia; 100% das guias com código TUSS e registro ANVISA validados..."
          className="w-full px-3 py-2 text-xs input-clean resize-none"
        />
      </div>
    </div>
  );
};
