import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Compass,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Link2,
  ListChecks,
  MapPin,
  MessageSquareHeart,
  Plus,
  Printer,
  ScrollText,
  Search,
  ShieldAlert,
  Trash2,
  User,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import {
  DepartmentDto,
  MEETING_LINK_ENTITY_TYPES,
  MEETING_LINK_TYPE_LABELS,
  MEETING_MINUTE_STATUS_LABELS,
  MEETING_MINUTE_STATUSES,
  MEETING_MINUTE_TYPE_LABELS,
  MEETING_MINUTE_TYPES,
  MeetingLinkCatalogItemDto,
  MeetingLinkEntityType,
  MeetingMinuteDto,
  MeetingMinuteStatus,
  MeetingMinuteType,
  MeetingParticipantItemDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const STATUS_BADGE: Record<MeetingMinuteStatus, string> = {
  RASCUNHO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  FINALIZADA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  APROVADA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ARQUIVADA: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const LINK_TYPE_META: Record<
  MeetingLinkEntityType,
  { short: string; icon: React.ElementType; pill: string }
> = {
  ACCREDITATION_REQUIREMENT: {
    short: 'Requisito',
    icon: Award,
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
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
  RNC: {
    short: 'RNC',
    icon: ShieldAlert,
    pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  PROCESS: {
    short: 'Processo',
    icon: Workflow,
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  OMBUDSMAN: {
    short: 'Ouvidoria',
    icon: MessageSquareHeart,
    pill: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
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
};

function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeCsv(val: unknown): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function escapeHtml(val: string | null | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const MeetingMinutesPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canEdit = user?.role !== 'AUDITOR';

  const [minutes, setMinutes] = useState<MeetingMinuteDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [searchQ, setSearchQ] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDept, setFilterDept] = useState('');

  // Modal Criar / Editar Ata
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    meetingType: 'COMISSAO' as MeetingMinuteType,
    status: 'RASCUNHO' as MeetingMinuteStatus,
    meetingDate: toDateTimeLocal(new Date().toISOString()),
    location: '',
    departmentId: '',
    coordinatorUserId: '',
    nextMeetingDate: '',
    agenda: '',
    summary: '',
    decisions: '',
    participants: [] as MeetingParticipantItemDto[],
  });
  const [pickUserId, setPickUserId] = useState('');
  const [externalName, setExternalName] = useState('');
  const [externalRole, setExternalRole] = useState('');

  // Modal / Visualizador Completo da Ata & Vínculos
  const [activeMinute, setActiveMinute] = useState<MeetingMinuteDto | null>(null);
  const [drawerTab, setDrawerTab] = useState<'document' | 'links'>('document');
  const [linkCatalog, setLinkCatalog] = useState<MeetingLinkCatalogItemDto[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [linkTypeFilter, setLinkTypeFilter] = useState<'ALL' | MeetingLinkEntityType>('ALL');
  const [linkQuery, setLinkQuery] = useState('');
  const [selectedLinkItem, setSelectedLinkItem] = useState<MeetingLinkCatalogItemDto | null>(null);
  const [linkNotes, setLinkNotes] = useState('');
  const [linkToast, setLinkToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [minutesData, deptsData, usersData] = await Promise.all([
        apiFetch<MeetingMinuteDto[]>('/meeting-minutes'),
        apiFetch<DepartmentDto[]>('/catalog/departments').catch(() => []),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => []),
      ]);
      setMinutes(Array.isArray(minutesData) ? minutesData : []);
      setDepartments(Array.isArray(deptsData) ? deptsData.filter((d) => d.isActive) : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar as atas de reunião.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Abre automaticamente a ata se vier `?minute=<id>` (ex.: clicando na evidência de um requisito ONA!)
  const openDrawerById = useCallback(
    async (minuteId: string, initialTab: 'document' | 'links' = 'document') => {
      setLinkToast(null);
      setSelectedLinkItem(null);
      setLinkQuery('');
      setLinkNotes('');
      setDrawerTab(initialTab);
      try {
        const detail = await apiFetch<MeetingMinuteDto>(`/meeting-minutes/${minuteId}`);
        setActiveMinute(detail);
      } catch (err: any) {
        setError(err.message || 'Ata de reunião não encontrada.');
      }
    },
    [],
  );

  const closeDrawer = useCallback(() => {
    setActiveMinute(null);
    if (searchParams.has('minute')) {
      const next = new URLSearchParams(searchParams);
      next.delete('minute');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const mId = searchParams.get('minute');
    if (mId && activeMinute?.id !== mId) {
      openDrawerById(mId);
    }
  }, [searchParams, activeMinute?.id, openDrawerById]);

  // Carrega catálogo universal para vincular registros ao abrir o drawer
  useEffect(() => {
    if (!activeMinute) return;
    let active = true;
    (async () => {
      setLoadingCatalog(true);
      try {
        const items = await apiFetch<MeetingLinkCatalogItemDto[]>('/meeting-minutes/link-catalog');
        if (active) setLinkCatalog(Array.isArray(items) ? items : []);
      } catch {
        if (active) setLinkCatalog([]);
      } finally {
        if (active) setLoadingCatalog(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeMinute?.id]);

  // KPIs
  const kpis = useMemo(() => {
    const now = new Date();
    const thisMonth = minutes.filter((m) => {
      const d = new Date(m.meetingDate);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
    const finalized = minutes.filter(
      (m) => m.status === 'APROVADA' || m.status === 'FINALIZADA',
    ).length;
    const drafts = minutes.filter((m) => m.status === 'RASCUNHO').length;
    const totalLinks = minutes.reduce((acc, m) => acc + m.links.length, 0);
    return { total: minutes.length, finalized, drafts, totalLinks, thisMonth };
  }, [minutes]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return minutes.filter((m) => {
      if (filterType && m.meetingType !== filterType) return false;
      if (filterStatus && m.status !== filterStatus) return false;
      if (filterDept && m.departmentId !== filterDept) return false;
      if (q) {
        const partNames = m.participants.map((p) => p.name).join(' ');
        const hay = `${m.code} ${m.title} ${m.agenda || ''} ${m.summary || ''} ${m.decisions || ''} ${m.coordinatorUserName || ''} ${m.departmentName || ''} ${partNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [minutes, searchQ, filterType, filterStatus, filterDept]);

  // Contagens no catálogo de vínculos do drawer
  const linkCatalogCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: linkCatalog.length };
    for (const item of linkCatalog) {
      counts[item.entityType] = (counts[item.entityType] || 0) + 1;
    }
    return counts;
  }, [linkCatalog]);

  const visibleLinkCatalog = useMemo(() => {
    const q = linkQuery.trim().toLowerCase();
    return linkCatalog.filter((item) => {
      if (linkTypeFilter !== 'ALL' && item.entityType !== linkTypeFilter) return false;
      if (q) {
        const typeLabel = MEETING_LINK_TYPE_LABELS[item.entityType] || '';
        const hay = `${item.entityCode || ''} ${item.entityTitle} ${item.subtitle || ''} ${typeLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [linkCatalog, linkTypeFilter, linkQuery]);

  // ==================== HANDLERS CRIAR / EDITAR ATA ====================
  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      title: '',
      meetingType: 'COMISSAO',
      status: 'RASCUNHO',
      meetingDate: toDateTimeLocal(new Date().toISOString()),
      location: '',
      departmentId: '',
      coordinatorUserId: user?.id || '',
      nextMeetingDate: '',
      agenda: '',
      summary: '',
      decisions: '',
      participants: user
        ? [{ userId: user.id, name: user.name, role: 'Coordenador', present: true }]
        : [],
    });
    setPickUserId('');
    setExternalName('');
    setExternalRole('');
    setModalOpen(true);
  };

  const openEditModal = (m: MeetingMinuteDto) => {
    setEditingId(m.id);
    setForm({
      title: m.title,
      meetingType: m.meetingType,
      status: m.status,
      meetingDate: toDateTimeLocal(m.meetingDate),
      location: m.location || '',
      departmentId: m.departmentId || '',
      coordinatorUserId: m.coordinatorUserId || '',
      nextMeetingDate: toDateTimeLocal(m.nextMeetingDate),
      agenda: m.agenda || '',
      summary: m.summary || '',
      decisions: m.decisions || '',
      participants: m.participants || [],
    });
    setPickUserId('');
    setExternalName('');
    setExternalRole('');
    setModalOpen(true);
  };

  const handleAddInternalParticipant = () => {
    if (!pickUserId) return;
    const found = users.find((u) => u.id === pickUserId);
    if (!found) return;
    if (form.participants.some((p) => p.userId === found.id)) {
      setPickUserId('');
      return;
    }
    setForm((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        { userId: found.id, name: found.name, role: 'Participante', present: true },
      ],
    }));
    setPickUserId('');
  };

  const handleAddExternalParticipant = () => {
    const name = externalName.trim();
    if (!name) return;
    setForm((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        {
          userId: null,
          name,
          role: externalRole.trim() || 'Convidado',
          present: true,
        },
      ],
    }));
    setExternalName('');
    setExternalRole('');
  };

  const handleSaveMinute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: form.title.trim(),
        meetingType: form.meetingType,
        status: form.status,
        meetingDate: form.meetingDate ? new Date(form.meetingDate).toISOString() : undefined,
        location: form.location.trim() || null,
        departmentId: form.departmentId || null,
        coordinatorUserId: form.coordinatorUserId || null,
        nextMeetingDate: form.nextMeetingDate
          ? new Date(form.nextMeetingDate).toISOString()
          : null,
        agenda: form.agenda.trim() || null,
        summary: form.summary.trim() || null,
        decisions: form.decisions.trim() || null,
        participants: form.participants,
      };

      const saved = editingId
        ? await apiFetch<MeetingMinuteDto>(`/meeting-minutes/${editingId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch<MeetingMinuteDto>('/meeting-minutes', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setModalOpen(false);
      await loadData();
      setActiveMinute(saved);
    } catch (err: any) {
      setError(err.message || 'Erro ao salvar ata de reunião.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMinute = async (m: MeetingMinuteDto) => {
    if (
      !window.confirm(
        `Excluir definitivamente a ata "${m.title}" (${m.code})? Eventuais vínculos dela como evidência em requisitos também serão removidos.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await apiFetch(`/meeting-minutes/${m.id}`, { method: 'DELETE' });
      setMinutes((prev) => prev.filter((item) => item.id !== m.id));
      if (activeMinute?.id === m.id) {
        closeDrawer();
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir ata de reunião.');
    }
  };

  // ==================== HANDLERS VÍNCULOS DA ATA ====================
  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMinute || !selectedLinkItem) return;
    setSaving(true);
    setError(null);
    setLinkToast(null);
    try {
      const updated = await apiFetch<MeetingMinuteDto>(
        `/meeting-minutes/${activeMinute.id}/links`,
        {
          method: 'POST',
          body: JSON.stringify({
            entityType: selectedLinkItem.entityType,
            entityId: selectedLinkItem.entityId,
            entityCode: selectedLinkItem.entityCode,
            entityTitle: selectedLinkItem.entityTitle,
            entityUrl: selectedLinkItem.entityUrl,
            notes: linkNotes.trim() || null,
          }),
        },
      );
      setActiveMinute(updated);
      setMinutes((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      const wasReq = selectedLinkItem.entityType === 'ACCREDITATION_REQUIREMENT';
      setSelectedLinkItem(null);
      setLinkNotes('');
      setLinkToast(
        wasReq
          ? 'Requisito vinculado! Esta ata também foi adicionada automaticamente como evidência no requisito de acreditação.'
          : 'Registro vinculado com sucesso à ata de reunião.',
      );
    } catch (err: any) {
      setError(err.message || 'Erro ao vincular registro à ata.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    if (!activeMinute || !window.confirm('Remover este vínculo da ata?')) return;
    setError(null);
    try {
      const updated = await apiFetch<MeetingMinuteDto>(
        `/meeting-minutes/${activeMinute.id}/links/${linkId}`,
        { method: 'DELETE' },
      );
      setActiveMinute(updated);
      setMinutes((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err: any) {
      setError(err.message || 'Erro ao remover vínculo.');
    }
  };

  // ==================== IMPRIMIR ATA FORMATADA ====================
  const handlePrintMinute = (m: MeetingMinuteDto) => {
    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) return;
    const partRows =
      m.participants.length > 0
        ? m.participants
            .map(
              (p) =>
                `<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.role || 'Participante')}</td><td>${p.present ? 'Presente' : 'Ausente'}</td></tr>`,
            )
            .join('')
        : '<tr><td colspan="3">Nenhum participante listado.</td></tr>';
    const linkRows =
      m.links.length > 0
        ? m.links
            .map(
              (l) =>
                `<li><strong>[${escapeHtml(MEETING_LINK_TYPE_LABELS[l.entityType])}]</strong> ${escapeHtml(l.entityCode ? l.entityCode + ' — ' : '')}${escapeHtml(l.entityTitle)}${l.notes ? ` — <em>${escapeHtml(l.notes)}</em>` : ''}</li>`,
            )
            .join('')
        : '<li>Nenhum vínculo registrado.</li>';

    win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(m.code)} — ${escapeHtml(m.title)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    h1 { font-size: 20px; margin: 4px 0 8px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #475569; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 22px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; font-size: 12px; background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; }
    .block { white-space: pre-wrap; font-size: 13px; margin-top: 6px; }
    ul { font-size: 12px; padding-left: 18px; }
    .sign { margin-top: 48px; display: grid; grid-template-columns: 1fr 1fr; gap: 36px; text-align: center; font-size: 12px; }
    .sign div { border-top: 1px solid #334155; padding-top: 6px; }
  </style>
</head>
<body>
  <div style="font-size:11px;font-weight:bold;color:#b45309;">ATA DE REUNIÃO • ${escapeHtml(m.code)} • ${escapeHtml(MEETING_MINUTE_STATUS_LABELS[m.status])}</div>
  <h1>${escapeHtml(m.title)}</h1>
  <div class="meta">
    <div><strong>Tipo:</strong> ${escapeHtml(MEETING_MINUTE_TYPE_LABELS[m.meetingType])}</div>
    <div><strong>Data e Hora:</strong> ${escapeHtml(formatDateTimeBr(m.meetingDate))}</div>
    <div><strong>Setor / Comissão:</strong> ${escapeHtml(m.departmentName || 'Institucional')}</div>
    <div><strong>Coordenador:</strong> ${escapeHtml(m.coordinatorUserName || 'Não informado')}</div>
    <div><strong>Local:</strong> ${escapeHtml(m.location || 'Não informado')}</div>
    <div><strong>Próxima Reunião:</strong> ${escapeHtml(m.nextMeetingDate ? formatDateTimeBr(m.nextMeetingDate) : 'Não agendada')}</div>
  </div>
  <h2>Participantes (${m.participants.length})</h2>
  <table>
    <thead><tr><th>Nome</th><th>Função / Papel</th><th>Presença</th></tr></thead>
    <tbody>${partRows}</tbody>
  </table>
  <h2>Pauta da Reunião</h2>
  <div class="block">${escapeHtml(m.agenda || 'Não informada.')}</div>
  <h2>Resumo / Assuntos Discutidos</h2>
  <div class="block">${escapeHtml(m.summary || 'Não informado.')}</div>
  <h2>Deliberações e Encaminhamentos</h2>
  <div class="block">${escapeHtml(m.decisions || 'Não informadas.')}</div>
  <h2>Vínculos com o Sistema & Evidências (${m.links.length})</h2>
  <ul>${linkRows}</ul>
  <div class="sign">
    <div>${escapeHtml(m.coordinatorUserName || 'Coordenador da Reunião')}</div>
    <div>Qualidade / Acreditação</div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  // ==================== EXPORTAR CSV ====================
  const handleExportCsv = () => {
    const header = [
      'Código',
      'Título',
      'Tipo',
      'Status',
      'Data/Hora',
      'Local',
      'Setor/Comissão',
      'Coordenador',
      'Participantes',
      'Pauta',
      'Deliberações',
      'Vínculos',
    ];
    const rows = filtered.map((m) => [
      m.code,
      m.title,
      MEETING_MINUTE_TYPE_LABELS[m.meetingType],
      MEETING_MINUTE_STATUS_LABELS[m.status],
      formatDateTimeBr(m.meetingDate),
      m.location || '',
      m.departmentName || '',
      m.coordinatorUserName || '',
      m.participants.map((p) => `${p.name}${p.present ? '' : ' (Ausente)'}`).join(', '),
      m.agenda || '',
      m.decisions || '',
      m.links
        .map(
          (l) =>
            `[${LINK_TYPE_META[l.entityType]?.short || l.entityType}] ${l.entityCode ? l.entityCode + ' - ' : ''}${l.entityTitle}`,
        )
        .join(' | '),
    ]);
    const csv =
      '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `atas-de-reuniao-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const linkedKeys = new Set(
    (activeMinute?.links || []).map((l) => `${l.entityType}:${l.entityId}`),
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="surface-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
            <ScrollText className="w-3.5 h-3.5" />
            Acreditação • Registros & Evidências
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Atas de Reunião
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Registre todas as atas de comissões, diretoria, qualidade e pré-auditoria, e vincule-as
            diretamente como evidências de requisitos ONA ou associadas a planejamentos, RNCs,
            processos, ouvidorias e planos de ação.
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
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-semibold shadow-sm shadow-amber-500/20"
            >
              <Plus className="w-4 h-4" />
              Nova Ata de Reunião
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

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total de Atas</span>
            <ScrollText className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {kpis.total}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Finalizadas / Aprovadas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {kpis.finalized}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Em Rascunho</span>
            <FileText className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {kpis.drafts}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Vínculos com Sistema</span>
            <Link2 className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-violet-700 dark:text-violet-300">
            {kpis.totalLinks}
          </div>
        </div>
        <div className="surface-card p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Atas neste Mês</span>
            <Calendar className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {kpis.thisMonth}
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="surface-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar por código, título, pauta, deliberação, participante..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="">Todos os tipos de reunião</option>
          {MEETING_MINUTE_TYPES.map((t) => (
            <option key={t} value={t}>
              {MEETING_MINUTE_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="">Todos os status</option>
          {MEETING_MINUTE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {MEETING_MINUTE_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <select
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="">Todos os setores / comissões</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Atas */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando atas de reunião...
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
            <ScrollText className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nenhuma ata de reunião registrada
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Cadastre atas de reuniões das comissões, qualidade e diretoria para utilizá-las como
              evidências de acreditação e vinculá-las aos processos e planos do hospital.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Registrar Primeira Ata
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <div
              key={m.id}
              onClick={() => openDrawerById(m.id, 'document')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openDrawerById(m.id, 'document');
                }
              }}
              className="surface-card p-4 sm:p-5 space-y-3 border border-slate-200/80 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-600 cursor-pointer transition-all group"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
                      {m.code}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {MEETING_MINUTE_TYPE_LABELS[m.meetingType]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[m.status]}`}
                    >
                      {MEETING_MINUTE_STATUS_LABELS[m.status]}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDateTimeBr(m.meetingDate)}
                    </span>
                  </div>

                  <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                    {m.title}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {m.coordinatorUserName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        Coord.:{' '}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {m.coordinatorUserName}
                        </strong>
                      </span>
                    )}
                    {m.departmentName && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" />
                        {m.departmentName}
                      </span>
                    )}
                    {m.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {m.location}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {m.participants.length} participante(s)
                    </span>
                  </div>

                  {m.decisions && (
                    <div className="p-2.5 rounded-lg bg-slate-50/90 dark:bg-slate-900/60 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                      <strong className="text-slate-800 dark:text-slate-200">Deliberações: </strong>
                      {m.decisions}
                    </div>
                  )}
                </div>

                <div
                  className="flex flex-wrap items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => openDrawerById(m.id, 'document')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:hover:bg-amber-950 dark:text-amber-300 text-xs font-semibold"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Visualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => openDrawerById(m.id, 'links')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:hover:bg-violet-950 dark:text-violet-300 text-xs font-semibold"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Vincular
                    {m.links.length > 0 && (
                      <span className="px-1.5 rounded-full bg-violet-200/80 dark:bg-violet-800 text-[10px]">
                        {m.links.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintMinute(m)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Imprimir / Salvar PDF"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Editar ata"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMinute(m)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Excluir ata"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Vínculos já associados à ata */}
              {m.links.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                    Vinculada a:
                  </span>
                  {m.links.map((l) => {
                    const meta = LINK_TYPE_META[l.entityType];
                    const LIcon = meta.icon;
                    return (
                      <Link
                        key={l.id}
                        to={l.entityUrl || '#'}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold hover:underline ${meta.pill}`}
                      >
                        <LIcon className="w-3 h-3" />
                        <span>{meta.short}:</span>
                        <span className="truncate max-w-[200px]">
                          {l.entityCode ? `${l.entityCode} — ` : ''}
                          {l.entityTitle}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ==================== MODAL CRIAR / EDITAR ATA ==================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editingId ? 'Editar Ata de Reunião' : 'Nova Ata de Reunião'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Após salvar, você poderá vincular esta ata a requisitos de acreditação, planejamentos, RNCs, processos e ouvidorias.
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

            <form onSubmit={handleSaveMinute} className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Título / Assunto da Reunião *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex.: Reunião Mensal do Núcleo de Segurança do Paciente — Dez/2026"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Reunião
                  </label>
                  <select
                    value={form.meetingType}
                    onChange={(e) =>
                      setForm({ ...form, meetingType: e.target.value as MeetingMinuteType })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {MEETING_MINUTE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MEETING_MINUTE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status da Ata
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as MeetingMinuteStatus })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {MEETING_MINUTE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {MEETING_MINUTE_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data e Hora *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.meetingDate}
                    onChange={(e) => setForm({ ...form, meetingDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Setor / Comissão
                  </label>
                  <select
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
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
                    Coordenador da Reunião
                  </label>
                  <SearchableUserSelect
                    users={users}
                    value={form.coordinatorUserId}
                    onChange={(val) => setForm({ ...form, coordinatorUserId: val })}
                    placeholder="Selecionar coordenador..."
                    emptyLabel="Não definido"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Local / Sala / Link
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Ex.: Auditório / Sala 2 / Online"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Participantes */}
              <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-amber-500" />
                  Participantes da Reunião ({form.participants.length})
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex gap-1.5">
                    <div className="flex-1">
                      <SearchableUserSelect
                        users={users}
                        value={pickUserId}
                        onChange={setPickUserId}
                        placeholder="Adicionar colaborador..."
                        emptyLabel="Selecionar..."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddInternalParticipant}
                      disabled={!pickUserId}
                      className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-xs font-semibold shrink-0"
                    >
                      + Add
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={externalName}
                      onChange={(e) => setExternalName(e.target.value)}
                      placeholder="Participante externo..."
                      className="flex-1 px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={externalRole}
                      onChange={(e) => setExternalRole(e.target.value)}
                      placeholder="Cargo"
                      className="w-24 px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddExternalParticipant}
                      disabled={!externalName.trim()}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold shrink-0"
                    >
                      +
                    </button>
                  </div>
                </div>

                {form.participants.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {form.participants.map((p, idx) => (
                      <div
                        key={`${p.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={p.present}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              participants: prev.participants.map((item, i) =>
                                i === idx ? { ...item, present: e.target.checked } : item,
                              ),
                            }))
                          }
                          title="Marcar presença"
                          className="accent-emerald-600"
                        />
                        <span className={p.present ? 'font-semibold' : 'line-through text-slate-400'}>
                          {p.name}
                        </span>
                        {p.role && <span className="text-slate-400">({p.role})</span>}
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              participants: prev.participants.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pauta da Reunião
                </label>
                <textarea
                  rows={2}
                  value={form.agenda}
                  onChange={(e) => setForm({ ...form, agenda: e.target.value })}
                  placeholder="1. Revisão de indicadores; 2. Análise de RNCs abertas; 3. Preparação ONA..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Resumo / Assuntos Discutidos
                </label>
                <textarea
                  rows={3}
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  placeholder="Registre os pontos debatidos durante a reunião..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Deliberações e Encaminhamentos
                </label>
                <textarea
                  rows={3}
                  value={form.decisions}
                  onChange={(e) => setForm({ ...form, decisions: e.target.value })}
                  placeholder="Decisões tomadas, responsáveis e prazos definidos..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="sm:w-1/2">
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Próxima Reunião (opcional)
                </label>
                <input
                  type="datetime-local"
                  value={form.nextMeetingDate}
                  onChange={(e) => setForm({ ...form, nextMeetingDate: e.target.value })}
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
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Salvar Ata'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL VISUALIZADOR COMPLETO DA ATA + VÍNCULOS ==================== */}
      {activeMinute && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={closeDrawer}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabeçalho do Visualizador */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
                      {activeMinute.code}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {MEETING_MINUTE_TYPE_LABELS[activeMinute.meetingType]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[activeMinute.status]}`}
                    >
                      {MEETING_MINUTE_STATUS_LABELS[activeMinute.status]}
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-1.5 leading-snug">
                    {activeMinute.title}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePrintMinute(activeMinute)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimir
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditModal(activeMinute)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeDrawer}
                    className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Abas: Conteúdo Completo vs Vínculos com o Sistema */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab('document')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    drawerTab === 'document'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Conteúdo Completo da Ata
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('links')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    drawerTab === 'links'
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Vínculos com o Sistema ({activeMinute.links.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {drawerTab === 'document' ? (
                <>
                  {/* Ficha da Reunião */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50/90 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Data e Hora
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {formatDateTimeBr(activeMinute.meetingDate)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Coordenador
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {activeMinute.coordinatorUserName || 'Não definido'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Setor / Comissão
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {activeMinute.departmentName || 'Institucional'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Local / Sala
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {activeMinute.location || 'Não informado'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Próxima Reunião
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {activeMinute.nextMeetingDate
                          ? formatDateTimeBr(activeMinute.nextMeetingDate)
                          : 'Não agendada'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        Registrada por
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {activeMinute.createdByName || '—'} ({formatDateBr(activeMinute.createdAt)})
                      </div>
                    </div>
                  </div>

                  {/* Tabela de Participantes */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-amber-500" />
                      Participantes ({activeMinute.participants.length})
                    </div>
                    {activeMinute.participants.length === 0 ? (
                      <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                        Nenhum participante listado nesta ata.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 dark:bg-slate-950/60 text-[10px] uppercase text-slate-500">
                            <tr>
                              <th className="px-3.5 py-2 font-bold">Nome</th>
                              <th className="px-3.5 py-2 font-bold">Função / Papel</th>
                              <th className="px-3.5 py-2 font-bold text-right">Presença</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {activeMinute.participants.map((p, idx) => (
                              <tr key={`${p.name}-${idx}`}>
                                <td className="px-3.5 py-2 font-semibold text-slate-800 dark:text-slate-200">
                                  {p.name}
                                </td>
                                <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">
                                  {p.role || 'Participante'}
                                </td>
                                <td className="px-3.5 py-2 text-right">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      p.present
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {p.present ? 'Presente' : 'Ausente'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Pauta da Reunião */}
                  <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
                      Pauta da Reunião
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {activeMinute.agenda || 'Não informada.'}
                    </p>
                  </div>

                  {/* Resumo / Assuntos Discutidos */}
                  <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
                      Resumo / Assuntos Discutidos
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {activeMinute.summary || 'Não informado.'}
                    </p>
                  </div>

                  {/* Deliberações e Encaminhamentos */}
                  <div className="p-4 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider font-bold text-emerald-700 dark:text-emerald-400">
                      Deliberações e Encaminhamentos
                    </div>
                    <p className="text-xs sm:text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {activeMinute.decisions || 'Nenhuma deliberação registrada.'}
                    </p>
                  </div>

                  {/* Resumo de Vínculos com atalho para gerenciar */}
                  <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Link2 className="w-4 h-4 text-violet-500" />
                        Registros Vinculados & Evidências ({activeMinute.links.length})
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setDrawerTab('links')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold"
                        >
                          <Plus className="w-3 h-3" />
                          Gerenciar Vínculos
                        </button>
                      )}
                    </div>

                    {activeMinute.links.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhum vínculo cadastrado ainda. Clique em <strong>Gerenciar Vínculos</strong> para associar esta ata a requisitos ONA, planejamentos, RNCs, processos ou ouvidorias.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeMinute.links.map((l) => {
                          const meta = LINK_TYPE_META[l.entityType];
                          const LIcon = meta.icon;
                          return (
                            <Link
                              key={l.id}
                              to={l.entityUrl || '#'}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-violet-400 flex items-start gap-2 transition-all"
                            >
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${meta.pill}`}
                              >
                                <LIcon className="w-3 h-3" />
                                {meta.short}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {l.entityCode ? `${l.entityCode} — ` : ''}
                                  {l.entityTitle}
                                </div>
                                {l.notes && (
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {l.notes}
                                  </div>
                                )}
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {/* Aba 2: Vínculos Existentes + Buscador Universal */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-violet-500" />
                      Vínculos desta Ata com o Sistema ({activeMinute.links.length})
                    </div>

                    {activeMinute.links.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhum vínculo ainda. Use o buscador abaixo para atrelar esta ata como
                        evidência de requisitos de acreditação ou vinculá-la a planejamentos, RNCs,
                        processos ou ouvidorias.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeMinute.links.map((l) => {
                          const meta = LINK_TYPE_META[l.entityType];
                          const LIcon = meta.icon;
                          return (
                            <div
                              key={l.id}
                              className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/50 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold border ${meta.pill}`}
                                  >
                                    <LIcon className="w-3 h-3" />
                                    {MEETING_LINK_TYPE_LABELS[l.entityType]}
                                  </span>
                                  {l.entityCode && (
                                    <span className="text-[10px] font-mono font-bold text-slate-500">
                                      {l.entityCode}
                                    </span>
                                  )}
                                </div>
                                <Link
                                  to={l.entityUrl || '#'}
                                  className="text-xs font-bold text-slate-900 dark:text-white hover:text-violet-600 inline-flex items-center gap-1"
                                >
                                  <span className="truncate">{l.entityTitle}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </Link>
                                {l.notes && (
                                  <div className="text-[11px] text-slate-500">{l.notes}</div>
                                )}
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLink(l.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                                  title="Remover vínculo"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {canEdit && (
                    <form
                      onSubmit={handleAddLink}
                      className="p-4 rounded-2xl bg-violet-50/60 dark:bg-violet-950/25 border border-violet-200/80 dark:border-violet-800/60 space-y-3"
                    >
                      <div>
                        <div className="text-xs font-bold text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                          <Plus className="w-4 h-4 text-violet-600" />
                          Vincular a Requisito, Planejamento, RNC, Processo, Ouvidoria ou outro registro
                        </div>
                        <p className="text-[11px] text-violet-700/90 dark:text-violet-300/80 mt-0.5">
                          Ao vincular a um <strong>Requisito de Acreditação</strong>, esta ata entra
                          automaticamente como evidência de cumprimento naquele requisito.
                        </p>
                      </div>

                      {linkToast && (
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          {linkToast}
                        </div>
                      )}

                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={linkQuery}
                          onChange={(e) => setLinkQuery(e.target.value)}
                          placeholder="Pesquise por requisito ONA, planejamento, RNC, processo, ouvidoria, plano de ação..."
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLinkTypeFilter('ALL');
                            setSelectedLinkItem(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border ${
                            linkTypeFilter === 'ALL'
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Todos ({linkCatalogCounts.ALL || 0})
                        </button>
                        {MEETING_LINK_ENTITY_TYPES.map((t) => {
                          const meta = LINK_TYPE_META[t];
                          const active = linkTypeFilter === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                setLinkTypeFilter(t);
                                setSelectedLinkItem(null);
                              }}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                                active
                                  ? `${meta.pill} ring-2 ring-violet-500`
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {meta.short} ({linkCatalogCounts[t] || 0})
                            </button>
                          );
                        })}
                      </div>

                      <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 divide-y divide-slate-100 dark:divide-slate-800">
                        {loadingCatalog ? (
                          <div className="p-4 text-center text-xs text-slate-400">
                            Carregando registros...
                          </div>
                        ) : visibleLinkCatalog.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-400">
                            Nenhum registro encontrado.
                          </div>
                        ) : (
                          visibleLinkCatalog.map((item) => {
                            const already = linkedKeys.has(`${item.entityType}:${item.entityId}`);
                            const selected =
                              selectedLinkItem?.entityId === item.entityId &&
                              selectedLinkItem?.entityType === item.entityType;
                            const meta = LINK_TYPE_META[item.entityType];
                            const Icon = meta.icon;

                            return (
                              <button
                                key={`${item.entityType}-${item.entityId}`}
                                type="button"
                                disabled={already}
                                onClick={() => setSelectedLinkItem(item)}
                                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                                  already
                                    ? 'opacity-50 bg-slate-50 dark:bg-slate-900/40 cursor-not-allowed'
                                    : selected
                                      ? 'bg-violet-50 dark:bg-violet-950/50'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <div className="flex items-start gap-2 min-w-0 flex-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold border shrink-0 mt-0.5 ${meta.pill}`}
                                  >
                                    <Icon className="w-3 h-3" />
                                    {meta.short}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                      {item.entityCode && (
                                        <span className="font-mono text-violet-700 dark:text-violet-300 mr-1">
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
                                {already ? (
                                  <span className="text-[10px] font-semibold text-emerald-600 shrink-0">
                                    Vinculado
                                  </span>
                                ) : selected ? (
                                  <Check className="w-4 h-4 text-violet-600 shrink-0" />
                                ) : null}
                              </button>
                            );
                          })
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={linkNotes}
                          onChange={(e) => setLinkNotes(e.target.value)}
                          placeholder="Observação do vínculo (opcional)..."
                          className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={saving || !selectedLinkItem}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          {saving ? 'Vinculando...' : 'Vincular à Ata'}
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
