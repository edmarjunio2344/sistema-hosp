import React, { createContext, useContext, useEffect, useState } from 'react';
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

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);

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
  };

  const completeSession = (accessToken: string, nextUser: UserDto) => {
    setAccessToken(accessToken);
    setUser(nextUser);
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } catch {
      // ignora falha de rede ao deslogar
    } finally {
      setAccessToken(null);
      setUser(null);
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
