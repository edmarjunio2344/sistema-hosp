import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CornerDownRight,
  Download,
  FileText,
  History,
  Link2,
  Lock,
  MessageSquarePlus,
  Paperclip,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AttachmentVerifyDto,
  AuditLogDto,
  CHANNEL_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_RELATION_TYPES,
  DEMAND_STATUSES,
  DemandCommentDto,
  DemandDetailDto,
  DemandPriority,
  DemandRelationType,
  DemandStatus,
  DemandSummaryDto,
  PRIORITY_LABELS,
  RELATION_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, getAccessToken } from '../lib/api';
import {
  formatDateTimeBr,
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
} from '../lib/format';
import { RichTextEditor } from '../components/RichTextEditor';

export const DemandDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, canMutate } = useAuth();

  const [demand, setDemand] = useState<DemandDetailDto | null>(null);
  const [auditHistory, setAuditHistory] = useState<AuditLogDto[]>([]);
  const [allDemands, setAllDemands] = useState<DemandSummaryDto[]>([]);
  const [directory, setDirectory] = useState<Array<{ id: string; name: string }>>([]);
  const [activeTab, setActiveTab] = useState<'TIMELINE' | 'AUDIT'>('TIMELINE');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Novo Comentário / Retificação
  const [commentHtml, setCommentHtml] = useState('');
  const [correctingComment, setCorrectingComment] = useState<DemandCommentDto | null>(
    null,
  );
  const [sendingComment, setSendingComment] = useState(false);

  // Transição de Status
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<DemandStatus>('EM_ANDAMENTO');
  const [statusNote, setStatusNote] = useState('');

  // Exclusão Lógica (Soft Delete)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');

  // Bloqueio Legal Hold
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdReason, setHoldReason] = useState('');

  // Edição rápida
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPriority, setEditPriority] = useState<DemandPriority>('MEDIA');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editReason, setEditReason] = useState('');

  // Vínculo de Demandas
  const [relTargetId, setRelTargetId] = useState('');
  const [relType, setRelType] = useState<DemandRelationType>('RELACIONADA');

  // Anexos SHA-256 e Dossiê PDF
  const [uploadingFile, setUploadingFile] = useState(false);
  const [replacingAttId, setReplacingAttId] = useState<string | null>(null);
  const [verifyResults, setVerifyResults] = useState<Record<string, AttachmentVerifyDto>>({});
  const [exportingDossier, setExportingDossier] = useState(false);

  const canViewAudit =
    user?.role === 'ADMIN' || user?.role === 'GESTOR' || user?.role === 'AUDITOR';
  const canSoftDelete = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await apiFetch<DemandDetailDto>(`/demands/${id}`);
      setDemand(detail);
      setNextStatus(detail.status);
      setEditTitle(detail.title);
      setEditPriority(detail.priority);
      setEditAssigneeId(detail.assigneeId || '');
      setEditDueDate(detail.dueDate ? detail.dueDate.slice(0, 10) : '');

      if (canViewAudit) {
        const hist = await apiFetch<AuditLogDto[]>(`/audit/entity/DEMAND/${id}`);
        setAuditHistory(hist);
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar detalhes da informação.');
    } finally {
      setLoading(false);
    }
  }, [id, canViewAudit]);

  useEffect(() => {
    loadData();
    apiFetch<DemandSummaryDto[]>('/demands')
      .then(setAllDemands)
      .catch(() => {});
    apiFetch<Array<{ id: string; name: string }>>('/users/directory')
      .then(setDirectory)
      .catch(() => {});
  }, [loadData]);

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSendingComment(true);
    setError(null);
    try {
      await apiFetch(`/demands/${id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          contentHtml: commentHtml,
          correctsCommentId: correctingComment?.id || undefined,
        }),
      });
      setCommentHtml('');
      setCorrectingComment(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSendingComment(false);
    }
  };

  const handleChangeStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await apiFetch(`/demands/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, note: statusNote }),
      });
      setStatusModalOpen(false);
      setStatusNote('');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSoftDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await apiFetch(`/demands/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: deleteReason }),
      });
      setDeleteModalOpen(false);
      navigate('/demands');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !demand) return;
    try {
      await apiFetch(`/demands/${id}/audit-hold`, {
        method: 'PATCH',
        body: JSON.stringify({
          underAuditHold: !demand.underAuditHold,
          reason: holdReason,
        }),
      });
      setHoldModalOpen(false);
      setHoldReason('');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await apiFetch(`/demands/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          priority: editPriority,
          assigneeId: editAssigneeId || null,
          dueDate: editDueDate ? new Date(`${editDueDate}T18:00:00`).toISOString() : null,
          reason: editReason || undefined,
        }),
      });
      setEditModalOpen(false);
      setEditReason('');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddRelation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !relTargetId) return;
    try {
      await apiFetch(`/demands/${id}/relations`, {
        method: 'POST',
        body: JSON.stringify({ targetDemandId: relTargetId, relationType: relType }),
      });
      setRelTargetId('');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUploadAttachment = async (file: File, replacesId?: string | null) => {
    if (!id) return;
    setUploadingFile(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('demandId', id);
      if (replacesId) fd.append('replacesAttachmentId', replacesId);
      await apiFetch('/attachments/upload', { method: 'POST', body: fd });
      setReplacingAttId(null);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDownloadAttachment = async (attId: string, filename: string) => {
    const token = getAccessToken();
    const res = await fetch(`/api/v1/attachments/${attId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyAttachment = async (attId: string) => {
    const res = await apiFetch<AttachmentVerifyDto>(`/attachments/${attId}/verify`);
    setVerifyResults((prev) => ({ ...prev, [attId]: res }));
  };

  const handleExportDossier = async () => {
    if (!id || !demand) return;
    setExportingDossier(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/demands/${id}/dossier.pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Falha ao gerar PDF.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `informacao-${demand.code}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExportingDossier(false);
    }
  };

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">Carregando...</div>;
  }

  if (!demand) {
    return (
      <div className="space-y-3">
        <Link to="/demands" className="text-xs text-indigo-600 hover:underline">
          ← Voltar para Informações
        </Link>
        <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm">
          {error || 'Informação não encontrada.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/demands"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Informações
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingDossier}
            onClick={handleExportDossier}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white text-xs font-semibold"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingDossier ? 'Gerando PDF...' : 'Baixar PDF'}
          </button>

          {canMutate && !demand.deletedAt && (
            <>
              <button
                type="button"
                onClick={() => setStatusModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                Alterar Situação
              </button>
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Pencil className="w-3.5 h-3.5" />
                Editar
              </button>
              {user?.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => setHoldModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-medium"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {demand.underAuditHold ? 'Remover Proteção' : 'Proteger Registro'}
                </button>
              )}
              {canSoftDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Arquivar
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {demand.deletedAt && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 p-4 text-xs text-rose-900 dark:text-rose-200 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Informação Arquivada (Mantida no histórico para consultas)
          </div>
          <div>
            Arquivada em {formatDateTimeBr(demand.deletedAt)} por{' '}
            <strong>{demand.deletedByName || 'Gestor'}</strong>. Motivo:{' '}
            <em>"{demand.deletionReason}"</em>
          </div>
        </div>
      )}

      {demand.underAuditHold && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            <strong>Registro Protegido:</strong> Esta informação está travada contra
            arquivamento e remoções automáticas.
          </span>
        </div>
      )}

      {/* Grid Principal */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 min-w-0 space-y-5">
          {/* Card Principal */}
          <div className="surface-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                {demand.code}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_BADGE_CLASSES[demand.status]}`}
              >
                {STATUS_LABELS[demand.status]}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-xs ${PRIORITY_BADGE_CLASSES[demand.priority]}`}
              >
                Relevância: {PRIORITY_LABELS[demand.priority]}
              </span>
            </div>

            <h1 className="text-lg font-bold text-slate-900 dark:text-white break-words [overflow-wrap:anywhere]">
              {demand.title}
            </h1>

            <div
              className="text-sm text-slate-700 dark:text-slate-200 rich-content break-words [overflow-wrap:anywhere] border-t border-slate-100 dark:border-slate-800 pt-3"
              dangerouslySetInnerHTML={{ __html: demand.descriptionHtml }}
            />

            <div className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-3.5 text-xs space-y-1">
              <div className="font-bold text-indigo-900 dark:text-indigo-200">
                Origem da Informação ({CHANNEL_LABELS[demand.originChannel]})
              </div>
              <div className="text-slate-700 dark:text-slate-300 break-words [overflow-wrap:anywhere]">
                {demand.originEvidence}
              </div>
            </div>

            {demand.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {demand.tags.map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs text-indigo-600 dark:text-indigo-400"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Card de Anexos e Comprovantes */}
          <div className="surface-card p-5 sm:p-6 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-indigo-500 shrink-0" />
                  Anexos e Comprovantes ({demand.attachments.length})
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Prints, PDFs, e-mails ou documentos que comprovam esta informação. Arquivos ficam salvos no histórico; se precisar atualizar, envie uma nova versão.
                </p>
              </div>
              {canMutate && !demand.deletedAt && (
                <label className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingFile
                    ? 'Enviando...'
                    : replacingAttId
                      ? 'Enviar Nova Versão'
                      : 'Anexar Arquivo'}
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploadingFile}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadAttachment(f, replacingAttId);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            {replacingAttId && (
              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800">
                <span>
                  Enviando arquivo de substituição referenciando o anexo{' '}
                  <code className="font-mono">#{replacingAttId.slice(0, 8)}</code>
                </span>
                <button
                  type="button"
                  onClick={() => setReplacingAttId(null)}
                  className="underline text-[11px]"
                >
                  Cancelar
                </button>
              </div>
            )}

            {demand.attachments.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhum print, PDF, e-mail ou áudio anexado ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {demand.attachments.map((att) => {
                  const vr = verifyResults[att.id];
                  return (
                    <div
                      key={att.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {att.originalName}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {(att.sizeBytes / 1024).toFixed(1)} KB • {att.mimeType}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadAttachment(att.id, att.originalName)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px]"
                          >
                            <Download className="w-3 h-3" />
                            Baixar
                          </button>
                          {canViewAudit && (
                            <button
                              type="button"
                              onClick={() => handleVerifyAttachment(att.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px]"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              Verificar arquivo
                            </button>
                          )}
                          {canMutate && !demand.deletedAt && (
                            <button
                              type="button"
                              onClick={() => setReplacingAttId(att.id)}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline text-[11px]"
                            >
                              Atualizar versão
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Enviado por {att.uploadedByName} em{' '}
                        {formatDateTimeBr(att.createdAt)}
                        {att.replacesAttachmentId && (
                          <span className="ml-2 text-amber-700 dark:text-amber-300">
                            (Atualização do arquivo #{att.replacesAttachmentId.slice(0, 8)})
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 break-all">
                        Código de verificação: {att.sha256Hash}
                      </div>
                      {vr && (
                        <div
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            vr.valid ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {vr.valid
                            ? 'Arquivo conferido: original intacto'
                            : 'Atenção: o arquivo salvo está diferente do original!'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Abas Histórico e Alterações */}
          <div className="surface-card overflow-hidden">
            <div className="flex border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('TIMELINE')}
                className={`px-4 py-3 text-xs font-semibold border-b-2 ${
                  activeTab === 'TIMELINE'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500'
                }`}
              >
                Histórico e Comentários ({demand.comments.length})
              </button>
              {canViewAudit && (
                <button
                  type="button"
                  onClick={() => setActiveTab('AUDIT')}
                  className={`px-4 py-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 ${
                    activeTab === 'AUDIT'
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Alterações ({auditHistory.length})
                </button>
              )}
            </div>

            {activeTab === 'TIMELINE' ? (
              <div className="p-5 space-y-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg">
                  Os comentários ficam guardados no histórico para consulta futura. Se precisar ajustar algo, clique em{' '}
                  <strong>Corrigir</strong> no item desejado para registrar uma atualização vinculada.
                </div>

                <div className="space-y-3">
                  {demand.comments.map((c) => (
                    <div
                      key={c.id}
                      id={`comment-${c.id}`}
                      className={`rounded-lg border p-3.5 text-xs ${
                        c.eventType === 'CORRECTION'
                          ? 'border-indigo-300 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/30'
                          : c.eventType === 'STATUS_NOTE'
                            ? 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'
                            : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {c.authorName}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {ROLE_LABELS[c.authorRole]}
                          </span>
                          {c.eventType === 'CORRECTION' && (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200 font-semibold">
                              <CornerDownRight className="w-3 h-3" />
                              Correção
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-500">
                          <span>{formatDateTimeBr(c.createdAt)}</span>
                          {canMutate && !demand.deletedAt && (
                            <button
                              type="button"
                              onClick={() => setCorrectingComment(c)}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                            >
                              Corrigir
                            </button>
                          )}
                        </div>
                      </div>

                      {c.correctsCommentId && (
                        <div className="mb-2 text-[11px] text-indigo-700 dark:text-indigo-300">
                          Atualiza o comentário anterior{' '}
                          <code className="font-mono">
                            #{c.correctsCommentId.slice(0, 8)}
                          </code>
                        </div>
                      )}

                      <div
                        className="text-slate-800 dark:text-slate-200 rich-content break-words [overflow-wrap:anywhere]"
                        dangerouslySetInnerHTML={{ __html: c.contentHtml }}
                      />

                      {c.correctedByIds.length > 0 && (
                        <div className="mt-2 px-2.5 py-1 rounded bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[11px]">
                          Este comentário recebeu {c.correctedByIds.length}{' '}
                          atualização(ões) abaixo. O texto original continua salvo no histórico.
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {canMutate && !demand.deletedAt && (
                  <form onSubmit={handleSendComment} className="pt-3 space-y-3">
                    {correctingComment && (
                      <div className="flex items-center justify-between rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-xs text-indigo-900 dark:text-indigo-200">
                        <span>
                          Corrigindo comentário de{' '}
                          <strong>{correctingComment.authorName}</strong> (
                          {formatDateTimeBr(correctingComment.createdAt)})
                        </span>
                        <button
                          type="button"
                          onClick={() => setCorrectingComment(null)}
                          className="underline text-[11px]"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}

                    <RichTextEditor
                      value={commentHtml}
                      onChange={setCommentHtml}
                      placeholder="Adicione uma atualização, complemento ou aviso..."
                      minHeight="90px"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={sendingComment}
                        className="px-4 py-2 text-xs btn-brand"
                      >
                        <MessageSquarePlus className="w-4 h-4" />
                        {correctingComment
                          ? 'Salvar Correção'
                          : 'Adicionar Comentário'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="p-5 space-y-3">
                {auditHistory.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-2">
                          #{log.seqId}
                        </span>
                        <span className="font-semibold">{log.action}</span> por{' '}
                        <strong>{log.actorName || log.actorEmailSnapshot}</strong> (
                        {log.actorRoleSnapshot})
                      </div>
                      <span className="text-slate-500">
                        {formatDateTimeBr(log.occurredAt)} • IP {log.ipAddress}
                      </span>
                    </div>
                    {log.reason && (
                      <div className="text-amber-700 dark:text-amber-300">
                        Motivo: {log.reason}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {log.previousValues && (
                        <pre className="p-2 rounded bg-rose-50/60 dark:bg-rose-950/30 overflow-x-auto whitespace-pre-wrap break-all text-[10px]">
                          Anterior: {JSON.stringify(log.previousValues, null, 2)}
                        </pre>
                      )}
                      {log.newValues && (
                        <pre className="p-2 rounded bg-emerald-50/60 dark:bg-emerald-950/30 overflow-x-auto whitespace-pre-wrap break-all text-[10px]">
                          Novo: {JSON.stringify(log.newValues, null, 2)}
                        </pre>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 truncate">
                      SHA-256: {log.entryHash}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Coluna Lateral: Detalhes e Vínculos */}
        <div className="xl:col-span-4 min-w-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-5 xl:sticky xl:top-20">
          <div className="surface-card p-5 space-y-3 text-xs min-w-0">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              Detalhes do Registro
            </h2>
            <dl className="space-y-2.5 divide-y divide-slate-100 dark:divide-slate-800">
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Responsável pela criação:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">{demand.requesterName}</dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Pessoa de referência:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">
                  {demand.assigneeName || '—'}
                </dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Cadastrado por:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">{demand.createdByName}</dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Setor:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">{demand.departmentName}</dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Sistema:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">{demand.systemName || '—'}</dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Categoria:</dt>
                <dd className="font-medium text-right min-w-0 break-words [overflow-wrap:anywhere]">{demand.categoryName || '—'}</dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Registrado em:</dt>
                <dd className="font-mono text-[11px] text-right whitespace-nowrap">
                  {formatDateTimeBr(demand.requestedAt)}
                </dd>
              </div>
              <div className="pt-2 flex justify-between gap-3">
                <dt className="text-slate-500 shrink-0">Em vigor desde:</dt>
                <dd className="font-mono text-[11px] text-right whitespace-nowrap">
                  {formatDateTimeBr(demand.completedAt)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Informações Relacionadas */}
          <div className="surface-card p-5 space-y-3 text-xs min-w-0">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-indigo-500 shrink-0" />
              Informações Relacionadas ({demand.relations.length})
            </h2>

            {demand.relations.length === 0 ? (
              <p className="text-slate-500">Nenhuma informação vinculada.</p>
            ) : (
              <div className="space-y-2">
                {demand.relations.map((rel) => (
                  <div
                    key={rel.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="text-[10px] uppercase font-semibold text-slate-500">
                      {RELATION_LABELS[rel.relationType]}
                    </div>
                    <Link
                      to={`/demands/${rel.relatedDemandId}`}
                      className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline block mt-0.5 break-words [overflow-wrap:anywhere]"
                    >
                      {rel.relatedDemandCode} — {rel.relatedDemandTitle}
                    </Link>
                  </div>
                ))}
              </div>
            )}

            {canMutate && !demand.deletedAt && (
              <form onSubmit={handleAddRelation} className="pt-2 space-y-2 border-t border-slate-200 dark:border-slate-800">
                <select
                  value={relType}
                  onChange={(e) => setRelType(e.target.value as DemandRelationType)}
                  className="w-full min-w-0 px-2.5 py-2 input-clean"
                >
                  {DEMAND_RELATION_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {RELATION_LABELS[rt]}
                    </option>
                  ))}
                </select>
                <select
                  value={relTargetId}
                  onChange={(e) => setRelTargetId(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 input-clean"
                >
                  <option value="">Selecionar outra informação...</option>
                  {allDemands
                    .filter((d) => d.id !== demand.id && !d.deletedAt)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.title.slice(0, 45)}
                      </option>
                    ))}
                </select>
                <button
                  type="submit"
                  disabled={!relTargetId}
                  className="w-full py-2 rounded-xl bg-slate-800 dark:bg-slate-700 hover:opacity-90 text-white font-medium disabled:opacity-50"
                >
                  Vincular Informação
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Modal Alterar Situação */}
      {statusModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleChangeStatus}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4"
          >
            <h3 className="text-sm font-bold">Alterar Situação ({demand.code})</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Nova Situação</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as DemandStatus)}
                className="w-full px-3 py-2 text-xs input-clean"
              >
                {DEMAND_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Observação {nextStatus === 'CANCELADA' ? '(Obrigatório *)' : '(Opcional)'}
              </label>
              <textarea
                rows={3}
                required={nextStatus === 'CANCELADA'}
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Ex.: Regra atualizada conforme novo comunicado da diretoria..."
                className="w-full p-2.5 text-xs input-clean"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs btn-brand"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edição */}
      {editModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-3.5"
          >
            <h3 className="text-sm font-bold">Editar Informação ({demand.code})</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Título</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs input-clean"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Relevância</label>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as DemandPriority)}
                  className="w-full min-w-0 px-2.5 py-2 text-xs input-clean"
                >
                  {DEMAND_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Pessoa de referência (Opcional)</label>
                <select
                  value={editAssigneeId}
                  onChange={(e) => setEditAssigneeId(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 text-xs input-clean"
                >
                  <option value="">Não aplicável</option>
                  {directory.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Motivo da alteração (Opcional)
              </label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Ex.: Ajuste no título para facilitar futuras pesquisas"
                className="w-full px-3 py-2 text-xs input-clean"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs btn-brand"
              >
                Salvar Alterações
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Arquivar */}
      {deleteModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSoftDelete}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4"
          >
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400">
              Arquivar Informação ({demand.code})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              O registro sai da listagem principal, mas continua guardado no histórico caso alguém precise consultar no futuro.
            </p>
            <textarea
              rows={3}
              required
              minLength={10}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Informe o motivo (mínimo 10 caracteres). Ex.: Informação cadastrada em duplicidade com INF-2026-0001."
              className="w-full p-2.5 text-xs input-clean"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                Confirmar Arquivamento
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Proteger Registro */}
      {holdModalOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleToggleHold}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4"
          >
            <h3 className="text-sm font-bold">
              {demand.underAuditHold
                ? 'Remover Proteção do Registro'
                : 'Proteger Registro'}
            </h3>
            <textarea
              rows={3}
              required
              minLength={5}
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="Descreva rapidamente o motivo (ex.: Regra oficial de repasse médico do hospital)..."
              className="w-full p-2.5 text-xs input-clean"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHoldModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              >
                Confirmar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
