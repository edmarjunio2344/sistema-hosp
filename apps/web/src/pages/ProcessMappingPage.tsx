import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  FileText,
  GitBranch,
  Layers,
  ListChecks,
  Plus,
  Search,
  Workflow,
  X,
} from 'lucide-react';
import {
  DepartmentDto,
  NC_RISK_LABELS,
  NcRiskLevel,
  PROCESS_STATUS_LABELS,
  PROCESS_STATUSES,
  ProcessStatus,
  QualityProcessSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const STATUS_BADGE: Record<ProcessStatus, string> = {
  RASCUNHO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_REVISAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ATIVO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  OBSOLETO: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

const RISK_BADGE: Record<NcRiskLevel, string> = {
  BAIXO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  MODERADO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ALTO: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  CRITICO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

export const ProcessMappingPage: React.FC = () => {
  const { user, canMutate } = useAuth();
  const navigate = useNavigate();

  const [processes, setProcesses] = useState<QualityProcessSummaryDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterDept, setFilterDept] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchQ, setSearchQ] = useState('');

  // Modal Novo Processo (Identificação + Visão Macro SIPOC)
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [version, setVersion] = useState('1.0');
  const [objective, setObjective] = useState('');
  const [sipocSuppliersText, setSipocSuppliersText] = useState('');
  const [sipocInputsText, setSipocInputsText] = useState('');
  const [sipocStepsText, setSipocStepsText] = useState('');
  const [sipocOutputsText, setSipocOutputsText] = useState('');
  const [sipocCustomersText, setSipocCustomersText] = useState('');
  const [sipocRequirements, setSipocRequirements] = useState('');
  const [useStarterFlowchart, setUseStarterFlowchart] = useState(true);
  const [creating, setCreating] = useState(false);

  const parseLines = (text: string): string[] =>
    text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

  const loadMeta = useCallback(async () => {
    try {
      const [deptsRes, usersRes] = await Promise.all([
        apiFetch<DepartmentDto[]>('/catalog/departments'),
        apiFetch<SelectableUser[]>('/users/directory'),
      ]);
      setDepartments(deptsRes.filter((d) => d.isActive));
      setUsers(usersRes);
    } catch {
      // ignora erro secundário
    }
  }, []);

  const loadProcesses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterDept) params.set('departmentId', filterDept);
      if (filterStatus) params.set('status', filterStatus);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const list = await apiFetch<QualityProcessSummaryDto[]>(
        `/quality-processes?${params.toString()}`,
      );
      setProcesses(list || []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar processos mapeados.');
    } finally {
      setLoading(false);
    }
  }, [filterDept, filterStatus, searchQ]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadProcesses();
  }, [loadProcesses]);

  const metrics = useMemo(() => {
    const deptSet = new Set(processes.map((p) => p.departmentId));
    const totalActivities = processes.reduce((acc, p) => acc + p.activitiesCount, 0);
    const totalRisks = processes.reduce((acc, p) => acc + p.risksCount, 0);
    const highRiskProcesses = processes.filter(
      (p) => p.highestRiskLevel === 'ALTO' || p.highestRiskLevel === 'CRITICO',
    ).length;
    return {
      total: processes.length,
      departments: deptSet.size,
      totalActivities,
      totalRisks,
      highRiskProcesses,
    };
  }, [processes]);

  const openCreateModal = () => {
    setName('');
    setDepartmentId(filterDept || user?.departmentId || departments[0]?.id || '');
    setOwnerUserId(user?.id || '');
    setVersion('1.0');
    setObjective('');
    setSipocSuppliersText('');
    setSipocInputsText('');
    setSipocStepsText('');
    setSipocOutputsText('');
    setSipocCustomersText('');
    setSipocRequirements('');
    setUseStarterFlowchart(true);
    setShowCreate(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: string }>('/quality-processes', {
        method: 'POST',
        body: JSON.stringify({
          name,
          departmentId,
          ownerUserId: ownerUserId || null,
          version,
          objective,
          useStarterFlowchart,
          sipoc: {
            suppliers: parseLines(sipocSuppliersText),
            inputs: parseLines(sipocInputsText),
            processSteps: parseLines(sipocStepsText),
            outputs: parseLines(sipocOutputsText),
            customers: parseLines(sipocCustomersText),
            requirements: sipocRequirements.trim() || undefined,
          },
        }),
      });
      setShowCreate(false);
      navigate(`/quality/processes/${created.id}`);
    } catch (err: any) {
      setError(err.message || 'Não foi possível criar o processo.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
            <Workflow className="w-3.5 h-3.5" />
            Módulo de Qualidade • Processos & Gestão de Riscos
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Mapeamento de Processos por Setor
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inicie pela visão macro (SIPOC), detalhe o fluxograma, gere atividades por etapa e mapeie os riscos.
          </p>
        </div>

        {canMutate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo Processo
          </button>
        )}
      </div>

      {/* Cards de Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Processos Mapeados</span>
            <Workflow className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {metrics.total}
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Setores Cobertos</span>
            <Building2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {metrics.departments}
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Atividades Geradas</span>
            <ListChecks className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {metrics.totalActivities}
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Riscos Mapeados</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {metrics.totalRisks}
            </span>
            {metrics.highRiskProcesses > 0 && (
              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                ({metrics.highRiskProcesses} alto/crítico)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="surface-card p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar por código, nome, objetivo ou setor..."
            className="w-full pl-9 pr-3 py-2 text-xs input-clean"
          />
        </div>

        <select
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
          className="w-full px-3 py-2 text-xs input-clean"
        >
          <option value="">Todos os setores</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.code})
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="w-full px-3 py-2 text-xs input-clean"
        >
          <option value="">Todos os status</option>
          {PROCESS_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROCESS_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Listagem de Processos */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando processos...
        </div>
      ) : processes.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
            <Workflow className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum processo mapeado ainda
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Cadastre o primeiro processo de um setor para desenhar o fluxograma, gerar atividades automaticamente e mapear os riscos.
            </p>
          </div>
          {canMutate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Primeiro Processo
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {processes.map((proc) => (
            <Link
              key={proc.id}
              to={`/quality/processes/${proc.id}`}
              className="surface-card-hover p-4 flex flex-col justify-between gap-3 group"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    {proc.code} • v{proc.version}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[proc.status]}`}
                  >
                    {PROCESS_STATUS_LABELS[proc.status]}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300 line-clamp-2">
                    {proc.name}
                  </h3>
                  {proc.objective && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                      {proc.objective}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                    <Building2 className="w-3 h-3" />
                    {proc.departmentName}
                  </span>
                  {proc.hasSipoc && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-semibold">
                      SIPOC
                    </span>
                  )}
                  {proc.highestRiskLevel && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold ${RISK_BADGE[proc.highestRiskLevel]}`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      Risco {NC_RISK_LABELS[proc.highestRiskLevel]}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1" title="Etapas no fluxograma">
                    <GitBranch className="w-3.5 h-3.5 text-indigo-500" />
                    {proc.nodesCount}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Atividades geradas">
                    <Layers className="w-3.5 h-3.5 text-emerald-500" />
                    {proc.activitiesCount}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Riscos mapeados">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    {proc.risksCount}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Indicadores (KPIs)">
                    <BarChart3 className="w-3.5 h-3.5 text-sky-500" />
                    {proc.indicatorsCount || 0}
                  </span>
                  <span className="inline-flex items-center gap-1" title="POPs e Documentos">
                    <FileText className="w-3.5 h-3.5 text-violet-500" />
                    {proc.documentsCount || 0}
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-transform" />
              </div>

              <div className="text-[10px] text-slate-400 flex items-center justify-between">
                <span>{proc.ownerUserName ? `Resp.: ${proc.ownerUserName}` : 'Sem responsável'}</span>
                <span>{formatDateTimeBr(proc.updatedAt)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Modal Novo Processo + Visão Macro SIPOC */}
      {showCreate && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300">
                  <Workflow className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Novo Mapeamento de Processo
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Defina o setor, identificação e a visão macro SIPOC antes de detalhar fluxograma, atividades e riscos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              {/* Bloco 1: Identificação */}
              <div className="space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  1. Identificação do Processo
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nome do Processo *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Autorização de Cirurgia com Lente Intraocular"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Setor *
                    </label>
                    <select
                      required
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">Selecione o setor...</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Responsável pelo Processo
                    </label>
                    <SearchableUserSelect
                      users={users}
                      value={ownerUserId}
                      onChange={setOwnerUserId}
                      emptyLabel="Sem responsável definido"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Versão Inicial
                    </label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="1.0"
                      className="w-full px-3 py-2 text-xs input-clean"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Objetivo / Escopo
                  </label>
                  <textarea
                    rows={2}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Descreva o propósito do processo e o que ele garante ao setor..."
                    className="w-full px-3 py-2 text-xs input-clean resize-none"
                  />
                </div>
              </div>

              {/* Bloco 2: SIPOC (Visão Macro) */}
              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      2. Visão Macro — SIPOC (opcional na abertura, editável depois)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Informe 1 item por linha. Se preencher as <strong>Macroetapas (P)</strong>, o esboço do fluxograma já nasce com elas conectadas!
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-sky-700 dark:text-sky-300 mb-1">
                      S • Fornecedores
                    </label>
                    <textarea
                      rows={4}
                      value={sipocSuppliersText}
                      onChange={(e) => setSipocSuppliersText(e.target.value)}
                      placeholder={'Recepção\nMédico\nConvênio'}
                      className="w-full px-2.5 py-2 text-xs input-clean resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-indigo-700 dark:text-indigo-300 mb-1">
                      I • Entradas
                    </label>
                    <textarea
                      rows={4}
                      value={sipocInputsText}
                      onChange={(e) => setSipocInputsText(e.target.value)}
                      placeholder={'Pedido médico\nGuia TISS\nOrçamento'}
                      className="w-full px-2.5 py-2 text-xs input-clean resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                      P • Macroetapas
                    </label>
                    <textarea
                      rows={4}
                      value={sipocStepsText}
                      onChange={(e) => setSipocStepsText(e.target.value)}
                      placeholder={'Receber pedido\nConferir TUSS/ANVISA\nSolicitar senha\nLiberar cirurgia'}
                      className="w-full px-2.5 py-2 text-xs input-clean resize-none border-emerald-300 dark:border-emerald-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-300 mb-1">
                      O • Saídas
                    </label>
                    <textarea
                      rows={4}
                      value={sipocOutputsText}
                      onChange={(e) => setSipocOutputsText(e.target.value)}
                      placeholder={'Senha autorizada\nChecklist salvo'}
                      className="w-full px-2.5 py-2 text-xs input-clean resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-violet-700 dark:text-violet-300 mb-1">
                      C • Clientes
                    </label>
                    <textarea
                      rows={4}
                      value={sipocCustomersText}
                      onChange={(e) => setSipocCustomersText(e.target.value)}
                      placeholder={'Paciente\nBloco cirúrgico\nFaturamento'}
                      className="w-full px-2.5 py-2 text-xs input-clean resize-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Requisitos Críticos / Expectativa do Cliente (opcional)
                  </label>
                  <input
                    type="text"
                    value={sipocRequirements}
                    onChange={(e) => setSipocRequirements(e.target.value)}
                    placeholder="Ex.: Conferência concluída em até 72h úteis antes da cirurgia..."
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={useStarterFlowchart}
                  onChange={(e) => setUseStarterFlowchart(e.target.checked)}
                  className="mt-0.5 rounded accent-emerald-600"
                />
                <span>
                  <strong className="text-emerald-900 dark:text-emerald-200">
                    Gerar esboço inicial do fluxograma automaticamente
                  </strong>
                  <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                    Usa as Macroetapas (P) do SIPOC acima (ou um modelo padrão se P estiver vazio) para montar o diagrama inicial.
                  </span>
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {creating ? 'Criando...' : 'Criar e Abrir Visão Macro (SIPOC)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
