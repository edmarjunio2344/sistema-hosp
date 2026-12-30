import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Mail,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TaskExecutiveSummaryDto,
  TaskSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';

const RULER_TABLE = [
  { moment: 'Ao delegar', action: 'Notificar o responsável', channel: 'Imediato (Painel + Extensão + E-mail)' },
  { moment: '48 horas antes', action: 'Lembrar do vencimento', channel: 'Automático para o responsável' },
  { moment: 'No dia do prazo', action: 'Solicitar conclusão', channel: 'Automático para o responsável' },
  { moment: '1 dia de atraso', action: 'Cobrar o responsável', channel: 'Cobrança automática' },
  { moment: '3 dias de atraso', action: 'Notificar o gestor superior', channel: 'Escalonamento automático' },
  { moment: 'Na entrega', action: 'Solicitar validação', channel: 'Imediato ao solicitante/gestor' },
];

const TaskBucketList: React.FC<{
  title: string;
  subtitle: string;
  icon: React.ElementType;
  tone: 'rose' | 'amber' | 'sky' | 'emerald';
  items: TaskSummaryDto[];
  emptyText: string;
}> = ({ title, subtitle, icon: Icon, tone, items, emptyText }) => {
  const toneClasses = {
    rose: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
    amber: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400',
    sky: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400',
    emerald: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
  }[tone];

  return (
    <div className="surface-card p-5 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`p-2 rounded-xl shrink-0 ${toneClasses}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">{title}</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
          </div>
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0">
          {items.length}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2">
          {items.slice(0, 8).map((t) => (
            <Link
              key={t.id}
              to={`/tasks/${t.id}`}
              className="group flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-950/40 hover:border-sky-400 transition-all"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                    {t.code}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    {TASK_PRIORITY_LABELS[t.priority]}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">{TASK_STATUS_LABELS[t.status]}</span>
                  {t.isOverdue && (
                    <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white font-bold">
                      {t.overdueDays}d atraso
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-sky-700 dark:group-hover:text-sky-300">
                  {t.title}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {t.handledByName
                    ? `Tratando: ${t.handledByName}`
                    : t.assigneeName || `Setor: ${t.departmentName || 'Equipe'}`}{' '}
                  • Prazo {formatDateBr(t.dueDate)} • {t.progressPercent}%
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export const TasksExecutivePage: React.FC = () => {
  const { canMutate } = useAuth();
  const [summary, setSummary] = useState<TaskExecutiveSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'ruler' | 'digest' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<TaskExecutiveSummaryDto>('/tasks/executive-summary');
      setSummary(res);
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar resumo executivo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleRunRuler = async () => {
    setBusyAction('ruler');
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{
        due48hSent: number;
        dueTodaySent: number;
        overdue1dSent: number;
        overdue3dSent: number;
      }>('/tasks/run-ruler', { method: 'POST', body: JSON.stringify({}) });
      const total =
        res.due48hSent + res.dueTodaySent + res.overdue1dSent + res.overdue3dSent;
      setFeedback(
        total > 0
          ? `Régua executada: ${res.due48hSent} lembrete(s) 48h, ${res.dueTodaySent} no dia, ${res.overdue1dSent} cobrança(s) 1d e ${res.overdue3dSent} escalonamento(s) 3d.`
          : 'Régua executada: nenhuma nova cobrança pendente de envio neste ciclo.',
      );
      await loadSummary();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendDigest = async () => {
    setBusyAction('digest');
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/tasks/send-daily-digest', { method: 'POST', body: JSON.stringify({}) });
      setFeedback(
        'Resumo Executivo Diário enviado para suas notificações (painel, extensão Chrome e e-mail SMTP se configurado).',
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho Executivo */}
      <section className="surface-card p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Resumo Executivo Diário (07:00) & Régua de Cobrança
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Envio automático diário às <strong>07:00</strong> com demandas atrasadas, críticas, vencendo hoje e aguardando sua validação.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadSummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </button>
          {canMutate && (
            <>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleRunRuler}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 hover:bg-sky-100 text-xs font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {busyAction === 'ruler' ? 'Verificando...' : 'Executar Régua Agora'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleSendDigest}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                {busyAction === 'digest' ? 'Enviando...' : 'Enviar Resumo Agora'}
              </button>
            </>
          )}
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {loading || !summary ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando resumo executivo...
        </div>
      ) : (
        <>
          {/* 4 Pilares do Resumo Executivo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <TaskBucketList
              title="Demandas Atrasadas"
              subtitle="Cobrança automática em 1 dia e escalonamento ao superior em 3 dias"
              icon={AlertTriangle}
              tone="rose"
              items={summary.overdueTasks}
              emptyText="Nenhuma tarefa atrasada no momento."
            />

            <TaskBucketList
              title="Aguardando Sua Validação"
              subtitle="Entregas concluídas pelos responsáveis aguardando aprovação"
              icon={ShieldCheck}
              tone="amber"
              items={summary.awaitingValidationTasks}
              emptyText="Nenhuma entrega aguardando validação."
            />

            <TaskBucketList
              title="Com Vencimento Hoje"
              subtitle="Solicitação automática de conclusão enviada no dia do prazo"
              icon={CalendarClock}
              tone="sky"
              items={summary.dueTodayTasks}
              emptyText="Nenhuma tarefa com vencimento hoje."
            />

            <TaskBucketList
              title="Demandas Críticas Ativas"
              subtitle="Tarefas marcadas com prioridade Crítica em aberto"
              icon={Flame}
              tone="rose"
              items={summary.criticalTasks}
              emptyText="Nenhuma tarefa crítica em aberto."
            />
          </div>

          {/* Tabela da Régua Automática + Últimos Disparos */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-6 surface-card p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Régua Automática de Cobrança Ativa
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                      <th className="py-2 pr-3">Momento</th>
                      <th className="py-2 pr-3">Ação automática</th>
                      <th className="py-2">Disparo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {RULER_TABLE.map((row) => (
                      <tr key={row.moment}>
                        <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white">
                          {row.moment}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 font-medium">
                          {row.action}
                        </td>
                        <td className="py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {row.channel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-6 surface-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-sky-600" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Últimos Disparos da Régua
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">
                  {summary.recentRulerEvents.length} registro(s)
                </span>
              </div>

              {summary.recentRulerEvents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Os disparos automáticos aparecerão aqui conforme as tarefas forem delegadas e acompanhadas.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {summary.recentRulerEvents.map((ev) => (
                    <Link
                      key={ev.id}
                      to={`/tasks/${ev.taskId}`}
                      className="block p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-sky-400 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                          {ev.taskCode}
                        </span>
                        <span className="text-slate-400">{formatDateTimeBr(ev.createdAt)}</span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {ev.taskTitle}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {ev.message}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
