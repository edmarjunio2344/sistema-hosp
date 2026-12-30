/**
 * ============================================================================
 * SERVICE WORKER — EXTENSÃO GOOGLE CHROME (MANIFEST V3)
 * ============================================================================
 * JUSTIFICATIVA DAS PERMISSÕES MÍNIMAS NO manifest.json:
 * - activeTab: permite capturar a tela da aba visível (`captureVisibleTab`)
 *   exclusivamente quando o usuário aciona a extensão.
 * - tabs: permite ler apenas a URL/domínio da aba ativa no Side Panel para
 *   sugerir treinamentos corporativos mapeados ao sistema em uso (não injeta
 *   scripts nem lê DOM/senhas de páginas).
 * - sidePanel: mantém a extensão aberta lateralmente ao lado do ERP/CRM.
 * - storage: persiste sessão autenticada, URL do servidor interno e controle
 *   de deduplicação e confirmação de notificações.
 * - notifications & alarms: consulta periodicamente notificações do sistema e
 *   pendências ativas (RNC/Ouvidoria), disparando alertas nativos e janela
 *   popup em foco com confirmação obrigatória mesmo com o sistema fechado.
 */

import { AlertPopupItem } from '../shared/alertTypes';

const ALARM_NAME = 'rdt_poll_notifications';
const REOPEN_ALARM_NAME = 'rdt_reopen_alert_popup';
const POLL_PERIOD_MINUTES = 1;
const REOPEN_DELAY_MINUTES = 2;
const DEFAULT_SERVER_URL = 'http://192.168.0.238:5173';
const POPUP_WIDTH = 470;
const POPUP_HEIGHT = 590;

interface StoredNotificationLink {
  linkUrl: string;
  notificationId?: string;
  alertKey?: string;
}

async function ensureAlarm() {
  try {
    const existing = await chrome.alarms.get(ALARM_NAME);
    if (!existing || existing.periodInMinutes !== POLL_PERIOD_MINUTES) {
      await chrome.alarms.create(ALARM_NAME, {
        delayInMinutes: 0.2,
        periodInMinutes: POLL_PERIOD_MINUTES,
      });
    }
  } catch {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: POLL_PERIOD_MINUTES });
  }
}

async function setBadge(count: number, urgent: boolean) {
  if (!chrome.action?.setBadgeText) return;
  try {
    if (count <= 0) {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }
    await chrome.action.setBadgeBackgroundColor?.({
      color: urgent ? '#e11d48' : '#4f46e5',
    });
    await chrome.action.setBadgeText({
      text: count > 99 ? '99+' : String(count),
    });
  } catch {
    // ignora
  }
}

async function closeAlertWindowIfOpen() {
  try {
    const stored = await chrome.storage.local.get(['alertWindowId']);
    if (typeof stored.alertWindowId === 'number') {
      await chrome.windows.remove(stored.alertWindowId).catch(() => {});
      await chrome.storage.local.set({ alertWindowId: null });
    }
  } catch {
    // ignora
  }
}

async function openOrFocusAlertWindow() {
  try {
    await chrome.alarms.clear(REOPEN_ALARM_NAME).catch(() => {});
    const stored = await chrome.storage.local.get(['alertWindowId']);

    if (typeof stored.alertWindowId === 'number') {
      try {
        const existingWin = await chrome.windows.get(stored.alertWindowId);
        if (existingWin?.id) {
          await chrome.windows.update(existingWin.id, {
            focused: true,
            drawAttention: true,
          });
          chrome.runtime.sendMessage({ type: 'ALERTS_UPDATED' }).catch?.(() => {});
          return;
        }
      } catch {
        // Janela já foi fechada
      }
    }

    let left: number | undefined;
    let top: number | undefined;
    try {
      const refWin = await chrome.windows.getLastFocused();
      if (
        typeof refWin?.left === 'number' &&
        typeof refWin?.top === 'number' &&
        typeof refWin?.width === 'number' &&
        typeof refWin?.height === 'number'
      ) {
        left = Math.max(0, Math.round(refWin.left + (refWin.width - POPUP_WIDTH) / 2));
        top = Math.max(0, Math.round(refWin.top + (refWin.height - POPUP_HEIGHT) / 2));
      }
    } catch {
      // ignora posicionamento customizado se não houver janela de referência
    }

    const created = await chrome.windows.create({
      url: chrome.runtime.getURL('alert.html'),
      type: 'popup',
      width: POPUP_WIDTH,
      height: POPUP_HEIGHT,
      ...(left !== undefined ? { left } : {}),
      ...(top !== undefined ? { top } : {}),
      focused: true,
    });

    if (created?.id) {
      await chrome.storage.local.set({ alertWindowId: created.id });
    }
  } catch {
    // ignora se Chrome não permitir abrir janela no momento
  }
}

async function openUrlInMainBrowserWindow(url: string) {
  try {
    const allWindows = await chrome.windows.getAll({ windowTypes: ['normal'] });
    const targetWin =
      allWindows.find((w: any) => w.focused) || allWindows[0];
    if (targetWin?.id) {
      await chrome.tabs.create({ url, windowId: targetWin.id, active: true });
      await chrome.windows.update(targetWin.id, { focused: true });
      return;
    }
  } catch {
    // fallback abaixo
  }
  await chrome.tabs.create({ url, active: true });
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarm();
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
  const existing = await chrome.storage.local.get([
    'apiBaseUrl',
    'webBaseUrl',
    'desktopNotificationsEnabled',
    'autoPopupEnabled',
    'alertSoundEnabled',
  ]);
  const patch: Record<string, unknown> = {};
  if (!existing.apiBaseUrl) patch.apiBaseUrl = DEFAULT_SERVER_URL;
  if (!existing.webBaseUrl) patch.webBaseUrl = DEFAULT_SERVER_URL;
  if (existing.desktopNotificationsEnabled === undefined) {
    patch.desktopNotificationsEnabled = true;
  }
  if (existing.autoPopupEnabled === undefined) {
    patch.autoPopupEnabled = true;
  }
  if (existing.alertSoundEnabled === undefined) {
    patch.alertSoundEnabled = true;
  }
  if (Object.keys(patch).length > 0) {
    await chrome.storage.local.set(patch);
  }
  await checkNotifications();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
  await chrome.storage.local.set({ alertWindowId: null });
  await checkNotifications();
});

chrome.windows.onRemoved.addListener(async (windowId: number) => {
  const stored = await chrome.storage.local.get([
    'alertWindowId',
    'unacknowledgedAlerts',
    'autoPopupEnabled',
  ]);
  if (stored.alertWindowId !== windowId) return;

  await chrome.storage.local.set({ alertWindowId: null });

  const remaining: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
    ? stored.unacknowledgedAlerts
    : [];
  const autoPopupEnabled = stored.autoPopupEnabled !== false;

  // Se o usuário fechou a janela no "X" sem clicar em "Estou ciente", agenda reabertura
  if (autoPopupEnabled && remaining.length > 0) {
    await chrome.alarms.create(REOPEN_ALARM_NAME, {
      delayInMinutes: REOPEN_DELAY_MINUTES,
    });
  }
});

chrome.alarms.onAlarm.addListener(async (alarm: any) => {
  if (alarm.name === ALARM_NAME) {
    await checkNotifications();
    return;
  }
  if (alarm.name === REOPEN_ALARM_NAME) {
    await checkNotifications();
    const stored = await chrome.storage.local.get([
      'unacknowledgedAlerts',
      'autoPopupEnabled',
    ]);
    const remaining: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
      ? stored.unacknowledgedAlerts
      : [];
    if (stored.autoPopupEnabled !== false && remaining.length > 0) {
      await openOrFocusAlertWindow();
    }
  }
});

async function fetchWithAuth(
  baseUrl: string,
  path: string,
  tokenRef: { token?: string; refreshToken?: string },
  options: RequestInit = {},
): Promise<Response | null> {
  const buildHeaders = (bearer?: string) => ({
    ...(options.headers || {}),
    ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    'X-Client-Surface': 'EXTENSION',
  });

  let res = tokenRef.token
    ? await fetch(`${baseUrl}/api/v1${path}`, {
        ...options,
        headers: buildHeaders(tokenRef.token),
      })
    : new Response(null, { status: 401 });

  if (res.status === 401 && tokenRef.refreshToken) {
    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Surface': 'EXTENSION',
      },
      body: JSON.stringify({ refreshToken: tokenRef.refreshToken }),
    });
    if (refreshRes.ok) {
      const refreshed = await refreshRes.json();
      tokenRef.token = refreshed.accessToken;
      tokenRef.refreshToken = refreshed.refreshToken;
      await chrome.storage.local.set({
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        user: refreshed.user,
      });
      res = await fetch(`${baseUrl}/api/v1${path}`, {
        ...options,
        headers: buildHeaders(tokenRef.token),
      });
    } else if (refreshRes.status === 401 || refreshRes.status === 403) {
      await chrome.storage.local.set({
        accessToken: null,
        refreshToken: null,
        user: null,
        unacknowledgedAlerts: [],
      });
      await setBadge(0, false);
      await closeAlertWindowIfOpen();
      return null;
    }
  }

  return res;
}

async function checkNotifications() {
  await ensureAlarm();

  const stored = await chrome.storage.local.get([
    'apiBaseUrl',
    'accessToken',
    'refreshToken',
    'seenNotificationIds',
    'seenPendingKeys',
    'acknowledgedAlertKeys',
    'unacknowledgedAlerts',
    'lastNotificationLinkMap',
    'desktopNotificationsEnabled',
    'autoPopupEnabled',
    'alertWindowId',
  ]);

  const tokenRef: { token?: string; refreshToken?: string } = {
    token: stored.accessToken || undefined,
    refreshToken: stored.refreshToken || undefined,
  };

  if (!tokenRef.token && !tokenRef.refreshToken) {
    await setBadge(0, false);
    return;
  }

  const baseUrl = (stored.apiBaseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
  const desktopEnabled = stored.desktopNotificationsEnabled !== false;
  const autoPopupEnabled = stored.autoPopupEnabled !== false;
  const seenIds: string[] = Array.isArray(stored.seenNotificationIds)
    ? stored.seenNotificationIds
    : [];
  const seenPendingKeys: string[] = Array.isArray(stored.seenPendingKeys)
    ? stored.seenPendingKeys
    : [];
  const acknowledgedKeys: string[] = Array.isArray(stored.acknowledgedAlertKeys)
    ? stored.acknowledgedAlertKeys
    : [];
  const prevUnacknowledged: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
    ? stored.unacknowledgedAlerts
    : [];
  const prevUnackKeySet = new Set(prevUnacknowledged.map((a) => a.key));

  const linkMap: Record<string, StoredNotificationLink | string> =
    stored.lastNotificationLinkMap && typeof stored.lastNotificationLinkMap === 'object'
      ? { ...stored.lastNotificationLinkMap }
      : {};

  try {
    const notifRes = await fetchWithAuth(baseUrl, '/notifications', tokenRef);
    if (!notifRes || !notifRes.ok) return;

    const list: Array<{
      id: string;
      type?: string;
      title: string;
      body: string;
      linkUrl: string | null;
      readAt: string | null;
      createdAt: string;
    }> = await notifRes.json();

    let pendingSummary: {
      totalPending: number;
      pendingRncCount: number;
      pendingOmbudsmanCount: number;
      pendingTasksCount: number;
      items: Array<{
        kind: 'RNC' | 'OMBUDSMAN' | 'TASK';
        id: string;
        code: string;
        title: string;
        stageLabel: string;
        departmentName: string | null;
        linkUrl: string;
        createdAt: string;
      }>;
    } = {
      totalPending: 0,
      pendingRncCount: 0,
      pendingOmbudsmanCount: 0,
      pendingTasksCount: 0,
      items: [],
    };

    try {
      const pendingRes = await fetchWithAuth(baseUrl, '/notifications/pending-summary', tokenRef);
      if (pendingRes && pendingRes.ok) {
        const parsed = await pendingRes.json();
        if (parsed && Array.isArray(parsed.items)) {
          pendingSummary = parsed;
        }
      }
    } catch {
      // ignora se endpoint não estiver disponível
    }

    const unreadList = list.filter((n) => !n.readAt);
    const totalBadgeCount = unreadList.length + pendingSummary.totalPending;
    await setBadge(totalBadgeCount, pendingSummary.totalPending > 0);

    const iconUrl = chrome.runtime.getURL('icons/icon128.png');
    const updatedSeenIds = [...seenIds];
    const qualityPendingItems = pendingSummary.items.filter(
      (p): p is typeof p & { kind: 'RNC' | 'OMBUDSMAN' } => p.kind !== 'TASK',
    );
    const currentPendingKeys = qualityPendingItems.map(
      (p) => `${p.kind}:${p.id}:${p.stageLabel}`,
    );
    const updatedSeenPending = seenPendingKeys.filter((k) => currentPendingKeys.includes(k));
    let createdCount = 0;
    const MAX_POPUPS_PER_CYCLE = 4;

    const nextUnacknowledged: AlertPopupItem[] = [];

    // Preserva alertas de teste ainda não confirmados
    for (const prev of prevUnacknowledged) {
      if (prev.source === 'TEST' && !acknowledgedKeys.includes(prev.key)) {
        nextUnacknowledged.push(prev);
      }
    }

    // 1. Pendências ativas de RNC e Ouvidoria (/notifications/pending-summary)
    // (Tarefas já geram notificações dedicadas da régua em /notifications sem duplicar popups)
    for (const p of qualityPendingItems) {
      const pendingKey = `${p.kind}:${p.id}:${p.stageLabel}`;
      const alertKey = `pending:${pendingKey}`;
      const linkUrl =
        p.linkUrl || (p.kind === 'OMBUDSMAN' ? '/quality/ombudsman' : '/quality');

      if (!acknowledgedKeys.includes(alertKey)) {
        nextUnacknowledged.push({
          key: alertKey,
          source: p.kind,
          code: p.code,
          title: p.title,
          body:
            p.kind === 'OMBUDSMAN'
              ? `Manifestação da Ouvidoria pendente (${p.code}).`
              : `Registro de Não Conformidade pendente (${p.code}).`,
          stageLabel: p.stageLabel,
          departmentName: p.departmentName,
          linkUrl,
          createdAt: p.createdAt,
        });
      }

      if (!updatedSeenPending.includes(pendingKey)) {
        updatedSeenPending.push(pendingKey);
        const chromeNotifId = `rdt_pending_${p.kind}_${p.id}_${Date.now()}`;
        linkMap[chromeNotifId] = { linkUrl, alertKey };

        if (desktopEnabled && createdCount < MAX_POPUPS_PER_CYCLE) {
          createdCount++;
          const title =
            p.kind === 'OMBUDSMAN'
              ? `Ouvidoria pendente (${p.code})`
              : `Não Conformidade pendente (${p.code})`;
          const deptInfo = p.departmentName ? ` • ${p.departmentName}` : '';
          chrome.notifications.create(chromeNotifId, {
            type: 'basic',
            iconUrl,
            title,
            message: `${p.title} — ${p.stageLabel}${deptInfo}`,
            priority: 2,
            requireInteraction: true,
          });
        }
      }
    }

    // 2. Todas as notificações pessoais não lidas (/notifications)
    for (const n of unreadList) {
      const alertKey = `notif:${n.id}`;
      const linkUrl = n.linkUrl || '/demands';

      if (!acknowledgedKeys.includes(alertKey)) {
        nextUnacknowledged.push({
          key: alertKey,
          source: n.type?.startsWith('TASK_') ? 'TASK' : 'NOTIFICATION',
          notificationId: n.id,
          title: n.title,
          body: n.body,
          linkUrl,
          createdAt: n.createdAt,
        });
      }

      if (!updatedSeenIds.includes(n.id)) {
        updatedSeenIds.push(n.id);
        const chromeNotifId = `rdt_notif_${n.id}`;
        linkMap[chromeNotifId] = {
          linkUrl,
          notificationId: n.id,
          alertKey,
        };
        if (desktopEnabled && createdCount < MAX_POPUPS_PER_CYCLE) {
          createdCount++;
          chrome.notifications.create(chromeNotifId, {
            type: 'basic',
            iconUrl,
            title: n.title,
            message: n.body,
            priority: 2,
            requireInteraction: false,
          });
        }
      }
    }

    const hasNewUnacknowledged = nextUnacknowledged.some(
      (a) => !prevUnackKeySet.has(a.key),
    );

    // Mantém apenas chaves ainda relevantes ou recentes em acknowledgedAlertKeys
    const validPendingAlertKeys = new Set(
      currentPendingKeys.map((k) => `pending:${k}`),
    );
    const prunedAcknowledged = acknowledgedKeys
      .filter((k) => !k.startsWith('pending:') || validPendingAlertKeys.has(k))
      .slice(-300);

    const linkEntries = Object.entries(linkMap).slice(-120);

    await chrome.storage.local.set({
      seenNotificationIds: updatedSeenIds.slice(-200),
      seenPendingKeys: updatedSeenPending.slice(-200),
      acknowledgedAlertKeys: prunedAcknowledged,
      unacknowledgedAlerts: nextUnacknowledged,
      lastNotificationLinkMap: Object.fromEntries(linkEntries),
      lastNotificationSyncAt: new Date().toISOString(),
    });

    if (nextUnacknowledged.length === 0) {
      await chrome.alarms.clear(REOPEN_ALARM_NAME).catch(() => {});
      await closeAlertWindowIfOpen();
    } else if (autoPopupEnabled) {
      if (hasNewUnacknowledged) {
        await openOrFocusAlertWindow();
      } else if (typeof stored.alertWindowId === 'number') {
        chrome.runtime.sendMessage({ type: 'ALERTS_UPDATED' }).catch?.(() => {});
      }
    }
  } catch {
    // Silencioso quando servidor estiver offline
  }
}

async function acknowledgeAlertsByKeys(keys: string[], openUrl?: string) {
  const stored = await chrome.storage.local.get([
    'apiBaseUrl',
    'accessToken',
    'refreshToken',
    'acknowledgedAlertKeys',
    'unacknowledgedAlerts',
  ]);
  const keySet = new Set(keys);
  const currentAlerts: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
    ? stored.unacknowledgedAlerts
    : [];
  const acknowledgedKeys: string[] = Array.isArray(stored.acknowledgedAlertKeys)
    ? [...stored.acknowledgedAlertKeys]
    : [];

  const toMarkReadIds: string[] = [];
  for (const item of currentAlerts) {
    if (keySet.has(item.key) && item.notificationId) {
      toMarkReadIds.push(item.notificationId);
    }
  }

  for (const k of keys) {
    if (!acknowledgedKeys.includes(k)) {
      acknowledgedKeys.push(k);
    }
  }

  const remainingAlerts = currentAlerts.filter((a) => !keySet.has(a.key));

  await chrome.storage.local.set({
    acknowledgedAlertKeys: acknowledgedKeys.slice(-300),
    unacknowledgedAlerts: remainingAlerts,
  });

  if (remainingAlerts.length === 0) {
    await chrome.alarms.clear(REOPEN_ALARM_NAME).catch(() => {});
  }

  // Abre o link na janela principal do Chrome (se solicitado)
  if (openUrl) {
    await openUrlInMainBrowserWindow(openUrl);
  }

  // Marca as notificações pessoais como lidas no backend
  if (toMarkReadIds.length > 0 && (stored.accessToken || stored.refreshToken)) {
    const baseUrl = (stored.apiBaseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
    const tokenRef = {
      token: stored.accessToken || undefined,
      refreshToken: stored.refreshToken || undefined,
    };
    for (const notifId of toMarkReadIds) {
      try {
        await fetchWithAuth(baseUrl, `/notifications/${notifId}/read`, tokenRef, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
      } catch {
        // ignora erro transitório
      }
    }
  }

  // Atualiza badge e lista
  await checkNotifications();
}

chrome.notifications.onClicked.addListener(async (notificationId: string) => {
  const stored = await chrome.storage.local.get([
    'webBaseUrl',
    'lastNotificationLinkMap',
  ]);
  const webBase = (stored.webBaseUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
  const entry = stored.lastNotificationLinkMap?.[notificationId];
  const rel =
    typeof entry === 'string'
      ? entry
      : entry?.linkUrl || '/demands';

  chrome.notifications.clear(notificationId);

  if (entry && typeof entry !== 'string' && entry.alertKey) {
    await acknowledgeAlertsByKeys([entry.alertKey], `${webBase}${rel}`);
  } else {
    await openUrlInMainBrowserWindow(`${webBase}${rel}`);
  }
});

chrome.runtime.onMessage.addListener(
  (message: any, sender: any, sendResponse: (res: any) => void) => {
    if (message?.type === 'GET_SYNC_STATUS') {
      chrome.storage.local
        .get(['user', 'webBaseUrl', 'accessToken', 'refreshToken'])
        .then((stored: any) => {
          sendResponse({
            ok: true,
            userId: stored.user?.id || null,
            webBaseUrl: stored.webBaseUrl || null,
            hasToken: Boolean(stored.accessToken || stored.refreshToken),
          });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'SYNC_WEB_SESSION') {
      (async () => {
        const senderUrl = sender?.tab?.url;
        if (!senderUrl || !message.apiBaseUrl || !message.accessToken) {
          sendResponse({ ok: false, error: 'Dados de sessão inválidos.' });
          return;
        }

        let senderOrigin = '';
        let targetOrigin = '';
        try {
          senderOrigin = new URL(senderUrl).origin;
          targetOrigin = new URL(message.apiBaseUrl).origin;
        } catch {
          sendResponse({ ok: false, error: 'URL de origem inválida.' });
          return;
        }

        // Garante que apenas a própria origem onde o usuário logou possa sincronizar a sessão
        if (senderOrigin !== targetOrigin) {
          sendResponse({ ok: false, error: 'Origem não autorizada para sincronização.' });
          return;
        }

        // Valida o token recebido diretamente contra /api/v1/auth/me daquela origem
        const verifyRes = await fetch(`${targetOrigin}/api/v1/auth/me`, {
          headers: {
            Authorization: `Bearer ${message.accessToken}`,
            'X-Client-Surface': 'EXTENSION',
          },
        });
        if (!verifyRes.ok) {
          sendResponse({ ok: false, error: 'Token rejeitado pelo servidor.' });
          return;
        }
        const verified = await verifyRes.json();
        const verifiedUser = verified?.user || message.user;

        const prev = await chrome.storage.local.get(['user']);
        const userChanged = Boolean(prev.user?.id && prev.user.id !== verifiedUser?.id);

        await chrome.storage.local.set({
          apiBaseUrl: targetOrigin,
          webBaseUrl: targetOrigin,
          accessToken: message.accessToken,
          refreshToken: message.refreshToken || null,
          user: verifiedUser,
          ...(userChanged
            ? {
                seenNotificationIds: [],
                seenPendingKeys: [],
                acknowledgedAlertKeys: [],
                unacknowledgedAlerts: [],
              }
            : {}),
        });

        await ensureAlarm();
        await checkNotifications();
        chrome.runtime.sendMessage({ type: 'SESSION_SYNCED' }).catch?.(() => {});
        sendResponse({ ok: true });
      })().catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'SYNC_WEB_LOGOUT') {
      (async () => {
        const stored = await chrome.storage.local.get([
          'apiBaseUrl',
          'accessToken',
          'refreshToken',
        ]);
        if (stored.refreshToken && stored.apiBaseUrl) {
          try {
            const base = String(stored.apiBaseUrl).replace(/\/+$/, '');
            await fetch(`${base}/api/v1/auth/logout`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Client-Surface': 'EXTENSION',
                ...(stored.accessToken ? { Authorization: `Bearer ${stored.accessToken}` } : {}),
              },
              body: JSON.stringify({ refreshToken: stored.refreshToken }),
            });
          } catch {
            // ignora erro transitório ao deslogar
          }
        }
        await Promise.all([
          setBadge(0, false),
          chrome.alarms.clear(REOPEN_ALARM_NAME).catch(() => {}),
          chrome.storage.local.set({
            accessToken: null,
            refreshToken: null,
            user: null,
            unacknowledgedAlerts: [],
            alertWindowId: null,
          }),
          closeAlertWindowIfOpen(),
        ]);
        chrome.runtime.sendMessage({ type: 'SESSION_SYNCED' }).catch?.(() => {});
        sendResponse({ ok: true });
      })().catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'CAPTURE_VISIBLE_TAB') {
      chrome.tabs.captureVisibleTab(
        null,
        { format: 'png' },
        (dataUrl: string | undefined) => {
          if (chrome.runtime.lastError || !dataUrl) {
            sendResponse({
              ok: false,
              error:
                chrome.runtime.lastError?.message ||
                'Não foi possível capturar esta aba (páginas internas chrome:// são protegidas pelo navegador).',
            });
          } else {
            sendResponse({ ok: true, dataUrl });
          }
        },
      );
      return true;
    }

    if (message?.type === 'GET_ACTIVE_TAB_INFO') {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs: any[]) => {
        const tab = tabs?.[0];
        let hostname = '';
        try {
          if (tab?.url) hostname = new URL(tab.url).hostname;
        } catch {
          hostname = '';
        }
        sendResponse({
          ok: true,
          url: tab?.url || '',
          title: tab?.title || '',
          hostname,
          windowId: tab?.windowId,
        });
      });
      return true;
    }

    if (message?.type === 'TRIGGER_NOTIFICATION_CHECK') {
      checkNotifications()
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'ACKNOWLEDGE_ALERTS') {
      const keys: string[] = Array.isArray(message.keys) ? message.keys : [];
      acknowledgeAlertsByKeys(keys, message.openUrl)
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'CLEAR_NOTIFICATION_BADGE') {
      Promise.all([
        setBadge(0, false),
        chrome.alarms.clear(REOPEN_ALARM_NAME).catch(() => {}),
        chrome.storage.local.set({
          unacknowledgedAlerts: [],
          alertWindowId: null,
        }),
        closeAlertWindowIfOpen(),
      ])
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message?.type === 'SEND_TEST_NOTIFICATION') {
      (async () => {
        const iconUrl = chrome.runtime.getURL('icons/icon128.png');
        const now = Date.now();
        const testAlertKey = `test:${now}`;
        const testNotifId = `rdt_test_${now}`;

        const stored = await chrome.storage.local.get([
          'unacknowledgedAlerts',
          'lastNotificationLinkMap',
          'desktopNotificationsEnabled',
        ]);
        const currentAlerts: AlertPopupItem[] = Array.isArray(stored.unacknowledgedAlerts)
          ? stored.unacknowledgedAlerts
          : [];
        const linkMap =
          stored.lastNotificationLinkMap && typeof stored.lastNotificationLinkMap === 'object'
            ? { ...stored.lastNotificationLinkMap }
            : {};

        linkMap[testNotifId] = { linkUrl: '/', alertKey: testAlertKey };

        const testItem: AlertPopupItem = {
          key: testAlertKey,
          source: 'TEST',
          title: 'Exemplo de Alerta Obrigatório',
          body: 'Assim que uma nova demanda, prazo, RNC ou Ouvidoria chegar no sistema, esta janela abrirá automaticamente por cima do navegador até você confirmar leitura.',
          linkUrl: '/',
          createdAt: new Date(now).toISOString(),
        };

        await chrome.storage.local.set({
          unacknowledgedAlerts: [testItem, ...currentAlerts],
          lastNotificationLinkMap: linkMap,
        });

        if (stored.desktopNotificationsEnabled !== false) {
          chrome.notifications.create(testNotifId, {
            type: 'basic',
            iconUrl,
            title: 'Notificações ativadas com sucesso!',
            message:
              'A janela popup automática também foi aberta para você testar a confirmação de leitura.',
            priority: 2,
          });
        }

        await openOrFocusAlertWindow();
        sendResponse({ ok: true });
      })().catch((err) => {
        sendResponse({ ok: false, error: err?.message || 'Erro ao testar alerta.' });
      });
      return true;
    }

    return false;
  },
);
