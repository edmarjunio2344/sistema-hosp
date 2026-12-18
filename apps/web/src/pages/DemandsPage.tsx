import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  List as ListIcon,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  CategoryDto,
  CHANNEL_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_STATUSES,
  DemandPriority,
  DemandSummaryDto,
  DepartmentDto,
  ORIGIN_CHANNELS,
  OriginChannel,
  PRIORITY_LABELS,
  STATUS_LABELS,
  SystemDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import {
  formatDateTimeBr,
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
} from '../lib/format';
import { RichTextEditor } from '../components/RichTextEditor';

type ViewMode = 'LIST' | 'BY_SECTOR' | 'CALENDAR';

interface DirectoryUser {
  id: string;
  name: string;
  role: string;
  departmentId: string | null;
}

export const DemandsPage: React.FC = () => {
  const { user, canMutate } = useAuth();
  const [viewMode, setViewMode] = useState<ViewMode>('LIST');
  const [demands, setDemands] = useState<DemandSummaryDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [allDepartments, setAllDepartments] = useState<DepartmentDto[]>([]);
  const [systems, setSystems] = useState<SystemDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [searchQ, setSearchQ] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterSystem, setFilterSystem] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [includeDeleted, setIncludeDeleted] = useState(false);

  // Modal Nova Ocorrência
  const [showCreate, setShowCreate] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formChannel, setFormChannel] = useState<OriginChannel>('REUNIAO');
  const [formEvidence, setFormEvidence] = useState('');
  const [formPriority, setFormPriority] = useState<DemandPriority>('MEDIA');
  const [formDeptIds, setFormDeptIds] = useState<string[]>([]);
  const [formSystemId, setFormSystemId] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formRequesterId, setFormRequesterId] = useState('');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formFiles, setFormFiles] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);

  // Calendário Histórico (por data de registro)
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const loadDemands = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set('status', filterStatus);
      if (filterPriority) params.set('priority', filterPriority);
      if (filterDept) params.set('departmentId', filterDept);
      if (filterSystem) params.set('systemId', filterSystem);
      if (onlyMine && user) params.set('requesterId', user.id);
      if (includeDeleted) params.set('includeDeleted', 'true');
      if (searchQ.trim()) params.set('q', searchQ.trim());

      const list = await apiFetch<DemandSummaryDto[]>(`/demands?${params.toString()}`);
      setDemands(list);
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar informações.');
    } finally {
      setLoading(false);
    }
  }, [
    filterStatus,
    filterPriority,
    filterDept,
    filterSystem,
    onlyMine,
    includeDeleted,
    searchQ,
    user,
  ]);

  useEffect(() => {
    Promise.all([
      apiFetch<DepartmentDto[]>('/catalog/departments'),
      apiFetch<SystemDto[]>('/catalog/systems'),
      apiFetch<CategoryDto[]>('/catalog/categories'),
      apiFetch<DirectoryUser[]>('/users/directory'),
    ])
      .then(([deps, syss, cats, dir]) => {
        const accessibleIds = new Set(
          user?.allowedDepartmentIds?.length
            ? user.allowedDepartmentIds
            : user?.departmentId
              ? [user.departmentId]
              : [],
        );
        const visibleDeps =
          user && (user.role === 'FUNCIONARIO' || user.role === 'GESTOR')
            ? deps.filter((d) => accessibleIds.has(d.id))
            : deps;

        setDepartments(visibleDeps);
        setAllDepartments(deps);
        setSystems(syss);
        setCategories(cats);
        setDirectory(dir);
        if (deps.length > 0) {
          const defaultId = user?.departmentId || visibleDeps[0]?.id || deps[0].id;
          setFormDeptIds(defaultId ? [defaultId] : []);
        }
        if (user) {
          setFormRequesterId(user.id);
        }
      })
      .catch(() => { });
  }, [user]);

  useEffect(() => {
    loadDemands();
  }, [loadDemands]);

  const handleCreateDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formDeptIds.length === 0) {
      setError('Selecione pelo menos um setor.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const tags = formTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const created = await apiFetch<{ id: string; createdIds?: string[] }>('/demands', {
        method: 'POST',
        body: JSON.stringify({
          title: formTitle,
          descriptionHtml: formDesc,
          originChannel: formChannel,
          originEvidence: formEvidence,
          priority: formPriority,
          departmentId: formDeptIds[0],
          departmentIds: formDeptIds,
          systemId: formSystemId || null,
          categoryId: formCategoryId || null,
          requesterId: formRequesterId || undefined,
          assigneeId: formAssigneeId || null,
          dueDate: null,
          tags,
        }),
      });

      const targetIds = created?.createdIds?.length
        ? created.createdIds
        : created?.id
          ? [created.id]
          : [];

      if (formFiles.length > 0 && targetIds.length > 0) {
        for (const demandId of targetIds) {
          for (const file of formFiles) {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('demandId', demandId);
            await apiFetch('/attachments/upload', { method: 'POST', body: fd });
          }
        }
      }

      setShowCreate(false);
      setFormTitle('');
      setFormDesc('');
      setFormEvidence('');
      setFormTags('');
      setFormFiles([]);
      await loadDemands();
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar informação.');
    } finally {
      setCreating(false);
    }
  };

  const stats = useMemo(() => {
    const active = demands.filter((d) => !d.deletedAt);
    const sectorsSet = new Set(active.map((d) => d.departmentId));
    return {
      total: active.length,
      sectorsWithRecords: sectorsSet.size,
      critical: active.filter((d) => d.priority === 'CRITICA' || d.priority === 'ALTA')
        .length,
      withAttachments: active.filter((d) => d.attachmentsCount > 0).length,
    };
  }, [demands]);

  // Agrupamento por Setor para a visão "Por Setor"
  const groupedBySector = useMemo(() => {
    const map = new Map<string, { name: string; items: DemandSummaryDto[] }>();
    for (const d of demands.filter((x) => !x.deletedAt)) {
      const entry = map.get(d.departmentId) || { name: d.departmentName, items: [] };
      entry.items.push(d);
      map.set(d.departmentId, entry);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [demands]);

  // Calendário Histórico (por data de registro `requestedAt`)
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstWeekDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ date: Date | null; items: DemandSummaryDto[] }> = [];
    for (let i = 0; i < firstWeekDay; i++) {
      cells.push({ date: null, items: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      const key = d.toISOString().slice(0, 10);
      const items = demands.filter(
        (dem) => dem.requestedAt && new Date(dem.requestedAt).toISOString().slice(0, 10) === key,
      );
      cells.push({ date: d, items });
    }
    return cells;
  }, [calMonth, demands]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Minimalista */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Informações
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Registre regras, avisos e decisões importantes dos 19 setores para consultar sempre que precisar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Modo de visualização"
            className="inline-flex rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/80 backdrop-blur-md p-1 shadow-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'LIST'}
              onClick={() => setViewMode('LIST')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${viewMode === 'LIST'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <ListIcon className="w-3.5 h-3.5" />
              Lista
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'BY_SECTOR'}
              onClick={() => setViewMode('BY_SECTOR')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${viewMode === 'BY_SECTOR'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Por Setor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'CALENDAR'}
              onClick={() => setViewMode('CALENDAR')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${viewMode === 'CALENDAR'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendário
            </button>
          </div>

          {canMutate && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2.5 text-xs btn-brand"
            >
              <Plus className="w-4 h-4" />
              Nova Informação
            </button>
          )}
        </div>
      </div>

      {/* Cards de Resumo Minimalistas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="surface-card-hover p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total de Informações
          </div>
          <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-1.5">
            {stats.total}
          </div>
        </div>
        <div className="surface-card-hover p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Setores com Registros
          </div>
          <div className="text-2xl font-bold tracking-tight text-indigo-600 dark:text-indigo-400 mt-1.5">
            {stats.sectorsWithRecords}{' '}
            <span className="text-xs font-normal text-slate-400">
              / {departments.length || 19}
            </span>
          </div>
        </div>
        <div className="surface-card-hover p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Importantes / Essenciais
          </div>
          <div className="text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400 mt-1.5">
            {stats.critical}
          </div>
        </div>
        <div className="surface-card-hover p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Com Anexos
          </div>
          <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 mt-1.5">
            {stats.withAttachments}
          </div>
        </div>
      </div>

      {/* Barra de Filtros Limpa */}
      <div className="surface-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-12 xl:col-span-5 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Filtrar por código (INF-2026-...), assunto ou tema (ex.: repasse médico)..."
              className="w-full min-w-0 pl-10 pr-3 py-2 text-xs input-clean"
            />
          </div>

          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            aria-label="Filtrar por setor"
            className="w-full min-w-0 md:col-span-4 xl:col-span-3 px-3 py-2 text-xs input-clean"
          >
            <option value="">Todos os 19 Setores</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Filtrar por situação"
            className="w-full min-w-0 md:col-span-4 xl:col-span-2 px-3 py-2 text-xs input-clean"
          >
            <option value="">Todas as Situações</option>
            {DEMAND_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            aria-label="Filtrar por relevância"
            className="w-full min-w-0 md:col-span-4 xl:col-span-2 px-3 py-2 text-xs input-clean"
          >
            <option value="">Todas as Relevâncias</option>
            {DEMAND_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                {PRIORITY_LABELS[pr]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4 pt-0.5">
          <select
            value={filterSystem}
            onChange={(e) => setFilterSystem(e.target.value)}
            aria-label="Filtrar por sistema"
            className="w-full sm:w-auto sm:min-w-[180px] px-3 py-1.5 text-xs input-clean"
          >
            <option value="">Todos os Sistemas</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Criadas por mim
          </label>

          {user?.role !== 'FUNCIONARIO' && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => setIncludeDeleted(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Exibir arquivadas
            </label>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* VISÃO 1: LISTA */}
      {viewMode === 'LIST' && (
        <div className="animate-page-enter surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-3.5 whitespace-nowrap">Código</th>
                  <th className="py-3 px-3.5">Informação / Assunto</th>
                  <th className="py-3 px-3.5">Setor</th>
                  <th className="hidden xl:table-cell py-3 px-3.5">Responsável pela criação</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Situação / Relevância</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Registrado em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Carregando informações...
                    </td>
                  </tr>
                ) : demands.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Nenhuma informação encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  demands.map((d) => (
                    <tr
                      key={d.id}
                      className={`hover:bg-indigo-50/35 dark:hover:bg-slate-800/45 transition-colors ${d.deletedAt ? 'opacity-60 bg-rose-50/30 dark:bg-rose-950/20' : ''
                        }`}
                    >
                      <td className="py-3.5 px-3.5 whitespace-nowrap font-mono font-semibold text-indigo-600 dark:text-indigo-400 align-top">
                        <Link to={`/demands/${d.id}`} className="hover:underline">
                          {d.code}
                        </Link>
                        {d.underAuditHold && (
                          <span
                            title="Registro protegido"
                            className="ml-1.5 inline-flex text-amber-600 dark:text-amber-400"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3.5 min-w-[200px] max-w-md break-words [overflow-wrap:anywhere] align-top">
                        <Link
                          to={`/demands/${d.id}`}
                          className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 block break-words [overflow-wrap:anywhere]"
                        >
                          {d.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                            {CHANNEL_LABELS[d.originChannel]}
                          </span>
                          <span className="xl:hidden">• {d.requesterName}</span>
                          {d.commentsCount > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <MessageSquare className="w-3 h-3" /> {d.commentsCount}
                            </span>
                          )}
                          {d.attachmentsCount > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <Paperclip className="w-3 h-3" /> {d.attachmentsCount}
                            </span>
                          )}
                          {d.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-indigo-600 dark:text-indigo-400"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-3.5 align-top">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {d.departmentName}
                        </div>
                        {d.systemName && (
                          <div className="text-[11px] text-slate-500">
                            {d.systemName}
                          </div>
                        )}
                      </td>
                      <td className="hidden xl:table-cell py-3.5 px-3.5 align-top">
                        <div className="text-slate-700 dark:text-slate-300">
                          {d.requesterName}
                        </div>
                        {d.assigneeName && (
                          <div className="text-[11px] text-slate-500">
                            Referência: {d.assigneeName}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3.5 whitespace-nowrap align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_BADGE_CLASSES[d.status]}`}
                          >
                            {STATUS_LABELS[d.status]}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] ${PRIORITY_BADGE_CLASSES[d.priority]}`}
                          >
                            {PRIORITY_LABELS[d.priority]}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3.5 whitespace-nowrap font-mono text-[11px] text-slate-500 align-top">
                        {formatDateTimeBr(d.requestedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VISÃO 2: AGRUPADO POR SETOR */}
      {viewMode === 'BY_SECTOR' && (
        <div className="animate-page-enter grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {groupedBySector.length === 0 ? (
            <div className="col-span-full py-10 text-center text-xs text-slate-500 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              Nenhuma informação encontrada.
            </div>
          ) : (
            groupedBySector.map((group) => (
              <div
                key={group.name}
                className="min-w-0 overflow-hidden rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h2 className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="truncate">{group.name}</span>
                  </h2>
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {group.items.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {group.items.map((d) => (
                    <Link
                      key={d.id}
                      to={`/demands/${d.id}`}
                      className="block min-w-0 overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 hover:border-indigo-400 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          {d.code}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${STATUS_BADGE_CLASSES[d.status]}`}
                        >
                          {STATUS_LABELS[d.status]}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 break-words [overflow-wrap:anywhere]">
                        {d.title}
                      </div>
                      <div className="mt-1.5 text-[10px] text-slate-500">
                        {formatDateTimeBr(d.requestedAt)} • {d.requesterName}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VISÃO 3: CALENDÁRIO HISTÓRICO (DATA DO REGISTRO) */}
      {viewMode === 'CALENDAR' && (
        <div className="animate-page-enter surface-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white capitalize">
                {new Intl.DateTimeFormat('pt-BR', {
                  month: 'long',
                  year: 'numeric',
                }).format(calMonth)}
              </h2>
              <p className="text-[11px] text-slate-500">
                Visualização pela data em que cada informação foi registrada
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))
                }
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                }}
                className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Mês Atual
              </button>
              <button
                type="button"
                onClick={() =>
                  setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))
                }
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Próximo mês"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[640px] grid grid-cols-7 gap-px bg-slate-200 dark:bg-slate-800 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((w) => (
                <div
                  key={w}
                  className="bg-slate-50 dark:bg-slate-900 py-2 text-center text-[11px] font-semibold text-slate-500"
                >
                  {w}
                </div>
              ))}
              {calendarDays.map((cell, idx) => (
                <div
                  key={idx}
                  className="min-w-0 overflow-hidden min-h-[100px] bg-white dark:bg-slate-950 p-1.5 flex flex-col"
                >
                  {cell.date && (
                    <>
                      <div className="text-[11px] font-medium text-slate-500 mb-1">
                        {cell.date.getDate()}
                      </div>
                      <div className="space-y-1 overflow-y-auto max-h-24">
                        {cell.items.map((item) => (
                          <Link
                            key={item.id}
                            to={`/demands/${item.id}`}
                            className={`block px-1.5 py-0.5 rounded text-[10px] truncate ${PRIORITY_BADGE_CLASSES[item.priority]}`}
                            title={`${item.code} (${item.departmentName}) — ${item.title}`}
                          >
                            {item.code}: {item.title}
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Nova Informação */}
      {showCreate && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Registrar Nova Informação
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Anote decisões, regras ou comunicados importantes (ex.: como funciona o repasse médico) para consultar no futuro. A data e o código INF-AAAA-NNNN são salvos automaticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="shrink-0 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDemand} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Título da Informação / Assunto *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ex.: Nova forma de cálculo do repasse médico para cirurgias"
                  className="w-full px-3 py-2 text-sm input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Detalhes da Informação — O que ficou definido e como funciona *
                </label>
                <RichTextEditor value={formDesc} onChange={setFormDesc} />
              </div>

              <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-3.5 space-y-3">
                <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                  Origem da Informação (Quem definiu ou por onde chegou)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium mb-1">
                      Por onde chegou *
                    </label>
                    <select
                      value={formChannel}
                      onChange={(e) => setFormChannel(e.target.value as OriginChannel)}
                      className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                    >
                      {ORIGIN_CHANNELS.map((ch) => (
                        <option key={ch} value={ch}>
                          {CHANNEL_LABELS[ch]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-xs font-medium mb-1">
                      Quem definiu / Contexto *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={formEvidence}
                      onChange={(e) => setFormEvidence(e.target.value)}
                      placeholder="Ex.: Reunião entre Financeiro, Faturamento e Diretoria / Comunicado por e-mail"
                      className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium">
                    Setores de destino * ({formDeptIds.length} selecionado{formDeptIds.length === 1 ? '' : 's'})
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setFormDeptIds(allDepartments.map((d) => d.id))}
                      className="text-indigo-600 hover:underline font-medium"
                    >
                      Selecionar todos
                    </button>
                    {formDeptIds.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormDeptIds(user?.departmentId ? [user.departmentId] : [])
                        }
                        className="text-slate-500 hover:underline"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/60 max-h-32 overflow-y-auto">
                  {allDepartments.map((d) => {
                    const checked = formDeptIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setFormDeptIds((prev) =>
                            checked ? prev.filter((id) => id !== d.id) : [...prev, d.id],
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-indigo-400'
                        }`}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">
                    Sistema Relacionado
                  </label>
                  <select
                    value={formSystemId}
                    onChange={(e) => setFormSystemId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    <option value="">Nenhum / Processo Interno</option>
                    {systems.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">Categoria</label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    <option value="">Sem categoria</option>
                    {categories
                      .filter((c) => c.scope !== 'TRAINING')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">
                    Responsável pela criação *
                  </label>
                  <select
                    required
                    value={formRequesterId}
                    onChange={(e) => setFormRequesterId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    {directory.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">
                    Direcionar para Usuário (Opcional)
                  </label>
                  <select
                    value={formAssigneeId}
                    onChange={(e) => setFormAssigneeId(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    <option value="">Sem usuário específico (setor)</option>
                    {directory.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium mb-1">
                    Relevância *
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as DemandPriority)}
                    className="w-full min-w-0 px-3 py-2 text-xs input-clean"
                  >
                    {DEMAND_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Palavras-chave para pesquisa (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="repasse, lentes, faturamento, autorizacao"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Anexar Arquivos / Prints / PDFs (Opcional)
                </label>
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:border-indigo-400">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                    Selecionar arquivos
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setFormFiles((prev) => [...prev, ...files]);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {formFiles.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {formFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <span className="truncate font-medium">
                            {f.name}{' '}
                            <span className="text-[11px] font-normal text-slate-400">
                              ({(f.size / 1024).toFixed(1)} KB)
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 shrink-0"
                            title="Remover arquivo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              </div>

              <div className="shrink-0 flex justify-end gap-2 px-5 py-3.5 sm:px-6 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 text-xs btn-brand"
                >
                  {creating ? 'Salvando...' : 'Salvar Informação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
