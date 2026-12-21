import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Edit3,
  Plus,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import {
  INDICATOR_FREQUENCIES,
  INDICATOR_FREQUENCY_LABELS,
  INDICATOR_POLARITIES,
  INDICATOR_POLARITY_LABELS,
  IndicatorFrequency,
  IndicatorMeasurementDto,
  IndicatorPolarity,
  ProcessIndicatorDto,
  QualityProcessDetailDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from './SearchableUserSelect';
import { IndicatorEvolutionChart } from './IndicatorEvolutionChart';

interface ProcessIndicatorsTabProps {
  processId: string;
  indicators: ProcessIndicatorDto[];
  users: SelectableUser[];
  canEdit: boolean;
  onProcessUpdated: (updated: QualityProcessDetailDto, msg: string) => void;
  onError: (msg: string) => void;
}

function isOnTarget(ind: ProcessIndicatorDto, value: number): boolean | null {
  if (ind.targetValue === null || ind.targetValue === undefined) return null;
  if (ind.polarity === 'LOWER_IS_BETTER') {
    return value <= ind.targetValue;
  }
  return value >= ind.targetValue;
}

function formatMetric(value: number, unit: string): string {
  const num = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
  if (unit === '%') return `${num}%`;
  if (unit === 'R$') return `R$ ${num}`;
  return `${num} ${unit}`;
}

export const ProcessIndicatorsTab: React.FC<ProcessIndicatorsTabProps> = ({
  processId,
  indicators,
  users,
  canEdit,
  onProcessUpdated,
  onError,
}) => {
  const { user } = useAuth();

  // Modal Criar/Editar Indicador
  const [indModalOpen, setIndModalOpen] = useState(false);
  const [editingInd, setEditingInd] = useState<ProcessIndicatorDto | null>(null);
  const [savingInd, setSavingInd] = useState(false);
  const [indForm, setIndForm] = useState({
    name: '',
    description: '',
    formula: '',
    unit: '%',
    targetValue: '',
    polarity: 'HIGHER_IS_BETTER' as IndicatorPolarity,
    frequency: 'MENSAL' as IndicatorFrequency,
    dataSource: '',
    ownerUserId: '',
  });

  // Modal Lançar / Editar Medição
  const [measModalInd, setMeasModalInd] = useState<ProcessIndicatorDto | null>(null);
  const [editingMeas, setEditingMeas] = useState<IndicatorMeasurementDto | null>(null);
  const [savingMeas, setSavingMeas] = useState(false);
  const [measForm, setMeasForm] = useState({
    periodLabel: '',
    measuredValue: '',
    notes: '',
    cause: '',
    actionSuggestion: '',
    analystUserId: '',
  });

  const summary = useMemo(() => {
    let onTarget = 0;
    let offTarget = 0;
    let noData = 0;
    for (const ind of indicators) {
      const latest = ind.measurements[ind.measurements.length - 1];
      if (!latest) {
        noData++;
      } else {
        const ok = isOnTarget(ind, latest.measuredValue);
        if (ok === true) onTarget++;
        else if (ok === false) offTarget++;
        else onTarget++;
      }
    }
    return { total: indicators.length, onTarget, offTarget, noData };
  }, [indicators]);

  const openIndicatorModal = (ind?: ProcessIndicatorDto) => {
    if (ind) {
      setEditingInd(ind);
      setIndForm({
        name: ind.name,
        description: ind.description || '',
        formula: ind.formula || '',
        unit: ind.unit || '%',
        targetValue: ind.targetValue !== null ? String(ind.targetValue) : '',
        polarity: ind.polarity,
        frequency: ind.frequency,
        dataSource: ind.dataSource || '',
        ownerUserId: ind.ownerUserId || '',
      });
    } else {
      setEditingInd(null);
      setIndForm({
        name: '',
        description: '',
        formula: '',
        unit: '%',
        targetValue: '',
        polarity: 'HIGHER_IS_BETTER',
        frequency: 'MENSAL',
        dataSource: '',
        ownerUserId: user?.id || '',
      });
    }
    setIndModalOpen(true);
  };

  const handleSaveIndicator = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInd(true);
    try {
      const payload = {
        ...indForm,
        targetValue: indForm.targetValue === '' ? null : Number(indForm.targetValue),
        ownerUserId: indForm.ownerUserId || null,
      };
      const updated = editingInd
        ? await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${processId}/indicators/${editingInd.id}`,
            { method: 'PATCH', body: JSON.stringify(payload) },
          )
        : await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${processId}/indicators`,
            { method: 'POST', body: JSON.stringify(payload) },
          );
      setIndModalOpen(false);
      onProcessUpdated(
        updated,
        editingInd ? 'Indicador atualizado.' : 'Indicador adicionado ao processo.',
      );
    } catch (err: any) {
      onError(err.message || 'Falha ao salvar indicador.');
    } finally {
      setSavingInd(false);
    }
  };

  const handleDeleteIndicator = async (ind: ProcessIndicatorDto) => {
    if (!window.confirm(`Remover o indicador "${ind.name}" e todo o seu histórico de medições?`)) {
      return;
    }
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${processId}/indicators/${ind.id}`,
        { method: 'DELETE' },
      );
      onProcessUpdated(updated, 'Indicador removido.');
    } catch (err: any) {
      onError(err.message || 'Falha ao remover indicador.');
    }
  };

  const openMeasurementModal = (
    ind: ProcessIndicatorDto,
    existing?: IndicatorMeasurementDto,
  ) => {
    if (existing) {
      setEditingMeas(existing);
      setMeasForm({
        periodLabel: existing.periodLabel,
        measuredValue: String(existing.measuredValue),
        notes: existing.notes || '',
        cause: existing.cause || '',
        actionSuggestion: existing.actionSuggestion || '',
        analystUserId: existing.analystUserId || existing.recordedById || user?.id || '',
      });
    } else {
      const now = new Date();
      const months = [
        'Jan',
        'Fev',
        'Mar',
        'Abr',
        'Mai',
        'Jun',
        'Jul',
        'Ago',
        'Set',
        'Out',
        'Nov',
        'Dez',
      ];
      setEditingMeas(null);
      setMeasForm({
        periodLabel: `${months[now.getMonth()]}/${now.getFullYear()}`,
        measuredValue: '',
        notes: '',
        cause: '',
        actionSuggestion: '',
        analystUserId: ind.ownerUserId || user?.id || '',
      });
    }
    setMeasModalInd(ind);
  };

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!measModalInd) return;
    setSavingMeas(true);
    try {
      const payload = {
        periodLabel: measForm.periodLabel,
        measuredValue: Number(measForm.measuredValue),
        notes: measForm.notes,
        cause: measForm.cause,
        actionSuggestion: measForm.actionSuggestion,
        analystUserId: measForm.analystUserId || null,
      };
      const updated = editingMeas
        ? await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${processId}/measurements/${editingMeas.id}`,
            { method: 'PATCH', body: JSON.stringify(payload) },
          )
        : await apiFetch<QualityProcessDetailDto>(
            `/quality-processes/${processId}/indicators/${measModalInd.id}/measurements`,
            { method: 'POST', body: JSON.stringify(payload) },
          );
      setMeasModalInd(null);
      setEditingMeas(null);
      onProcessUpdated(
        updated,
        editingMeas ? 'Medição atualizada com sucesso.' : 'Medição registrada com sucesso.',
      );
    } catch (err: any) {
      onError(err.message || 'Falha ao salvar medição.');
    } finally {
      setSavingMeas(false);
    }
  };

  const handleDeleteMeasurement = async (measurementId: string) => {
    if (!window.confirm('Excluir esta medição do histórico?')) return;
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${processId}/measurements/${measurementId}`,
        { method: 'DELETE' },
      );
      onProcessUpdated(updated, 'Medição removida.');
    } catch (err: any) {
      onError(err.message || 'Falha ao remover medição.');
    }
  };

  // Preview dinâmico de meta no modal de medição
  const liveMeasStatus = useMemo(() => {
    if (!measModalInd || measForm.measuredValue.trim() === '') return null;
    const val = Number(measForm.measuredValue);
    if (!Number.isFinite(val)) return null;
    return isOnTarget(measModalInd, val);
  }, [measModalInd, measForm.measuredValue]);

  return (
    <div className="space-y-4">
      {/* Cabeçalho + Resumo */}
      <div className="surface-card p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Indicadores de Desempenho do Processo (KPIs)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Defina metas, fórmulas e lance medições periódicas com análise crítica, causa, ações para manter/recuperar e responsável pela análise.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            {summary.total} {summary.total === 1 ? 'indicador' : 'indicadores'}
          </span>
          {summary.onTarget > 0 && (
            <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              {summary.onTarget} na meta
            </span>
          )}
          {summary.offTarget > 0 && (
            <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {summary.offTarget} fora da meta
            </span>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => openIndicatorModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Indicador
            </button>
          )}
        </div>
      </div>

      {/* Lista de Indicadores (largura total para comportar a tabela de análise completa) */}
      {indicators.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum indicador cadastrado neste processo
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Cadastre indicadores como taxas de erro/glosa, tempo médio de atendimento, índice de conformidade ou SLA para monitorar o desempenho.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => openIndicatorModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Adicionar Primeiro Indicador
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {indicators.map((ind) => {
            const latest = ind.measurements[ind.measurements.length - 1] || null;
            const latestOk = latest ? isOnTarget(ind, latest.measuredValue) : null;
            const averageVal =
              ind.measurements.length > 0
                ? ind.measurements.reduce((acc, m) => acc + m.measuredValue, 0) /
                  ind.measurements.length
                : null;
            const avgOk = averageVal !== null ? isOnTarget(ind, averageVal) : null;

            return (
              <div key={ind.id} className="surface-card p-4 sm:p-5 space-y-4">
                {/* Topo do indicador */}
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        {INDICATOR_FREQUENCY_LABELS[ind.frequency]}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {ind.polarity === 'LOWER_IS_BETTER' ? (
                          <TrendingDown className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <TrendingUp className="w-3 h-3 text-emerald-600" />
                        )}
                        {ind.polarity === 'LOWER_IS_BETTER' ? 'Menor é melhor' : 'Maior é melhor'}
                      </span>
                      {latest && latestOk !== null && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            latestOk
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {latestOk ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {latestOk ? 'Dentro da Meta' : 'Fora da Meta'}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {ind.name}
                    </h3>
                    {ind.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ind.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 pt-0.5">
                      {ind.formula && (
                        <span className="font-mono text-indigo-700 dark:text-indigo-300">
                          Fórmula: {ind.formula}
                        </span>
                      )}
                      {ind.dataSource && (
                        <span>
                          Fonte: <strong>{ind.dataSource}</strong>
                        </span>
                      )}
                      {ind.ownerUserName && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" />
                          Coleta: <strong>{ind.ownerUserName}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ações do indicador */}
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openMeasurementModal(ind)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Lançar Medição
                      </button>
                      <button
                        type="button"
                        onClick={() => openIndicatorModal(ind)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        title="Editar indicador"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteIndicator(ind)}
                        className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Remover indicador"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Resumo Meta + Média + Último Resultado */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/75 dark:border-slate-800 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-400 flex items-center gap-1">
                      <Target className="w-3 h-3 text-amber-500" />
                      Meta
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {ind.targetValue !== null
                        ? `${ind.polarity === 'LOWER_IS_BETTER' ? '≤ ' : '≥ '}${formatMetric(ind.targetValue, ind.unit)}`
                        : 'Não definida'}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/75 dark:border-slate-800 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-400 flex items-center gap-1">
                      <BarChart3 className="w-3 h-3 text-indigo-500" />
                      Média ({ind.measurements.length} {ind.measurements.length === 1 ? 'reg.' : 'regs.'})
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        avgOk === true
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : avgOk === false
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {averageVal !== null ? formatMetric(averageVal, ind.unit) : '—'}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/75 dark:border-slate-800 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-400 flex items-center gap-1">
                      <Activity className="w-3 h-3 text-emerald-500" />
                      Último Resultado {latest ? `(${latest.periodLabel})` : ''}
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        latestOk === true
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : latestOk === false
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {latest ? formatMetric(latest.measuredValue, ind.unit) : 'Sem medições'}
                    </div>
                  </div>
                </div>

                {/* Gráfico Aprimorado com Linha da Meta, Linha da Média e Tendência */}
                <IndicatorEvolutionChart
                  indicator={ind}
                  formatMetric={formatMetric}
                  isOnTarget={isOnTarget}
                />

                {/* Tabela Estruturada de Medições & Análises Críticas */}
                {ind.measurements.length > 0 && (
                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <th className="py-2.5 px-3 whitespace-nowrap">Período</th>
                            <th className="py-2.5 px-3 whitespace-nowrap">Resultado</th>
                            <th className="py-2.5 px-3 min-w-[170px]">Análise Crítica</th>
                            <th className="py-2.5 px-3 min-w-[160px]">Causa</th>
                            <th className="py-2.5 px-3 min-w-[200px]">
                              Manter / Ações p/ Recuperar
                            </th>
                            <th className="py-2.5 px-3 whitespace-nowrap">Resp. da Análise</th>
                            {canEdit && <th className="py-2.5 px-3 text-right">Ações</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                          {[...ind.measurements].reverse().map((m) => {
                            const ok = isOnTarget(ind, m.measuredValue);
                            return (
                              <tr
                                key={m.id}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 align-top"
                              >
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {m.periodLabel}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {formatDateTimeBr(m.recordedAt)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      ok === true
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : ok === false
                                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {formatMetric(m.measuredValue, ind.unit)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                  {m.notes || <span className="text-slate-400">—</span>}
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                  {m.cause || <span className="text-slate-400">—</span>}
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                  {m.actionSuggestion ? (
                                    <div
                                      className={`rounded-lg px-2 py-1 text-[11px] ${
                                        ok === false
                                          ? 'bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
                                          : 'bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                                      }`}
                                    >
                                      {m.actionSuggestion}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  <div className="inline-flex items-center gap-1">
                                    <User className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span>{m.analystUserName || m.recordedByName || '—'}</span>
                                  </div>
                                </td>
                                {canEdit && (
                                  <td className="py-2.5 px-3 whitespace-nowrap text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openMeasurementModal(ind, m)}
                                        className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 hover:text-indigo-600"
                                        title="Editar medição / análise"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteMeasurement(m.id)}
                                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600"
                                        title="Excluir medição"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Indicador */}
      {indModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingInd ? 'Editar Indicador' : 'Novo Indicador do Processo'}
              </h3>
              <button
                type="button"
                onClick={() => setIndModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveIndicator} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Nome do Indicador *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={indForm.name}
                  onChange={(e) => setIndForm({ ...indForm, name: e.target.value })}
                  placeholder="Ex.: Taxa de autorizações aprovadas no prazo de 72h"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Fórmula de Cálculo</label>
                <input
                  type="text"
                  value={indForm.formula}
                  onChange={(e) => setIndForm({ ...indForm, formula: e.target.value })}
                  placeholder="Ex.: (Guias aprovadas em 72h / Total de guias) × 100"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Meta Numérica</label>
                  <input
                    type="number"
                    step="any"
                    value={indForm.targetValue}
                    onChange={(e) => setIndForm({ ...indForm, targetValue: e.target.value })}
                    placeholder="Ex.: 95"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Unidade</label>
                  <input
                    type="text"
                    value={indForm.unit}
                    onChange={(e) => setIndForm({ ...indForm, unit: e.target.value })}
                    placeholder="%, horas, dias, qtd"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Periodicidade</label>
                  <select
                    value={indForm.frequency}
                    onChange={(e) =>
                      setIndForm({ ...indForm, frequency: e.target.value as IndicatorFrequency })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {INDICATOR_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {INDICATOR_FREQUENCY_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Polaridade (Direção da Meta)</label>
                <select
                  value={indForm.polarity}
                  onChange={(e) =>
                    setIndForm({ ...indForm, polarity: e.target.value as IndicatorPolarity })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                >
                  {INDICATOR_POLARITIES.map((p) => (
                    <option key={p} value={p}>
                      {INDICATOR_POLARITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Fonte de Dados</label>
                  <input
                    type="text"
                    value={indForm.dataSource}
                    onChange={(e) => setIndForm({ ...indForm, dataSource: e.target.value })}
                    placeholder="Ex.: Portal TISS, Relatório ERP"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Responsável pela Coleta</label>
                  <SearchableUserSelect
                    users={users}
                    value={indForm.ownerUserId}
                    onChange={(uid) => setIndForm({ ...indForm, ownerUserId: uid })}
                    emptyLabel="Sem responsável"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Objetivo / Observações</label>
                <textarea
                  rows={2}
                  value={indForm.description}
                  onChange={(e) => setIndForm({ ...indForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIndModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingInd}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingInd ? 'Salvando...' : 'Salvar Indicador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lançar / Editar Medição com Análise, Causa, Ação e Responsável */}
      {measModalInd && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editingMeas ? 'Editar Medição e Análise Crítica' : 'Lançar Medição do Indicador'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {measModalInd.name}
                  {measModalInd.targetValue !== null
                    ? ` • Meta: ${measModalInd.polarity === 'LOWER_IS_BETTER' ? '≤' : '≥'} ${formatMetric(measModalInd.targetValue, measModalInd.unit)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMeasModalInd(null);
                  setEditingMeas(null);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMeasurement} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Período *</label>
                  <input
                    type="text"
                    required
                    value={measForm.periodLabel}
                    onChange={(e) => setMeasForm({ ...measForm, periodLabel: e.target.value })}
                    placeholder="Ex.: Dez/2026"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium">
                      Valor Medido ({measModalInd.unit}) *
                    </label>
                    {liveMeasStatus !== null && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          liveMeasStatus
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {liveMeasStatus ? 'Na Meta' : 'Abaixo / Fora da Meta'}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    required
                    value={measForm.measuredValue}
                    onChange={(e) => setMeasForm({ ...measForm, measuredValue: e.target.value })}
                    placeholder="Ex.: 97.5"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Análise Crítica</label>
                <textarea
                  rows={2}
                  value={measForm.notes}
                  onChange={(e) => setMeasForm({ ...measForm, notes: e.target.value })}
                  placeholder="Avaliação geral do resultado obtido no período..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Causa</label>
                <textarea
                  rows={2}
                  value={measForm.cause}
                  onChange={(e) => setMeasForm({ ...measForm, cause: e.target.value })}
                  placeholder="O que originou esse desempenho ou o desvio em relação à meta?"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  {liveMeasStatus === false
                    ? 'Ações para Recuperar a Meta *'
                    : liveMeasStatus === true
                      ? 'Sugestão para Manter o Resultado'
                      : 'Sugestão para Manter / Ações para Recuperar'}
                </label>
                <textarea
                  rows={3}
                  value={measForm.actionSuggestion}
                  onChange={(e) =>
                    setMeasForm({ ...measForm, actionSuggestion: e.target.value })
                  }
                  placeholder={
                    liveMeasStatus === false
                      ? 'Descreva as ações corretivas e prazos para recuperar o indicador...'
                      : 'Registre boas práticas para manter na meta ou ações corretivas caso esteja abaixo...'
                  }
                  className={`w-full px-3 py-2 text-xs input-clean ${
                    liveMeasStatus === false
                      ? 'border-rose-300 dark:border-rose-800 focus:border-rose-500'
                      : ''
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Responsável pela Análise
                </label>
                <SearchableUserSelect
                  users={users}
                  value={measForm.analystUserId}
                  onChange={(uid) => setMeasForm({ ...measForm, analystUserId: uid })}
                  emptyLabel="Selecione o responsável pela análise..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMeasModalInd(null);
                    setEditingMeas(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMeas}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingMeas
                    ? 'Salvando...'
                    : editingMeas
                      ? 'Salvar Alterações'
                      : 'Registrar Medição'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
