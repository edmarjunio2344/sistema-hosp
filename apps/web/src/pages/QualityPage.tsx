import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  EyeOff,
  FileCheck2,
  Paperclip,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  NC_CLASSIFICATION_LABELS,
  NC_RISK_LABELS,
  NC_RISK_LEVELS,
  NC_STAGE_LABELS,
  NC_STAGES,
  NcRiskLevel,
  NcStage,
  QualityRecordSummaryDto,
} from '@rdt/shared';
import { apiFetch } from '../lib/api';
import { formatDateBr, formatDateTimeBr } from '../lib/format';
import { useAuth } from '../contexts/AuthContext';

const STAGE_BADGE: Record<NcStage, string> = {
  TRIAGEM_QUALIDADE: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  AGUARDANDO_ANALISE_SETOR: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  AGUARDANDO_VALIDACAO_QUALIDADE: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  DEVOLVIDA_AJUSTE: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  EM_EXECUCAO: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  VERIFICACAO_EFICACIA: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  ENCERRADA: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
};

const RISK_BADGE: Record<NcRiskLevel, string> = {
  BAIXO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  MODERADO: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ALTO: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  CRITICO: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

export const QualityPage: React.FC = () => {
  const { user } = useAuth();
  const isColaboradorOnly = user?.role === 'FUNCIONARIO';
  const navigate = useNavigate();
  const [items, setItems] = useState<QualityRecordSummaryDto[]>([]);
  const [isQualityMember, setIsQualityMember] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterStage, setFilterStage] = useState<string>('');
  const [filterRisk, setFilterRisk] = useState<string>('');
  const [searchQ, setSearchQ] = useState('');

  // Modal Nova Ocorrência / NC
  const [showCreate, setShowCreate] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [occurrenceLocation, setOccurrenceLocation] = useState('');
  const [occurrenceDate, setOccurrenceDate] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);
  const [createSuccessMsg, setCreateSuccessMsg] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterStage) params.set('stage', filterStage);
      if (filterRisk) params.set('riskLevel', filterRisk);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const res = await apiFetch<{ isQualityMember: boolean; items: QualityRecordSummaryDto[] }>(
        `/quality?${params.toString()}`,
      );
      setItems(res.items || []);
      setIsQualityMember(Boolean(res.isQualityMember));
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar registros da Qualidade.');
    } finally {
      setLoading(false);
    }
  }, [filterStage, filterRisk, searchQ]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const stageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of NC_STAGES) map[s] = 0;
    for (const item of items) {
      map[item.stage] = (map[item.stage] || 0) + 1;
    }
    return map;
  }, [items]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: string; code: string }>('/quality', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          occurrenceLocation,
          occurrenceDate: occurrenceDate ? new Date(occurrenceDate).toISOString() : undefined,
          isAnonymous,
        }),
      });

      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('stage', 'ABERTURA');
        await apiFetch(`/quality/${created.id}/evidences`, { method: 'POST', body: fd });
      }

      setShowCreate(false);
      setTitle('');
      setDescription('');
      setOccurrenceLocation('');
      setFiles([]);

      navigate(`/quality/${created.id}`);
      await loadRecords();
    } catch (err: any) {
      setError(err.message || 'Falha ao registrar ocorrência.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-indigo-600" />
            Qualidade & Não Conformidades (RNC)
          </h1>
          <p className="text-xs text-slate-500">
            Fluxo completo: Abertura (identificada ou anônima) → Triagem da Qualidade → Análise & Plano 5W2H → Validação → Execução → Verificação de Eficácia.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateSuccessMsg(null);
            if (isColaboradorOnly) setIsAnonymous(true);
            setShowCreate(true);
          }}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Registrar Ocorrência / NC
        </button>
      </div>

      {createSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>{createSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setCreateSuccessMsg(null)}
            className="text-emerald-700 hover:underline font-semibold"
          >
            Fechar
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Resumo por etapa */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {NC_STAGES.map((st) => {
          const active = filterStage === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStage(active ? '' : st)}
              className={`p-2.5 rounded-xl border text-left transition-all ${
                active
                  ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300'
              }`}
            >
              <div className="text-[10px] font-medium text-slate-500 line-clamp-1">
                {NC_STAGE_LABELS[st]}
              </div>
              <div className="text-lg font-bold mt-0.5">{stageCounts[st] || 0}</div>
            </button>
          );
        })}
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Buscar por código (RNC-...), título ou descrição..."
            className="w-full pl-8 pr-3 py-1.5 text-xs input-clean"
          />
        </div>
        <select
          value={filterStage}
          onChange={(e) => setFilterStage(e.target.value)}
          className="px-3 py-1.5 text-xs input-clean"
        >
          <option value="">Todas as etapas</option>
          {NC_STAGES.map((st) => (
            <option key={st} value={st}>
              {NC_STAGE_LABELS[st]}
            </option>
          ))}
        </select>
        <select
          value={filterRisk}
          onChange={(e) => setFilterRisk(e.target.value)}
          className="px-3 py-1.5 text-xs input-clean"
        >
          <option value="">Todos os riscos</option>
          {NC_RISK_LEVELS.map((r) => (
            <option key={r} value={r}>
              Risco {NC_RISK_LABELS[r]}
            </option>
          ))}
        </select>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="text-xs text-slate-500 py-8 text-center">Carregando ocorrências...</div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
          <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold">Nenhuma ocorrência encontrada</div>
          <p className="text-xs text-slate-500">
            Clique em "Registrar Ocorrência / NC" para abrir uma nova notificação (identificada ou anônima).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => (
            <Link
              key={item.id}
              to={`/quality/${item.id}`}
              className="block p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 transition-colors space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-600">{item.code}</span>
                  {item.isAnonymous && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <EyeOff className="w-3 h-3" />
                      Anônimo
                    </span>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STAGE_BADGE[item.stage]}`}
                >
                  {NC_STAGE_LABELS[item.stage]}
                </span>
              </div>

              <div className="font-semibold text-sm line-clamp-2">{item.title}</div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {item.classification && (
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                    {NC_CLASSIFICATION_LABELS[item.classification]}
                  </span>
                )}
                {item.riskLevel && (
                  <span
                    className={`px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 ${RISK_BADGE[item.riskLevel]}`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    Risco {NC_RISK_LABELS[item.riskLevel]}
                  </span>
                )}
                {item.targetDepartmentName && (
                  <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium">
                    Setor: {item.targetDepartmentName}
                  </span>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {item.responsibleUserName
                    ? `Resp.: ${item.responsibleUserName}`
                    : item.isAnonymous
                      ? 'Notificador protegido'
                      : `Aberto por ${item.reporterName || 'Colaborador'}`}
                </span>
                <div className="flex items-center gap-3">
                  {item.actionPlansCount > 0 && (
                    <span>
                      5W2H: {item.actionPlansCompleted}/{item.actionPlansCount}
                    </span>
                  )}
                  {item.responseDueDate && <span>Prazo: {formatDateBr(item.responseDueDate)}</span>}
                  <span>{formatDateTimeBr(item.createdAt)}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Modal Nova Ocorrência / Não Conformidade */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold">Registrar Ocorrência / Não Conformidade</h2>
                <p className="text-[11px] text-slate-500">
                  O registro cai diretamente na caixa de entrada do Setor de Qualidade para triagem.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Modo Identificado vs Anônimo */}
              <div>
                <label className="block font-semibold mb-1.5">Identificação do Relato</label>
                {isColaboradorOnly ? (
                  <div className="p-3 rounded-xl border border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 flex items-start gap-2.5">
                    <EyeOff className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Registro Anônimo Obrigatório</div>
                      <div className="text-[10px] text-slate-500">
                        Seu perfil de Colaborador registra ocorrências exclusivamente no modo anônimo (Cultura Justa). Você poderá acompanhar apenas a evolução dos registros que abrir.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAnonymous(false)}
                      className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                        !isAnonymous
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <UserCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Identificar-se</div>
                        <div className="text-[10px] text-slate-500">
                          Seu nome fica registrado para acompanhamento.
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAnonymous(true)}
                      className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-all ${
                        isAnonymous
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <EyeOff className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Registrar Anonimamente</div>
                        <div className="text-[10px] text-slate-500">
                          Oculta seus dados pessoais e de login (Cultura Justa).
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-medium mb-1">Título / Resumo do Desvio *</label>
                <input
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Divergência na identificação de prontuário na triagem"
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Local / Setor Onde Ocorreu</label>
                  <input
                    value={occurrenceLocation}
                    onChange={(e) => setOccurrenceLocation(e.target.value)}
                    placeholder="Ex.: Recepção 1º andar / Bloco Cirúrgico"
                    className="w-full px-3 py-2 input-clean"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Data e Hora da Ocorrência</label>
                  <input
                    type="datetime-local"
                    value={occurrenceDate}
                    onChange={(e) => setOccurrenceDate(e.target.value)}
                    className="w-full px-3 py-2 input-clean"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Descrição Detalhada do Ocorrido *</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descreva o que aconteceu, como foi identificado e se houve impacto ao paciente ou à operação..."
                  className="w-full px-3 py-2 input-clean"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Evidências Iniciais (opcional)</label>
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-indigo-400">
                  <Paperclip className="w-4 h-4 text-indigo-600" />
                  <span>
                    {files.length > 0
                      ? `${files.length} arquivo(s) selecionado(s)`
                      : 'Anexar fotos, prints ou documentos'}
                  </span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const list = Array.from(e.target.files || []);
                      if (list.length > 0) setFiles((prev) => [...prev, ...list]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  {creating ? 'Enviando...' : 'Enviar para Qualidade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
