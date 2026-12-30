import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
  Kanban,
  List,
  Plus,
  Search,
  Send,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  DepartmentDto,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskPriority,
  TaskStatus,
  TaskSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

interface AssignableUser extends SelectableUser {
  departmentId: string | null;
  departmentName: string | null;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  BAIXA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  MEDIA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  ALTA: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  CRITICA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 font-bold',
};

const STATUS_BADGE: Record<TaskStatus, string> = {
  ABERTA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  AGUARDANDO_VALIDACAO:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  CANCELADA: 'bg-slate-200 text-slate-500 dark:bg-slate-900 dark:text-slate-500',
};

const KANBAN_COLUMNS: Array<{ status: TaskStatus; title: string; accent: string }> = [
  { status: 'ABERTA', title: 'Abertas', accent: 'border-t-slate-400' },
  { status: 'EM_ANDAMENTO', title: 'Em Andamento', accent: 'border-t-sky-500' },
  { status: 'AGUARDANDO_VALIDACAO', title: 'Aguardando Validação', accent: 'border-t-amber-500' },
  { status: 'CONCLUIDA', title: 'Concluídas', accent: 'border-t-emerald-500' },
];

function defaultDueDateInput(): string {
  const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const TasksPage: React.FC = () => {
  const { user } = useAuth();
  const canCreateTask = Boolean(user && user.role !== 'AUDITOR');
  const [tasks, setTasks] = useState<TaskSummaryDto[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filtros e visão
  const [viewMode, setViewMode] = useState<'LIST' | 'KANBAN'>('LIST');
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TaskPriority>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'SECTOR' | 'USER'>('ALL');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);

  // Modal Nova Tarefa
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [targetMode, setTargetMode] = useState<'SECTOR' | 'USER'>('SECTOR');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIA');
  const [assigneeId, setAssigneeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [superiorManagerId, setSuperiorManagerId] = useState('');
  const [dueDate, setDueDate] = useState(defaultDueDateInput());

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tasksRes, usersRes, deptsRes] = await Promise.all([
        apiFetch<TaskSummaryDto[]>('/tasks'),
        canCreateTask
          ? apiFetch<AssignableUser[]>('/tasks/assignable-users')
          : Promise.resolve([] as AssignableUser[]),
        apiFetch<DepartmentDto[]>('/catalog/departments').catch(() => [] as DepartmentDto[]),
      ]);
      setTasks(Array.isArray(tasksRes) ? tasksRes : []);
      setAssignableUsers(Array.isArray(usersRes) ? usersRes : []);
      setDepartments(Array.isArray(deptsRes) ? deptsRes : []);
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar tarefas.');
    } finally {
      setLoading(false);
    }
  }, [canCreateTask]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const managerCandidates = useMemo(
    () => assignableUsers.filter((u) => u.role === 'ADMIN' || u.role === 'GESTOR'),
    [assignableUsers],
  );

  const handleSelectAssignee = (nextId: string) => {
    setAssigneeId(nextId);
    const chosen = assignableUsers.find((u) => u.id === nextId);
    if (chosen?.departmentId) {
      setDepartmentId(chosen.departmentId);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetMode === 'USER' && !assigneeId) {
      setError('Selecione o usuário específico que receberá a tarefa.');
      return;
    }
    if (targetMode === 'SECTOR' && !departmentId) {
      setError('Selecione o setor que receberá a tarefa.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const dueIso = new Date(`${dueDate}T18:00:00`).toISOString();
      const created = await apiFetch<TaskSummaryDto>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          priority,
          assigneeId: targetMode === 'USER' ? assigneeId : null,
          departmentId: departmentId || null,
          superiorManagerId: superiorManagerId || null,
          dueDate: dueIso,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setPriority('MEDIA');
      setAssigneeId('');
      setDepartmentId('');
      setSuperiorManagerId('');
      setDueDate(defaultDueDateInput());
      setSuccess(
        created.targetScope === 'SECTOR'
          ? `Tarefa ${created.code} aberta para o setor ${created.departmentName || ''}! Todos do setor foram notificados.`
          : `Tarefa ${created.code} delegada exclusivamente para ${created.assigneeName}! Notificação enviada.`,
      );
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Erro ao criar tarefa.');
    } finally {
      setSaving(false);
    }
  };

  const filteredTasks = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (scopeFilter !== 'ALL' && t.targetScope !== scopeFilter) return false;
      if (onlyOverdue && !t.isOverdue) return false;
      if (
        onlyMine &&
        user &&
        t.assigneeId !== user.id &&
        t.handledById !== user.id &&
        t.requesterId !== user.id
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.code} ${t.title} ${t.description} ${t.assigneeName || ''} ${t.handledByName || ''} ${t.requesterName} ${t.departmentName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, searchQ, statusFilter, priorityFilter, scopeFilter, onlyOverdue, onlyMine, user]);

  const stats = useMemo(() => {
    const open = tasks.filter((t) => t.status === 'ABERTA').length;
    const inProgress = tasks.filter((t) => t.status === 'EM_ANDAMENTO').length;
    const awaiting = tasks.filter((t) => t.status === 'AGUARDANDO_VALIDACAO').length;
    const overdue = tasks.filter((t) => t.isOverdue).length;
    const completed = tasks.filter((t) => t.status === 'CONCLUIDA').length;
    return { open, inProgress, awaiting, overdue, completed };
  }, [tasks]);

  if (!user) return null;

  const scopeHint =
    user.role === 'ADMIN'
      ? 'Você visualiza todas as tarefas e pode abrir demandas para qualquer setor ou usuário específico.'
      : user.role === 'AUDITOR'
        ? 'Acesso somente leitura: acompanhamento de todas as tarefas e régua de cobrança.'
        : 'Abra tarefas para um setor inteiro (todos do setor veem e podem assumir) ou para um usuário específico (chega apenas para ele).';

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="surface-card p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300">
              <CheckSquare className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Módulo de Tarefas & Demandas
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{scopeHint}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user.role !== 'FUNCIONARIO' && (
            <Link
              to="/tasks/executive"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950 text-xs font-semibold"
            >
              <BellRing className="w-3.5 h-3.5" />
              Resumo Executivo & Régua
            </Link>
          )}
          {canCreateTask && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccess(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nova Tarefa
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button type="button" onClick={() => setSuccess(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5 Cards de Resumo */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('ABERTA');
            setOnlyOverdue(false);
          }}
          className="surface-card p-3.5 text-left hover:border-slate-300 dark:hover:border-slate-700"
        >
          <div className="text-[11px] font-medium text-slate-500">Abertas</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{stats.open}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('EM_ANDAMENTO');
            setOnlyOverdue(false);
          }}
          className="surface-card p-3.5 text-left hover:border-sky-300 dark:hover:border-sky-700"
        >
          <div className="text-[11px] font-medium text-sky-600 dark:text-sky-400">Em Andamento</div>
          <div className="mt-1 text-2xl font-bold text-sky-700 dark:text-sky-300">
            {stats.inProgress}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('AGUARDANDO_VALIDACAO');
            setOnlyOverdue(false);
          }}
          className="surface-card p-3.5 text-left hover:border-amber-300 dark:hover:border-amber-700"
        >
          <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            Aguard. Validação
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-300">
            {stats.awaiting}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('ALL');
            setOnlyOverdue((v) => !v);
          }}
          className={`surface-card p-3.5 text-left transition-all ${
            onlyOverdue
              ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/40'
              : 'hover:border-rose-300 dark:hover:border-rose-700'
          }`}
        >
          <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Atrasadas
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700 dark:text-rose-300">
            {stats.overdue}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('CONCLUIDA');
            setOnlyOverdue(false);
          }}
          className="surface-card p-3.5 text-left hover:border-emerald-300 dark:hover:border-emerald-700 col-span-2 md:col-span-1"
        >
          <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            Concluídas
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {stats.completed}
          </div>
        </button>
      </div>

      {/* Barra de Filtros e Alternância Lista / Kanban */}
      <div className="surface-card p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar por código, título, setor ou quem está tratando..."
            className="w-full pl-8 pr-3 py-1.5 text-xs input-clean"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TaskStatus)}
          className="px-2.5 py-1.5 text-xs input-clean"
        >
          <option value="ALL">Todos os status</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TaskPriority)}
          className="px-2.5 py-1.5 text-xs input-clean"
        >
          <option value="ALL">Todas prioridades</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {TASK_PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>

        <select
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value as 'ALL' | 'SECTOR' | 'USER')}
          className="px-2.5 py-1.5 text-xs input-clean"
        >
          <option value="ALL">Setor e Usuário</option>
          <option value="SECTOR">Apenas Setor</option>
          <option value="USER">Apenas Usuário Específico</option>
        </select>

        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={onlyOverdue}
            onChange={(e) => setOnlyOverdue(e.target.checked)}
          />
          Atrasadas
        </label>

        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer px-2">
          <input
            type="checkbox"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
          Minhas
        </label>

        <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden ml-auto">
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
              viewMode === 'LIST'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Lista
          </button>
          <button
            type="button"
            onClick={() => setViewMode('KANBAN')}
            className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
              viewMode === 'KANBAN'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            Kanban
          </button>
        </div>
      </div>

      {/* Conteúdo: Lista ou Kanban */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando tarefas...
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-2">
          <CheckSquare className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Nenhuma tarefa encontrada
          </div>
          <p className="text-xs text-slate-500">
            {canCreateTask
              ? 'Clique em "Nova Tarefa" para abrir uma demanda para um setor ou para um usuário específico.'
              : 'Nenhuma tarefa disponível para visualização.'}
          </p>
        </div>
      ) : viewMode === 'LIST' ? (
        <div className="space-y-2.5">
          {filteredTasks.map((t) => (
            <Link
              key={t.id}
              to={`/tasks/${t.id}`}
              className="surface-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-sky-300 dark:hover:border-sky-700 transition-all group"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300">
                    {t.code}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      t.targetScope === 'SECTOR'
                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                    }`}
                  >
                    {t.targetScope === 'SECTOR' ? (
                      <>
                        <Users className="w-3 h-3" />
                        Setor: {t.departmentName || 'Equipe'}
                      </>
                    ) : (
                      <>
                        <User className="w-3 h-3" />
                        Individual
                      </>
                    )}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[t.status]}`}>
                    {TASK_STATUS_LABELS[t.status]}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${PRIORITY_BADGE[t.priority]}`}>
                    {TASK_PRIORITY_LABELS[t.priority]}
                  </span>
                  {t.isOverdue && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                      <AlertTriangle className="w-3 h-3" />
                      {t.overdueDays >= 3
                        ? `${t.overdueDays}d atraso (Escalonada)`
                        : `${t.overdueDays}d atraso`}
                    </span>
                  )}
                  {t.isDueToday && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                      <Clock className="w-3 h-3" />
                      Vence hoje
                    </span>
                  )}
                </div>

                <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-300 truncate">
                  {t.title}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.handledByName ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                      <UserCheck className="w-3.5 h-3.5" />
                      Tratando: {t.handledByName}
                    </span>
                  ) : t.assigneeName ? (
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-sky-500" />
                      Para: <strong className="text-slate-700 dark:text-slate-200">{t.assigneeName}</strong>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
                      <Users className="w-3.5 h-3.5" />
                      Aguardando alguém do setor assumir
                    </span>
                  )}
                  <span>
                    Aberto por: <strong>{t.requesterName}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" />
                    Prazo: <strong className={t.isOverdue ? 'text-rose-600 dark:text-rose-400' : ''}>{formatDateBr(t.dueDate)}</strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="w-28 space-y-1">
                  <div className="flex justify-between text-[10px] font-semibold text-slate-500">
                    <span>Progresso</span>
                    <span>{t.progressPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        t.status === 'CONCLUIDA'
                          ? 'bg-emerald-500'
                          : t.isOverdue
                            ? 'bg-rose-500'
                            : 'bg-sky-500'
                      }`}
                      style={{ width: `${t.progressPercent}%` }}
                    />
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = filteredTasks.filter((t) => t.status === col.status);
            return (
              <div
                key={col.status}
                className={`surface-card border-t-4 ${col.accent} p-3 space-y-2.5`}
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {col.title}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {colItems.length}
                  </span>
                </div>

                {colItems.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Sem tarefas
                  </div>
                ) : (
                  <div className="space-y-2">
                    {colItems.map((t) => (
                      <Link
                        key={t.id}
                        to={`/tasks/${t.id}`}
                        className="block p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/60 hover:border-sky-400 space-y-2 transition-all"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[10px] font-bold text-sky-600 dark:text-sky-400">
                            {t.code}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${PRIORITY_BADGE[t.priority]}`}>
                            {TASK_PRIORITY_LABELS[t.priority]}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                          {t.title}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {t.handledByName
                            ? `Tratando: ${t.handledByName}`
                            : t.assigneeName
                              ? `Para: ${t.assigneeName}`
                              : `Setor: ${t.departmentName || 'Equipe'} (livre)`}
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span
                            className={
                              t.isOverdue
                                ? 'text-rose-600 dark:text-rose-400 font-bold'
                                : t.isDueToday
                                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                                  : 'text-slate-500'
                            }
                          >
                            {t.isOverdue
                              ? `${t.overdueDays}d atraso`
                              : t.isDueToday
                                ? 'Vence hoje'
                                : formatDateBr(t.dueDate)}
                          </span>
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            {t.progressPercent}%
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Abrir Nova Tarefa (Para o Setor OU Para Usuário Específico) */}
      {modalOpen && canCreateTask && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Abrir Nova Tarefa
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Escolha se a tarefa vai para um setor inteiro ou apenas para um usuário específico.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-3.5 text-xs">
              {/* Destino: Setor vs Usuário Específico */}
              <div>
                <label className="block font-semibold mb-1.5">Para quem é esta tarefa? *</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTargetMode('SECTOR');
                      setAssigneeId('');
                    }}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      targetMode === 'SECTOR'
                        ? 'border-sky-600 bg-sky-50/80 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Building2 className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Para um Setor</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Todos do setor veem, recebem aviso e podem assumir/responder.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetMode('USER')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                      targetMode === 'USER'
                        ? 'border-sky-600 bg-sky-50/80 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <User className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        Usuário Específico
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Chega e aparece apenas para o usuário selecionado.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {targetMode === 'SECTOR' ? (
                <div>
                  <label className="block font-semibold mb-1">Setor Destinatário *</label>
                  <select
                    required
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full px-3 py-2 input-clean"
                  >
                    <option value="">Selecione o setor...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold mb-1">Usuário Responsável *</label>
                  <SearchableUserSelect
                    users={assignableUsers}
                    value={assigneeId}
                    onChange={handleSelectAssignee}
                    placeholder="Pesquisar e selecionar usuário..."
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">Título da Tarefa *</label>
                <input
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Conferir agenda cirúrgica de amanhã"
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Descrição / Instruções</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhe o que precisa ser feito e o que será conferido na entrega..."
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Prioridade *</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 input-clean"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {TASK_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Prazo de Entrega *</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Gestor Superior para Escalonamento (3 dias de atraso — opcional)
                </label>
                <SearchableUserSelect
                  users={managerCandidates}
                  value={superiorManagerId}
                  onChange={setSuperiorManagerId}
                  emptyLabel="Automático (Solicitante / Coordenador do setor / Admin)"
                />
              </div>

              <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-[11px] text-sky-900 dark:text-sky-200 flex items-start gap-2">
                <BellRing className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Régua Automática:</strong> notificação imediata ao abrir, lembrete 48h antes, solicitação no dia do prazo, cobrança em 1 dia de atraso, escalonamento em 3 dias de atraso e solicitação de validação na entrega.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {saving ? 'Abrindo...' : 'Abrir Tarefa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
