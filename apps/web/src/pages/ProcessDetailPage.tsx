import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  GitBranch,
  Layers,
  ListChecks,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  Workflow,
  X,
} from 'lucide-react';
import {
  ACTIVITY_RISK_CATEGORIES,
  ACTIVITY_RISK_CATEGORY_LABELS,
  ACTIVITY_RISK_STATUS_LABELS,
  ACTIVITY_RISK_STATUSES,
  ActivityRiskCategory,
  ActivityRiskDto,
  ActivityRiskStatus,
  DepartmentDto,
  FlowchartDataDto,
  NC_RISK_LABELS,
  NcRiskLevel,
  PROCESS_ACTIVITY_STATUS_LABELS,
  PROCESS_ACTIVITY_STATUSES,
  PROCESS_STATUS_LABELS,
  PROCESS_STATUSES,
  ProcessActivityDto,
  ProcessActivityStatus,
  ProcessStatus,
  QualityProcessDetailDto,
  RISK_IMPACT_LABELS,
  RISK_PROBABILITY_LABELS,
  SipocDataDto,
  SystemDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { FlowchartEditor } from '../components/FlowchartEditor';
import { SipocEditor } from '../components/SipocEditor';
import { ProcessIndicatorsTab } from '../components/ProcessIndicatorsTab';
import { ProcessDocumentsTab } from '../components/ProcessDocumentsTab';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

type DetailTab = 'sipoc' | 'flowchart' | 'activities' | 'risks' | 'indicators' | 'documents';

const EMPTY_SIPOC: SipocDataDto = {
  suppliers: [],
  inputs: [],
  processSteps: [],
  outputs: [],
  customers: [],
};

const ACTIVITY_STATUS_BADGE: Record<ProcessActivityStatus, string> = {
  MAPEADA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_EXECUCAO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  EM_REVISAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  BLOQUEADA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

const RISK_BADGE: Record<NcRiskLevel, string> = {
  BAIXO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  MODERADO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ALTO: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  CRITICO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

const RISK_STATUS_BADGE: Record<ActivityRiskStatus, string> = {
  IDENTIFICADO: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  EM_MITIGACAO: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  CONTROLADO: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  ACEITO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

function calcRiskLevel(prob: number, imp: number): { score: number; level: NcRiskLevel } {
  const score = prob * imp;
  if (score >= 16) return { score, level: 'CRITICO' };
  if (score >= 10) return { score, level: 'ALTO' };
  if (score >= 5) return { score, level: 'MODERADO' };
  return { score, level: 'BAIXO' };
}

function matrixCellStyle(score: number): string {
  if (score >= 16)
    return 'bg-rose-500/20 border-rose-400/70 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200';
  if (score >= 10)
    return 'bg-orange-500/20 border-orange-400/70 text-orange-900 dark:bg-orange-950/70 dark:text-orange-200';
  if (score >= 5)
    return 'bg-amber-400/20 border-amber-400/70 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200';
  return 'bg-emerald-500/15 border-emerald-400/60 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
}

export const ProcessDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, canMutate } = useAuth();

  const [process, setProcess] = useState<QualityProcessDetailDto | null>(null);
  const [sipocDraft, setSipocDraft] = useState<SipocDataDto>(EMPTY_SIPOC);
  const [sipocDirty, setSipocDirty] = useState(false);
  const [flowchartDraft, setFlowchartDraft] = useState<FlowchartDataDto>({ nodes: [], edges: [] });
  const [flowchartDirty, setFlowchartDirty] = useState(false);

  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [systems, setSystems] = useState<SystemDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);

  const [activeTab, setActiveTab] = useState<DetailTab>('sipoc');
  const [highlightedActivityId, setHighlightedActivityId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSipoc, setSavingSipoc] = useState(false);
  const [generatingFlowFromSipoc, setGeneratingFlowFromSipoc] = useState(false);
  const [savingFlow, setSavingFlow] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal Editar Dados do Processo
  const [editProcOpen, setEditProcOpen] = useState(false);
  const [procForm, setProcForm] = useState({
    name: '',
    objective: '',
    departmentId: '',
    ownerUserId: '',
    version: '1.0',
    status: 'RASCUNHO' as ProcessStatus,
  });

  // Modal Criar/Editar Atividade
  const [actModalOpen, setActModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ProcessActivityDto | null>(null);
  const [actForm, setActForm] = useState({
    title: '',
    description: '',
    responsibleUserId: '',
    responsibleRole: '',
    systemId: '',
    inputs: '',
    outputs: '',
    slaHours: '',
    status: 'MAPEADA' as ProcessActivityStatus,
  });
  const [savingAct, setSavingAct] = useState(false);

  // Modal Criar/Editar Risco
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [editingRisk, setEditingRisk] = useState<ActivityRiskDto | null>(null);
  const [riskForm, setRiskForm] = useState({
    activityId: '',
    title: '',
    category: 'OPERACIONAL' as ActivityRiskCategory,
    cause: '',
    consequence: '',
    probability: 3,
    impact: 3,
    existingControls: '',
    mitigationPlan: '',
    ownerUserId: '',
    status: 'IDENTIFICADO' as ActivityRiskStatus,
  });
  const [savingRisk, setSavingRisk] = useState(false);

  // Filtros da aba Riscos
  const [riskFilterCell, setRiskFilterCell] = useState<{ p: number; i: number } | null>(null);
  const [riskFilterActivityId, setRiskFilterActivityId] = useState('');

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 4500);
  };

  const loadProcess = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<QualityProcessDetailDto>(`/quality-processes/${id}`);
      setProcess(data);
      setSipocDraft(data.sipoc || EMPTY_SIPOC);
      setSipocDirty(false);
      setFlowchartDraft(data.flowchart);
      setFlowchartDirty(false);
    } catch (err: any) {
      setError(err.message || 'Não foi possível carregar o processo.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProcess();
  }, [loadProcess]);

  useEffect(() => {
    Promise.all([
      apiFetch<DepartmentDto[]>('/catalog/departments'),
      apiFetch<SystemDto[]>('/catalog/systems'),
      apiFetch<SelectableUser[]>('/users/directory'),
    ])
      .then(([d, s, u]) => {
        setDepartments(d.filter((x) => x.isActive));
        setSystems(s.filter((x) => x.isActive));
        setUsers(u);
      })
      .catch(() => {});
  }, []);

  const nodeLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of flowchartDraft.nodes) map.set(n.id, n.label);
    return map;
  }, [flowchartDraft.nodes]);

  const handleSaveSipoc = async () => {
    if (!id) return;
    setSavingSipoc(true);
    setError(null);
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(`/quality-processes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sipoc: sipocDraft }),
      });
      setProcess(updated);
      setSipocDraft(updated.sipoc || EMPTY_SIPOC);
      setSipocDirty(false);
      flash('Visão macro (SIPOC) salva com sucesso.');
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar SIPOC.');
    } finally {
      setSavingSipoc(false);
    }
  };

  const handleGenerateFlowchartFromSipoc = async () => {
    if (!id) return;
    setGeneratingFlowFromSipoc(true);
    setError(null);
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${id}/generate-flowchart-from-sipoc`,
        {
          method: 'POST',
          body: JSON.stringify({ sipoc: sipocDraft }),
        },
      );
      setProcess(updated);
      setSipocDraft(updated.sipoc || EMPTY_SIPOC);
      setSipocDirty(false);
      setFlowchartDraft(updated.flowchart);
      setFlowchartDirty(false);
      setActiveTab('flowchart');
      flash('Esboço do fluxograma gerado a partir das macroetapas do SIPOC!');
    } catch (err: any) {
      setError(err.message || 'Falha ao gerar fluxograma a partir do SIPOC.');
    } finally {
      setGeneratingFlowFromSipoc(false);
    }
  };

  const handleSaveFlowchart = async () => {
    if (!id) return;
    setSavingFlow(true);
    setError(null);
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(`/quality-processes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ flowchart: flowchartDraft }),
      });
      setProcess(updated);
      setFlowchartDraft(updated.flowchart);
      setFlowchartDirty(false);
      flash('Fluxograma salvo com sucesso.');
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar fluxograma.');
    } finally {
      setSavingFlow(false);
    }
  };

  const handleGenerateActivities = async (nodeId?: string) => {
    if (!id) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{
        createdCount: number;
        updatedCount: number;
        process: QualityProcessDetailDto;
      }>(`/quality-processes/${id}/generate-activities`, {
        method: 'POST',
        body: JSON.stringify({
          nodeId,
          flowchart: flowchartDirty ? flowchartDraft : undefined,
        }),
      });
      setProcess(res.process);
      setFlowchartDraft(res.process.flowchart);
      setFlowchartDirty(false);

      if (res.createdCount > 0) {
        flash(
          `${res.createdCount} ${res.createdCount === 1 ? 'atividade gerada' : 'atividades geradas'} a partir do fluxograma!`,
        );
      } else if (res.updatedCount > 0) {
        flash(`${res.updatedCount} atividades sincronizadas com o fluxograma.`);
      } else {
        flash('Todas as etapas do fluxograma já possuem atividades geradas.');
      }

      if (!nodeId && res.createdCount > 0) {
        setActiveTab('activities');
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao gerar atividades.');
    } finally {
      setGenerating(false);
    }
  };

  const openEditProcess = () => {
    if (!process) return;
    setProcForm({
      name: process.name,
      objective: process.objective || '',
      departmentId: process.departmentId,
      ownerUserId: process.ownerUserId || '',
      version: process.version,
      status: process.status,
    });
    setEditProcOpen(true);
  };

  const handleSaveProcessMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(`/quality-processes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...procForm,
          ownerUserId: procForm.ownerUserId || null,
        }),
      });
      setProcess(updated);
      setEditProcOpen(false);
      flash('Dados do processo atualizados.');
    } catch (err: any) {
      setError(err.message || 'Falha ao atualizar processo.');
    }
  };

  const handleDeleteProcess = async () => {
    if (!id || !process) return;
    if (!window.confirm(`Excluir o processo "${process.name}" e todas as suas atividades/riscos?`)) {
      return;
    }
    try {
      await apiFetch(`/quality-processes/${id}`, { method: 'DELETE' });
      navigate('/quality/processes');
    } catch (err: any) {
      setError(err.message || 'Não foi possível excluir o processo.');
    }
  };

  const openActivityModal = (act?: ProcessActivityDto) => {
    if (act) {
      setEditingActivity(act);
      setActForm({
        title: act.title,
        description: act.description || '',
        responsibleUserId: act.responsibleUserId || '',
        responsibleRole: act.responsibleRole || '',
        systemId: act.systemId || '',
        inputs: act.inputs || '',
        outputs: act.outputs || '',
        slaHours: act.slaHours !== null ? String(act.slaHours) : '',
        status: act.status,
      });
    } else {
      setEditingActivity(null);
      setActForm({
        title: '',
        description: '',
        responsibleUserId: '',
        responsibleRole: '',
        systemId: '',
        inputs: '',
        outputs: '',
        slaHours: '',
        status: 'MAPEADA',
      });
    }
    setActModalOpen(true);
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingAct(true);
    setError(null);
    try {
      const payload = {
        ...actForm,
        responsibleUserId: actForm.responsibleUserId || null,
        systemId: actForm.systemId || null,
        slaHours: actForm.slaHours === '' ? null : Number(actForm.slaHours),
      };
      const updated = editingActivity
        ? await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${id}/activities/${editingActivity.id}`,
            { method: 'PATCH', body: JSON.stringify(payload) },
          )
        : await apiFetch<QualityProcessDetailDto>(`/quality-processes/${id}/activities`, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      setProcess(updated);
      setActModalOpen(false);
      flash(editingActivity ? 'Atividade atualizada.' : 'Atividade criada.');
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar atividade.');
    } finally {
      setSavingAct(false);
    }
  };

  const handleQuickActivityStatus = async (activityId: string, status: ProcessActivityStatus) => {
    if (!id) return;
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${id}/activities/${activityId}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
      );
      setProcess(updated);
    } catch (err: any) {
      setError(err.message || 'Falha ao alterar status da atividade.');
    }
  };

  const handleDeleteActivity = async (act: ProcessActivityDto) => {
    if (!id) return;
    if (!window.confirm(`Remover a atividade "${act.title}" e seus riscos vinculados?`)) return;
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${id}/activities/${act.id}`,
        { method: 'DELETE' },
      );
      setProcess(updated);
      flash('Atividade removida.');
    } catch (err: any) {
      setError(err.message || 'Falha ao remover atividade.');
    }
  };

  const openRiskModal = (opts: { activityId?: string; risk?: ActivityRiskDto }) => {
    if (opts.risk) {
      setEditingRisk(opts.risk);
      setRiskForm({
        activityId: opts.risk.activityId,
        title: opts.risk.title,
        category: opts.risk.category,
        cause: opts.risk.cause || '',
        consequence: opts.risk.consequence || '',
        probability: opts.risk.probability,
        impact: opts.risk.impact,
        existingControls: opts.risk.existingControls || '',
        mitigationPlan: opts.risk.mitigationPlan || '',
        ownerUserId: opts.risk.ownerUserId || '',
        status: opts.risk.status,
      });
    } else {
      setEditingRisk(null);
      setRiskForm({
        activityId: opts.activityId || process?.activities[0]?.id || '',
        title: '',
        category: 'OPERACIONAL',
        cause: '',
        consequence: '',
        probability: 3,
        impact: 3,
        existingControls: '',
        mitigationPlan: '',
        ownerUserId: user?.id || '',
        status: 'IDENTIFICADO',
      });
    }
    setRiskModalOpen(true);
  };

  const handleSaveRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !riskForm.activityId) return;
    setSavingRisk(true);
    setError(null);
    try {
      const payload = {
        ...riskForm,
        ownerUserId: riskForm.ownerUserId || null,
      };
      const updated = editingRisk
        ? await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${id}/risks/${editingRisk.id}`,
            { method: 'PATCH', body: JSON.stringify(payload) },
          )
        : await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${id}/activities/${riskForm.activityId}/risks`,
            { method: 'POST', body: JSON.stringify(payload) },
          );
      setProcess(updated);
      setRiskModalOpen(false);
      flash(editingRisk ? 'Risco atualizado.' : 'Risco mapeado com sucesso.');
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar risco.');
    } finally {
      setSavingRisk(false);
    }
  };

  const handleDeleteRisk = async (risk: ActivityRiskDto) => {
    if (!id) return;
    if (!window.confirm(`Excluir o risco "${risk.title}"?`)) return;
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${id}/risks/${risk.id}`,
        { method: 'DELETE' },
      );
      setProcess(updated);
      flash('Risco removido.');
    } catch (err: any) {
      setError(err.message || 'Falha ao remover risco.');
    }
  };

  const filteredRisks = useMemo(() => {
    if (!process) return [];
    return process.risks.filter((r) => {
      if (riskFilterActivityId && r.activityId !== riskFilterActivityId) return false;
      if (riskFilterCell && (r.probability !== riskFilterCell.p || r.impact !== riskFilterCell.i)) {
        return false;
      }
      return true;
    });
  }, [process, riskFilterActivityId, riskFilterCell]);

  const previewRisk = calcRiskLevel(riskForm.probability, riskForm.impact);

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-xs text-slate-500">
        Carregando mapeamento do processo...
      </div>
    );
  }

  if (!process) {
    return (
      <div className="surface-card p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-600">{error || 'Processo não encontrado.'}</p>
        <Link to="/quality/processes" className="text-xs text-indigo-600 hover:underline">
          Voltar para Mapeamento de Processos
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Processo */}
      <div className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <Link
              to="/quality/processes"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-emerald-600"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Mapeamento de Processos
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70">
                {process.code} • v{process.version}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                <Building2 className="w-3.5 h-3.5" />
                {process.departmentName}
              </span>
              <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {PROCESS_STATUS_LABELS[process.status]}
              </span>
              {process.highestRiskLevel && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold ${RISK_BADGE[process.highestRiskLevel]}`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Maior Risco: {NC_RISK_LABELS[process.highestRiskLevel]}
                </span>
              )}
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {process.name}
            </h1>
            {process.objective && (
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
                {process.objective}
              </p>
            )}
            {process.ownerUserName && (
              <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                Responsável: <strong className="text-slate-700 dark:text-slate-300">{process.ownerUserName}</strong>
              </div>
            )}
          </div>

          {canMutate && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openEditProcess}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar Dados
              </button>
              {(user?.role === 'ADMIN' || user?.role === 'GESTOR') && (
                <button
                  type="button"
                  onClick={handleDeleteProcess}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </button>
              )}
            </div>
          )}
        </div>

        {/* Navegação Sequencial das 6 Etapas do Mapeamento */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('sipoc')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'sipoc'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            1. SIPOC (Visão Macro)
            {sipocDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('flowchart')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'flowchart'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            2. Fluxograma ({flowchartDraft.nodes.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('activities')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'activities'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <ListChecks className="w-4 h-4" />
            3. Atividades ({process.activities.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('risks')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'risks'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            4. Mapa de Riscos ({process.risks.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('indicators')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'indicators'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            5. Indicadores ({process.indicators?.length || 0})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'documents'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            6. POPs & Documentos ({process.documents?.length || 0})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}

      {/* ABA 1: SIPOC (VISÃO MACRO) */}
      {activeTab === 'sipoc' && (
        <SipocEditor
          sipoc={sipocDraft}
          canEdit={canMutate}
          saving={savingSipoc}
          generatingFlow={generatingFlowFromSipoc}
          dirty={sipocDirty}
          hasExistingFlowchart={flowchartDraft.nodes.length > 0}
          onChange={(next) => {
            setSipocDraft(next);
            setSipocDirty(true);
          }}
          onSave={handleSaveSipoc}
          onGenerateFlowchart={handleGenerateFlowchartFromSipoc}
          onNextToFlowchart={() => setActiveTab('flowchart')}
        />
      )}

      {/* ABA 2: FLUXOGRAMA VISUAL */}
      {activeTab === 'flowchart' && (
        <FlowchartEditor
          flowchart={flowchartDraft}
          activities={process.activities}
          canEdit={canMutate}
          saving={savingFlow}
          generating={generating}
          dirty={flowchartDirty}
          onChange={(next) => {
            setFlowchartDraft(next);
            setFlowchartDirty(true);
          }}
          onSave={handleSaveFlowchart}
          onGenerateAllActivities={() => handleGenerateActivities()}
          onGenerateNodeActivity={(nodeId) => handleGenerateActivities(nodeId)}
          onOpenActivity={(actId) => {
            setHighlightedActivityId(actId);
            setActiveTab('activities');
          }}
        />
      )}

      {/* ABA 2: ATIVIDADES GERADAS & GERENCIAMENTO */}
      {activeTab === 'activities' && (
        <div className="space-y-4">
          <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Atividades do Processo
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Gerencie responsáveis, entradas/saídas, status e mapeie riscos diretamente em cada atividade.
              </p>
            </div>
            {canMutate && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerateActivities()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 text-xs font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Sincronizar do Fluxograma
                </button>
                <button
                  type="button"
                  onClick={() => openActivityModal()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nova Atividade
                </button>
              </div>
            )}
          </div>

          {process.activities.length === 0 ? (
            <div className="surface-card p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Nenhuma atividade gerada ainda
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Clique em <strong>Sincronizar do Fluxograma</strong> para transformar automaticamente todas as etapas do fluxograma em atividades gerenciáveis.
              </p>
              {canMutate && (
                <button
                  type="button"
                  onClick={() => handleGenerateActivities()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Sparkles className="w-4 h-4" />
                  Gerar Atividades a partir do Fluxograma
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {process.activities.map((act, idx) => {
                const isHighlighted = highlightedActivityId === act.id;
                const linkedNodeLabel = act.flowchartNodeId
                  ? nodeLabelById.get(act.flowchartNodeId)
                  : null;

                return (
                  <div
                    key={act.id}
                    className={`surface-card p-4 space-y-3 transition-all ${
                      isHighlighted ? 'ring-2 ring-emerald-500' : ''
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {act.title}
                          </h3>
                          {linkedNodeLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                              <Workflow className="w-3 h-3" />
                              Etapa: {linkedNodeLabel}
                            </span>
                          )}
                        </div>

                        {act.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {act.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                          {act.responsibleUserName && (
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3.5 h-3.5" />
                              {act.responsibleUserName}
                            </span>
                          )}
                          {act.responsibleRole && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                              Função: {act.responsibleRole}
                            </span>
                          )}
                          {act.systemName && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                              Sistema: {act.systemName}
                            </span>
                          )}
                          {act.slaHours !== null && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              SLA: {act.slaHours}h
                            </span>
                          )}
                        </div>

                        {(act.inputs || act.outputs) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                            {act.inputs && (
                              <div className="rounded-lg bg-slate-50/90 dark:bg-slate-950/60 px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  Entradas:{' '}
                                </span>
                                <span className="text-slate-600 dark:text-slate-400">{act.inputs}</span>
                              </div>
                            )}
                            {act.outputs && (
                              <div className="rounded-lg bg-slate-50/90 dark:bg-slate-950/60 px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  Saídas:{' '}
                                </span>
                                <span className="text-slate-600 dark:text-slate-400">{act.outputs}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Ações da Atividade */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          disabled={!canMutate}
                          value={act.status}
                          onChange={(e) =>
                            handleQuickActivityStatus(
                              act.id,
                              e.target.value as ProcessActivityStatus,
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-transparent cursor-pointer ${ACTIVITY_STATUS_BADGE[act.status]}`}
                        >
                          {PROCESS_ACTIVITY_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {PROCESS_ACTIVITY_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>

                        {canMutate && (
                          <>
                            <button
                              type="button"
                              onClick={() => openRiskModal({ activityId: act.id })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 text-xs font-semibold"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              + Risco
                            </button>
                            <button
                              type="button"
                              onClick={() => openActivityModal(act)}
                              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                              title="Editar atividade"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteActivity(act)}
                              className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Remover atividade"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Riscos já mapeados nesta atividade */}
                    {act.risks.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-800/80 space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Riscos mapeados nesta atividade ({act.risks.length}):
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {act.risks.map((rk) => (
                            <div
                              key={rk.id}
                              onClick={() => canMutate && openRiskModal({ risk: rk })}
                              className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 ${
                                canMutate ? 'cursor-pointer hover:border-amber-400' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {rk.title}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {ACTIVITY_RISK_CATEGORY_LABELS[rk.category]} • P{rk.probability}×I{rk.impact} ={' '}
                                  <strong>{rk.riskScore}</strong>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${RISK_BADGE[rk.riskLevel]}`}
                              >
                                {NC_RISK_LABELS[rk.riskLevel]}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: MAPA E MATRIZ 5x5 DE RISCOS */}
      {activeTab === 'risks' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-[400px_1fr] gap-4 items-start">
            {/* Matriz 5x5 Interativa */}
            <div className="surface-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Matriz de Riscos (5×5)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Probabilidade (linhas) × Impacto (colunas). Clique na célula para filtrar.
                  </p>
                </div>
                {riskFilterCell && (
                  <button
                    type="button"
                    onClick={() => setRiskFilterCell(null)}
                    className="text-[11px] text-indigo-600 hover:underline font-medium"
                  >
                    Limpar filtro
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <div className="grid grid-cols-[44px_repeat(5,1fr)] gap-1.5 text-center text-[11px]">
                  <div className="text-[10px] font-semibold text-slate-400 flex items-end justify-center pb-1">
                    P \ I
                  </div>
                  {[1, 2, 3, 4, 5].map((imp) => (
                    <div key={imp} className="font-bold text-slate-600 dark:text-slate-300 pb-1">
                      I{imp}
                    </div>
                  ))}

                  {[5, 4, 3, 2, 1].map((prob) => (
                    <React.Fragment key={prob}>
                      <div className="font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center">
                        P{prob}
                      </div>
                      {[1, 2, 3, 4, 5].map((imp) => {
                        const score = prob * imp;
                        const count = process.risks.filter(
                          (r) => r.probability === prob && r.impact === imp,
                        ).length;
                        const selected =
                          riskFilterCell?.p === prob && riskFilterCell?.i === imp;
                        return (
                          <button
                            key={`${prob}-${imp}`}
                            type="button"
                            onClick={() =>
                              setRiskFilterCell(selected ? null : { p: prob, i: imp })
                            }
                            className={`h-11 rounded-lg border flex flex-col items-center justify-center transition-all ${matrixCellStyle(
                              score,
                            )} ${selected ? 'ring-2 ring-indigo-600 scale-105 font-bold' : ''}`}
                            title={`Probabilidade ${prob} × Impacto ${imp} = Score ${score} (${count} riscos)`}
                          >
                            <span className="text-xs font-bold leading-none">
                              {count > 0 ? count : '·'}
                            </span>
                            <span className="text-[9px] opacity-70 mt-0.5">{score}</span>
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[10px]">
                <span className={`px-2 py-0.5 rounded-full font-semibold ${RISK_BADGE.BAIXO}`}>
                  1–4 Baixo
                </span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${RISK_BADGE.MODERADO}`}>
                  5–9 Moderado
                </span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${RISK_BADGE.ALTO}`}>
                  10–15 Alto
                </span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${RISK_BADGE.CRITICO}`}>
                  16–25 Crítico
                </span>
              </div>
            </div>

            {/* Lista de Riscos Mapeados */}
            <div className="space-y-3">
              <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                <select
                  value={riskFilterActivityId}
                  onChange={(e) => setRiskFilterActivityId(e.target.value)}
                  className="px-3 py-2 text-xs input-clean min-w-[220px]"
                >
                  <option value="">Todas as atividades ({process.risks.length} riscos)</option>
                  {process.activities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.risks.length})
                    </option>
                  ))}
                </select>

                {canMutate && (
                  <button
                    type="button"
                    disabled={process.activities.length === 0}
                    onClick={() => openRiskModal({ activityId: riskFilterActivityId || undefined })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Mapear Novo Risco
                  </button>
                )}
              </div>

              {process.activities.length === 0 ? (
                <div className="surface-card p-8 text-center text-xs text-slate-500">
                  Gere ao menos uma atividade na aba <strong>Fluxograma</strong> ou{' '}
                  <strong>Atividades</strong> para mapear riscos.
                </div>
              ) : filteredRisks.length === 0 ? (
                <div className="surface-card p-8 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nenhum risco encontrado para o filtro atual.
                  </p>
                  {canMutate && !riskFilterCell && (
                    <button
                      type="button"
                      onClick={() => openRiskModal({})}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Mapear Primeiro Risco
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredRisks.map((rk) => (
                    <div key={rk.id} className="surface-card p-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${RISK_BADGE[rk.riskLevel]}`}
                            >
                              {NC_RISK_LABELS[rk.riskLevel]} (Score {rk.riskScore})
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {ACTIVITY_RISK_CATEGORY_LABELS[rk.category]}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${RISK_STATUS_BADGE[rk.status]}`}
                            >
                              {ACTIVITY_RISK_STATUS_LABELS[rk.status]}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {rk.title}
                          </h3>
                          <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                            Atividade: {rk.activityTitle}
                          </div>
                        </div>

                        {canMutate && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openRiskModal({ risk: rk })}
                              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                              title="Editar risco"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRisk(rk)}
                              className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Excluir risco"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {rk.cause && (
                          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 p-2.5 border border-slate-200/70 dark:border-slate-800">
                            <div className="text-[10px] font-bold uppercase text-slate-400">Causa</div>
                            <div className="text-slate-700 dark:text-slate-300 mt-0.5">{rk.cause}</div>
                          </div>
                        )}
                        {rk.consequence && (
                          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 p-2.5 border border-slate-200/70 dark:border-slate-800">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Consequência
                            </div>
                            <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                              {rk.consequence}
                            </div>
                          </div>
                        )}
                        {rk.existingControls && (
                          <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 border border-emerald-200/70 dark:border-emerald-800/60">
                            <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                              Controles Existentes
                            </div>
                            <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                              {rk.existingControls}
                            </div>
                          </div>
                        )}
                        {rk.mitigationPlan && (
                          <div className="rounded-xl bg-amber-50/60 dark:bg-amber-950/30 p-2.5 border border-amber-200/70 dark:border-amber-800/60">
                            <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                              Plano de Mitigação
                            </div>
                            <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                              {rk.mitigationPlan}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                        <span>
                          Probabilidade: <strong>{RISK_PROBABILITY_LABELS[rk.probability]}</strong> • Impacto:{' '}
                          <strong>{RISK_IMPACT_LABELS[rk.impact]}</strong>
                        </span>
                        {rk.ownerUserName && <span>Responsável: {rk.ownerUserName}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 5: INDICADORES DO PROCESSO */}
      {activeTab === 'indicators' && (
        <ProcessIndicatorsTab
          processId={process.id}
          indicators={process.indicators || []}
          users={users}
          canEdit={canMutate}
          onProcessUpdated={(updated, msg) => {
            setProcess(updated);
            setError(null);
            flash(msg);
          }}
          onError={(msg) => setError(msg)}
        />
      )}

      {/* ABA 6: POPs & DOCUMENTOS */}
      {activeTab === 'documents' && (
        <ProcessDocumentsTab
          processId={process.id}
          documents={process.documents || []}
          canEdit={canMutate}
          onProcessUpdated={(updated, msg) => {
            setProcess(updated);
            setError(null);
            flash(msg);
          }}
          onError={(msg) => setError(msg)}
        />
      )}

      {/* MODAL EDITAR PROCESSO */}
      {editProcOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Editar Dados do Processo
              </h3>
              <button
                type="button"
                onClick={() => setEditProcOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProcessMeta} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Nome *</label>
                <input
                  type="text"
                  required
                  value={procForm.name}
                  onChange={(e) => setProcForm({ ...procForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Setor *</label>
                  <select
                    required
                    value={procForm.departmentId}
                    onChange={(e) => setProcForm({ ...procForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Versão</label>
                  <input
                    type="text"
                    value={procForm.version}
                    onChange={(e) => setProcForm({ ...procForm, version: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={procForm.status}
                    onChange={(e) =>
                      setProcForm({ ...procForm, status: e.target.value as ProcessStatus })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PROCESS_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Responsável</label>
                  <SearchableUserSelect
                    users={users}
                    value={procForm.ownerUserId}
                    onChange={(uid) => setProcForm({ ...procForm, ownerUserId: uid })}
                    emptyLabel="Sem responsável"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Objetivo</label>
                <textarea
                  rows={3}
                  value={procForm.objective}
                  onChange={(e) => setProcForm({ ...procForm, objective: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditProcOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CRIAR / EDITAR ATIVIDADE */}
      {actModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingActivity ? 'Gerenciar Atividade' : 'Nova Atividade do Processo'}
              </h3>
              <button
                type="button"
                onClick={() => setActModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveActivity} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Título da Atividade *</label>
                <input
                  type="text"
                  required
                  value={actForm.title}
                  onChange={(e) => setActForm({ ...actForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Descrição / Como Executar</label>
                <textarea
                  rows={3}
                  value={actForm.description}
                  onChange={(e) => setActForm({ ...actForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Responsável</label>
                  <SearchableUserSelect
                    users={users}
                    value={actForm.responsibleUserId}
                    onChange={(uid) => setActForm({ ...actForm, responsibleUserId: uid })}
                    emptyLabel="Não definido"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Cargo / Função</label>
                  <input
                    type="text"
                    value={actForm.responsibleRole}
                    onChange={(e) => setActForm({ ...actForm, responsibleRole: e.target.value })}
                    placeholder="Ex.: Analista de Autorização"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={actForm.status}
                    onChange={(e) =>
                      setActForm({ ...actForm, status: e.target.value as ProcessActivityStatus })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_ACTIVITY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PROCESS_ACTIVITY_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sistema</label>
                  <select
                    value={actForm.systemId}
                    onChange={(e) => setActForm({ ...actForm, systemId: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    <option value="">Nenhum</option>
                    {systems.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">SLA (horas)</label>
                  <input
                    type="number"
                    min={0}
                    value={actForm.slaHours}
                    onChange={(e) => setActForm({ ...actForm, slaHours: e.target.value })}
                    placeholder="Ex.: 24"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Entradas (Insumos)</label>
                  <input
                    type="text"
                    value={actForm.inputs}
                    onChange={(e) => setActForm({ ...actForm, inputs: e.target.value })}
                    placeholder="Ex.: Pedido médico, guia"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Saídas (Entregáveis)</label>
                  <input
                    type="text"
                    value={actForm.outputs}
                    onChange={(e) => setActForm({ ...actForm, outputs: e.target.value })}
                    placeholder="Ex.: Senha autorizada"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAct}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingAct ? 'Salvando...' : 'Salvar Atividade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MAPEAR / EDITAR RISCO */}
      {riskModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingRisk ? 'Editar Risco da Atividade' : 'Mapear Risco da Atividade'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Avalie probabilidade × impacto e defina controles/mitigação.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRiskModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRisk} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Atividade Vinculada *</label>
                <select
                  required
                  value={riskForm.activityId}
                  onChange={(e) => setRiskForm({ ...riskForm, activityId: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                >
                  <option value="">Selecione a atividade...</option>
                  {process.activities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Descrição do Risco *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={riskForm.title}
                  onChange={(e) => setRiskForm({ ...riskForm, title: e.target.value })}
                  placeholder="Ex.: Envio de guia sem anexo de registro ANVISA gerando glosa"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Categoria</label>
                  <select
                    value={riskForm.category}
                    onChange={(e) =>
                      setRiskForm({
                        ...riskForm,
                        category: e.target.value as ActivityRiskCategory,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {ACTIVITY_RISK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {ACTIVITY_RISK_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status do Risco</label>
                  <select
                    value={riskForm.status}
                    onChange={(e) =>
                      setRiskForm({
                        ...riskForm,
                        status: e.target.value as ActivityRiskStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {ACTIVITY_RISK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {ACTIVITY_RISK_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Avaliação Probabilidade x Impacto com preview instantâneo */}
              <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Classificação de Severidade
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${RISK_BADGE[previewRisk.level]}`}
                  >
                    Score {previewRisk.score} • {NC_RISK_LABELS[previewRisk.level]}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Probabilidade (1–5)</label>
                    <select
                      value={riskForm.probability}
                      onChange={(e) =>
                        setRiskForm({ ...riskForm, probability: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {RISK_PROBABILITY_LABELS[n]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Impacto (1–5)</label>
                    <select
                      value={riskForm.impact}
                      onChange={(e) =>
                        setRiskForm({ ...riskForm, impact: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {RISK_IMPACT_LABELS[n]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Causa Potencial</label>
                  <textarea
                    rows={2}
                    value={riskForm.cause}
                    onChange={(e) => setRiskForm({ ...riskForm, cause: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Consequência / Efeito</label>
                  <textarea
                    rows={2}
                    value={riskForm.consequence}
                    onChange={(e) => setRiskForm({ ...riskForm, consequence: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Controles Existentes</label>
                <textarea
                  rows={2}
                  value={riskForm.existingControls}
                  onChange={(e) =>
                    setRiskForm({ ...riskForm, existingControls: e.target.value })
                  }
                  placeholder="Barreiras ou conferências já aplicadas hoje..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Plano de Mitigação / Ação Preventiva</label>
                <textarea
                  rows={2}
                  value={riskForm.mitigationPlan}
                  onChange={(e) =>
                    setRiskForm({ ...riskForm, mitigationPlan: e.target.value })
                  }
                  placeholder="Ações para reduzir probabilidade ou impacto..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Responsável pelo Controle</label>
                <SearchableUserSelect
                  users={users}
                  value={riskForm.ownerUserId}
                  onChange={(uid) => setRiskForm({ ...riskForm, ownerUserId: uid })}
                  emptyLabel="Sem responsável definido"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRiskModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRisk}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingRisk ? 'Salvando...' : 'Salvar Risco'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
