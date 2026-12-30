import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  ApiError,
  intakeApi,
  setUnauthorizedHandler,
  tokenStorage,
  StudentDto,
  LoginRequest,
  RegisterRequest,
} from '../api/intakeApi';
import { clearTrialLocalStorage } from '../utils/trialDevStorage';

export interface AuthContextType {
  student: StudentDto | null;
  token: string | null;
  role: string | null;
  loading: boolean;
  login: (req: LoginRequest) => Promise<void>;
  loginWithSms: (phone: string, code: string) => Promise<void>;
  register: (req: RegisterRequest) => Promise<void>;
  logout: () => void;
  refreshStudent: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

const INTAKE_DRAFT_PREFIX = 'intake_draft_';
const ROLE_STORAGE_KEY = 'mh_role';

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota/access errors
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function clearIntakeDrafts(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(INTAKE_DRAFT_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

function clearSessionStorage(): void {
  tokenStorage.clear();
  safeRemoveStorage(ROLE_STORAGE_KEY);
  clearIntakeDrafts();
  clearTrialLocalStorage();
}

interface ParsedJwtInfo {
  role: string | null;
  expired: boolean;
}

function parseJwtInfo(token: string | null): ParsedJwtInfo {
  if (!token) return { role: null, expired: false };
  const parts = token.split('.');
  if (parts.length < 2) return { role: null, expired: false };
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { role?: unknown; exp?: unknown };
    const expired =
      payload.exp === undefined
        ? false
        : typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)
          ? true
          : payload.exp * 1000 <= Date.now();
    const role =
      !expired && typeof payload.role === 'string' && payload.role.trim()
        ? payload.role.trim().toUpperCase()
        : null;
    return { role, expired };
  } catch {
    return { role: null, expired: false };
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [student, setStudent] = useState<StudentDto | null>(null);
  const [token, setToken] = useState<string | null>(() => {
    const currentToken = tokenStorage.get();
    return parseJwtInfo(currentToken).expired ? null : currentToken;
  });
  const [role, setRole] = useState<string | null>(() => {
    const currentToken = tokenStorage.get();
    const { role: tokenRole, expired } = parseJwtInfo(currentToken);
    if (expired) return null;
    return tokenRole || safeGetStorage(ROLE_STORAGE_KEY);
  });
  const [loading, setLoading] = useState<boolean>(true);

  const logout = useCallback(() => {
    clearSessionStorage();
    setToken(null);
    setStudent(null);
    setRole(null);
  }, []);

  const refreshStudent = useCallback(async () => {
    const currentToken = tokenStorage.get();
    if (!currentToken) {
      safeRemoveStorage(ROLE_STORAGE_KEY);
      setRole(null);
      setStudent(null);
      setLoading(false);
      return;
    }
    const { role: tokenRole, expired } = parseJwtInfo(currentToken);
    if (expired) {
      clearSessionStorage();
      setToken(null);
      setRole(null);
      setStudent(null);
      setLoading(false);
      return;
    }
    if (tokenRole) {
      safeSetStorage(ROLE_STORAGE_KEY, tokenRole);
      setRole(tokenRole);
    }
    try {
      const me = await intakeApi.getMe();
      setStudent(me);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        console.warn('Session token rejected, clearing credentials:', err);
        clearSessionStorage();
        setToken(null);
        setRole(null);
        setStudent(null);
      } else {
        console.warn('Transient error validating session, retaining credentials:', err);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [logout]);

  useEffect(() => {
    void refreshStudent();
  }, [refreshStudent]);

  const applyAuthResponse = useCallback(
    (res: import('../api/intakeApi').AuthResponse, fallbackName?: string, fallbackPhone?: string) => {
      clearSessionStorage();
      tokenStorage.set(res.token);
      setToken(res.token);
      const resolvedRole =
        (res.role ? String(res.role).trim().toUpperCase() : null) || parseJwtInfo(res.token).role;
      if (resolvedRole) {
        safeSetStorage(ROLE_STORAGE_KEY, resolvedRole);
        setRole(resolvedRole);
      } else {
        safeRemoveStorage(ROLE_STORAGE_KEY);
        setRole(null);
      }
      const s = res.student;
      setStudent({
        studentNumber: s?.studentNumber || res.studentNumber || '',
        fullName: s?.fullName || res.fullName || res.name || fallbackName || '',
        phone: s?.phone || res.phone || fallbackPhone || '',
        registeredAt: (s as any)?.createdAt || (s as any)?.registeredAt || new Date().toISOString(),
      });
    },
    []
  );

  const login = useCallback(
    async (req: LoginRequest) => {
      const res = await intakeApi.login(req);
      applyAuthResponse(res, req.identifier || req.studentNumber);
    },
    [applyAuthResponse]
  );

  const loginWithSms = useCallback(
    async (phone: string, code: string) => {
      const res = await intakeApi.loginWithSms(phone, code);
      applyAuthResponse(res, undefined, phone);
    },
    [applyAuthResponse]
  );

  const register = useCallback(
    async (req: RegisterRequest) => {
      const res = await intakeApi.register(req);
      applyAuthResponse(res, req.fullName, req.phone);
    },
    [applyAuthResponse]
  );

  const value = useMemo<AuthContextType>(
    () => ({
      student,
      token,
      role,
      loading,
      login,
      loginWithSms,
      register,
      logout,
      refreshStudent,
    }),
    [student, token, role, loading, login, loginWithSms, register, logout, refreshStudent]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function useOptionalAuth(): AuthContextType | null {
  return useContext(AuthContext) ?? null;
}
