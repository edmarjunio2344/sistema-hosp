import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import {
  DepartmentDto,
  PROCESS_DOC_STATUS_LABELS,
  PROCESS_DOC_STATUSES,
  PROCESS_DOC_TYPE_LABELS,
  PROCESS_DOC_TYPES,
  ProcessDocStatus,
  ProcessDocType,
  ProcessDocumentDto,
  QualityProcessSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, getAccessToken } from '../lib/api';
import { formatBytes, formatDateBr, formatDateTimeBr } from '../lib/format';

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

const REVIEW_CYCLE_OPTIONS = [
  { value: '', label: 'Personalizado / Sem periodicidade' },
  { value: '6', label: 'A cada 6 meses (Semestral)' },
  { value: '12', label: 'A cada 12 meses (Anual)' },
  { value: '24', label: 'A cada 24 meses (Bienal)' },
  { value: '36', label: 'A cada 36 meses (Trienal)' },
];

function addMonthsIsoDate(months: number): string {
  const dt = new Date();
  dt.setMonth(dt.getMonth() + months);
  return dt.toISOString().slice(0, 10);
}

function suggestNextVersion(version: string): string {
  const m = version.trim().match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) return version;
  const major = Number(m[1]);
  return `${major + 1}.0`;
}

function getReviewState(doc: ProcessDocumentDto): {
  kind: 'EXPIRED' | 'DUE_SOON' | 'OK' | 'NONE';
  label: string;
  badgeClass: string;
} {
  if (!doc.reviewDueDate) {
    return {
      kind: 'NONE',
      label: 'Sem prazo',
      badgeClass: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
    };
  }
  const diffDays = Math.ceil(
    (new Date(doc.reviewDueDate).getTime() - Date.now()) / 86400_000,
  );
  if (diffDays < 0) {
    return {
      kind: 'EXPIRED',
      label: `Vencida há ${Math.abs(diffDays)}d`,
      badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
    };
  }
  if (diffDays <= 30) {
    return {
      kind: 'DUE_SOON',
      label: diffDays === 0 ? 'Vence hoje' : `Vence em ${diffDays}d`,
      badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    };
  }
  return {
    kind: 'OK',
    label: `Em dia (${diffDays}d)`,
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  };
}

export const QualityDocumentsPage: React.FC = () => {
  const { user, canMutate } = useAuth();

  const [allDocs, setAllDocs] = useState<ProcessDocumentDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [processes, setProcesses] = useState<QualityProcessSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filtros
  const [searchQ, setSearchQ] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterOrigin, setFilterOrigin] = useState('');
  const [filterReview, setFilterReview] = useState('');
  const [filterScope, setFilterScope] = useState('');

  // Modal Novo Documento
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [createForm, setCreateForm] = useState({
    docType: 'POP' as ProcessDocType,
    docCode: '',
    title: '',
    version: '1.0',
    status: 'VIGENTE' as ProcessDocStatus,
    appliesToAllDepartments: false,
    departmentId: '',
    processId: '',
    reviewCycleMonths: '12',
    reviewDueDate: addMonthsIsoDate(12),
    notes: '',
  });

  // Modal Editar Metadados
  const [editingDoc, setEditingDoc] = useState<ProcessDocumentDto | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    docType: 'POP' as ProcessDocType,
    docCode: '',
    title: '',
    version: '1.0',
    status: 'VIGENTE' as ProcessDocStatus,
    appliesToAllDepartments: false,
    departmentId: '',
    processId: '',
    reviewCycleMonths: '',
    reviewDueDate: '',
    notes: '',
  });

  // Modal Nova Versão (substituir arquivo)
  const [versionDoc, setVersionDoc] = useState<ProcessDocumentDto | null>(null);
  const [replacingFile, setReplacingFile] = useState(false);
  const [newVersionFile, setNewVersionFile] = useState<File | null>(null);
  const [versionForm, setVersionForm] = useState({
    version: '',
    status: 'VIGENTE' as ProcessDocStatus,
    reviewCycleMonths: '12',
    reviewDueDate: '',
    notes: '',
  });

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 4500);
  };

  const loadMeta = useCallback(async () => {
    try {
      const [depts, procs] = await Promise.all([
        apiFetch<DepartmentDto[]>('/catalog/departments'),
        apiFetch<QualityProcessSummaryDto[]>('/quality-processes'),
      ]);
      setDepartments(depts.filter((d) => d.isActive));
      setProcesses(procs || []);
    } catch {
      // ignora erro secundário
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<ProcessDocumentDto[]>('/quality-documents');
      setAllDocs(list || []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar documentos da Qualidade.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeta();
    loadDocuments();
  }, [loadMeta, loadDocuments]);

  // Indicadores globais calculados sobre todos os documentos
  const kpis = useMemo(() => {
    let vigentes = 0;
    let expired = 0;
    let dueSoon = 0;
    let allSectors = 0;
    let fromProcess = 0;
    for (const d of allDocs) {
      if (d.status === 'VIGENTE') vigentes++;
      if (d.appliesToAllDepartments) allSectors++;
      if (d.processId) fromProcess++;
      const rev = getReviewState(d);
      if (rev.kind === 'EXPIRED') expired++;
      if (rev.kind === 'DUE_SOON') dueSoon++;
    }
    return {
      total: allDocs.length,
      vigentes,
      expired,
      dueSoon,
      allSectors,
      fromProcess,
    };
  }, [allDocs]);

  const filteredDocs = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return allDocs.filter((d) => {
      if (filterType && d.docType !== filterType) return false;
      if (filterStatus && d.status !== filterStatus) return false;
      if (filterDept && d.departmentId !== filterDept && !d.appliesToAllDepartments) {
        return false;
      }
      if (filterScope === 'ALL_SECTORS' && !d.appliesToAllDepartments) return false;
      if (filterScope === 'SPECIFIC' && d.appliesToAllDepartments) return false;
      if (filterOrigin === 'PROCESS' && !d.processId) return false;
      if (filterOrigin === 'STANDALONE' && d.processId) return false;
      if (filterReview) {
        const rev = getReviewState(d);
        if (rev.kind !== filterReview) return false;
      }
      if (q) {
        const hay = `${d.docCode || ''} ${d.title} ${d.originalName} ${d.departmentName || ''} ${d.processCode || ''} ${d.processName || ''} ${d.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allDocs,
    searchQ,
    filterType,
    filterDept,
    filterStatus,
    filterOrigin,
    filterReview,
    filterScope,
  ]);

  const clearFilters = () => {
    setSearchQ('');
    setFilterType('');
    setFilterDept('');
    setFilterStatus('');
    setFilterOrigin('');
    setFilterReview('');
    setFilterScope('');
  };

  const hasActiveFilters = Boolean(
    searchQ ||
      filterType ||
      filterDept ||
      filterStatus ||
      filterOrigin ||
      filterReview ||
      filterScope,
  );

  const openCreateModal = () => {
    setSelectedFile(null);
    setCreateForm({
      docType: 'POP',
      docCode: '',
      title: '',
      version: '1.0',
      status: 'VIGENTE',
      appliesToAllDepartments: false,
      departmentId: user?.departmentId || departments[0]?.id || '',
      processId: '',
      reviewCycleMonths: '12',
      reviewDueDate: addMonthsIsoDate(12),
      notes: '',
    });
    setCreateOpen(true);
  };

  const handleCreateDocTypeChange = (docType: ProcessDocType) => {
    // Documentos tipicamente institucionais sugerem "Todos os setores" automaticamente
    const institutionalTypes: ProcessDocType[] = ['MANUAL', 'POLITICA', 'REGIMENTO'];
    setCreateForm((prev) => ({
      ...prev,
      docType,
      appliesToAllDepartments: institutionalTypes.includes(docType)
        ? true
        : prev.appliesToAllDepartments,
    }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Selecione um arquivo para cadastrar o documento.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('docType', createForm.docType);
      if (createForm.docCode.trim()) fd.append('docCode', createForm.docCode.trim());
      fd.append('title', createForm.title.trim());
      fd.append('version', createForm.version.trim() || '1.0');
      fd.append('status', createForm.status);
      fd.append('appliesToAllDepartments', String(createForm.appliesToAllDepartments));
      if (createForm.departmentId) fd.append('departmentId', createForm.departmentId);
      if (createForm.processId) fd.append('processId', createForm.processId);
      if (createForm.reviewCycleMonths) {
        fd.append('reviewCycleMonths', createForm.reviewCycleMonths);
      }
      if (createForm.reviewDueDate) {
        fd.append('reviewDueDate', new Date(createForm.reviewDueDate).toISOString());
      }
      if (createForm.notes.trim()) fd.append('notes', createForm.notes.trim());

      await apiFetch<ProcessDocumentDto>('/quality-documents', {
        method: 'POST',
        body: fd,
      });
      setCreateOpen(false);
      await loadDocuments();
      flash('Documento cadastrado com sucesso na Lista Mestra!');
    } catch (err: any) {
      setError(err.message || 'Não foi possível cadastrar o documento.');
    } finally {
      setCreating(false);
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
      appliesToAllDepartments: doc.appliesToAllDepartments,
      departmentId: doc.departmentId || '',
      processId: doc.processId || '',
      reviewCycleMonths: doc.reviewCycleMonths ? String(doc.reviewCycleMonths) : '',
      reviewDueDate: doc.reviewDueDate ? doc.reviewDueDate.slice(0, 10) : '',
      notes: doc.notes || '',
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSavingEdit(true);
    setError(null);
    try {
      await apiFetch<ProcessDocumentDto>(`/quality-documents/${editingDoc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          docType: editForm.docType,
          docCode: editForm.docCode || null,
          title: editForm.title,
          version: editForm.version,
          status: editForm.status,
          appliesToAllDepartments: editForm.appliesToAllDepartments,
          departmentId: editForm.departmentId || null,
          processId: editForm.processId || null,
          reviewCycleMonths: editForm.reviewCycleMonths
            ? Number(editForm.reviewCycleMonths)
            : null,
          reviewDueDate: editForm.reviewDueDate
            ? new Date(editForm.reviewDueDate).toISOString()
            : null,
          notes: editForm.notes || null,
        }),
      });
      setEditingDoc(null);
      await loadDocuments();
      flash('Documento atualizado com sucesso.');
    } catch (err: any) {
      setError(err.message || 'Falha ao atualizar documento.');
    } finally {
      setSavingEdit(false);
    }
  };

  const openNewVersionModal = (doc: ProcessDocumentDto) => {
    const cycle = doc.reviewCycleMonths ? String(doc.reviewCycleMonths) : '12';
    setVersionDoc(doc);
    setNewVersionFile(null);
    setVersionForm({
      version: suggestNextVersion(doc.version),
      status: 'VIGENTE',
      reviewCycleMonths: cycle,
      reviewDueDate: cycle ? addMonthsIsoDate(Number(cycle)) : '',
      notes: doc.notes || '',
    });
  };

  const handleReplaceFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionDoc || !newVersionFile) {
      setError('Selecione o novo arquivo.');
      return;
    }
    setReplacingFile(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', newVersionFile);
      fd.append('version', versionForm.version.trim() || suggestNextVersion(versionDoc.version));
      fd.append('status', versionForm.status);
      if (versionForm.reviewCycleMonths) {
        fd.append('reviewCycleMonths', versionForm.reviewCycleMonths);
      }
      if (versionForm.reviewDueDate) {
        fd.append('reviewDueDate', new Date(versionForm.reviewDueDate).toISOString());
      }
      if (versionForm.notes.trim()) fd.append('notes', versionForm.notes.trim());

      await apiFetch<ProcessDocumentDto>(`/quality-documents/${versionDoc.id}/replace-file`, {
        method: 'POST',
        body: fd,
      });
      setVersionDoc(null);
      await loadDocuments();
      flash(`Nova versão (v${versionForm.version}) enviada com sucesso!`);
    } catch (err: any) {
      setError(err.message || 'Falha ao enviar nova versão.');
    } finally {
      setReplacingFile(false);
    }
  };

  const handleDownload = async (doc: ProcessDocumentDto) => {
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/quality-documents/${doc.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Erro HTTP ${res.status} ao baixar documento.`);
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
      setError(err.message || 'Não foi possível baixar o documento.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = getAccessToken();
      const params = new URLSearchParams();
      if (searchQ.trim()) params.set('q', searchQ.trim());
      if (filterType) params.set('docType', filterType);
      if (filterDept) params.set('departmentId', filterDept);
      if (filterStatus) params.set('status', filterStatus);
      if (filterOrigin) params.set('origin', filterOrigin);
      if (filterReview) params.set('reviewStatus', filterReview);
      if (filterScope) params.set('scope', filterScope);

      const res = await fetch(`/api/v1/quality-documents/export.csv?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Erro HTTP ${res.status} ao exportar CSV.`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lista-mestra-documentos.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Falha ao exportar Lista Mestra.');
    }
  };

  const handleDelete = async (doc: ProcessDocumentDto) => {
    if (
      !window.confirm(
        `Remover o documento "${doc.title}"${doc.processCode ? ` (também vinculado ao processo ${doc.processCode})` : ''}?`,
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/quality-documents/${doc.id}`, { method: 'DELETE' });
      await loadDocuments();
      flash('Documento removido.');
    } catch (err: any) {
      setError(err.message || 'Falha ao remover documento.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
            <FileCheck2 className="w-3.5 h-3.5" />
            Módulo de Qualidade • Lista Mestra de Documentos
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Gestão de Documentos
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Centraliza manuais, políticas, protocolos, POPs, ITs e todos os documentos anexados aos processos, com prazo de revisão e abrangência por setor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Exportar Lista Mestra
          </button>

          {canMutate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20"
            >
              <Plus className="w-4 h-4" />
              Novo Documento
            </button>
          )}
        </div>
      </div>

      {/* Cards de Indicadores (clicáveis como filtro rápido) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={clearFilters}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Total</span>
            <FolderOpen className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
            {kpis.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterStatus('VIGENTE');
          }}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Vigentes</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {kpis.vigentes}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterReview('EXPIRED');
          }}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Revisão Vencida</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
            {kpis.expired}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterReview('DUE_SOON');
          }}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Vence em 30d</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
            {kpis.dueSoon}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterScope('ALL_SECTORS');
          }}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Todos os Setores</span>
            <Globe className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-xl font-bold text-purple-700 dark:text-purple-400 mt-1">
            {kpis.allSectors}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            clearFilters();
            setFilterOrigin('PROCESS');
          }}
          className="surface-card-hover p-3.5 text-left"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>De Processos</span>
            <Workflow className="w-4 h-4 text-teal-500" />
          </div>
          <div className="text-xl font-bold text-teal-700 dark:text-teal-400 mt-1">
            {kpis.fromProcess}
          </div>
        </button>
      </div>

      {/* Barra de Filtros */}
      <div className="surface-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-2.5">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Buscar por código, título, arquivo, setor ou processo..."
              className="w-full pl-9 pr-3 py-2 text-xs input-clean"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 text-xs input-clean"
          >
            <option value="">Todos os tipos</option>
            {PROCESS_DOC_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROCESS_DOC_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="px-3 py-2 text-xs input-clean"
          >
            <option value="">Todos os setores</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} (+ Gerais)
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 text-xs input-clean"
          >
            <option value="">Todos os status</option>
            {PROCESS_DOC_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROCESS_DOC_STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            value={filterReview}
            onChange={(e) => setFilterReview(e.target.value)}
            className="px-3 py-2 text-xs input-clean"
          >
            <option value="">Prazo de revisão (todos)</option>
            <option value="EXPIRED">Revisão Vencida</option>
            <option value="DUE_SOON">Vence em até 30 dias</option>
            <option value="OK">Em dia</option>
            <option value="NONE">Sem prazo definido</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterScope}
              onChange={(e) => setFilterScope(e.target.value)}
              className="px-2.5 py-1.5 text-[11px] input-clean"
            >
              <option value="">Abrangência: Todas</option>
              <option value="ALL_SECTORS">Apenas Todos os Setores (Institucional)</option>
              <option value="SPECIFIC">Apenas Setor Específico</option>
            </select>

            <select
              value={filterOrigin}
              onChange={(e) => setFilterOrigin(e.target.value)}
              className="px-2.5 py-1.5 text-[11px] input-clean"
            >
              <option value="">Origem: Todos</option>
              <option value="PROCESS">Vinculados a Processos</option>
              <option value="STANDALONE">Documentos Gerais (sem processo)</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <span className="text-slate-500">
            Exibindo <strong>{filteredDocs.length}</strong> de {allDocs.length} documentos
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}

      {/* Lista Mestra de Documentos */}
      {loading ? (
        <div className="surface-card p-10 text-center text-xs text-slate-500">
          Carregando Lista Mestra de Documentos...
        </div>
      ) : allDocs.length === 0 ? (
        <div className="surface-card p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
            <FileCheck2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Nenhum documento cadastrado ainda
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Cadastre manuais institucionais (ex.: Manual de Conduta para todos os setores), políticas, protocolos ou POPs. Os arquivos anexados nos processos também aparecerão automaticamente aqui.
            </p>
          </div>
          {canMutate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Primeiro Documento
            </button>
          )}
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="surface-card p-8 text-center text-xs text-slate-500 space-y-2">
          <p>Nenhum documento encontrado com os filtros atuais.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="text-indigo-600 hover:underline font-semibold"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 min-w-[260px]">Documento / Arquivo</th>
                  <th className="py-3 px-3 min-w-[170px]">Setor & Abrangência</th>
                  <th className="py-3 px-3 min-w-[160px]">Processo Vinculado</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 whitespace-nowrap">Prazo de Revisão</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {filteredDocs.map((doc) => {
                  const rev = getReviewState(doc);
                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 align-top"
                    >
                      {/* Documento */}
                      <td className="py-3 px-4 space-y-1">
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
                        </div>
                        <div className="font-bold text-slate-900 dark:text-white text-xs sm:text-[13px]">
                          {doc.title}
                        </div>
                        {doc.notes && (
                          <div className="text-[11px] text-slate-500 line-clamp-2">
                            {doc.notes}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-400 pt-0.5">
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                            <FileText className="w-3 h-3" />
                            {doc.originalName} ({formatBytes(doc.sizeBytes)})
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-mono" title={`SHA-256: ${doc.sha256Hash}`}>
                            <ShieldCheck className="w-3 h-3 text-emerald-500" />
                            {doc.sha256Hash.slice(0, 10)}…
                          </span>
                          <span>
                            {doc.uploadedByName ? `${doc.uploadedByName} • ` : ''}
                            {formatDateTimeBr(doc.updatedAt)}
                          </span>
                        </div>
                      </td>

                      {/* Setor Responsável & Abrangência */}
                      <td className="py-3 px-3 space-y-1.5">
                        {doc.appliesToAllDepartments && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300">
                            <Globe className="w-3 h-3" />
                            Todos os Setores
                          </span>
                        )}
                        {doc.departmentName ? (
                          <div className="inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 font-medium">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {doc.appliesToAllDepartments
                                ? `Resp.: ${doc.departmentName}`
                                : doc.departmentName}
                            </span>
                          </div>
                        ) : (
                          !doc.appliesToAllDepartments && (
                            <span className="text-slate-400">—</span>
                          )
                        )}
                      </td>

                      {/* Processo Vinculado */}
                      <td className="py-3 px-3">
                        {doc.processId ? (
                          <Link
                            to={`/quality/processes/${doc.processId}`}
                            className="inline-flex flex-col gap-0.5 group"
                          >
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 group-hover:underline">
                              <Workflow className="w-3 h-3" />
                              {doc.processCode || 'Ver processo'}
                            </span>
                            {doc.processName && (
                              <span className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                                {doc.processName}
                              </span>
                            )}
                          </Link>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            Documento Geral
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${DOC_STATUS_BADGE[doc.status]}`}
                        >
                          {PROCESS_DOC_STATUS_LABELS[doc.status]}
                        </span>
                      </td>

                      {/* Prazo de Revisão */}
                      <td className="py-3 px-3 whitespace-nowrap space-y-1">
                        <div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${rev.badgeClass}`}
                          >
                            <Calendar className="w-3 h-3" />
                            {rev.label}
                          </span>
                        </div>
                        {doc.reviewDueDate && (
                          <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            {formatDateBr(doc.reviewDueDate)}
                          </div>
                        )}
                        {doc.reviewCycleMonths && (
                          <div className="text-[10px] text-slate-400">
                            A cada {doc.reviewCycleMonths} meses
                          </div>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownload(doc)}
                            className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300"
                            title="Baixar arquivo"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canMutate && (
                            <>
                              <button
                                type="button"
                                onClick={() => openNewVersionModal(doc)}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300"
                                title="Enviar nova versão do arquivo"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(doc)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                title="Editar metadados"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(doc)}
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                title="Excluir documento"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL NOVO DOCUMENTO */}
      {createOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Cadastrar Novo Documento
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Manuais, políticas, protocolos, POPs, ITs, checklists e formulários (até 25 MB).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              {/* Upload de Arquivo */}
              <label className="block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-center cursor-pointer transition-colors">
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setSelectedFile(file);
                    if (file && !createForm.title.trim()) {
                      setCreateForm((prev) => ({
                        ...prev,
                        title: file.name.replace(/\.[^.]+$/, ''),
                      }));
                    }
                  }}
                />
                <Upload className="w-6 h-6 mx-auto text-emerald-600 mb-1" />
                {selectedFile ? (
                  <div className="text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {selectedFile.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatBytes(selectedFile.size)} • Clique para trocar
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Clique para selecionar o arquivo</strong> (PDF, DOCX, XLSX, imagens...)
                  </div>
                )}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Tipo do Documento *</label>
                  <select
                    value={createForm.docType}
                    onChange={(e) =>
                      handleCreateDocTypeChange(e.target.value as ProcessDocType)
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
                    value={createForm.docCode}
                    onChange={(e) => setCreateForm({ ...createForm, docCode: e.target.value })}
                    placeholder="Ex.: MAN-INST-001, POP-REC-002"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Título do Documento *</label>
                <input
                  type="text"
                  required
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="Ex.: Manual de Conduta e Ética Institucional"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              {/* Abrangência: Todos os Setores vs Setor Responsável */}
              <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-900/70 p-3 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={createForm.appliesToAllDepartments}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        appliesToAllDepartments: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded accent-purple-600"
                  />
                  <span>
                    <strong className="text-purple-900 dark:text-purple-200 flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5" />
                      Aplica-se a Todos os Setores (Documento Institucional)
                    </strong>
                    <span className="block text-[11px] text-slate-600 dark:text-slate-400">
                      Marque para documentos gerais como Manual de Conduta, Política de Qualidade, Regimento Interno etc.
                    </span>
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      Setor Responsável {createForm.appliesToAllDepartments ? '(gestor/dono)' : '*'}
                    </label>
                    <select
                      required={!createForm.appliesToAllDepartments}
                      value={createForm.departmentId}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, departmentId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">
                        {createForm.appliesToAllDepartments
                          ? 'Todos os Setores (sem setor único)'
                          : 'Selecione o setor responsável...'}
                      </option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      Vincular a um Processo (opcional)
                    </label>
                    <select
                      value={createForm.processId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        const proc = processes.find((p) => p.id === pid);
                        setCreateForm((prev) => ({
                          ...prev,
                          processId: pid,
                          departmentId: proc ? proc.departmentId : prev.departmentId,
                        }));
                      }}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">Nenhum (Documento Geral)</option>
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Versão, Status e Prazo de Revisão */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Periodicidade / Prazo de Revisão</label>
                  <select
                    value={createForm.reviewCycleMonths}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateForm((prev) => ({
                        ...prev,
                        reviewCycleMonths: val,
                        reviewDueDate: val ? addMonthsIsoDate(Number(val)) : prev.reviewDueDate,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {REVIEW_CYCLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Data da Próxima Revisão</label>
                  <input
                    type="date"
                    value={createForm.reviewDueDate}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, reviewDueDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Versão</label>
                  <input
                    type="text"
                    value={createForm.version}
                    onChange={(e) => setCreateForm({ ...createForm, version: e.target.value })}
                    placeholder="1.0"
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={createForm.status}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        status: e.target.value as ProcessDocStatus,
                      })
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
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Observações / Resumo</label>
                <textarea
                  rows={2}
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  placeholder="Opcional: escopo, aprovação ou observações de revisão..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating || !selectedFile}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {creating ? 'Enviando...' : 'Cadastrar Documento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR DOCUMENTO */}
      {editingDoc && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Editar Documento
              </h3>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

              <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-900/70 p-3 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-purple-900 dark:text-purple-200">
                  <input
                    type="checkbox"
                    checked={editForm.appliesToAllDepartments}
                    onChange={(e) =>
                      setEditForm({ ...editForm, appliesToAllDepartments: e.target.checked })
                    }
                    className="rounded accent-purple-600"
                  />
                  <Globe className="w-3.5 h-3.5" />
                  Aplica-se a Todos os Setores (Institucional)
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Setor Responsável</label>
                    <select
                      required={!editForm.appliesToAllDepartments}
                      value={editForm.departmentId}
                      onChange={(e) => setEditForm({ ...editForm, departmentId: e.target.value })}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">
                        {editForm.appliesToAllDepartments
                          ? 'Todos os Setores'
                          : 'Selecione o setor...'}
                      </option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Processo Vinculado</label>
                    <select
                      value={editForm.processId}
                      onChange={(e) => setEditForm({ ...editForm, processId: e.target.value })}
                      className="w-full px-3 py-2 text-xs input-clean"
                    >
                      <option value="">Nenhum (Documento Geral)</option>
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Periodicidade de Revisão</label>
                  <select
                    value={editForm.reviewCycleMonths}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditForm((prev) => ({
                        ...prev,
                        reviewCycleMonths: val,
                        reviewDueDate: val ? addMonthsIsoDate(Number(val)) : prev.reviewDueDate,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {REVIEW_CYCLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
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

              <div className="grid grid-cols-2 gap-3">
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
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SUBIR NOVA VERSÃO DO ARQUIVO */}
      {versionDoc && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Enviar Nova Versão do Documento
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {versionDoc.title} (atual: v{versionDoc.version})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVersionDoc(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReplaceFileSubmit} className="space-y-3">
              <label className="block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-center cursor-pointer">
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => setNewVersionFile(e.target.files?.[0] || null)}
                />
                <RefreshCw className="w-5 h-5 mx-auto text-emerald-600 mb-1" />
                {newVersionFile ? (
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {newVersionFile.name} ({formatBytes(newVersionFile.size)})
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Clique para selecionar o novo arquivo revisado
                  </div>
                )}
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Nova Versão *</label>
                  <input
                    type="text"
                    required
                    value={versionForm.version}
                    onChange={(e) => setVersionForm({ ...versionForm, version: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={versionForm.status}
                    onChange={(e) =>
                      setVersionForm({
                        ...versionForm,
                        status: e.target.value as ProcessDocStatus,
                      })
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
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Nova Data de Revisão</label>
                <input
                  type="date"
                  value={versionForm.reviewDueDate}
                  onChange={(e) =>
                    setVersionForm({ ...versionForm, reviewDueDate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Notas desta Revisão</label>
                <textarea
                  rows={2}
                  value={versionForm.notes}
                  onChange={(e) => setVersionForm({ ...versionForm, notes: e.target.value })}
                  placeholder="O que mudou nesta revisão?"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVersionDoc(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={replacingFile || !newVersionFile}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {replacingFile ? 'Enviando...' : 'Publicar Nova Versão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
