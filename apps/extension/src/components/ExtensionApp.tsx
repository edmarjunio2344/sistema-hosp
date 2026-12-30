import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  Camera,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  LogOut,
  PanelRightOpen,
  Paperclip,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  CHANNEL_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_STATUSES,
  DemandDetailDto,
  DemandPriority,
  DemandStatus,
  DemandSummaryDto,
  DepartmentDto,
  ORIGIN_CHANNELS,
  OriginChannel,
  PendingNotificationsSummaryDto,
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
  clearNotificationBadge,
  dataUrlToFile,
  DEFAULT_SERVER_URL,
  extApiFetch,
  ExtAuthExpiredError,
  getActiveTabInfo,
  getAutoPopupEnabled,
  getDesktopNotificationsEnabled,
  getSession,
  logoutSession,
  normalizeServerUrl,
  saveSession,
  sendTestNotification,
  setAutoPopupEnabled,
  setDesktopNotificationsEnabled,
  triggerNotificationCheck,
} from '../shared/extApi';

type ExtTab = 'QUICK_NEW' | 'MY_DEMANDS' | 'NOTIFICATIONS' | 'SITE_TRAININGS' | 'SEARCH';

const EMPTY_PENDING_SUMMARY: PendingNotificationsSummaryDto = {
  totalPending: 0,
  pendingRncCount: 0,
  pendingOmbudsmanCount: 0,
  pendingTasksCount: 0,
  items: [],
};

interface NotificationItemDto {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

interface ExtensionAppProps {
  mode: 'popup' | 'sidepanel';
}

export const ExtensionApp: React.FC<ExtensionAppProps> = ({ mode }) => {
  const [user, setUser] = useState<UserDto | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_SERVER_URL);
  const [webBaseUrl, setWebBaseUrl] = useState(DEFAULT_SERVER_URL);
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
  const [directory, setDirectory] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [myDemands, setMyDemands] = useState<DemandSummaryDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | DemandStatus>('ALL');
  const [selectedDemand, setSelectedDemand] = useState<DemandDetailDto | null>(null);
  const [quickComment, setQuickComment] = useState('');
  const [notifications, setNotifications] = useState<NotificationItemDto[]>([]);
  const [pendingSummary, setPendingSummary] =
    useState<PendingNotificationsSummaryDto>(EMPTY_PENDING_SUMMARY);
  const [desktopNotifsEnabled, setDesktopNotifsEnabled] = useState(true);
  const [autoPopupEnabled, setAutoPopupEnabled] = useState(true);

  // Nova demanda rápida (< 30s) + Captura para passo de tutorial
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<DemandPriority>('MEDIA');
  const [originChannel, setOriginChannel] = useState<OriginChannel>('CHAMADO');
  const [dueDate, setDueDate] = useState('');
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [assigneeId, setAssigneeId] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);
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
    const [sess, tabInfo, desktopEnabled, autoPopup] = await Promise.all([
      getSession(),
      getActiveTabInfo(),
      getDesktopNotificationsEnabled(),
      getAutoPopupEnabled(),
    ]);
    setApiBaseUrl(sess.apiBaseUrl);
    setWebBaseUrl(sess.webBaseUrl);
    setActiveTabInfo(tabInfo);
    setDesktopNotifsEnabled(desktopEnabled);
    setAutoPopupEnabled(autoPopup);

    if (sess.user && (sess.accessToken || sess.refreshToken)) {
      // Restaura sessão imediatamente ao reabrir o navegador/extensão
      setUser(sess.user);
    } else {
      setUser(null);
    }

    if (sess.accessToken || sess.refreshToken) {
      try {
        const me = await extApiFetch<{ user: UserDto }>('/auth/me');
        setUser(me.user);
        await saveSession({ user: me.user });
        void triggerNotificationCheck();
      } catch (err: any) {
        if (err instanceof ExtAuthExpiredError) {
          setUser(null);
          setError('Sua sessão expirou. Faça login novamente.');
        }
        // Se for erro temporário de rede/servidor offline, mantém usuário salvo localmente
      }
    }
  }, []);

  useEffect(() => {
    bootstrap();

    if (typeof chrome === 'undefined' || !chrome?.runtime?.onMessage) return;
    const onMsg = (msg: any) => {
      if (msg?.type === 'SESSION_SYNCED') {
        bootstrap();
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => {
      chrome.runtime.onMessage.removeListener(onMsg);
    };
  }, [bootstrap]);

  const handleSaveServerConfig = async (customUrl?: string) => {
    const target = normalizeServerUrl(customUrl ?? webBaseUrl, DEFAULT_SERVER_URL);
    const apiTarget = customUrl ? target : normalizeServerUrl(apiBaseUrl || target, target);
    setWebBaseUrl(target);
    setApiBaseUrl(apiTarget);
    await saveSession({ apiBaseUrl: apiTarget, webBaseUrl: target });
    void triggerNotificationCheck();
    setSuccess(`Apontamento salvo: ${target}`);
    setError(null);
  };

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [depts, demands, siteCtx, notifs, pending, dir] = await Promise.all([
        extApiFetch<DepartmentDto[]>('/catalog/departments'),
        extApiFetch<DemandSummaryDto[]>('/demands'),
        extApiFetch<{ system: { name: string } | null; trainings: TrainingSummaryDto[] }>(
          `/trainings/by-domain?hostname=${encodeURIComponent(activeTabInfo.hostname || 'localhost')}`,
        ),
        extApiFetch<NotificationItemDto[]>('/notifications').catch(() => [] as NotificationItemDto[]),
        extApiFetch<PendingNotificationsSummaryDto>('/notifications/pending-summary').catch(
          () => EMPTY_PENDING_SUMMARY,
        ),
        extApiFetch<Array<{ id: string; name: string; role: string }>>('/users/directory').catch(
          () => [],
        ),
      ]);

      setDepartments(depts);
      setDirectory(Array.isArray(dir) ? dir : []);
      setDepartmentIds((prev) =>
        prev.length > 0 ? prev : user.departmentId ? [user.departmentId] : depts[0]?.id ? [depts[0].id] : [],
      );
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
      setNotifications(Array.isArray(notifs) ? notifs : []);
      setPendingSummary(pending && Array.isArray(pending.items) ? pending : EMPTY_PENDING_SUMMARY);

      if (user.role === 'ADMIN' || user.role === 'GESTOR') {
        const allTr = await extApiFetch<TrainingSummaryDto[]>('/trainings');
        const drafts = allTr.filter(
          (t) => t.latestStatus === 'RASCUNHO' || t.latestStatus === 'EM_REVISAO',
        );
        setDraftTrainings(drafts);
        if (drafts[0]) setTargetTrainingId(drafts[0].id);
      }
    } catch (err: any) {
      if (err instanceof ExtAuthExpiredError) {
        setUser(null);
      }
      setError(err.message);
    }
  }, [user, activeTabInfo.hostname]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const normalizedWeb = normalizeServerUrl(webBaseUrl, DEFAULT_SERVER_URL);
      const normalizedApi = normalizeServerUrl(apiBaseUrl || normalizedWeb, normalizedWeb);
      setWebBaseUrl(normalizedWeb);
      setApiBaseUrl(normalizedApi);
      await saveSession({ apiBaseUrl: normalizedApi, webBaseUrl: normalizedWeb });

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
        void triggerNotificationCheck();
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
      void triggerNotificationCheck();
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
        if (departmentIds.length === 0) {
          throw new Error('Selecione pelo menos um setor.');
        }

        const originEvidence = activeTabInfo.url
          ? `Registrado via Extensão Chrome na tela "${activeTabInfo.title || activeTabInfo.hostname}" (${activeTabInfo.url}).`
          : 'Registrado via Extensão Chrome pelo colaborador.';

        const created = await extApiFetch<{ id: string; code: string; createdIds?: string[] }>(
          '/demands',
          {
            method: 'POST',
            body: JSON.stringify({
              title: title.trim(),
              descriptionHtml: `<p>${(description.trim() || title.trim()).replace(/\n/g, '<br/>')}</p>`,
              originChannel,
              originEvidence,
              priority,
              departmentId: departmentIds[0],
              departmentIds,
              assigneeId: assigneeId || null,
              ...(dueDate ? { dueDate: new Date(`${dueDate}T18:00:00`).toISOString() } : {}),
            }),
          },
        );

        const targetIds = created.createdIds?.length ? created.createdIds : [created.id];

        for (const demandId of targetIds) {
          if (screenshotDataUrl) {
            const fd = new FormData();
            fd.append(
              'file',
              dataUrlToFile(screenshotDataUrl, `print-${created.code}.png`),
            );
            fd.append('demandId', demandId);
            await extApiFetch('/attachments/upload', {
              method: 'POST',
              body: fd,
            });
          }

          for (const f of extraFiles) {
            const fd = new FormData();
            fd.append('file', f);
            fd.append('demandId', demandId);
            await extApiFetch('/attachments/upload', {
              method: 'POST',
              body: fd,
            });
          }
        }

        const totalFiles = (screenshotDataUrl ? 1 : 0) + extraFiles.length;
        setSuccess(
          targetIds.length > 1
            ? `Informação registrada para ${targetIds.length} setores (${created.code}+)!`
            : `Informação ${created.code} salva com sucesso${totalFiles > 0 ? ` (${totalFiles} anexo${totalFiles > 1 ? 's' : ''})!` : '!'}`,
        );
      }

      setTitle('');
      setDescription('');
      setDueDate('');
      setAssigneeId('');
      setScreenshotDataUrl(null);
      setExtraFiles([]);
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

  const handleChangeDemandStatus = async (status: DemandStatus) => {
    if (!selectedDemand) return;
    setError(null);
    setBusy(true);
    try {
      await extApiFetch(`/demands/${selectedDemand.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Status alterado para ${STATUS_LABELS[status]}.`);
      await Promise.all([openDemandDetail(selectedDemand.id), loadWorkspaceData()]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAttachFileToDemand = async (file: File) => {
    if (!selectedDemand) return;
    setError(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('demandId', selectedDemand.id);
      await extApiFetch('/attachments/upload', { method: 'POST', body: fd });
      setSuccess(`Arquivo "${file.name}" anexado!`);
      await openDemandDetail(selectedDemand.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await extApiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
      void triggerNotificationCheck();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await extApiFetch('/notifications/read-all', { method: 'POST' });
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || now })));
      void triggerNotificationCheck();
      setSuccess('Todas as notificações foram marcadas como lidas.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleDesktopNotifications = async (enabled: boolean) => {
    setDesktopNotifsEnabled(enabled);
    await setDesktopNotificationsEnabled(enabled);
    setSuccess(
      enabled
        ? 'Notificações nativas do navegador ativadas.'
        : 'Notificações nativas do navegador pausadas.',
    );
  };

  const handleToggleAutoPopup = async (enabled: boolean) => {
    setAutoPopupEnabled(enabled);
    await setAutoPopupEnabled(enabled);
    setSuccess(
      enabled
        ? 'Janela popup automática em foco ativada.'
        : 'Janela popup automática pausada.',
    );
  };

  const handleTestDesktopNotification = async () => {
    setError(null);
    try {
      await sendTestNotification();
      setSuccess('Popup de alerta de teste aberto!');
    } catch (err: any) {
      setError(err.message);
    }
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
            <label className="block font-medium">Apontamento do Servidor (Web + API)</label>
            <input
              value={webBaseUrl}
              onChange={(e) => {
                setWebBaseUrl(e.target.value);
                setApiBaseUrl(e.target.value);
              }}
              placeholder={DEFAULT_SERVER_URL}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
            />
            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => handleSaveServerConfig()}
                className="flex-1 py-1.5 rounded bg-indigo-600 text-white font-semibold text-[11px]"
              >
                Salvar Apontamento
              </button>
              <button
                type="button"
                onClick={() => handleSaveServerConfig(DEFAULT_SERVER_URL)}
                className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-medium"
                title={`Restaurar ${DEFAULT_SERVER_URL}`}
              >
                Padrão
              </button>
            </div>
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
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            title="Configurar Apontamento do Servidor"
            className="p-1.5 rounded hover:bg-indigo-500"
          >
            <Settings className="w-4 h-4" />
          </button>
          <a
            href={`${webBaseUrl}/`}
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
              await logoutSession();
              await clearNotificationBadge();
              setUser(null);
            }}
            title="Sair"
            className="p-1.5 rounded hover:bg-indigo-500"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {showConfig && (
        <div className="px-3.5 py-2.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px]">Apontamento do Servidor</span>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-[10px] text-slate-500 hover:underline"
            >
              Fechar
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              value={webBaseUrl}
              onChange={(e) => {
                setWebBaseUrl(e.target.value);
                setApiBaseUrl(e.target.value);
              }}
              placeholder={DEFAULT_SERVER_URL}
              className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={() => handleSaveServerConfig()}
              className="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold text-[11px]"
            >
              Salvar
            </button>
          </div>
        </div>
      )}

      {/* Navegação em 5 abas */}
      <nav className="grid grid-cols-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[10px] font-semibold">
        {(
          [
            ['QUICK_NEW', 'Nova', PlusCircle],
            ['MY_DEMANDS', 'Minhas', ClipboardList],
            ['NOTIFICATIONS', 'Avisos', Bell],
            ['SITE_TRAININGS', 'Ajuda', BookOpen],
            ['SEARCH', 'Buscar', Search],
          ] as const
        ).map(([k, label, Icon]) => {
          const unreadCount =
            k === 'NOTIFICATIONS'
              ? notifications.filter((n) => !n.readAt).length + pendingSummary.totalPending
              : 0;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTab(k);
                setError(null);
                setSuccess(null);
              }}
              className={`relative py-2 flex flex-col items-center gap-0.5 border-b-2 ${
                tab === k
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {unreadCount > 0 && (
                <span className="absolute top-1 right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-rose-600 text-white text-[9px] leading-[14px] text-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          );
        })}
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
            {user.role === 'AUDITOR' || user.role === 'FUNCIONARIO' ? (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-2">
                <div>
                  {user.role === 'FUNCIONARIO'
                    ? 'Perfil Colaborador é somente visualização nas Informações. Para relatar uma Não Conformidade (identificada ou anônima), acesse Qualidade (RNC) no Painel Web.'
                    : 'Perfil Auditor é somente leitura. Utilize as abas Buscar ou Ajuda.'}
                </div>
                {user.role === 'FUNCIONARIO' && (
                  <a
                    href={`${webBaseUrl}/quality`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold text-[11px]"
                  >
                    Abrir RNC no Painel <ExternalLink className="w-3 h-3" />
                  </a>
                )}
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
                  <>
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
                        <label className="block font-medium mb-1">Para Usuário (opcional)</label>
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Filtrar usuário..."
                          className="w-full mb-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px]"
                        />
                        <select
                          value={assigneeId}
                          onChange={(e) => setAssigneeId(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="">Sem usuário específico</option>
                          {directory
                            .filter((u) =>
                              !userSearch.trim()
                                ? true
                                : u.name.toLowerCase().includes(userSearch.trim().toLowerCase()),
                            )
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-medium">
                          Setores ({departmentIds.length} selecionado{departmentIds.length === 1 ? '' : 's'})
                        </label>
                        <button
                          type="button"
                          onClick={() => setDepartmentIds(departments.map((d) => d.id))}
                          className="text-[10px] text-indigo-600 hover:underline font-medium"
                        >
                          Todos
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-24 overflow-y-auto">
                        {departments.map((d) => {
                          const checked = departmentIds.includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                setDepartmentIds((prev) =>
                                  checked ? prev.filter((id) => id !== d.id) : [...prev, d.id],
                                )
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                                checked
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {d.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-0">
                        <label className="block font-medium mb-1">Canal de Origem</label>
                        <select
                          value={originChannel}
                          onChange={(e) => setOriginChannel(e.target.value as OriginChannel)}
                          className="w-full min-w-0 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {ORIGIN_CHANNELS.map((c) => (
                            <option key={c} value={c}>
                              {CHANNEL_LABELS[c]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label className="block font-medium mb-1">Prazo (opcional)</label>
                        <input
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer hover:border-indigo-400">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                          <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                          {extraFiles.length > 0
                            ? `${extraFiles.length} arquivo(s) selecionado(s)`
                            : 'Anexar arquivo(s) (PDF, imagem, doc)'}
                        </span>
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) setExtraFiles((prev) => [...prev, ...files]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {extraFiles.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {extraFiles.map((f, idx) => (
                            <span
                              key={`${f.name}-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px]"
                            >
                              <span className="truncate max-w-[140px]">{f.name}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExtraFiles((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-rose-600 font-bold"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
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
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between items-center font-mono text-[11px] text-indigo-600 font-bold">
                    <span>{selectedDemand.code}</span>
                    {user.role !== 'AUDITOR' && user.role !== 'FUNCIONARIO' ? (
                      <select
                        value={selectedDemand.status}
                        disabled={busy}
                        onChange={(e) => handleChangeDemandStatus(e.target.value as DemandStatus)}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-sans text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {DEMAND_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>{STATUS_LABELS[selectedDemand.status]}</span>
                    )}
                  </div>
                  <div className="font-bold">{selectedDemand.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {selectedDemand.descriptionPlain}
                  </div>
                  {selectedDemand.attachments && selectedDemand.attachments.length > 0 && (
                    <div className="pt-1 space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        Anexos ({selectedDemand.attachments.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {selectedDemand.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={`${apiBaseUrl}/api/v1/attachments/${att.id}/download`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-indigo-600 hover:underline"
                          >
                            <Paperclip className="w-2.5 h-2.5" />
                            <span className="truncate max-w-[140px]">{att.originalName}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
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

                {user.role !== 'AUDITOR' && user.role !== 'FUNCIONARIO' && (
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
                      <label
                        className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-indigo-400"
                        title="Anexar arquivo do computador"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleAttachFileToDemand(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | DemandStatus)}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                  >
                    <option value="ALL">Todos os status ({myDemands.length})</option>
                    {DEMAND_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => loadWorkspaceData()}
                    title="Atualizar lista"
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {myDemands.filter((d) => statusFilter === 'ALL' || d.status === statusFilter)
                  .length === 0 ? (
                  <div className="text-center py-6 text-slate-500">
                    Nenhuma informação encontrada neste filtro.
                  </div>
                ) : (
                  myDemands
                    .filter((d) => statusFilter === 'ALL' || d.status === statusFilter)
                    .slice(0, 20)
                    .map((d) => (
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
              </>
            )}
          </div>
        )}

        {/* ABA 3: AVISOS / NOTIFICAÇÕES DO SISTEMA */}
        {tab === 'NOTIFICATIONS' && (
          <div className="space-y-3">
            {/* Controle de notificações em segundo plano */}
            <div className="p-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-bold text-[11px] text-slate-900 dark:text-white">
                    <BellRing className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    Janela popup automática em foco
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    Abre janela por cima do navegador e reabre em 2 min se fechada sem confirmar &quot;Estou ciente&quot;.
                  </p>
                </div>
                <label className="inline-flex items-center cursor-pointer shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={autoPopupEnabled}
                    onChange={(e) => handleToggleAutoPopup(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-[18px] bg-slate-300 dark:bg-slate-700 peer-checked:bg-rose-600 rounded-full relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3.5 after:h-3.5 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-3.5" />
                </label>
              </div>

              <div className="flex items-start justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="font-semibold text-[11px] text-slate-800 dark:text-slate-200">
                    Alerta nativo do Windows/Chrome
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    Também exibe aviso na bandeja de notificações do sistema.
                  </p>
                </div>
                <label className="inline-flex items-center cursor-pointer shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={desktopNotifsEnabled}
                    onChange={(e) => handleToggleDesktopNotifications(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-[18px] bg-slate-300 dark:bg-slate-700 peer-checked:bg-indigo-600 rounded-full relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3.5 after:h-3.5 after:bg-white after:rounded-full after:transition-transform peer-checked:after:translate-x-3.5" />
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTestDesktopNotification}
                  className="flex-1 py-1.5 px-2 rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-950 text-indigo-700 dark:text-indigo-300 font-semibold text-[10px] hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                >
                  Testar popup de alerta
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await loadWorkspaceData();
                    await triggerNotificationCheck();
                  }}
                  className="py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 font-semibold text-[10px] inline-flex items-center gap-1 hover:border-indigo-400"
                  title="Verificar novas notificações agora"
                >
                  <RefreshCw className="w-3 h-3" />
                  Atualizar
                </button>
              </div>
            </div>

            {/* Pendências ativas (Tarefas, RNC & Ouvidoria) */}
            {pendingSummary.totalPending > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                  <span>Pendências Ativas (Tarefas, RNC & Ouvidoria)</span>
                  <span>{pendingSummary.totalPending}</span>
                </div>
                {pendingSummary.items.slice(0, 12).map((p) => (
                  <a
                    key={`${p.kind}-${p.id}`}
                    href={`${webBaseUrl}${p.linkUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`block p-2.5 rounded-lg border space-y-1 ${
                      p.kind === 'TASK'
                        ? 'border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 hover:border-sky-400'
                        : 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-400'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          p.kind === 'OMBUDSMAN'
                            ? 'bg-rose-600 text-white'
                            : p.kind === 'TASK'
                              ? 'bg-sky-600 text-white'
                              : 'bg-amber-500 text-white'
                        }`}
                      >
                        {p.kind === 'OMBUDSMAN'
                          ? 'Ouvidoria'
                          : p.kind === 'TASK'
                            ? 'Tarefa'
                            : 'RNC'}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {p.code}
                      </span>
                      <span className="text-[10px] text-slate-500 truncate">
                        • {p.stageLabel}
                      </span>
                    </div>
                    <div className="font-semibold text-[11px] text-slate-900 dark:text-white line-clamp-2">
                      {p.title}
                    </div>
                    {p.departmentName && (
                      <div className="text-[10px] text-slate-500">
                        Setor: {p.departmentName}
                      </div>
                    )}
                  </a>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] uppercase text-slate-500">
                Notificações ({notifications.filter((n) => !n.readAt).length} não lidas)
              </span>
              {notifications.some((n) => !n.readAt) && (
                <button
                  type="button"
                  onClick={handleMarkAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline font-medium"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Marcar todas lidas
                </button>
              )}
            </div>

            {notifications.length === 0 && pendingSummary.totalPending === 0 ? (
              <div className="text-center py-6 text-slate-500">
                Nenhuma notificação no momento.
              </div>
            ) : notifications.length === 0 ? null : (
              notifications.slice(0, 25).map((n) => (
                <div
                  key={n.id}
                  className={`p-2.5 rounded-lg border space-y-1 ${
                    n.readAt
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-75'
                      : 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[11px]">{n.title}</div>
                    {!n.readAt && (
                      <button
                        type="button"
                        onClick={() => handleMarkNotificationRead(n.id)}
                        className="text-[10px] text-indigo-600 hover:underline shrink-0"
                      >
                        Lida
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">{n.body}</div>
                  {n.linkUrl && (
                    <a
                      href={`${webBaseUrl}${n.linkUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (!n.readAt) handleMarkNotificationRead(n.id);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] text-indigo-600 hover:underline"
                    >
                      Abrir no Painel <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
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
                  <button
                    key={d.id}
                    type="button"
                    onClick={async () => {
                      await openDemandDetail(d.id);
                      setTab('MY_DEMANDS');
                    }}
                    className="w-full text-left block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400"
                  >
                    <div className="font-mono text-[10px] font-bold text-indigo-600">
                      {d.code} • {STATUS_LABELS[d.status]}
                    </div>
                    <div className="font-semibold line-clamp-1">{d.title}</div>
                  </button>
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
