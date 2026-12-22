import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Link2,
  Plus,
  Search,
  User,
  X,
} from 'lucide-react';
import {
  ACCREDITATION_MANUAL_STATUS_LABELS,
  ACCREDITATION_MANUAL_STATUSES,
  ACCREDITATION_STANDARD_LABELS,
  ACCREDITATION_STANDARD_TYPES,
  AccreditationManualDetailDto,
  AccreditationManualStatus,
  AccreditationManualSummaryDto,
  AccreditationStandardType,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const MANUAL_STATUS_BADGE: Record<AccreditationManualStatus, string> = {
  EM_PREPARACAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  EM_PRE_AUDITORIA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  ACREDITADO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ARQUIVADO: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const STANDARD_SHORT: Record<AccreditationStandardType, string> = {
  ONA: 'ONA',
  ISO_9001: 'ISO 9001',
  JCI: 'JCI',
  PALC: 'PALC',
  QMENTUM: 'Qmentum',
  OUTRO: 'Outro',
};

export const AccreditationPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canEdit = user?.role !== 'AUDITOR';

  const [manuals, setManuals] = useState<AccreditationManualSummaryDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [standardFilter, setStandardFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal Criar Manual
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: '',
    standardType: 'ONA' as AccreditationStandardType,
    version: '2022–2025',
    targetLevel: 'Nível 1 — Acreditado',
    status: 'EM_PREPARACAO' as AccreditationManualStatus,
    auditTargetDate: '',
    responsibleUserId: '',
    description: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [manualsData, dirData] = await Promise.all([
        apiFetch<AccreditationManualSummaryDto[]>('/accreditation/manuals'),
        apiFetch<SelectableUser[]>('/users/directory').catch(() => [] as SelectableUser[]),
      ]);
      setManuals(Array.isArray(manualsData) ? manualsData : []);
      setUsers(Array.isArray(dirData) ? dirData : []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar os manuais de acreditação.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = useMemo(() => {
    const totalManuals = manuals.length;
    const totalReqs = manuals.reduce((acc, m) => acc + m.requirementsCount, 0);
    const totalConforme = manuals.reduce((acc, m) => acc + m.conformeCount, 0);
    const totalNaoAplicavel = manuals.reduce((acc, m) => acc + m.naoAplicavelCount, 0);
    const totalGaps = manuals.reduce((acc, m) => acc + m.naoConformeCount + m.parcialCount, 0);
    const totalEvidences = manuals.reduce((acc, m) => acc + m.evidencesCount, 0);
    const applicable = totalReqs - totalNaoAplicavel;
    const complianceRate = applicable > 0 ? Math.round((totalConforme / applicable) * 100) : 0;

    return { totalManuals, totalReqs, totalConforme, totalGaps, totalEvidences, complianceRate };
  }, [manuals]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return manuals.filter((m) => {
      if (standardFilter && m.standardType !== standardFilter) return false;
      if (statusFilter && m.status !== statusFilter) return false;
      if (q) {
        const hay = `${m.code} ${m.title} ${m.version || ''} ${m.targetLevel || ''} ${m.responsibleUserName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [manuals, searchQ, standardFilter, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<AccreditationManualDetailDto>('/accreditation/manuals', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          standardType: form.standardType,
          version: form.version.trim() || null,
          targetLevel: form.targetLevel.trim() || null,
          status: form.status,
          auditTargetDate: form.auditTargetDate || null,
          responsibleUserId: form.responsibleUserId || null,
          description: form.description.trim() || null,
        }),
      });
      setCreateOpen(false);
      navigate(`/accreditation/${created.id}`);
    } catch (err: any) {
      setError(err.message || 'Erro ao cadastrar manual de acreditação.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="surface-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
            <Award className="w-3.5 h-3.5" />
            Módulo de Acreditação • ONA & Normas
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Manuais de Acreditação & Pré-Auditoria
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Cadastre manuais (ONA, ISO 9001, JCI, PALC, Qmentum), vincule requisitos aos processos
            mapeados, realize a pré-auditoria de conformidade e aponte evidências diretas de
            qualquer módulo do sistema.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setForm({
                title: '',
                standardType: 'ONA',
                version: '2022–2025',
                targetLevel: 'Nível 1 — Acreditado',
                status: 'EM_PREPARACAO',
                auditTargetDate: '',
                responsibleUserId: user?.id || '',
                description: '',
              });
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-semibold shadow-sm shadow-amber-500/20 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo Manual de Acreditação
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Manuais Ativos</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {kpis.totalManuals}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Requisitos Cadastrados</span>
            <ClipboardCheck className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {kpis.totalReqs}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Conformidade Geral</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {kpis.complianceRate}%
            </span>
            <span className="text-[11px] text-slate-500">{kpis.totalConforme} conformes</span>
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Lacunas (NC / Parcial)</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {kpis.totalGaps}
          </div>
        </div>
        <div className="surface-card p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Evidências Vinculadas</span>
            <Link2 className="w-4 h-4 text-violet-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-violet-700 dark:text-violet-300">
            {kpis.totalEvidences}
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
            placeholder="Buscar por código, título do manual, versão, nível alvo ou responsável..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={standardFilter}
          onChange={(e) => setStandardFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white sm:w-52"
        >
          <option value="">Todos os padrões/normas</option>
          {ACCREDITATION_STANDARD_TYPES.map((st) => (
            <option key={st} value={st}>
              {STANDARD_SHORT[st]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white sm:w-48"
        >
          <option value="">Todos os status</option>
          {ACCREDITATION_MANUAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {ACCREDITATION_MANUAL_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Manuais */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando manuais de acreditação...
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
            <Award className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nenhum manual de acreditação cadastrado
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Cadastre o Manual ONA (ou outro manual de acreditação) para estruturar os requisitos
              por processo, conduzir a pré-auditoria e vincular evidências do sistema.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Primeiro Manual
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((m) => {
            const applicable = Math.max(0, m.requirementsCount - m.naoAplicavelCount);
            const pctConf = applicable > 0 ? (m.conformeCount / applicable) * 100 : 0;
            const pctParc = applicable > 0 ? (m.parcialCount / applicable) * 100 : 0;
            const pctNc = applicable > 0 ? (m.naoConformeCount / applicable) * 100 : 0;

            return (
              <Link
                key={m.id}
                to={`/accreditation/${m.id}`}
                className="surface-card p-5 hover:border-amber-300 dark:hover:border-amber-700 transition-all group flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70">
                        {m.code}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                        {STANDARD_SHORT[m.standardType]}
                        {m.version ? ` ${m.version}` : ''}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${MANUAL_STATUS_BADGE[m.status]}`}
                      >
                        {ACCREDITATION_MANUAL_STATUS_LABELS[m.status]}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
                  </div>

                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                      {m.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {m.targetLevel && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                          <Award className="w-3.5 h-3.5" />
                          Meta: {m.targetLevel}
                        </span>
                      )}
                      {m.responsibleUserName && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {m.responsibleUserName}
                        </span>
                      )}
                      {m.auditTargetDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Auditoria: {formatDateBr(m.auditTargetDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Barra Segmentada de Prontidão (Pré-Auditoria) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        Prontidão na Pré-Auditoria
                      </span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {m.compliancePercent}% conforme
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                      {pctConf > 0 && (
                        <div className="bg-emerald-500 h-full" style={{ width: `${pctConf}%` }} />
                      )}
                      {pctParc > 0 && (
                        <div className="bg-amber-400 h-full" style={{ width: `${pctParc}%` }} />
                      )}
                      {pctNc > 0 && (
                        <div className="bg-rose-500 h-full" style={{ width: `${pctNc}%` }} />
                      )}
                    </div>
                  </div>
                </div>

                {/* Contadores */}
                <div className="grid grid-cols-5 gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
                  <div className="p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60">
                    <div className="text-[10px] text-slate-500">Requisitos</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {m.requirementsCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30">
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Conformes</div>
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {m.conformeCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30">
                    <div className="text-[10px] text-amber-700 dark:text-amber-400">Parciais</div>
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      {m.parcialCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/30">
                    <div className="text-[10px] text-rose-700 dark:text-rose-400">Não Conf.</div>
                    <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      {m.naoConformeCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-violet-50/70 dark:bg-violet-950/30">
                    <div className="text-[10px] text-violet-700 dark:text-violet-400">Evidências</div>
                    <div className="text-xs font-bold text-violet-700 dark:text-violet-300">
                      {m.evidencesCount}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Modal Criar Manual */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Novo Manual de Acreditação
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cadastre o manual (ex.: ONA, ISO 9001, JCI) para estruturar requisitos, pré-auditoria e evidências.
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
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Manual *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex.: Manual Brasileiro de Acreditação ONA 2022–2025"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Norma / Padrão *
                  </label>
                  <select
                    value={form.standardType}
                    onChange={(e) =>
                      setForm({ ...form, standardType: e.target.value as AccreditationStandardType })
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
                    Versão / Edição
                  </label>
                  <input
                    type="text"
                    value={form.version}
                    onChange={(e) => setForm({ ...form, version: e.target.value })}
                    placeholder="Ex.: 2022–2025"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nível Alvo / Meta
                  </label>
                  <input
                    type="text"
                    value={form.targetLevel}
                    onChange={(e) => setForm({ ...form, targetLevel: e.target.value })}
                    placeholder="Ex.: Nível 1 — Acreditado"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status Atual
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as AccreditationManualStatus })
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
                    Data Prevista da Auditoria / Visita
                  </label>
                  <input
                    type="date"
                    value={form.auditTargetDate}
                    onChange={(e) => setForm({ ...form, auditTargetDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Responsável pela Acreditação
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
                  Descrição / Escopo da Certificação
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Unidades incluídas no escopo, instituição acreditadora (IAC), critérios..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {creating ? 'Criando...' : 'Criar e Abrir Manual'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
