import { useCallback, useEffect, useMemo, useState } from 'react';
import { getErrorMessage, registerApiHandlers, TOKEN_KEY } from '../api/client';
import { authApi } from '../api/endpoints';
import ErrorState from '../components/ErrorState';
import { useNotify } from '../hooks/useNotify';
import { STAFF_ROLES } from '../utils/constants';
import { AuthContext } from './contexts';

/**
 * Holds the logged-in user and JWT. The token lives in localStorage so a page
 * refresh keeps the session; on load the app calls GET /auth/me to restore the user.
 */
export function AuthProvider({ children }) {
  const notify = useNotify();
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(() => !!localStorage.getItem(TOKEN_KEY));
  const [restoreError, setRestoreError] = useState(null); // null | { message }

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const retryRestore = () => {
    setInitializing(true);
    setRestoreError(null);
  };

  const startSession = useCallback((result) => {
    localStorage.setItem(TOKEN_KEY, result.accessToken);
    setToken(result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  // Axios 401 handler: token expired or revoked -> back to login.
  useEffect(() => {
    registerApiHandlers({
      onUnauthorized: () => {
        if (localStorage.getItem(TOKEN_KEY)) notify.warning('Your session has ended. Log in again to continue.');
        clearSession();
      },
      onError: (message) => notify.error(message),
    });
  }, [clearSession, notify]);

  // Restore the session on first load. A 401 ends it (see above). Any other error, for example a server
  // that is just restarting, says nothing about the token: keep the session and offer to try again.
  useEffect(() => {
    if (!token || user) {
      setInitializing(false);
      return;
    }
    if (restoreError) return;
    let cancelled = false;
    authApi
      .me()
      .then((me) => !cancelled && setUser(me))
      .catch((error) => !cancelled && error.response?.status !== 401 && setRestoreError({ message: getErrorMessage(error) }))
      .finally(() => !cancelled && setInitializing(false));
    return () => {
      cancelled = true;
    };
  }, [token, user, restoreError]);

  const login = useCallback(async (email, password) => startSession(await authApi.login({ email, password })), [startSession]);

  const register = useCallback(async (data) => startSession(await authApi.register(data)), [startSession]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(); // bumps tokenVersion on the server: every old token is now invalid
    } catch {
      /* already logged out or offline - clear locally anyway */
    }
    clearSession();
    notify.success('You have been logged out.');
  }, [clearSession, notify]);

  const value = useMemo(
    () => ({
      user,
      token,
      initializing,
      isAuthenticated: !!user,
      // Only for showing and hiding things: the API checks role and department on every request.
      isStaff: STAFF_ROLES.includes(user?.role),
      isAdmin: user?.role === 'ADMIN',
      canTriage: user?.role === 'OFFICER' || user?.role === 'HEAD',
      login,
      register,
      logout,
      setUser,
      startSession,
    }),
    [user, token, initializing, login, register, logout, startSession],
  );

  return (
    <AuthContext.Provider value={value}>
      {restoreError ? <main className="container py-5"><div className="panel"><ErrorState error={restoreError} onRetry={retryRestore} /></div></main> : children}
    </AuthContext.Provider>
  );
}
