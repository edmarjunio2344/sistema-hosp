import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, Plus, Search, X } from 'lucide-react';
import {
  CategoryDto,
  SystemDto,
  TRAINING_LEVEL_LABELS,
  TRAINING_LEVELS,
  TRAINING_STATUS_LABELS,
  TrainingLevel,
  TrainingSummaryDto,
} from '@rdt/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

export const TrainingsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canAuthor = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  const [items, setItems] = useState<TrainingSummaryDto[]>([]);
  const [systems, setSystems] = useState<SystemDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [q, setQ] = useState('');
  const [systemId, setSystemId] = useState('');
  const [level, setLevel] = useState('');
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [processName, setProcessName] = useState('');
  const [formSysId, setFormSysId] = useState('');
  const [formCatId, setFormCatId] = useState('');
  const [formLevel, setFormLevel] = useState<TrainingLevel>('BASICO');
  const [quizRequired, setQuizRequired] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (q.trim()) p.set('q', q.trim());
      if (systemId) p.set('systemId', systemId);
      if (level) p.set('level', level);
      const list = await apiFetch<TrainingSummaryDto[]>(`/trainings?${p.toString()}`);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [q, systemId, level]);

  useEffect(() => {
    Promise.all([
      apiFetch<SystemDto[]>('/catalog/systems'),
      apiFetch<CategoryDto[]>('/catalog/categories'),
    ])
      .then(([s, c]) => {
        setSystems(s);
        setCategories(c);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<{ id: string }>('/trainings', {
      method: 'POST',
      body: JSON.stringify({
        title,
        summary,
        processName,
        systemId: formSysId || null,
        categoryId: formCatId || null,
        level: formLevel,
        quizRequired,
      }),
    });
    setShowCreate(false);
    navigate(`/trainings/${created.id}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Treinamentos, Tutoriais e Procedimentos Versionados
          </h1>
          <p className="text-xs text-slate-500">
            Guias passo a passo por sistema e processo com controle de versão, marcação
            visual em prints e comprovação de leitura ("Li e entendi").
          </p>
        </div>

        {canAuthor && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Novo Treinamento
          </button>
        )}
      </div>

      {/* Filtros */}
      <div className="surface-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar dentro dos treinamentos e passos..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={systemId}
          onChange={(e) => setSystemId(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="">Todos os Sistemas</option>
          {systems.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="">Todos os Níveis</option>
          {TRAINING_LEVELS.map((l) => (
            <option key={l} value={l}>
              {TRAINING_LEVEL_LABELS[l]}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Cards */}
      {loading ? (
        <div className="py-10 text-center text-xs text-slate-500">
          Carregando treinamentos...
        </div>
      ) : items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          Nenhum treinamento encontrado.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((t) => (
            <Link
              key={t.id}
              to={`/trainings/${t.id}`}
              className="min-w-0 overflow-hidden surface-card-hover p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {t.code}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                      v{t.publishedVersionNumber || t.latestVersionNumber} •{' '}
                      {TRAINING_STATUS_LABELS[t.latestStatus]}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px]">
                      {TRAINING_LEVEL_LABELS[t.level]}
                    </span>
                  </div>
                  {t.acknowledgedByMe && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirmado
                    </span>
                  )}
                </div>

                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-start gap-2 break-words [overflow-wrap:anywhere]">
                  <BookOpen className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <span className="min-w-0">{t.publishedTitle || t.latestTitle}</span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 break-words [overflow-wrap:anywhere]">
                  {t.latestSummary || t.processName}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="min-w-0 break-words">
                  {t.systemName || 'Processo Geral'} • {t.processName}
                </span>
                <span className="shrink-0">{t.acknowledgmentsCount} leitura(s) confirmada(s)</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Modal Criar Treinamento */}
      {showCreate && (
        <div className="animate-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="animate-modal-enter bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Criar Novo Treinamento (v1 Rascunho)</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Título *</label>
              <input
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Procedimento de Autorização de Lente Importada"
                className="w-full px-3 py-2 text-xs input-clean"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Processo / Prática *
              </label>
              <input
                required
                value={processName}
                onChange={(e) => setProcessName(e.target.value)}
                placeholder="Ex.: Faturamento / Autorização"
                className="w-full px-3 py-2 text-xs input-clean"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Resumo</label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 text-xs input-clean"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Sistema</label>
                <select
                  value={formSysId}
                  onChange={(e) => setFormSysId(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 text-xs input-clean"
                >
                  <option value="">Geral</option>
                  {systems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Categoria</label>
                <select
                  value={formCatId}
                  onChange={(e) => setFormCatId(e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2 text-xs input-clean"
                >
                  <option value="">Sem categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium mb-1">Nível</label>
                <select
                  value={formLevel}
                  onChange={(e) => setFormLevel(e.target.value as TrainingLevel)}
                  className="w-full min-w-0 px-2.5 py-2 text-xs input-clean"
                >
                  {TRAINING_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {TRAINING_LEVEL_LABELS[l]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={quizRequired}
                onChange={(e) => setQuizRequired(e.target.checked)}
              />
              Exigir aprovação em mini quiz para confirmar "Li e entendi"
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs btn-brand"
              >
                Criar e Editar Passos
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
