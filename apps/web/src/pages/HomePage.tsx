import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BellRing,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Compass,
  FileCheck2,
  Layers,
  ListChecks,
  MessageSquareHeart,
  Settings2,
  ShieldAlert,
  Sparkles,
  Target,
  Workflow,
} from 'lucide-react';
import {
  AccreditationManualSummaryDto,
  DemandSummaryDto,
  MeetingMinuteDto,
  NC_STAGE_LABELS,
  OMBUDSMAN_STAGE_LABELS,
  OmbudsmanSummaryDto,
  ProcessDocumentDto,
  QualityProcessSummaryDto,
  QualityRecordSummaryDto,
  ROLE_LABELS,
  STRATEGIC_PLAN_STATUS_LABELS,
  StrategicActionPlanDto,
  StrategicPlanSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import {
  getVisibleModuleSections,
  ModuleSectionConfig,
  ModuleSectionId,
} from '../config/navigation';

interface HomeData {
  processes: QualityProcessSummaryDto[];
  documents: ProcessDocumentDto[];
  ombudsman: OmbudsmanSummaryDto[];
  quality: QualityRecordSummaryDto[];
  strategicPlans: StrategicPlanSummaryDto[];
  strategicActions: StrategicActionPlanDto[];
  accreditationManuals: AccreditationManualSummaryDto[];
  meetingMinutes: MeetingMinuteDto[];
  demands: DemandSummaryDto[];
  loaded: {
    processes: boolean;
    documents: boolean;
    ombudsman: boolean;
    quality: boolean;
    strategicPlans: boolean;
    strategicActions: boolean;
    accreditation: boolean;
    meetingMinutes: boolean;
    demands: boolean;
  };
}

interface AttentionItem {
  id: string;
  kind: 'ACTION_OVERDUE' | 'ACTION_SOON' | 'RNC' | 'OMBUDSMAN' | 'DOC_REVIEW';
  severity: 'critical' | 'warning' | 'info';
  badge: string;
  code?: string | null;
  title: string;
  subtitle: string;
  to: string;
  sortWeight: number;
}

const INITIAL_DATA: HomeData = {
  processes: [],
  documents: [],
  ombudsman: [],
  quality: [],
  strategicPlans: [],
  strategicActions: [],
  accreditationManuals: [],
  meetingMinutes: [],
  demands: [],
  loaded: {
    processes: false,
    documents: false,
    ombudsman: false,
    quality: false,
    strategicPlans: false,
    strategicActions: false,
    accreditation: false,
    meetingMinutes: false,
    demands: false,
  },
};

const SECTION_STYLES: Record<
  ModuleSectionConfig['accent'],
  {
    topBar: string;
    iconBox: string;
    badge: string;
    itemHover: string;
    itemIcon: string;
    statChip: string;
  }
> = {
  emerald: {
    topBar: 'from-emerald-500 via-teal-500 to-cyan-500',
    iconBox:
      'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    badge:
      'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70',
    itemHover:
      'hover:border-emerald-300/90 hover:bg-emerald-50/50 dark:hover:border-emerald-700/70 dark:hover:bg-emerald-950/30',
    itemIcon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300',
    statChip:
      'bg-emerald-50/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70',
  },
  violet: {
    topBar: 'from-violet-600 via-purple-500 to-fuchsia-500',
    iconBox:
      'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
    badge:
      'bg-violet-100/90 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70',
    itemHover:
      'hover:border-violet-300/90 hover:bg-violet-50/50 dark:hover:border-violet-700/70 dark:hover:bg-violet-950/30',
    itemIcon: 'bg-violet-50 text-violet-600 dark:bg-violet-950/70 dark:text-violet-300',
    statChip:
      'bg-violet-50/90 text-violet-800 border-violet-200/80 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-800/70',
  },
  amber: {
    topBar: 'from-amber-500 via-orange-500 to-yellow-500',
    iconBox:
      'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    badge:
      'bg-amber-100/90 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70',
    itemHover:
      'hover:border-amber-300/90 hover:bg-amber-50/50 dark:hover:border-amber-700/70 dark:hover:bg-amber-950/30',
    itemIcon: 'bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-300',
    statChip:
      'bg-amber-50/90 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70',
  },
  indigo: {
    topBar: 'from-indigo-600 via-indigo-500 to-sky-400',
    iconBox:
      'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    badge:
      'bg-indigo-100/90 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70',
    itemHover:
      'hover:border-indigo-300/90 hover:bg-indigo-50/50 dark:hover:border-indigo-700/70 dark:hover:bg-indigo-950/30',
    itemIcon: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300',
    statChip:
      'bg-indigo-50/90 text-indigo-800 border-indigo-200/80 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/70',
  },
  slate: {
    topBar: 'from-slate-600 via-slate-500 to-slate-400',
    iconBox:
      'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-700',
    badge:
      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    itemHover:
      'hover:border-slate-300 hover:bg-slate-50/90 dark:hover:border-slate-700 dark:hover:bg-slate-800/50',
    itemIcon: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    statChip:
      'bg-slate-100/90 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700',
  },
};

const SECTION_ICONS: Record<ModuleSectionId, React.ElementType> = {
  quality: ShieldAlert,
  strategy: Compass,
  accreditation: Award,
  information: ClipboardList,
  settings: Settings2,
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function formatTodayPtBr(): string {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function isActionOverdue(a: StrategicActionPlanDto): boolean {
  if (a.status === 'CONCLUIDA' || a.status === 'CANCELADA') return false;
  if (a.status === 'ATRASADA') return true;
  if (!a.dueDate) return false;
  return new Date(a.dueDate).getTime() < Date.now();
}

function isActionDueSoon(a: StrategicActionPlanDto): boolean {
  if (a.status === 'CONCLUIDA' || a.status === 'CANCELADA') return false;
  if (!a.dueDate) return false;
  const diff = new Date(a.dueDate).getTime() - Date.now();
  return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
}

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<HomeData>(INITIAL_DATA);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [
        processesRes,
        docsRes,
        ombRes,
        qualityRes,
        strategyRes,
        strategyActionsRes,
        accreditationRes,
        minutesRes,
        demandsRes,
      ] = await Promise.allSettled([
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes'),
        apiFetch<ProcessDocumentDto[]>('/quality-documents'),
        apiFetch<{ items: OmbudsmanSummaryDto[] }>('/quality-ombudsman'),
        apiFetch<{ items: QualityRecordSummaryDto[] }>('/quality'),
        apiFetch<StrategicPlanSummaryDto[]>('/strategic-plans'),
        apiFetch<StrategicActionPlanDto[]>('/strategic-actions'),
        apiFetch<AccreditationManualSummaryDto[]>('/accreditation/manuals'),
        apiFetch<MeetingMinuteDto[]>('/meeting-minutes'),
        apiFetch<DemandSummaryDto[]>('/demands'),
      ]);

      if (!active) return;

      setData({
        processes:
          processesRes.status === 'fulfilled' && Array.isArray(processesRes.value)
            ? processesRes.value
            : [],
        documents:
          docsRes.status === 'fulfilled' && Array.isArray(docsRes.value) ? docsRes.value : [],
        ombudsman:
          ombRes.status === 'fulfilled' && Array.isArray(ombRes.value?.items)
            ? ombRes.value.items
            : [],
        quality:
          qualityRes.status === 'fulfilled' && Array.isArray(qualityRes.value?.items)
            ? qualityRes.value.items
            : [],
        strategicPlans:
          strategyRes.status === 'fulfilled' && Array.isArray(strategyRes.value)
            ? strategyRes.value
            : [],
        strategicActions:
          strategyActionsRes.status === 'fulfilled' && Array.isArray(strategyActionsRes.value)
            ? strategyActionsRes.value
            : [],
        accreditationManuals:
          accreditationRes.status === 'fulfilled' && Array.isArray(accreditationRes.value)
            ? accreditationRes.value
            : [],
        meetingMinutes:
          minutesRes.status === 'fulfilled' && Array.isArray(minutesRes.value)
            ? minutesRes.value
            : [],
        demands:
          demandsRes.status === 'fulfilled' && Array.isArray(demandsRes.value)
            ? demandsRes.value
            : [],
        loaded: {
          processes: processesRes.status === 'fulfilled',
          documents: docsRes.status === 'fulfilled',
          ombudsman: ombRes.status === 'fulfilled',
          quality: qualityRes.status === 'fulfilled',
          strategicPlans: strategyRes.status === 'fulfilled',
          strategicActions: strategyActionsRes.status === 'fulfilled',
          accreditation: accreditationRes.status === 'fulfilled',
          meetingMinutes: minutesRes.status === 'fulfilled',
          demands: demandsRes.status === 'fulfilled',
        },
      });
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  // Métricas derivadas
  const metrics = useMemo(() => {
    const now = Date.now();
    const in30Days = now + 30 * 24 * 60 * 60 * 1000;

    const processesHighRisk = data.processes.filter(
      (p) => p.highestRiskLevel === 'CRITICO' || p.highestRiskLevel === 'ALTO',
    ).length;

    const docsDueOrExpired = data.documents.filter((d) => {
      if (!d.reviewDueDate || d.status === 'OBSOLETO') return false;
      return new Date(d.reviewDueDate).getTime() <= in30Days;
    });
    const docsExpired = docsDueOrExpired.filter(
      (d) => d.reviewDueDate && new Date(d.reviewDueDate).getTime() < now,
    ).length;

    const ombOpen = data.ombudsman.filter((i) => i.stage !== 'CONCLUIDA');
    const ombAwaitingContact = ombOpen.filter(
      (i) => i.stage === 'AGUARDANDO_CONTATO_PACIENTE',
    ).length;

    const rncOpen = data.quality.filter((i) => i.stage !== 'ENCERRADA');
    const rncTriage = rncOpen.filter((i) => i.stage === 'TRIAGEM_QUALIDADE').length;

    const activePlans = data.strategicPlans.filter(
      (p) => p.status === 'ATIVO' || p.status === 'EM_ELABORACAO' || p.status === 'EM_REVISAO',
    );
    const totalObjectives = data.strategicPlans.reduce((acc, p) => acc + p.objectivesCount, 0);
    const avgPlanProgress =
      activePlans.length > 0
        ? Math.round(activePlans.reduce((acc, p) => acc + p.overallProgress, 0) / activePlans.length)
        : 0;

    const activeActions = data.strategicActions.filter((a) => a.status !== 'CANCELADA');
    const actionsOpen = activeActions.filter((a) => a.status !== 'CONCLUIDA');
    const actionsCompleted = activeActions.filter((a) => a.status === 'CONCLUIDA').length;
    const actionsOverdue = activeActions.filter((a) => isActionOverdue(a));
    const actionsInProgress = activeActions.filter(
      (a) => a.status === 'EM_ANDAMENTO' && !isActionOverdue(a),
    ).length;
    const actionsPending = activeActions.filter(
      (a) => a.status === 'PENDENTE' && !isActionOverdue(a),
    ).length;
    const actionsCompletionRate =
      activeActions.length > 0 ? Math.round((actionsCompleted / activeActions.length) * 100) : 0;

    const demandsOpen = data.demands.filter(
      (d) => d.status !== 'CONCLUIDA' && d.status !== 'CANCELADA',
    ).length;

    return {
      processesHighRisk,
      docsDueOrExpired,
      docsExpired,
      ombOpen,
      ombAwaitingContact,
      rncOpen,
      rncTriage,
      activePlans,
      totalObjectives,
      avgPlanProgress,
      activeActionsCount: activeActions.length,
      actionsOpenCount: actionsOpen.length,
      actionsCompleted,
      actionsOverdue,
      actionsInProgress,
      actionsPending,
      actionsCompletionRate,
      demandsOpen,
    };
  }, [data]);

  // Feed consolidado de pendências e alertas prioritários
  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    for (const a of metrics.actionsOverdue) {
      items.push({
        id: `act-over-${a.id}`,
        kind: 'ACTION_OVERDUE',
        severity: 'critical',
        badge: 'Ação Atrasada',
        code: a.code,
        title: a.title,
        subtitle: `${a.responsibleUserName || a.departmentName || 'Sem responsável'}${a.dueDate ? ` • Prazo ${formatDateBr(a.dueDate)}` : ''}`,
        to: `/strategy/actions?monitor=${a.id}`,
        sortWeight: 100,
      });
    }

    for (const rnc of metrics.rncOpen) {
      items.push({
        id: `rnc-${rnc.id}`,
        kind: 'RNC',
        severity: rnc.stage === 'TRIAGEM_QUALIDADE' ? 'critical' : 'warning',
        badge: 'RNC Aberta',
        code: rnc.code,
        title: rnc.title,
        subtitle: `${NC_STAGE_LABELS[rnc.stage]}${rnc.targetDepartmentName ? ` • ${rnc.targetDepartmentName}` : ''}`,
        to: `/quality/${rnc.id}`,
        sortWeight: rnc.stage === 'TRIAGEM_QUALIDADE' ? 95 : 80,
      });
    }

    for (const omb of metrics.ombOpen) {
      items.push({
        id: `omb-${omb.id}`,
        kind: 'OMBUDSMAN',
        severity: omb.stage === 'AGUARDANDO_CONTATO_PACIENTE' ? 'critical' : 'warning',
        badge: 'Ouvidoria',
        code: omb.code,
        title: omb.title,
        subtitle: `${OMBUDSMAN_STAGE_LABELS[omb.stage]}${omb.departmentName ? ` • ${omb.departmentName}` : ''}`,
        to: `/quality/ombudsman/${omb.id}`,
        sortWeight: omb.stage === 'AGUARDANDO_CONTATO_PACIENTE' ? 92 : 78,
      });
    }

    for (const doc of metrics.docsDueOrExpired) {
      const expired = doc.reviewDueDate && new Date(doc.reviewDueDate).getTime() < Date.now();
      items.push({
        id: `doc-${doc.id}`,
        kind: 'DOC_REVIEW',
        severity: expired ? 'critical' : 'warning',
        badge: expired ? 'Revisão Vencida' : 'Revisão Próxima',
        code: doc.docCode,
        title: doc.title,
        subtitle: `${doc.appliesToAllDepartments ? 'Todos os Setores' : doc.departmentName || 'Documento'}${doc.reviewDueDate ? ` • Revisão ${formatDateBr(doc.reviewDueDate)}` : ''}`,
        to: '/quality/documents',
        sortWeight: expired ? 88 : 65,
      });
    }

    for (const a of data.strategicActions) {
      if (!isActionOverdue(a) && isActionDueSoon(a)) {
        items.push({
          id: `act-soon-${a.id}`,
          kind: 'ACTION_SOON',
          severity: 'info',
          badge: 'Ação vence em breve',
          code: a.code,
          title: a.title,
          subtitle: `${a.responsibleUserName || a.departmentName || 'Sem responsável'}${a.dueDate ? ` • Prazo ${formatDateBr(a.dueDate)}` : ''}`,
          to: `/strategy/actions?monitor=${a.id}`,
          sortWeight: 70,
        });
      }
    }

    return items.sort((x, y) => y.sortWeight - x.sortWeight);
  }, [metrics, data.strategicActions]);

  if (!user) return null;

  const sections = getVisibleModuleSections(user.role);
  const firstName = user.name.trim().split(' ')[0] || user.name;
  const totalCriticalPending =
    metrics.rncOpen.length + metrics.ombOpen.length + metrics.actionsOverdue.length;

  // Mini-contador por item do menu dentro dos cartões de módulo
  const getItemBadge = (to: string): { label: string; tone?: 'alert' | 'neutral' } | null => {
    if (to === '/quality/processes' && data.loaded.processes) {
      return {
        label: `${data.processes.length} ${data.processes.length === 1 ? 'processo' : 'processos'}`,
      };
    }
    if (to === '/quality/documents' && data.loaded.documents) {
      return {
        label: `${data.documents.length} ${data.documents.length === 1 ? 'doc' : 'docs'}`,
        tone: metrics.docsExpired > 0 ? 'alert' : 'neutral',
      };
    }
    if (to === '/quality/ombudsman' && data.loaded.ombudsman) {
      return {
        label:
          metrics.ombOpen.length > 0
            ? `${metrics.ombOpen.length} aberta${metrics.ombOpen.length === 1 ? '' : 's'}`
            : 'Em dia',
        tone: metrics.ombOpen.length > 0 ? 'alert' : 'neutral',
      };
    }
    if (to === '/quality' && data.loaded.quality) {
      return {
        label:
          metrics.rncOpen.length > 0
            ? `${metrics.rncOpen.length} aberta${metrics.rncOpen.length === 1 ? '' : 's'}`
            : 'Em dia',
        tone: metrics.rncOpen.length > 0 ? 'alert' : 'neutral',
      };
    }
    if (to === '/strategy/plans' && data.loaded.strategicPlans) {
      return {
        label: `${data.strategicPlans.length} ${data.strategicPlans.length === 1 ? 'plano' : 'planos'}`,
      };
    }
    if (to === '/strategy/actions' && data.loaded.strategicActions) {
      return {
        label:
          metrics.actionsOverdue.length > 0
            ? `${metrics.actionsOverdue.length} atrasada${metrics.actionsOverdue.length === 1 ? '' : 's'}`
            : `${metrics.actionsOpenCount} em aberto`,
        tone: metrics.actionsOverdue.length > 0 ? 'alert' : 'neutral',
      };
    }
    if (to === '/accreditation' && data.loaded.accreditation) {
      const totalManuals = data.accreditationManuals.length;
      const ncTotal = data.accreditationManuals.reduce((acc, m) => acc + m.naoConformeCount, 0);
      return {
        label:
          ncTotal > 0
            ? `${ncTotal} não conf.`
            : `${totalManuals} ${totalManuals === 1 ? 'manual' : 'manuais'}`,
        tone: ncTotal > 0 ? 'alert' : 'neutral',
      };
    }
    if (to === '/accreditation/minutes' && data.loaded.meetingMinutes) {
      const n = data.meetingMinutes.length;
      return {
        label: `${n} ${n === 1 ? 'ata' : 'atas'}`,
      };
    }
    if (to === '/demands' && data.loaded.demands) {
      return {
        label: `${metrics.demandsOpen} aberta${metrics.demandsOpen === 1 ? '' : 's'}`,
      };
    }
    return null;
  };

  return (
    <div className="space-y-6">
      {/* ==================== 1. HERO EXECUTIVO + ATALHOS ==================== */}
      <section className="surface-card p-5 sm:p-6 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full bg-violet-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/4 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70">
                  <Sparkles className="w-3.5 h-3.5" />
                  Central de Gestão da Qualidade & Estratégia
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatTodayPtBr()}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {getGreeting()}, {firstName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                Acompanhe indicadores em tempo real da{' '}
                <strong className="text-slate-800 dark:text-slate-200">Qualidade</strong>, do{' '}
                <strong className="text-slate-800 dark:text-slate-200">Planejamento Estratégico</strong>{' '}
                e dos{' '}
                <strong className="text-slate-800 dark:text-slate-200">Planos de Ação</strong> em um
                único painel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {ROLE_LABELS[user.role]}
                </span>
                {user.departmentName ? ` • ${user.departmentName}` : ''}
              </div>

              {!loading && totalCriticalPending > 0 ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  {totalCriticalPending}{' '}
                  {totalCriticalPending === 1 ? 'pendência ativa' : 'pendências ativas'}
                </div>
              ) : !loading ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Sem pendências críticas
                </div>
              ) : null}
            </div>
          </div>

          {/* Barra de Atalhos Rápidos */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link
              to="/quality/processes"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-xs"
            >
              <Workflow className="w-3.5 h-3.5" />
              Processos
            </Link>
            <Link
              to="/strategy/plans"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 text-white text-xs font-semibold shadow-xs"
            >
              <Compass className="w-3.5 h-3.5" />
              Planejamento Estratégico
            </Link>
            <Link
              to="/strategy/actions"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-200 dark:border-violet-800/80 bg-violet-50/70 hover:bg-violet-100/70 dark:bg-violet-950/40 dark:hover:bg-violet-950/70 text-violet-800 dark:text-violet-200 text-xs font-semibold"
            >
              <ListChecks className="w-3.5 h-3.5" />
              Planos de Ação
            </Link>
            <Link
              to="/accreditation"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-semibold shadow-xs"
            >
              <Award className="w-3.5 h-3.5" />
              Acreditação (ONA)
            </Link>
            <Link
              to="/quality/documents"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 hover:bg-slate-50 dark:bg-slate-900/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-sky-500" />
              Documentos
            </Link>
            <Link
              to="/quality/ombudsman"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 hover:bg-slate-50 dark:bg-slate-900/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              <MessageSquareHeart className="w-3.5 h-3.5 text-purple-500" />
              Ouvidoria
            </Link>
            <Link
              to="/quality"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 hover:bg-slate-50 dark:bg-slate-900/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              Não Conformidades
            </Link>
          </div>
        </div>
      </section>

      {/* ==================== 2. PAINEL DE INDICADORES AO VIVO (6 KPIs) ==================== */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <Link
          to="/quality/processes"
          className="surface-card p-4 hover:border-emerald-300 dark:hover:border-emerald-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Processos</span>
            <Workflow className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {data.loaded.processes ? data.processes.length : '—'}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.processesHighRisk > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {metrics.processesHighRisk} com risco alto/crítico
              </span>
            ) : (
              'SIPOC, fluxos e riscos'
            )}
          </div>
        </Link>

        <Link
          to="/quality/documents"
          className="surface-card p-4 hover:border-sky-300 dark:hover:border-sky-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Documentos</span>
            <FileCheck2 className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {data.loaded.documents ? data.documents.length : '—'}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.docsExpired > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {metrics.docsExpired} revisão vencida
              </span>
            ) : metrics.docsDueOrExpired.length > 0 ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                {metrics.docsDueOrExpired.length} vencem em 30d
              </span>
            ) : (
              'Revisões em dia'
            )}
          </div>
        </Link>

        <Link
          to="/quality/ombudsman"
          className="surface-card p-4 hover:border-purple-300 dark:hover:border-purple-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Ouvidoria</span>
            <MessageSquareHeart className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {data.loaded.ombudsman ? metrics.ombOpen.length : '—'}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.ombAwaitingContact > 0 ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                {metrics.ombAwaitingContact} aguard. paciente
              </span>
            ) : (
              `${data.ombudsman.length} registradas`
            )}
          </div>
        </Link>

        <Link
          to="/quality"
          className="surface-card p-4 hover:border-amber-300 dark:hover:border-amber-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>RNCs Abertas</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {data.loaded.quality ? metrics.rncOpen.length : '—'}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.rncTriage > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {metrics.rncTriage} em triagem
              </span>
            ) : (
              `${data.quality.length} no total`
            )}
          </div>
        </Link>

        <Link
          to="/strategy/plans"
          className="surface-card p-4 hover:border-violet-300 dark:hover:border-violet-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Estratégico</span>
            <Compass className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-violet-700 dark:text-violet-300">
              {data.loaded.strategicPlans ? data.strategicPlans.length : '—'}
            </span>
            {data.strategicPlans.length > 0 && (
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                • {metrics.avgPlanProgress}%
              </span>
            )}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.totalObjectives} objetivos BSC
          </div>
        </Link>

        <Link
          to="/strategy/actions"
          className="surface-card p-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all group"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Planos de Ação</span>
            <ListChecks className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {data.loaded.strategicActions ? metrics.actionsOpenCount : '—'}
            </span>
            <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              {metrics.actionsCompletionRate}% concl.
            </span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {metrics.actionsOverdue.length > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {metrics.actionsOverdue.length} em atraso
              </span>
            ) : (
              `${metrics.activeActionsCount} ações ativas`
            )}
          </div>
        </Link>
      </section>

      {/* ==================== 3. CENTRAL DE ATENÇÃO + RADAR ESTRATÉGICO ==================== */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Coluna Esquerda: Pendências e Alertas Prioritários */}
        <div className="xl:col-span-7 surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Central de Atenção & Pendências
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Itens que exigem acompanhamento em RNCs, Ouvidoria, Documentos e Planos de Ação.
                  </p>
                </div>
              </div>
              {attentionItems.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 shrink-0">
                  {attentionItems.length}
                </span>
              )}
            </div>

            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Verificando pendências e prazos...
              </div>
            ) : attentionItems.length === 0 ? (
              <div className="p-6 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Tudo em dia!
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300/90 mt-0.5">
                    Nenhuma RNC em aberto, ouvidoria pendente, documento vencido ou plano de ação atrasado no momento.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {attentionItems.slice(0, 6).map((item) => (
                  <Link
                    key={item.id}
                    to={item.to}
                    className="group flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 hover:border-violet-300 dark:hover:border-violet-700 transition-all"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${
                            item.severity === 'critical'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : item.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                        {item.code && (
                          <span className="text-[10px] font-mono font-semibold text-slate-500">
                            {item.code}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-violet-700 dark:group-hover:text-violet-300">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {attentionItems.length > 6 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
              <span>Mostrando as 6 prioridades principais de {attentionItems.length}.</span>
              <Link
                to="/strategy/actions"
                className="font-semibold text-violet-600 dark:text-violet-400 hover:underline"
              >
                Ver planos de ação →
              </Link>
            </div>
          )}
        </div>

        {/* Coluna Direita: Radar Estratégico & Execução de Ações */}
        <div className="xl:col-span-5 surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                  <Target className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Radar Estratégico & Execução
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Evolução dos planejamentos BSC e saúde dos planos de ação.
                  </p>
                </div>
              </div>
              <Link
                to="/strategy/plans"
                className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline shrink-0"
              >
                Ver todos
              </Link>
            </div>

            {/* Planejamentos Ativos */}
            {data.strategicPlans.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-2">
                <Compass className="w-6 h-6 text-violet-400 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhum planejamento estratégico cadastrado ainda.
                </p>
                <Link
                  to="/strategy/plans"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold"
                >
                  Criar Planejamento
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.strategicPlans.slice(0, 3).map((plan) => (
                  <Link
                    key={plan.id}
                    to={`/strategy/plans/${plan.id}`}
                    className="block p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 hover:border-violet-300 dark:hover:border-violet-700 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold text-violet-700 dark:text-violet-300">
                            {plan.code}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {STRATEGIC_PLAN_STATUS_LABELS[plan.status]}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {plan.title}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-violet-700 dark:text-violet-300 shrink-0">
                        {plan.overallProgress}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-500"
                        style={{ width: `${plan.overallProgress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{plan.objectivesCount} objetivos BSC</span>
                      <span>
                        {plan.actionsCompletedCount}/{plan.actionsCount} ações concluídas
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Barra Segmentada dos Planos de Ação */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Distribuição dos Planos de Ação ({metrics.activeActionsCount})
              </span>
              <Link
                to="/strategy/actions"
                className="font-semibold text-violet-600 dark:text-violet-400 hover:underline inline-flex items-center gap-1"
              >
                Abrir Kanban
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {metrics.activeActionsCount > 0 ? (
              <>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  {metrics.actionsCompleted > 0 && (
                    <div
                      className="bg-emerald-500 h-full"
                      style={{
                        width: `${(metrics.actionsCompleted / metrics.activeActionsCount) * 100}%`,
                      }}
                      title={`Concluídas: ${metrics.actionsCompleted}`}
                    />
                  )}
                  {metrics.actionsInProgress > 0 && (
                    <div
                      className="bg-sky-500 h-full"
                      style={{
                        width: `${(metrics.actionsInProgress / metrics.activeActionsCount) * 100}%`,
                      }}
                      title={`Em andamento: ${metrics.actionsInProgress}`}
                    />
                  )}
                  {metrics.actionsPending > 0 && (
                    <div
                      className="bg-slate-400 dark:bg-slate-500 h-full"
                      style={{
                        width: `${(metrics.actionsPending / metrics.activeActionsCount) * 100}%`,
                      }}
                      title={`Pendentes: ${metrics.actionsPending}`}
                    />
                  )}
                  {metrics.actionsOverdue.length > 0 && (
                    <div
                      className="bg-rose-500 h-full"
                      style={{
                        width: `${(metrics.actionsOverdue.length / metrics.activeActionsCount) * 100}%`,
                      }}
                      title={`Atrasadas: ${metrics.actionsOverdue.length}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    {metrics.actionsCompleted} concluídas
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-500" />
                    {metrics.actionsInProgress} em andamento
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                    {metrics.actionsPending} pendentes
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    {metrics.actionsOverdue.length} atrasadas
                  </span>
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Nenhum plano de ação ativo cadastrado.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ==================== 4. NAVEGAÇÃO MODULAR (4 ÁREAS DO PORTAL) ==================== */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Módulos do Sistema
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {sections.length} áreas disponíveis para o seu perfil
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {sections.map((section) => {
            const style = SECTION_STYLES[section.accent];
            const SectionIcon = SECTION_ICONS[section.id];

            return (
              <div key={section.id} className="surface-card overflow-hidden flex flex-col">
                <div className={`h-1.5 w-full bg-gradient-to-r ${style.topBar}`} />

                <div className="p-5 space-y-4 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`p-2.5 rounded-xl border shrink-0 ${style.iconBox}`}>
                        <SectionIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {section.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {section.subtitle}
                        </p>
                      </div>
                    </div>
                    {section.badge && (
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${style.badge}`}
                      >
                        {section.badge}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 flex-1">
                    {section.items.map((item) => {
                      const ItemIcon = item.icon;
                      const badge = getItemBadge(item.to);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={`group flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white/70 dark:bg-slate-950/40 transition-all ${style.itemHover}`}
                        >
                          <div className={`p-2 rounded-lg shrink-0 ${style.itemIcon}`}>
                            <ItemIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {item.description}
                            </div>
                          </div>
                          {badge && (
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                badge.tone === 'alert'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {badge.label}
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
