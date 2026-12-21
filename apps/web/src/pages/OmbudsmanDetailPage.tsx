import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ListChecks,
  Mail,
  MessageSquareHeart,
  Phone,
  PhoneCall,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  User,
  Workflow,
  X,
} from 'lucide-react';
import {
  DepartmentDto,
  NC_ACTION_STATUS_LABELS,
  NC_ACTION_STATUSES,
  NcActionStatus,
  OMBUDSMAN_ACTION_TYPE_LABELS,
  OMBUDSMAN_ACTION_TYPES,
  OMBUDSMAN_CHANNEL_LABELS,
  OMBUDSMAN_CONTACT_CHANNEL_LABELS,
  OMBUDSMAN_CONTACT_CHANNELS,
  OMBUDSMAN_CONTACT_STATUS_LABELS,
  OMBUDSMAN_CONTACT_STATUSES,
  OMBUDSMAN_SATISFACTION_LABELS,
  OMBUDSMAN_SATISFACTIONS,
  OMBUDSMAN_STAGE_LABELS,
  OMBUDSMAN_STAGES,
  OMBUDSMAN_TYPE_LABELS,
  OmbudsmanActionType,
  OmbudsmanContactChannel,
  OmbudsmanContactStatus,
  OmbudsmanDetailDto,
  OmbudsmanSatisfaction,
  OmbudsmanStage,
  PRIORITY_LABELS,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr, PRIORITY_BADGE_CLASSES } from '../lib/format';
import { SearchableUserSelect, SelectableUser } from '../components/SearchableUserSelect';

const ACTION_STATUS_BADGE: Record<NcActionStatus, string> = {
  PENDENTE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  CONCLUIDA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
};

const SATISFACTION_BADGE: Record<OmbudsmanSatisfaction, string> = {
  SATISFEITO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  PARCIALMENTE_SATISFEITO:
    'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  INSATISFEITO: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  NAO_INFORMADO: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export const OmbudsmanDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { canMutate } = useAuth();

  const [record, setRecord] = useState<OmbudsmanDetailDto | null>(null);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [users, setUsers] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form Encaminhar ao Setor
  const [forwardOpen, setForwardOpen] = useState(false);
  const [forwardForm, setForwardForm] = useState({
    departmentId: '',
    responsibleUserId: '',
    responseDueDate: '',
    forwardingNotes: '',
  });
  const [forwarding, setForwarding] = useState(false);

  // Form Análise do Setor
  const [analysisText, setAnalysisText] = useState('');
  const [savingAnalysis, setSavingAnalysis] = useState(false);

  // Modal Nova Ação
  const [actionOpen, setActionOpen] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [actionForm, setActionForm] = useState({
    actionType: 'CORRETIVA' as OmbudsmanActionType,
    title: '',
    description: '',
    responsibleUserId: '',
    dueDate: '',
    status: 'PENDENTE' as NcActionStatus,
  });

  // Modal Registrar Contato com Paciente
  const [contactOpen, setContactOpen] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    contactChannel: 'TELEFONE' as OmbudsmanContactChannel,
    contactStatus: 'REALIZADO_SUCESSO' as OmbudsmanContactStatus,
    contactedAt: new Date().toISOString().slice(0, 16),
    summary: '',
    patientSatisfaction: 'SATISFEITO' as OmbudsmanSatisfaction,
  });

  // Modal Concluir Manifestação
  const [closeOpen, setCloseOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeForm, setCloseForm] = useState({
    closingNotes: '',
    patientSatisfaction: 'SATISFEITO' as OmbudsmanSatisfaction,
  });

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 4500);
  };

  const loadRecord = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}`);
      setRecord(data);
      setAnalysisText(data.sectorAnalysis || '');
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar manifestação.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadRecord();
  }, [loadRecord]);

  useEffect(() => {
    Promise.all([
      apiFetch<DepartmentDto[]>('/catalog/departments'),
      apiFetch<SelectableUser[]>('/users/directory'),
    ])
      .then(([d, u]) => {
        setDepartments(d.filter((x) => x.isActive));
        setUsers(u || []);
      })
      .catch(() => {});
  }, []);

  const openForwardModal = () => {
    if (!record) return;
    setForwardForm({
      departmentId: record.departmentId || '',
      responsibleUserId: record.responsibleUserId || '',
      responseDueDate: record.responseDueDate ? record.responseDueDate.slice(0, 10) : '',
      forwardingNotes: record.forwardingNotes || '',
    });
    setForwardOpen(true);
  };

  const handleForwardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setForwarding(true);
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}/forward`, {
        method: 'POST',
        body: JSON.stringify({
          ...forwardForm,
          responsibleUserId: forwardForm.responsibleUserId || null,
          responseDueDate: forwardForm.responseDueDate
            ? new Date(forwardForm.responseDueDate).toISOString()
            : null,
        }),
      });
      setRecord(updated);
      setForwardOpen(false);
      flash('Manifestação encaminhada ao setor com notificação enviada!');
    } catch (err: any) {
      setError(err.message || 'Falha ao encaminhar.');
    } finally {
      setForwarding(false);
    }
  };

  const handleSaveAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingAnalysis(true);
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(
        `/quality-ombudsman/${id}/sector-analysis`,
        {
          method: 'POST',
          body: JSON.stringify({ sectorAnalysis: analysisText }),
        },
      );
      setRecord(updated);
      flash('Análise do setor registrada e equipe da Qualidade notificada!');
    } catch (err: any) {
      setError(err.message || 'Falha ao salvar análise do setor.');
    } finally {
      setSavingAnalysis(false);
    }
  };

  const handleCreateAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingAction(true);
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}/actions`, {
        method: 'POST',
        body: JSON.stringify({
          ...actionForm,
          responsibleUserId: actionForm.responsibleUserId || null,
          dueDate: actionForm.dueDate ? new Date(actionForm.dueDate).toISOString() : null,
        }),
      });
      setRecord(updated);
      setActionOpen(false);
      setActionForm({
        actionType: 'CORRETIVA',
        title: '',
        description: '',
        responsibleUserId: '',
        dueDate: '',
        status: 'PENDENTE',
      });
      flash('Ação registrada na manifestação!');
    } catch (err: any) {
      setError(err.message || 'Falha ao registrar ação.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleQuickActionStatus = async (actionId: string, status: NcActionStatus) => {
    if (!id) return;
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(
        `/quality-ombudsman/${id}/actions/${actionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      );
      setRecord(updated);
      if (updated.stage === 'AGUARDANDO_CONTATO_PACIENTE') {
        flash('Todas as ações foram concluídas! Agora registre o contato com o paciente para encerrar.');
      }
    } catch (err: any) {
      setError(err.message || 'Falha ao atualizar status da ação.');
    }
  };

  const handleDeleteAction = async (actionId: string) => {
    if (!id || !window.confirm('Remover esta ação?')) return;
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(
        `/quality-ombudsman/${id}/actions/${actionId}`,
        { method: 'DELETE' },
      );
      setRecord(updated);
      flash('Ação removida.');
    } catch (err: any) {
      setError(err.message || 'Falha ao remover ação.');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingContact(true);
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}/contacts`, {
        method: 'POST',
        body: JSON.stringify({
          ...contactForm,
          contactedAt: contactForm.contactedAt
            ? new Date(contactForm.contactedAt).toISOString()
            : new Date().toISOString(),
        }),
      });
      setRecord(updated);
      setContactOpen(false);
      setContactForm({
        contactChannel: 'TELEFONE',
        contactStatus: 'REALIZADO_SUCESSO',
        contactedAt: new Date().toISOString().slice(0, 16),
        summary: '',
        patientSatisfaction: 'SATISFEITO',
      });
      flash('Contato com o paciente registrado com sucesso!');
    } catch (err: any) {
      setError(err.message || 'Falha ao registrar contato.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!id || !window.confirm('Remover este registro de contato?')) return;
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(
        `/quality-ombudsman/${id}/contacts/${contactId}`,
        { method: 'DELETE' },
      );
      setRecord(updated);
      flash('Registro de contato removido.');
    } catch (err: any) {
      setError(err.message || 'Falha ao remover contato.');
    }
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setClosing(true);
    setError(null);
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}/close`, {
        method: 'POST',
        body: JSON.stringify(closeForm),
      });
      setRecord(updated);
      setCloseOpen(false);
      flash('Manifestação da Ouvidoria concluída com sucesso!');
    } catch (err: any) {
      setError(err.message || 'Não foi possível concluir a manifestação.');
    } finally {
      setClosing(false);
    }
  };

  const handleReopen = async () => {
    if (!id) return;
    const reason = window.prompt('Motivo para reabrir a manifestação:');
    if (reason === null) return;
    try {
      const updated = await apiFetch<OmbudsmanDetailDto>(`/quality-ombudsman/${id}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setRecord(updated);
      flash('Manifestação reaberta.');
    } catch (err: any) {
      setError(err.message || 'Falha ao reabrir.');
    }
  };

  if (loading) {
    return (
      <div className="surface-card p-10 text-center text-xs text-slate-500">
        Carregando manifestação da Ouvidoria...
      </div>
    );
  }

  if (!record) {
    return (
      <div className="surface-card p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-600">{error || 'Registro não encontrado.'}</p>
        <Link to="/quality/ombudsman" className="text-xs text-indigo-600 hover:underline">
          Voltar para Ouvidoria
        </Link>
      </div>
    );
  }

  const stageIndex = OMBUDSMAN_STAGES.indexOf(record.stage);
  const isClosed = record.stage === 'CONCLUIDA';
  const hasProcess = Boolean(record.processId);
  const hasAction = record.actions.length > 0;
  const hasContact = record.contacts.length > 0;
  const readyToClose = hasProcess && hasAction && hasContact;

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Stepper de Etapas */}
      <div className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <Link
              to="/quality/ombudsman"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-emerald-600"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Ouvidoria
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70">
                {record.code}
              </span>
              <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {OMBUDSMAN_TYPE_LABELS[record.manifestationType]}
              </span>
              <span
                className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${PRIORITY_BADGE_CLASSES[record.priority]}`}
              >
                {PRIORITY_LABELS[record.priority]}
              </span>
              <span className="text-xs text-slate-500">
                Canal: {OMBUDSMAN_CHANNEL_LABELS[record.channel]}
              </span>
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {record.title}
            </h1>
          </div>

          {/* Ações Principais da Qualidade */}
          {canMutate && record.isQualityMember && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isClosed ? (
                <>
                  <button
                    type="button"
                    onClick={openForwardModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 hover:bg-sky-100 text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {record.forwardedAt ? 'Reencaminhar Setor' : 'Encaminhar p/ Setor'}
                  </button>

                  <button
                    type="button"
                    disabled={!readyToClose}
                    onClick={() => {
                      setCloseForm({
                        closingNotes: record.closingNotes || '',
                        patientSatisfaction: record.patientSatisfaction || 'SATISFEITO',
                      });
                      setCloseOpen(true);
                    }}
                    title={
                      readyToClose
                        ? 'Concluir manifestação'
                        : 'Cumpra os 3 requisitos (processo, ação e contato com o paciente) para concluir'
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-45"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Concluir Manifestação
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleReopen}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reabrir Manifestação
                </button>
              )}
            </div>
          )}
        </div>

        {/* Barra de Etapas (5 passos) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
          {OMBUDSMAN_STAGES.map((st: OmbudsmanStage, idx: number) => {
            const done = idx < stageIndex || isClosed;
            const current = idx === stageIndex && !isClosed;
            return (
              <div
                key={st}
                className={`rounded-xl px-3 py-2 border text-[11px] flex items-center gap-2 ${
                  current
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-600 dark:text-emerald-200 font-bold'
                    : done
                      ? 'bg-emerald-50/40 border-emerald-200/70 text-emerald-700 dark:bg-emerald-950/20 dark:border-emerald-900 dark:text-emerald-400 font-semibold'
                      : 'bg-slate-50/70 border-slate-200/70 text-slate-400 dark:bg-slate-950/50 dark:border-slate-800'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                    current || done
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {done ? '✓' : idx + 1}
                </span>
                <span className="truncate">{OMBUDSMAN_STAGE_LABELS[st]}</span>
              </div>
            );
          })}
        </div>

        {/* Checklist Obrigatório de Encerramento */}
        <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700 dark:text-slate-200">
            Requisitos para Conclusão:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                hasProcess
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              {hasProcess ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              1. Processo vinculado
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                hasAction
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {hasAction ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              2. Ação gerada ({record.actions.length})
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                hasContact
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {hasContact ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              3. Contato c/ paciente ({record.contacts.length})
            </span>
          </div>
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

      {/* Banner se Concluída */}
      {isClosed && (
        <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300/80 dark:border-emerald-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Manifestação Concluída
            </div>
            {record.closingNotes && (
              <p className="text-xs text-emerald-900/90 dark:text-emerald-200/90">
                {record.closingNotes}
              </p>
            )}
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
              Concluída por <strong>{record.closedByName || 'Qualidade'}</strong> em{' '}
              {formatDateTimeBr(record.closedAt)}
            </div>
          </div>
          {record.patientSatisfaction && (
            <span
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${SATISFACTION_BADGE[record.patientSatisfaction]}`}
            >
              Satisfação: {OMBUDSMAN_SATISFACTION_LABELS[record.patientSatisfaction]}
            </span>
          )}
        </div>
      )}

      {/* Conteúdo Principal em 2 Colunas */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5 items-start">
        <div className="space-y-5">
          {/* 1. Dados do Paciente & Relato */}
          <section className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquareHeart className="w-4 h-4 text-emerald-600" />
              Relato do Paciente
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Paciente</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{record.patientName}</span>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Telefone / WhatsApp</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{record.patientPhone || 'Não informado'}</span>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">E-mail</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{record.patientEmail || 'Não informado'}</span>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Prontuário</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {record.patientRecordCode || '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3.5 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {record.description}
            </div>

            {record.forwardingNotes && (
              <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 p-3 text-xs">
                <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                  Orientações da Qualidade ao Setor
                </div>
                <div className="text-slate-700 dark:text-slate-200 mt-0.5">
                  {record.forwardingNotes}
                </div>
              </div>
            )}
          </section>

          {/* 2. Análise do Setor */}
          <section className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-sky-600" />
                Análise / Parecer do Setor ({record.departmentName || 'Não encaminhado'})
              </h2>
              {record.sectorAnalyzedAt && (
                <span className="text-[11px] text-slate-400">
                  Atualizado em {formatDateTimeBr(record.sectorAnalyzedAt)}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveAnalysis} className="space-y-2.5">
              <textarea
                rows={3}
                disabled={!canMutate || isClosed}
                value={analysisText}
                onChange={(e) => setAnalysisText(e.target.value)}
                placeholder="Descreva a apuração realizada pelo setor sobre a manifestação do paciente..."
                className="w-full px-3 py-2 text-xs input-clean"
              />
              {canMutate && !isClosed && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAnalysis || analysisText.trim().length < 5}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-45"
                  >
                    {savingAnalysis ? 'Salvando...' : 'Salvar Análise do Setor'}
                  </button>
                </div>
              )}
            </form>
          </section>

          {/* 3. Ações Geradas */}
          <section className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-violet-600" />
                  Ações Geradas ({record.actions.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Toda manifestação deve gerar ao menos uma ação (corretiva, preventiva, treinamento, melhoria de processo ou reconhecimento).
                </p>
              </div>
              {canMutate && !isClosed && (
                <button
                  type="button"
                  onClick={() => setActionOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Gerar Ação
                </button>
              )}
            </div>

            {record.actions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                Nenhuma ação gerada ainda. Clique em <strong>Gerar Ação</strong> para registrar o desdobramento desta manifestação.
              </div>
            ) : (
              <div className="space-y-2.5">
                {record.actions.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300">
                          {OMBUDSMAN_ACTION_TYPE_LABELS[act.actionType]}
                        </span>
                        {act.dueDate && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                            <Calendar className="w-3 h-3" />
                            Prazo: {formatDateBr(act.dueDate)}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {act.title}
                      </div>
                      {act.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {act.description}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                        {act.responsibleUserName && <span>Resp.: {act.responsibleUserName}</span>}
                        {act.completedAt && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Concluída em {formatDateTimeBr(act.completedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        disabled={!canMutate || isClosed}
                        value={act.status}
                        onChange={(e) =>
                          handleQuickActionStatus(act.id, e.target.value as NcActionStatus)
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${ACTION_STATUS_BADGE[act.status]}`}
                      >
                        {NC_ACTION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {NC_ACTION_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                      {canMutate && !isClosed && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAction(act.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Remover ação"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Registro de Contato / Devolutiva com o Paciente */}
          <section className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-emerald-600" />
                  Registro de Contato com o Paciente ({record.contacts.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Obrigatório para concluir a manifestação: documente a devolutiva ao paciente que abriu o registro.
                </p>
              </div>
              {canMutate && !isClosed && (
                <button
                  type="button"
                  onClick={() => {
                    setContactForm({
                      contactChannel: record.patientPhone ? 'TELEFONE' : 'EMAIL',
                      contactStatus: 'REALIZADO_SUCESSO',
                      contactedAt: new Date().toISOString().slice(0, 16),
                      summary: '',
                      patientSatisfaction: 'SATISFEITO',
                    });
                    setContactOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Registrar Contato
                </button>
              )}
            </div>

            {record.contacts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 p-6 text-center text-xs text-amber-900 dark:text-amber-200">
                Nenhum contato com o paciente registrado ainda. Registre o retorno/devolutiva ao paciente para liberar a conclusão.
              </div>
            ) : (
              <div className="space-y-2.5">
                {record.contacts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/60 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                          {OMBUDSMAN_CONTACT_CHANNEL_LABELS[c.contactChannel]}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          {OMBUDSMAN_CONTACT_STATUS_LABELS[c.contactStatus]}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${SATISFACTION_BADGE[c.patientSatisfaction]}`}
                        >
                          {OMBUDSMAN_SATISFACTION_LABELS[c.patientSatisfaction]}
                        </span>
                      </div>

                      {canMutate && record.isQualityMember && !isClosed && (
                        <button
                          type="button"
                          onClick={() => handleDeleteContact(c.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Remover contato"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {c.summary}
                    </p>

                    <div className="text-[10px] text-slate-500">
                      Realizado por <strong>{c.contactedByName || 'Equipe'}</strong> em{' '}
                      {formatDateTimeBr(c.contactedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Coluna Lateral: Processo Relacionado + Linha do Tempo */}
        <aside className="space-y-4">
          <div className="surface-card p-4 space-y-3 text-xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Vínculos & Prazos
            </h3>

            <div className="space-y-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Processo Relacionado
                </div>
                {record.processId ? (
                  <Link
                    to={`/quality/processes/${record.processId}`}
                    className="mt-1 flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-400"
                  >
                    <Workflow className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        {record.processCode}
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 font-medium">
                        {record.processName}
                      </div>
                    </div>
                  </Link>
                ) : (
                  <span className="text-rose-600 font-semibold">Não vinculado</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Setor Encaminhado</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                    {record.departmentName || '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400">Responsável</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                    {record.responsibleUserName || 'Setor'}
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-[11px] text-slate-500 pt-1">
                {record.occurrenceDate && (
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Ocorrência: <strong>{formatDateTimeBr(record.occurrenceDate)}</strong>
                  </div>
                )}
                {record.responseDueDate && (
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Prazo SLA: <strong>{formatDateBr(record.responseDueDate)}</strong>
                  </div>
                )}
                <div>
                  Registrada por <strong>{record.createdByName || 'Qualidade'}</strong> em{' '}
                  {formatDateTimeBr(record.createdAt)}
                </div>
              </div>
            </div>
          </div>

          {/* Linha do Tempo */}
          <div className="surface-card p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Linha do Tempo ({record.timeline.length})
            </h3>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {record.timeline.map((t) => (
                <div
                  key={t.id}
                  className="relative pl-4 border-l-2 border-emerald-200 dark:border-emerald-900 space-y-0.5 text-xs"
                >
                  <span className="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-emerald-500" />
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {t.actorLabel}
                    <span className="ml-1.5 font-normal text-[10px] text-slate-400">
                      {formatDateTimeBr(t.createdAt)}
                    </span>
                  </div>
                  {t.toStage && (
                    <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Etapa: {OMBUDSMAN_STAGE_LABELS[t.toStage]}
                    </div>
                  )}
                  {t.notes && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* MODAL ENCAMINHAR AO SETOR */}
      {forwardOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Encaminhar Manifestação ao Setor
              </h3>
              <button
                type="button"
                onClick={() => setForwardOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleForwardSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Setor Destino *</label>
                <select
                  required
                  value={forwardForm.departmentId}
                  onChange={(e) =>
                    setForwardForm({ ...forwardForm, departmentId: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                >
                  <option value="">Selecione o setor...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Responsável (opcional)</label>
                <SearchableUserSelect
                  users={users}
                  value={forwardForm.responsibleUserId}
                  onChange={(uid) =>
                    setForwardForm({ ...forwardForm, responsibleUserId: uid })
                  }
                  emptyLabel="Equipe do setor"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Prazo de Resposta</label>
                <input
                  type="date"
                  value={forwardForm.responseDueDate}
                  onChange={(e) =>
                    setForwardForm({ ...forwardForm, responseDueDate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Orientações da Qualidade</label>
                <textarea
                  rows={3}
                  value={forwardForm.forwardingNotes}
                  onChange={(e) =>
                    setForwardForm({ ...forwardForm, forwardingNotes: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForwardOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={forwarding}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {forwarding ? 'Encaminhando...' : 'Encaminhar Agora'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL GERAR AÇÃO */}
      {actionOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Gerar Ação a partir da Manifestação
              </h3>
              <button
                type="button"
                onClick={() => setActionOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAction} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Tipo de Ação</label>
                  <select
                    value={actionForm.actionType}
                    onChange={(e) =>
                      setActionForm({
                        ...actionForm,
                        actionType: e.target.value as OmbudsmanActionType,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {OMBUDSMAN_ACTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {OMBUDSMAN_ACTION_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status Inicial</label>
                  <select
                    value={actionForm.status}
                    onChange={(e) =>
                      setActionForm({
                        ...actionForm,
                        status: e.target.value as NcActionStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {NC_ACTION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {NC_ACTION_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">O que será feito? *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={actionForm.title}
                  onChange={(e) => setActionForm({ ...actionForm, title: e.target.value })}
                  placeholder="Ex.: Reforçar treinamento de acolhimento da recepção e revisar fluxo de senha"
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Detalhamento</label>
                <textarea
                  rows={3}
                  value={actionForm.description}
                  onChange={(e) => setActionForm({ ...actionForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Responsável pela Ação</label>
                  <SearchableUserSelect
                    users={users}
                    value={actionForm.responsibleUserId}
                    onChange={(uid) =>
                      setActionForm({ ...actionForm, responsibleUserId: uid })
                    }
                    emptyLabel="Não definido"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Prazo</label>
                  <input
                    type="date"
                    value={actionForm.dueDate}
                    onChange={(e) => setActionForm({ ...actionForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActionOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingAction ? 'Salvando...' : 'Salvar Ação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR CONTATO COM O PACIENTE */}
      {contactOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300">
                  <PhoneCall className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Registrar Contato com o Paciente
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Paciente: {record.patientName}
                    {record.patientPhone ? ` • ${record.patientPhone}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setContactOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddContact} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Canal de Contato</label>
                  <select
                    value={contactForm.contactChannel}
                    onChange={(e) =>
                      setContactForm({
                        ...contactForm,
                        contactChannel: e.target.value as OmbudsmanContactChannel,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {OMBUDSMAN_CONTACT_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {OMBUDSMAN_CONTACT_CHANNEL_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Data e Hora do Contato</label>
                  <input
                    type="datetime-local"
                    value={contactForm.contactedAt}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, contactedAt: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Resultado do Contato</label>
                  <select
                    value={contactForm.contactStatus}
                    onChange={(e) =>
                      setContactForm({
                        ...contactForm,
                        contactStatus: e.target.value as OmbudsmanContactStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {OMBUDSMAN_CONTACT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {OMBUDSMAN_CONTACT_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Percepção / Satisfação do Paciente
                  </label>
                  <select
                    value={contactForm.patientSatisfaction}
                    onChange={(e) =>
                      setContactForm({
                        ...contactForm,
                        patientSatisfaction: e.target.value as OmbudsmanSatisfaction,
                      })
                    }
                    className="w-full px-3 py-2 text-xs input-clean"
                  >
                    {OMBUDSMAN_SATISFACTIONS.map((s) => (
                      <option key={s} value={s}>
                        {OMBUDSMAN_SATISFACTION_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Resumo da Devolutiva / Retorno ao Paciente *
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  value={contactForm.summary}
                  onChange={(e) => setContactForm({ ...contactForm, summary: e.target.value })}
                  placeholder="Descreva o que foi explicado ao paciente, as ações informadas e a resposta dele..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContactOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingContact}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingContact ? 'Salvando...' : 'Registrar Contato'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONCLUIR MANIFESTAÇÃO */}
      {closeOpen && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Concluir Manifestação da Ouvidoria
              </h3>
              <button
                type="button"
                onClick={() => setCloseOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCloseSubmit} className="space-y-3">
              <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                Todos os requisitos obrigatórios (processo vinculado, ação gerada e contato com o paciente) foram atendidos.
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Satisfação Final do Paciente
                </label>
                <select
                  value={closeForm.patientSatisfaction}
                  onChange={(e) =>
                    setCloseForm({
                      ...closeForm,
                      patientSatisfaction: e.target.value as OmbudsmanSatisfaction,
                    })
                  }
                  className="w-full px-3 py-2 text-xs input-clean"
                >
                  {OMBUDSMAN_SATISFACTIONS.map((s) => (
                    <option key={s} value={s}>
                      {OMBUDSMAN_SATISFACTION_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Considerações Finais de Encerramento
                </label>
                <textarea
                  rows={3}
                  value={closeForm.closingNotes}
                  onChange={(e) => setCloseForm({ ...closeForm, closingNotes: e.target.value })}
                  placeholder="Resumo final da tratativa pela Qualidade..."
                  className="w-full px-3 py-2 text-xs input-clean"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCloseOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={closing}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {closing ? 'Concluindo...' : 'Confirmar Conclusão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
