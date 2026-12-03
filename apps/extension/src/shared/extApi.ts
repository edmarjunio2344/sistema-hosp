import { UserDto } from '@rdt/shared';

export interface ExtensionSession {
  apiBaseUrl: string;
  webBaseUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  user: UserDto | null;
}

const DEFAULT_API = 'http://localhost:3333';
const DEFAULT_WEB = 'http://localhost:5173';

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
      apiBaseUrl: (data.apiBaseUrl || DEFAULT_API).replace(/\/$/, ''),
      webBaseUrl: (data.webBaseUrl || DEFAULT_WEB).replace(/\/$/, ''),
      accessToken: data.accessToken || null,
      refreshToken: data.refreshToken || null,
      user: data.user || null,
    };
  }
  return {
    apiBaseUrl: (localStorage.getItem('rdt_ext_api') || DEFAULT_API).replace(/\/$/, ''),
    webBaseUrl: (localStorage.getItem('rdt_ext_web') || DEFAULT_WEB).replace(/\/$/, ''),
    accessToken: localStorage.getItem('rdt_ext_access'),
    refreshToken: localStorage.getItem('rdt_ext_refresh'),
    user: JSON.parse(localStorage.getItem('rdt_ext_user') || 'null'),
  };
}

export async function saveSession(partial: Partial<ExtensionSession>) {
  if (hasChromeStorage) {
    await chrome.storage.local.set(partial);
    return;
  }
  if (partial.apiBaseUrl !== undefined) localStorage.setItem('rdt_ext_api', partial.apiBaseUrl);
  if (partial.webBaseUrl !== undefined) localStorage.setItem('rdt_ext_web', partial.webBaseUrl);
  if (partial.accessToken !== undefined) {
    if (partial.accessToken) localStorage.setItem('rdt_ext_access', partial.accessToken);
    else localStorage.removeItem('rdt_ext_access');
  }
  if (partial.refreshToken !== undefined) {
    if (partial.refreshToken) localStorage.setItem('rdt_ext_refresh', partial.refreshToken);
    else localStorage.removeItem('rdt_ext_refresh');
  }
  if (partial.user !== undefined) {
    localStorage.setItem('rdt_ext_user', JSON.stringify(partial.user));
  }
}

export async function clearSession() {
  await saveSession({ accessToken: null, refreshToken: null, user: null });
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
  if (session.accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  let res = await fetch(url, { ...options, headers });

  if (res.status === 401 && session.refreshToken && !path.startsWith('/auth/')) {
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
      headers.set('Authorization', `Bearer ${data.accessToken}`);
      res = await fetch(url, { ...options, headers });
    } else {
      await clearSession();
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
    throw new Error(msg);
  }

  return (await res.json()) as T;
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
