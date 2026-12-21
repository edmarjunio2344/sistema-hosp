import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { IndicatorMeasurementDto, ProcessIndicatorDto } from '@rdt/shared';

interface IndicatorEvolutionChartProps {
  indicator: ProcessIndicatorDto;
  formatMetric: (value: number, unit: string) => string;
  isOnTarget: (ind: ProcessIndicatorDto, value: number) => boolean | null;
}

type TrendDirection = 'MELHORAR' | 'MANTER' | 'PIORAR' | 'INSUFICIENTE';

interface TrendAnalysis {
  direction: TrendDirection;
  label: string;
  slope: number;
  intercept: number;
  startIndex: number;
  endIndex: number;
  visualRising: boolean;
  detailText: string;
}

function computeTrend(
  series: IndicatorMeasurementDto[],
  indicator: ProcessIndicatorDto,
  average: number,
): TrendAnalysis {
  if (series.length < 2) {
    return {
      direction: 'INSUFICIENTE',
      label: 'Aguardando + medições',
      slope: 0,
      intercept: average,
      startIndex: 0,
      endIndex: Math.max(0, series.length - 1),
      visualRising: false,
      detailText: 'Lance ao menos 2 medições para calcular a tendência.',
    };
  }

  // Analisa os últimos até 6 registros para refletir a tendência recente
  const windowSize = Math.min(series.length, 6);
  const startIndex = series.length - windowSize;
  const recent = series.slice(startIndex);
  const n = recent.length;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    const x = i;
    const y = recent[i].measuredValue;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  // Tolerância de 1% da escala de referência para classificar como "Manter"
  const scale = Math.max(
    Math.abs(average),
    Math.abs(indicator.targetValue ?? 0),
    Math.max(...recent.map((r) => Math.abs(r.measuredValue))),
    1,
  );
  const relSlope = Math.abs(slope) / scale;

  let direction: TrendDirection = 'MANTER';
  if (relSlope >= 0.01) {
    if (indicator.polarity === 'LOWER_IS_BETTER') {
      direction = slope < 0 ? 'MELHORAR' : 'PIORAR';
    } else {
      direction = slope > 0 ? 'MELHORAR' : 'PIORAR';
    }
  }

  const labelMap: Record<TrendDirection, string> = {
    MELHORAR: 'Tendência: Melhorar',
    MANTER: 'Tendência: Manter',
    PIORAR: 'Tendência: Piorar',
    INSUFICIENTE: 'Tendência: Aguardando dados',
  };

  const sign = slope > 0 ? '+' : '';
  const slopeText = `${sign}${slope.toFixed(2).replace(/\.?0+$/, '')} ${indicator.unit}/período`;
  const detailText =
    direction === 'MANTER'
      ? `Estável nos últimos ${n} registros (${slopeText})`
      : `${direction === 'MELHORAR' ? 'Evolução favorável' : 'Sinal de alerta'} nos últimos ${n} registros (${slopeText})`;

  return {
    direction,
    label: labelMap[direction],
    slope,
    intercept,
    startIndex,
    endIndex: series.length - 1,
    visualRising: slope > 0,
    detailText,
  };
}

export const IndicatorEvolutionChart: React.FC<IndicatorEvolutionChartProps> = ({
  indicator,
  formatMetric,
  isOnTarget,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const series = useMemo(
    () => indicator.measurements.slice(-12),
    [indicator.measurements],
  );

  const average = useMemo(() => {
    if (series.length === 0) return null;
    const total = series.reduce((acc, m) => acc + m.measuredValue, 0);
    return total / series.length;
  }, [series]);

  const trend = useMemo(
    () => computeTrend(series, indicator, average ?? 0),
    [series, indicator, average],
  );

  if (series.length === 0) {
    return (
      <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200/75 dark:border-slate-800 p-5 flex flex-col items-center justify-center text-center min-h-[190px]">
        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          Evolução das Medições
        </div>
        <p className="text-[11px] text-slate-400 mt-1 max-w-sm">
          Lance medições para visualizar o gráfico de evolução com linha da meta, média e análise automática de tendência.
        </p>
      </div>
    );
  }

  // Dimensões do SVG responsivo
  const width = 720;
  const height = 248;
  const padTop = 28;
  const padBottom = 34;
  const padLeft = 56;
  const padRight = 84;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  // Escala Y incluindo todos os valores, média e meta com respiro
  const allValues = [
    ...series.map((m) => m.measuredValue),
    ...(indicator.targetValue !== null ? [indicator.targetValue] : []),
    ...(average !== null ? [average] : []),
  ];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(rawMax - rawMin, Math.abs(rawMax) * 0.25, 1);

  const yMin = rawMin >= 0 ? Math.max(0, rawMin - span * 0.22) : rawMin - span * 0.22;
  const yMax = rawMax + span * 0.22;
  const yRange = Math.max(yMax - yMin, 1);

  const yOf = (val: number) => padTop + plotH - ((val - yMin) / yRange) * plotH;
  const stepX = plotW / Math.max(series.length, 1);
  const xOf = (idx: number) => padLeft + stepX * idx + stepX / 2;

  const yTicks = [0, 0.33, 0.66, 1].map((t) => {
    const val = yMin + yRange * t;
    return { val, y: yOf(val) };
  });

  const barWidth = Math.min(34, Math.max(14, stepX * 0.42));

  const linePoints = series.map((m, idx) => `${xOf(idx)},${yOf(m.measuredValue)}`).join(' ');
  const areaPath =
    series.length >= 2
      ? `M ${xOf(0)} ${padTop + plotH} ` +
        series.map((m, idx) => `L ${xOf(idx)} ${yOf(m.measuredValue)}`).join(' ') +
        ` L ${xOf(series.length - 1)} ${padTop + plotH} Z`
      : '';

  // Linha de tendência sobre os últimos registros (regressão linear)
  const trendStartVal = trend.intercept;
  const trendEndVal = trend.intercept + trend.slope * (trend.endIndex - trend.startIndex);
  const trendStartY = Math.max(padTop, Math.min(padTop + plotH, yOf(trendStartVal)));
  const trendEndY = Math.max(padTop, Math.min(padTop + plotH, yOf(trendEndVal)));

  const trendColors: Record<
    TrendDirection,
    { badge: string; stroke: string; icon: React.ElementType }
  > = {
    MELHORAR: {
      badge:
        'bg-emerald-100 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70',
      stroke: '#10b981',
      icon: indicator.polarity === 'LOWER_IS_BETTER' ? TrendingDown : TrendingUp,
    },
    MANTER: {
      badge:
        'bg-sky-100 text-sky-800 border-sky-200/80 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/70',
      stroke: '#0ea5e9',
      icon: ArrowRight,
    },
    PIORAR: {
      badge:
        'bg-rose-100 text-rose-800 border-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/70',
      stroke: '#f43f5e',
      icon: indicator.polarity === 'LOWER_IS_BETTER' ? TrendingUp : TrendingDown,
    },
    INSUFICIENTE: {
      badge:
        'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      stroke: '#94a3b8',
      icon: Minus,
    },
  };

  const trendStyle = trendColors[trend.direction];
  const TrendIcon = trendStyle.icon;

  const targetY = indicator.targetValue !== null ? yOf(indicator.targetValue) : null;
  const avgY = average !== null ? yOf(average) : null;

  // Evita sobreposição das etiquetas laterais de Meta e Média
  let targetLabelY = targetY;
  let avgLabelY = avgY;
  if (targetLabelY !== null && avgLabelY !== null && Math.abs(targetLabelY - avgLabelY) < 18) {
    if (targetLabelY <= avgLabelY) {
      targetLabelY = Math.max(padTop + 6, targetLabelY - 9);
      avgLabelY = Math.min(padTop + plotH - 6, avgLabelY + 9);
    } else {
      avgLabelY = Math.max(padTop + 6, avgLabelY - 9);
      targetLabelY = Math.min(padTop + plotH - 6, targetLabelY + 9);
    }
  }

  const hoveredItem = hoveredId ? series.find((m) => m.id === hoveredId) || null : null;

  const formatAxisVal = (v: number) => {
    if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}k`;
    return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
  };

  return (
    <div className="rounded-2xl bg-gradient-to-b from-slate-50/90 to-white dark:from-slate-950/70 dark:to-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
      {/* Cabeçalho do Gráfico com Tendência, Média e Meta */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Evolução das Medições
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {trend.detailText}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Pílula de Tendência */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-bold ${trendStyle.badge}`}
            title={trend.detailText}
          >
            <TrendIcon className="w-3.5 h-3.5 shrink-0" />
            {trend.label}
          </span>

          {/* Pílula de Média */}
          {average !== null && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/90 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 text-[11px] font-semibold">
              <span className="w-2.5 h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
              Média: <strong>{formatMetric(average, indicator.unit)}</strong>
            </span>
          )}

          {/* Pílula de Meta */}
          {indicator.targetValue !== null && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
              <Target className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              Meta:{' '}
              <strong>
                {indicator.polarity === 'LOWER_IS_BETTER' ? '≤ ' : '≥ '}
                {formatMetric(indicator.targetValue, indicator.unit)}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Área SVG do Gráfico */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] h-[230px] sm:h-[250px] overflow-visible"
          role="img"
          aria-label={`Gráfico de evolução do indicador ${indicator.name}`}
        >
          <defs>
            <linearGradient id={`area-grad-${indicator.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0088cc" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#0088cc" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Grade Horizontal + Eixo Y */}
          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth={1}
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={tick.y}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={10}
                className="fill-slate-400 dark:fill-slate-500 font-mono"
              >
                {formatAxisVal(tick.val)}
              </text>
            </g>
          ))}

          {/* Área suave sob a curva */}
          {areaPath && <path d={areaPath} fill={`url(#area-grad-${indicator.id})`} />}

          {/* Barras sutis por período */}
          {series.map((m, idx) => {
            const x = xOf(idx);
            const y = yOf(m.measuredValue);
            const barH = Math.max(4, padTop + plotH - y);
            const ok = isOnTarget(indicator, m.measuredValue);
            const isHover = hoveredId === m.id;
            const fillColor =
              ok === true ? '#10b981' : ok === false ? '#f43f5e' : '#0088cc';

            return (
              <rect
                key={`bar-${m.id}`}
                x={x - barWidth / 2}
                y={y}
                width={barWidth}
                height={barH}
                rx={6}
                fill={fillColor}
                fillOpacity={isHover ? 0.34 : 0.18}
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredId(m.id)}
                onMouseLeave={() => setHoveredId(null)}
              />
            );
          })}

          {/* Linha Horizontal da MÉDIA */}
          {avgY !== null && average !== null && (
            <g>
              <line
                x1={padLeft}
                y1={avgY}
                x2={width - padRight}
                y2={avgY}
                stroke="#4f46e5"
                strokeWidth={1.75}
                strokeDasharray="6 4"
              />
              <rect
                x={width - padRight + 6}
                y={(avgLabelY ?? avgY) - 9}
                width={74}
                height={18}
                rx={6}
                fill="#eef2ff"
                stroke="#818cf8"
                strokeWidth={1}
              />
              <text
                x={width - padRight + 43}
                y={avgLabelY ?? avgY}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={9.5}
                fontWeight={700}
                fill="#3730a3"
              >
                Méd {formatAxisVal(average)}
              </text>
            </g>
          )}

          {/* Linha Horizontal da META */}
          {targetY !== null && indicator.targetValue !== null && (
            <g>
              <line
                x1={padLeft}
                y1={targetY}
                x2={width - padRight}
                y2={targetY}
                stroke="#f59e0b"
                strokeWidth={2.2}
                strokeDasharray="8 3"
              />
              <rect
                x={width - padRight + 6}
                y={(targetLabelY ?? targetY) - 9}
                width={74}
                height={18}
                rx={6}
                fill="#fef3c7"
                stroke="#f59e0b"
                strokeWidth={1}
              />
              <text
                x={width - padRight + 43}
                y={targetLabelY ?? targetY}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={9.5}
                fontWeight={700}
                fill="#92400e"
              >
                Meta {formatAxisVal(indicator.targetValue)}
              </text>
            </g>
          )}

          {/* Linha de TENDÊNCIA (regressão nos últimos registros) */}
          {series.length >= 2 && (
            <line
              x1={xOf(trend.startIndex)}
              y1={trendStartY}
              x2={xOf(trend.endIndex)}
              y2={trendEndY}
              stroke={trendStyle.stroke}
              strokeWidth={2}
              strokeDasharray="3 3"
              strokeOpacity={0.85}
            />
          )}

          {/* Linha principal ligando as medições */}
          {series.length >= 2 && (
            <polyline
              points={linePoints}
              fill="none"
              stroke="#0088cc"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Pontos, rótulos de valor e eixo X */}
          {series.map((m, idx) => {
            const x = xOf(idx);
            const y = yOf(m.measuredValue);
            const ok = isOnTarget(indicator, m.measuredValue);
            const isHover = hoveredId === m.id;
            const pointColor =
              ok === true ? '#10b981' : ok === false ? '#f43f5e' : '#0088cc';

            return (
              <g
                key={m.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(m.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Halo no hover */}
                {isHover && (
                  <circle cx={x} cy={y} r={11} fill={pointColor} fillOpacity={0.2} />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={isHover ? 6 : 4.8}
                  fill="#ffffff"
                  stroke={pointColor}
                  strokeWidth={2.6}
                />
                {/* Valor acima do ponto */}
                <text
                  x={x}
                  y={Math.max(12, y - 11)}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  className="fill-slate-800 dark:fill-slate-100"
                >
                  {formatMetric(m.measuredValue, indicator.unit)}
                </text>
                {/* Rótulo do Período no eixo X */}
                <text
                  x={x}
                  y={padTop + plotH + 18}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={isHover ? 700 : 500}
                  className={
                    isHover
                      ? 'fill-indigo-600 dark:fill-indigo-300'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }
                >
                  {m.periodLabel.length > 10 ? `${m.periodLabel.slice(0, 9)}…` : m.periodLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Rodapé com Legenda + Detalhe Interativo do Ponto Selecionado */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Na meta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Fora da meta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-amber-500" />
            Meta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-indigo-600" />
            Média
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-4 h-0.5 border-t-2 border-dotted"
              style={{ borderColor: trendStyle.stroke }}
            />
            Tendência
          </span>
        </div>

        {hoveredItem && (
          <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
            <strong>{hoveredItem.periodLabel}:</strong>{' '}
            {formatMetric(hoveredItem.measuredValue, indicator.unit)}
            {average !== null && (
              <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                (vs Média:{' '}
                {hoveredItem.measuredValue - average >= 0 ? '+' : ''}
                {(hoveredItem.measuredValue - average).toFixed(2).replace(/\.?0+$/, '')}{' '}
                {indicator.unit})
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
