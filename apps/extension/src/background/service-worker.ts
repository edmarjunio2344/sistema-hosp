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
 *   de deduplicação de notificações já exibidas.
 * - notifications & alarms: consulta periodicamente prazos e novas demandas
 *   atribuídas ao colaborador, disparando alertas nativos do navegador.
 */

const ALARM_NAME = 'rdt_poll_notifications';
const DEFAULT_API_URL = 'http://localhost:3333';

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
});

chrome.alarms.onAlarm.addListener(async (alarm: any) => {
  if (alarm.name !== ALARM_NAME) return;
  await checkNotifications();
});

async function checkNotifications() {
  const stored = await chrome.storage.local.get([
    'apiBaseUrl',
    'accessToken',
    'seenNotificationIds',
  ]);
  const token = stored.accessToken;
  if (!token) return;

  const baseUrl = (stored.apiBaseUrl || DEFAULT_API_URL).replace(/\/$/, '');
  const seenIds: string[] = Array.isArray(stored.seenNotificationIds)
    ? stored.seenNotificationIds
    : [];

  try {
    const res = await fetch(`${baseUrl}/api/v1/notifications`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Client-Surface': 'EXTENSION',
      },
    });
    if (!res.ok) return;
    const list: Array<{
      id: string;
      title: string;
      body: string;
      linkUrl: string | null;
      readAt: string | null;
    }> = await res.json();

    const unreadNew = list.filter((n) => !n.readAt && !seenIds.includes(n.id));
    if (unreadNew.length === 0) return;

    const updatedSeen = [...seenIds];
    for (const n of unreadNew.slice(0, 4)) {
      updatedSeen.push(n.id);
      chrome.notifications.create(`rdt_${n.id}`, {
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: n.title,
        message: n.body,
        priority: 2,
      });
    }

    await chrome.storage.local.set({
      seenNotificationIds: updatedSeen.slice(-200),
      lastNotificationLinkMap: Object.fromEntries(
        unreadNew.map((n) => [`rdt_${n.id}`, n.linkUrl || '/demands']),
      ),
    });
  } catch {
    // Silencioso quando servidor offline
  }
}

chrome.notifications.onClicked.addListener(async (notificationId: string) => {
  const stored = await chrome.storage.local.get([
    'webBaseUrl',
    'lastNotificationLinkMap',
  ]);
  const webBase = (stored.webBaseUrl || 'http://localhost:5173').replace(/\/$/, '');
  const rel = stored.lastNotificationLinkMap?.[notificationId] || '/demands';
  chrome.tabs.create({ url: `${webBase}${rel}` });
  chrome.notifications.clear(notificationId);
});

chrome.runtime.onMessage.addListener(
  (message: any, _sender: any, sendResponse: (res: any) => void) => {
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
      checkNotifications().then(() => sendResponse({ ok: true }));
      return true;
    }

    return false;
  },
);
