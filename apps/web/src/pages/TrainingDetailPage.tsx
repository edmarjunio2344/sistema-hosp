import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  GitBranch,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import {
  ImageHighlightAnnotation,
  TRAINING_LEVEL_LABELS,
  TRAINING_STATUS_LABELS,
  TrainingAcknowledgmentDto,
  TrainingDetailDto,
  TrainingVersionStatus,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateTimeBr } from '../lib/format';
import { ImageAnnotator } from '../components/ImageAnnotator';
import { RichTextEditor } from '../components/RichTextEditor';

interface EditableStep {
  title: string;
  contentHtml: string;
  alertBoxText: string;
  alertSeverity: 'INFO' | 'ATENCAO' | 'CRITICO';
  videoUrl: string;
  imageAttachmentId: string | null;
  imageHighlights: ImageHighlightAnnotation[];
}

interface EditableQuestion {
  questionText: string;
  options: string[];
  correctOptionIndex: number;
}

export const TrainingDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, canMutate } = useAuth();
  const canAuthor = user?.role === 'ADMIN' || user?.role === 'GESTOR';
  const canSeeCompliance =
    user?.role === 'ADMIN' || user?.role === 'GESTOR' || user?.role === 'AUDITOR';

  const [detail, setDetail] = useState<TrainingDetailDto | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | undefined>();
  const [acks, setAcks] = useState<TrainingAcknowledgmentDto[]>([]);
  const [tab, setTab] = useState<'CONTENT' | 'COMPLIANCE'>('CONTENT');
  const [editMode, setEditMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Estado de edição do rascunho
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftChangelog, setDraftChangelog] = useState('');
  const [draftQuizRequired, setDraftQuizRequired] = useState(false);
  const [draftMinScore, setDraftMinScore] = useState(70);
  const [draftSteps, setDraftSteps] = useState<EditableStep[]>([]);
  const [draftQuiz, setDraftQuiz] = useState<EditableQuestion[]>([]);

  // Estado de confirmação de leitura + quiz
  const [confirmedRead, setConfirmedRead] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  const load = useCallback(
    async (verId?: string) => {
      if (!id) return;
      setError(null);
      try {
        const qs = verId ? `?versionId=${verId}` : '';
        const d = await apiFetch<TrainingDetailDto>(`/trainings/${id}${qs}`);
        setDetail(d);
        setSelectedVersionId(d.activeVersion.id);

        setDraftTitle(d.activeVersion.title);
        setDraftSummary(d.activeVersion.summary);
        setDraftChangelog(d.activeVersion.changelog);
        setDraftQuizRequired(d.activeVersion.quizRequired);
        setDraftMinScore(d.activeVersion.minQuizScore);
        setDraftSteps(
          (d.activeVersion.steps || []).map((s) => ({
            title: s.title,
            contentHtml: s.contentHtml,
            alertBoxText: s.alertBoxText || '',
            alertSeverity: s.alertSeverity || 'ATENCAO',
            videoUrl: s.videoUrl || '',
            imageAttachmentId: s.imageAttachmentId,
            imageHighlights: s.imageHighlights || [],
          })),
        );
        setDraftQuiz(
          (d.activeVersion.quizQuestions || []).map((q) => ({
            questionText: q.questionText,
            options: q.options.length >= 2 ? q.options : ['', ''],
            correctOptionIndex: q.correctOptionIndex ?? 0,
          })),
        );

        if (canSeeCompliance) {
          const list = await apiFetch<TrainingAcknowledgmentDto[]>(
            `/trainings/${id}/acknowledgments`,
          );
          setAcks(list);
        }
      } catch (err: any) {
        setError(err.message);
      }
    },
    [id, canSeeCompliance],
  );

  useEffect(() => {
    load(selectedVersionId);
  }, [id]);

  const handleSaveDraft = async () => {
    if (!detail) return;
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/trainings/${detail.id}/versions/${detail.activeVersion.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: draftTitle,
          summary: draftSummary,
          changelog: draftChangelog,
          quizRequired: draftQuizRequired,
          minQuizScore: draftMinScore,
          steps: draftSteps,
          quizQuestions: draftQuiz.filter((q) => q.questionText.trim()),
        }),
      });
      setEditMode(false);
      setMsg('Rascunho salvo com sucesso.');
      await load(detail.activeVersion.id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUploadStepImage = async (stepIndex: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const uploaded = await apiFetch<{ id: string }>('/attachments/upload', {
      method: 'POST',
      body: fd,
    });
    setDraftSteps((prev) =>
      prev.map((st, idx) =>
        idx === stepIndex
          ? { ...st, imageAttachmentId: uploaded.id, imageHighlights: [] }
          : st,
      ),
    );
  };

  const handleStatusChange = async (status: TrainingVersionStatus) => {
    if (!detail) return;
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/trainings/${detail.id}/versions/${detail.activeVersion.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setEditMode(false);
      setMsg(`Versão v${detail.activeVersion.versionNumber} movida para ${TRAINING_STATUS_LABELS[status]}.`);
      await load(detail.activeVersion.id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateNewVersion = async () => {
    if (!detail) return;
    const changelog = window.prompt(
      'Descreva o motivo/resumo das alterações da nova versão:',
      'Atualização de procedimento',
    );
    if (!changelog) return;
    const updated = await apiFetch<TrainingDetailDto>(`/trainings/${detail.id}/versions`, {
      method: 'POST',
      body: JSON.stringify({ changelog }),
    });
    setDetail(updated);
    setSelectedVersionId(updated.activeVersion.id);
    setEditMode(true);
    await load(updated.activeVersion.id);
  };

  const handleAcknowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    setMsg(null);
    try {
      const qs = detail.activeVersion.quizQuestions || [];
      const answersArray = qs.map((_, i) => quizAnswers[i] ?? -1);
      await apiFetch(
        `/trainings/${detail.id}/versions/${detail.activeVersion.id}/acknowledge`,
        {
          method: 'POST',
          body: JSON.stringify({
            confirmedRead,
            quizAnswers: qs.length > 0 ? answersArray : undefined,
          }),
        },
      );
      setMsg('Confirmação "Li e entendi" registrada com comprovante criptográfico!');
      await load(detail.activeVersion.id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!detail) {
    return <div className="py-10 text-center text-xs text-slate-500">Carregando...</div>;
  }

  const ver = detail.activeVersion;
  const isDraftEditable =
    canAuthor && (ver.status === 'RASCUNHO' || ver.status === 'EM_REVISAO');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/trainings"
          className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-indigo-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Treinamentos
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Histórico de Versões */}
          <select
            value={ver.id}
            onChange={(e) => {
              setEditMode(false);
              load(e.target.value);
            }}
            aria-label="Selecionar versão"
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
          >
            {detail.versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.versionNumber} — {TRAINING_STATUS_LABELS[v.status]}
                {v.id === detail.currentPublishedVersionId ? ' (Vigente)' : ''}
              </option>
            ))}
          </select>

          {isDraftEditable && !editMode && (
            <button
              type="button"
              onClick={() => setEditMode(true)}
              className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Editar Passos / Prints
            </button>
          )}
          {isDraftEditable && ver.status === 'RASCUNHO' && (
            <button
              type="button"
              onClick={() => handleStatusChange('EM_REVISAO')}
              className="px-3 py-1.5 text-xs rounded-lg border border-amber-400 text-amber-700 dark:text-amber-300 font-medium"
            >
              Enviar para Revisão
            </button>
          )}
          {isDraftEditable && (
            <button
              type="button"
              onClick={() => handleStatusChange('PUBLICADO')}
              className="px-3 py-1.5 text-xs rounded-lg bg-emerald-600 text-white font-semibold"
            >
              Publicar Versão
            </button>
          )}
          {canAuthor && ver.status === 'PUBLICADO' && (
            <>
              <button
                type="button"
                onClick={handleCreateNewVersion}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-semibold"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Nova Versão (v{detail.latestVersionNumber + 1})
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange('OBSOLETO')}
                className="px-3 py-1.5 text-xs rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300"
              >
                Marcar Obsoleto
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 text-xs text-emerald-800 dark:text-emerald-200">
          {msg}
        </div>
      )}

      {/* Cabeçalho do Treinamento */}
      <div className="surface-card p-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-bold text-indigo-600">{detail.code}</span>
          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 font-semibold">
            Versão {ver.versionNumber} • {TRAINING_STATUS_LABELS[ver.status]}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
            {TRAINING_LEVEL_LABELS[detail.level]}
          </span>
          <span className="text-slate-500">
            {detail.systemName || 'Geral'} • {detail.processName}
          </span>
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white break-words [overflow-wrap:anywhere]">
          {ver.title}
        </h1>
        {ver.summary && (
          <p className="text-xs text-slate-600 dark:text-slate-300 break-words [overflow-wrap:anywhere]">
            {ver.summary}
          </p>
        )}
        <div className="text-[11px] text-slate-400">
          Autor: {ver.authorName}
          {ver.publishedAt && ` • Publicado em ${formatDateTimeBr(ver.publishedAt)}`}
          {ver.changelog && ` • Nota da versão: "${ver.changelog}"`}
        </div>
      </div>

      {/* Abas */}
      {canSeeCompliance && (
        <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => setTab('CONTENT')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'CONTENT'
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
            }`}
          >
            Passo a Passo & Quiz
          </button>
          <button
            type="button"
            onClick={() => setTab('COMPLIANCE')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'COMPLIANCE'
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Comprovação de Leitura ({acks.length})
          </button>
        </div>
      )}

      {tab === 'COMPLIANCE' ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-3 px-4">Colaborador</th>
                <th className="py-3 px-4">Versão</th>
                <th className="py-3 px-4">Nota Quiz</th>
                <th className="py-3 px-4">Confirmado em (Servidor)</th>
                <th className="py-3 px-4">IP / Comprovante SHA-256</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {acks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Nenhuma confirmação "Li e entendi" registrada ainda.
                  </td>
                </tr>
              ) : (
                acks.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{a.userName}</div>
                      <div className="text-[11px] text-slate-500">{a.userEmail}</div>
                    </td>
                    <td className="py-3 px-4 font-mono">v{a.versionNumber}</td>
                    <td className="py-3 px-4">
                      {a.quizScore !== null ? `${a.quizScore}%` : 'Sem quiz'}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      {formatDateTimeBr(a.acknowledgedAt)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[10px] text-slate-500">
                      {a.ipAddress} • {a.proofHash.slice(0, 18)}…
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        </div>
      ) : editMode ? (
        /* MODO EDITOR PASSO A PASSO + ANOTAÇÃO DE PRINT + QUIZ */
        <div className="space-y-5">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-sm font-bold">Metadados da Versão v{ver.versionNumber}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Título</label>
                <input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Nota da Versão (Changelog)</label>
                <input
                  value={draftChangelog}
                  onChange={(e) => setDraftChangelog(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Resumo</label>
                <textarea
                  rows={2}
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Passos do Tutorial ({draftSteps.length})</h2>
              <button
                type="button"
                onClick={() =>
                  setDraftSteps((prev) => [
                    ...prev,
                    {
                      title: `Passo ${prev.length + 1}`,
                      contentHtml: '',
                      alertBoxText: '',
                      alertSeverity: 'ATENCAO',
                      videoUrl: '',
                      imageAttachmentId: null,
                      imageHighlights: [],
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Passo
              </button>
            </div>

            {draftSteps.map((st, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={st.title}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, title: e.target.value } : item,
                        ),
                      )
                    }
                    className="flex-1 px-3 py-1.5 text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSteps((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <RichTextEditor
                  value={st.contentHtml}
                  onChange={(html) =>
                    setDraftSteps((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, contentHtml: html } : item,
                      ),
                    )
                  }
                  minHeight="80px"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    value={st.alertBoxText}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, alertBoxText: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Alerta de atenção opcional..."
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <select
                    value={st.alertSeverity}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, alertSeverity: e.target.value as any }
                            : item,
                        ),
                      )
                    }
                    className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="INFO">Alerta Informativo</option>
                    <option value="ATENCAO">Alerta de Atenção</option>
                    <option value="CRITICO">Alerta Crítico</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950">
                    <ImagePlus className="w-4 h-4" />
                    {st.imageAttachmentId ? 'Trocar Print' : 'Enviar Print / Imagem'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadStepImage(idx, f);
                      }}
                    />
                  </label>

                  <input
                    value={st.videoUrl}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, videoUrl: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="URL de vídeo opcional (YouTube / Drive / Loom)"
                    className="w-full sm:flex-1 min-w-0 px-3 py-1.5 input-clean"
                  />
                </div>

                {st.imageAttachmentId && (
                  <ImageAnnotator
                    attachmentId={st.imageAttachmentId}
                    highlights={st.imageHighlights}
                    editable
                    onChange={(nextHighlights) =>
                      setDraftSteps((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, imageHighlights: nextHighlights } : item,
                        ),
                      )
                    }
                  />
                )}
              </div>
            ))}
          </div>

          {/* Editor de Mini Quiz */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-bold">Mini Quiz Opcional</h2>
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={draftQuizRequired}
                    onChange={(e) => setDraftQuizRequired(e.target.checked)}
                  />
                  Obrigatório (mínimo {draftMinScore}%)
                </label>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftQuiz((prev) => [
                    ...prev,
                    { questionText: '', options: ['', '', ''], correctOptionIndex: 0 },
                  ])
                }
                className="px-3 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                + Pergunta
              </button>
            </div>

            {draftQuiz.map((q, qi) => (
              <div
                key={qi}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-2 text-xs"
              >
                <input
                  value={q.questionText}
                  onChange={(e) =>
                    setDraftQuiz((prev) =>
                      prev.map((item, i) =>
                        i === qi ? { ...item, questionText: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder={`Pergunta ${qi + 1}`}
                  className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                />
                {q.options.map((opt, oi) => (
                  <div key={oi} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`correct-${qi}`}
                      checked={q.correctOptionIndex === oi}
                      onChange={() =>
                        setDraftQuiz((prev) =>
                          prev.map((item, i) =>
                            i === qi ? { ...item, correctOptionIndex: oi } : item,
                          ),
                        )
                      }
                    />
                    <input
                      value={opt}
                      onChange={(e) =>
                        setDraftQuiz((prev) =>
                          prev.map((item, i) =>
                            i === qi
                              ? {
                                  ...item,
                                  options: item.options.map((o, j) =>
                                    j === oi ? e.target.value : o,
                                  ),
                                }
                              : item,
                          ),
                        )
                      }
                      placeholder={`Alternativa ${oi + 1}`}
                      className="flex-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs rounded-lg bg-indigo-600 text-white font-semibold"
            >
              <Save className="w-4 h-4" />
              Salvar Rascunho
            </button>
          </div>
        </div>
      ) : (
        /* MODO LEITURA DO TUTORIAL */
        <div className="space-y-4">
          {(ver.steps || []).map((st) => (
            <div
              key={st.id}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 overflow-hidden"
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-white break-words [overflow-wrap:anywhere]">
                {st.title}
              </h2>
              <div
                className="text-xs text-slate-700 dark:text-slate-200 rich-content break-words [overflow-wrap:anywhere]"
                dangerouslySetInnerHTML={{ __html: st.contentHtml }}
              />
              {st.alertBoxText && (
                <div
                  className={`rounded-lg p-3 text-xs flex items-start gap-2 border break-words [overflow-wrap:anywhere] ${
                    st.alertSeverity === 'CRITICO'
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                      : st.alertSeverity === 'INFO'
                        ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                        : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{st.alertBoxText}</span>
                </div>
              )}
              {st.imageAttachmentId && (
                <ImageAnnotator
                  attachmentId={st.imageAttachmentId}
                  highlights={st.imageHighlights}
                />
              )}
              {st.videoUrl && (
                <a
                  href={st.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Video className="w-4 h-4" />
                  Assistir vídeo explicativo deste passo
                </a>
              )}
            </div>
          ))}

          {/* Confirmação "Li e entendi" + Mini Quiz */}
          {ver.status === 'PUBLICADO' && canMutate && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-900 p-5 space-y-4">
              {ver.myAcknowledgment ? (
                <div className="flex items-start gap-3 text-xs text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold">
                      Leitura e Treinamento Confirmados ("Li e entendi")
                    </div>
                    <div>
                      Registrado pelo servidor em{' '}
                      <strong>
                        {formatDateTimeBr(ver.myAcknowledgment.acknowledgedAt)}
                      </strong>
                      {ver.myAcknowledgment.quizScore !== null &&
                        ` • Aproveitamento no quiz: ${ver.myAcknowledgment.quizScore}%`}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 break-all">
                      Comprovante SHA-256: {ver.myAcknowledgment.proofHash}
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAcknowledge} className="space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Confirmação de Treinamento Realizado (v{ver.versionNumber})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Sua confirmação será carimbada com data/hora do servidor e hash
                      comprobatório para auditoria.
                    </p>
                  </div>

                  {(ver.quizQuestions || []).length > 0 && (
                    <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <div className="text-xs font-bold">
                        Mini Quiz de Fixação{' '}
                        {ver.quizRequired
                          ? `(Obrigatório — mínimo ${ver.minQuizScore}%)`
                          : '(Opcional)'}
                      </div>
                      {(ver.quizQuestions || []).map((q, qi) => (
                        <div
                          key={q.id}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1.5"
                        >
                          <div className="font-semibold">
                            {qi + 1}. {q.questionText}
                          </div>
                          {q.options.map((opt, oi) => (
                            <label
                              key={oi}
                              className="flex items-center gap-2 cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={`quiz-${q.id}`}
                                checked={quizAnswers[qi] === oi}
                                onChange={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [qi]: oi }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={confirmedRead}
                      onChange={(e) => setConfirmedRead(e.target.checked)}
                    />
                    Declaro que li, compreendi e seguirei os passos da versão v
                    {ver.versionNumber} deste treinamento ("Li e entendi").
                  </label>

                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Registrar Confirmação "Li e Entendi"
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
