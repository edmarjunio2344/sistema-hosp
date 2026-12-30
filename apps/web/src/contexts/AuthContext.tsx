import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { UserDto } from '@rdt/shared';
import { apiFetch, getAccessToken, setAccessToken } from '../lib/api';

interface LoginOutcome {
  requiresTwoFactor: boolean;
  challengeToken?: string;
}

interface AuthContextValue {
  user: UserDto | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<LoginOutcome>;
  verifyTwoFactor: (challengeToken: string, code: string) => Promise<void>;
  completeSession: (accessToken: string, user: UserDto) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  canMutate: boolean;
}

interface ExtensionPingStatus {
  installed: boolean;
  userId: string | null;
  webBaseUrl: string | null;
  hasToken: boolean;
}

function pingExtensionStatus(timeoutMs = 500): Promise<ExtensionPingStatus> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ installed: false, userId: null, webBaseUrl: null, hasToken: false });
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (status: ExtensionPingStatus) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      resolve(status);
    };
    const onMsg = (event: MessageEvent) => {
      if (event.source !== window) return;
      const d = event.data;
      if (d && d.source === 'RDT_EXTENSION' && d.type === 'PONG') {
        finish({
          installed: true,
          userId: d.userId || null,
          webBaseUrl: d.webBaseUrl || null,
          hasToken: Boolean(d.hasToken),
        });
      }
    };
    const timer = window.setTimeout(() => {
      finish({ installed: false, userId: null, webBaseUrl: null, hasToken: false });
    }, timeoutMs);

    window.addEventListener('message', onMsg);
    try {
      window.postMessage({ source: 'RDT_WEB_APP', type: 'PING' }, window.location.origin);
    } catch {
      finish({ installed: false, userId: null, webBaseUrl: null, hasToken: false });
    }
  });
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const syncingExtensionRef = useRef(false);

  const syncExtensionSession = useCallback(async (targetUser: UserDto | null, force = false) => {
    if (!targetUser || typeof window === 'undefined' || syncingExtensionRef.current) return;
    syncingExtensionRef.current = true;
    try {
      const status = await pingExtensionStatus(500);
      if (!status.installed) return;

      const currentOrigin = window.location.origin.replace(/\/+$/, '');
      const extOrigin = (status.webBaseUrl || '').replace(/\/+$/, '');
      const alreadySynced =
        status.hasToken && status.userId === targetUser.id && extOrigin === currentOrigin;

      if (!force && alreadySynced) return;

      const extSession = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        user: UserDto;
      }>('/auth/extension-session', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      window.postMessage(
        {
          source: 'RDT_WEB_APP',
          type: 'SYNC_SESSION',
          apiBaseUrl: currentOrigin,
          webBaseUrl: currentOrigin,
          accessToken: extSession.accessToken,
          refreshToken: extSession.refreshToken,
          user: extSession.user,
        },
        window.location.origin,
      );
    } catch {
      // Silencioso caso a extensão não esteja instalada ou erro transitório
    } finally {
      syncingExtensionRef.current = false;
    }
  }, []);

  const refreshUser = async () => {
    try {
      const data = await apiFetch<{ user: UserDto }>('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
      setAccessToken(null);
    }
  };

  useEffect(() => {
    // Captura retorno OAuth2 Google Workspace se houver #access_token=...
    if (window.location.hash.includes('access_token=')) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const token = params.get('access_token');
      if (token) {
        setAccessToken(token);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    (async () => {
      if (getAccessToken()) {
        await refreshUser();
      } else {
        try {
          const refreshed = await apiFetch<{ accessToken: string; user: UserDto }>(
            '/auth/refresh',
            { method: 'POST', body: JSON.stringify({}), skipAuthRefresh: true },
          );
          setAccessToken(refreshed.accessToken);
          setUser(refreshed.user);
        } catch {
          setUser(null);
        }
      }
      setLoading(false);
    })();
  }, []);

  // Sincroniza automaticamente a extensão quando o usuário autentica ou quando o content script fica pronto
  useEffect(() => {
    if (!user) return;
    void syncExtensionSession(user, false);

    const onBridgeReady = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data?.source === 'RDT_EXTENSION' && event.data?.type === 'READY') {
        void syncExtensionSession(user, false);
      }
    };
    window.addEventListener('message', onBridgeReady);
    return () => {
      window.removeEventListener('message', onBridgeReady);
    };
  }, [user, syncExtensionSession]);

  const login = async (email: string, password: string): Promise<LoginOutcome> => {
    const res = await apiFetch<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthRefresh: true,
    });

    if (res.requiresTwoFactor) {
      return { requiresTwoFactor: true, challengeToken: res.challengeToken };
    }

    setAccessToken(res.accessToken);
    setUser(res.user);
    void syncExtensionSession(res.user, true);
    return { requiresTwoFactor: false };
  };

  const verifyTwoFactor = async (challengeToken: string, code: string) => {
    const res = await apiFetch<any>('/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ challengeToken, code }),
      skipAuthRefresh: true,
    });
    setAccessToken(res.accessToken);
    setUser(res.user);
    void syncExtensionSession(res.user, true);
  };

  const completeSession = (accessToken: string, nextUser: UserDto) => {
    setAccessToken(accessToken);
    setUser(nextUser);
    void syncExtensionSession(nextUser, true);
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } catch {
      // ignora falha de rede ao deslogar
    } finally {
      setAccessToken(null);
      setUser(null);
      // A extensão permanece logada em segundo plano mesmo após sair do painel web
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        verifyTwoFactor,
        completeSession,
        logout,
        refreshUser,
        canMutate: Boolean(user && (user.role === 'ADMIN' || user.role === 'GESTOR')),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
