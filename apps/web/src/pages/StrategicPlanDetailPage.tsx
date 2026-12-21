import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  DollarSign,
  Edit3,
  FileBarChart2,
  Grid2x2,
  HeartHandshake,
  History,
  Layers,
  ListChecks,
  Mail,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  BSC_PERSPECTIVE_LABELS,
  BSC_PERSPECTIVES,
  BscPerspective,
  DepartmentDto,
  NC_RISK_LABELS,
  NC_RISK_LEVELS,
  NcRiskLevel,
  STRATEGIC_ACTION_STATUS_LABELS,
  STRATEGIC_ACTION_STATUSES,
  STRATEGIC_OBJECTIVE_STATUS_LABELS,
  STRATEGIC_OBJECTIVE_STATUSES,
  STRATEGIC_PLAN_STATUS_LABELS,
  STRATEGIC_PLAN_STATUSES,
  StrategicActionPlanDto,
  StrategicActionStatus,
  StrategicObjectiveDto,
  StrategicObjectiveStatus,
  StrategicParticipantDto,
  StrategicPlanDetailDto,
  StrategicPlanStatus,
  StrategicSwotItemDto,
  SWOT_QUADRANT_LABELS,
  SWOT_QUADRANTS,
  SwotQuadrant,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

type TabKey = 'participants' | 'swot' | 'objectives' | 'actions' | 'summary';

const PLAN_STATUS_BADGE: Record<StrategicPlanStatus, string> = {
  EM_ELABORACAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ATIVO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  EM_REVISAO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  CONCLUIDO: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  ARQUIVADO: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const IMPACT_BADGE: Record<NcRiskLevel, string> = {
  BAIXO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  MODERADO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  ALTO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  CRITICO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

const SWOT_META: Record<
  SwotQuadrant,
  {
    title: string;
    subtitle: string;
    group: 'Ambiente Interno' | 'Ambiente Externo';
    headerBg: string;
    cardBorder: string;
    badgeBg: string;
    btnBg: string;
  }
> = {
  STRENGTH: {
    title: 'Forças (Strengths)',
    subtitle: 'Vantagens competitivas, diferenciais e competências internas',
    group: 'Ambiente Interno',
    headerBg:
      'bg-emerald-50/90 dark:bg-emerald-950/40 border-b border-emerald-200/80 dark:border-emerald-800/60',
    cardBorder: 'border-emerald-200/80 dark:border-emerald-800/60',
    badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    btnBg: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  WEAKNESS: {
    title: 'Fraquezas (Weaknesses)',
    subtitle: 'Gargalos internos, vulnerabilidades e pontos a desenvolver',
    group: 'Ambiente Interno',
    headerBg: 'bg-rose-50/90 dark:bg-rose-950/40 border-b border-rose-200/80 dark:border-rose-800/60',
    cardBorder: 'border-rose-200/80 dark:border-rose-800/60',
    badgeBg: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    btnBg: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  OPPORTUNITY: {
    title: 'Oportunidades (Opportunities)',
    subtitle: 'Tendências externas, convênios, mercado e avanços favoráveis',
    group: 'Ambiente Externo',
    headerBg: 'bg-sky-50/90 dark:bg-sky-950/40 border-b border-sky-200/80 dark:border-sky-800/60',
    cardBorder: 'border-sky-200/80 dark:border-sky-800/60',
    badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    btnBg: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  THREAT: {
    title: 'Ameaças (Threats)',
    subtitle: 'Riscos externos, concorrência, regulação e cenários adversos',
    group: 'Ambiente Externo',
    headerBg:
      'bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60',
    cardBorder: 'border-amber-200/80 dark:border-amber-800/60',
    badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    btnBg: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
};

const BSC_META: Record<
  BscPerspective,
  {
    short: string;
    subtitle: string;
    icon: React.ElementType;
    pill: string;
    bar: string;
    border: string;
    headerBg: string;
  }
> = {
  FINANCEIRA: {
    short: 'Financeira',
    subtitle: 'Sustentabilidade, receita, eficiência de custos e resultados financeiros',
    icon: DollarSign,
    pill: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    bar: 'from-emerald-500 to-teal-500',
    border: 'border-emerald-200/80 dark:border-emerald-800/60',
    headerBg: 'bg-emerald-50/80 dark:bg-emerald-950/35',
  },
  CLIENTES: {
    short: 'Clientes / Pacientes',
    subtitle: 'Experiência do paciente, NPS, acesso, imagem institucional e fidelização',
    icon: HeartHandshake,
    pill: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
    bar: 'from-sky-500 to-indigo-500',
    border: 'border-sky-200/80 dark:border-sky-800/60',
    headerBg: 'bg-sky-50/80 dark:bg-sky-950/35',
  },
  PROCESSOS_INTERNOS: {
    short: 'Processos Internos',
    subtitle: 'Qualidade assistencial, segurança do paciente, produtividade e fluxos',
    icon: Layers,
    pill: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-800',
    bar: 'from-violet-500 to-purple-500',
    border: 'border-violet-200/80 dark:border-violet-800/60',
    headerBg: 'bg-violet-50/80 dark:bg-violet-950/35',
  },
  APRENDIZADO_CRESCIMENTO: {
    short: 'Aprendizado e Crescimento',
    subtitle: 'Pessoas, capacitação, clima organizacional, tecnologia e inovação',
    icon: TrendingUp,
    pill: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    bar: 'from-amber-500 to-orange-500',
    border: 'border-amber-200/80 dark:border-amber-800/60',
    headerBg: 'bg-amber-50/80 dark:bg-amber-950/35',
  },
};

const OBJ_STATUS_BADGE: Record<StrategicObjectiveStatus, string> = {
  NAO_INICIADO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  EM_RISCO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  CONCLUIDO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELADO: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

const ACTION_STATUS_BADGE: Record<StrategicActionStatus, string> = {
  PENDENTE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ATRASADA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  CANCELADA: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

function isActionOverdue(action: StrategicActionPlanDto): boolean {
  if (!action.dueDate) return false;
  if (action.status === 'CONCLUIDA' || action.status === 'CANCELADA') return false;
  return new Date(action.dueDate).getTime() < Date.now();
}

export const StrategicPlanDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canEdit = user?.role !== 'AUDITOR';
  const canDeletePlan = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  const [plan, setPlan] = useState<StrategicPlanDetailDto | null>(null);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('participants');

  // Filtros de abas
  const [bscFilter, setBscFilter] = useState<BscPerspective | ''>('');
  const [actionObjFilter, setActionObjFilter] = useState('');
  const [actionBscFilter, setActionBscFilter] = useState<BscPerspective | ''>('');
  const [actionStatusFilter, setActionStatusFilter] = useState<StrategicActionStatus | ''>('');

  // Modal Editar Planejamento
  const [editPlanOpen, setEditPlanOpen] = useState(false);
  const [planForm, setPlanForm] = useState({
    title: '',
    cycleLabel: '',
    status: 'EM_ELABORACAO' as StrategicPlanStatus,
    startDate: '',
    endDate: '',
    sponsorUserId: '',
    mission: '',
    vision: '',
    valuesText: '',
    description: '',
  });

  // Modal Participante
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [partForm, setPartForm] = useState({
    userId: '',
    name: '',
    roleInPlan: 'Participante',
    departmentId: '',
    email: '',
    notes: '',
  });

  // Modal SWOT
  const [swotModalOpen, setSwotModalOpen] = useState(false);
  const [editingSwotId, setEditingSwotId] = useState<string | null>(null);
  const [swotForm, setSwotForm] = useState({
    quadrant: 'STRENGTH' as SwotQuadrant,
    title: '',
    description: '',
    impactLevel: 'MODERADO' as NcRiskLevel,
    departmentId: '',
  });

  // Modal Objetivo (BSC)
  const [objModalOpen, setObjModalOpen] = useState(false);
  const [editingObjId, setEditingObjId] = useState<string | null>(null);
  const [objForm, setObjForm] = useState({
    code: '',
    bscPerspective: 'PROCESSOS_INTERNOS' as BscPerspective,
    title: '',
    description: '',
    indicatorName: '',
    targetDescription: '',
    ownerUserId: '',
    departmentId: '',
    dueDate: '',
    progressPercent: 0,
    status: 'NAO_INICIADO' as StrategicObjectiveStatus,
  });

  // Modal Plano de Ação
  const [actModalOpen, setActModalOpen] = useState(false);
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [actForm, setActForm] = useState({
    objectiveId: '',
    title: '',
    howMethod: '',
    whyReason: '',
    responsibleUserId: '',
    departmentId: '',
    startDate: '',
    dueDate: '',
    estimatedCost: '',
    progressPercent: 0,
    status: 'PENDENTE' as StrategicActionStatus,
    evidenceNotes: '',
  });

  const loadPlan = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, depts, dir] = await Promise.all([
        apiFetch<StrategicPlanDetailDto>(`/strategic-plans/${id}`),
        apiFetch<DepartmentDto[]>('/catalog/departments').catch(() => [] as DepartmentDto[]),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => [] as SelectableUser[]),
      ]);
      setPlan(detail);
      setDepartments(depts.filter((d) => d.isActive));
      setUsers(dir);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar o planejamento estratégico.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  // ==================== HANDLERS DO PLANEJAMENTO ====================
  const openEditPlan = () => {
    if (!plan) return;
    setPlanForm({
      title: plan.title,
      cycleLabel: plan.cycleLabel || '',
      status: plan.status,
      startDate: toDateInputValue(plan.startDate),
      endDate: toDateInputValue(plan.endDate),
      sponsorUserId: plan.sponsorUserId || '',
      mission: plan.mission || '',
      vision: plan.vision || '',
      valuesText: plan.valuesText || '',
      description: plan.description || '',
    });
    setEditPlanOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !planForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(`/strategic-plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: planForm.title.trim(),
          cycleLabel: planForm.cycleLabel.trim() || null,
          status: planForm.status,
          startDate: planForm.startDate || null,
          endDate: planForm.endDate || null,
          sponsorUserId: planForm.sponsorUserId || null,
          mission: planForm.mission.trim() || null,
          vision: planForm.vision.trim() || null,
          valuesText: planForm.valuesText.trim() || null,
          description: planForm.description.trim() || null,
        }),
      });
      setPlan(updated);
      setEditPlanOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar planejamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async () => {
    if (!plan) return;
    if (
      !window.confirm(
        `Excluir definitivamente o planejamento "${plan.title}" (${plan.code}) e todos os seus dados (participantes, SWOT, objetivos e ações)?`,
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/strategic-plans/${plan.id}`, { method: 'DELETE' });
      navigate('/strategy/plans');
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir planejamento.');
    }
  };

  // ==================== HANDLERS PARTICIPANTES ====================
  const openAddParticipant = () => {
    setEditingPartId(null);
    setPartForm({
      userId: '',
      name: '',
      roleInPlan: 'Participante',
      departmentId: '',
      email: '',
      notes: '',
    });
    setPartModalOpen(true);
  };

  const openEditParticipant = (p: StrategicParticipantDto) => {
    setEditingPartId(p.id);
    setPartForm({
      userId: p.userId || '',
      name: p.name,
      roleInPlan: p.roleInPlan,
      departmentId: p.departmentId || '',
      email: p.email || '',
      notes: p.notes || '',
    });
    setPartModalOpen(true);
  };

  const handleSelectParticipantUser = (userId: string) => {
    const found = users.find((u) => u.id === userId) as
      | (SelectableUser & { departmentId?: string; departmentName?: string })
      | undefined;
    if (found) {
      const dept = departments.find(
        (d) =>
          (found.departmentName && d.name.toLowerCase() === found.departmentName.toLowerCase()) ||
          d.id === found.departmentId,
      );
      setPartForm((prev) => ({
        ...prev,
        userId,
        name: found.name,
        email: found.email || prev.email,
        departmentId: dept?.id || prev.departmentId,
      }));
    } else {
      setPartForm((prev) => ({ ...prev, userId: '' }));
    }
  };

  const handleSaveParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !partForm.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingPartId
        ? `/strategic-plans/${plan.id}/participants/${editingPartId}`
        : `/strategic-plans/${plan.id}/participants`;
      const updated = await apiFetch<StrategicPlanDetailDto>(url, {
        method: editingPartId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          userId: partForm.userId || null,
          name: partForm.name.trim(),
          roleInPlan: partForm.roleInPlan.trim() || 'Participante',
          departmentId: partForm.departmentId || null,
          email: partForm.email.trim() || null,
          notes: partForm.notes.trim() || null,
        }),
      });
      setPlan(updated);
      setPartModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar participante.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteParticipant = async (participantId: string) => {
    if (!plan || !window.confirm('Remover este participante do planejamento?')) return;
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(
        `/strategic-plans/${plan.id}/participants/${participantId}`,
        { method: 'DELETE' },
      );
      setPlan(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao remover participante.');
    }
  };

  // ==================== HANDLERS SWOT ====================
  const openAddSwot = (quadrant: SwotQuadrant) => {
    setEditingSwotId(null);
    setSwotForm({
      quadrant,
      title: '',
      description: '',
      impactLevel: 'MODERADO',
      departmentId: '',
    });
    setSwotModalOpen(true);
  };

  const openEditSwot = (item: StrategicSwotItemDto) => {
    setEditingSwotId(item.id);
    setSwotForm({
      quadrant: item.quadrant,
      title: item.title,
      description: item.description || '',
      impactLevel: item.impactLevel,
      departmentId: item.departmentId || '',
    });
    setSwotModalOpen(true);
  };

  const handleSaveSwot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !swotForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingSwotId
        ? `/strategic-plans/${plan.id}/swot/${editingSwotId}`
        : `/strategic-plans/${plan.id}/swot`;
      const updated = await apiFetch<StrategicPlanDetailDto>(url, {
        method: editingSwotId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          quadrant: swotForm.quadrant,
          title: swotForm.title.trim(),
          description: swotForm.description.trim() || null,
          impactLevel: swotForm.impactLevel,
          departmentId: swotForm.departmentId || null,
        }),
      });
      setPlan(updated);
      setSwotModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar item da Matriz SWOT.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSwot = async (swotId: string) => {
    if (!plan || !window.confirm('Remover este item da Matriz SWOT?')) return;
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(
        `/strategic-plans/${plan.id}/swot/${swotId}`,
        { method: 'DELETE' },
      );
      setPlan(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao remover item SWOT.');
    }
  };

  // ==================== HANDLERS OBJETIVOS (BSC) ====================
  const openAddObjective = (defaultPerspective?: BscPerspective) => {
    setEditingObjId(null);
    setObjForm({
      code: '',
      bscPerspective: defaultPerspective || bscFilter || 'PROCESSOS_INTERNOS',
      title: '',
      description: '',
      indicatorName: '',
      targetDescription: '',
      ownerUserId: '',
      departmentId: '',
      dueDate: '',
      progressPercent: 0,
      status: 'NAO_INICIADO',
    });
    setObjModalOpen(true);
  };

  const openEditObjective = (obj: StrategicObjectiveDto) => {
    setEditingObjId(obj.id);
    setObjForm({
      code: obj.code || '',
      bscPerspective: obj.bscPerspective,
      title: obj.title,
      description: obj.description || '',
      indicatorName: obj.indicatorName || '',
      targetDescription: obj.targetDescription || '',
      ownerUserId: obj.ownerUserId || '',
      departmentId: obj.departmentId || '',
      dueDate: toDateInputValue(obj.dueDate),
      progressPercent: obj.progressPercent,
      status: obj.status,
    });
    setObjModalOpen(true);
  };

  const handleSaveObjective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !objForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingObjId
        ? `/strategic-plans/${plan.id}/objectives/${editingObjId}`
        : `/strategic-plans/${plan.id}/objectives`;
      const updated = await apiFetch<StrategicPlanDetailDto>(url, {
        method: editingObjId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          code: objForm.code.trim() || null,
          bscPerspective: objForm.bscPerspective,
          title: objForm.title.trim(),
          description: objForm.description.trim() || null,
          indicatorName: objForm.indicatorName.trim() || null,
          targetDescription: objForm.targetDescription.trim() || null,
          ownerUserId: objForm.ownerUserId || null,
          departmentId: objForm.departmentId || null,
          dueDate: objForm.dueDate || null,
          progressPercent: Number(objForm.progressPercent) || 0,
          status: objForm.status,
        }),
      });
      setPlan(updated);
      setObjModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar objetivo estratégico.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteObjective = async (objectiveId: string) => {
    if (
      !plan ||
      !window.confirm(
        'Remover este objetivo estratégico? Os planos de ação vinculados a ele também serão removidos.',
      )
    ) {
      return;
    }
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(
        `/strategic-plans/${plan.id}/objectives/${objectiveId}`,
        { method: 'DELETE' },
      );
      setPlan(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao remover objetivo.');
    }
  };

  // ==================== HANDLERS PLANOS DE AÇÃO ====================
  const openAddAction = (defaultObjectiveId?: string) => {
    const fallbackObj = defaultObjectiveId || actionObjFilter || plan?.objectives[0]?.id || '';
    setEditingActId(null);
    setActForm({
      objectiveId: fallbackObj,
      title: '',
      howMethod: '',
      whyReason: '',
      responsibleUserId: '',
      departmentId: '',
      startDate: '',
      dueDate: '',
      estimatedCost: '',
      progressPercent: 0,
      status: 'PENDENTE',
      evidenceNotes: '',
    });
    setActModalOpen(true);
  };

  const openEditAction = (act: StrategicActionPlanDto) => {
    setEditingActId(act.id);
    setActForm({
      objectiveId: act.objectiveId || '',
      title: act.title,
      howMethod: act.howMethod || '',
      whyReason: act.whyReason || '',
      responsibleUserId: act.responsibleUserId || '',
      departmentId: act.departmentId || '',
      startDate: toDateInputValue(act.startDate),
      dueDate: toDateInputValue(act.dueDate),
      estimatedCost: act.estimatedCost || '',
      progressPercent: act.progressPercent,
      status: act.status,
      evidenceNotes: act.evidenceNotes || '',
    });
    setActModalOpen(true);
  };

  const handleSaveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !actForm.objectiveId || !actForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingActId
        ? `/strategic-plans/${plan.id}/actions/${editingActId}`
        : `/strategic-plans/${plan.id}/objectives/${actForm.objectiveId}/actions`;
      const updated = await apiFetch<StrategicPlanDetailDto>(url, {
        method: editingActId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          objectiveId: actForm.objectiveId,
          title: actForm.title.trim(),
          howMethod: actForm.howMethod.trim() || null,
          whyReason: actForm.whyReason.trim() || null,
          responsibleUserId: actForm.responsibleUserId || null,
          departmentId: actForm.departmentId || null,
          startDate: actForm.startDate || null,
          dueDate: actForm.dueDate || null,
          estimatedCost: actForm.estimatedCost.trim() || null,
          progressPercent: Number(actForm.progressPercent) || 0,
          status: actForm.status,
          evidenceNotes: actForm.evidenceNotes.trim() || null,
        }),
      });
      setPlan(updated);
      setActModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar plano de ação.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickActionStatus = async (actionId: string, nextStatus: StrategicActionStatus) => {
    if (!plan) return;
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(
        `/strategic-plans/${plan.id}/actions/${actionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: nextStatus,
            ...(nextStatus === 'CONCLUIDA' ? { progressPercent: 100 } : {}),
          }),
        },
      );
      setPlan(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar status da ação.');
    }
  };

  const handleDeleteAction = async (actionId: string) => {
    if (!plan || !window.confirm('Remover este plano de ação?')) return;
    try {
      const updated = await apiFetch<StrategicPlanDetailDto>(
        `/strategic-plans/${plan.id}/actions/${actionId}`,
        { method: 'DELETE' },
      );
      setPlan(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao remover plano de ação.');
    }
  };

  // ==================== DADOS DERIVADOS ====================
  const swotByQuadrant = useMemo(() => {
    const map: Record<SwotQuadrant, StrategicSwotItemDto[]> = {
      STRENGTH: [],
      WEAKNESS: [],
      OPPORTUNITY: [],
      THREAT: [],
    };
    if (plan) {
      for (const item of plan.swotItems) {
        map[item.quadrant].push(item);
      }
    }
    return map;
  }, [plan]);

  const objectivesByPerspective = useMemo(() => {
    const map: Record<BscPerspective, StrategicObjectiveDto[]> = {
      FINANCEIRA: [],
      CLIENTES: [],
      PROCESSOS_INTERNOS: [],
      APRENDIZADO_CRESCIMENTO: [],
    };
    if (plan) {
      for (const obj of plan.objectives) {
        map[obj.bscPerspective].push(obj);
      }
    }
    return map;
  }, [plan]);

  const filteredActions = useMemo(() => {
    if (!plan) return [];
    return plan.actionPlans.filter((a) => {
      if (actionObjFilter && a.objectiveId !== actionObjFilter) return false;
      if (actionBscFilter && a.bscPerspective !== actionBscFilter) return false;
      if (actionStatusFilter && a.status !== actionStatusFilter) return false;
      return true;
    });
  }, [plan, actionObjFilter, actionBscFilter, actionStatusFilter]);

  const overdueActions = useMemo(() => {
    if (!plan) return [];
    return plan.actionPlans.filter((a) => isActionOverdue(a) || a.status === 'ATRASADA');
  }, [plan]);

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-xs text-slate-500">
        Carregando planejamento estratégico...
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="surface-card p-10 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
          {error || 'Planejamento estratégico não encontrado.'}
        </p>
        <Link
          to="/strategy/plans"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para Planejamentos Estratégicos
        </Link>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; count?: number; icon: React.ElementType }> = [
    { key: 'participants', label: '1. Participantes', count: plan.participants.length, icon: Users },
    { key: 'swot', label: '2. Matriz SWOT', count: plan.swotItems.length, icon: Grid2x2 },
    { key: 'objectives', label: '3. Objetivos (BSC)', count: plan.objectives.length, icon: Target },
    { key: 'actions', label: '4. Planos de Ação', count: plan.actionPlans.length, icon: ListChecks },
    { key: 'summary', label: '5. Resumo', icon: FileBarChart2 },
  ];

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Planejamento */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <Link
              to="/strategy/plans"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-violet-600 dark:text-slate-400 dark:hover:text-violet-400"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Planejamentos Estratégicos
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
                {plan.code}
              </span>
              {plan.cycleLabel && (
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Ciclo {plan.cycleLabel}
                </span>
              )}
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${PLAN_STATUS_BADGE[plan.status]}`}
              >
                {STRATEGIC_PLAN_STATUS_LABELS[plan.status]}
              </span>
              {(plan.startDate || plan.endDate) && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Calendar className="w-3.5 h-3.5" />
                  {plan.startDate ? formatDateBr(plan.startDate) : '—'} até{' '}
                  {plan.endDate ? formatDateBr(plan.endDate) : '—'}
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {plan.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {plan.sponsorUserName && (
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-violet-500" />
                  Coordenador:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {plan.sponsorUserName}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-violet-500" />
                Progresso Geral:{' '}
                <strong className="text-violet-700 dark:text-violet-300">
                  {plan.overallProgress}%
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && (
              <button
                type="button"
                onClick={openEditPlan}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar Dados
              </button>
            )}
            {canDeletePlan && (
              <button
                type="button"
                onClick={handleDeletePlan}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            )}
          </div>
        </div>

        {/* Barra de Abas (5 abas solicitadas) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  active
                    ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/25'
                    : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/90 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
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

      {/* ==================== ABA 1: PARTICIPANTES ==================== */}
      {activeTab === 'participants' && (
        <div className="surface-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Participantes do Planejamento
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detalhe os gestores, líderes de setor, diretoria e convidados envolvidos na elaboração e execução deste ciclo.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={openAddParticipant}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Participante
              </button>
            )}
          </div>

          {plan.participants.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2">
              <Users className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum participante cadastrado ainda. Adicione os integrantes da equipe estratégica.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {plan.participants.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/80 dark:bg-slate-950/40 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 font-bold text-xs flex items-center justify-center shrink-0">
                          {p.name
                            .split(' ')
                            .slice(0, 2)
                            .map((s) => s[0])
                            .join('')
                            .toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {p.name}
                          </div>
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                            {p.roleInPlan}
                          </span>
                        </div>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditParticipant(p)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Editar participante"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteParticipant(p.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Remover participante"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {p.departmentName && (
                        <div className="flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{p.departmentName}</span>
                        </div>
                      )}
                      {p.email && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{p.email}</span>
                        </div>
                      )}
                      {p.notes && (
                        <p className="pt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                          {p.notes}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 2: MATRIZ SWOT ==================== */}
      {activeTab === 'swot' && (
        <div className="space-y-4">
          <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Matriz SWOT (FOFA)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mapeie fatores internos (Forças e Fraquezas) e fatores externos (Oportunidades e Ameaças) para fundamentar os objetivos estratégicos.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => openAddSwot('STRENGTH')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Item SWOT
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {SWOT_QUADRANTS.map((quadrant) => {
              const meta = SWOT_META[quadrant];
              const qItems = swotByQuadrant[quadrant];
              return (
                <div
                  key={quadrant}
                  className={`surface-card overflow-hidden border ${meta.cardBorder} flex flex-col`}
                >
                  <div className={`px-4 py-3.5 flex items-center justify-between gap-2 ${meta.headerBg}`}>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
                          {meta.group}
                        </span>
                        <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${meta.badgeBg}`}>
                          {qItems.length}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                        {meta.title}
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {meta.subtitle}
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openAddSwot(quadrant)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 ${meta.btnBg}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-2.5 flex-1">
                    {qItems.length === 0 ? (
                      <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-[11px] text-slate-400">
                        Nenhum item registrado em {SWOT_QUADRANT_LABELS[quadrant]}.
                      </div>
                    ) : (
                      qItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/40 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {item.title}
                            </div>
                            {canEdit && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditSwot(item)}
                                  className="p-1 rounded-md text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSwot(item.id)}
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                          {item.description && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                              {item.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${IMPACT_BADGE[item.impactLevel]}`}
                            >
                              Impacto: {NC_RISK_LABELS[item.impactLevel]}
                            </span>
                            {item.departmentName && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                <Building2 className="w-3 h-3" />
                                {item.departmentName}
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== ABA 3: OBJETIVOS (BSC) ==================== */}
      {activeTab === 'objectives' && (
        <div className="space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Objetivos Estratégicos — Perspectivas BSC
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cadastre cada objetivo vinculando-o a uma das 4 perspectivas do Balanced Scorecard (Financeira, Clientes/Pacientes, Processos Internos e Aprendizado e Crescimento).
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openAddObjective()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo Objetivo BSC
                </button>
              )}
            </div>

            {/* Filtro de Perspectiva BSC */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBscFilter('')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  bscFilter === ''
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Todas as Perspectivas ({plan.objectives.length})
              </button>
              {BSC_PERSPECTIVES.map((persp) => {
                const meta = BSC_META[persp];
                const count = objectivesByPerspective[persp].length;
                const active = bscFilter === persp;
                return (
                  <button
                    key={persp}
                    type="button"
                    onClick={() => setBscFilter(active ? '' : persp)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? meta.pill + ' ring-2 ring-offset-1 ring-violet-400 dark:ring-offset-slate-900'
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <span>{meta.short}</span>
                    <span className="px-1.5 rounded-full bg-black/10 dark:bg-white/10 text-[10px]">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grupos por Perspectiva BSC */}
          <div className="space-y-4">
            {BSC_PERSPECTIVES.filter((p) => !bscFilter || bscFilter === p).map((persp) => {
              const meta = BSC_META[persp];
              const Icon = meta.icon;
              const list = objectivesByPerspective[persp];

              return (
                <div
                  key={persp}
                  className={`surface-card overflow-hidden border ${meta.border}`}
                >
                  <div className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 ${meta.headerBg} border-b ${meta.border}`}>
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-xl border ${meta.pill}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Perspectiva {BSC_PERSPECTIVE_LABELS[persp]}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200">
                            {list.length} {list.length === 1 ? 'objetivo' : 'objetivos'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {meta.subtitle}
                        </p>
                      </div>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openAddObjective(persp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-violet-400"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar nesta perspectiva
                      </button>
                    )}
                  </div>

                  <div className="p-4">
                    {list.length === 0 ? (
                      <div className="p-5 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400">
                        Nenhum objetivo cadastrado na perspectiva {BSC_PERSPECTIVE_LABELS[persp]}.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                        {list.map((obj) => (
                          <div
                            key={obj.id}
                            className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/40 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {obj.code && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                      {obj.code}
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pill}`}
                                  >
                                    {meta.short}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${OBJ_STATUS_BADGE[obj.status]}`}
                                  >
                                    {STRATEGIC_OBJECTIVE_STATUS_LABELS[obj.status]}
                                  </span>
                                </div>
                                {canEdit && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openEditObjective(obj)}
                                      className="p-1 rounded-md text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                      title="Editar objetivo"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteObjective(obj.id)}
                                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                      title="Excluir objetivo"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div>
                                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                  {obj.title}
                                </h4>
                                {obj.description && (
                                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                                    {obj.description}
                                  </p>
                                )}
                              </div>

                              {(obj.indicatorName || obj.targetDescription) && (
                                <div className="p-2.5 rounded-lg bg-slate-50/90 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800 space-y-1 text-[11px]">
                                  {obj.indicatorName && (
                                    <div>
                                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                                        Indicador:{' '}
                                      </span>
                                      <span className="text-slate-800 dark:text-slate-200">
                                        {obj.indicatorName}
                                      </span>
                                    </div>
                                  )}
                                  {obj.targetDescription && (
                                    <div>
                                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                                        Meta:{' '}
                                      </span>
                                      <span className="font-semibold text-violet-700 dark:text-violet-300">
                                        {obj.targetDescription}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Progresso */}
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Avanço do Objetivo
                                  </span>
                                  <span className="font-bold text-slate-800 dark:text-slate-200">
                                    {obj.progressPercent}%
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full bg-gradient-to-r ${meta.bar}`}
                                    style={{ width: `${obj.progressPercent}%` }}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
                                {obj.departmentName && (
                                  <span className="inline-flex items-center gap-1">
                                    <Building2 className="w-3 h-3" />
                                    {obj.departmentName}
                                  </span>
                                )}
                                {obj.ownerUserName && (
                                  <span className="inline-flex items-center gap-1">
                                    <User className="w-3 h-3" />
                                    {obj.ownerUserName}
                                  </span>
                                )}
                                {obj.dueDate && (
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    {formatDateBr(obj.dueDate)}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionObjFilter(obj.id);
                                    setActiveTab('actions');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-violet-50 hover:text-violet-700 dark:hover:bg-violet-950/60"
                                >
                                  {obj.actionsCompletedCount}/{obj.actionsCount} ações
                                </button>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => openAddAction(obj.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-300 font-semibold"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Ação
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== ABA 4: PLANOS DE AÇÃO ==================== */}
      {activeTab === 'actions' && (
        <div className="space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Planos de Ação dos Objetivos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Desdobre cada objetivo estratégico em ações práticas com método (Como), responsável, setor, prazos, custo e acompanhamento.
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={plan.objectives.length === 0}
                  onClick={() => openAddAction()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo Plano de Ação
                </button>
              )}
            </div>

            {plan.objectives.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-amber-800 dark:text-amber-300">
                  Cadastre pelo menos um <strong>Objetivo Estratégico (BSC)</strong> antes de criar os planos de ação.
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('objectives')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  Ir para Objetivos (BSC)
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select
                  value={actionObjFilter}
                  onChange={(e) => setActionObjFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Todos os objetivos ({plan.objectives.length})</option>
                  {plan.objectives.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.code ? `${o.code} — ` : ''}
                      {o.title}
                    </option>
                  ))}
                </select>

                <select
                  value={actionBscFilter}
                  onChange={(e) => setActionBscFilter(e.target.value as BscPerspective | '')}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Todas as perspectivas BSC</option>
                  {BSC_PERSPECTIVES.map((p) => (
                    <option key={p} value={p}>
                      {BSC_PERSPECTIVE_LABELS[p]}
                    </option>
                  ))}
                </select>

                <select
                  value={actionStatusFilter}
                  onChange={(e) =>
                    setActionStatusFilter(e.target.value as StrategicActionStatus | '')
                  }
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Todos os status</option>
                  {STRATEGIC_ACTION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STRATEGIC_ACTION_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {filteredActions.length === 0 ? (
            <div className="surface-card p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum plano de ação encontrado com os filtros atuais.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredActions.map((act) => {
                const overdue = isActionOverdue(act);
                const bscMeta = act.bscPerspective ? BSC_META[act.bscPerspective] : null;
                return (
                  <div
                    key={act.id}
                    className={`surface-card p-4 space-y-3 border ${
                      overdue
                        ? 'border-rose-300 dark:border-rose-800/80'
                        : 'border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {bscMeta && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${bscMeta.pill}`}
                            >
                              {bscMeta.short}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {act.objectiveCode ? `${act.objectiveCode}: ` : ''}
                            {act.objectiveTitle}
                          </span>
                          {overdue && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                              <AlertTriangle className="w-3 h-3" />
                              Prazo vencido
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {act.title}
                        </h3>

                        {(act.howMethod || act.whyReason) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                            {act.howMethod && (
                              <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  Como:{' '}
                                </span>
                                {act.howMethod}
                              </div>
                            )}
                            {act.whyReason && (
                              <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  Por quê:{' '}
                                </span>
                                {act.whyReason}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canEdit ? (
                          <select
                            value={act.status}
                            onChange={(e) =>
                              handleQuickActionStatus(
                                act.id,
                                e.target.value as StrategicActionStatus,
                              )
                            }
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-transparent cursor-pointer ${ACTION_STATUS_BADGE[act.status]}`}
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

                        <Link
                          to={`/strategy/actions?monitor=${act.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:hover:bg-violet-950 dark:text-violet-300 text-[11px] font-semibold"
                          title="Abrir acompanhamento e histórico completo de movimentações"
                        >
                          <History className="w-3.5 h-3.5" />
                          Histórico
                          {(act.updatesCount ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-violet-200/80 dark:bg-violet-800 text-[10px]">
                              {act.updatesCount}
                            </span>
                          )}
                        </Link>

                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditAction(act)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Editar ação"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAction(act.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Excluir ação"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Rodapé da Ação: Progresso + Metadados */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
                        {act.responsibleUserName && (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5" />
                            {act.responsibleUserName}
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
                      </div>

                      <div className="flex items-center gap-2 sm:w-44">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-500"
                            style={{ width: `${act.progressPercent}%` }}
                          />
                        </div>
                        <span className="font-bold text-slate-700 dark:text-slate-200 w-9 text-right">
                          {act.progressPercent}%
                        </span>
                      </div>
                    </div>

                    {act.evidenceNotes && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 rounded-lg">
                        <strong>Evidência / Retorno:</strong> {act.evidenceNotes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 5: RESUMO EXECUTIVO ==================== */}
      {activeTab === 'summary' && (
        <div className="space-y-5">
          {/* KPIs do Resumo */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Progresso Geral</div>
              <div className="mt-1 text-2xl font-bold text-violet-600 dark:text-violet-400">
                {plan.overallProgress}%
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-violet-500 to-purple-500"
                  style={{ width: `${plan.overallProgress}%` }}
                />
              </div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Participantes</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {plan.participants.length}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">membros no comitê</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Matriz SWOT</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                {plan.swotItems.length}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {swotByQuadrant.STRENGTH.length}F · {swotByQuadrant.WEAKNESS.length}Fr ·{' '}
                {swotByQuadrant.OPPORTUNITY.length}O · {swotByQuadrant.THREAT.length}A
              </div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Objetivos BSC</div>
              <div className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
                {plan.objectives.length}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {plan.objectives.filter((o) => o.status === 'CONCLUIDO').length} concluídos ·{' '}
                {plan.objectives.filter((o) => o.status === 'EM_RISCO').length} em risco
              </div>
            </div>
            <div className="surface-card p-4 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Planos de Ação</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {plan.actionsCompletedCount}/{plan.actionsCount}
              </div>
              <div className="mt-1 text-[10px] text-rose-600 dark:text-rose-400">
                {overdueActions.length} em atraso
              </div>
            </div>
          </div>

          {/* Identidade Estratégica (Missão, Visão, Valores) */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-500" />
                Diretrizes Institucionais (Missão, Visão e Valores)
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={openEditPlan}
                  className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Editar diretrizes
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                <div className="text-[10px] uppercase tracking-wider font-bold text-violet-600 dark:text-violet-400">
                  Missão
                </div>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {plan.mission || 'Não informada.'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                <div className="text-[10px] uppercase tracking-wider font-bold text-sky-600 dark:text-sky-400">
                  Visão
                </div>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {plan.vision || 'Não informada.'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
                <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-600 dark:text-emerald-400">
                  Valores
                </div>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {plan.valuesText || 'Não informados.'}
                </p>
              </div>
            </div>
            {plan.description && (
              <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">{plan.description}</p>
            )}
          </div>

          {/* Mapa Estratégico BSC */}
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-violet-500" />
                  Mapa Estratégico — Balanced Scorecard (BSC)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Visão consolidada das 4 perspectivas estratégicas e evolução de cada objetivo.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {BSC_PERSPECTIVES.map((persp) => {
                const meta = BSC_META[persp];
                const Icon = meta.icon;
                const list = objectivesByPerspective[persp];
                const avg =
                  list.length > 0
                    ? Math.round(
                        list.reduce((acc, o) => acc + o.progressPercent, 0) / list.length,
                      )
                    : 0;
                return (
                  <div
                    key={persp}
                    className={`rounded-xl border ${meta.border} overflow-hidden`}
                  >
                    <div className={`px-4 py-2.5 flex items-center justify-between gap-3 ${meta.headerBg}`}>
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {BSC_PERSPECTIVE_LABELS[persp]}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          ({list.length} {list.length === 1 ? 'objetivo' : 'objetivos'})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-1.5 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full bg-gradient-to-r ${meta.bar}`}
                            style={{ width: `${avg}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 w-8 text-right">
                          {avg}%
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-white/70 dark:bg-slate-950/30">
                      {list.length === 0 ? (
                        <span className="text-[11px] text-slate-400">
                          Sem objetivos nesta perspectiva.
                        </span>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                          {list.map((o) => (
                            <div
                              key={o.id}
                              className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-mono font-bold text-slate-500">
                                  {o.code || 'OBJ'}
                                </span>
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-semibold ${OBJ_STATUS_BADGE[o.status]}`}
                                >
                                  {STRATEGIC_OBJECTIVE_STATUS_LABELS[o.status]}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                                {o.title}
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-slate-500">
                                <span>
                                  {o.actionsCompletedCount}/{o.actionsCount} ações
                                </span>
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {o.progressPercent}%
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Resumo SWOT + Ações em Atenção */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="surface-card p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Grid2x2 className="w-4 h-4 text-violet-500" />
                Resumo da Matriz SWOT (Alto / Crítico)
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {SWOT_QUADRANTS.map((q) => (
                  <div
                    key={q}
                    className={`p-3 rounded-xl border ${SWOT_META[q].cardBorder} ${SWOT_META[q].headerBg}`}
                  >
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                      {SWOT_QUADRANT_LABELS[q]}
                    </div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {swotByQuadrant[q].length}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 pt-1">
                {plan.swotItems.filter((i) => i.impactLevel === 'ALTO' || i.impactLevel === 'CRITICO')
                  .length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Nenhum fator SWOT classificado como Alto ou Crítico.
                  </p>
                ) : (
                  plan.swotItems
                    .filter((i) => i.impactLevel === 'ALTO' || i.impactLevel === 'CRITICO')
                    .slice(0, 6)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span
                            className={`inline-block mr-2 px-1.5 py-0.2 rounded text-[10px] font-semibold ${SWOT_META[item.quadrant].badgeBg}`}
                          >
                            {SWOT_QUADRANT_LABELS[item.quadrant]}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200">{item.title}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${IMPACT_BADGE[item.impactLevel]}`}
                        >
                          {NC_RISK_LABELS[item.impactLevel]}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="surface-card p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Acompanhamento de Ações & Equipe
              </h2>

              {overdueActions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Ações em atraso ({overdueActions.length})
                  </div>
                  {overdueActions.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium text-rose-900 dark:text-rose-200">
                        {a.title}
                      </span>
                      <span className="text-[10px] text-rose-700 dark:text-rose-300 shrink-0">
                        {a.dueDate ? formatDateBr(a.dueDate) : 'Atrasada'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Participantes do Ciclo ({plan.participants.length})
                </div>
                {plan.participants.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Nenhum participante cadastrado.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {plan.participants.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <span className="font-semibold">{p.name}</span>
                        <span className="text-slate-400">• {p.roleInPlan}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL EDITAR PLANEJAMENTO ==================== */}
      {editPlanOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Editar Planejamento Estratégico
              </h2>
              <button
                type="button"
                onClick={() => setEditPlanOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título *
                  </label>
                  <input
                    type="text"
                    required
                    value={planForm.title}
                    onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ciclo
                  </label>
                  <input
                    type="text"
                    value={planForm.cycleLabel}
                    onChange={(e) => setPlanForm({ ...planForm, cycleLabel: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={planForm.status}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, status: e.target.value as StrategicPlanStatus })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {STRATEGIC_PLAN_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STRATEGIC_PLAN_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Início
                  </label>
                  <input
                    type="date"
                    value={planForm.startDate}
                    onChange={(e) => setPlanForm({ ...planForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Término
                  </label>
                  <input
                    type="date"
                    value={planForm.endDate}
                    onChange={(e) => setPlanForm({ ...planForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Patrocinador / Coordenador
                </label>
                <SearchableUserSelect
                  users={users}
                  value={planForm.sponsorUserId}
                  onChange={(val) => setPlanForm({ ...planForm, sponsorUserId: val })}
                  placeholder="Selecione o coordenador..."
                  emptyLabel="Sem coordenador"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Missão
                  </label>
                  <textarea
                    rows={2}
                    value={planForm.mission}
                    onChange={(e) => setPlanForm({ ...planForm, mission: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Visão
                  </label>
                  <textarea
                    rows={2}
                    value={planForm.vision}
                    onChange={(e) => setPlanForm({ ...planForm, vision: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Valores
                </label>
                <input
                  type="text"
                  value={planForm.valuesText}
                  onChange={(e) => setPlanForm({ ...planForm, valuesText: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição / Observações
                </label>
                <textarea
                  rows={2}
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditPlanOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL PARTICIPANTE ==================== */}
      {partModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingPartId ? 'Editar Participante' : 'Adicionar Participante'}
              </h2>
              <button
                type="button"
                onClick={() => setPartModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveParticipant} className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Vincular Usuário do Sistema (opcional)
                </label>
                <SearchableUserSelect
                  users={users}
                  value={partForm.userId}
                  onChange={handleSelectParticipantUser}
                  placeholder="Buscar colaborador cadastrado..."
                  emptyLabel="Participante externo / manual"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={partForm.name}
                    onChange={(e) => setPartForm({ ...partForm, name: e.target.value })}
                    placeholder="Nome do participante"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Papel no Planejamento *
                  </label>
                  <input
                    type="text"
                    required
                    value={partForm.roleInPlan}
                    onChange={(e) => setPartForm({ ...partForm, roleInPlan: e.target.value })}
                    placeholder="Ex.: Diretor Clínico, Líder de Setor, Facilitador"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor / Área
                  </label>
                  <select
                    value={partForm.departmentId}
                    onChange={(e) => setPartForm({ ...partForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Sem setor específico / Externo</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={partForm.email}
                    onChange={(e) => setPartForm({ ...partForm, email: e.target.value })}
                    placeholder="contato@hospital.com.br"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Responsabilidades / Observações
                </label>
                <textarea
                  rows={2}
                  value={partForm.notes}
                  onChange={(e) => setPartForm({ ...partForm, notes: e.target.value })}
                  placeholder="Área de contribuição, comitê, participação nas reuniões..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPartModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Participante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL SWOT ==================== */}
      {swotModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingSwotId ? 'Editar Item SWOT' : 'Novo Item da Matriz SWOT'}
              </h2>
              <button
                type="button"
                onClick={() => setSwotModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSwot} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Quadrante SWOT *
                  </label>
                  <select
                    value={swotForm.quadrant}
                    onChange={(e) =>
                      setSwotForm({ ...swotForm, quadrant: e.target.value as SwotQuadrant })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {SWOT_QUADRANTS.map((q) => (
                      <option key={q} value={q}>
                        {SWOT_QUADRANT_LABELS[q]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível de Impacto
                  </label>
                  <select
                    value={swotForm.impactLevel}
                    onChange={(e) =>
                      setSwotForm({ ...swotForm, impactLevel: e.target.value as NcRiskLevel })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {NC_RISK_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {NC_RISK_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Fator Identificado *
                </label>
                <input
                  type="text"
                  required
                  value={swotForm.title}
                  onChange={(e) => setSwotForm({ ...swotForm, title: e.target.value })}
                  placeholder="Ex.: Corpo clínico especializado em cirurgias de alta complexidade"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Setor Relacionado (opcional)
                </label>
                <select
                  value={swotForm.departmentId}
                  onChange={(e) => setSwotForm({ ...swotForm, departmentId: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Institucional / Geral</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Detalhamento / Evidência
                </label>
                <textarea
                  rows={3}
                  value={swotForm.description}
                  onChange={(e) => setSwotForm({ ...swotForm, description: e.target.value })}
                  placeholder="Explique o contexto e por que esse fator é relevante..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSwotModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Item SWOT'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL OBJETIVO (BSC) ==================== */}
      {objModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingObjId ? 'Editar Objetivo Estratégico (BSC)' : 'Novo Objetivo Estratégico (BSC)'}
              </h2>
              <button
                type="button"
                onClick={() => setObjModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveObjective} className="p-5 overflow-y-auto space-y-4">
              {/* Seleção Visual da Perspectiva BSC */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Perspectiva do Balanced Scorecard (BSC) *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BSC_PERSPECTIVES.map((p) => {
                    const meta = BSC_META[p];
                    const Icon = meta.icon;
                    const selected = objForm.bscPerspective === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setObjForm({ ...objForm, bscPerspective: p })}
                        className={`p-2.5 rounded-xl border text-left transition-all ${
                          selected
                            ? `${meta.pill} ring-2 ring-violet-500`
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                        }`}
                      >
                        <Icon className="w-4 h-4 mb-1" />
                        <div className="text-[11px] font-bold leading-tight">{meta.short}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código (auto)
                  </label>
                  <input
                    type="text"
                    value={objForm.code}
                    onChange={(e) => setObjForm({ ...objForm, code: e.target.value })}
                    placeholder="OBJ-01"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título do Objetivo Estratégico *
                  </label>
                  <input
                    type="text"
                    required
                    value={objForm.title}
                    onChange={(e) => setObjForm({ ...objForm, title: e.target.value })}
                    placeholder="Ex.: Elevar o índice de satisfação (NPS) dos pacientes para acima de 85%"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição / Escopo
                </label>
                <textarea
                  rows={2}
                  value={objForm.description}
                  onChange={(e) => setObjForm({ ...objForm, description: e.target.value })}
                  placeholder="Detalhe o que se espera alcançar com este objetivo..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Indicador de Medição (KPI)
                  </label>
                  <input
                    type="text"
                    value={objForm.indicatorName}
                    onChange={(e) => setObjForm({ ...objForm, indicatorName: e.target.value })}
                    placeholder="Ex.: Taxa de NPS Mensal / Margem EBITDA"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Meta Esperada
                  </label>
                  <input
                    type="text"
                    value={objForm.targetDescription}
                    onChange={(e) => setObjForm({ ...objForm, targetDescription: e.target.value })}
                    placeholder="Ex.: >= 85% até Dez/2026"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor Responsável
                  </label>
                  <select
                    value={objForm.departmentId}
                    onChange={(e) => setObjForm({ ...objForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Institucional / Multissetorial</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Responsável pelo Objetivo
                  </label>
                  <SearchableUserSelect
                    users={users}
                    value={objForm.ownerUserId}
                    onChange={(val) => setObjForm({ ...objForm, ownerUserId: val })}
                    placeholder="Selecionar responsável..."
                    emptyLabel="Não definido"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={objForm.status}
                    onChange={(e) =>
                      setObjForm({
                        ...objForm,
                        status: e.target.value as StrategicObjectiveStatus,
                        ...(e.target.value === 'CONCLUIDO' ? { progressPercent: 100 } : {}),
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {STRATEGIC_OBJECTIVE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STRATEGIC_OBJECTIVE_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prazo
                  </label>
                  <input
                    type="date"
                    value={objForm.dueDate}
                    onChange={(e) => setObjForm({ ...objForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Progresso ({objForm.progressPercent}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={objForm.progressPercent}
                    onChange={(e) =>
                      setObjForm({ ...objForm, progressPercent: Number(e.target.value) })
                    }
                    className="w-full accent-violet-600 mt-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setObjModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Objetivo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL PLANO DE AÇÃO ==================== */}
      {actModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingActId ? 'Editar Plano de Ação' : 'Novo Plano de Ação'}
              </h2>
              <button
                type="button"
                onClick={() => setActModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAction} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Objetivo Estratégico Vinculado *
                </label>
                <select
                  required
                  value={actForm.objectiveId}
                  onChange={(e) => setActForm({ ...actForm, objectiveId: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Selecione um objetivo...</option>
                  {plan.objectives.map((o) => (
                    <option key={o.id} value={o.id}>
                      [{o.code || 'OBJ'} • {BSC_META[o.bscPerspective].short}] {o.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  O quê — Descrição da Ação *
                </label>
                <input
                  type="text"
                  required
                  value={actForm.title}
                  onChange={(e) => setActForm({ ...actForm, title: e.target.value })}
                  placeholder="Ex.: Implantar pesquisa digital pós-atendimento via WhatsApp"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Como — Método / Etapas
                  </label>
                  <textarea
                    rows={2}
                    value={actForm.howMethod}
                    onChange={(e) => setActForm({ ...actForm, howMethod: e.target.value })}
                    placeholder="Passos práticos para executar a ação..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Por quê — Justificativa / Impacto
                  </label>
                  <textarea
                    rows={2}
                    value={actForm.whyReason}
                    onChange={(e) => setActForm({ ...actForm, whyReason: e.target.value })}
                    placeholder="Qual ganho ou resultado essa ação entrega..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Quem — Responsável
                  </label>
                  <SearchableUserSelect
                    users={users}
                    value={actForm.responsibleUserId}
                    onChange={(val) => setActForm({ ...actForm, responsibleUserId: val })}
                    placeholder="Selecionar responsável..."
                    emptyLabel="Não definido"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor Executor
                  </label>
                  <select
                    value={actForm.departmentId}
                    onChange={(e) => setActForm({ ...actForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Sem setor específico</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    value={actForm.startDate}
                    onChange={(e) => setActForm({ ...actForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prazo (Quando)
                  </label>
                  <input
                    type="date"
                    value={actForm.dueDate}
                    onChange={(e) => setActForm({ ...actForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Custo Estimado (Quanto)
                  </label>
                  <input
                    type="text"
                    value={actForm.estimatedCost}
                    onChange={(e) => setActForm({ ...actForm, estimatedCost: e.target.value })}
                    placeholder="Ex.: R$ 5.000,00 ou Sem custo"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={actForm.status}
                    onChange={(e) =>
                      setActForm({
                        ...actForm,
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
                    Progresso ({actForm.progressPercent}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={actForm.progressPercent}
                    onChange={(e) =>
                      setActForm({ ...actForm, progressPercent: Number(e.target.value) })
                    }
                    className="w-full accent-violet-600 mt-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Evidências / Observações de Execução
                </label>
                <textarea
                  rows={2}
                  value={actForm.evidenceNotes}
                  onChange={(e) => setActForm({ ...actForm, evidenceNotes: e.target.value })}
                  placeholder="Registre entregas realizadas, atas, resultados parciais..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Plano de Ação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
