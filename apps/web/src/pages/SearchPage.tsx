import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Download,
  FileSpreadsheet,
  Search as SearchIcon,
  Trash2,
} from 'lucide-react';
import {
  CategoryDto,
  DEMAND_PRIORITIES,
  DEMAND_STATUSES,
  DepartmentDto,
  PRIORITY_LABELS,
  SavedSearchDto,
  SearchDemandsResponseDto,
  STATUS_LABELS,
  SystemDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, getAccessToken } from '../lib/api';
import {
  formatDateTimeBr,
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
} from '../lib/format';

export const SearchPage: React.FC = () => {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [systemId, setSystemId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [requesterId, setRequesterId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<'relevance' | 'date_desc' | 'date_asc' | 'due_asc'>(
    'relevance',
  );

  const [results, setResults] = useState<SearchDemandsResponseDto | null>(null);
  const [savedSearches, setSavedSearches] = useState<SavedSearchDto[]>([]);
  const [saveName, setSaveName] = useState('');
  const [loading, setLoading] = useState(false);

  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [systems, setSystems] = useState<SystemDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [directory, setDirectory] = useState<Array<{ id: string; name: string }>>([]);

  const buildParams = useCallback(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) p.set('to', new Date(`${to}T23:59:59`).toISOString());
    if (status) p.set('status', status);
    if (priority) p.set('priority', priority);
    if (departmentId) p.set('departmentId', departmentId);
    if (systemId) p.set('systemId', systemId);
    if (categoryId) p.set('categoryId', categoryId);
    if (requesterId) p.set('requesterId', requesterId);
    if (assigneeId) p.set('assigneeId', assigneeId);
    if (tag.trim()) p.set('tag', tag.trim());
    if (sort) p.set('sort', sort);
    return p;
  }, [
    q,
    from,
    to,
    status,
    priority,
    departmentId,
    systemId,
    categoryId,
    requesterId,
    assigneeId,
    tag,
    sort,
  ]);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const p = buildParams();
      const res = await apiFetch<SearchDemandsResponseDto>(
        `/search/demands?${p.toString()}`,
      );
      setResults(res);
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  const loadSaved = useCallback(async () => {
    const list = await apiFetch<SavedSearchDto[]>('/search/saved');
    setSavedSearches(list);
  }, []);

  useEffect(() => {
    Promise.all([
      apiFetch<DepartmentDto[]>('/catalog/departments'),
      apiFetch<SystemDto[]>('/catalog/systems'),
      apiFetch<CategoryDto[]>('/catalog/categories'),
      apiFetch<Array<{ id: string; name: string }>>('/users/directory'),
      loadSaved(),
    ])
      .then(([d, s, c, dir]) => {
        const accessibleIds = new Set(
          user?.allowedDepartmentIds?.length
            ? user.allowedDepartmentIds
            : user?.departmentId
              ? [user.departmentId]
              : [],
        );
        const visibleDeps =
          user && (user.role === 'FUNCIONARIO' || user.role === 'GESTOR')
            ? d.filter((dep) => accessibleIds.has(dep.id))
            : d;
        setDepartments(visibleDeps);
        setSystems(s);
        setCategories(c);
        setDirectory(dir);
      })
      .catch(() => {});
  }, [loadSaved]);

  useEffect(() => {
    runSearch();
  }, [runSearch]);

  const handleSaveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim()) return;
    await apiFetch('/search/saved', {
      method: 'POST',
      body: JSON.stringify({
        name: saveName.trim(),
        queryParams: {
          q,
          from,
          to,
          status,
          priority,
          departmentId,
          systemId,
          categoryId,
          requesterId,
          assigneeId,
          tag,
          sort,
        },
      }),
    });
    setSaveName('');
    await loadSaved();
  };

  const applySaved = (s: SavedSearchDto) => {
    const qp = s.queryParams || {};
    setQ(qp.q || '');
    setFrom(qp.from || '');
    setTo(qp.to || '');
    setStatus(qp.status || '');
    setPriority(qp.priority || '');
    setDepartmentId(qp.departmentId || '');
    setSystemId(qp.systemId || '');
    setCategoryId(qp.categoryId || '');
    setRequesterId(qp.requesterId || '');
    setAssigneeId(qp.assigneeId || '');
    setTag(qp.tag || '');
    setSort((qp.sort as any) || 'relevance');
  };

  const handleExport = async (format: 'csv' | 'pdf') => {
    const p = buildParams();
    p.set('format', format);
    const token = getAccessToken();
    const res = await fetch(`/api/v1/search/demands/export?${p.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `busca-demandas.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canExport =
    user?.role === 'ADMIN' || user?.role === 'GESTOR' || user?.role === 'AUDITOR';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pesquisar Informações
          </h1>
          <p className="text-xs text-slate-500">
            Consulte regras, comunicados e decisões registradas nos 19 setores — por exemplo, repasse médico, autorizações, compras ou processos internos.
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="px-3.5 py-2 text-xs btn-brand"
            >
              <Download className="w-4 h-4" />
              Exportar PDF
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Área Principal de Busca */}
        <div className="xl:col-span-9 min-w-0 space-y-4">
          <div className="surface-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder='Ex.: "repasse medico", "lente importada", "glosa", nome de anexo...'
                  className="w-full min-w-0 pl-10 pr-3 py-2.5 text-sm input-clean"
                />
              </div>
              <button
                type="button"
                onClick={runSearch}
                className="px-5 py-2.5 text-xs btn-brand shrink-0"
              >
                Buscar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="Data inicial"
                title="Data inicial"
                className="w-full min-w-0 px-3 py-2 input-clean"
              />
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="Data final"
                title="Data final"
                className="w-full min-w-0 px-3 py-2 input-clean"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Situação: Todas</option>
                {DEMAND_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Relevância: Todas</option>
                {DEMAND_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Setor: Todos os 19</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              <select
                value={systemId}
                onChange={(e) => setSystemId(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Sistema: Todos</option>
                {systems.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Categoria: Todas</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={requesterId}
                onChange={(e) => setRequesterId(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Responsável pela criação: Todos</option>
                {directory.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full min-w-0 px-3 py-2 input-clean"
              >
                <option value="">Pessoa de referência: Todas</option>
                {directory.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Palavra-chave (ex.: repasse, lentes)"
                className="w-full min-w-0 px-3 py-2 input-clean"
              />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as any)}
                className="w-full min-w-0 sm:col-span-2 px-3 py-2 input-clean"
              >
                <option value="relevance">Ordenar: Maior Relevância</option>
                <option value="date_desc">Ordenar: Mais Recentes</option>
                <option value="date_asc">Ordenar: Mais Antigas</option>
              </select>
            </div>
          </div>

          <div className="text-xs text-slate-500 flex justify-between">
            <span>
              {loading
                ? 'Pesquisando nas informações...'
                : `${results?.total ?? 0} informação(ões) encontrada(s) em ${results?.tookMs ?? 0} ms`}
            </span>
          </div>

          <div className="space-y-3">
            {results?.items.map((item) => (
              <div
                key={item.id}
                className="min-w-0 overflow-hidden surface-card-hover p-5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/demands/${item.id}`}
                      className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {item.code}
                    </Link>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE_CLASSES[item.status]}`}
                    >
                      {STATUS_LABELS[item.status]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] ${PRIORITY_BADGE_CLASSES[item.priority]}`}
                    >
                      {PRIORITY_LABELS[item.priority]}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTimeBr(item.requestedAt)}
                  </span>
                </div>

                <Link
                  to={`/demands/${item.id}`}
                  className="block text-sm font-bold text-slate-900 dark:text-white hover:text-indigo-600 break-words [overflow-wrap:anywhere] [&_mark]:bg-amber-200 [&_mark]:dark:bg-amber-700/80 [&_mark]:px-0.5 [&_mark]:rounded"
                  dangerouslySetInnerHTML={{ __html: item.headlineTitle }}
                />

                <p
                  className="text-xs text-slate-600 dark:text-slate-300 break-words [overflow-wrap:anywhere] [&_mark]:bg-amber-200 [&_mark]:dark:bg-amber-700/80 [&_mark]:px-0.5 [&_mark]:rounded"
                  dangerouslySetInnerHTML={{ __html: item.headlineSnippet }}
                />

                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500">
                  <span>{item.departmentName}</span>
                  <span>•</span>
                  <span>{item.systemName || 'Geral'}</span>
                  <span>•</span>
                  <span>Responsável pela criação: {item.requesterName}</span>
                  {item.matchedIn.length > 0 && (
                    <span className="ml-auto px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                      Encontrado em: {item.matchedIn.join(', ')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Barra Lateral: Buscas Salvas */}
        <div className="xl:col-span-3 min-w-0 space-y-4 xl:sticky xl:top-20">
          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Bookmark className="w-4 h-4 text-indigo-500 shrink-0" />
              Buscas Salvas
            </h2>

            <form onSubmit={handleSaveSearch} className="flex gap-1.5 min-w-0">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Nome para salvar..."
                className="flex-1 min-w-0 px-2.5 py-2 text-xs input-clean"
              />
              <button
                type="submit"
                className="shrink-0 px-3 py-2 rounded-xl bg-slate-800 dark:bg-indigo-600 hover:opacity-90 text-white text-xs font-medium"
              >
                Salvar
              </button>
            </form>

            {savedSearches.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma busca salva ainda.</p>
            ) : (
              <div className="space-y-2">
                {savedSearches.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => applySaved(s)}
                      className="text-left font-medium text-indigo-600 dark:text-indigo-400 hover:underline truncate flex-1"
                    >
                      {s.name}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/search/saved/${s.id}`, { method: 'DELETE' });
                        await loadSaved();
                      }}
                      className="text-slate-400 hover:text-rose-600"
                      title="Remover busca salva"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
