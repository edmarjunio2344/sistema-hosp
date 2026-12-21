import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  ListChecks,
  MessageSquareHeart,
  PhoneCall,
  Plus,
  Search,
  Send,
  User,
  Workflow,
  X,
} from 'lucide-react';
import {
  DEMAND_PRIORITIES,
  DemandPriority,
  DepartmentDto,
  OMBUDSMAN_CHANNEL_LABELS,
  OMBUDSMAN_CHANNELS,
  OMBUDSMAN_STAGE_LABELS,
  OMBUDSMAN_STAGES,
  OMBUDSMAN_TYPE_LABELS,
  OMBUDSMAN_TYPES,
  OmbudsmanChannel,
  OmbudsmanStage,
  OmbudsmanSummaryDto,
  OmbudsmanType,
  PRIORITY_LABELS,
  QualityProcessSummaryDto,
} from '@rdt/shared';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr, PRIORITY_BADGE_CLASSES } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const STAGE_BADGE: Record<OmbudsmanStage, string> = {
  REGISTRADA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  ENCAMINHADA_SETOR: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  EM_ACAO: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  AGUARDANDO_CONTATO_PACIENTE:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
};

const TYPE_BADGE: Record<OmbudsmanType, string> = {
  RECLAMACAO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  ELOGIO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  SUGESTAO: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  DENUNCIA: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
  SOLICITACAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
};

export const OmbudsmanPage: React.FC = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState<OmbudsmanSummaryDto[]>([]);
  const [isQualityMember, setIsQualityMember] = useState(false);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [processes, setProcesses] = useState<QualityProcessSummaryDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [searchQ, setSearchQ] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterProcess, setFilterProcess] = useState('');

  // Modal Registrar Manifestação (Qualidade)
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    isAnonymous: false,
    patientName: '',
    patientPhone: '',
    patientEmail: '',
    patientRecordCode: '',
    manifestationType: 'RECLAMACAO' as OmbudsmanType,
    channel: 'PRESENCIAL' as OmbudsmanChannel,
    priority: 'MEDIA' as DemandPriority,
    processId: '',
    title: '',
    description: '',
    occurrenceDate: new Date().toISOString().slice(0, 16),
    responseDueDate: '',
    forwardImmediately: true,
    departmentId: '',
    responsibleUserId: '',
    forwardingNotes: '',
  });

  const loadMeta = useCallback(async () => {
    try {
      const [depts, procs, dir] = await Promise.all([
        apiFetch<DepartmentDto[]>('/catalog/departments'),
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes'),
        apiFetch<SelectableUser[]>('/users/directory'),
      ]);
      setDepartments(depts.filter((d) => d.isActive));
      setProcesses(procs || []);
      setUsers(dir || []);
    } catch {
      // ignora erro secundário
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ isQualityMember: boolean; items: OmbudsmanSummaryDto[] }>(
        '/quality-ombudsman',
      );
      setIsQualityMember(Boolean(res.isQualityMember));
      setItems(res.items || []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar registros da Ouvidoria.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeta();
    loadRecords();
  }, [loadMeta, loadRecords]);

  const kpis = useMemo(() => {
    return {
      total: items.length,
      registrada: items.filter((i) => i.stage === 'REGISTRADA').length,
      emAnaliseOuAcao: items.filter(
        (i) => i.stage === 'ENCAMINHADA_SETOR' || i.stage === 'EM_ACAO',
      ).length,
      aguardandoContato: items.filter((i) => i.stage === 'AGUARDANDO_CONTATO_PACIENTE').length,
      concluida: items.filter((i) => i.stage === 'CONCLUIDA').length,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return items.filter((item) => {
      if (filterType && item.manifestationType !== filterType) return false;
      if (filterStage && item.stage !== filterStage) return false;
      if (filterDept && item.departmentId !== filterDept) return false;
      if (filterProcess && item.processId !== filterProcess) return false;
      if (q) {
        const hay = `${item.code} ${item.title} ${item.patientName} ${item.patientRecordCode || ''} ${item.departmentName || ''} ${item.processCode || ''} ${item.processName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQ, filterType, filterStage, filterDept, filterProcess]);

  const openCreateModal = () => {
    const defaultProc = processes[0];
    const defaultDue = new Date();
    defaultDue.setDate(defaultDue.getDate() + 5);
    setForm({
      isAnonymous: false,
      patientName: '',
      patientPhone: '',
      patientEmail: '',
      patientRecordCode: '',
      manifestationType: 'RECLAMACAO',
      channel: 'PRESENCIAL',
      priority: 'MEDIA',
      processId: defaultProc?.id || '',
      title: '',
      description: '',
      occurrenceDate: new Date().toISOString().slice(0, 16),
      responseDueDate: defaultDue.toISOString().slice(0, 10),
      forwardImmediately: true,
      departmentId: defaultProc?.departmentId || departments[0]?.id || '',
      responsibleUserId: '',
      forwardingNotes: '',
    });
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: string }>('/quality-ombudsman', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          occurrenceDate: form.occurrenceDate
            ? new Date(form.occurrenceDate).toISOString()
            : null,
          responseDueDate: form.responseDueDate
            ? new Date(form.responseDueDate).toISOString()
            : null,
          responsibleUserId: form.responsibleUserId || null,
        }),
      });
      setCreateOpen(false);
      navigate(`/quality/ombudsman/${created.id}`);
    } catch (err: any) {
      setError(err.message || 'Não foi possível registrar a manifestação.');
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
            <MessageSquareHeart className="w-3.5 h-3.5" />
            Módulo de Qualidade • Ouvidoria & Experiência do Paciente
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Manifestações da Ouvidoria
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Registro pela Qualidade vinculado ao processo, encaminhamento para análise do setor, geração de ações e contato obrigatório com o paciente para conclusão.
          </p>
        </div>

        {isQualityMember && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Registrar Manifestação
          </button>
        )}
      </div>

      {!isQualityMember && !loading && (
        <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 p-3 text-xs text-indigo-900 dark:text-indigo-200">
          O cadastro de novas manifestações da Ouvidoria é realizado pela equipe da{' '}
          <strong>Qualidade</strong>. Abaixo você visualiza e pode responder às manifestações encaminhadas ao seu setor.
        </div>
      )}

      {/* Cards KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setFilterStage('')}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="text-[11px] text-slate-500">Total</div>
          <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">{kpis.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStage('REGISTRADA')}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="text-[11px] text-slate-500">Aguardando Encaminhar</div>
          <div className="text-xl font-bold text-slate-700 dark:text-slate-200 mt-1">
            {kpis.registrada}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStage('ENCAMINHADA_SETOR')}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="text-[11px] text-slate-500">Análise / Em Ação</div>
          <div className="text-xl font-bold text-sky-700 dark:text-sky-400 mt-1">
            {kpis.emAnaliseOuAcao}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStage('AGUARDANDO_CONTATO_PACIENTE')}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="text-[11px] text-slate-500">Aguardando Contato</div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
            {kpis.aguardandoContato}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStage('CONCLUIDA')}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="text-[11px] text-slate-500">Concluídas</div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {kpis.concluida}
          </div>
        </button>
      </div>

      {/* Filtros */}
      <div className="surface-card p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar código, paciente, assunto..."
            className="w-full pl-9 pr-3 py-2 text-xs input-clean"
          />
        </div>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 text-xs input-clean"
        >
          <option value="">Todos os tipos</option>
          {OMBUDSMAN_TYPES.map((t) => (
            <option key={t} value={t}>
              {OMBUDSMAN_TYPE_LABELS[t]}
            </option>
          ))}
        </select>

        <select
          value={filterStage}
          onChange={(e) => setFilterStage(e.target.value)}
          className="px-3 py-2 text-xs input-clean"
        >
          <option value="">Todas as etapas</option>
          {OMBUDSMAN_STAGES.map((s) => (
            <option key={s} value={s}>
              {OMBUDSMAN_STAGE_LABELS[s]}
            </option>
          ))}
        </select>

        <select
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
          className="px-3 py-2 text-xs input-clean"
        >
          <option value="">Todos os setores</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={filterProcess}
          onChange={(e) => setFilterProcess(e.target.value)}
          className="px-3 py-2 text-xs input-clean"
        >
          <option value="">Todos os processos</option>
          {processes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Listagem */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando manifestações da Ouvidoria...
        </div>
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
            <MessageSquareHeart className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhuma manifestação registrada ainda
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Registre a primeira manifestação da Ouvidoria vinculada a um processo para encaminhar ao setor, gerar ações e documentar o retorno ao paciente.
            </p>
          </div>
          {isQualityMember && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Registrar Primeira Manifestação
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card p-8 text-center text-xs text-slate-500">
          Nenhuma manifestação encontrada com os filtros aplicados.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Link
              key={item.id}
              to={`/quality/ombudsman/${item.id}`}
              className="surface-card-hover p-4 block group"
            >
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {item.code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${TYPE_BADGE[item.manifestationType]}`}
                    >
                      {OMBUDSMAN_TYPE_LABELS[item.manifestationType]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STAGE_BADGE[item.stage]}`}
                    >
                      {OMBUDSMAN_STAGE_LABELS[item.stage]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${PRIORITY_BADGE_CLASSES[item.priority]}`}
                    >
                      {PRIORITY_LABELS[item.priority]}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                    {item.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      Paciente: {item.patientName}
                    </span>
                    {item.processCode && (
                      <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-medium">
                        <Workflow className="w-3.5 h-3.5" />
                        {item.processCode} — {item.processName}
                      </span>
                    )}
                    {item.departmentName && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" />
                        Setor: {item.departmentName}
                      </span>
                    )}
                  </div>
                </div>

                {/* Status de Ações + Contato + Prazo */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                      item.actionsCount > 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    {item.actionsCompletedCount}/{item.actionsCount} ações
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                      item.contactsCount > 0
                        ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    {item.contactsCount > 0
                      ? `${item.contactsCount} contato${item.contactsCount > 1 ? 's' : ''}`
                      : 'Sem contato'}
                  </span>

                  {item.responseDueDate && item.stage !== 'CONCLUIDA' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <Clock className="w-3.5 h-3.5" />
                      Prazo: {formatDateBr(item.responseDueDate)}
                    </span>
                  )}

                  {item.stage === 'CONCLUIDA' && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                    </span>
                  )}

                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>

              <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between text-[10px] text-slate-400">
                <span>Canal: {OMBUDSMAN_CHANNEL_LABELS[item.channel]}</span>
                <span>Registrada em {formatDateTimeBr(item.createdAt)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* MODAL REGISTRAR MANIFESTAÇÃO (QUALIDADE) */}
      {createOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300">
                  <MessageSquareHeart className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Registrar Manifestação da Ouvidoria
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Vincule ao processo relacionado e, se desejar, encaminhe imediatamente ao setor para análise.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {processes.length === 0 ? (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  É necessário ter ao menos 1 Processo Mapeado cadastrado para vincular a manifestação.
                </p>
                <Link
                  to="/quality/processes"
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                >
                  Ir para Mapeamento de Processos →
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                {/* Bloco 1: Paciente */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      1. Dados do Paciente / Manifestante
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isAnonymous}
                        onChange={(e) => setForm({ ...form, isAnonymous: e.target.checked })}
                        className="rounded accent-emerald-600"
                      />
                      Manifestação anônima
                    </label>
                  </div>

                  {!form.isAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">Nome do Paciente *</label>
                        <input
                          type="text"
                          required
                          value={form.patientName}
                          onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                          placeholder="Nome completo do paciente ou acompanhante"
                          className="w-full px-3 py-2 text-xs input-clean"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Telefone / WhatsApp</label>
                        <input
                          type="text"
                          value={form.patientPhone}
                          onChange={(e) => setForm({ ...form, patientPhone: e.target.value })}
                          placeholder="(38) 99999-9999"
                          className="w-full px-3 py-2 text-xs input-clean"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">E-mail (opcional)</label>
                        <input
                          type="email"
                          value={form.patientEmail}
                          onChange={(e) => setForm({ ...form, patientEmail: e.target.value })}
                          placeholder="paciente@email.com"
                          className="w-full px-3 py-2 text-xs input-clean"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Prontuário / Atendimento (opcional)
                        </label>
                        <input
                          type="text"
                          value={form.patientRecordCode}
                          onChange={(e) =>
                            setForm({ ...form, patientRecordCode: e.target.value })
                          }
                          placeholder="Ex.: PRONT-12345"
                          className="w-full px-3 py-2 text-xs input-clean"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Bloco 2: Manifestação & Processo */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    2. Manifestação & Processo Relacionado
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Tipo *</label>
                      <select
                        value={form.manifestationType}
                        onChange={(e) =>
                          setForm({ ...form, manifestationType: e.target.value as OmbudsmanType })
                        }
                        className="w-full px-3 py-2 text-xs input-clean"
                      >
                        {OMBUDSMAN_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {OMBUDSMAN_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Canal de Entrada</label>
                      <select
                        value={form.channel}
                        onChange={(e) =>
                          setForm({ ...form, channel: e.target.value as OmbudsmanChannel })
                        }
                        className="w-full px-3 py-2 text-xs input-clean"
                      >
                        {OMBUDSMAN_CHANNELS.map((c) => (
                          <option key={c} value={c}>
                            {OMBUDSMAN_CHANNEL_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Prioridade</label>
                      <select
                        value={form.priority}
                        onChange={(e) =>
                          setForm({ ...form, priority: e.target.value as DemandPriority })
                        }
                        className="w-full px-3 py-2 text-xs input-clean"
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
                      Processo Relacionado *
                    </label>
                    <select
                      required
                      value={form.processId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        const proc = processes.find((p) => p.id === pid);
                        setForm((prev) => ({
                          ...prev,
                          processId: pid,
                          departmentId: proc ? proc.departmentId : prev.departmentId,
                        }));
                      }}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">Selecione o processo impactado...</option>
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name} ({p.departmentName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Assunto / Resumo *</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="Ex.: Tempo de espera elevado na recepção para autorização de exame"
                      className="w-full px-3 py-2 text-xs input-clean"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Relato Completo da Manifestação *
                    </label>
                    <textarea
                      rows={3}
                      required
                      minLength={5}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="Descreva integralmente o que o paciente relatou na Ouvidoria..."
                      className="w-full px-3 py-2 text-xs input-clean"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Data/Hora da Ocorrência</label>
                      <input
                        type="datetime-local"
                        value={form.occurrenceDate}
                        onChange={(e) => setForm({ ...form, occurrenceDate: e.target.value })}
                        className="w-full px-3 py-2 text-xs input-clean"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Prazo de Resposta (SLA)</label>
                      <input
                        type="date"
                        value={form.responseDueDate}
                        onChange={(e) => setForm({ ...form, responseDueDate: e.target.value })}
                        className="w-full px-3 py-2 text-xs input-clean"
                      />
                    </div>
                  </div>
                </div>

                {/* Bloco 3: Encaminhamento Imediato ao Setor */}
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/70 p-3.5 space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-sky-900 dark:text-sky-200">
                    <input
                      type="checkbox"
                      checked={form.forwardImmediately}
                      onChange={(e) =>
                        setForm({ ...form, forwardImmediately: e.target.checked })
                      }
                      className="rounded accent-sky-600"
                    />
                    <Send className="w-3.5 h-3.5" />
                    Já encaminhar para análise do setor ao salvar
                  </label>

                  {form.forwardImmediately && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium mb-1">
                            Setor Destino *
                          </label>
                          <select
                            required={form.forwardImmediately}
                            value={form.departmentId}
                            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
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
                          <label className="block text-[11px] font-medium mb-1">
                            Responsável no Setor (opcional)
                          </label>
                          <SearchableUserSelect
                            users={users}
                            value={form.responsibleUserId}
                            onChange={(uid) => setForm({ ...form, responsibleUserId: uid })}
                            emptyLabel="Qualquer gestor/membro do setor"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium mb-1">
                          Orientações da Qualidade ao Setor
                        </label>
                        <input
                          type="text"
                          value={form.forwardingNotes}
                          onChange={(e) => setForm({ ...form, forwardingNotes: e.target.value })}
                          placeholder="Ex.: Favor analisar prontuário e propor ação corretiva até sexta-feira."
                          className="w-full px-3 py-2 text-xs input-clean"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {creating ? 'Salvando...' : 'Registrar Manifestação'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
