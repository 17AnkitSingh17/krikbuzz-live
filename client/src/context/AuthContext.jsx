import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../lib/api';

const AuthContext = createContext(null);

const STORAGE_TOKEN_KEY = 'krikbuzz_token';
const STORAGE_USER_KEY = 'krikbuzz_user';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_TOKEN_KEY) || '');
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_USER_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState(false);

  const persistSession = useCallback((nextToken, nextUser) => {
    setToken(nextToken);
    setUser(nextUser);
    localStorage.setItem(STORAGE_TOKEN_KEY, nextToken);
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(nextUser));
  }, []);

  const logout = useCallback(() => {
    setToken('');
    setUser(null);
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_USER_KEY);
  }, []);

  // Validate stored token on page load if /api/auth/me exists
  useEffect(() => {
    if (!token) return;
    let active = true;

    apiRequest('/api/auth/me', { token })
      .then((res) => {
        if (active && res?.user) {
          setUser(res.user);
          localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(res.user));
        }
      })
      .catch((err) => {
        if (active && err.status === 401) {
          logout();
        }
      });

    return () => {
      active = false;
    };
  }, [token, logout]);

  const login = useCallback(
    async ({ email, password }) => {
      setAuthLoading(true);
      try {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        persistSession(res.token, res.user);
        return res.user;
      } finally {
        setAuthLoading(false);
      }
    },
    [persistSession]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      setAuthLoading(true);
      try {
        const res = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: { name, email, password },
        });
        persistSession(res.token, res.user);
        return res.user;
      } finally {
        setAuthLoading(false);
      }
    },
    [persistSession]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated: Boolean(token && user),
        isAdmin: user?.role === 'admin',
        authLoading,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}