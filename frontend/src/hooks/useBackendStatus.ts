import { useCallback, useEffect, useState } from 'react';
import { HEALTH_CONFIG } from '../config/healthConfig';
import {
  backendHealthService,
  type BackendHealthSnapshot,
} from '../services/backendHealthService';

export function useBackendStatus(autoStart = true) {
  const [snapshot, setSnapshot] = useState<BackendHealthSnapshot>(() =>
    backendHealthService.getSnapshot(),
  );
  const [graceElapsed, setGraceElapsed] = useState(false);

  useEffect(() => {
    const unsubscribe = backendHealthService.subscribe((next) => {
      setSnapshot(next);
    });
    if (autoStart) {
      void backendHealthService.ensureChecking();
    }
    return () => {
      unsubscribe();
    };
  }, [autoStart]);

  useEffect(() => {
    if (snapshot.status !== 'checking' && snapshot.status !== 'starting' && snapshot.status !== 'retrying') {
      setGraceElapsed(false);
      return;
    }
    if (snapshot.attempts > 1 || snapshot.status === 'starting' || snapshot.status === 'retrying') {
      setGraceElapsed(true);
      return;
    }
    const timer = window.setTimeout(() => setGraceElapsed(true), HEALTH_CONFIG.coldStartGraceMs);
    return () => window.clearTimeout(timer);
  }, [snapshot.status, snapshot.attempts]);

  const retry = useCallback(() => {
    void backendHealthService.retry();
  }, []);

  return {
    ...snapshot,
    /** True when initial fast check is still within the grace period (prevents UI flicker). */
    withinGracePeriod: snapshot.status === 'checking' && !graceElapsed,
    retry,
  };
}
