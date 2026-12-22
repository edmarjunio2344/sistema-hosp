import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Download,
  Edit3,
  ExternalLink,
  FileBarChart2,
  FileCheck2,
  FolderOpen,
  History,
  Layers,
  Link2,
  ListChecks,
  MessageSquareHeart,
  Plus,
  ScrollText,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  User,
  Workflow,
  X,
} from 'lucide-react';
import {
  ACCREDITATION_COMPLIANCE_LABELS,
  ACCREDITATION_COMPLIANCE_STATUSES,
  ACCREDITATION_EVIDENCE_ENTITY_TYPES,
  ACCREDITATION_EVIDENCE_TYPE_LABELS,
  ACCREDITATION_LEVEL_LABELS,
  ACCREDITATION_LOG_EVENT_LABELS,
  ACCREDITATION_MANUAL_STATUS_LABELS,
  ACCREDITATION_MANUAL_STATUSES,
  ACCREDITATION_REQUIREMENT_LEVELS,
  ACCREDITATION_STANDARD_LABELS,
  ACCREDITATION_STANDARD_TYPES,
  AccreditationActivityLogDto,
  AccreditationComplianceStatus,
  AccreditationEvidenceCatalogItemDto,
  AccreditationEvidenceEntityType,
  AccreditationLogEventType,
  AccreditationManualDetailDto,
  AccreditationManualStatus,
  AccreditationRequirementDto,
  AccreditationRequirementLevel,
  AccreditationSectionDto,
  AccreditationStandardType,
  DepartmentDto,
  QualityProcessSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

type TabKey = 'requirements' | 'preaudit' | 'evidences' | 'summary' | 'logs';
type LogViewMode = 'by_section' | 'unified';
type LogCategoryFilter = 'ALL' | 'MANUAL' | 'SECTION' | 'REQUIREMENT' | 'PRE_AUDIT' | 'EVIDENCE';

const MANUAL_STATUS_BADGE: Record<AccreditationManualStatus, string> = {
  EM_PREPARACAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  EM_PRE_AUDITORIA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  ACREDITADO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ARQUIVADO: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const COMPLIANCE_STYLE: Record<
  AccreditationComplianceStatus,
  { badge: string; btnActive: string; short: string }
> = {
  NAO_AVALIADO: {
    badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    btnActive: 'bg-slate-700 text-white border-slate-700',
    short: 'Não Avaliado',
  },
  CONFORME: {
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    btnActive: 'bg-emerald-600 text-white border-emerald-600',
    short: 'Conforme',
  },
  PARCIALMENTE_CONFORME: {
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    btnActive: 'bg-amber-500 text-white border-amber-500',
    short: 'Parcial',
  },
  NAO_CONFORME: {
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
    btnActive: 'bg-rose-600 text-white border-rose-600',
    short: 'Não Conforme',
  },
  NAO_APLICAVEL: {
    badge: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
    btnActive: 'bg-slate-500 text-white border-slate-500',
    short: 'N/A',
  },
};

const LEVEL_BADGE: Record<AccreditationRequirementLevel, { label: string; cls: string }> = {
  NIVEL_1: {
    label: 'Nível 1',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  NIVEL_2: {
    label: 'Nível 2',
    cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  },
  NIVEL_3: {
    label: 'Nível 3',
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  CORE: {
    label: 'Core',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  GERAL: {
    label: 'Geral',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

const EVIDENCE_TYPE_META: Record<
  AccreditationEvidenceEntityType,
  { short: string; icon: React.ElementType; pill: string }
> = {
  PROCESS: {
    short: 'Processo',
    icon: Workflow,
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  DOCUMENT: {
    short: 'Documento',
    icon: FileCheck2,
    pill: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  INDICATOR: {
    short: 'Indicador',
    icon: BarChart3,
    pill: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
  },
  RNC: {
    short: 'RNC',
    icon: ShieldAlert,
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  OMBUDSMAN: {
    short: 'Ouvidoria',
    icon: MessageSquareHeart,
    pill: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  STRATEGIC_PLAN: {
    short: 'Planejamento',
    icon: Compass,
    pill: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  },
  ACTION_PLAN: {
    short: 'Plano de Ação',
    icon: ListChecks,
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  TRAINING: {
    short: 'Treinamento',
    icon: BookOpen,
    pill: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
  },
  DEMAND: {
    short: 'Informação',
    icon: ClipboardList,
    pill: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  MEETING_MINUTE: {
    short: 'Ata de Reunião',
    icon: ScrollText,
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  EXTERNAL_LINK: {
    short: 'Externo',
    icon: Link2,
    pill: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  },
};

const LOG_EVENT_STYLE: Record<AccreditationLogEventType, { badge: string; dot: string }> = {
  MANUAL_CRIADO: {
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  MANUAL_EDITADO: {
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    dot: 'bg-amber-400',
  },
  SECAO_CRIADA: {
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  SECAO_EDITADA: {
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
    dot: 'bg-teal-500',
  },
  SECAO_EXCLUIDA: {
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  REQUISITO_CRIADO: {
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
  REQUISITO_EDITADO: {
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
    dot: 'bg-indigo-500',
  },
  REQUISITO_EXCLUIDO: {
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  PRE_AUDITORIA_AVALIADA: {
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    dot: 'bg-emerald-600',
  },
  EVIDENCIA_VINCULADA: {
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
  EVIDENCIA_REMOVIDA: {
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
    dot: 'bg-orange-500',
  },
};

function toDateInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

function escapeCsv(val: unknown): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

const TimelineList: React.FC<{ logs: AccreditationActivityLogDto[]; emptyText?: string }> = ({
  logs,
  emptyText = 'Nenhuma movimentação registrada ainda.',
}) => {
  if (logs.length === 0) {
    return (
      <div className="p-5 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
      {logs.map((log) => {
        const style = LOG_EVENT_STYLE[log.eventType] || LOG_EVENT_STYLE.REQUISITO_EDITADO;
        return (
          <div key={log.id} className="relative">
            <span
              className={`absolute -left-4 top-3.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${style.dot}`}
            />
            <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/50 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${style.badge}`}>
                    {ACCREDITATION_LOG_EVENT_LABELS[log.eventType] || log.eventType}
                  </span>
                  {log.requirementCode && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {log.requirementCode}
                    </span>
                  )}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {log.actorName || 'Sistema'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400">{formatDateTimeBr(log.createdAt)}</span>
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {log.summary}
              </p>

              {log.changes && log.changes.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                  {log.changes.map((ch, idx) => (
                    <div
                      key={`${log.id}-${ch.field}-${idx}`}
                      className="flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50/90 dark:bg-slate-900/70 px-2.5 py-1 rounded-lg"
                    >
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {ch.label}:
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 line-through decoration-rose-400/70">
                        {ch.from || 'Vazio'}
                      </span>
                      <ArrowRight className="w-3 h-3 text-amber-500 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {ch.to || 'Vazio'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const AccreditationDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canEdit = user?.role !== 'AUDITOR';
  const canDeleteManual = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  const [manual, setManual] = useState<AccreditationManualDetailDto | null>(null);
  const [processes, setProcesses] = useState<QualityProcessSummaryDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('requirements');

  // Expansão da Linha do Tempo inline dentro de cada Seção
  const [expandedTimelineSectionIds, setExpandedTimelineSectionIds] = useState<
    Record<string, boolean>
  >({});

  // Filtros Requisitos / Pré-Auditoria
  const [searchQ, setSearchQ] = useState('');
  const [filterSectionId, setFilterSectionId] = useState('');
  const [filterProcessId, setFilterProcessId] = useState('');
  const [filterLevel, setFilterLevel] = useState('');
  const [filterCompliance, setFilterCompliance] = useState('');
  const [onlyCore, setOnlyCore] = useState(false);
  const [evidenceTypeFilter, setEvidenceTypeFilter] = useState<
    AccreditationEvidenceEntityType | ''
  >('');

  // Filtros da Aba 5 (Histórico & Logs)
  const [logViewMode, setLogViewMode] = useState<LogViewMode>('by_section');
  const [logSectionFilter, setLogSectionFilter] = useState('');
  const [logCatFilter, setLogCatFilter] = useState<LogCategoryFilter>('ALL');
  const [logSearch, setLogSearch] = useState('');

  // Modal Editar Manual
  const [editManualOpen, setEditManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    title: '',
    standardType: 'ONA' as AccreditationStandardType,
    version: '',
    targetLevel: '',
    status: 'EM_PREPARACAO' as AccreditationManualStatus,
    auditTargetDate: '',
    responsibleUserId: '',
    description: '',
  });

  // Modal Criar / Editar Seção
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionForm, setSectionForm] = useState({
    code: '',
    title: '',
    ownerUserId: '',
    description: '',
  });

  // Modal Criar / Editar Requisito
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [reqForm, setReqForm] = useState({
    sectionId: '',
    subsectionName: '',
    code: '',
    title: '',
    description: '',
    requirementLevel: 'NIVEL_1' as AccreditationRequirementLevel,
    isCore: false,
    processId: '',
    departmentId: '',
    complianceStatus: 'NAO_AVALIADO' as AccreditationComplianceStatus,
    preAuditNotes: '',
  });

  // Modal Pré-Auditoria (Parecer + Histórico)
  const [auditReq, setAuditReq] = useState<AccreditationRequirementDto | null>(null);
  const [auditForm, setAuditForm] = useState({
    complianceStatus: 'CONFORME' as AccreditationComplianceStatus,
    preAuditNotes: '',
  });

  // Modal Vincular Evidência Universal (Busca unificada em TODOS os módulos!)
  const [evTargetReq, setEvTargetReq] = useState<AccreditationRequirementDto | null>(null);
  const [evEntityType, setEvEntityType] = useState<'ALL' | AccreditationEvidenceEntityType>('ALL');
  const [evCatalogQuery, setEvCatalogQuery] = useState('');
  const [evAllCatalogItems, setEvAllCatalogItems] = useState<AccreditationEvidenceCatalogItemDto[]>(
    [],
  );
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [selectedCatalogItem, setSelectedCatalogItem] =
    useState<AccreditationEvidenceCatalogItemDto | null>(null);
  const [evExternalTitle, setEvExternalTitle] = useState('');
  const [evExternalUrl, setEvExternalUrl] = useState('');
  const [evNotes, setEvNotes] = useState('');
  const [evSuccessToast, setEvSuccessToast] = useState<string | null>(null);

  const loadManual = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, procs, depts, dir] = await Promise.all([
        apiFetch<AccreditationManualDetailDto>(`/accreditation/manuals/${id}`),
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes').catch(() => []),
        apiFetch<DepartmentDto[]>('/catalog/departments').catch(() => []),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => []),
      ]);
      setManual(detail);
      setProcesses(Array.isArray(procs) ? procs : []);
      setDepartments(Array.isArray(depts) ? depts.filter((d) => d.isActive) : []);
      setUsers(Array.isArray(dir) ? dir : []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar o manual de acreditação.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadManual();
  }, [loadManual]);

  // Carrega TODO o catálogo universal uma vez ao abrir o modal de evidências (busca instantânea!)
  useEffect(() => {
    if (!evTargetReq) return;
    let active = true;
    (async () => {
      setLoadingCatalog(true);
      try {
        const items = await apiFetch<AccreditationEvidenceCatalogItemDto[]>(
          '/accreditation/evidence-catalog',
        );
        if (active) setEvAllCatalogItems(Array.isArray(items) ? items : []);
      } catch {
        if (active) setEvAllCatalogItems([]);
      } finally {
        if (active) setLoadingCatalog(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [evTargetReq?.id]);

  // Contagens por módulo no modal de evidências
  const catalogCountsByType = useMemo(() => {
    const counts: Record<string, number> = { ALL: evAllCatalogItems.length };
    for (const item of evAllCatalogItems) {
      counts[item.entityType] = (counts[item.entityType] || 0) + 1;
    }
    return counts;
  }, [evAllCatalogItems]);

  const visibleCatalogItems = useMemo(() => {
    if (evEntityType === 'EXTERNAL_LINK') return [];
    const q = evCatalogQuery.trim().toLowerCase();
    return evAllCatalogItems.filter((item) => {
      if (evEntityType !== 'ALL' && item.entityType !== evEntityType) return false;
      if (q) {
        const typeLabel = ACCREDITATION_EVIDENCE_TYPE_LABELS[item.entityType] || '';
        const hay = `${item.entityCode || ''} ${item.entityTitle} ${item.subtitle || ''} ${typeLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evAllCatalogItems, evEntityType, evCatalogQuery]);

  // ==================== HANDLERS MANUAL ====================
  const openEditManual = () => {
    if (!manual) return;
    setManualForm({
      title: manual.title,
      standardType: manual.standardType,
      version: manual.version || '',
      targetLevel: manual.targetLevel || '',
      status: manual.status,
      auditTargetDate: toDateInput(manual.auditTargetDate),
      responsibleUserId: manual.responsibleUserId || '',
      description: manual.description || '',
    });
    setEditManualOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual || !manualForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: manualForm.title.trim(),
            standardType: manualForm.standardType,
            version: manualForm.version.trim() || null,
            targetLevel: manualForm.targetLevel.trim() || null,
            status: manualForm.status,
            auditTargetDate: manualForm.auditTargetDate || null,
            responsibleUserId: manualForm.responsibleUserId || null,
            description: manualForm.description.trim() || null,
          }),
        },
      );
      setManual(updated);
      setEditManualOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar manual.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteManual = async () => {
    if (!manual) return;
    if (
      !window.confirm(
        `Excluir definitivamente o manual "${manual.title}" e todas as suas seções, requisitos, evidências e logs?`,
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/accreditation/manuals/${manual.id}`, { method: 'DELETE' });
      navigate('/accreditation');
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir manual.');
    }
  };

  // ==================== HANDLERS SEÇÕES ====================
  const openAddSection = () => {
    const nextNum = (manual?.sections.length || 0) + 1;
    setEditingSectionId(null);
    setSectionForm({
      code: `Seção ${nextNum}`,
      title: '',
      ownerUserId: '',
      description: '',
    });
    setSectionModalOpen(true);
  };

  const openEditSection = (sec: AccreditationSectionDto) => {
    setEditingSectionId(sec.id);
    setSectionForm({
      code: sec.code || '',
      title: sec.title,
      ownerUserId: sec.ownerUserId || '',
      description: sec.description || '',
    });
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual || !sectionForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingSectionId
        ? `/accreditation/manuals/${manual.id}/sections/${editingSectionId}`
        : `/accreditation/manuals/${manual.id}/sections`;
      const updated = await apiFetch<AccreditationManualDetailDto>(url, {
        method: editingSectionId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          code: sectionForm.code.trim() || null,
          title: sectionForm.title.trim(),
          ownerUserId: sectionForm.ownerUserId || null,
          description: sectionForm.description.trim() || null,
        }),
      });
      setManual(updated);
      setSectionModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar seção.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sec: AccreditationSectionDto) => {
    if (
      !manual ||
      !window.confirm(
        `Remover a seção "${sec.title}"? Os requisitos dentro dela continuarão no manual sem seção vinculada.`,
      )
    ) {
      return;
    }
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/sections/${sec.id}`,
        { method: 'DELETE' },
      );
      setManual(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao remover seção.');
    }
  };

  // ==================== HANDLERS REQUISITOS ====================
  const openAddRequirement = (defaultSectionId?: string) => {
    setEditingReqId(null);
    const chosenSectionId =
      defaultSectionId || filterSectionId || manual?.sections[0]?.id || '';
    const chosenProc = processes.find((p) => p.id === filterProcessId);
    setReqForm({
      sectionId: chosenSectionId,
      subsectionName: '',
      code: '',
      title: '',
      description: '',
      requirementLevel: 'NIVEL_1',
      isCore: false,
      processId: chosenProc?.id || '',
      departmentId: chosenProc?.departmentId || '',
      complianceStatus: 'NAO_AVALIADO',
      preAuditNotes: '',
    });
    setReqModalOpen(true);
  };

  const openEditRequirement = (req: AccreditationRequirementDto) => {
    setEditingReqId(req.id);
    setReqForm({
      sectionId: req.sectionId || '',
      subsectionName: req.subsectionName || '',
      code: req.code,
      title: req.title,
      description: req.description || '',
      requirementLevel: req.requirementLevel,
      isCore: req.isCore,
      processId: req.processId || '',
      departmentId: req.departmentId || '',
      complianceStatus: req.complianceStatus,
      preAuditNotes: req.preAuditNotes || '',
    });
    setReqModalOpen(true);
  };

  const handleSaveRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual || !reqForm.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingReqId
        ? `/accreditation/manuals/${manual.id}/requirements/${editingReqId}`
        : `/accreditation/manuals/${manual.id}/requirements`;
      const updated = await apiFetch<AccreditationManualDetailDto>(url, {
        method: editingReqId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          sectionId: reqForm.sectionId || null,
          subsectionName: reqForm.subsectionName.trim() || null,
          code: reqForm.code.trim() || null,
          title: reqForm.title.trim(),
          description: reqForm.description.trim() || null,
          requirementLevel: reqForm.requirementLevel,
          isCore: reqForm.isCore,
          processId: reqForm.processId || null,
          departmentId: reqForm.departmentId || null,
          complianceStatus: reqForm.complianceStatus,
          preAuditNotes: reqForm.preAuditNotes.trim() || null,
        }),
      });
      setManual(updated);
      setReqModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar requisito.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRequirement = async (reqId: string) => {
    if (!manual || !window.confirm('Excluir este requisito e suas evidências vinculadas?')) return;
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/requirements/${reqId}`,
        { method: 'DELETE' },
      );
      setManual(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir requisito.');
    }
  };

  // ==================== HANDLERS PRÉ-AUDITORIA ====================
  const handleQuickCompliance = async (
    reqId: string,
    nextStatus: AccreditationComplianceStatus,
  ) => {
    if (!manual) return;
    setError(null);
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/requirements/${reqId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ complianceStatus: nextStatus }),
        },
      );
      setManual(updated);
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar pré-auditoria.');
    }
  };

  const openPreAuditModal = (req: AccreditationRequirementDto) => {
    setAuditReq(req);
    setAuditForm({
      complianceStatus: req.complianceStatus === 'NAO_AVALIADO' ? 'CONFORME' : req.complianceStatus,
      preAuditNotes: req.preAuditNotes || '',
    });
  };

  const handleSavePreAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual || !auditReq) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/requirements/${auditReq.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            complianceStatus: auditForm.complianceStatus,
            preAuditNotes: auditForm.preAuditNotes.trim() || null,
          }),
        },
      );
      setManual(updated);
      setAuditReq(updated.requirements.find((r) => r.id === auditReq.id) || null);
    } catch (err: any) {
      setError(err.message || 'Erro ao registrar parecer de pré-auditoria.');
    } finally {
      setSaving(false);
    }
  };

  // ==================== HANDLERS EVIDÊNCIAS ====================
  const openLinkEvidenceModal = (req: AccreditationRequirementDto) => {
    setEvTargetReq(req);
    setEvEntityType('ALL');
    setEvCatalogQuery('');
    setSelectedCatalogItem(null);
    setEvExternalTitle('');
    setEvExternalUrl('');
    setEvNotes('');
    setEvSuccessToast(null);
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual || !evTargetReq) return;

    if (evEntityType === 'EXTERNAL_LINK' && !evExternalTitle.trim()) return;
    if (evEntityType !== 'EXTERNAL_LINK' && !selectedCatalogItem) return;

    setSaving(true);
    setError(null);
    setEvSuccessToast(null);
    try {
      const payload =
        evEntityType === 'EXTERNAL_LINK'
          ? {
              entityType: 'EXTERNAL_LINK',
              entityTitle: evExternalTitle.trim(),
              entityUrl: evExternalUrl.trim() || null,
              notes: evNotes.trim() || null,
            }
          : {
              entityType: selectedCatalogItem!.entityType,
              entityId: selectedCatalogItem!.entityId,
              entityCode: selectedCatalogItem!.entityCode,
              entityTitle: selectedCatalogItem!.entityTitle,
              entityUrl: selectedCatalogItem!.entityUrl,
              notes: evNotes.trim() || null,
            };

      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/requirements/${evTargetReq.id}/evidences`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setManual(updated);
      setEvTargetReq(updated.requirements.find((r) => r.id === evTargetReq.id) || null);
      setSelectedCatalogItem(null);
      setEvExternalTitle('');
      setEvExternalUrl('');
      setEvNotes('');
      setEvSuccessToast('Evidência vinculada com sucesso! Você pode vincular outra ou fechar.');
    } catch (err: any) {
      setError(err.message || 'Erro ao vincular evidência.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveEvidence = async (reqId: string, evidenceId: string) => {
    if (!manual || !window.confirm('Remover este vínculo de evidência?')) return;
    try {
      const updated = await apiFetch<AccreditationManualDetailDto>(
        `/accreditation/manuals/${manual.id}/requirements/${reqId}/evidences/${evidenceId}`,
        { method: 'DELETE' },
      );
      setManual(updated);
      if (evTargetReq?.id === reqId) {
        setEvTargetReq(updated.requirements.find((r) => r.id === reqId) || null);
      }
      if (auditReq?.id === reqId) {
        setAuditReq(updated.requirements.find((r) => r.id === reqId) || null);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao desvincular evidência.');
    }
  };

  // ==================== EXPORTAR CSV ====================
  const handleExportCsv = () => {
    if (!manual) return;
    const sectionOwnerById = new Map(
      manual.sections.map((s) => [s.id, s.ownerUserName || '']),
    );
    const header = [
      'Seção',
      'Responsável da Seção',
      'Subseção',
      'Código',
      'Nível',
      'Core',
      'Requisito',
      'Processo Vinculado',
      'Setor',
      'Pré-Auditoria',
      'Parecer Pré-Auditoria',
      'Qtd Evidências',
      'Evidências Vinculadas',
    ];
    const rows = manual.requirements.map((r) => [
      r.sectionName || '',
      r.sectionId ? sectionOwnerById.get(r.sectionId) || '' : '',
      r.subsectionName || '',
      r.code,
      ACCREDITATION_LEVEL_LABELS[r.requirementLevel],
      r.isCore ? 'Sim' : 'Não',
      r.title,
      r.processName ? `${r.processCode || ''} ${r.processName}`.trim() : '',
      r.departmentName || '',
      ACCREDITATION_COMPLIANCE_LABELS[r.complianceStatus],
      r.preAuditNotes || '',
      r.evidences.length,
      r.evidences
        .map(
          (e) =>
            `[${EVIDENCE_TYPE_META[e.entityType]?.short || e.entityType}] ${e.entityCode ? e.entityCode + ' - ' : ''}${e.entityTitle}`,
        )
        .join(' | '),
    ]);
    const csv =
      '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${manual.code.toLowerCase()}-acreditacao.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // ==================== DADOS DERIVADOS ====================
  const filteredReqs = useMemo(() => {
    if (!manual) return [];
    const q = searchQ.trim().toLowerCase();
    return manual.requirements.filter((r) => {
      if (filterSectionId === '__NONE__' && r.sectionId !== null) return false;
      if (filterSectionId && filterSectionId !== '__NONE__' && r.sectionId !== filterSectionId)
        return false;
      if (filterProcessId === '__NONE__' && r.processId !== null) return false;
      if (filterProcessId && filterProcessId !== '__NONE__' && r.processId !== filterProcessId)
        return false;
      if (filterLevel && r.requirementLevel !== filterLevel) return false;
      if (filterCompliance && r.complianceStatus !== filterCompliance) return false;
      if (onlyCore && !r.isCore) return false;
      if (q) {
        const hay = `${r.code} ${r.title} ${r.description || ''} ${r.sectionName || ''} ${r.subsectionName || ''} ${r.processName || ''} ${r.departmentName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    manual,
    searchQ,
    filterSectionId,
    filterProcessId,
    filterLevel,
    filterCompliance,
    onlyCore,
  ]);

  const logsBySectionId = useMemo(() => {
    const map = new Map<string, AccreditationActivityLogDto[]>();
    if (!manual) return map;
    for (const log of manual.activityLogs || []) {
      const key = log.sectionId || '__GENERAL__';
      const list = map.get(key) || [];
      list.push(log);
      map.set(key, list);
    }
    return map;
  }, [manual]);

  const filteredLogs = useMemo(() => {
    if (!manual) return [];
    const q = logSearch.trim().toLowerCase();
    return (manual.activityLogs || []).filter((log) => {
      if (logSectionFilter === '__GENERAL__' && log.sectionId !== null) return false;
      if (
        logSectionFilter &&
        logSectionFilter !== '__GENERAL__' &&
        log.sectionId !== logSectionFilter
      ) {
        return false;
      }
      if (logCatFilter !== 'ALL') {
        if (logCatFilter === 'MANUAL' && !log.eventType.startsWith('MANUAL_')) return false;
        if (logCatFilter === 'SECTION' && !log.eventType.startsWith('SECAO_')) return false;
        if (logCatFilter === 'REQUIREMENT' && !log.eventType.startsWith('REQUISITO_')) return false;
        if (logCatFilter === 'PRE_AUDIT' && log.eventType !== 'PRE_AUDITORIA_AVALIADA') return false;
        if (logCatFilter === 'EVIDENCE' && !log.eventType.startsWith('EVIDENCIA_')) return false;
      }
      if (q) {
        const hay = `${log.summary} ${log.actorName || ''} ${log.sectionTitle || ''} ${log.requirementCode || ''} ${log.requirementTitle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [manual, logSectionFilter, logCatFilter, logSearch]);

  const allEvidences = useMemo(() => {
    if (!manual) return [];
    const flat: Array<{
      evidence: AccreditationRequirementDto['evidences'][number];
      req: AccreditationRequirementDto;
    }> = [];
    for (const req of manual.requirements) {
      for (const ev of req.evidences) {
        if (evidenceTypeFilter && ev.entityType !== evidenceTypeFilter) continue;
        flat.push({ evidence: ev, req });
      }
    }
    return flat;
  }, [manual, evidenceTypeFilter]);

  const reqsWithoutEvidence = useMemo(() => {
    if (!manual) return [];
    return manual.requirements.filter(
      (r) => r.complianceStatus !== 'NAO_APLICAVEL' && r.evidences.length === 0,
    );
  }, [manual]);

  const readinessByLevel = useMemo(() => {
    if (!manual) return [];
    return ACCREDITATION_REQUIREMENT_LEVELS.map((lvl) => {
      const list = manual.requirements.filter((r) =>
        lvl === 'CORE' ? r.isCore : r.requirementLevel === lvl,
      );
      const applicable = list.filter((r) => r.complianceStatus !== 'NAO_APLICAVEL');
      const conforme = applicable.filter((r) => r.complianceStatus === 'CONFORME').length;
      const parcial = applicable.filter((r) => r.complianceStatus === 'PARCIALMENTE_CONFORME').length;
      const nc = applicable.filter((r) => r.complianceStatus === 'NAO_CONFORME').length;
      const pct = applicable.length > 0 ? Math.round((conforme / applicable.length) * 100) : 0;
      return { level: lvl, total: list.length, applicable: applicable.length, conforme, parcial, nc, pct };
    }).filter((x) => x.total > 0);
  }, [manual]);

  const readinessByProcess = useMemo(() => {
    if (!manual) return [];
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        processId: string | null;
        total: number;
        applicable: number;
        conforme: number;
        parcial: number;
        nc: number;
        withoutEv: number;
        pct: number;
      }
    >();
    for (const r of manual.requirements) {
      const key = r.processId || '__NONE__';
      const entry = map.get(key) || {
        key,
        name: r.processName
          ? `${r.processCode ? r.processCode + ' — ' : ''}${r.processName}`
          : 'Geral / Sem processo vinculado',
        processId: r.processId,
        total: 0,
        applicable: 0,
        conforme: 0,
        parcial: 0,
        nc: 0,
        withoutEv: 0,
        pct: 0,
      };
      entry.total += 1;
      if (r.complianceStatus !== 'NAO_APLICAVEL') {
        entry.applicable += 1;
        if (r.complianceStatus === 'CONFORME') entry.conforme += 1;
        if (r.complianceStatus === 'PARCIALMENTE_CONFORME') entry.parcial += 1;
        if (r.complianceStatus === 'NAO_CONFORME') entry.nc += 1;
        if (r.evidences.length === 0) entry.withoutEv += 1;
      }
      entry.pct = entry.applicable > 0 ? Math.round((entry.conforme / entry.applicable) * 100) : 0;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.pct - b.pct);
  }, [manual]);

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-xs text-slate-500">
        Carregando manual de acreditação...
      </div>
    );
  }

  if (!manual) {
    return (
      <div className="surface-card p-10 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
          {error || 'Manual de acreditação não encontrado.'}
        </p>
        <Link
          to="/accreditation"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para Manuais de Acreditação
        </Link>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; count?: number; icon: React.ElementType }> = [
    {
      key: 'requirements',
      label: '1. Seções & Requisitos',
      count: manual.requirementsCount,
      icon: FolderOpen,
    },
    {
      key: 'preaudit',
      label: '2. Pré-Auditoria',
      count: manual.conformeCount,
      icon: ClipboardCheck,
    },
    {
      key: 'evidences',
      label: '3. Matriz de Evidências',
      count: manual.evidencesCount,
      icon: Link2,
    },
    {
      key: 'summary',
      label: '4. Resumo & Prontidão',
      icon: FileBarChart2,
    },
    {
      key: 'logs',
      label: '5. Histórico & Logs',
      count: manual.activityLogs?.length || 0,
      icon: History,
    },
  ];

  const linkedEntityKeys = new Set(
    (evTargetReq?.evidences || []).map((e) => `${e.entityType}:${e.entityId}`),
  );

  const visibleSections = manual.sections.filter((sec) => {
    if (filterSectionId && filterSectionId !== '__NONE__' && sec.id !== filterSectionId) {
      return false;
    }
    if (filterSectionId === '__NONE__') return false;
    return true;
  });

  const orphanReqs = filteredReqs.filter((r) => !r.sectionId);
  const hasReqFilters = Boolean(
    searchQ || filterSectionId || filterProcessId || filterLevel || filterCompliance || onlyCore,
  );

  // Renderizador do cartão de requisito (com Evidências bem destacadas!)
  const renderRequirementCard = (req: AccreditationRequirementDto) => {
    const lvlMeta = LEVEL_BADGE[req.requirementLevel];
    const compStyle = COMPLIANCE_STYLE[req.complianceStatus];

    return (
      <div key={req.id} className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                {req.code}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${lvlMeta.cls}`}
              >
                {lvlMeta.label}
              </span>
              {req.isCore && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                  <Star className="w-3 h-3 fill-current" />
                  CORE
                </span>
              )}
              {req.subsectionName && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {req.subsectionName}
                </span>
              )}
              {req.processId && req.processName && (
                <Link
                  to={`/quality/processes/${req.processId}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 hover:underline"
                >
                  <Workflow className="w-3 h-3" />
                  {req.processCode ? `${req.processCode} — ` : ''}
                  {req.processName}
                </Link>
              )}
            </div>

            <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
              {req.title}
            </h4>

            {req.description && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {req.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
              {req.departmentName && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  {req.departmentName}
                </span>
              )}
              {req.preAuditedAt && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <History className="w-3.5 h-3.5" />
                  Pré-auditoria: {formatDateBr(req.preAuditedAt)}
                  {req.preAuditedByName ? ` (${req.preAuditedByName})` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openPreAuditModal(req)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all ${compStyle.badge}`}
              title="Avaliar pré-auditoria e ver histórico"
            >
              {ACCREDITATION_COMPLIANCE_LABELS[req.complianceStatus]}
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => openEditRequirement(req)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Editar requisito"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteRequirement(req.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Excluir requisito"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Parecer da Pré-Auditoria (se houver) */}
        {req.preAuditNotes && (
          <div className="px-3 py-2 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-slate-700 dark:text-slate-300">
            <strong className="text-amber-800 dark:text-amber-300">Parecer Pré-Auditoria: </strong>
            {req.preAuditNotes}
          </div>
        )}

        {/* PAINEL DE EVIDÊNCIAS VISÍVEL DIRETO NO REQUISITO */}
        <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Link2 className="w-3.5 h-3.5 text-violet-500" />
              <span>Evidências de Cumprimento</span>
              <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300">
                {req.evidences.length}
              </span>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => openLinkEvidenceModal(req)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Vincular Evidência
              </button>
            )}
          </div>

          {req.evidences.length === 0 ? (
            <div className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Nenhuma evidência vinculada ainda. Clique em <strong>Vincular Evidência</strong> para
              apontar processos, documentos, indicadores, RNCs, ouvidorias, planos de ação ou
              treinamentos do sistema.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {req.evidences.map((ev) => {
                const meta = EVIDENCE_TYPE_META[ev.entityType];
                const EvIcon = meta.icon;
                const isExternal =
                  ev.entityType === 'EXTERNAL_LINK' &&
                  ev.entityUrl &&
                  /^https?:\/\//i.test(ev.entityUrl);

                return (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold border ${meta.pill}`}
                        >
                          <EvIcon className="w-3 h-3" />
                          {meta.short}
                        </span>
                        {ev.entityCode && (
                          <span className="text-[10px] font-mono font-bold text-slate-500">
                            {ev.entityCode}
                          </span>
                        )}
                      </div>

                      {ev.entityUrl ? (
                        isExternal ? (
                          <a
                            href={ev.entityUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-slate-900 dark:text-white hover:text-violet-600 dark:hover:text-violet-400 inline-flex items-center gap-1"
                          >
                            <span className="truncate">{ev.entityTitle}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <Link
                            to={ev.entityUrl}
                            className="text-xs font-bold text-slate-900 dark:text-white hover:text-violet-600 dark:hover:text-violet-400 inline-flex items-center gap-1"
                          >
                            <span className="truncate">{ev.entityTitle}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </Link>
                        )
                      ) : (
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {ev.entityTitle}
                        </div>
                      )}

                      {ev.notes && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                          {ev.notes}
                        </p>
                      )}
                      <div className="text-[10px] text-slate-400">
                        Vinculado em {formatDateBr(ev.createdAt)}
                        {ev.linkedByName ? ` por ${ev.linkedByName}` : ''}
                      </div>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveEvidence(req.id, ev.id)}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                        title="Desvincular evidência"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Manual */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <Link
              to="/accreditation"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Manuais de Acreditação
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
                {manual.code}
              </span>
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                {ACCREDITATION_STANDARD_LABELS[manual.standardType]}
                {manual.version ? ` (${manual.version})` : ''}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${MANUAL_STATUS_BADGE[manual.status]}`}
              >
                {ACCREDITATION_MANUAL_STATUS_LABELS[manual.status]}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {manual.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {manual.targetLevel && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                  <Award className="w-3.5 h-3.5" />
                  Meta: {manual.targetLevel}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5" />
                {manual.sections.length} {manual.sections.length === 1 ? 'seção' : 'seções'}
              </span>
              {manual.responsibleUserName && (
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  Resp.:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {manual.responsibleUserName}
                  </strong>
                </span>
              )}
              {manual.auditTargetDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Auditoria: {formatDateBr(manual.auditTargetDate)}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Prontidão:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {manual.compliancePercent}% conforme
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={manual.requirementsCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openEditManual}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar Manual
              </button>
            )}
            {canDeleteManual && (
              <button
                type="button"
                onClick={handleDeleteManual}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            )}
          </div>
        </div>

        {/* Barra de 5 Abas */}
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
                    ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/25'
                    : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/25 text-white'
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

      {/* ==================== ABA 1: SEÇÕES & REQUISITOS ==================== */}
      {activeTab === 'requirements' && (
        <div className="space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Seções do Manual & Requisitos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cadastre as seções do manual (ex.: Gestão Organizacional, Atenção ao Paciente) e adicione cada requisito diretamente dentro da sua seção, já com suas evidências e linha do tempo de atualizações.
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openAddSection}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-semibold shadow-xs"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Nova Seção
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddRequirement()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Novo Requisito
                  </button>
                </div>
              )}
            </div>

            {/* Filtros */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Buscar requisito..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <select
                value={filterSectionId}
                onChange={(e) => setFilterSectionId(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todas as seções ({manual.sections.length})</option>
                {manual.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `${s.code} — ` : ''}
                    {s.title}
                  </option>
                ))}
                <option value="__NONE__">Sem seção</option>
              </select>

              <select
                value={filterProcessId}
                onChange={(e) => setFilterProcessId(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos os processos</option>
                <option value="__NONE__">Sem processo vinculado</option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>

              <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos os níveis</option>
                {ACCREDITATION_REQUIREMENT_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {ACCREDITATION_LEVEL_LABELS[l]}
                  </option>
                ))}
              </select>

              <select
                value={filterCompliance}
                onChange={(e) => setFilterCompliance(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todos os status</option>
                {ACCREDITATION_COMPLIANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {ACCREDITATION_COMPLIANCE_LABELS[st]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setOnlyCore((v) => !v)}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                  onlyCore
                    ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Star className="w-3.5 h-3.5" />
                Somente Core
              </button>
            </div>
          </div>

          {/* Empty state quando não há nenhuma seção cadastrada */}
          {manual.sections.length === 0 && manual.requirements.length === 0 ? (
            <div className="surface-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Comece cadastrando as Seções do Manual
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Exemplo para ONA: <strong>Seção 1 — Gestão Organizacional</strong>,{' '}
                  <strong>Seção 2 — Atenção ao Paciente</strong>,{' '}
                  <strong>Seção 3 — Diagnóstico e Terapêutica</strong> e{' '}
                  <strong>Seção 4 — Gestão de Apoio</strong>. Depois adicione os requisitos dentro
                  de cada seção.
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={openAddSection}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Cadastrar Primeira Seção
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cartões de cada Seção Cadastrada */}
              {visibleSections.map((sec) => {
                const secReqs = filteredReqs.filter((r) => r.sectionId === sec.id);
                const secLogs = logsBySectionId.get(sec.id) || [];
                const timelineOpen = Boolean(expandedTimelineSectionIds[sec.id]);

                // Se há filtro de requisito ativo e nenhum requisito desta seção bate, oculta
                if (hasReqFilters && !filterSectionId && secReqs.length === 0) {
                  return null;
                }

                return (
                  <div
                    key={sec.id}
                    className="surface-card overflow-hidden border border-slate-200/90 dark:border-slate-800"
                  >
                    {/* Cabeçalho da Seção */}
                    <div className="px-5 py-4 bg-gradient-to-r from-amber-50/70 via-white to-white dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="p-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 shrink-0">
                          <FolderOpen className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {sec.code && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                                {sec.code}
                              </span>
                            )}
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                              {sec.title}
                            </h3>
                            <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {sec.requirementsCount}{' '}
                              {sec.requirementsCount === 1 ? 'requisito' : 'requisitos'}
                            </span>
                            <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300">
                              {sec.evidencesCount} evid.
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {sec.ownerUserName ? (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                                <User className="w-3.5 h-3.5" />
                                Responsável: {sec.ownerUserName}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <User className="w-3 h-3" />
                                Sem responsável definido
                              </span>
                            )}
                            {sec.description && <span>• {sec.description}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-2 mr-1">
                          <div className="w-20 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${sec.compliancePercent}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            {sec.compliancePercent}%
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTimelineSectionIds((prev) => ({
                              ...prev,
                              [sec.id]: !prev[sec.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
                            timelineOpen
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <History className="w-3.5 h-3.5" />
                          Linha do Tempo ({secLogs.length})
                          {timelineOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openAddRequirement(sec.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Requisito
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSection(sec)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Editar seção"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(sec)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Excluir seção"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Linha do Tempo Inline da Seção (quando expandida) */}
                    {timelineOpen && (
                      <div className="p-4 sm:p-5 bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <History className="w-4 h-4 text-amber-500" />
                            Linha do Tempo de Modificações — {sec.code ? `${sec.code} • ` : ''}
                            {sec.title}
                          </div>
                          <span className="text-[11px] text-slate-500">
                            {secLogs.length} registro(s)
                          </span>
                        </div>
                        <TimelineList
                          logs={secLogs}
                          emptyText="Nenhuma modificação registrada nesta seção ainda."
                        />
                      </div>
                    )}

                    {/* Requisitos dentro desta Seção */}
                    {secReqs.length === 0 ? (
                      <div className="p-6 text-center space-y-2">
                        <p className="text-xs text-slate-400">
                          Nenhum requisito cadastrado nesta seção ainda.
                        </p>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openAddRequirement(sec.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 text-xs font-semibold"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Criar Primeiro Requisito em "{sec.title}"
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {secReqs.map(renderRequirementCard)}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Requisitos sem seção (caso existam) */}
              {orphanReqs.length > 0 && (
                <div className="surface-card overflow-hidden">
                  <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-slate-400" />
                      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        Requisitos sem Seção Vinculada ({orphanReqs.length})
                      </h3>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {orphanReqs.map(renderRequirementCard)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 2: PRÉ-AUDITORIA (CHECKLIST RÁPIDO) ==================== */}
      {activeTab === 'preaudit' && (
        <div className="space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Checklist de Pré-Auditoria
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Avalie rapidamente se cada requisito está Conforme, Parcialmente Conforme ou Não Conforme — cada avaliação é registrada automaticamente na linha do tempo da seção.
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                {manual.compliancePercent}% Conforme ({manual.conformeCount}/
                {Math.max(0, manual.requirementsCount - manual.naoAplicavelCount)})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterCompliance('')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                  filterCompliance === ''
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Todos ({manual.requirementsCount})
              </button>
              {ACCREDITATION_COMPLIANCE_STATUSES.map((st) => {
                const count = manual.requirements.filter((r) => r.complianceStatus === st).length;
                const active = filterCompliance === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterCompliance(active ? '' : st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? COMPLIANCE_STYLE[st].btnActive
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {COMPLIANCE_STYLE[st].short} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {filteredReqs.length === 0 ? (
            <div className="surface-card p-8 text-center text-xs text-slate-400">
              Nenhum requisito corresponde aos filtros selecionados.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReqs.map((req) => (
                <div
                  key={req.id}
                  className="surface-card p-4 space-y-3 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          {req.code}
                        </span>
                        {req.sectionName && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            {req.sectionName}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${LEVEL_BADGE[req.requirementLevel].cls}`}
                        >
                          {LEVEL_BADGE[req.requirementLevel].label}
                        </span>
                        {req.isCore && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                            CORE
                          </span>
                        )}
                        {req.processName && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Workflow className="w-3 h-3" />
                            {req.processName}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            req.evidences.length > 0
                              ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {req.evidences.length} evidência(s)
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {req.title}
                      </div>

                      {req.preAuditNotes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <strong>Parecer:</strong> {req.preAuditNotes}
                        </p>
                      )}

                      {/* Resumo clicável das evidências já no checklist */}
                      {req.evidences.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {req.evidences.map((ev) => {
                            const meta = EVIDENCE_TYPE_META[ev.entityType];
                            const EvIcon = meta.icon;
                            return (
                              <Link
                                key={ev.id}
                                to={ev.entityUrl || '#'}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold hover:underline ${meta.pill}`}
                              >
                                <EvIcon className="w-3 h-3" />
                                {ev.entityCode ? `${ev.entityCode} — ` : ''}
                                {ev.entityTitle}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {canEdit &&
                        (
                          [
                            'CONFORME',
                            'PARCIALMENTE_CONFORME',
                            'NAO_CONFORME',
                            'NAO_APLICAVEL',
                          ] as AccreditationComplianceStatus[]
                        ).map((st) => {
                          const isCurrent = req.complianceStatus === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleQuickCompliance(req.id, st)}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
                                isCurrent
                                  ? COMPLIANCE_STYLE[st].btnActive
                                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {COMPLIANCE_STYLE[st].short}
                            </button>
                          );
                        })}

                      <button
                        type="button"
                        onClick={() => openPreAuditModal(req)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/50 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Parecer / Hist.
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openLinkEvidenceModal(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 text-[11px] font-semibold hover:bg-violet-100"
                        >
                          <Link2 className="w-3 h-3" />
                          + Evid.
                        </button>
                      )}

                      {(req.complianceStatus === 'NAO_CONFORME' ||
                        req.complianceStatus === 'PARCIALMENTE_CONFORME') && (
                        <Link
                          to="/strategy/actions"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-[11px] font-semibold hover:bg-rose-100"
                        >
                          <ListChecks className="w-3 h-3" />
                          Plano de Ação
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== ABA 3: MATRIZ DE EVIDÊNCIAS ==================== */}
      {activeTab === 'evidences' && (
        <div className="space-y-4">
          {reqsWithoutEvidence.length > 0 && (
            <div className="surface-card p-4 border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                {reqsWithoutEvidence.length} requisito(s) aplicável(is) ainda sem evidência vinculada
              </div>
              <div className="flex flex-wrap gap-2">
                {reqsWithoutEvidence.slice(0, 10).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => canEdit && openLinkEvidenceModal(r)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500"
                  >
                    <span className="font-mono text-amber-700 dark:text-amber-400">{r.code}</span>
                    <span className="truncate max-w-[200px]">{r.title}</span>
                    {canEdit && <Plus className="w-3 h-3 text-amber-600" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="surface-card p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Matriz Consolidada de Evidências ({allEvidences.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todos os registros do sistema vinculados como comprovação de atendimento dos requisitos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEvidenceTypeFilter('')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border ${
                  evidenceTypeFilter === ''
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Todos os tipos
              </button>
              {ACCREDITATION_EVIDENCE_ENTITY_TYPES.map((t) => {
                const meta = EVIDENCE_TYPE_META[t];
                const Icon = meta.icon;
                const active = evidenceTypeFilter === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setEvidenceTypeFilter(active ? '' : t)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border ${
                      active
                        ? `${meta.pill} ring-2 ring-amber-400`
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {meta.short}
                  </button>
                );
              })}
            </div>

            {allEvidences.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Nenhuma evidência vinculada para este filtro.
              </div>
            ) : (
              <div className="space-y-2.5">
                {allEvidences.map(({ evidence, req }) => {
                  const meta = EVIDENCE_TYPE_META[evidence.entityType];
                  const EvIcon = meta.icon;
                  const isExternal =
                    evidence.entityType === 'EXTERNAL_LINK' &&
                    evidence.entityUrl &&
                    /^https?:\/\//i.test(evidence.entityUrl);

                  return (
                    <div
                      key={evidence.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/40 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pill}`}
                          >
                            <EvIcon className="w-3 h-3" />
                            {ACCREDITATION_EVIDENCE_TYPE_LABELS[evidence.entityType]}
                          </span>
                          {req.sectionName && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              {req.sectionName}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Requisito {req.code}
                          </span>
                        </div>

                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {evidence.entityCode ? `${evidence.entityCode} — ` : ''}
                          {evidence.entityTitle}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Comprova:{' '}
                          <strong className="text-slate-700 dark:text-slate-300">{req.title}</strong>
                        </div>

                        {evidence.notes && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 italic">
                            “{evidence.notes}”
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {evidence.entityUrl &&
                          (isExternal ? (
                            <a
                              href={evidence.entityUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 hover:text-amber-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              Abrir
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <Link
                              to={evidence.entityUrl}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 hover:text-amber-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              Abrir Registro
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          ))}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveEvidence(req.id, evidence.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Desvincular evidência"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== ABA 4: RESUMO & PRONTIDÃO ==================== */}
      {activeTab === 'summary' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500">Prontidão Geral</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {manual.compliancePercent}%
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {manual.conformeCount} de{' '}
                {Math.max(0, manual.requirementsCount - manual.naoAplicavelCount)} aplicáveis
              </div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500">Parcialmente Conformes</div>
              <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {manual.parcialCount}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">precisam de ajustes</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500">Não Conformes</div>
              <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
                {manual.naoConformeCount}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">lacunas críticas</div>
            </div>
            <div className="surface-card p-4">
              <div className="text-[11px] text-slate-500">Não Avaliados</div>
              <div className="mt-1 text-2xl font-bold text-slate-700 dark:text-slate-200">
                {manual.naoAvaliadoCount}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">pendentes pré-auditoria</div>
            </div>
            <div className="surface-card p-4 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-slate-500">Evidências Vinculadas</div>
              <div className="mt-1 text-2xl font-bold text-violet-700 dark:text-violet-300">
                {manual.evidencesCount}
              </div>
              <div className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                {reqsWithoutEvidence.length} req. sem evidência
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Prontidão por Seção */}
            <div className="surface-card p-5 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-500" />
                Prontidão por Seção
              </h2>
              {manual.sections.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma seção cadastrada ainda.</p>
              ) : (
                <div className="space-y-2.5">
                  {manual.sections.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                            {s.code ? `${s.code} — ` : ''}
                            {s.title}
                          </div>
                          {s.ownerUserName && (
                            <div className="text-[10px] text-slate-500 truncate">
                              Resp.: {s.ownerUserName}
                            </div>
                          )}
                        </div>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {s.compliancePercent}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${s.compliancePercent}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-slate-500">
                        <span>{s.conformeCount} conf.</span>
                        <span className="text-amber-600">{s.parcialCount} parc.</span>
                        <span className="text-rose-600">{s.naoConformeCount} NC</span>
                        <span className="text-violet-600">{s.evidencesCount} evid.</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Prontidão por Nível */}
            <div className="surface-card p-5 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                Prontidão por Nível (ONA)
              </h2>
              {readinessByLevel.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum requisito cadastrado ainda.</p>
              ) : (
                <div className="space-y-3">
                  {readinessByLevel.map((row) => (
                    <div key={row.level} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {ACCREDITATION_LEVEL_LABELS[row.level]}
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {row.pct}% ({row.conforme}/{row.applicable})
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                        {row.applicable > 0 && (
                          <>
                            <div
                              className="bg-emerald-500 h-full"
                              style={{ width: `${(row.conforme / row.applicable) * 100}%` }}
                            />
                            <div
                              className="bg-amber-400 h-full"
                              style={{ width: `${(row.parcial / row.applicable) * 100}%` }}
                            />
                            <div
                              className="bg-rose-500 h-full"
                              style={{ width: `${(row.nc / row.applicable) * 100}%` }}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Prontidão por Processo */}
            <div className="surface-card p-5 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Workflow className="w-4 h-4 text-emerald-500" />
                Prontidão por Processo
              </h2>
              {readinessByProcess.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum requisito cadastrado ainda.</p>
              ) : (
                <div className="space-y-2.5">
                  {readinessByProcess.map((row) => (
                    <div
                      key={row.key}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {row.name}
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {row.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${row.pct}%` }} />
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-slate-500">
                        <span>{row.conforme} conf.</span>
                        <span className="text-amber-600">{row.parcial} parc.</span>
                        <span className="text-rose-600">{row.nc} NC</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== ABA 5: HISTÓRICO & LOGS DE ATUALIZAÇÃO ==================== */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-500" />
                  Logs de Atualização & Linhas do Tempo da Acreditação
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Registro completo de todas as modificações no manual, seções, requisitos, avaliações de pré-auditoria e evidências vinculadas.
                </p>
              </div>

              <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setLogViewMode('by_section')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    logViewMode === 'by_section'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Linhas do Tempo por Seção
                </button>
                <button
                  type="button"
                  onClick={() => setLogViewMode('unified')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    logViewMode === 'unified'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Linha do Tempo Geral
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Buscar por descrição, requisito, autor..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <select
                value={logSectionFilter}
                onChange={(e) => setLogSectionFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="">Todas as seções + Geral</option>
                <option value="__GENERAL__">Somente Geral do Manual</option>
                {manual.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `${s.code} — ` : ''}
                    {s.title}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { key: 'ALL', label: 'Todos' },
                    { key: 'SECTION', label: 'Seções' },
                    { key: 'REQUIREMENT', label: 'Requisitos' },
                    { key: 'PRE_AUDIT', label: 'Pré-Auditoria' },
                    { key: 'EVIDENCE', label: 'Evidências' },
                    { key: 'MANUAL', label: 'Manual' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setLogCatFilter(c.key)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-semibold ${
                      logCatFilter === c.key
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {logViewMode === 'unified' ? (
            <div className="surface-card p-5">
              <TimelineList
                logs={filteredLogs}
                emptyText="Nenhum log encontrado para os filtros aplicados."
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Uma linha do tempo dedicada para cada Seção */}
              {manual.sections
                .filter((s) => !logSectionFilter || logSectionFilter === s.id)
                .map((sec) => {
                  const secLogs = filteredLogs.filter((l) => l.sectionId === sec.id);
                  return (
                    <div key={sec.id} className="surface-card overflow-hidden">
                      <div className="px-5 py-3.5 bg-amber-50/60 dark:bg-amber-950/25 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <FolderOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {sec.code ? `${sec.code} — ` : ''}
                            {sec.title}
                          </span>
                          {sec.ownerUserName && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                              <User className="w-3 h-3" />
                              {sec.ownerUserName}
                            </span>
                          )}
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                          {secLogs.length} movimentação(ões)
                        </span>
                      </div>
                      <div className="p-5">
                        <TimelineList
                          logs={secLogs}
                          emptyText="Nenhuma atualização registrada nesta seção com os filtros atuais."
                        />
                      </div>
                    </div>
                  );
                })}

              {/* Logs Gerais do Manual (ou de seções excluídas) */}
              {(!logSectionFilter || logSectionFilter === '__GENERAL__') && (
                <div className="surface-card overflow-hidden">
                  <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-slate-500" />
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        Geral do Manual & Seções Arquivadas/Removidas
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                      {filteredLogs.filter((l) => !l.sectionId).length} movimentação(ões)
                    </span>
                  </div>
                  <div className="p-5">
                    <TimelineList
                      logs={filteredLogs.filter((l) => !l.sectionId)}
                      emptyText="Nenhum evento geral registrado para os filtros atuais."
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL CRIAR / EDITAR SEÇÃO ==================== */}
      {sectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingSectionId ? 'Editar Seção do Manual' : 'Nova Seção do Manual'}
              </h2>
              <button
                type="button"
                onClick={() => setSectionModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSection} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código / Número
                  </label>
                  <input
                    type="text"
                    value={sectionForm.code}
                    onChange={(e) => setSectionForm({ ...sectionForm, code: e.target.value })}
                    placeholder="Ex.: Seção 1"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome da Seção *
                  </label>
                  <input
                    type="text"
                    required
                    value={sectionForm.title}
                    onChange={(e) => setSectionForm({ ...sectionForm, title: e.target.value })}
                    placeholder="Ex.: Gestão Organizacional"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Responsável pela Seção
                </label>
                <SearchableUserSelect
                  users={users}
                  value={sectionForm.ownerUserId}
                  onChange={(val) => setSectionForm({ ...sectionForm, ownerUserId: val })}
                  placeholder="Selecionar responsável pela seção..."
                  emptyLabel="Sem responsável definido"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição / Escopo da Seção (opcional)
                </label>
                <textarea
                  rows={3}
                  value={sectionForm.description}
                  onChange={(e) => setSectionForm({ ...sectionForm, description: e.target.value })}
                  placeholder="Descreva os padrões e subseções abrangidos por esta seção do manual..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSectionModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Seção'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL EDITAR MANUAL ==================== */}
      {editManualOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Editar Manual de Acreditação
              </h2>
              <button
                type="button"
                onClick={() => setEditManualOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveManual} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Manual *
                </label>
                <input
                  type="text"
                  required
                  value={manualForm.title}
                  onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Padrão / Norma
                  </label>
                  <select
                    value={manualForm.standardType}
                    onChange={(e) =>
                      setManualForm({
                        ...manualForm,
                        standardType: e.target.value as AccreditationStandardType,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {ACCREDITATION_STANDARD_TYPES.map((st) => (
                      <option key={st} value={st}>
                        {ACCREDITATION_STANDARD_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Versão
                  </label>
                  <input
                    type="text"
                    value={manualForm.version}
                    onChange={(e) => setManualForm({ ...manualForm, version: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível Alvo
                  </label>
                  <input
                    type="text"
                    value={manualForm.targetLevel}
                    onChange={(e) => setManualForm({ ...manualForm, targetLevel: e.target.value })}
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
                    value={manualForm.status}
                    onChange={(e) =>
                      setManualForm({
                        ...manualForm,
                        status: e.target.value as AccreditationManualStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {ACCREDITATION_MANUAL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {ACCREDITATION_MANUAL_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data Prevista Auditoria
                  </label>
                  <input
                    type="date"
                    value={manualForm.auditTargetDate}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, auditTargetDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Responsável
                </label>
                <SearchableUserSelect
                  users={users}
                  value={manualForm.responsibleUserId}
                  onChange={(val) => setManualForm({ ...manualForm, responsibleUserId: val })}
                  placeholder="Selecionar responsável..."
                  emptyLabel="Não definido"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={manualForm.description}
                  onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditManualOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL CRIAR / EDITAR REQUISITO ==================== */}
      {reqModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingReqId ? 'Editar Requisito do Manual' : 'Novo Requisito na Seção'}
              </h2>
              <button
                type="button"
                onClick={() => setReqModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveRequirement} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Seção do Manual
                  </label>
                  <select
                    value={reqForm.sectionId}
                    onChange={(e) => setReqForm({ ...reqForm, sectionId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Sem seção vinculada</option>
                    {manual.sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code ? `${s.code} — ` : ''}
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Subseção / Padrão (opcional)
                  </label>
                  <input
                    type="text"
                    value={reqForm.subsectionName}
                    onChange={(e) => setReqForm({ ...reqForm, subsectionName: e.target.value })}
                    placeholder="Ex.: 1.1 Liderança Organizacional"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código (auto)
                  </label>
                  <input
                    type="text"
                    value={reqForm.code}
                    onChange={(e) => setReqForm({ ...reqForm, code: e.target.value })}
                    placeholder="Ex.: 1.1.1"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Enunciado / Título do Requisito *
                  </label>
                  <input
                    type="text"
                    required
                    value={reqForm.title}
                    onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })}
                    placeholder="Ex.: Define estrutura organizacional, missão, visão e valores institucionais"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível do Requisito (ONA / Norma)
                  </label>
                  <select
                    value={reqForm.requirementLevel}
                    onChange={(e) =>
                      setReqForm({
                        ...reqForm,
                        requirementLevel: e.target.value as AccreditationRequirementLevel,
                        isCore: e.target.value === 'CORE' ? true : reqForm.isCore,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {ACCREDITATION_REQUIREMENT_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {ACCREDITATION_LEVEL_LABELS[l]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reqForm.isCore}
                      onChange={(e) => setReqForm({ ...reqForm, isCore: e.target.checked })}
                      className="rounded accent-rose-600 w-4 h-4"
                    />
                    Requisito Core (obrigatório para certificação ONA)
                  </label>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Processo Mapeado Relacionado
                  </label>
                  <select
                    value={reqForm.processId}
                    onChange={(e) => {
                      const p = processes.find((item) => item.id === e.target.value);
                      setReqForm({
                        ...reqForm,
                        processId: e.target.value,
                        departmentId: p?.departmentId || reqForm.departmentId,
                      });
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Geral / Sem processo específico</option>
                    {processes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({p.departmentName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor Responsável
                  </label>
                  <select
                    value={reqForm.departmentId}
                    onChange={(e) => setReqForm({ ...reqForm, departmentId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">Institucional</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Critérios / Texto Completo do Manual
                </label>
                <textarea
                  rows={2}
                  value={reqForm.description}
                  onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })}
                  placeholder="Detalhe os critérios avaliados na auditoria..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReqModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : 'Salvar Requisito'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL PRÉ-AUDITORIA (PARECER + HISTÓRICO) ==================== */}
      {auditReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300">
                  Pré-Auditoria • Requisito {auditReq.code}
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {auditReq.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAuditReq(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {canEdit && (
                <form onSubmit={handleSavePreAudit} className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Resultado da Pré-Auditoria
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {ACCREDITATION_COMPLIANCE_STATUSES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setAuditForm({ ...auditForm, complianceStatus: st })}
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold border transition-all ${
                            auditForm.complianceStatus === st
                              ? COMPLIANCE_STYLE[st].btnActive
                              : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {COMPLIANCE_STYLE[st].short}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Parecer do Avaliador / Lacunas / Observações
                    </label>
                    <textarea
                      rows={3}
                      value={auditForm.preAuditNotes}
                      onChange={(e) =>
                        setAuditForm({ ...auditForm, preAuditNotes: e.target.value })
                      }
                      placeholder="Descreva constatações, pontos fortes ou pendências..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = auditReq;
                        setAuditReq(null);
                        openLinkEvidenceModal(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 text-xs font-semibold hover:bg-violet-100"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Evidências ({auditReq.evidences.length})
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
                    >
                      {saving ? 'Salvando...' : 'Registrar Pré-Auditoria'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-amber-500" />
                  Histórico de Pré-Auditorias ({auditReq.auditHistory?.length || 0})
                </div>
                {!auditReq.auditHistory || auditReq.auditHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Nenhuma avaliação de pré-auditoria registrada ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {auditReq.auditHistory.map((h) => (
                      <div
                        key={h.id}
                        className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {h.auditedByName || 'Avaliador'}
                          </span>
                          <span className="text-slate-400">{formatDateTimeBr(h.createdAt)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px]">
                          {h.previousStatus && (
                            <>
                              <span className="text-slate-500">
                                {COMPLIANCE_STYLE[h.previousStatus].short}
                              </span>
                              <span className="text-slate-400">→</span>
                            </>
                          )}
                          <span
                            className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${COMPLIANCE_STYLE[h.newStatus].badge}`}
                          >
                            {ACCREDITATION_COMPLIANCE_LABELS[h.newStatus]}
                          </span>
                        </div>
                        {h.notes && (
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {h.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL VINCULAR EVIDÊNCIA (BUSCA UNIFICADA FÁCIL) ==================== */}
      {evTargetReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-mono font-bold text-violet-700 dark:text-violet-300">
                  Vincular Evidência • Requisito {evTargetReq.code}
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {evTargetReq.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEvTargetReq(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddEvidence} className="p-5 overflow-y-auto space-y-4">
              {evSuccessToast && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {evSuccessToast}
                </div>
              )}

              {/* Busca Global Instantânea no topo */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={evCatalogQuery}
                    onChange={(e) => {
                      setEvCatalogQuery(e.target.value);
                      if (evEntityType === 'EXTERNAL_LINK') setEvEntityType('ALL');
                    }}
                    placeholder="Pesquise qualquer registro do sistema (processo, POP, indicador, RNC, ouvidoria, plano de ação, treinamento...)"
                    className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl border-2 border-violet-200 dark:border-violet-800 focus:border-violet-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-white outline-none"
                  />
                </div>

                {/* Filtros por Módulo com Contagem ao Vivo */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEvEntityType('ALL');
                      setSelectedCatalogItem(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
                      evEntityType === 'ALL'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Todos os Módulos
                    <span className="px-1.5 rounded-full bg-black/15 text-[10px]">
                      {catalogCountsByType.ALL || 0}
                    </span>
                  </button>

                  {ACCREDITATION_EVIDENCE_ENTITY_TYPES.map((t) => {
                    const meta = EVIDENCE_TYPE_META[t];
                    const Icon = meta.icon;
                    const active = evEntityType === t;
                    const cnt = catalogCountsByType[t] || 0;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setEvEntityType(t);
                          setSelectedCatalogItem(null);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
                          active
                            ? `${meta.pill} ring-2 ring-violet-500`
                            : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {meta.short}
                        {t !== 'EXTERNAL_LINK' && (
                          <span className="text-[10px] opacity-75">({cnt})</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {evEntityType === 'EXTERNAL_LINK' ? (
                <div className="space-y-3 p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Descrição da Evidência Externa / Pasta / Ata *
                    </label>
                    <input
                      type="text"
                      required
                      value={evExternalTitle}
                      onChange={(e) => setEvExternalTitle(e.target.value)}
                      placeholder="Ex.: Ata da Comissão de Segurança do Paciente — Dez/2026"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Link / URL / Caminho (opcional)
                    </label>
                    <input
                      type="text"
                      value={evExternalUrl}
                      onChange={(e) => setEvExternalUrl(e.target.value)}
                      placeholder="https://... ou caminho da rede"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {loadingCatalog ? (
                    <div className="p-5 text-center text-xs text-slate-400">
                      Carregando todos os registros do sistema...
                    </div>
                  ) : visibleCatalogItems.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-400">
                      Nenhum registro encontrado. Tente outro termo ou escolha <strong>Externo</strong>.
                    </div>
                  ) : (
                    visibleCatalogItems.map((item) => {
                      const alreadyLinked = linkedEntityKeys.has(
                        `${item.entityType}:${item.entityId}`,
                      );
                      const isSelected =
                        selectedCatalogItem?.entityId === item.entityId &&
                        selectedCatalogItem?.entityType === item.entityType;
                      const meta = EVIDENCE_TYPE_META[item.entityType];
                      const EvIcon = meta.icon;

                      return (
                        <button
                          key={`${item.entityType}-${item.entityId}`}
                          type="button"
                          disabled={alreadyLinked}
                          onClick={() => setSelectedCatalogItem(item)}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                            alreadyLinked
                              ? 'opacity-50 bg-slate-50 dark:bg-slate-900/40 cursor-not-allowed'
                              : isSelected
                                ? 'bg-violet-50 dark:bg-violet-950/50 ring-1 ring-inset ring-violet-400'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 mt-0.5 ${meta.pill}`}
                            >
                              <EvIcon className="w-3 h-3" />
                              {meta.short}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {item.entityCode && (
                                  <span className="font-mono text-violet-700 dark:text-violet-300 mr-1.5">
                                    {item.entityCode}
                                  </span>
                                )}
                                {item.entityTitle}
                              </div>
                              {item.subtitle && (
                                <div className="text-[10px] text-slate-500 truncate">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </div>

                          {alreadyLinked ? (
                            <span className="text-[10px] font-semibold text-emerald-600 shrink-0">
                              Já vinculada
                            </span>
                          ) : isSelected ? (
                            <Check className="w-4 h-4 text-violet-600 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observação / Como comprova o requisito (opcional)
                </label>
                <input
                  type="text"
                  value={evNotes}
                  onChange={(e) => setEvNotes(e.target.value)}
                  placeholder="Ex.: POP aprovado e vigente demonstrando o fluxo padronizado"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              {/* Evidências já vinculadas visíveis dentro do modal */}
              {evTargetReq.evidences.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/40 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Já vinculadas a este requisito ({evTargetReq.evidences.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {evTargetReq.evidences.map((ev) => {
                      const meta = EVIDENCE_TYPE_META[ev.entityType];
                      return (
                        <span
                          key={ev.id}
                          className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg border text-[10px] font-semibold ${meta.pill}`}
                        >
                          {meta.short}: {ev.entityCode ? `${ev.entityCode} — ` : ''}
                          {ev.entityTitle}
                          <button
                            type="button"
                            onClick={() => handleRemoveEvidence(evTargetReq.id, ev.id)}
                            className="p-0.5 rounded hover:bg-black/10"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEvTargetReq(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    (evEntityType === 'EXTERNAL_LINK'
                      ? !evExternalTitle.trim()
                      : !selectedCatalogItem)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {saving ? 'Vinculando...' : 'Vincular Evidência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
