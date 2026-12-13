import { ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { loginUser, registerUser } from '../api/auth.api';
import { setUnauthorizedHandler } from '../api/client';
import { LoginPayload, PublicUser, RegisterPayload } from '../types/auth.types';

const TOKEN_KEY = 'seatflux_token';
const USER_KEY = 'seatflux_user';

interface AuthContextValue {
  user: PublicUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (payload: LoginPayload) => Promise<PublicUser>;
  register: (payload: RegisterPayload) => Promise<PublicUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStoredUser(): PublicUser | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null,
  );
  const [user, setUser] = useState<PublicUser | null>(() =>
    typeof window !== 'undefined' ? loadStoredUser() : null,
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const login = async (payload: LoginPayload): Promise<PublicUser> => {
    const res = await loginUser(payload);
    setToken(res.token);
    setUser(res.user);
    window.localStorage.setItem(TOKEN_KEY, res.token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    return res.user;
  };

  const register = async (payload: RegisterPayload): Promise<PublicUser> => {
    const res = await registerUser(payload);
    return res.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user),
        isAdmin: user?.role === 'ADMIN',
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
