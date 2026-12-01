import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { PLATFORM_KEYS, clearPlatformSession, platformAuth } from './api';
import type { PlatformLoginResponse, PlatformUser } from './types';
import { Spinner } from '../components/ui';
import { tr } from '../i18n';

interface PlatformAuthValue {
  user: PlatformUser | null;
  ready: boolean;
  establish: (response: PlatformLoginResponse) => void;
  logout: () => Promise<void>;
}

const PlatformAuthContext = createContext<PlatformAuthValue | undefined>(undefined);

export const PlatformAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<PlatformUser | null>(() => {
    try {
      const saved = localStorage.getItem(PLATFORM_KEYS.user);
      return saved ? (JSON.parse(saved) as PlatformUser) : null;
    } catch {
      return null;
    }
  });
  const [ready, setReady] = useState(false);

  // Confirm the stored session with the server; the API client refreshes or clears it as needed.
  useEffect(() => {
    if (!localStorage.getItem(PLATFORM_KEYS.token)) {
      setUser(null);
      setReady(true);
      return;
    }
    platformAuth.me()
      .then((me) => {
        if (me && me.role === 'SUPER_ADMIN') {
          setUser(me);
          localStorage.setItem(PLATFORM_KEYS.user, JSON.stringify(me));
        } else {
          clearPlatformSession();
          setUser(null);
        }
      })
      .catch(() => {
        // The stored session is no longer valid (expired, or the server's signing key changed): start clean.
        clearPlatformSession();
        setUser(null);
      })
      .finally(() => setReady(true));
  }, []);

  const establish = useCallback((response: PlatformLoginResponse) => {
    if (!response.token || !response.user) return;
    localStorage.setItem(PLATFORM_KEYS.token, response.token);
    if (response.refreshToken) localStorage.setItem(PLATFORM_KEYS.refresh, response.refreshToken);
    localStorage.setItem(PLATFORM_KEYS.user, JSON.stringify(response.user));
    setUser(response.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await platformAuth.logout();
    } catch {
      /* the session is cleared locally regardless */
    }
    clearPlatformSession();
    setUser(null);
  }, []);

  return <PlatformAuthContext.Provider value={{ user, ready, establish, logout }}>{children}</PlatformAuthContext.Provider>;
};

export function usePlatformAuth(): PlatformAuthValue {
  const value = useContext(PlatformAuthContext);
  if (!value) throw new Error(tr('usePlatformAuth must be used inside PlatformAuthProvider'));
  return value;
}

/** Route guard: only signed-in platform administrators get through. */
export const RequirePlatformAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, ready } = usePlatformAuth();
  const location = useLocation();
  if (!ready) {
    return <div className="min-h-screen"><Spinner label={tr('Checking your session…')} /></div>;
  }
  if (!user) return <Navigate to="/super-admin/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
};
