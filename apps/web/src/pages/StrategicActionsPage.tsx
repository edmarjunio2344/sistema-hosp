import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Columns3,
  Compass,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  Filter,
  History,
  LayoutList,
  ListChecks,
  MapPin,
  MessageSquarePlus,
  Plus,
  Search,
  Send,
  Target,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  BSC_PERSPECTIVE_LABELS,
  BscPerspective,
  DEMAND_PRIORITIES,
  DemandPriority,
  DepartmentDto,
  PRIORITY_LABELS,
  STRATEGIC_ACTION_EVENT_LABELS,
  STRATEGIC_ACTION_ORIGIN_LABELS,
  STRATEGIC_ACTION_ORIGINS,
  STRATEGIC_ACTION_STATUS_LABELS,
  STRATEGIC_ACTION_STATUSES,
  StrategicActionEventType,
  StrategicActionOrigin,
  StrategicActionPlanDto,
  StrategicActionStatus,
  StrategicObjectiveDto,
  StrategicPlanDetailDto,
  StrategicPlanSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr, PRIORITY_BADGE_CLASSES } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

type ViewMode = 'list' | 'kanban';

const ACTION_STATUS_BADGE: Record<StrategicActionStatus, string> = {
  PENDENTE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ATRASADA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  CANCELADA: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

const EVENT_STYLE: Record<StrategicActionEventType, { badge: string; dot: string }> = {
  CRIACAO: {
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  CHECKIN: {
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
  STATUS_ALTERADO: {
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
  PROGRESSO_ALTERADO: {
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
    dot: 'bg-indigo-500',
  },
  EDICAO: {
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
};

const BSC_PILL: Record<BscPerspective, string> = {
  FINANCEIRA:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  CLIENTES:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  PROCESSOS_INTERNOS:
    'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  APRENDIZADO_CRESCIMENTO:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
};

const KANBAN_COLUMNS: Array<{
  status: StrategicActionStatus;
  title: string;
  headerBg: string;
  border: string;
}> = [
  {
    status: 'PENDENTE',
    title: 'Pendente',
    headerBg: 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200',
    border: 'border-slate-200 dark:border-slate-800',
  },
  {
    status: 'EM_ANDAMENTO',
    title: 'Em Andamento',
    headerBg: 'bg-sky-50/90 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300',
    border: 'border-sky-200/80 dark:border-sky-800/60',
  },
  {
    status: 'ATRASADA',
    title: 'Atrasada / Atenção',
    headerBg: 'bg-rose-50/90 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300',
    border: 'border-rose-200/80 dark:border-rose-800/60',
  },
  {
    status: 'CONCLUIDA',
    title: 'Concluída',
    headerBg: 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300',
    border: 'border-emerald-200/80 dark:border-emerald-800/60',
  },
];

function isOverdue(action: StrategicActionPlanDto): boolean {
  if (action.status === 'CONCLUIDA' || action.status === 'CANCELADA') return false;
  if (action.status === 'ATRASADA') return true;
  if (!action.dueDate) return false;
  return new Date(action.dueDate).getTime() < Date.now();
}

function isDueSoon(action: StrategicActionPlanDto): boolean {
  if (action.status === 'CONCLUIDA' || action.status === 'CANCELADA') return false;
  if (!action.dueDate) return false;
  const diffMs = new Date(action.dueDate).getTime() - Date.now();
  return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
}

function toDateInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const StrategicActionsPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canEdit = user?.role !== 'AUDITOR';

  const [actions, setActions] = useState<StrategicActionPlanDto[]>([]);
  const [plans, setPlans] = useState<StrategicPlanSummaryDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modo de visualização
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  // Filtros
  const [searchQ, setSearchQ] = useState('');
  const [filterPlanId, setFilterPlanId] = useState('');
  const [filterOrigin, setFilterOrigin] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterResponsible, setFilterResponsible] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Modal Criar / Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [planObjectives, setPlanObjectives] = useState<StrategicObjectiveDto[]>([]);
  const [loadingObjectives, setLoadingObjectives] = useState(false);
  const [form, setForm] = useState({
    originType: 'PLANEJAMENTO_ESTRATEGICO' as StrategicActionOrigin,
    priority: 'MEDIA' as DemandPriority,
    planId: '',
    objectiveId: '',
    title: '',
    whyReason: '',
    whereLocation: '',
    howMethod: '',
    responsibleUserId: '',
    departmentId: '',
    startDate: '',
    dueDate: '',
    estimatedCost: '',
    status: 'PENDENTE' as StrategicActionStatus,
    progressPercent: 0,
    evidenceNotes: '',
  });

  // Drawer de Monitoramento & Check-in
  const [monitorAction, setMonitorAction] = useState<StrategicActionPlanDto | null>(null);
  const [loadingMonitor, setLoadingMonitor] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'CHECKIN' | 'STATUS' | 'EDICAO'>('ALL');
  const [checkinForm, setCheckinForm] = useState({
    updateText: '',
    newStatus: 'EM_ANDAMENTO' as StrategicActionStatus,
    newProgress: 0,
  });
  const [savingCheckin, setSavingCheckin] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [actionsData, plansData, deptsData, usersData] = await Promise.all([
        apiFetch<StrategicActionPlanDto[]>('/strategic-actions'),
        apiFetch<StrategicPlanSummaryDto[]>('/strategic-plans').catch(() => []),
        apiFetch<DepartmentDto[]>('/catalog/departments').catch(() => []),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => []),
      ]);
      setActions(Array.isArray(actionsData) ? actionsData : []);
      setPlans(Array.isArray(plansData) ? plansData : []);
      setDepartments(Array.isArray(deptsData) ? deptsData.filter((d) => d.isActive) : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar os planos de ação.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Carrega objetivos BSC ao selecionar um planejamento no modal
  const fetchObjectivesForPlan = useCallback(async (planId: string) => {
    if (!planId) {
      setPlanObjectives([]);
      return;
    }
    setLoadingObjectives(true);
    try {
      const detail = await apiFetch<StrategicPlanDetailDto>(`/strategic-plans/${planId}`);
      setPlanObjectives(detail.objectives || []);
    } catch {
      setPlanObjectives([]);
    } finally {
      setLoadingObjectives(false);
    }
  }, []);

  // KPIs
  const kpis = useMemo(() => {
    const active = actions.filter((a) => a.status !== 'CANCELADA');
    const total = actions.length;
    const inProgress = actions.filter((a) => a.status === 'EM_ANDAMENTO').length;
    const completed = actions.filter((a) => a.status === 'CONCLUIDA').length;
    const overdue = actions.filter((a) => isOverdue(a)).length;
    const dueSoon = actions.filter((a) => isDueSoon(a)).length;
    const avgProgress =
      active.length > 0
        ? Math.round(active.reduce((acc, a) => acc + a.progressPercent, 0) / active.length)
        : 0;
    const completionRate = active.length > 0 ? Math.round((completed / active.length) * 100) : 0;

    return { total, inProgress, completed, overdue, dueSoon, avgProgress, completionRate };
  }, [actions]);

  // Filtragem local instantânea
  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return actions.filter((a) => {
      if (filterPlanId === '__NONE__' && a.planId !== null) return false;
      if (filterPlanId && filterPlanId !== '__NONE__' && a.planId !== filterPlanId) return false;
      if (filterOrigin && a.originType !== filterOrigin) return false;
      if (filterStatus && a.status !== filterStatus) return false;
      if (filterPriority && a.priority !== filterPriority) return false;
      if (filterDept && a.departmentId !== filterDept) return false;
      if (filterResponsible && a.responsibleUserId !== filterResponsible) return false;
      if (overdueOnly && !isOverdue(a)) return false;
      if (q) {
        const hay = `${a.code || ''} ${a.title} ${a.howMethod || ''} ${a.whyReason || ''} ${a.whereLocation || ''} ${a.planTitle || ''} ${a.objectiveTitle || ''} ${a.responsibleUserName || ''} ${a.departmentName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    actions,
    searchQ,
    filterPlanId,
    filterOrigin,
    filterStatus,
    filterPriority,
    filterDept,
    filterResponsible,
    overdueOnly,
  ]);

  const hasActiveFilters = Boolean(
    searchQ ||
      filterPlanId ||
      filterOrigin ||
      filterStatus ||
      filterPriority ||
      filterDept ||
      filterResponsible ||
      overdueOnly,
  );

  const clearFilters = () => {
    setSearchQ('');
    setFilterPlanId('');
    setFilterOrigin('');
    setFilterStatus('');
    setFilterPriority('');
    setFilterDept('');
    setFilterResponsible('');
    setOverdueOnly(false);
  };

  // ==================== MODAL CRIAR / EDITAR ====================
  const openCreateModal = () => {
    setEditingId(null);
    setPlanObjectives([]);
    setForm({
      originType: plans.length > 0 ? 'PLANEJAMENTO_ESTRATEGICO' : 'MELHORIA_CONTINUA',
      priority: 'MEDIA',
      planId: '',
      objectiveId: '',
      title: '',
      whyReason: '',
      whereLocation: '',
      howMethod: '',
      responsibleUserId: '',
      departmentId: '',
      startDate: new Date().toISOString().slice(0, 10),
      dueDate: '',
      estimatedCost: '',
      status: 'PENDENTE',
      progressPercent: 0,
      evidenceNotes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (action: StrategicActionPlanDto) => {
    setEditingId(action.id);
    setForm({
      originType: action.originType || 'PLANEJAMENTO_ESTRATEGICO',
      priority: action.priority || 'MEDIA',
      planId: action.planId || '',
      objectiveId: action.objectiveId || '',
      title: action.title,
      whyReason: action.whyReason || '',
      whereLocation: action.whereLocation || '',
      howMethod: action.howMethod || '',
      responsibleUserId: action.responsibleUserId || '',
      departmentId: action.departmentId || '',
      startDate: toDateInput(action.startDate),
      dueDate: toDateInput(action.dueDate),
      estimatedCost: action.estimatedCost || '',
      status: action.status,
      progressPercent: action.progressPercent,
      evidenceNotes: action.evidenceNotes || '',
    });
    if (action.planId) {
      fetchObjectivesForPlan(action.planId);
    } else {
      setPlanObjectives([]);
    }
    setModalOpen(true);
  };

  const handlePlanChangeInForm = (planId: string) => {
    setForm((prev) => ({
      ...prev,
      planId,
      objectiveId: '',
      originType: planId ? 'PLANEJAMENTO_ESTRATEGICO' : prev.originType,
    }));
    fetchObjectivesForPlan(planId);
  };

  const handleSaveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        originType: form.originType,
        priority: form.priority,
        planId: form.planId || null,
        objectiveId: form.objectiveId || null,
        title: form.title.trim(),
        whyReason: form.whyReason.trim() || null,
        whereLocation: form.whereLocation.trim() || null,
        howMethod: form.howMethod.trim() || null,
        responsibleUserId: form.responsibleUserId || null,
        departmentId: form.departmentId || null,
        startDate: form.startDate || null,
        dueDate: form.dueDate || null,
        estimatedCost: form.estimatedCost.trim() || null,
        status: form.status,
        progressPercent: Number(form.progressPercent) || 0,
        evidenceNotes: form.evidenceNotes.trim() || null,
      };

      const saved = editingId
        ? await apiFetch<StrategicActionPlanDto>(`/strategic-actions/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch<StrategicActionPlanDto>('/strategic-actions', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setModalOpen(false);
      if (monitorAction && monitorAction.id === saved.id) {
        setMonitorAction(saved);
      }
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar plano de ação.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (actionId: string, nextStatus: StrategicActionStatus) => {
    setError(null);
    try {
      const updated = await apiFetch<StrategicActionPlanDto>(`/strategic-actions/${actionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'CONCLUIDA' ? { progressPercent: 100 } : {}),
        }),
      });
      setActions((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
      if (monitorAction && monitorAction.id === updated.id) {
        setMonitorAction(updated);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar status do plano de ação.');
    }
  };

  const handleDeleteAction = async (actionId: string) => {
    if (!window.confirm('Excluir este plano de ação e todo o seu histórico de acompanhamento?')) {
      return;
    }
    setError(null);
    try {
      await apiFetch(`/strategic-actions/${actionId}`, { method: 'DELETE' });
      setActions((prev) => prev.filter((a) => a.id !== actionId));
      if (monitorAction?.id === actionId) {
        setMonitorAction(null);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir plano de ação.');
    }
  };

  // ==================== MONITORAMENTO / CHECK-IN ====================
  const openMonitorDrawer = useCallback(async (actionId: string) => {
    setLoadingMonitor(true);
    setHistoryFilter('ALL');
    setError(null);
    try {
      const detail = await apiFetch<StrategicActionPlanDto>(`/strategic-actions/${actionId}`);
      setMonitorAction(detail);
      setCheckinForm({
        updateText: '',
        newStatus: detail.status,
        newProgress: detail.progressPercent,
      });
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar detalhes do plano de ação.');
    } finally {
      setLoadingMonitor(false);
    }
  }, []);

  const closeMonitorDrawer = useCallback(() => {
    setMonitorAction(null);
    if (searchParams.has('monitor')) {
      const next = new URLSearchParams(searchParams);
      next.delete('monitor');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const targetId = searchParams.get('monitor');
    if (targetId && monitorAction?.id !== targetId) {
      openMonitorDrawer(targetId);
    }
  }, [searchParams, monitorAction?.id, openMonitorDrawer]);

  const handleAddCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monitorAction || !checkinForm.updateText.trim()) return;
    setSavingCheckin(true);
    setError(null);
    try {
      const updated = await apiFetch<StrategicActionPlanDto>(
        `/strategic-actions/${monitorAction.id}/updates`,
        {
          method: 'POST',
          body: JSON.stringify({
            updateText: checkinForm.updateText.trim(),
            newStatus: checkinForm.newStatus,
            newProgress: Number(checkinForm.newProgress) || 0,
          }),
        },
      );
      setMonitorAction(updated);
      setCheckinForm({
        updateText: '',
        newStatus: updated.status,
        newProgress: updated.progressPercent,
      });
      setActions((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
    } catch (err: any) {
      setError(err.message || 'Erro ao registrar acompanhamento.');
    } finally {
      setSavingCheckin(false);
    }
  };

  // ==================== EXPORTAÇÃO CSV ====================
  const handleExportCsv = () => {
    const header = [
      'Código',
      'Ação (O quê)',
      'Origem',
      'Prioridade',
      'Status',
      'Progresso (%)',
      'Planejamento',
      'Objetivo BSC',
      'Perspectiva BSC',
      'Responsável',
      'Setor',
      'Início',
      'Prazo',
      'Custo Estimado',
      'Onde',
      'Como',
      'Por quê',
      'Evidências',
    ];
    const rows = filtered.map((a) => [
      a.code || '',
      a.title,
      STRATEGIC_ACTION_ORIGIN_LABELS[a.originType] || a.originType,
      PRIORITY_LABELS[a.priority] || a.priority,
      STRATEGIC_ACTION_STATUS_LABELS[a.status] || a.status,
      a.progressPercent,
      a.planTitle ? `${a.planCode || ''} ${a.planTitle}`.trim() : 'Avulso',
      a.objectiveTitle ? `${a.objectiveCode || ''} ${a.objectiveTitle}`.trim() : '',
      a.bscPerspective ? BSC_PERSPECTIVE_LABELS[a.bscPerspective] : '',
      a.responsibleUserName || '',
      a.departmentName || '',
      a.startDate ? formatDateBr(a.startDate) : '',
      a.dueDate ? formatDateBr(a.dueDate) : '',
      a.estimatedCost || '',
      a.whereLocation || '',
      a.howMethod || '',
      a.whyReason || '',
      a.evidenceNotes || '',
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map(escapeCsvCell).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `planos-de-acao-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="surface-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
            <ListChecks className="w-3.5 h-3.5" />
            Planejamento Estratégico • Central de Execução
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Gestão de Planos de Ação
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Crie, acompanhe e monitore todos os planos de ação (5W2H) — tanto os vinculados aos
            Objetivos BSC dos planejamentos estratégicos quanto ações avulsas e setoriais — com
            check-ins de evolução e quadro Kanban.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 text-white text-xs font-semibold shadow-sm shadow-violet-600/20"
            >
              <Plus className="w-4 h-4" />
              Novo Plano de Ação
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIs de Monitoramento */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="surface-card p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Total de Planos</span>
            <ListChecks className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {kpis.total}
          </div>
        </div>

        <div className="surface-card p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Em Andamento</span>
            <Activity className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {kpis.inProgress}
          </div>
        </div>

        <div className="surface-card p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Concluídos</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {kpis.completed}
            </span>
            <span className="text-[11px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
              ({kpis.completionRate}%)
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOverdueOnly((v) => !v)}
          className={`surface-card p-3.5 text-left transition-all ${
            overdueOnly
              ? 'ring-2 ring-rose-500 border-rose-300 dark:border-rose-700'
              : 'hover:border-rose-300 dark:hover:border-rose-800'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Em Atraso</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">
              {kpis.overdue}
            </span>
            <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
              {overdueOnly ? 'Filtro ativo' : 'Filtrar'}
            </span>
          </div>
        </button>

        <div className="surface-card p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Vencem em 7 dias</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {kpis.dueSoon}
          </div>
        </div>

        <div className="surface-card p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Progresso Médio</span>
            <Target className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-violet-700 dark:text-violet-300">
            {kpis.avgProgress}%
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-emerald-500"
              style={{ width: `${kpis.avgProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Barra de Filtros & Alternador de Visão */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Buscar por código, título, método, planejamento, objetivo ou responsável..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                Lista
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'kanban'
                    ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                Kanban
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <X className="w-3.5 h-3.5" />
                Limpar
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <select
            value={filterPlanId}
            onChange={(e) => setFilterPlanId(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todos os planejamentos</option>
            <option value="__NONE__">Somente avulsos (sem plano)</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.title}
              </option>
            ))}
          </select>

          <select
            value={filterOrigin}
            onChange={(e) => setFilterOrigin(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todas as origens</option>
            {STRATEGIC_ACTION_ORIGINS.map((o) => (
              <option key={o} value={o}>
                {STRATEGIC_ACTION_ORIGIN_LABELS[o]}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todos os status</option>
            {STRATEGIC_ACTION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STRATEGIC_ACTION_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todas as prioridades</option>
            {DEMAND_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>

          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todos os setores</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={filterResponsible}
            onChange={(e) => setFilterResponsible(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          >
            <option value="">Todos os responsáveis</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Conteúdo Principal */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando planos de ação...
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-300 flex items-center justify-center mx-auto">
            <Filter className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nenhum plano de ação encontrado
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Tente ajustar ou limpar os filtros selecionados.'
                : 'Crie o primeiro plano de ação estratégico ou setorial para iniciar o monitoramento.'}
            </p>
          </div>
          {canEdit && !hasActiveFilters && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Criar Primeiro Plano de Ação
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        /* ==================== VISÃO LISTA ==================== */
        <div className="space-y-3">
          {filtered.map((act) => {
            const overdue = isOverdue(act);
            const dueSoon = !overdue && isDueSoon(act);
            return (
              <div
                key={act.id}
                className={`surface-card p-4 sm:p-5 space-y-3 border transition-all ${
                  overdue
                    ? 'border-rose-300 dark:border-rose-800/80'
                    : dueSoon
                      ? 'border-amber-300/80 dark:border-amber-800/70'
                      : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Badges superiores */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {act.code && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
                          {act.code}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${PRIORITY_BADGE_CLASSES[act.priority]}`}
                      >
                        {PRIORITY_LABELS[act.priority]}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {STRATEGIC_ACTION_ORIGIN_LABELS[act.originType]}
                      </span>
                      {act.bscPerspective && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${BSC_PILL[act.bscPerspective]}`}
                        >
                          BSC: {BSC_PERSPECTIVE_LABELS[act.bscPerspective]}
                        </span>
                      )}
                      {overdue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                          <AlertTriangle className="w-3 h-3" />
                          Atrasada
                        </span>
                      )}
                      {dueSoon && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                          <Clock className="w-3 h-3" />
                          Vence em breve
                        </span>
                      )}
                    </div>

                    {/* Título clicável para abrir monitoramento */}
                    <button
                      type="button"
                      onClick={() => openMonitorDrawer(act.id)}
                      className="text-left text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
                    >
                      {act.title}
                    </button>

                    {/* Vínculo com Planejamento / Objetivo */}
                    {(act.planTitle || act.objectiveTitle) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {act.planId && act.planTitle && (
                          <Link
                            to={`/strategy/plans/${act.planId}`}
                            className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300 hover:underline font-medium"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            {act.planCode ? `${act.planCode} • ` : ''}
                            {act.planTitle}
                          </Link>
                        )}
                        {act.objectiveTitle && (
                          <span className="inline-flex items-center gap-1">
                            <Target className="w-3.5 h-3.5 text-slate-400" />
                            {act.objectiveCode ? `${act.objectiveCode}: ` : ''}
                            {act.objectiveTitle}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Resumo 5W2H */}
                    {(act.howMethod || act.whyReason || act.whereLocation) && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {act.howMethod && (
                          <div className="p-2 rounded-lg bg-slate-50/90 dark:bg-slate-900/60">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              Como:{' '}
                            </span>
                            <span className="line-clamp-2">{act.howMethod}</span>
                          </div>
                        )}
                        {act.whyReason && (
                          <div className="p-2 rounded-lg bg-slate-50/90 dark:bg-slate-900/60">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              Por quê:{' '}
                            </span>
                            <span className="line-clamp-2">{act.whyReason}</span>
                          </div>
                        )}
                        {act.whereLocation && (
                          <div className="p-2 rounded-lg bg-slate-50/90 dark:bg-slate-900/60">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              Onde:{' '}
                            </span>
                            <span className="line-clamp-2">{act.whereLocation}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Controles do lado direito */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canEdit ? (
                      <select
                        value={act.status}
                        onChange={(e) =>
                          handleQuickStatus(act.id, e.target.value as StrategicActionStatus)
                        }
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${ACTION_STATUS_BADGE[act.status]}`}
                      >
                        {STRATEGIC_ACTION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STRATEGIC_ACTION_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${ACTION_STATUS_BADGE[act.status]}`}
                      >
                        {STRATEGIC_ACTION_STATUS_LABELS[act.status]}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => openMonitorDrawer(act.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:hover:bg-violet-950 dark:text-violet-300 text-xs font-semibold"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      Acompanhar
                      {(act.updatesCount ?? 0) > 0 && (
                        <span className="px-1.5 rounded-full bg-violet-200/80 dark:bg-violet-800 text-[10px]">
                          {act.updatesCount}
                        </span>
                      )}
                    </button>

                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(act)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Editar plano de ação"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAction(act.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Excluir plano de ação"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Rodapé com Metadados + Barra de Progresso */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
                    {act.responsibleUserName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        <strong className="text-slate-700 dark:text-slate-300">
                          {act.responsibleUserName}
                        </strong>
                      </span>
                    )}
                    {act.departmentName && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" />
                        {act.departmentName}
                      </span>
                    )}
                    {(act.startDate || act.dueDate) && (
                      <span
                        className={`inline-flex items-center gap-1 ${
                          overdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        {act.startDate ? `${formatDateBr(act.startDate)} → ` : 'Prazo: '}
                        {act.dueDate ? formatDateBr(act.dueDate) : 'Sem prazo'}
                      </span>
                    )}
                    {act.estimatedCost && (
                      <span className="inline-flex items-center gap-1">
                        <DollarSign className="w-3.5 h-3.5" />
                        {act.estimatedCost}
                      </span>
                    )}
                    {act.lastUpdateAt && (
                      <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400">
                        <Activity className="w-3.5 h-3.5" />
                        Último check-in: {formatDateBr(act.lastUpdateAt)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 sm:w-48">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          act.status === 'CONCLUIDA'
                            ? 'bg-emerald-500'
                            : overdue
                              ? 'bg-rose-500'
                              : 'bg-gradient-to-r from-violet-500 to-sky-500'
                        }`}
                        style={{ width: `${act.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-bold text-slate-700 dark:text-slate-200 w-9 text-right">
                      {act.progressPercent}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ==================== VISÃO KANBAN ==================== */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = filtered.filter((a) => {
              if (col.status === 'ATRASADA') {
                return a.status === 'ATRASADA' || (isOverdue(a) && a.status !== 'CONCLUIDA');
              }
              if (col.status === 'PENDENTE' || col.status === 'EM_ANDAMENTO') {
                return a.status === col.status && !isOverdue(a);
              }
              return a.status === col.status;
            });

            return (
              <div
                key={col.status}
                className={`surface-card overflow-hidden border ${col.border} flex flex-col`}
              >
                <div className={`px-3.5 py-3 flex items-center justify-between ${col.headerBg}`}>
                  <span className="text-xs font-bold">{col.title}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200">
                    {colItems.length}
                  </span>
                </div>

                <div className="p-3 space-y-2.5 max-h-[68vh] overflow-y-auto">
                  {colItems.length === 0 ? (
                    <div className="p-5 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                      Nenhuma ação nesta coluna
                    </div>
                  ) : (
                    colItems.map((act) => (
                      <div
                        key={act.id}
                        className="p-3 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/50 space-y-2.5 hover:border-violet-300 dark:hover:border-violet-700 transition-all"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-mono font-bold text-violet-700 dark:text-violet-300">
                            {act.code || 'AÇÃO'}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[9px] font-semibold ${PRIORITY_BADGE_CLASSES[act.priority]}`}
                          >
                            {PRIORITY_LABELS[act.priority]}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => openMonitorDrawer(act.id)}
                          className="text-left text-xs font-bold text-slate-900 dark:text-white hover:text-violet-700 dark:hover:text-violet-300 line-clamp-2 leading-snug"
                        >
                          {act.title}
                        </button>

                        {act.planCode && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {act.planCode} {act.objectiveCode ? `• ${act.objectiveCode}` : ''}
                          </div>
                        )}

                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-slate-500">
                            <span>Progresso</span>
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {act.progressPercent}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-violet-500 to-emerald-500"
                              style={{ width: `${act.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="truncate max-w-[120px]">
                            {act.responsibleUserName || act.departmentName || 'Sem resp.'}
                          </span>
                          {act.dueDate && (
                            <span
                              className={
                                isOverdue(act) ? 'text-rose-600 dark:text-rose-400 font-bold' : ''
                              }
                            >
                              {formatDateBr(act.dueDate)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          {canEdit && (
                            <select
                              value={act.status}
                              onChange={(e) =>
                                handleQuickStatus(
                                  act.id,
                                  e.target.value as StrategicActionStatus,
                                )
                              }
                              className="flex-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                            >
                              {STRATEGIC_ACTION_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {STRATEGIC_ACTION_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => openMonitorDrawer(act.id)}
                            className="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 text-[10px] font-semibold hover:bg-violet-100"
                          >
                            Monitorar
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== MODAL CRIAR / EDITAR PLANO DE AÇÃO (5W2H) ==================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editingId ? 'Editar Plano de Ação (5W2H)' : 'Novo Plano de Ação (5W2H)'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Você pode vincular este plano a um Planejamento Estratégico e Objetivo BSC ou criá-lo de forma independente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAction} className="p-5 overflow-y-auto space-y-4">
              {/* Origem + Prioridade */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Origem da Ação
                  </label>
                  <select
                    value={form.originType}
                    onChange={(e) =>
                      setForm({ ...form, originType: e.target.value as StrategicActionOrigin })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {STRATEGIC_ACTION_ORIGINS.map((o) => (
                      <option key={o} value={o}>
                        {STRATEGIC_ACTION_ORIGIN_LABELS[o]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prioridade
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value as DemandPriority })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {DEMAND_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Vínculo opcional com Planejamento e Objetivo BSC */}
              <div className="p-3.5 rounded-xl bg-violet-50/50 dark:bg-violet-950/20 border border-violet-200/70 dark:border-violet-800/50 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Planejamento Estratégico (opcional)
                  </label>
                  <select
                    value={form.planId}
                    onChange={(e) => handlePlanChangeInForm(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Sem vínculo (Plano de Ação Avulso)</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Objetivo BSC Vinculado (opcional)
                  </label>
                  <select
                    value={form.objectiveId}
                    disabled={!form.planId || loadingObjectives}
                    onChange={(e) => setForm({ ...form, objectiveId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white disabled:opacity-50"
                  >
                    <option value="">
                      {loadingObjectives
                        ? 'Carregando objetivos...'
                        : !form.planId
                          ? 'Selecione um planejamento primeiro'
                          : 'Nenhum objetivo específico'}
                    </option>
                    {planObjectives.map((o) => (
                      <option key={o.id} value={o.id}>
                        [{o.code || 'OBJ'} • {BSC_PERSPECTIVE_LABELS[o.bscPerspective]}] {o.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* O quê + Onde */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    O quê — Título / Descrição da Ação *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Ex.: Reduzir tempo médio de espera na recepção para menos de 15 minutos"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Onde — Local / Unidade
                  </label>
                  <input
                    type="text"
                    value={form.whereLocation}
                    onChange={(e) => setForm({ ...form, whereLocation: e.target.value })}
                    placeholder="Ex.: Recepção Central / Centro Cirúrgico"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Como + Por quê */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Como — Método / Etapas de Execução
                  </label>
                  <textarea
                    rows={2}
                    value={form.howMethod}
                    onChange={(e) => setForm({ ...form, howMethod: e.target.value })}
                    placeholder="Descreva os passos para execução..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Por quê — Justificativa / Benefício
                  </label>
                  <textarea
                    rows={2}
                    value={form.whyReason}
                    onChange={(e) => setForm({ ...form, whyReason: e.target.value })}
                    placeholder="Qual problema resolve ou resultado gera..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Quem + Setor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Quem — Responsável pela Execução
                  </label>
                  <SearchableUserSelect
                    users={users}
                    value={form.responsibleUserId}
                    onChange={(val) => setForm({ ...form, responsibleUserId: val })}
                    placeholder="Selecionar responsável..."
                    emptyLabel="Não definido"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor Responsável
                  </label>
                  <select
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Institucional / Sem setor específico</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quando + Quanto */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prazo Final (Quando)
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Custo Estimado (Quanto)
                  </label>
                  <input
                    type="text"
                    value={form.estimatedCost}
                    onChange={(e) => setForm({ ...form, estimatedCost: e.target.value })}
                    placeholder="Ex.: R$ 3.500,00 ou Sem custo"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Status + Progresso */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as StrategicActionStatus,
                        ...(e.target.value === 'CONCLUIDA' ? { progressPercent: 100 } : {}),
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {STRATEGIC_ACTION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STRATEGIC_ACTION_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Progresso ({form.progressPercent}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={form.progressPercent}
                    onChange={(e) =>
                      setForm({ ...form, progressPercent: Number(e.target.value) })
                    }
                    className="w-full accent-violet-600 mt-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Evidências / Observações Iniciais
                </label>
                <textarea
                  rows={2}
                  value={form.evidenceNotes}
                  onChange={(e) => setForm({ ...form, evidenceNotes: e.target.value })}
                  placeholder="Comprovações, documentos de referência, critérios de conclusão..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Plano de Ação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== DRAWER DE MONITORAMENTO & CHECK-INS ==================== */}
      {(monitorAction || loadingMonitor) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
          <div className="bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full max-w-2xl h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-violet-700 dark:text-violet-300">
                    {monitorAction?.code || 'PLANO DE AÇÃO'}
                  </span>
                  {monitorAction && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ACTION_STATUS_BADGE[monitorAction.status]}`}
                    >
                      {STRATEGIC_ACTION_STATUS_LABELS[monitorAction.status]}
                    </span>
                  )}
                </div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                  Monitoramento & Acompanhamento
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {monitorAction && canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditModal(monitorAction)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar 5W2H
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeMonitorDrawer}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {loadingMonitor || !monitorAction ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Carregando histórico de monitoramento...
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Título + Progresso */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${PRIORITY_BADGE_CLASSES[monitorAction.priority]}`}
                    >
                      Prioridade: {PRIORITY_LABELS[monitorAction.priority]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {STRATEGIC_ACTION_ORIGIN_LABELS[monitorAction.originType]}
                    </span>
                    {monitorAction.bscPerspective && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${BSC_PILL[monitorAction.bscPerspective]}`}
                      >
                        {BSC_PERSPECTIVE_LABELS[monitorAction.bscPerspective]}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {monitorAction.title}
                  </h3>

                  {monitorAction.planId && monitorAction.planTitle && (
                    <Link
                      to={`/strategy/plans/${monitorAction.planId}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 text-xs font-semibold hover:underline"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      {monitorAction.planCode} • {monitorAction.planTitle}
                      {monitorAction.objectiveCode ? ` (${monitorAction.objectiveCode})` : ''}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}

                  <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Evolução Atual
                      </span>
                      <span className="font-bold text-violet-700 dark:text-violet-300">
                        {monitorAction.progressPercent}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-500 transition-all"
                        style={{ width: `${monitorAction.progressPercent}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {monitorAction.responsibleUserName || 'Sem responsável'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {monitorAction.departmentName || 'Institucional'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span
                          className={
                            isOverdue(monitorAction)
                              ? 'text-rose-600 dark:text-rose-400 font-bold'
                              : ''
                          }
                        >
                          {monitorAction.dueDate
                            ? formatDateBr(monitorAction.dueDate)
                            : 'Sem prazo'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Detalhes 5W2H */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {monitorAction.howMethod && (
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Como (Método)
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {monitorAction.howMethod}
                      </p>
                    </div>
                  )}
                  {monitorAction.whyReason && (
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Por quê (Justificativa)
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                        {monitorAction.whyReason}
                      </p>
                    </div>
                  )}
                  {monitorAction.whereLocation && (
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        Onde
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">
                        {monitorAction.whereLocation}
                      </p>
                    </div>
                  )}
                  {monitorAction.estimatedCost && (
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                      <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <DollarSign className="w-3 h-3" />
                        Quanto (Custo)
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">
                        {monitorAction.estimatedCost}
                      </p>
                    </div>
                  )}
                </div>

                {monitorAction.evidenceNotes && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200">
                    <div className="text-[10px] uppercase font-bold mb-0.5">
                      Evidências / Observações
                    </div>
                    {monitorAction.evidenceNotes}
                  </div>
                )}

                {/* Formulário Registrar Acompanhamento (Check-in) */}
                {canEdit && (
                  <form
                    onSubmit={handleAddCheckin}
                    className="p-4 rounded-2xl bg-violet-50/60 dark:bg-violet-950/25 border border-violet-200/80 dark:border-violet-800/60 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                      <MessageSquarePlus className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                      Registrar Acompanhamento / Check-in
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Atualizar Status
                        </label>
                        <select
                          value={checkinForm.newStatus}
                          onChange={(e) => {
                            const next = e.target.value as StrategicActionStatus;
                            setCheckinForm((prev) => ({
                              ...prev,
                              newStatus: next,
                              newProgress: next === 'CONCLUIDA' ? 100 : prev.newProgress,
                            }));
                          }}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        >
                          {STRATEGIC_ACTION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {STRATEGIC_ACTION_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Atualizar Progresso ({checkinForm.newProgress}%)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={checkinForm.newProgress}
                          onChange={(e) =>
                            setCheckinForm((prev) => ({
                              ...prev,
                              newProgress: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-violet-600 mt-2"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Relato do Acompanhamento *
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={checkinForm.updateText}
                        onChange={(e) =>
                          setCheckinForm((prev) => ({ ...prev, updateText: e.target.value }))
                        }
                        placeholder="Descreva o que avançou, entregas parciais, impedimentos ou próximos passos..."
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingCheckin}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {savingCheckin ? 'Registrando...' : 'Salvar Acompanhamento'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Linha do Tempo Completa de Movimentações */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <History className="w-4 h-4 text-violet-500" />
                      <span>Histórico Completo de Movimentações</span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-500">
                      {monitorAction.updates?.length || 0} movimentação(ões)
                    </span>
                  </div>

                  {/* Filtros do Histórico */}
                  {(monitorAction.updates?.length || 0) > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { key: 'ALL', label: 'Todas' },
                          { key: 'CHECKIN', label: 'Acompanhamentos' },
                          { key: 'STATUS', label: 'Status e Progresso' },
                          { key: 'EDICAO', label: 'Edições' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setHistoryFilter(tab.key)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-all ${
                            historyFilter === tab.key
                              ? 'bg-violet-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {(() => {
                    const allEvents = monitorAction.updates || [];
                    const visibleEvents = allEvents.filter((u) => {
                      if (historyFilter === 'ALL') return true;
                      if (historyFilter === 'CHECKIN') return u.eventType === 'CHECKIN';
                      if (historyFilter === 'STATUS') {
                        return (
                          u.eventType === 'STATUS_ALTERADO' ||
                          u.eventType === 'PROGRESSO_ALTERADO' ||
                          u.eventType === 'CRIACAO'
                        );
                      }
                      if (historyFilter === 'EDICAO') return u.eventType === 'EDICAO';
                      return true;
                    });

                    if (visibleEvents.length === 0) {
                      return (
                        <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400">
                          {allEvents.length === 0
                            ? 'Nenhuma movimentação registrada ainda.'
                            : 'Nenhuma movimentação encontrada para este filtro.'}
                        </div>
                      );
                    }

                    return (
                      <div className="relative pl-4 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                        {visibleEvents.map((u) => {
                          const evType: StrategicActionEventType = u.eventType || 'CHECKIN';
                          const style = EVENT_STYLE[evType] || EVENT_STYLE.CHECKIN;
                          const changes = Array.isArray(u.changes) ? u.changes : [];

                          return (
                            <div key={u.id} className="relative">
                              <span
                                className={`absolute -left-4 top-3.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${style.dot}`}
                              />
                              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/40 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${style.badge}`}
                                    >
                                      {STRATEGIC_ACTION_EVENT_LABELS[evType] || evType}
                                    </span>
                                    <span className="font-bold text-slate-800 dark:text-slate-200">
                                      {u.createdByName || 'Sistema'}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-slate-400">
                                    {formatDateTimeBr(u.createdAt)}
                                  </span>
                                </div>

                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                                  {u.updateText}
                                </p>

                                {/* Detalhamento campo a campo (De -> Para) */}
                                {changes.length > 0 ? (
                                  <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                                    {changes.map((ch, idx) => (
                                      <div
                                        key={`${u.id}-${ch.field}-${idx}`}
                                        className="flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50/90 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg"
                                      >
                                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                                          {ch.label}:
                                        </span>
                                        <span className="text-slate-500 dark:text-slate-400 line-through decoration-rose-400/70">
                                          {ch.from || 'Vazio'}
                                        </span>
                                        <ArrowRight className="w-3 h-3 text-violet-500 shrink-0" />
                                        <span className="font-semibold text-slate-900 dark:text-white">
                                          {ch.to || 'Vazio'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  (u.previousStatus !== u.newStatus ||
                                    u.previousProgress !== u.newProgress) && (
                                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                                      {u.newStatus && u.previousStatus !== u.newStatus && (
                                        <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold">
                                          Status:{' '}
                                          {u.previousStatus
                                            ? STRATEGIC_ACTION_STATUS_LABELS[u.previousStatus]
                                            : 'Inicial'}{' '}
                                          → {STRATEGIC_ACTION_STATUS_LABELS[u.newStatus]}
                                        </span>
                                      )}
                                      {u.newProgress !== null &&
                                        u.previousProgress !== u.newProgress && (
                                          <span className="px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-semibold">
                                            Progresso: {u.previousProgress ?? 0}% → {u.newProgress}%
                                          </span>
                                        )}
                                    </div>
                                  )
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
