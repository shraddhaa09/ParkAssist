import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import type { UserRole, Facility, LoginResponse, MyFacility } from '../types';
import { authApi } from '../api/authApi';
import { facilityApi } from '../api/facilityApi';
import { SESSION_KEYS, clearSession, storeTokens } from '../api/client';
import { tr } from '../i18n';

export interface UserSession {
  userId: string;
  username: string;
  role: UserRole;
  facilityId: string;
  name?: string | null;
}

interface AuthContextType {
  token: string | null;
  user: UserSession | null;
  facility: Facility | null;
  /** Facilities this administrator may manage (more than one enables the switcher). */
  facilities: MyFacility[];
  isAuthenticated: boolean;
  isLoading: boolean;
  /** One-time message shown on the sign-in page, e.g. why the session ended. */
  notice: string | null;
  clearNotice: () => void;
  login: (token: string, userId: string, role: UserRole, facilityId: string, username: string, refreshToken?: string | null) => Promise<void>;
  establish: (response: LoginResponse, username: string) => Promise<void>;
  switchFacility: (facilityId: string) => Promise<void>;
  logout: () => void;
  refreshFacility: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const readUser = (): UserSession | null => {
  try {
    const saved = localStorage.getItem(SESSION_KEYS.user);
    return saved ? (JSON.parse(saved) as UserSession) : null;
  } catch {
    return null;
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(SESSION_KEYS.token));
  const [user, setUser] = useState<UserSession | null>(readUser);
  const [facility, setFacility] = useState<Facility | null>(null);
  const [facilities, setFacilities] = useState<MyFacility[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notice, setNotice] = useState<string | null>(() => localStorage.getItem(SESSION_KEYS.notice));

  const clearNotice = useCallback(() => {
    localStorage.removeItem(SESSION_KEYS.notice);
    setNotice(null);
  }, []);

  const loadContext = useCallback(async (role: UserRole) => {
    try {
      setFacility(await facilityApi.getMyFacility());
    } catch (err) {
      console.error('Failed to load current facility info', err);
    }
    if (role === 'ADMIN') {
      authApi.myFacilities().then(setFacilities).catch(() => setFacilities([]));
    } else {
      setFacilities([]);
    }
  }, []);

  const saveUser = (session: UserSession) => {
    localStorage.setItem(SESSION_KEYS.user, JSON.stringify(session));
    setUser(session);
  };

  useEffect(() => {
    const initAuth = async () => {
      if (localStorage.getItem(SESSION_KEYS.token)) {
        try {
          const me = await authApi.getCurrentUser();
          const saved = readUser();
          const session: UserSession = {
            userId: me.id,
            role: me.role,
            facilityId: me.facilityId ?? '',
            username: me.username ?? saved?.username ?? 'User',
            name: me.name,
          };
          saveUser(session);
          setToken(localStorage.getItem(SESSION_KEYS.token));
          await loadContext(session.role);
        } catch (err) {
          const isAuthRejection =
            axios.isAxiosError(err) &&
            (err.response?.status === 401 || err.response?.status === 403);
          if (isAuthRejection) {
            clearSession();
            setToken(null);
            setUser(null);
          }
        }
      }
      setIsLoading(false);
    };
    initAuth();
  }, [loadContext]);

  const login = useCallback(async (
    newToken: string, userId: string, role: UserRole, facilityId: string, username: string, refreshToken?: string | null,
  ) => {
    storeTokens(newToken, refreshToken);
    clearNotice();
    setToken(newToken);
    saveUser({ userId, username, role, facilityId });
    await loadContext(role);
  }, [clearNotice, loadContext]);

  const establish = useCallback(async (response: LoginResponse, username: string) => {
    if (!response.token || !response.user) throw new Error(tr('Sign-in did not complete.'));
    storeTokens(response.token, response.refreshToken);
    clearNotice();
    setToken(response.token);
    saveUser({
      userId: response.user.id,
      role: response.user.role,
      facilityId: response.user.facilityId ?? '',
      username: response.user.username ?? username,
      name: response.user.name,
    });
    await loadContext(response.user.role);
  }, [clearNotice, loadContext]);

  const switchFacility = useCallback(async (facilityId: string) => {
    const response = await authApi.switchFacility(facilityId);
    if (!response.token || !response.user) throw new Error(tr('Could not switch facility.'));
    storeTokens(response.token, response.refreshToken);
    setToken(response.token);
    setUser((current) => {
      const next = { ...(current as UserSession), facilityId: response.user!.facilityId ?? '' };
      localStorage.setItem(SESSION_KEYS.user, JSON.stringify(next));
      return next;
    });
    await loadContext(response.user.role);
  }, [loadContext]);

  const logout = useCallback(() => {
    // Revoke the refresh tokens on the server; the local session is cleared either way.
    const current = localStorage.getItem(SESSION_KEYS.token);
    if (current) authApi.logout(current).catch(() => undefined);
    clearSession();
    setToken(null);
    setUser(null);
    setFacility(null);
    setFacilities([]);
  }, []);

  const refreshFacility = useCallback(async () => {
    if (token && user) await loadContext(user.role);
  }, [token, user, loadContext]);

  return (
    <AuthContext.Provider
      value={{
        token, user, facility, facilities, isAuthenticated: !!token && !!user, isLoading, notice, clearNotice,
        login, establish, switchFacility, logout, refreshFacility,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error(tr('useAuth must be used within an AuthProvider'));
  }
  return context;
};
