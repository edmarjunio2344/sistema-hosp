import { UserDto } from '@rdt/shared';

export interface ExtensionSession {
  apiBaseUrl: string;
  webBaseUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  user: UserDto | null;
}

export const DEFAULT_SERVER_URL = 'http://192.168.0.238:5173';

export function normalizeServerUrl(raw: string, fallback = DEFAULT_SERVER_URL): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return fallback;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

const hasChromeStorage = typeof chrome !== 'undefined' && Boolean(chrome?.storage?.local);

export async function getSession(): Promise<ExtensionSession> {
  if (hasChromeStorage) {
    const data = await chrome.storage.local.get([
      'apiBaseUrl',
      'webBaseUrl',
      'accessToken',
      'refreshToken',
      'user',
    ]);
    return {
      apiBaseUrl: normalizeServerUrl(data.apiBaseUrl, DEFAULT_SERVER_URL),
      webBaseUrl: normalizeServerUrl(data.webBaseUrl, DEFAULT_SERVER_URL),
      accessToken: data.accessToken || null,
      refreshToken: data.refreshToken || null,
      user: data.user || null,
    };
  }
  return {
    apiBaseUrl: normalizeServerUrl(localStorage.getItem('rdt_ext_api') || '', DEFAULT_SERVER_URL),
    webBaseUrl: normalizeServerUrl(localStorage.getItem('rdt_ext_web') || '', DEFAULT_SERVER_URL),
    accessToken: localStorage.getItem('rdt_ext_access'),
    refreshToken: localStorage.getItem('rdt_ext_refresh'),
    user: JSON.parse(localStorage.getItem('rdt_ext_user') || 'null'),
  };
}

export async function saveSession(partial: Partial<ExtensionSession>) {
  const normalized: Partial<ExtensionSession> = { ...partial };
  if (normalized.apiBaseUrl !== undefined) {
    normalized.apiBaseUrl = normalizeServerUrl(normalized.apiBaseUrl, DEFAULT_SERVER_URL);
  }
  if (normalized.webBaseUrl !== undefined) {
    normalized.webBaseUrl = normalizeServerUrl(normalized.webBaseUrl, DEFAULT_SERVER_URL);
  }

  if (hasChromeStorage) {
    await chrome.storage.local.set(normalized);
    return;
  }
  if (normalized.apiBaseUrl !== undefined) localStorage.setItem('rdt_ext_api', normalized.apiBaseUrl);
  if (normalized.webBaseUrl !== undefined) localStorage.setItem('rdt_ext_web', normalized.webBaseUrl);
  if (normalized.accessToken !== undefined) {
    if (normalized.accessToken) localStorage.setItem('rdt_ext_access', normalized.accessToken);
    else localStorage.removeItem('rdt_ext_access');
  }
  if (normalized.refreshToken !== undefined) {
    if (normalized.refreshToken) localStorage.setItem('rdt_ext_refresh', normalized.refreshToken);
    else localStorage.removeItem('rdt_ext_refresh');
  }
  if (normalized.user !== undefined) {
    localStorage.setItem('rdt_ext_user', JSON.stringify(normalized.user));
  }
}

export async function clearSession() {
  await saveSession({ accessToken: null, refreshToken: null, user: null });
}

export class ExtAuthExpiredError extends Error {
  constructor(message = 'Sessão expirada. Faça login novamente.') {
    super(message);
    this.name = 'ExtAuthExpiredError';
  }
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const session = await getSession();
    if (!session.refreshToken) {
      await clearSession();
      throw new ExtAuthExpiredError();
    }

    const refreshRes = await fetch(`${session.apiBaseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Surface': 'EXTENSION',
      },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });

    if (refreshRes.ok) {
      const data = await refreshRes.json();
      await saveSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
      return data.accessToken as string;
    }

    if (refreshRes.status === 401 || refreshRes.status === 403) {
      await clearSession();
      throw new ExtAuthExpiredError();
    }

    throw new Error(`Erro HTTP ${refreshRes.status} ao renovar sessão`);
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function logoutSession() {
  const session = await getSession();
  if (session.refreshToken) {
    try {
      await fetch(`${session.apiBaseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Surface': 'EXTENSION',
          ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    } catch {
      // ignora erro de rede ao sair
    }
  }
  await clearSession();
}

export async function extApiFetch<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const session = await getSession();
  const url = `${session.apiBaseUrl}/api/v1${path}`;
  const headers = new Headers(options.headers || {});
  headers.set('X-Client-Surface', 'EXTENSION');

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let token = session.accessToken;
  if (!token && session.refreshToken && !path.startsWith('/auth/')) {
    token = await refreshAccessTokenSingleFlight();
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res = await fetch(url, { ...options, headers });

  if (res.status === 401 && session.refreshToken && !path.startsWith('/auth/')) {
    const newToken = await refreshAccessTokenSingleFlight();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await fetch(url, { ...options, headers });
    }
  }

  if (!res.ok) {
    let msg = `Erro HTTP ${res.status}`;
    try {
      const err = await res.json();
      msg = Array.isArray(err?.message) ? err.message.join(' ') : err?.message || msg;
    } catch {
      // ignora
    }
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/2fa')) {
      throw new ExtAuthExpiredError(msg);
    }
    throw new Error(msg);
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function captureVisibleTab(): Promise<string> {
  if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) {
    throw new Error('Captura de aba disponível apenas rodando como Extensão no Chrome.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE_TAB' }, (res: any) => {
      if (res?.ok && res.dataUrl) resolve(res.dataUrl);
      else reject(new Error(res?.error || 'Falha ao capturar tela.'));
    });
  });
}

export async function getActiveTabInfo(): Promise<{
  url: string;
  title: string;
  hostname: string;
  windowId?: number;
}> {
  if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) {
    return { url: window.location.href, title: document.title, hostname: 'localhost' };
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_ACTIVE_TAB_INFO' }, (res: any) => {
      resolve(res || { url: '', title: '', hostname: '' });
    });
  });
}

export async function triggerNotificationCheck(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) return;
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'TRIGGER_NOTIFICATION_CHECK' }, () => resolve());
  });
}

export async function clearNotificationBadge(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) return;
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'CLEAR_NOTIFICATION_BADGE' }, () => resolve());
  });
}

export async function sendTestNotification(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) {
    throw new Error('Notificações nativas disponíveis apenas rodando como Extensão no Chrome.');
  }
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'SEND_TEST_NOTIFICATION' }, (res: any) => {
      if (res?.ok) resolve();
      else reject(new Error(res?.error || 'Não foi possível exibir a notificação de teste.'));
    });
  });
}

export async function getDesktopNotificationsEnabled(): Promise<boolean> {
  if (hasChromeStorage) {
    const data = await chrome.storage.local.get(['desktopNotificationsEnabled']);
    return data.desktopNotificationsEnabled !== false;
  }
  return localStorage.getItem('rdt_ext_desktop_notifs') !== 'false';
}

export async function setDesktopNotificationsEnabled(enabled: boolean): Promise<void> {
  if (hasChromeStorage) {
    await chrome.storage.local.set({ desktopNotificationsEnabled: enabled });
  } else {
    localStorage.setItem('rdt_ext_desktop_notifs', enabled ? 'true' : 'false');
  }
  if (enabled) {
    await triggerNotificationCheck();
  }
}

export async function getAutoPopupEnabled(): Promise<boolean> {
  if (hasChromeStorage) {
    const data = await chrome.storage.local.get(['autoPopupEnabled']);
    return data.autoPopupEnabled !== false;
  }
  return localStorage.getItem('rdt_ext_auto_popup') !== 'false';
}

export async function setAutoPopupEnabled(enabled: boolean): Promise<void> {
  if (hasChromeStorage) {
    await chrome.storage.local.set({ autoPopupEnabled: enabled });
  } else {
    localStorage.setItem('rdt_ext_auto_popup', enabled ? 'true' : 'false');
  }
  if (enabled) {
    await triggerNotificationCheck();
  }
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'image/png';
  const binary = atob(base64);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    arr[i] = binary.charCodeAt(i);
  }
  return new File([arr], filename, { type: mime });
}
