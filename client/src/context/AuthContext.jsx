import { createContext, useCallback, useEffect, useState } from 'react';
import { ApiError } from '../services/apiClient.js';
import { authService } from '../services/authService.js';

export const AuthContext = createContext(null);

/**
 * Provides real session hydration and auth state without client-side token storage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);

  const refreshSession = useCallback(async (signal) => {
    setStatus('loading');
    setError(null);

    try {
      const data = await authService.getMe({ signal });
      const currentUser = data?.user ?? null;
      setUser(currentUser);
      setStatus(currentUser ? 'authenticated' : 'unauthenticated');
      return currentUser;
    } catch (err) {
      if (err?.name === 'AbortError') {
        return null;
      }

      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setStatus('unauthenticated');
        setError(null);
        return null;
      }

      setUser(null);
      setStatus('error');
      setError({
        message: err?.message || 'Unable to verify your session right now.',
        code: err?.code || 'SESSION_CHECK_FAILED',
      });
      return null;
    }
  }, []);

  const setAuthenticatedUser = useCallback((nextUser) => {
    setUser(nextUser ?? null);
    setStatus(nextUser ? 'authenticated' : 'unauthenticated');
    setError(null);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setStatus('unauthenticated');
    setError(null);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshSession(controller.signal);
    return () => controller.abort();
  }, [refreshSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        error,
        isAuthenticated: status === 'authenticated' && Boolean(user),
        refreshSession,
        setAuthenticatedUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
