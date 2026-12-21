import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Download,
  Edit3,
  FileCheck2,
  FileText,
  FolderOpen,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PROCESS_DOC_STATUS_LABELS,
  PROCESS_DOC_STATUSES,
  PROCESS_DOC_TYPE_LABELS,
  PROCESS_DOC_TYPES,
  ProcessDocStatus,
  ProcessDocType,
  ProcessDocumentDto,
  QualityProcessDetailDto,
} from '@rdt/shared';
import { apiFetch, getAccessToken } from '../lib/api';
import { formatBytes, formatDateBr, formatDateTimeBr } from '../lib/format';

interface ProcessDocumentsTabProps {
  processId: string;
  documents: ProcessDocumentDto[];
  canEdit: boolean;
  onProcessUpdated: (updated: QualityProcessDetailDto, msg: string) => void;
  onError: (msg: string) => void;
}

const DOC_STATUS_BADGE: Record<ProcessDocStatus, string> = {
  RASCUNHO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_REVISAO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  VIGENTE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  OBSOLETO: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

const DOC_TYPE_BADGE: Record<ProcessDocType, string> = {
  POP: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  IT: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  MANUAL: 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300',
  POLITICA: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  PROTOCOLO: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
  REGIMENTO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  CHECKLIST: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  FORMULARIO: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
  OUTRO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const ProcessDocumentsTab: React.FC<ProcessDocumentsTabProps> = ({
  processId,
  documents,
  canEdit,
  onProcessUpdated,
  onError,
}) => {
  const [filterType, setFilterType] = useState<string>('');
  const [searchQ, setSearchQ] = useState('');

  // Modal Upload
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState({
    docType: 'POP' as ProcessDocType,
    docCode: '',
    title: '',
    version: '1.0',
    status: 'VIGENTE' as ProcessDocStatus,
    reviewDueDate: '',
    notes: '',
  });

  // Modal Editar Metadados
  const [editingDoc, setEditingDoc] = useState<ProcessDocumentDto | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [editForm, setEditForm] = useState({
    docType: 'POP' as ProcessDocType,
    docCode: '',
    title: '',
    version: '1.0',
    status: 'VIGENTE' as ProcessDocStatus,
    reviewDueDate: '',
    notes: '',
  });

  const filteredDocs = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return documents.filter((d) => {
      if (filterType && d.docType !== filterType) return false;
      if (q) {
        const hay = `${d.docCode || ''} ${d.title} ${d.originalName} ${d.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [documents, filterType, searchQ]);

  const openUploadModal = () => {
    setSelectedFile(null);
    setUploadForm({
      docType: 'POP',
      docCode: '',
      title: '',
      version: '1.0',
      status: 'VIGENTE',
      reviewDueDate: '',
      notes: '',
    });
    setUploadOpen(true);
  };

  const handleFileChange = (file: File | null) => {
    setSelectedFile(file);
    if (file && !uploadForm.title.trim()) {
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      setUploadForm((prev) => ({ ...prev, title: cleanName }));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      onError('Selecione um arquivo para fazer o upload.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('docType', uploadForm.docType);
      if (uploadForm.docCode.trim()) fd.append('docCode', uploadForm.docCode.trim());
      if (uploadForm.title.trim()) fd.append('title', uploadForm.title.trim());
      fd.append('version', uploadForm.version.trim() || '1.0');
      fd.append('status', uploadForm.status);
      if (uploadForm.reviewDueDate) {
        fd.append('reviewDueDate', new Date(uploadForm.reviewDueDate).toISOString());
      }
      if (uploadForm.notes.trim()) fd.append('notes', uploadForm.notes.trim());

      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${processId}/documents`,
        {
          method: 'POST',
          body: fd,
        },
      );
      setUploadOpen(false);
      onProcessUpdated(updated, 'POP / Documento enviado com sucesso!');
    } catch (err: any) {
      onError(err.message || 'Falha ao enviar documento.');
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (doc: ProcessDocumentDto) => {
    setEditingDoc(doc);
    setEditForm({
      docType: doc.docType,
      docCode: doc.docCode || '',
      title: doc.title,
      version: doc.version,
      status: doc.status,
      reviewDueDate: doc.reviewDueDate ? doc.reviewDueDate.slice(0, 10) : '',
      notes: doc.notes || '',
    });
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSavingMeta(true);
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${processId}/documents/${editingDoc.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            ...editForm,
            reviewDueDate: editForm.reviewDueDate
              ? new Date(editForm.reviewDueDate).toISOString()
              : null,
          }),
        },
      );
      setEditingDoc(null);
      onProcessUpdated(updated, 'Metadados do documento atualizados.');
    } catch (err: any) {
      onError(err.message || 'Falha ao atualizar documento.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDownload = async (doc: ProcessDocumentDto) => {
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/quality-processes/documents/${doc.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Erro HTTP ${res.status} ao baixar documento.`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onError(err.message || 'Não foi possível baixar o documento.');
    }
  };

  const handleDelete = async (doc: ProcessDocumentDto) => {
    if (!window.confirm(`Remover o documento "${doc.title}" (${doc.originalName})?`)) return;
    try {
      const updated = await apiFetch<QualityProcessDetailDto>(
        `/quality-processes/${processId}/documents/${doc.id}`,
        { method: 'DELETE' },
      );
      onProcessUpdated(updated, 'Documento removido.');
    } catch (err: any) {
      onError(err.message || 'Falha ao remover documento.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho + Ação Upload */}
      <div className="surface-card p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            POPs, Instruções de Trabalho & Documentos do Processo
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Centralize os POPs, checklists, formulários e protocolos vinculados a este processo com controle de versão, validade e hash SHA-256.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/quality/documents"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <FolderOpen className="w-3.5 h-3.5 text-emerald-600" />
            Ver Lista Mestra
          </Link>
          {canEdit && (
            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Enviar POP / Documento
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      {documents.length > 0 && (
        <div className="surface-card p-3 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Buscar por código (ex.: POP-001), título ou nome do arquivo..."
              className="w-full pl-9 pr-3 py-2 text-xs input-clean"
            />
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 text-xs input-clean sm:w-64"
          >
            <option value="">Todos os tipos ({documents.length})</option>
            {PROCESS_DOC_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROCESS_DOC_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Listagem de Documentos */}
      {documents.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum POP ou documento anexado ainda
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Faça upload de POPs em PDF/Word, planilhas de checklist, formulários ou fluxogramas oficiais (até 25 MB por arquivo).
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Enviar Primeiro POP / Documento
            </button>
          )}
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="surface-card p-8 text-center text-xs text-slate-500">
          Nenhum documento encontrado para o filtro aplicado.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => {
            const isReviewExpired =
              doc.reviewDueDate && new Date(doc.reviewDueDate).getTime() < Date.now();
            return (
              <div
                key={doc.id}
                className="surface-card p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 shrink-0">
                    {doc.docType === 'POP' ? (
                      <FileCheck2 className="w-5 h-5" />
                    ) : (
                      <FileText className="w-5 h-5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${DOC_TYPE_BADGE[doc.docType]}`}
                      >
                        {doc.docType}
                      </span>
                      {doc.docCode && (
                        <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          {doc.docCode}
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-slate-500">
                        v{doc.version}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${DOC_STATUS_BADGE[doc.status]}`}
                      >
                        {PROCESS_DOC_STATUS_LABELS[doc.status]}
                      </span>
                      {doc.reviewDueDate && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            isReviewExpired
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          Revisão: {formatDateBr(doc.reviewDueDate)}
                          {isReviewExpired ? ' (Vencida)' : ''}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {doc.title}
                    </h3>

                    {doc.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">{doc.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {doc.originalName}
                      </span>
                      <span>{formatBytes(doc.sizeBytes)}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px]" title={`SHA-256: ${doc.sha256Hash}`}>
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        SHA-256: {doc.sha256Hash.slice(0, 12)}…
                      </span>
                      <span>
                        Enviado {doc.uploadedByName ? `por ${doc.uploadedByName} ` : ''}em{' '}
                        {formatDateTimeBr(doc.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Ações */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(doc)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(doc)}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        title="Editar metadados / versão"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="Excluir documento"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Upload de POP / Documento */}
      {uploadOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Enviar POP / Documento do Processo
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    PDF, DOCX, XLSX, imagens ou outros documentos (máx. 25 MB).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-3">
              {/* Área de Seleção de Arquivo */}
              <label className="block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-center cursor-pointer transition-colors">
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                />
                <Upload className="w-6 h-6 mx-auto text-emerald-600 mb-1.5" />
                {selectedFile ? (
                  <div className="text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {selectedFile.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {formatBytes(selectedFile.size)} • Clique para trocar o arquivo
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Clique para selecionar</strong> o POP ou documento do seu computador
                  </div>
                )}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Tipo do Documento</label>
                  <select
                    value={uploadForm.docType}
                    onChange={(e) =>
                      setUploadForm({ ...uploadForm, docType: e.target.value as ProcessDocType })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {PROCESS_DOC_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Código (opcional)</label>
                  <input
                    type="text"
                    value={uploadForm.docCode}
                    onChange={(e) => setUploadForm({ ...uploadForm, docCode: e.target.value })}
                    placeholder="Ex.: POP-QUA-001"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Título do Documento *</label>
                <input
                  type="text"
                  required
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                  placeholder="Ex.: POP — Conferência de Autorização de Lentes Importadas"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Versão</label>
                  <input
                    type="text"
                    value={uploadForm.version}
                    onChange={(e) => setUploadForm({ ...uploadForm, version: e.target.value })}
                    placeholder="1.0"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={uploadForm.status}
                    onChange={(e) =>
                      setUploadForm({ ...uploadForm, status: e.target.value as ProcessDocStatus })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_DOC_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PROCESS_DOC_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Próxima Revisão</label>
                  <input
                    type="date"
                    value={uploadForm.reviewDueDate}
                    onChange={(e) =>
                      setUploadForm({ ...uploadForm, reviewDueDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Observações / Resumo</label>
                <textarea
                  rows={2}
                  value={uploadForm.notes}
                  onChange={(e) => setUploadForm({ ...uploadForm, notes: e.target.value })}
                  placeholder="Opcional: observações sobre aplicação ou alterações desta versão..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {uploading ? 'Enviando...' : 'Salvar e Enviar Arquivo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Metadados do Documento */}
      {editingDoc && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Editar Metadados do Documento
              </h3>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMeta} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Tipo</label>
                  <select
                    value={editForm.docType}
                    onChange={(e) =>
                      setEditForm({ ...editForm, docType: e.target.value as ProcessDocType })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {PROCESS_DOC_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Código</label>
                  <input
                    type="text"
                    value={editForm.docCode}
                    onChange={(e) => setEditForm({ ...editForm, docCode: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Título *</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Versão</label>
                  <input
                    type="text"
                    value={editForm.version}
                    onChange={(e) => setEditForm({ ...editForm, version: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm({ ...editForm, status: e.target.value as ProcessDocStatus })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {PROCESS_DOC_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PROCESS_DOC_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Próxima Revisão</label>
                  <input
                    type="date"
                    value={editForm.reviewDueDate}
                    onChange={(e) => setEditForm({ ...editForm, reviewDueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDoc(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingMeta ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
