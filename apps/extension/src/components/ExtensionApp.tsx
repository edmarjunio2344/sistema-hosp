import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  LogOut,
  PanelRightOpen,
  PlusCircle,
  Search,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  DEMAND_PRIORITIES,
  DemandDetailDto,
  DemandPriority,
  DemandSummaryDto,
  DepartmentDto,
  PRIORITY_LABELS,
  ROLE_LABELS,
  SearchDemandsResponseDto,
  STATUS_LABELS,
  TrainingDetailDto,
  TrainingSummaryDto,
  UserDto,
} from '@rdt/shared';
import {
  captureVisibleTab,
  clearSession,
  dataUrlToFile,
  extApiFetch,
  getActiveTabInfo,
  getSession,
  saveSession,
} from '../shared/extApi';

type ExtTab = 'QUICK_NEW' | 'MY_DEMANDS' | 'SITE_TRAININGS' | 'SEARCH';

interface ExtensionAppProps {
  mode: 'popup' | 'sidepanel';
}

export const ExtensionApp: React.FC<ExtensionAppProps> = ({ mode }) => {
  const [user, setUser] = useState<UserDto | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState('http://localhost:3333');
  const [webBaseUrl, setWebBaseUrl] = useState('http://localhost:5173');
  const [showConfig, setShowConfig] = useState(false);

  // Login / 2FA
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');

  // Contexto da aba atual
  const [activeTabInfo, setActiveTabInfo] = useState<{
    url: string;
    title: string;
    hostname: string;
    windowId?: number;
  }>({ url: '', title: '', hostname: '' });

  // Navegação e feedback
  const [tab, setTab] = useState<ExtTab>('QUICK_NEW');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Dados auxiliares
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [myDemands, setMyDemands] = useState<DemandSummaryDto[]>([]);
  const [selectedDemand, setSelectedDemand] = useState<DemandDetailDto | null>(null);
  const [quickComment, setQuickComment] = useState('');

  // Nova demanda rápida (< 30s) + Captura para passo de tutorial
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<DemandPriority>('MEDIA');
  const [departmentId, setDepartmentId] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [sendToTutorialMode, setSendToTutorialMode] = useState(false);
  const [draftTrainings, setDraftTrainings] = useState<TrainingSummaryDto[]>([]);
  const [targetTrainingId, setTargetTrainingId] = useState('');

  // Treinamentos contextuais do site atual
  const [siteSystemName, setSiteSystemName] = useState<string | null>(null);
  const [siteTrainings, setSiteTrainings] = useState<TrainingSummaryDto[]>([]);
  const [openedTraining, setOpenedTraining] = useState<TrainingDetailDto | null>(null);
  const [ackChecked, setAckChecked] = useState(false);

  // Busca unificada
  const [searchQ, setSearchQ] = useState('');
  const [searchDemandsRes, setSearchDemandsRes] = useState<DemandSummaryDto[]>([]);
  const [searchTrainingsRes, setSearchTrainingsRes] = useState<TrainingSummaryDto[]>([]);

  const bootstrap = useCallback(async () => {
    const sess = await getSession();
    setApiBaseUrl(sess.apiBaseUrl);
    setWebBaseUrl(sess.webBaseUrl);
    const tabInfo = await getActiveTabInfo();
    setActiveTabInfo(tabInfo);

    if (sess.accessToken) {
      try {
        const me = await extApiFetch<{ user: UserDto }>('/auth/me');
        setUser(me.user);
        await saveSession({ user: me.user });
      } catch {
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [depts, demands, siteCtx] = await Promise.all([
        extApiFetch<DepartmentDto[]>('/catalog/departments'),
        extApiFetch<DemandSummaryDto[]>('/demands'),
        extApiFetch<{ system: { name: string } | null; trainings: TrainingSummaryDto[] }>(
          `/trainings/by-domain?hostname=${encodeURIComponent(activeTabInfo.hostname || 'localhost')}`,
        ),
      ]);
      const accessibleIds = new Set(
        user.allowedDepartmentIds?.length
          ? user.allowedDepartmentIds
          : user.departmentId
            ? [user.departmentId]
            : [],
      );
      const visibleDepts =
        user.role === 'FUNCIONARIO' || user.role === 'GESTOR'
          ? depts.filter((d) => accessibleIds.has(d.id))
          : depts;

      setDepartments(visibleDepts);
      setDepartmentId((prev) => prev || user.departmentId || visibleDepts[0]?.id || '');
      setMyDemands(
        demands.filter(
          (d) =>
            d.assigneeId === user.id ||
            d.requesterId === user.id ||
            user.role === 'ADMIN' ||
            user.role === 'GESTOR',
        ),
      );
      setSiteSystemName(siteCtx.system?.name || null);
      setSiteTrainings(siteCtx.trainings || []);

      if (user.role === 'ADMIN' || user.role === 'GESTOR') {
        const allTr = await extApiFetch<TrainingSummaryDto[]>('/trainings');
        const drafts = allTr.filter(
          (t) => t.latestStatus === 'RASCUNHO' || t.latestStatus === 'EM_REVISAO',
        );
        setDraftTrainings(drafts);
        if (drafts[0]) setTargetTrainingId(drafts[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }, [user, activeTabInfo.hostname]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await saveSession({ apiBaseUrl, webBaseUrl });
      const res = await extApiFetch<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (res.requiresTwoFactor) {
        setChallengeToken(res.challengeToken);
      } else {
        await saveSession({
          accessToken: res.accessToken,
          refreshToken: res.refreshToken,
          user: res.user,
        });
        setUser(res.user);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setBusy(true);
    try {
      const res = await extApiFetch<any>('/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code: totpCode }),
      });
      await saveSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      setUser(res.user);
      setChallengeToken(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureScreen = async () => {
    setError(null);
    try {
      const dataUrl = await captureVisibleTab();
      setScreenshotDataUrl(dataUrl);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSuccess(null);
    setBusy(true);

    try {
      if (sendToTutorialMode) {
        if (!screenshotDataUrl) {
          throw new Error('Capture o print da aba antes de anexar ao passo de tutorial.');
        }
        const targetTr = draftTrainings.find((t) => t.id === targetTrainingId);
        if (!targetTr) {
          throw new Error('Selecione um treinamento em Rascunho ou Em Revisão.');
        }

        const fd = new FormData();
        fd.append(
          'file',
          dataUrlToFile(screenshotDataUrl, `passo-tutorial-${Date.now()}.png`),
        );
        const uploaded = await extApiFetch<{ id: string }>('/attachments/upload', {
          method: 'POST',
          body: fd,
        });

        await extApiFetch(
          `/trainings/${targetTr.id}/versions/${targetTr.latestVersionId}/steps/append-screenshot`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: title.trim(),
              contentHtml: `<p>${description.trim() || 'Captura registrada pela Extensão Chrome.'}</p>`,
              imageAttachmentId: uploaded.id,
            }),
          },
        );
        setSuccess(`Passo com print adicionado ao tutorial ${targetTr.code}!`);
      } else {
        const originEvidence = activeTabInfo.url
          ? `Registrado via Extensão Chrome na tela "${activeTabInfo.title || activeTabInfo.hostname}" (${activeTabInfo.url}).`
          : 'Registrado via Extensão Chrome pelo colaborador.';

        const created = await extApiFetch<{ id: string; code: string }>('/demands', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            descriptionHtml: `<p>${(description.trim() || title.trim()).replace(/\n/g, '<br/>')}</p>`,
            originChannel: 'CHAMADO',
            originEvidence,
            priority,
            departmentId,
          }),
        });

        if (screenshotDataUrl) {
          const fd = new FormData();
          fd.append(
            'file',
            dataUrlToFile(screenshotDataUrl, `print-${created.code}.png`),
          );
          fd.append('demandId', created.id);
          await extApiFetch('/attachments/upload', {
            method: 'POST',
            body: fd,
          });
        }

        setSuccess(`Informação ${created.code} salva com sucesso${screenshotDataUrl ? ' com print anexado!' : '!'}`);
      }

      setTitle('');
      setDescription('');
      setScreenshotDataUrl(null);
      await loadWorkspaceData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const openDemandDetail = async (id: string) => {
    const det = await extApiFetch<DemandDetailDto>(`/demands/${id}`);
    setSelectedDemand(det);
  };

  const handleSendQuickComment = async (withScreenshot: boolean) => {
    if (!selectedDemand) return;
    setError(null);
    setBusy(true);
    try {
      if (withScreenshot) {
        const dataUrl = await captureVisibleTab();
        const fd = new FormData();
        fd.append(
          'file',
          dataUrlToFile(dataUrl, `evidencia-${selectedDemand.code}-${Date.now()}.png`),
        );
        fd.append('demandId', selectedDemand.id);
        await extApiFetch('/attachments/upload', { method: 'POST', body: fd });
        setSuccess('Print da aba atual anexado!');
      }
      if (quickComment.trim()) {
        await extApiFetch(`/demands/${selectedDemand.id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ contentHtml: `<p>${quickComment.trim()}</p>` }),
        });
        setQuickComment('');
      }
      await openDemandDetail(selectedDemand.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUnifiedSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setBusy(true);
    try {
      const [dRes, tRes] = await Promise.all([
        extApiFetch<SearchDemandsResponseDto>(
          `/search/demands?q=${encodeURIComponent(searchQ.trim())}&pageSize=10`,
        ),
        extApiFetch<TrainingSummaryDto[]>(
          `/trainings?q=${encodeURIComponent(searchQ.trim())}`,
        ),
      ]);
      setSearchDemandsRes(dRes.items);
      setSearchTrainingsRes(tRes);
    } finally {
      setBusy(false);
    }
  };

  const openSidePanel = () => {
    if (typeof chrome !== 'undefined' && chrome?.sidePanel?.open && activeTabInfo.windowId) {
      chrome.sidePanel.open({ windowId: activeTabInfo.windowId });
      window.close();
    }
  };

  // TELA DE LOGIN
  if (!user) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rounded-lg bg-white p-1.5 shadow-sm border border-slate-200 shrink-0">
              <img
                src="logo-hospital.png"
                alt="Hospital de Olhos do Norte de Minas"
                className="h-8 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight truncate">
                Gestão de Comunicação
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                Hospital de Olhos do Norte de Minas
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowConfig(!showConfig)}
            title="Configurar URL da API"
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {showConfig && (
          <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <label className="block font-medium">URL da API Corporativa</label>
            <input
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
            />
            <label className="block font-medium">URL do Painel Web</label>
            <input
              value={webBaseUrl}
              onChange={(e) => setWebBaseUrl(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
            />
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {!challengeToken ? (
          <form onSubmit={handleLogin} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">E-mail corporativo</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="funcionario@empresa.com.br"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Senha</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              {busy ? 'Entrando...' : 'Entrar com Minha Conta'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify2fa} className="space-y-3 text-xs">
            <div className="p-2.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200">
              Informe o código 2FA (6 dígitos) do autenticador:
            </div>
            <input
              required
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="000000"
              className="w-full px-3 py-2 text-center font-mono text-base rounded-lg border border-slate-300 dark:border-slate-700"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Confirmar 2FA
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen">
      {/* Cabeçalho */}
      <header className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-700 to-indigo-500 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="rounded bg-white px-1.5 py-0.5 shrink-0">
            <img
              src="logo-hospital.png"
              alt="Hospital de Olhos"
              className="h-6 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{user.name}</div>
            <div className="text-[10px] text-indigo-100 truncate">
              {ROLE_LABELS[user.role]}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {mode === 'popup' && (
            <button
              type="button"
              onClick={openSidePanel}
              title="Fixar no Painel Lateral (Side Panel)"
              className="p-1.5 rounded hover:bg-indigo-500"
            >
              <PanelRightOpen className="w-4 h-4" />
            </button>
          )}
          <a
            href={`${webBaseUrl}/demands`}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir Painel Web Completo"
            className="p-1.5 rounded hover:bg-indigo-500"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={async () => {
              await clearSession();
              setUser(null);
            }}
            title="Sair"
            className="p-1.5 rounded hover:bg-indigo-500"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Navegação em 4 abas */}
      <nav className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-semibold">
        {(
          [
            ['QUICK_NEW', 'Nova', PlusCircle],
            ['MY_DEMANDS', 'Minhas', ClipboardList],
            ['SITE_TRAININGS', 'Ajuda Site', BookOpen],
            ['SEARCH', 'Buscar', Search],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setTab(k);
              setError(null);
              setSuccess(null);
            }}
            className={`py-2.5 flex flex-col items-center gap-0.5 border-b-2 ${
              tab === k
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </nav>

      <div key={tab} className="animate-ext-in p-3.5 flex-1 space-y-3 text-xs overflow-y-auto">
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* ABA 1: CRIAR DEMANDA RÁPIDA (< 30s) + PRINT EM 1 CLIQUE */}
        {tab === 'QUICK_NEW' && (
          <form onSubmit={handleQuickSubmit} className="space-y-3">
            {user.role === 'AUDITOR' ? (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
                Perfil Auditor é somente leitura. Utilize as abas Buscar ou Ajuda Site.
              </div>
            ) : (
              <>
                {(user.role === 'ADMIN' || user.role === 'GESTOR') &&
                  draftTrainings.length > 0 && (
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-slate-100 dark:bg-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sendToTutorialMode}
                        onChange={(e) => setSendToTutorialMode(e.target.checked)}
                      />
                      <span>Anexar captura como passo de tutorial (rascunho)</span>
                    </label>
                  )}

                <button
                  type="button"
                  onClick={handleCaptureScreen}
                  className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold flex items-center justify-center gap-2 hover:bg-indigo-100"
                >
                  <Camera className="w-4 h-4" />
                  {screenshotDataUrl
                    ? 'Recapturar Print da Aba Atual'
                    : 'Capturar Print da Aba Atual (1 clique)'}
                </button>

                {screenshotDataUrl && (
                  <div className="relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700">
                    <img
                      src={screenshotDataUrl}
                      alt="Print capturado"
                      className="w-full max-h-36 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setScreenshotDataUrl(null)}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-rose-600 text-white"
                      title="Remover captura"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {sendToTutorialMode && (
                  <div>
                    <label className="block font-medium mb-1">Treinamento em Rascunho</label>
                    <select
                      value={targetTrainingId}
                      onChange={(e) => setTargetTrainingId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {draftTrainings.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.code} — {t.latestTitle}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1">
                    {sendToTutorialMode ? 'Título do Passo *' : 'Título da Informação *'}
                  </label>
                  <input
                    required
                    minLength={5}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Nova regra do repasse médico para cirurgias"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Detalhes da Informação *</label>
                  <textarea
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Descreva o que ficou definido, quem aprovou e o que é importante lembrar no futuro..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                {!sendToTutorialMode && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0">
                      <label className="block font-medium mb-1">Relevância</label>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as DemandPriority)}
                        className="w-full min-w-0 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {DEMAND_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {PRIORITY_LABELS[p]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className="block font-medium mb-1">Setor</label>
                      <select
                        value={departmentId}
                        onChange={(e) => setDepartmentId(e.target.value)}
                        className="w-full min-w-0 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm"
                >
                  {busy
                    ? 'Enviando...'
                    : sendToTutorialMode
                      ? 'Adicionar Passo com Print ao Tutorial'
                      : 'Salvar Informação Agora'}
                </button>
              </>
            )}
          </form>
        )}

        {/* ABA 2: MINHAS DEMANDAS + COMENTAR + PRINT */}
        {tab === 'MY_DEMANDS' && (
          <div className="space-y-2.5">
            {selectedDemand ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setSelectedDemand(null)}
                  className="text-indigo-600 hover:underline font-medium"
                >
                  ← Voltar para Minhas Informações
                </button>
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex justify-between font-mono text-[11px] text-indigo-600 font-bold">
                    <span>{selectedDemand.code}</span>
                    <span>{STATUS_LABELS[selectedDemand.status]}</span>
                  </div>
                  <div className="font-bold">{selectedDemand.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {selectedDemand.descriptionPlain}
                  </div>
                  <a
                    href={`${webBaseUrl}/demands/${selectedDemand.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline pt-1"
                  >
                    Abrir completa no Painel <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {selectedDemand.comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-2 rounded bg-slate-100 dark:bg-slate-900 text-[11px]"
                    >
                      <span className="font-semibold">{c.authorName}:</span>{' '}
                      {c.contentPlain}
                    </div>
                  ))}
                </div>

                {user.role !== 'AUDITOR' && (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={quickComment}
                      onChange={(e) => setQuickComment(e.target.value)}
                      placeholder="Adicionar comentário..."
                      className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy || !quickComment.trim()}
                        onClick={() => handleSendQuickComment(false)}
                        className="flex-1 py-2 rounded-lg bg-indigo-600 text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Comentar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSendQuickComment(true)}
                        className="px-2.5 py-2 rounded-lg border border-indigo-400 text-indigo-700 dark:text-indigo-300 font-semibold inline-flex items-center gap-1"
                        title="Capturar print da aba atual e anexar nesta informação"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        + Print
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : myDemands.length === 0 ? (
              <div className="text-center py-6 text-slate-500">
                Nenhuma informação registrada ainda.
              </div>
            ) : (
              myDemands.slice(0, 15).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => openDemandDetail(d.id)}
                  className="w-full text-left p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 space-y-1"
                >
                  <div className="flex justify-between text-[11px]">
                    <span className="font-mono font-bold text-indigo-600">{d.code}</span>
                    <span className="text-slate-500">{STATUS_LABELS[d.status]}</span>
                  </div>
                  <div className="font-semibold line-clamp-2">{d.title}</div>
                  <div className="text-[10px] text-slate-500">
                    {PRIORITY_LABELS[d.priority]} • {d.departmentName}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* ABA 3: TREINAMENTOS CONTEXTUAIS DO SITE/SISTEMA EM USO */}
        {tab === 'SITE_TRAININGS' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800">
              <div className="text-[10px] uppercase font-semibold text-indigo-600 dark:text-indigo-300">
                Contexto da Aba Atual
              </div>
              <div className="font-bold">
                {siteSystemName || `Domínio: ${activeTabInfo.hostname || 'não mapeado'}`}
              </div>
            </div>

            {openedTraining ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setOpenedTraining(null)}
                  className="text-indigo-600 hover:underline font-medium"
                >
                  ← Voltar aos treinamentos
                </button>
                <div className="font-bold text-sm">
                  {openedTraining.activeVersion.title} (v
                  {openedTraining.activeVersion.versionNumber})
                </div>
                {(openedTraining.activeVersion.steps || []).map((st) => (
                  <div
                    key={st.id}
                    className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="font-bold">{st.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {st.contentPlain}
                    </div>
                    {st.alertBoxText && (
                      <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[11px]">
                        ⚠ {st.alertBoxText}
                      </div>
                    )}
                  </div>
                ))}

                {openedTraining.activeVersion.myAcknowledgment ? (
                  <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">
                    ✓ Você já confirmou "Li e entendi" nesta versão.
                  </div>
                ) : (
                  user.role !== 'AUDITOR' &&
                  !openedTraining.activeVersion.quizRequired && (
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ackChecked}
                          onChange={(e) => setAckChecked(e.target.checked)}
                        />
                        <span>Li e entendi este procedimento</span>
                      </label>
                      <button
                        type="button"
                        disabled={!ackChecked}
                        onClick={async () => {
                          await extApiFetch(
                            `/trainings/${openedTraining.id}/versions/${openedTraining.activeVersion.id}/acknowledge`,
                            {
                              method: 'POST',
                              body: JSON.stringify({ confirmedRead: true }),
                            },
                          );
                          setSuccess('Confirmação "Li e entendi" registrada!');
                          const refreshed = await extApiFetch<TrainingDetailDto>(
                            `/trainings/${openedTraining.id}`,
                          );
                          setOpenedTraining(refreshed);
                        }}
                        className="w-full py-2 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50"
                      >
                        Confirmar Leitura
                      </button>
                    </div>
                  )
                )}
              </div>
            ) : siteTrainings.length === 0 ? (
              <div className="text-slate-500 text-center py-4">
                Nenhum treinamento mapeado diretamente para este domínio. Use a aba{' '}
                <strong>Buscar</strong> para consultar todos os tutoriais.
              </div>
            ) : (
              siteTrainings.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={async () => {
                    const det = await extApiFetch<TrainingDetailDto>(`/trainings/${t.id}`);
                    setOpenedTraining(det);
                    setAckChecked(false);
                  }}
                  className="w-full text-left p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 space-y-1"
                >
                  <div className="flex justify-between text-[10px]">
                    <span className="font-mono font-bold text-indigo-600">{t.code}</span>
                    <span>v{t.publishedVersionNumber}</span>
                  </div>
                  <div className="font-semibold">{t.publishedTitle || t.latestTitle}</div>
                  <div className="text-[11px] text-slate-500 line-clamp-2">
                    {t.latestSummary}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* ABA 4: BUSCA UNIFICADA (DEMANDAS + TREINAMENTOS) */}
        {tab === 'SEARCH' && (
          <div className="space-y-3">
            <form onSubmit={handleUnifiedSearch} className="flex gap-1.5">
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Buscar informações e treinamentos..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
              >
                Ir
              </button>
            </form>

            {searchDemandsRes.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-bold text-[11px] uppercase text-slate-500">
                  Informações ({searchDemandsRes.length})
                </div>
                {searchDemandsRes.map((d) => (
                  <a
                    key={d.id}
                    href={`${webBaseUrl}/demands/${d.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400"
                  >
                    <div className="font-mono text-[10px] font-bold text-indigo-600">
                      {d.code} • {STATUS_LABELS[d.status]}
                    </div>
                    <div className="font-semibold line-clamp-1">{d.title}</div>
                  </a>
                ))}
              </div>
            )}

            {searchTrainingsRes.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-bold text-[11px] uppercase text-slate-500">
                  Treinamentos ({searchTrainingsRes.length})
                </div>
                {searchTrainingsRes.map((t) => (
                  <a
                    key={t.id}
                    href={`${webBaseUrl}/trainings/${t.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400"
                  >
                    <div className="font-mono text-[10px] font-bold text-emerald-600">
                      {t.code}
                    </div>
                    <div className="font-semibold line-clamp-1">
                      {t.publishedTitle || t.latestTitle}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="py-2 px-3 border-t border-slate-200/70 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/70 flex justify-center">
        <a
          href="https://tecnalup.com.br"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 opacity-70 hover:opacity-100 transition-opacity"
          title="Tecnal UP — tecnalup.com.br"
        >
          <span className="text-[8px] uppercase tracking-[0.16em] text-slate-400">
            Powered by
          </span>
          <span className="text-[10px] font-black tracking-tight text-slate-800 dark:text-white">
            TECNAL
          </span>
          <span className="px-1 py-[1px] rounded text-[8px] font-black text-slate-950 bg-[#bfff00] -rotate-6">
            UP
          </span>
        </a>
      </footer>
    </div>
  );
};
