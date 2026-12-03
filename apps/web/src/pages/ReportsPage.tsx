import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Lock, ShieldCheck } from 'lucide-react';
import {
  PRIORITY_LABELS,
  ReportsOverviewDto,
  RetentionPolicyDto,
  STATUS_LABELS,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, getAccessToken } from '../lib/api';

export const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canViewLgpd = user?.role === 'ADMIN' || user?.role === 'AUDITOR';

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<ReportsOverviewDto | null>(null);
  const [lgpd, setLgpd] = useState<{
    retentionDaysEvaluated: number;
    eligibleForRetention: number;
    blockedByAuditHold: number;
    policies: RetentionPolicyDto[];
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) p.set('to', new Date(`${to}T23:59:59`).toISOString());
    const ov = await apiFetch<ReportsOverviewDto>(`/reports/overview?${p.toString()}`);
    setData(ov);

    if (canViewLgpd) {
      const ret = await apiFetch<any>('/reports/lgpd/retention');
      setLgpd(ret);
    }
  }, [from, to, canViewLgpd]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const exportPdf = async () => {
    const p = new URLSearchParams();
    if (from) p.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) p.set('to', new Date(`${to}T23:59:59`).toISOString());
    const token = getAccessToken();
    const res = await fetch(`/api/v1/reports/overview/export?${p.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relatorio-gerencial-auditoria.pdf';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-600" />
            Relatórios
          </h1>
          <p className="text-xs text-slate-500">
            Resumo das informações registradas por período, pessoa, setor, sistema e treinamentos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs input-clean"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-2.5 py-1.5 text-xs input-clean"
          />
          <button
            type="button"
            onClick={exportPdf}
            className="px-4 py-2 text-xs btn-brand"
          >
            <Download className="w-4 h-4" />
            Exportar PDF
          </button>
        </div>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="surface-card-hover p-4">
              <div className="text-[11px] font-medium text-slate-500">Informações Ativas</div>
              <div className="text-2xl font-bold mt-1.5">{data.totals.activeDemands}</div>
            </div>
            <div className="surface-card-hover p-4">
              <div className="text-[11px] font-medium text-slate-500">Em Vigor</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1.5">
                {data.totals.completedDemands}
              </div>
            </div>
            <div className="surface-card-hover p-4">
              <div className="text-[11px] font-medium text-slate-500">Protegidas</div>
              <div className="text-2xl font-bold text-amber-600 mt-1.5">
                {data.totals.underAuditHold}
              </div>
            </div>
            <div className="surface-card-hover p-4">
              <div className="text-[11px] font-medium text-slate-500">Leituras Confirmadas</div>
              <div className="text-2xl font-bold text-indigo-600 mt-1.5">
                {data.totals.totalAcknowledgments}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="surface-card p-5 space-y-2.5">
              <h2 className="text-sm font-bold">Por Situação</h2>
              {data.byStatus.map((s) => (
                <div key={s.status} className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>{STATUS_LABELS[s.status]}</span>
                    <strong>{s.count}</strong>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{
                        width: `${Math.min(100, (s.count / Math.max(1, data.totals.activeDemands)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="surface-card p-5 space-y-2.5">
              <h2 className="text-sm font-bold">Por Relevância</h2>
              {data.byPriority.map((p) => (
                <div key={p.priority} className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>{PRIORITY_LABELS[p.priority]}</span>
                    <strong>{p.count}</strong>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{
                        width: `${Math.min(100, (p.count / Math.max(1, data.totals.activeDemands)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="min-w-0 overflow-hidden rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h2 className="text-sm font-bold">Por Sistema</h2>
              <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 text-left">Sistema</th>
                    <th className="py-1.5 text-right">Total</th>
                    <th className="py-1.5 text-right">Em Aberto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.bySystem.map((s) => (
                    <tr key={s.systemName}>
                      <td className="py-2">{s.systemName}</td>
                      <td className="py-2 text-right font-semibold">{s.total}</td>
                      <td className="py-2 text-right">{s.open}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden surface-card p-5 space-y-2">
              <h2 className="text-sm font-bold">Por Pessoa</h2>
              <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 text-left">Colaborador</th>
                    <th className="py-1.5 text-right">Referência</th>
                    <th className="py-1.5 text-right">Em Vigor</th>
                    <th className="py-1.5 text-right">Criadas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.byPerson.map((p) => (
                    <tr key={p.userId}>
                      <td className="py-2">{p.userName}</td>
                      <td className="py-2 text-right">{p.assignedTotal}</td>
                      <td className="py-2 text-right text-emerald-600 font-semibold">
                        {p.completedTotal}
                      </td>
                      <td className="py-2 text-right">{p.requestedTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>

          {/* Adesão a Treinamentos */}
          <div className="min-w-0 overflow-hidden rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h2 className="text-sm font-bold">Adesão a Treinamentos Publicados</h2>
            <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 text-left">Código / Treinamento</th>
                  <th className="py-2 text-right">Versão Vigente</th>
                  <th className="py-2 text-right">Confirmações "Li e Entendi"</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.trainingCompliance.map((tc) => (
                  <tr key={tc.trainingId}>
                    <td className="py-2 font-medium">
                      {tc.code} — {tc.title}
                    </td>
                    <td className="py-2 text-right font-mono">v{tc.versionNumber}</td>
                    <td className="py-2 text-right font-semibold">
                      {tc.acknowledgmentsCount} / {tc.activeUsersCount} colaboradores
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </>
      )}

      {/* Tempo de guarda dos registros */}
      {lgpd && (
        <div className="surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              <div>
                <h2 className="text-sm font-bold">
                  Tempo de Guarda dos Registros
                </h2>
                <p className="text-xs text-slate-500">
                  Defina por quanto tempo os registros ficam guardados. Informações marcadas como protegidas nunca são removidas.
                </p>
              </div>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                Registros protegidos: <strong>{lgpd.blockedByAuditHold}</strong> •
                Para revisão: <strong>{lgpd.eligibleForRetention}</strong>
              </span>
            </div>
          </div>

          {feedback && (
            <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950 text-xs text-emerald-700 dark:text-emerald-200">
              {feedback}
            </div>
          )}

          <div className="space-y-2">
            {lgpd.policies.map((pol) => (
              <div
                key={pol.entityScope}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
              >
                <div>
                  <div className="font-semibold">{pol.label}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {pol.entityScope} • Bloqueio Legal Hold:{' '}
                    {pol.blockUnderAuditHold ? 'ATIVO' : 'Inativo'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span>Retenção (dias):</span>
                  <input
                    type="number"
                    min={30}
                    disabled={!isAdmin}
                    defaultValue={pol.retentionDays}
                    onBlur={async (e) => {
                      const val = Number(e.target.value);
                      if (!isAdmin || val === pol.retentionDays || val < 30) return;
                      await apiFetch(`/reports/lgpd/retention/${pol.entityScope}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ retentionDays: val }),
                      });
                      setFeedback(`Retenção de "${pol.label}" atualizada para ${val} dias e registrada na auditoria.`);
                      await load();
                    }}
                    className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
