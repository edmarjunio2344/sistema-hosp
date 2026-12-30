import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Sparkles,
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
  StrategicActionPlanDto,
  StrategicPlanSummaryDto,
  TaskSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import {
  getSectionEntryPath,
  getVisibleModuleSections,
  ModuleSectionConfig,
  ModuleSectionId,
} from '../config/navigation';

interface HomeData {
  tasks: TaskSummaryDto[];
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
    tasks: boolean;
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
  severity: 'critical' | 'warning' | 'info';
  badge: string;
  code?: string | null;
  title: string;
  subtitle: string;
  to: string;
  sortWeight: number;
}

interface SectionStat {
  label: string;
  value: string;
  tone?: 'alert' | 'success' | 'neutral';
}

const INITIAL_DATA: HomeData = {
  tasks: [],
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
    tasks: false,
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
    cardHover: string;
    enterBtn: string;
    pillHover: string;
    pillIcon: string;
    glow: string;
  }
> = {
  sky: {
    topBar: 'from-sky-500 via-cyan-500 to-blue-600',
    iconBox:
      'bg-sky-600 text-white shadow-md shadow-sky-600/20',
    badge:
      'bg-sky-100/90 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70',
    cardHover:
      'hover:border-sky-300/90 dark:hover:border-sky-700/80 hover:shadow-[0_14px_34px_-16px_rgba(2,132,199,0.28)]',
    enterBtn:
      'bg-sky-600 hover:bg-sky-700 text-white shadow-sm shadow-sky-600/20',
    pillHover:
      'hover:border-sky-300 hover:bg-sky-50/70 dark:hover:border-sky-700 dark:hover:bg-sky-950/40',
    pillIcon: 'text-sky-600 dark:text-sky-400',
    glow: 'bg-sky-500/10',
  },
  emerald: {
    topBar: 'from-emerald-500 via-teal-500 to-cyan-500',
    iconBox:
      'bg-emerald-600 text-white shadow-md shadow-emerald-600/20',
    badge:
      'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70',
    cardHover:
      'hover:border-emerald-300/90 dark:hover:border-emerald-700/80 hover:shadow-[0_14px_34px_-16px_rgba(16,185,129,0.28)]',
    enterBtn:
      'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20',
    pillHover:
      'hover:border-emerald-300 hover:bg-emerald-50/70 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/40',
    pillIcon: 'text-emerald-600 dark:text-emerald-400',
    glow: 'bg-emerald-500/10',
  },
  violet: {
    topBar: 'from-violet-600 via-purple-500 to-fuchsia-500',
    iconBox:
      'bg-violet-600 text-white shadow-md shadow-violet-600/20',
    badge:
      'bg-violet-100/90 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70',
    cardHover:
      'hover:border-violet-300/90 dark:hover:border-violet-700/80 hover:shadow-[0_14px_34px_-16px_rgba(124,58,237,0.28)]',
    enterBtn:
      'bg-violet-600 hover:bg-violet-700 text-white shadow-sm shadow-violet-600/20',
    pillHover:
      'hover:border-violet-300 hover:bg-violet-50/70 dark:hover:border-violet-700 dark:hover:bg-violet-950/40',
    pillIcon: 'text-violet-600 dark:text-violet-400',
    glow: 'bg-violet-500/10',
  },
  amber: {
    topBar: 'from-amber-500 via-orange-500 to-yellow-500',
    iconBox:
      'bg-amber-500 text-white shadow-md shadow-amber-500/20',
    badge:
      'bg-amber-100/90 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70',
    cardHover:
      'hover:border-amber-300/90 dark:hover:border-amber-700/80 hover:shadow-[0_14px_34px_-16px_rgba(245,158,11,0.28)]',
    enterBtn:
      'bg-amber-500 hover:bg-amber-600 text-white shadow-sm shadow-amber-500/20',
    pillHover:
      'hover:border-amber-300 hover:bg-amber-50/70 dark:hover:border-amber-700 dark:hover:bg-amber-950/40',
    pillIcon: 'text-amber-600 dark:text-amber-400',
    glow: 'bg-amber-500/10',
  },
  indigo: {
    topBar: 'from-indigo-600 via-indigo-500 to-sky-400',
    iconBox:
      'bg-indigo-600 text-white shadow-md shadow-indigo-600/20',
    badge:
      'bg-indigo-100/90 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70',
    cardHover:
      'hover:border-indigo-300/90 dark:hover:border-indigo-700/80 hover:shadow-[0_14px_34px_-16px_rgba(79,70,229,0.28)]',
    enterBtn:
      'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/20',
    pillHover:
      'hover:border-indigo-300 hover:bg-indigo-50/70 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40',
    pillIcon: 'text-indigo-600 dark:text-indigo-400',
    glow: 'bg-indigo-500/10',
  },
  slate: {
    topBar: 'from-slate-600 via-slate-500 to-slate-400',
    iconBox:
      'bg-slate-700 text-white shadow-md shadow-slate-700/20',
    badge:
      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    cardHover:
      'hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-[0_14px_34px_-16px_rgba(71,85,105,0.25)]',
    enterBtn:
      'bg-slate-700 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white shadow-sm',
    pillHover:
      'hover:border-slate-300 hover:bg-slate-100/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/60',
    pillIcon: 'text-slate-600 dark:text-slate-400',
    glow: 'bg-slate-500/10',
  },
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

export const HomePage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<HomeData>(INITIAL_DATA);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const isManagerOrAuditor = user.role !== 'FUNCIONARIO';

    (async () => {
      setLoading(true);
      const [
        tasksRes,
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
        apiFetch<TaskSummaryDto[]>('/tasks'),
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes'),
        apiFetch<ProcessDocumentDto[]>('/quality-documents'),
        isManagerOrAuditor
          ? apiFetch<{ items: OmbudsmanSummaryDto[] }>('/quality-ombudsman')
          : Promise.resolve(null),
        apiFetch<{ items: QualityRecordSummaryDto[] }>('/quality'),
        isManagerOrAuditor
          ? apiFetch<StrategicPlanSummaryDto[]>('/strategic-plans')
          : Promise.resolve(null),
        isManagerOrAuditor
          ? apiFetch<StrategicActionPlanDto[]>('/strategic-actions')
          : Promise.resolve(null),
        isManagerOrAuditor
          ? apiFetch<AccreditationManualSummaryDto[]>('/accreditation/manuals')
          : Promise.resolve(null),
        isManagerOrAuditor
          ? apiFetch<MeetingMinuteDto[]>('/meeting-minutes')
          : Promise.resolve(null),
        apiFetch<DemandSummaryDto[]>('/demands'),
      ]);

      if (!active) return;

      setData({
        tasks:
          tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value)
            ? tasksRes.value
            : [],
        processes:
          processesRes.status === 'fulfilled' && Array.isArray(processesRes.value)
            ? processesRes.value
            : [],
        documents:
          docsRes.status === 'fulfilled' && Array.isArray(docsRes.value) ? docsRes.value : [],
        ombudsman:
          ombRes.status === 'fulfilled' && ombRes.value && Array.isArray(ombRes.value.items)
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
          tasks: tasksRes.status === 'fulfilled',
          processes: processesRes.status === 'fulfilled',
          documents: docsRes.status === 'fulfilled',
          ombudsman: isManagerOrAuditor && ombRes.status === 'fulfilled',
          quality: qualityRes.status === 'fulfilled',
          strategicPlans: isManagerOrAuditor && strategyRes.status === 'fulfilled',
          strategicActions: isManagerOrAuditor && strategyActionsRes.status === 'fulfilled',
          accreditation: isManagerOrAuditor && accreditationRes.status === 'fulfilled',
          meetingMinutes: isManagerOrAuditor && minutesRes.status === 'fulfilled',
          demands: demandsRes.status === 'fulfilled',
        },
      });
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [user]);

  const metrics = useMemo(() => {
    const now = Date.now();
    const in30Days = now + 30 * 24 * 60 * 60 * 1000;

    const docsDueOrExpired = data.documents.filter((d) => {
      if (!d.reviewDueDate || d.status === 'OBSOLETO') return false;
      return new Date(d.reviewDueDate).getTime() <= in30Days;
    });
    const docsExpired = docsDueOrExpired.filter(
      (d) => d.reviewDueDate && new Date(d.reviewDueDate).getTime() < now,
    ).length;

    const ombOpen = data.ombudsman.filter((i) => i.stage !== 'CONCLUIDA');
    const rncOpen = data.quality.filter((i) => i.stage !== 'ENCERRADA');

    const activePlans = data.strategicPlans.filter(
      (p) => p.status === 'ATIVO' || p.status === 'EM_ELABORACAO' || p.status === 'EM_REVISAO',
    );
    const avgPlanProgress =
      activePlans.length > 0
        ? Math.round(activePlans.reduce((acc, p) => acc + p.overallProgress, 0) / activePlans.length)
        : 0;

    const activeActions = data.strategicActions.filter((a) => a.status !== 'CANCELADA');
    const actionsOpen = activeActions.filter((a) => a.status !== 'CONCLUIDA');
    const actionsOverdue = activeActions.filter((a) => isActionOverdue(a));

    const accreditationNc = data.accreditationManuals.reduce(
      (acc, m) => acc + m.naoConformeCount,
      0,
    );

    const demandsOpen = data.demands.filter(
      (d) => d.status !== 'CONCLUIDA' && d.status !== 'CANCELADA',
    ).length;

    const tasksActive = data.tasks.filter(
      (t) => t.status !== 'CONCLUIDA' && t.status !== 'CANCELADA',
    );
    const tasksOverdue = tasksActive.filter((t) => t.isOverdue);
    const tasksAwaitingValidation = tasksActive.filter(
      (t) => t.status === 'AGUARDANDO_VALIDACAO',
    );

    return {
      docsDueOrExpired,
      docsExpired,
      ombOpen,
      rncOpen,
      activePlans,
      avgPlanProgress,
      actionsOpenCount: actionsOpen.length,
      actionsOverdue,
      accreditationNc,
      demandsOpen,
      tasksActiveCount: tasksActive.length,
      tasksOverdue,
      tasksAwaitingValidation,
    };
  }, [data]);

  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    for (const t of metrics.tasksOverdue) {
      items.push({
        id: `task-over-${t.id}`,
        severity: 'critical',
        badge: t.overdueDays >= 3 ? `Tarefa ${t.overdueDays}d atraso` : 'Tarefa Atrasada',
        code: t.code,
        title: t.title,
        subtitle: `${t.handledByName || t.assigneeName || `Setor ${t.departmentName || ''}`} • Prazo ${formatDateBr(t.dueDate)}`,
        to: `/tasks/${t.id}`,
        sortWeight: t.overdueDays >= 3 ? 105 : 102,
      });
    }

    for (const t of metrics.tasksAwaitingValidation) {
      items.push({
        id: `task-val-${t.id}`,
        severity: 'warning',
        badge: 'Aguardando Validação',
        code: t.code,
        title: t.title,
        subtitle: `Entregue por ${t.handledByName || t.assigneeName || 'responsável'}`,
        to: `/tasks/${t.id}`,
        sortWeight: 94,
      });
    }

    for (const a of metrics.actionsOverdue) {
      items.push({
        id: `act-over-${a.id}`,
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
        severity: expired ? 'critical' : 'warning',
        badge: expired ? 'Revisão Vencida' : 'Revisão Próxima',
        code: doc.docCode,
        title: doc.title,
        subtitle: `${doc.appliesToAllDepartments ? 'Todos os Setores' : doc.departmentName || 'Documento'}${doc.reviewDueDate ? ` • Revisão ${formatDateBr(doc.reviewDueDate)}` : ''}`,
        to: '/quality/documents',
        sortWeight: expired ? 88 : 65,
      });
    }

    return items.sort((x, y) => y.sortWeight - x.sortWeight);
  }, [metrics]);

  if (!user) return null;

  const sections = getVisibleModuleSections(user.role);
  const firstName = user.name.trim().split(' ')[0] || user.name;
  const totalCriticalPending =
    metrics.tasksOverdue.length +
    metrics.rncOpen.length +
    metrics.ombOpen.length +
    metrics.actionsOverdue.length;

  const getSectionStats = (sectionId: ModuleSectionId): SectionStat[] => {
    if (sectionId === 'tasks') {
      const stats: SectionStat[] = [];
      if (data.loaded.tasks) {
        stats.push({
          label: 'Ativas',
          value: String(metrics.tasksActiveCount),
        });
        if (metrics.tasksOverdue.length > 0) {
          stats.push({
            label: 'Atrasadas',
            value: String(metrics.tasksOverdue.length),
            tone: 'alert',
          });
        }
        if (metrics.tasksAwaitingValidation.length > 0) {
          stats.push({
            label: 'Validação',
            value: String(metrics.tasksAwaitingValidation.length),
            tone: 'alert',
          });
        } else if (metrics.tasksOverdue.length === 0) {
          stats.push({
            label: 'Prazos',
            value: 'Em dia',
            tone: 'success',
          });
        }
      }
      return stats;
    }

    if (sectionId === 'quality') {
      const stats: SectionStat[] = [];
      if (data.loaded.processes) {
        stats.push({
          label: 'Processos',
          value: String(data.processes.length),
        });
      }
      if (data.loaded.documents) {
        stats.push({
          label: metrics.docsExpired > 0 ? 'Docs vencidos' : 'Documentos',
          value: String(metrics.docsExpired > 0 ? metrics.docsExpired : data.documents.length),
          tone: metrics.docsExpired > 0 ? 'alert' : 'neutral',
        });
      }
      if (data.loaded.quality || data.loaded.ombudsman) {
        const pendingCount = metrics.rncOpen.length + metrics.ombOpen.length;
        stats.push({
          label: pendingCount > 0 ? 'Pendências' : 'RNC & Ouvidoria',
          value: pendingCount > 0 ? String(pendingCount) : 'Em dia',
          tone: pendingCount > 0 ? 'alert' : 'success',
        });
      }
      return stats;
    }

    if (sectionId === 'strategy') {
      const stats: SectionStat[] = [];
      if (data.loaded.strategicPlans) {
        stats.push({
          label: 'Planos',
          value:
            data.strategicPlans.length > 0
              ? `${data.strategicPlans.length} (${metrics.avgPlanProgress}%)`
              : '0',
        });
      }
      if (data.loaded.strategicActions) {
        stats.push({
          label: metrics.actionsOverdue.length > 0 ? 'Atrasadas' : 'Ações abertas',
          value: String(
            metrics.actionsOverdue.length > 0
              ? metrics.actionsOverdue.length
              : metrics.actionsOpenCount,
          ),
          tone: metrics.actionsOverdue.length > 0 ? 'alert' : 'neutral',
        });
      }
      return stats;
    }

    if (sectionId === 'accreditation') {
      const stats: SectionStat[] = [];
      if (data.loaded.accreditation) {
        stats.push({
          label: 'Manuais',
          value: String(data.accreditationManuals.length),
        });
        if (metrics.accreditationNc > 0) {
          stats.push({
            label: 'Não conf.',
            value: String(metrics.accreditationNc),
            tone: 'alert',
          });
        }
      }
      if (data.loaded.meetingMinutes) {
        stats.push({
          label: 'Atas',
          value: String(data.meetingMinutes.length),
        });
      }
      return stats;
    }

    if (sectionId === 'information') {
      const stats: SectionStat[] = [];
      if (data.loaded.demands) {
        stats.push({
          label: 'Em aberto',
          value: String(metrics.demandsOpen),
        });
        stats.push({
          label: 'Total',
          value: String(data.demands.length),
        });
      }
      return stats;
    }

    return [
      {
        label: 'Acesso',
        value: ROLE_LABELS[user.role],
      },
    ];
  };

  return (
    <div className="max-w-6xl mx-auto space-y-7 py-2 sm:py-4">
      {/* ==================== 1. CABEÇALHO DE BOAS-VINDAS ==================== */}
      <section className="surface-card p-6 sm:p-7 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
                <Sparkles className="w-3.5 h-3.5" />
                Portal Modular • Hospital de Olhos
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
              Selecione abaixo a seção em que deseja trabalhar. Ao entrar, o menu lateral exibirá{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                apenas as opções da seção escolhida
              </strong>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!loading && totalCriticalPending > 0 ? (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                {totalCriticalPending}{' '}
                {totalCriticalPending === 1 ? 'pendência ativa' : 'pendências ativas'}
              </div>
            ) : !loading ? (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Tudo em dia
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ==================== 2. GRADE DE SEÇÕES PARA SELECIONAR ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Escolha uma Seção
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clique em uma seção para entrar ou selecione diretamente uma opção desejada.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
            {sections.length} {sections.length === 1 ? 'seção disponível' : 'seções disponíveis'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sections.map((section) => {
            const style = SECTION_STYLES[section.accent];
            const SectionIcon = section.icon;
            const entryPath = getSectionEntryPath(section);
            const stats = getSectionStats(section.id);

            return (
              <div
                key={section.id}
                className={`surface-card relative overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 ${style.cardHover}`}
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${style.topBar}`} />
                <div
                  className={`pointer-events-none absolute -top-14 -right-14 w-36 h-36 rounded-full blur-2xl ${style.glow}`}
                />

                <div className="relative p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    {/* Cabeçalho clicável da Seção */}
                    <Link to={entryPath} className="group block space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${style.iconBox}`}
                        >
                          <SectionIcon className="w-6 h-6" />
                        </div>
                        {section.badge && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${style.badge}`}
                          >
                            {section.badge}
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">
                          {section.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {section.subtitle}
                        </p>
                      </div>
                    </Link>

                    {/* Mini-indicadores em tempo real da seção */}
                    {stats.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {stats.map((st) => (
                          <span
                            key={st.label}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                              st.tone === 'alert'
                                ? 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70'
                                : st.tone === 'success'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                                  : 'bg-slate-50 text-slate-700 border-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700/80'
                            }`}
                          >
                            <span className="opacity-75 font-medium">{st.label}:</span>
                            <span>{st.value}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Prévia das opções que estarão no sidebar desta seção */}
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 dark:text-slate-500">
                        Dentro desta seção ({section.items.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {section.items.map((item) => {
                          const ItemIcon = item.icon;
                          return (
                            <Link
                              key={item.to}
                              to={item.to}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-all ${style.pillHover}`}
                            >
                              <ItemIcon className={`w-3.5 h-3.5 shrink-0 ${style.pillIcon}`} />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Botão principal para entrar na seção */}
                  <Link
                    to={entryPath}
                    className={`group w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${style.enterBtn}`}
                  >
                    <span>Entrar em {section.shortTitle}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== 3. FAIXA COMPACTA DE PENDÊNCIAS PRIORITÁRIAS ==================== */}
      {!loading && attentionItems.length > 0 && (
        <section className="surface-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Atenção Prioritária
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pendências mais urgentes — clique para ir direto ao item na seção correspondente.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 shrink-0">
              {attentionItems.length}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {attentionItems.slice(0, 4).map((item) => (
              <Link
                key={item.id}
                to={item.to}
                className="group flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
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
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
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
        </section>
      )}
    </div>
  );
};
