import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Hand,
  MessageSquarePlus,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_RULER_STAGES,
  TASK_RULER_STAGE_LABELS,
  TASK_STATUS_LABELS,
  TASK_UPDATE_EVENT_LABELS,
  TaskDetailDto,
  TaskPriority,
  TaskRulerStage,
  TaskStatus,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';

const STATUS_BADGE: Record<TaskStatus, string> = {
  ABERTA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  AGUARDANDO_VALIDACAO:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  CANCELADA: 'bg-slate-200 text-slate-500 dark:bg-slate-900 dark:text-slate-500',
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  BAIXA: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  MEDIA: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  ALTA: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  CRITICA: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 font-bold',
};

const RULER_SHORT_LABELS: Record<TaskRulerStage, { moment: string; action: string }> = {
  DELEGATED: { moment: 'Ao delegar', action: 'Notificar o responsável' },
  DUE_48H: { moment: '48 horas antes', action: 'Lembrar do vencimento' },
  DUE_TODAY: { moment: 'No dia do prazo', action: 'Solicitar conclusão' },
  OVERDUE_1D: { moment: '1 dia de atraso', action: 'Cobrar o responsável' },
  OVERDUE_3D: { moment: '3 dias de atraso', action: 'Notificar o gestor superior' },
  DELIVERED_VALIDATION: { moment: 'Na entrega', action: 'Solicitar validação' },
};

export const TaskDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [task, setTask] = useState<TaskDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Formulário de acompanhamento / progresso
  const [updateMsg, setUpdateMsg] = useState('');
  const [progressInput, setProgressInput] = useState(0);

  // Formulário de entrega
  const [deliveryNotes, setDeliveryNotes] = useState('');

  // Formulário de validação
  const [validationNotes, setValidationNotes] = useState('');

  // Edição rápida (ADMIN / GESTOR)
  const [editOpen, setEditOpen] = useState(false);
  const [editPriority, setEditPriority] = useState<TaskPriority>('MEDIA');
  const [editDueDate, setEditDueDate] = useState('');

  const loadTask = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const det = await apiFetch<TaskDetailDto>(`/tasks/${id}`);
      setTask(det);
      setProgressInput(det.progressPercent);
      setEditPriority(det.priority);
      setEditDueDate(det.dueDate.slice(0, 10));
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar tarefa.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadTask();
  }, [loadTask]);

  if (!user) return null;

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-xs text-slate-500">
        Carregando detalhes da tarefa...
      </div>
    );
  }

  if (!task) {
    return (
      <div className="surface-card p-8 text-center space-y-3">
        <div className="text-sm font-bold text-rose-600">{error || 'Tarefa não encontrada.'}</div>
        <Link to="/tasks" className="inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para Tarefas
        </Link>
      </div>
    );
  }

  const isClosed = task.status === 'CONCLUIDA' || task.status === 'CANCELADA';
  const userDepts = new Set<string>(user.allowedDepartmentIds || []);
  if (user.departmentId) userDepts.add(user.departmentId);
  const inTaskSector = Boolean(task.departmentId && userDepts.has(task.departmentId));

  const canManage =
    user.role !== 'AUDITOR' &&
    (user.role === 'ADMIN' ||
      task.requesterId === user.id ||
      task.superiorManagerId === user.id ||
      (user.role === 'GESTOR' && task.assigneeId === null && inTaskSector));

  const canExecute =
    user.role !== 'AUDITOR' &&
    (user.role === 'ADMIN' ||
      task.assigneeId === user.id ||
      task.handledById === user.id ||
      task.requesterId === user.id ||
      (task.assigneeId === null && inTaskSector));

  const showClaimButton =
    canExecute &&
    !isClosed &&
    task.status !== 'AGUARDANDO_VALIDACAO' &&
    task.handledById !== user.id &&
    (task.targetScope === 'SECTOR' || task.assigneeId === user.id);

  const handleClaimTask = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}/claim`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTask(updated);
      setProgressInput(updated.progressPercent);
      setSuccess(`Você assumiu o tratamento da tarefa ${updated.code}!`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStartExecution = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}/updates`, {
        method: 'POST',
        body: JSON.stringify({
          message: 'Execução da tarefa iniciada.',
          status: 'EM_ANDAMENTO',
          progressPercent: Math.max(task.progressPercent, 10),
        }),
      });
      setTask(updated);
      setProgressInput(updated.progressPercent);
      setSuccess('Tarefa colocada Em Andamento.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateMsg.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}/updates`, {
        method: 'POST',
        body: JSON.stringify({
          message: updateMsg.trim(),
          status: task.status === 'ABERTA' ? 'EM_ANDAMENTO' : undefined,
          progressPercent: progressInput,
        }),
      });
      setTask(updated);
      setUpdateMsg('');
      setSuccess('Acompanhamento registrado.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeliver = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}/deliver`, {
        method: 'POST',
        body: JSON.stringify({ deliveryNotes: deliveryNotes.trim() }),
      });
      setTask(updated);
      setDeliveryNotes('');
      setSuccess(
        'Entrega registrada! A régua automática já enviou a solicitação de validação para o solicitante/gestor.',
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (approved: boolean) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({
          approved,
          notes: validationNotes.trim() || undefined,
        }),
      });
      setTask(updated);
      setValidationNotes('');
      setSuccess(
        approved
          ? 'Entrega validada e tarefa concluída com sucesso!'
          : 'Entrega devolvida para ajuste e responsável notificado.',
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          priority: editPriority,
          dueDate: new Date(`${editDueDate}T18:00:00`).toISOString(),
        }),
      });
      setTask(updated);
      setEditOpen(false);
      setSuccess('Prazo e prioridade atualizados.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelTask = async () => {
    if (!window.confirm('Deseja cancelar esta tarefa?')) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<TaskDetailDto>(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELADA' }),
      });
      setTask(updated);
      setSuccess('Tarefa cancelada.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/tasks"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Tarefas
        </Link>

        {canManage && !isClosed && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditOpen((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {editOpen ? 'Fechar edição' : 'Alterar prazo / prioridade'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelTask}
              className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold"
            >
              Cancelar tarefa
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Cabeçalho da Tarefa */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-sky-700 dark:text-sky-300">
                {task.code}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[task.status]}`}>
                {TASK_STATUS_LABELS[task.status]}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${PRIORITY_BADGE[task.priority]}`}>
                Prioridade: {TASK_PRIORITY_LABELS[task.priority]}
              </span>
              {task.isOverdue && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {task.overdueDays} {task.overdueDays === 1 ? 'dia' : 'dias'} de atraso
                </span>
              )}
              {task.isDueToday && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white">
                  <Clock className="w-3.5 h-3.5" />
                  Vence hoje
                </span>
              )}
            </div>

            <h1 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">
              {task.title}
            </h1>
            {task.description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {task.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {showClaimButton && (
              <button
                type="button"
                disabled={busy}
                onClick={handleClaimTask}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
              >
                <Hand className="w-3.5 h-3.5" />
                {task.handledByName ? 'Assumir Tratamento' : 'Assumir e Iniciar'}
              </button>
            )}
            {canExecute && task.status === 'ABERTA' && !showClaimButton && (
              <button
                type="button"
                disabled={busy}
                onClick={handleStartExecution}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm"
              >
                <Play className="w-3.5 h-3.5" />
                Iniciar Execução
              </button>
            )}
          </div>
        </div>

        {/* Metadados + Barra de progresso */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 text-xs">
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Destino</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
              {task.targetScope === 'SECTOR' ? (
                <>
                  <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span>Setor: {task.departmentName || 'Equipe'}</span>
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>{task.assigneeName}</span>
                </>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Em tratamento por</div>
            <div
              className={`font-semibold mt-0.5 flex items-center gap-1 ${
                task.handledByName
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{task.handledByName || 'Aguardando alguém assumir'}</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Aberto por</div>
            <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
              {task.requesterName}
              {task.superiorManagerName ? ` • Sup.: ${task.superiorManagerName}` : ''}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Prazo Final</div>
            <div
              className={`font-bold mt-0.5 flex items-center gap-1 ${
                task.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              {formatDateBr(task.dueDate)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold">
            <span className="text-slate-600 dark:text-slate-400">Andamento atual</span>
            <span className="text-sky-700 dark:text-sky-300">{task.progressPercent}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                task.status === 'CONCLUIDA'
                  ? 'bg-emerald-500'
                  : task.isOverdue
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-sky-500 to-indigo-500'
              }`}
              style={{ width: `${task.progressPercent}%` }}
            />
          </div>
        </div>

        {editOpen && canManage && (
          <form
            onSubmit={handleSaveEdit}
            className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-semibold mb-1">Prioridade</label>
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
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
              <label className="block font-semibold mb-1">Novo Prazo</label>
              <input
                type="date"
                required
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                className="w-full px-3 py-2 input-clean"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold"
            >
              Salvar alterações
            </button>
          </form>
        )}
      </section>

      {/* Painel de Validação (quando Aguardando Validação) */}
      {task.status === 'AGUARDANDO_VALIDACAO' && (
        <section className="surface-card p-5 border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Entrega Registrada — Aguardando Validação
              </h2>
              <p className="text-[11px] text-slate-500">
                Entregue em {task.deliveredAt ? formatDateTimeBr(task.deliveredAt) : '—'}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900 text-xs text-slate-700 dark:text-slate-200">
            <strong>Resumo da entrega:</strong> {task.deliveryNotes}
          </div>

          {canManage ? (
            <div className="space-y-2.5">
              <textarea
                rows={2}
                value={validationNotes}
                onChange={(e) => setValidationNotes(e.target.value)}
                placeholder="Parecer da validação (obrigatório caso devolva para ajuste)..."
                className="w-full px-3 py-2 text-xs input-clean"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleValidate(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aprovar Entrega (Concluir Tarefa)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleValidate(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                >
                  <RotateCcw className="w-4 h-4" />
                  Devolver para Ajuste
                </button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-amber-800 dark:text-amber-300 font-medium">
              Aguardando o solicitante ou gestor validar sua entrega.
            </div>
          )}
        </section>
      )}

      {/* Resumo de Conclusão */}
      {task.status === 'CONCLUIDA' && (
        <section className="surface-card p-4 border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-bold text-emerald-900 dark:text-emerald-200">
              Tarefa validada e concluída por {task.validatedByName || 'Gestor'} em{' '}
              {task.validatedAt ? formatDateTimeBr(task.validatedAt) : '—'}
            </div>
            {task.validationNotes && (
              <div className="text-emerald-800 dark:text-emerald-300">
                Parecer: {task.validationNotes}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Régua Automática de Cobrança desta Tarefa */}
      <section className="surface-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Régua Automática de Cobrança
          </h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {TASK_RULER_STAGES.map((stage) => {
            const fired = task.triggeredRulerStages.includes(stage);
            const info = RULER_SHORT_LABELS[stage];
            return (
              <div
                key={stage}
                title={TASK_RULER_STAGE_LABELS[stage]}
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  fired
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/35'
                    : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-[11px] text-slate-900 dark:text-white">
                    {info.moment}
                  </span>
                  {fired ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  {info.action}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Colunas: Acompanhamento + Entrega vs Linha do Tempo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Ações do Responsável / Gestor */}
        {canExecute && !isClosed && task.status !== 'AGUARDANDO_VALIDACAO' && (
          <div className="lg:col-span-5 space-y-4">
            <form onSubmit={handleAddUpdate} className="surface-card p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                <MessageSquarePlus className="w-4 h-4 text-sky-600" />
                Registrar Andamento
              </div>

              <div>
                <div className="flex justify-between font-semibold mb-1">
                  <span>Progresso</span>
                  <span className="text-sky-600 dark:text-sky-400">{progressInput}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={99}
                  step={5}
                  value={progressInput}
                  onChange={(e) => setProgressInput(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>

              <textarea
                rows={3}
                required
                value={updateMsg}
                onChange={(e) => setUpdateMsg(e.target.value)}
                placeholder="Descreva o que já foi feito ou algum ponto de atenção..."
                className="w-full px-3 py-2 input-clean"
              />

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Salvar Acompanhamento
              </button>
            </form>

            <form
              onSubmit={handleDeliver}
              className="surface-card p-5 border-emerald-200 dark:border-emerald-900 space-y-3 text-xs"
            >
              <div className="flex items-center gap-2 font-bold text-sm text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Entregar Tarefa para Validação
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ao registrar a entrega, o solicitante/gestor será notificado automaticamente para validar e concluir a tarefa.
              </p>
              <textarea
                rows={3}
                required
                minLength={3}
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="Descreva o que foi entregue / concluído..."
                className="w-full px-3 py-2 input-clean"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                Registrar Entrega e Solicitar Validação
              </button>
            </form>
          </div>
        )}

        {/* Linha do Tempo */}
        <div
          className={`${
            canExecute && !isClosed && task.status !== 'AGUARDANDO_VALIDACAO'
              ? 'lg:col-span-7'
              : 'lg:col-span-12'
          } surface-card p-5 space-y-3.5`}
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Histórico & Linha do Tempo ({task.updates.length})
          </h2>

          {task.updates.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 text-center">
              Nenhuma movimentação registrada ainda.
            </div>
          ) : (
            <div className="space-y-2.5">
              {task.updates.map((u) => {
                const isRuler = u.eventType === 'COBRANCA_AUTOMATICA';
                const isReturned = u.eventType === 'VALIDACAO_DEVOLVIDA';
                const isApproved = u.eventType === 'VALIDACAO_APROVADA';
                return (
                  <div
                    key={u.id}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      isRuler
                        ? 'border-sky-200/90 dark:border-sky-900/70 bg-sky-50/50 dark:bg-sky-950/25'
                        : isApproved
                          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25'
                          : isReturned
                            ? 'border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/25'
                            : 'border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {isRuler && <BellRing className="w-3.5 h-3.5 text-sky-600" />}
                        {isReturned && <XCircle className="w-3.5 h-3.5 text-rose-600" />}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {TASK_UPDATE_EVENT_LABELS[u.eventType]}
                        </span>
                        <span className="text-slate-500">• {u.authorName}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {formatDateTimeBr(u.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      {u.message}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
