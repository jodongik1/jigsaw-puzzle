import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ApiUser } from '../../shared/api-types';
import { bootstrapAnonymous, getMe, logout as apiLogout } from '../api/auth';

export type AuthStatus = 'loading' | 'ready' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: ApiUser | null;
  error: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<ApiUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  const bootstrap = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const me = await getMe();
      if (me) {
        setUser(me.user);
        setStatus('ready');
        return;
      }
      const anon = await bootstrapAnonymous();
      setUser(anon.user);
      setStatus('ready');
    } catch (err) {
      console.error('auth bootstrap failed', err);
      setError(err instanceof Error ? err.message : '인증 초기화 실패');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch (err) {
      console.error('logout failed', err);
    }
    // 로그아웃 후 다시 익명 부트스트랩
    await bootstrap();
  }, [bootstrap]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      refresh: bootstrap,
      logout,
    }),
    [status, user, error, bootstrap, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
