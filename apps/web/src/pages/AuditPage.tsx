import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AuditLogDto, IntegrityVerificationReportDto } from '@rdt/shared';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';

export const AuditPage: React.FC = () => {
  const [report, setReport] = useState<IntegrityVerificationReportDto | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const runVerification = useCallback(async () => {
    setVerifying(true);
    try {
      const res = await apiFetch<IntegrityVerificationReportDto>(
        '/audit/verify-integrity',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setReport(res);
    } finally {
      setVerifying(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '25' });
      if (entityType) params.set('entityType', entityType);
      if (action) params.set('action', action);

      const res = await apiFetch<{ items: AuditLogDto[]; total: number }>(
        `/audit/logs?${params.toString()}`,
      );
      setLogs(res.items);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }, [page, entityType, action]);

  useEffect(() => {
    runVerification();
  }, [runVerification]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Histórico de Alterações & Verificação
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Acompanhe quem criou ou alterou cada informação e verifique que o histórico salvo continua intacto.
        </p>
      </div>

      {/* Painel Verificar Integridade */}
      <div
        className={`rounded-2xl border p-5 ${
          !report
            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            : report.valid
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 dark:border-rose-800'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {report?.valid ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : report && !report.valid ? (
              <AlertOctagon className="w-8 h-8 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-8 h-8 text-indigo-600 shrink-0 mt-0.5" />
            )}

            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {!report
                  ? 'Conferindo histórico...'
                  : report.valid
                    ? 'Histórico Conferido — Tudo Intacto'
                    : `Atenção: ${report.issues.length} inconsistência(s) encontrada(s) no histórico`}
              </h2>
              {report && (
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 space-y-0.5">
                  <div>
                    Registros conferidos:{' '}
                    <strong>{report.totalEntriesChecked}</strong> • Última conferência em{' '}
                    <strong>{formatDateTimeBr(report.verifiedAt)}</strong>
                  </div>
                  {report.lastEntryHash && (
                    <div className="font-mono text-[11px] break-all text-slate-500">
                      Código de verificação atual: {report.lastEntryHash}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={verifying}
            onClick={runVerification}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:opacity-90 text-white text-xs font-semibold shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
            {verifying ? 'Conferindo...' : 'Conferir Agora'}
          </button>
        </div>

        {report && report.issues.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-rose-300 dark:border-rose-800 pt-3">
            {report.issues.map((iss, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-xs"
              >
                <div className="font-bold text-rose-700 dark:text-rose-400">
                  [{iss.issueType}] Registro #{iss.seqId}
                </div>
                <div className="mt-0.5">{iss.details}</div>
                {iss.expectedHash && (
                  <div className="mt-1 font-mono text-[10px] text-slate-500 break-all">
                    Esperado: {iss.expectedHash} | Encontrado: {iss.actualHash}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filtros da Trilha */}
      <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            className="w-full sm:w-auto px-3 py-2 text-xs input-clean"
          >
            <option value="">Todos os Tipos</option>
            <option value="DEMAND">Informações</option>
            <option value="COMMENT">Comentários e Correções</option>
            <option value="AUTH">Acessos / Login</option>
            <option value="USER">Usuários</option>
            <option value="DEPARTMENT">Setores</option>
            <option value="SYSTEM">Sistemas</option>
            <option value="CATEGORY">Categorias</option>
          </select>

          <input
            type="text"
            value={action}
            onChange={(e) => {
              setAction(e.target.value.toUpperCase());
              setPage(1);
            }}
            placeholder="Filtrar ação (ex.: CREATE, UPDATE)..."
            className="w-full sm:w-64 px-3 py-2 text-xs input-clean"
          />
        </div>

        <div className="text-xs text-slate-500">
          Total no histórico: <strong>{total}</strong>
        </div>
      </div>

      {/* Tabela de Logs */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500">
                <th className="py-3 px-4">#Seq</th>
                <th className="py-3 px-4">Data/Hora (Servidor)</th>
                <th className="py-3 px-4">Autor / Perfil</th>
                <th className="py-3 px-4">Entidade / Ação</th>
                <th className="py-3 px-4">IP / Origem</th>
                <th className="py-3 px-4">Entry Hash (SHA-256)</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Carregando trilha de auditoria...
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isExpanded = expandedSeq === log.seqId;
                  return (
                    <React.Fragment key={log.seqId}>
                      <tr
                        onClick={() =>
                          setExpandedSeq(isExpanded ? null : log.seqId)
                        }
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          #{log.seqId}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px]">
                          {formatDateTimeBr(log.occurredAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium">
                            {log.actorName || log.actorEmailSnapshot}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {log.actorRoleSnapshot}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] mr-1.5">
                            {log.entityType}
                          </span>
                          <span className="font-semibold">{log.action}</span>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-slate-500">
                          {log.ipAddress} ({log.originSurface})
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                          {log.entryHash.slice(0, 16)}…
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 inline" />
                          ) : (
                            <ChevronDown className="w-4 h-4 inline" />
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-950/60">
                          <td colSpan={7} className="p-4 space-y-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono break-all">
                              <div>
                                <strong>Prev Hash:</strong> {log.prevHash}
                              </div>
                              <div>
                                <strong>Entry Hash:</strong> {log.entryHash}
                              </div>
                              <div>
                                <strong>ID Entidade:</strong> {log.entityId}
                              </div>
                              <div>
                                <strong>Dispositivo (User-Agent):</strong> {log.userAgent}
                              </div>
                            </div>
                            {log.reason && (
                              <div className="text-xs text-amber-800 dark:text-amber-300 font-medium break-words [overflow-wrap:anywhere]">
                                Motivo declarado: {log.reason}
                              </div>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold mb-1 text-slate-500">
                                  Valor Anterior
                                </div>
                                <pre className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto whitespace-pre-wrap break-all text-[11px]">
                                  {log.previousValues
                                    ? JSON.stringify(log.previousValues, null, 2)
                                    : 'null'}
                                </pre>
                              </div>
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold mb-1 text-slate-500">
                                  Novo Valor
                                </div>
                                <pre className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto whitespace-pre-wrap break-all text-[11px]">
                                  {log.newValues
                                    ? JSON.stringify(log.newValues, null, 2)
                                    : 'null'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <span>Página {page}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page * 25 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
