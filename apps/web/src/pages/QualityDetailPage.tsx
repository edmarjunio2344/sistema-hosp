import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  EyeOff,
  FileCheck2,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  DepartmentDto,
  NC_ACTION_STATUS_LABELS,
  NC_CLASSIFICATION_LABELS,
  NC_CLASSIFICATIONS,
  NC_RISK_LABELS,
  NC_RISK_LEVELS,
  NC_ROOT_CAUSE_METHOD_LABELS,
  NC_ROOT_CAUSE_METHODS,
  NC_STAGE_LABELS,
  NcActionStatus,
  NcClassification,
  NcRiskLevel,
  NcRootCauseMethod,
  QualityRecordDetailDto,
} from '@rdt/shared';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';
import { useAuth } from '../contexts/AuthContext';
import { SearchableUserSelect } from '../components/SearchableUserSelect';

interface DirectoryUser {
  id: string;
  name: string;
  role: string;
  departmentId: string | null;
}

interface ActionPlanDraft {
  whatAction: string;
  whyReason: string;
  whereLocation: string;
  howMethod: string;
  whoUserId: string;
  whenDueDate: string;
}

const WORKFLOW_STEPS = [
  { key: 'ABERTURA', label: '1. Abertura' },
  { key: 'TRIAGEM_QUALIDADE', label: '2. Triagem Qualidade' },
  { key: 'AGUARDANDO_ANALISE_SETOR', label: '3. Análise & 5W2H' },
  { key: 'AGUARDANDO_VALIDACAO_QUALIDADE', label: '4. Validação Qualidade' },
  { key: 'EM_EXECUCAO', label: '5. Execução & Evidências' },
  { key: 'VERIFICACAO_EFICACIA', label: '6. Eficácia & Encerramento' },
];

const STAGE_TO_STEP_INDEX: Record<string, number> = {
  TRIAGEM_QUALIDADE: 1,
  AGUARDANDO_ANALISE_SETOR: 2,
  DEVOLVIDA_AJUSTE: 2,
  AGUARDANDO_VALIDACAO_QUALIDADE: 3,
  EM_EXECUCAO: 4,
  VERIFICACAO_EFICACIA: 5,
  ENCERRADA: 6,
};

const ISHIKAWA_MS = [
  { key: 'metodo', label: 'Método (Processo)' },
  { key: 'maoDeObra', label: 'Mão de Obra (Pessoas)' },
  { key: 'material', label: 'Material / Insumos' },
  { key: 'maquina', label: 'Máquina / Sistema' },
  { key: 'meioAmbiente', label: 'Meio Ambiente' },
  { key: 'medida', label: 'Medida / Indicadores' },
];

export const QualityDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isReadOnlyEvolution = user?.role === 'FUNCIONARIO' || user?.role === 'AUDITOR';
  const [record, setRecord] = useState<QualityRecordDetailDto | null>(null);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [viewStep, setViewStep] = useState<number>(1);

  // Etapa 2: Triagem
  const [classification, setClassification] = useState<NcClassification>('NAO_CONFORMIDADE');
  const [riskLevel, setRiskLevel] = useState<NcRiskLevel>('MODERADO');
  const [immediateAction, setImmediateAction] = useState('');
  const [triageNotes, setTriageNotes] = useState('');
  const [targetDepartmentId, setTargetDepartmentId] = useState('');
  const [responsibleUserId, setResponsibleUserId] = useState('');
  const [responseDueDate, setResponseDueDate] = useState('');

  // Etapa 3: Causa Raiz & Plano 5W2H
  const [rootCauseMethod, setRootCauseMethod] = useState<NcRootCauseMethod>('CINCO_PORQUES');
  const [fiveWhys, setFiveWhys] = useState<string[]>(['', '', '', '', '']);
  const [ishikawa, setIshikawa] = useState<Record<string, string>>({});
  const [rootCauseSummary, setRootCauseSummary] = useState('');
  const [actionPlans, setActionPlans] = useState<ActionPlanDraft[]>([
    {
      whatAction: '',
      whyReason: '',
      whereLocation: '',
      howMethod: '',
      whoUserId: '',
      whenDueDate: '',
    },
  ]);

  // Etapa 4: Validação
  const [validationNotes, setValidationNotes] = useState('');
  const [effectivenessDays, setEffectivenessDays] = useState(30);

  // Etapa 5: Execução
  const [executionNotes, setExecutionNotes] = useState('');

  // Etapa 6: Eficácia
  const [effectivenessNotes, setEffectivenessNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [det, depts, dir] = await Promise.all([
        apiFetch<QualityRecordDetailDto>(`/quality/${id}`),
        apiFetch<DepartmentDto[]>('/catalog/departments'),
        apiFetch<DirectoryUser[]>('/users/directory'),
      ]);
      setRecord(det);
      setDepartments(depts);
      setDirectory(dir);

      if (det.classification) setClassification(det.classification);
      if (det.riskLevel) setRiskLevel(det.riskLevel);
      if (det.immediateAction) setImmediateAction(det.immediateAction);
      if (det.triageNotes) setTriageNotes(det.triageNotes);
      if (det.targetDepartmentId) setTargetDepartmentId(det.targetDepartmentId);
      else if (depts[0]) setTargetDepartmentId(depts[0].id);
      if (det.responsibleUserId) setResponsibleUserId(det.responsibleUserId);
      if (det.responseDueDate) setResponseDueDate(det.responseDueDate.slice(0, 10));

      if (det.rootCauseMethod) setRootCauseMethod(det.rootCauseMethod);
      if (det.rootCauseData?.whys && Array.isArray(det.rootCauseData.whys)) {
        setFiveWhys(det.rootCauseData.whys);
      }
      if (det.rootCauseData?.ishikawa) {
        setIshikawa(det.rootCauseData.ishikawa);
      }
      if (det.rootCauseSummary) setRootCauseSummary(det.rootCauseSummary);
      if (det.actionPlans.length > 0) {
        setActionPlans(
          det.actionPlans.map((ap) => ({
            whatAction: ap.whatAction,
            whyReason: ap.whyReason || '',
            whereLocation: ap.whereLocation || '',
            howMethod: ap.howMethod || '',
            whoUserId: ap.whoUserId || '',
            whenDueDate: ap.whenDueDate ? ap.whenDueDate.slice(0, 10) : '',
          })),
        );
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar registro.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (record) {
      const idx = STAGE_TO_STEP_INDEX[record.stage] ?? 1;
      setViewStep(record.stage === 'ENCERRADA' ? 5 : idx);
    }
  }, [record?.id, record?.stage]);

  const handleTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/triage`, {
        method: 'POST',
        body: JSON.stringify({
          classification,
          riskLevel,
          immediateAction,
          triageNotes,
          targetDepartmentId,
          responsibleUserId: responsibleUserId || null,
          responseDueDate: responseDueDate ? new Date(`${responseDueDate}T18:00:00`).toISOString() : null,
        }),
      });
      setRecord(updated);
      setSuccess('Triagem registrada e RNC encaminhada para o setor responsável.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const rootCauseData =
        rootCauseMethod === 'CINCO_PORQUES'
          ? { whys: fiveWhys.filter((w) => w.trim()) }
          : rootCauseMethod === 'ISHIKAWA'
            ? { ishikawa }
            : {};

      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/analysis`, {
        method: 'POST',
        body: JSON.stringify({
          rootCauseMethod,
          rootCauseData,
          rootCauseSummary,
          actionPlans: actionPlans
            .filter((a) => a.whatAction.trim())
            .map((a) => ({
              whatAction: a.whatAction,
              whyReason: a.whyReason,
              whereLocation: a.whereLocation,
              howMethod: a.howMethod,
              whoUserId: a.whoUserId || null,
              whenDueDate: a.whenDueDate ? new Date(`${a.whenDueDate}T18:00:00`).toISOString() : null,
            })),
        }),
      });
      setRecord(updated);
      setSuccess('Análise de causa raiz e plano 5W2H enviados para validação da Qualidade.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (decision: 'APROVAR' | 'DEVOLVER') => {
    if (!id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ decision, validationNotes, effectivenessDays }),
      });
      setRecord(updated);
      setSuccess(
        decision === 'APROVAR'
          ? 'Plano de ação aprovado! A RNC entrou em execução.'
          : 'RNC devolvida ao setor para complementação.',
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAction = async (actionId: string, status: NcActionStatus) => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/actions/${actionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setRecord(updated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadEvidence = async (
    file: File,
    stage: 'ABERTURA' | 'CONTENCAO' | 'EXECUCAO' | 'EFICACIA',
  ) => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('stage', stage);
      await apiFetch(`/quality/${id}/evidences`, { method: 'POST', body: fd });
      setSuccess(`Evidência "${file.name}" anexada!`);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteExecution = async () => {
    if (!id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/complete-execution`, {
        method: 'POST',
        body: JSON.stringify({ executionNotes, effectivenessDays }),
      });
      setRecord(updated);
      setSuccess('Execução concluída! RNC enviada para verificação de eficácia pela Qualidade.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEffectiveness = async (result: 'EFICAZ' | 'INEFICAZ') => {
    if (!id) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiFetch<QualityRecordDetailDto>(`/quality/${id}/verify-effectiveness`, {
        method: 'POST',
        body: JSON.stringify({ result, effectivenessNotes }),
      });
      setRecord(updated);
      setSuccess(
        result === 'EFICAZ'
          ? 'RNC encerrada formalmente com eficácia comprovada!'
          : 'RNC reaberta e devolvida ao setor para nova análise de causa e plano de ação.',
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500">Carregando RNC...</div>;
  }

  if (!record) {
    return (
      <div className="p-8 text-center space-y-2">
        <div className="text-sm font-semibold text-rose-600">{error || 'Registro não encontrado.'}</div>
        <Link to="/quality" className="text-xs text-indigo-600 hover:underline">
          ← Voltar para Qualidade
        </Link>
      </div>
    );
  }

  const currentStepIdx = STAGE_TO_STEP_INDEX[record.stage] ?? 1;

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/quality"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para Qualidade (RNC)
        </Link>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono font-bold text-indigo-600">{record.code}</span>
          {record.isAnonymous && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
              <EyeOff className="w-3 h-3" />
              Relato Anônimo
            </span>
          )}
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
            {NC_STAGE_LABELS[record.stage]}
          </span>
        </div>
      </div>

      {/* Stepper das 6 etapas (clicável para conferir etapas anteriores) */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        {WORKFLOW_STEPS.map((st, idx) => {
          const done = currentStepIdx > idx || record.stage === 'ENCERRADA';
          const active = currentStepIdx === idx && record.stage !== 'ENCERRADA';
          const reachable = done || active;
          const isSelected = viewStep === idx;
          return (
            <button
              key={st.key}
              type="button"
              disabled={!reachable}
              onClick={() => reachable && setViewStep(idx)}
              title={reachable ? `Conferir ${st.label}` : 'Etapa ainda não alcançada'}
              className={`p-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 text-left transition-all ${
                done
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:border-emerald-500'
                  : active
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 text-indigo-700 dark:text-indigo-200'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 opacity-60 cursor-not-allowed'
              } ${isSelected ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950' : ''}`}
            >
              {done ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <Clock className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{st.label}</span>
            </button>
          );
        })}
      </div>

      {viewStep !== currentStepIdx && record.stage !== 'ENCERRADA' && (
        <div className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            Visualizando etapa concluída: <strong>{WORKFLOW_STEPS[viewStep]?.label}</strong>
          </span>
          <button
            type="button"
            onClick={() => setViewStep(currentStepIdx)}
            className="text-indigo-600 hover:underline font-semibold"
          >
            Ir para etapa atual ({WORKFLOW_STEPS[currentStepIdx]?.label}) →
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 text-xs text-emerald-800 dark:text-emerald-200">
          {success}
        </div>
      )}

      {user?.role === 'FUNCIONARIO' && (
        <div className="px-4 py-2.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-xs text-sky-900 dark:text-sky-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>
            <strong>Acompanhamento de evolução (Colaborador):</strong> você pode visualizar todas as etapas e registros realizados pela Qualidade e pelos setores responsáveis. As análises e execuções são preenchidas pelos gestores e pela Qualidade.
          </span>
        </div>
      )}

      {/* Resumo da Abertura */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h1 className="text-base font-bold">{record.title}</h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
          {record.description}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
          <div>
            <span className="text-slate-400 block">Notificador</span>
            <span className="font-semibold">
              {record.isAnonymous ? 'Anônimo (Cultura Justa)' : record.reporterName || 'Colaborador'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Local / Origem</span>
            <span className="font-semibold">{record.occurrenceLocation || 'Não informado'}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Classificação & Risco</span>
            <span className="font-semibold">
              {record.classification ? NC_CLASSIFICATION_LABELS[record.classification] : 'Em triagem'}
              {record.riskLevel ? ` • ${NC_RISK_LABELS[record.riskLevel]}` : ''}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Setor / Responsável</span>
            <span className="font-semibold">
              {record.targetDepartmentName || 'Qualidade'}
              {record.responsibleUserName ? ` • ${record.responsibleUserName}` : ''}
            </span>
          </div>
        </div>
        {record.immediateAction && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
            <span className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Ação Imediata (Contenção):
            </span>
            <p className="mt-1 text-amber-900 dark:text-amber-100">{record.immediateAction}</p>
          </div>
        )}
      </div>

      {/* VISUALIZAÇÃO DE ETAPA CONCLUÍDA / ANTERIOR */}
      {(viewStep !== currentStepIdx || record.stage === 'ENCERRADA') && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
            Conferência — {WORKFLOW_STEPS[viewStep]?.label}
          </h2>

          {viewStep === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400 block">Aberto por</span>
                <span className="font-semibold">
                  {record.isAnonymous ? 'Colaborador Anônimo' : record.reporterName || 'Colaborador'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Data do Registro</span>
                <span className="font-semibold">{formatDateTimeBr(record.createdAt)}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Local da Ocorrência</span>
                <span className="font-semibold">{record.occurrenceLocation || 'Não informado'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Data da Ocorrência</span>
                <span className="font-semibold">
                  {record.occurrenceDate ? formatDateTimeBr(record.occurrenceDate) : 'Não informada'}
                </span>
              </div>
            </div>
          )}

          {viewStep === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-slate-400 block">Classificação</span>
                <span className="font-semibold">
                  {record.classification ? NC_CLASSIFICATION_LABELS[record.classification] : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Nível de Risco</span>
                <span className="font-semibold">
                  {record.riskLevel ? NC_RISK_LABELS[record.riskLevel] : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Setor / Responsável</span>
                <span className="font-semibold">
                  {record.targetDepartmentName || '—'}
                  {record.responsibleUserName ? ` • ${record.responsibleUserName}` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Prazo para Retorno</span>
                <span className="font-semibold">
                  {record.responseDueDate ? formatDateBr(record.responseDueDate) : 'Não definido'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Triado por</span>
                <span className="font-semibold">
                  {record.triagedByName || 'Qualidade'}
                  {record.triagedAt ? ` em ${formatDateTimeBr(record.triagedAt)}` : ''}
                </span>
              </div>
              {record.triageNotes && (
                <div className="sm:col-span-3">
                  <span className="text-slate-400 block">Observações da Triagem</span>
                  <span>{record.triageNotes}</span>
                </div>
              )}
            </div>
          )}

          {viewStep === 2 && (
            <div className="space-y-3">
              <div>
                <span className="text-slate-400 block">Método de Causa Raiz</span>
                <span className="font-semibold">
                  {record.rootCauseMethod
                    ? NC_ROOT_CAUSE_METHOD_LABELS[record.rootCauseMethod]
                    : '—'}
                </span>
              </div>
              {record.rootCauseMethod === 'CINCO_PORQUES' &&
                Array.isArray(record.rootCauseData?.whys) && (
                  <div className="space-y-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                    {record.rootCauseData.whys.map((w: string, i: number) => (
                      <div key={i}>
                        <strong>{i + 1}º Por quê:</strong> {w}
                      </div>
                    ))}
                  </div>
                )}
              {record.rootCauseMethod === 'ISHIKAWA' && record.rootCauseData?.ishikawa && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                  {ISHIKAWA_MS.map((m) =>
                    record.rootCauseData.ishikawa[m.key] ? (
                      <div key={m.key}>
                        <strong>{m.label}:</strong> {record.rootCauseData.ishikawa[m.key]}
                      </div>
                    ) : null,
                  )}
                </div>
              )}
              {record.rootCauseSummary && (
                <div>
                  <span className="text-slate-400 block">Conclusão da Causa Raiz</span>
                  <span className="font-medium">{record.rootCauseSummary}</span>
                </div>
              )}
            </div>
          )}

          {viewStep === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-slate-400 block">Validado por</span>
                <span className="font-semibold">
                  {record.validatedByName || 'Qualidade'}
                  {record.validatedAt ? ` em ${formatDateTimeBr(record.validatedAt)}` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Prazo de Eficácia</span>
                <span className="font-semibold">
                  {record.effectivenessDueDate ? formatDateBr(record.effectivenessDueDate) : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Parecer da Qualidade</span>
                <span>{record.validationNotes || 'Plano aprovado.'}</span>
              </div>
            </div>
          )}

          {viewStep === 4 && (
            <div className="space-y-2">
              <div>
                <span className="text-slate-400 block">Conclusão da Execução</span>
                <span className="font-semibold">
                  {record.executionCompletedAt
                    ? formatDateTimeBr(record.executionCompletedAt)
                    : 'Em execução'}
                </span>
              </div>
              {record.executionNotes && (
                <div>
                  <span className="text-slate-400 block">Resumo da Execução</span>
                  <span>{record.executionNotes}</span>
                </div>
              )}
            </div>
          )}

          {viewStep === 5 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-slate-400 block">Resultado</span>
                <span className="font-semibold">
                  {record.effectivenessResult === 'EFICAZ'
                    ? 'Eficaz (Encerrada)'
                    : record.effectivenessResult === 'INEFICAZ'
                      ? 'Ineficaz (Reaberta)'
                      : 'Aguardando verificação'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Verificado por</span>
                <span className="font-semibold">
                  {record.effectivenessCheckedByName || '—'}
                  {record.effectivenessCheckedAt
                    ? ` em ${formatDateTimeBr(record.effectivenessCheckedAt)}`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Parecer de Eficácia</span>
                <span>{record.effectivenessNotes || '—'}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ETAPA 2: TRIAGEM DA QUALIDADE */}
      {record.stage === 'TRIAGEM_QUALIDADE' && viewStep === 1 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-indigo-600" />
            Etapa 2 — Triagem pela Qualidade & Encaminhamento
          </h2>
          {!record.isQualityMember ? (
            <p className="text-xs text-slate-500">
              Aguardando avaliação inicial do Setor de Qualidade.
            </p>
          ) : (
            <form onSubmit={handleTriage} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Classificação *</label>
                  <select
                    value={classification}
                    onChange={(e) => setClassification(e.target.value as NcClassification)}
                    className="w-full px-3 py-2 input-clean"
                  >
                    {NC_CLASSIFICATIONS.map((c) => (
                      <option key={c} value={c}>
                        {NC_CLASSIFICATION_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Nível de Risco / Criticidade *</label>
                  <select
                    value={riskLevel}
                    onChange={(e) => setRiskLevel(e.target.value as NcRiskLevel)}
                    className="w-full px-3 py-2 input-clean"
                  >
                    {NC_RISK_LEVELS.map((r) => (
                      <option key={r} value={r}>
                        {NC_RISK_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Ação Imediata / Contenção (opcional)</label>
                <textarea
                  rows={2}
                  value={immediateAction}
                  onChange={(e) => setImmediateAction(e.target.value)}
                  placeholder="Se houver risco ao paciente ou à operação, registre a medida imediata adotada..."
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Encaminhar para Setor *</label>
                  <select
                    required
                    value={targetDepartmentId}
                    onChange={(e) => setTargetDepartmentId(e.target.value)}
                    className="w-full px-3 py-2 input-clean"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Responsável pela Análise</label>
                  <SearchableUserSelect
                    users={directory}
                    value={responsibleUserId}
                    onChange={setResponsibleUserId}
                    emptyLabel="Definido pelo Gestor do Setor"
                    placeholder="Pesquisar responsável..."
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Prazo para Retorno</label>
                  <input
                    type="date"
                    value={responseDueDate}
                    onChange={(e) => setResponseDueDate(e.target.value)}
                    className="w-full px-3 py-2 input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Observações da Triagem</label>
                <input
                  value={triageNotes}
                  onChange={(e) => setTriageNotes(e.target.value)}
                  placeholder="Orientações adicionais para o setor..."
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                {busy ? 'Encaminhando...' : 'Concluir Triagem e Encaminhar ao Setor'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ETAPA 3: ANÁLISE DE CAUSA RAIZ + PLANO DE AÇÃO 5W2H */}
      {(record.stage === 'AGUARDANDO_ANALISE_SETOR' || record.stage === 'DEVOLVIDA_AJUSTE') && viewStep === 2 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900 space-y-4">
          <h2 className="text-sm font-bold">
            Etapa 3 — Análise de Causa Raiz & Plano de Ação (5W2H)
          </h2>
          {record.stage === 'DEVOLVIDA_AJUSTE' && record.validationNotes && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 text-xs text-rose-800 dark:text-rose-200">
              <strong>Devolvida pela Qualidade para ajuste:</strong> {record.validationNotes}
            </div>
          )}
          {isReadOnlyEvolution ? (
            <div className="space-y-3 text-xs">
              <p className="text-slate-500 dark:text-slate-400">
                Aguardando preenchimento da análise de causa raiz e plano de ação (5W2H) pelo setor responsável.
              </p>
              {record.rootCauseSummary && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    Último registro de causa raiz ({record.rootCauseMethod ? NC_ROOT_CAUSE_METHOD_LABELS[record.rootCauseMethod] : 'Análise'}):
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{record.rootCauseSummary}</p>
                </div>
              )}
              {record.actionPlans.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    Ações registradas ({record.actionPlans.length}):
                  </div>
                  {record.actionPlans.map((ap, idx) => (
                    <div
                      key={ap.id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50"
                    >
                      <div className="font-semibold">
                        {idx + 1}. {ap.whatAction}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ap.whoName ? `Quem: ${ap.whoName} • ` : ''}
                        {ap.whenDueDate ? `Prazo: ${formatDateBr(ap.whenDueDate)} • ` : ''}
                        Status: {NC_ACTION_STATUS_LABELS[ap.status]}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <form onSubmit={handleSubmitAnalysis} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold mb-1.5">Método de Análise de Causa Raiz</label>
              <div className="flex flex-wrap gap-2">
                {NC_ROOT_CAUSE_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRootCauseMethod(m)}
                    className={`px-3 py-1.5 rounded-lg border font-medium ${
                      rootCauseMethod === m
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {NC_ROOT_CAUSE_METHOD_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            {rootCauseMethod === 'CINCO_PORQUES' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                {fiveWhys.map((w, idx) => (
                  <div key={idx}>
                    <label className="block text-[11px] font-medium mb-1">
                      {idx + 1}º Por quê?
                    </label>
                    <input
                      value={w}
                      onChange={(e) =>
                        setFiveWhys((prev) => prev.map((val, i) => (i === idx ? e.target.value : val)))
                      }
                      placeholder={`Motivo ${idx + 1}...`}
                      className="w-full px-2.5 py-1.5 input-clean"
                    />
                  </div>
                ))}
              </div>
            )}

            {rootCauseMethod === 'ISHIKAWA' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                {ISHIKAWA_MS.map((m) => (
                  <div key={m.key}>
                    <label className="block text-[11px] font-medium mb-1">{m.label}</label>
                    <input
                      value={ishikawa[m.key] || ''}
                      onChange={(e) =>
                        setIshikawa((prev) => ({ ...prev, [m.key]: e.target.value }))
                      }
                      placeholder="Fatores identificados..."
                      className="w-full px-2.5 py-1.5 input-clean"
                    />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block font-semibold mb-1">Conclusão da Causa Raiz *</label>
              <textarea
                required
                rows={2}
                value={rootCauseSummary}
                onChange={(e) => setRootCauseSummary(e.target.value)}
                placeholder="Descreva a causa raiz real identificada para eliminar a recorrência..."
                className="w-full px-3 py-2 input-clean"
              />
            </div>

            {/* Plano de Ação 5W2H */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Plano de Ação Corretiva (5W2H) *</label>
                <button
                  type="button"
                  onClick={() =>
                    setActionPlans((prev) => [
                      ...prev,
                      {
                        whatAction: '',
                        whyReason: '',
                        whereLocation: '',
                        howMethod: '',
                        whoUserId: '',
                        whenDueDate: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar Ação
                </button>
              </div>

              {actionPlans.map((ap, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[11px] text-indigo-600">
                      Ação #{idx + 1}
                    </span>
                    {actionPlans.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActionPlans((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-rose-600 hover:underline inline-flex items-center gap-1 text-[11px]"
                      >
                        <Trash2 className="w-3 h-3" /> Remover
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      value={ap.whatAction}
                      onChange={(e) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, whatAction: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="O quê será feito? (What) *"
                      className="px-2.5 py-1.5 input-clean"
                    />
                    <input
                      value={ap.howMethod}
                      onChange={(e) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, howMethod: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Como será feito? (How)"
                      className="px-2.5 py-1.5 input-clean"
                    />
                    <input
                      value={ap.whyReason}
                      onChange={(e) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, whyReason: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Por quê? (Why)"
                      className="px-2.5 py-1.5 input-clean"
                    />
                    <input
                      value={ap.whereLocation}
                      onChange={(e) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, whereLocation: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Onde? (Where)"
                      className="px-2.5 py-1.5 input-clean"
                    />
                    <SearchableUserSelect
                      users={directory}
                      value={ap.whoUserId}
                      onChange={(val) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, whoUserId: val } : item,
                          ),
                        )
                      }
                      emptyLabel="Quem executará? (Who)"
                      placeholder="Pesquisar executor..."
                    />
                    <input
                      type="date"
                      value={ap.whenDueDate}
                      onChange={(e) =>
                        setActionPlans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, whenDueDate: e.target.value } : item,
                          ),
                        )
                      }
                      className="px-2.5 py-1.5 input-clean"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {busy ? 'Enviando...' : 'Enviar Análise & Plano 5W2H para Qualidade'}
            </button>
          </form>
          )}
        </div>
      )}

      {/* EXIBIÇÃO DA CAUSA RAIZ & 5W2H NAS ETAPAS SEGUINTES */}
      {record.rootCauseSummary &&
        record.stage !== 'AGUARDANDO_ANALISE_SETOR' &&
        record.stage !== 'DEVOLVIDA_AJUSTE' && (
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold">
              Causa Raiz ({record.rootCauseMethod ? NC_ROOT_CAUSE_METHOD_LABELS[record.rootCauseMethod] : ''}) & Plano 5W2H
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{record.rootCauseSummary}</p>

            <div className="space-y-2">
              {record.actionPlans.map((ap, idx) => (
                <div
                  key={ap.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      {idx + 1}. {ap.whatAction}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {ap.howMethod ? `Como: ${ap.howMethod} • ` : ''}
                      {ap.whoName ? `Quem: ${ap.whoName} • ` : ''}
                      {ap.whenDueDate ? `Prazo: ${formatDateBr(ap.whenDueDate)}` : ''}
                    </div>
                  </div>
                  {record.stage === 'EM_EXECUCAO' && !isReadOnlyEvolution ? (
                    <select
                      value={ap.status}
                      disabled={busy}
                      onChange={(e) => handleToggleAction(ap.id, e.target.value as NcActionStatus)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold"
                    >
                      <option value="PENDENTE">Pendente</option>
                      <option value="EM_ANDAMENTO">Em Andamento</option>
                      <option value="CONCLUIDA">Concluída</option>
                    </select>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                      {NC_ACTION_STATUS_LABELS[ap.status]}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      {/* ETAPA 4: VALIDAÇÃO DA QUALIDADE */}
      {record.stage === 'AGUARDANDO_VALIDACAO_QUALIDADE' && viewStep === 3 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900 space-y-3 text-xs">
          <h2 className="text-sm font-bold">Etapa 4 — Validação da Qualidade</h2>
          {!record.isQualityMember ? (
            <p className="text-slate-500">Aguardando validação do plano de ação pela Qualidade.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">
                    Parecer da Qualidade (obrigatório caso devolva)
                  </label>
                  <input
                    value={validationNotes}
                    onChange={(e) => setValidationNotes(e.target.value)}
                    placeholder="Comentário de aprovação ou orientações para ajuste..."
                    className="w-full px-3 py-2 input-clean"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Prazo p/ Verificar Eficácia</label>
                  <select
                    value={effectivenessDays}
                    onChange={(e) => setEffectivenessDays(Number(e.target.value))}
                    className="w-full px-3 py-2 input-clean"
                  >
                    <option value={30}>30 dias</option>
                    <option value={60}>60 dias</option>
                    <option value={90}>90 dias</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleValidate('APROVAR')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Aprovar Plano & Liberar Execução
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleValidate('DEVOLVER')}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Devolver para Ajuste
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ETAPA 5: EXECUÇÃO E EVIDÊNCIAS */}
      {record.stage === 'EM_EXECUCAO' && viewStep === 4 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-900 space-y-3 text-xs">
          <h2 className="text-sm font-bold">Etapa 5 — Execução & Evidências de Conclusão</h2>
          {isReadOnlyEvolution ? (
            <div className="space-y-2 text-slate-500 dark:text-slate-400">
              <p>
                Plano de ação em execução pelo setor responsável. Acompanhe o andamento das ações, as evidências anexadas e a linha do tempo abaixo.
              </p>
              {record.executionNotes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                  <strong>Resumo da execução:</strong> {record.executionNotes}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-2 rounded-xl border border-dashed border-indigo-400 text-indigo-700 dark:text-indigo-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/30">
                  <Paperclip className="w-3.5 h-3.5" />
                  Anexar Evidência de Execução (foto, ata, POP)
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadEvidence(file, 'EXECUCAO');
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <div>
                <label className="block font-medium mb-1">Resumo da Execução</label>
                <textarea
                  rows={2}
                  value={executionNotes}
                  onChange={(e) => setExecutionNotes(e.target.value)}
                  placeholder="Descreva o que foi executado e as evidências anexadas..."
                  className="w-full px-3 py-2 input-clean"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleCompleteExecution}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                Concluir Execução & Enviar para Verificação de Eficácia
              </button>
            </>
          )}
        </div>
      )}

      {/* ETAPA 6: VERIFICAÇÃO DE EFICÁCIA */}
      {record.stage === 'VERIFICACAO_EFICACIA' && viewStep === 5 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-900 space-y-3 text-xs">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-teal-600" />
            Etapa 6 — Verificação de Eficácia pela Qualidade
          </h2>
          {record.effectivenessDueDate && (
            <div className="text-slate-500">
              Verificação prevista para: <strong>{formatDateBr(record.effectivenessDueDate)}</strong>
            </div>
          )}
          {!record.isQualityMember ? (
            <p className="text-slate-500">Aguardando verificação de eficácia pelo Setor de Qualidade.</p>
          ) : (
            <>
              <textarea
                rows={2}
                value={effectivenessNotes}
                onChange={(e) => setEffectivenessNotes(e.target.value)}
                placeholder="Descreva a verificação realizada e se o problema deixou de ocorrer..."
                className="w-full px-3 py-2 input-clean"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyEffectiveness('EFICAZ')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Eficaz — Encerrar Formalmente
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyEffectiveness('INEFICAZ')}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ineficaz — Reabrir para Nova Análise
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* EVIDÊNCIAS E HISTÓRICO */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Evidências Anexadas ({record.evidences.length})
          </h3>
          {record.evidences.length === 0 ? (
            <div className="text-xs text-slate-400">Nenhuma evidência anexada ainda.</div>
          ) : (
            record.evidences.map((ev) => (
              <a
                key={ev.id}
                href={`/api/v1/quality/evidences/${ev.id}/download`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-xs"
              >
                <span className="truncate font-medium">{ev.originalName}</span>
                <span className="text-[10px] text-slate-500 shrink-0 ml-2">{ev.stage}</span>
              </a>
            ))
          )}
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <h3 className="text-xs font-bold uppercase text-slate-500">
            Linha do Tempo ({record.timeline.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {record.timeline.map((t) => (
              <div
                key={t.id}
                className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 text-[11px] space-y-0.5"
              >
                <div className="flex justify-between font-semibold">
                  <span>{t.actorLabel}</span>
                  <span className="text-slate-400">{formatDateTimeBr(t.createdAt)}</span>
                </div>
                {t.notes && <div className="text-slate-600 dark:text-slate-300">{t.notes}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
