import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Compass,
  Grid2x2,
  ListChecks,
  Plus,
  Search,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  STRATEGIC_PLAN_STATUS_LABELS,
  STRATEGIC_PLAN_STATUSES,
  StrategicPlanDetailDto,
  StrategicPlanStatus,
  StrategicPlanSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const PLAN_STATUS_BADGE: Record<StrategicPlanStatus, string> = {
  EM_ELABORACAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ATIVO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  EM_REVISAO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  CONCLUIDO: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  ARQUIVADO: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const StrategicPlansPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canEdit = user?.role !== 'AUDITOR';

  const [plans, setPlans] = useState<StrategicPlanSummaryDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal Criar Planejamento
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: '',
    cycleLabel: `${new Date().getFullYear()}–${new Date().getFullYear() + 2}`,
    status: 'EM_ELABORACAO' as StrategicPlanStatus,
    startDate: `${new Date().getFullYear()}-01-01`,
    endDate: `${new Date().getFullYear() + 2}-12-31`,
    sponsorUserId: '',
    mission: '',
    vision: '',
    valuesText: '',
    description: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [plansData, dirData] = await Promise.all([
        apiFetch<StrategicPlanSummaryDto[]>('/strategic-plans'),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => [] as SelectableUser[]),
      ]);
      setPlans(Array.isArray(plansData) ? plansData : []);
      setUsers(Array.isArray(dirData) ? dirData : []);
    } catch (err: any) {
      setError(err.message || 'Não foi possível carregar os planejamentos estratégicos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = useMemo(() => {
    return {
      total: plans.length,
      active: plans.filter((p) => p.status === 'ATIVO' || p.status === 'EM_ELABORACAO').length,
      objectives: plans.reduce((acc, p) => acc + p.objectivesCount, 0),
      actionsTotal: plans.reduce((acc, p) => acc + p.actionsCount, 0),
      actionsDone: plans.reduce((acc, p) => acc + p.actionsCompletedCount, 0),
    };
  }, [plans]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return plans.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.code} ${p.title} ${p.cycleLabel || ''} ${p.sponsorUserName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [plans, searchQ, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<StrategicPlanDetailDto>('/strategic-plans', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          cycleLabel: form.cycleLabel.trim() || null,
          status: form.status,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
          sponsorUserId: form.sponsorUserId || null,
          mission: form.mission.trim() || null,
          vision: form.vision.trim() || null,
          valuesText: form.valuesText.trim() || null,
          description: form.description.trim() || null,
        }),
      });
      setCreateOpen(false);
      navigate(`/strategy/plans/${created.id}`);
    } catch (err: any) {
      setError(err.message || 'Erro ao criar planejamento estratégico.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="surface-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
            <Compass className="w-3.5 h-3.5" />
            Módulo de Planejamento Estratégico
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Planejamentos Estratégicos
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Gerencie ciclos de planejamento estratégico com participantes, Matriz SWOT, Objetivos
            por Perspectiva BSC (Balanced Scorecard), Planos de Ação e Resumo Executivo.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({
                ...prev,
                title: '',
                sponsorUserId: user?.id || '',
              }));
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 text-white text-xs font-semibold shadow-sm shadow-violet-600/20 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo Planejamento
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Planejamentos Criados</span>
            <Compass className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{kpis.total}</div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ativos / Elaboração</span>
            <Calendar className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {kpis.active}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Objetivos (BSC)</span>
            <Target className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {kpis.objectives}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Planos de Ação</span>
            <ListChecks className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {kpis.actionsTotal}
            </span>
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              {kpis.actionsDone} concluídas
            </span>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="surface-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar por código, título, ciclo ou coordenador..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white sm:w-52"
        >
          <option value="">Todos os status</option>
          {STRATEGIC_PLAN_STATUSES.map((st) => (
            <option key={st} value={st}>
              {STRATEGIC_PLAN_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Planejamentos */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando planejamentos estratégicos...
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-300 flex items-center justify-center mx-auto">
            <Compass className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nenhum planejamento estratégico encontrado
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Crie o primeiro planejamento para estruturar participantes, Matriz SWOT, Objetivos
              BSC e Planos de Ação do hospital.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Criar Primeiro Planejamento
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((plan) => (
            <Link
              key={plan.id}
              to={`/strategy/plans/${plan.id}`}
              className="surface-card p-5 hover:border-violet-300 dark:hover:border-violet-700 transition-all group flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70">
                      {plan.code}
                    </span>
                    {plan.cycleLabel && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Ciclo {plan.cycleLabel}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${PLAN_STATUS_BADGE[plan.status]}`}
                    >
                      {STRATEGIC_PLAN_STATUS_LABELS[plan.status]}
                    </span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-violet-600 dark:group-hover:text-violet-400 group-hover:translate-x-0.5 transition-all" />
                </div>

                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors">
                    {plan.title}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {plan.sponsorUserName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        Coord.: <strong className="text-slate-700 dark:text-slate-300">{plan.sponsorUserName}</strong>
                      </span>
                    )}
                    {(plan.startDate || plan.endDate) && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {plan.startDate ? formatDateBr(plan.startDate) : '—'} até{' '}
                        {plan.endDate ? formatDateBr(plan.endDate) : '—'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Progresso Geral */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      Progresso Geral
                    </span>
                    <span className="font-bold text-violet-700 dark:text-violet-300">
                      {plan.overallProgress}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-500 transition-all"
                      style={{ width: `${plan.overallProgress}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Contadores das 4 dimensões */}
              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
                <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Users className="w-3 h-3" />
                    Particip.
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                    {plan.participantsCount}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Grid2x2 className="w-3 h-3" />
                    SWOT
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                    {plan.swotCount}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Target className="w-3 h-3" />
                    Objetivos
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                    {plan.objectivesCount}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <ListChecks className="w-3 h-3" />
                    Ações
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                    {plan.actionsCompletedCount}/{plan.actionsCount}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Modal Criar Novo Planejamento */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Novo Planejamento Estratégico
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cadastre o ciclo estratégico e depois detalhe Participantes, SWOT, Objetivos BSC e Planos de Ação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Título do Planejamento *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Ex.: Planejamento Estratégico Hospitalar 2026–2028"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ciclo / Período
                  </label>
                  <input
                    type="text"
                    value={form.cycleLabel}
                    onChange={(e) => setForm({ ...form, cycleLabel: e.target.value })}
                    placeholder="Ex.: 2026–2028"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status Inicial
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as StrategicPlanStatus })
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
                    Data de Término
                  </label>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Patrocinador / Coordenador do Planejamento
                </label>
                <SearchableUserSelect
                  users={users}
                  value={form.sponsorUserId}
                  onChange={(val) => setForm({ ...form, sponsorUserId: val })}
                  placeholder="Selecione o coordenador..."
                  emptyLabel="Sem coordenador definido"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Missão (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.mission}
                    onChange={(e) => setForm({ ...form, mission: e.target.value })}
                    placeholder="Razão de existir da instituição..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Visão de Futuro (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.vision}
                    onChange={(e) => setForm({ ...form, vision: e.target.value })}
                    placeholder="Onde a instituição quer chegar ao final do ciclo..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Valores Institucionais (opcional)
                </label>
                <input
                  type="text"
                  value={form.valuesText}
                  onChange={(e) => setForm({ ...form, valuesText: e.target.value })}
                  placeholder="Ex.: Ética, Segurança do Paciente, Humanização, Inovação, Sustentabilidade"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contexto / Observações Gerais (opcional)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Escopo, premissas estratégicas, alinhamento ONA/ISO..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {creating ? 'Criando...' : 'Criar e Abrir Planejamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
