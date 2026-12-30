import axios from 'axios';
import { HEALTH_CONFIG } from '../config/healthConfig';

export type BackendAvailabilityStatus =
  | 'idle'
  | 'checking'
  | 'starting'
  | 'ready'
  | 'offline'
  | 'retrying'
  | 'unavailable';

export interface BackendHealthSnapshot {
  status: BackendAvailabilityStatus;
  attempts: number;
  lastCheckedAt: number | null;
  retryAfterSeconds: number | null;
  exhausted: boolean;
}

type Listener = (snapshot: BackendHealthSnapshot) => void;

const INITIAL_SNAPSHOT: BackendHealthSnapshot = {
  status: 'idle',
  attempts: 0,
  lastCheckedAt: null,
  retryAfterSeconds: null,
  exhausted: false,
};

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function isTabHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function isValidHealthPayload(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  return (data as { status?: unknown }).status === 'UP';
}

function parseRetryAfterSeconds(headerValue: unknown): number | null {
  const raw = String(headerValue ?? '').trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function computeNextDelayMs(attempt: number, retryAfterSeconds: number | null): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    return Math.min(HEALTH_CONFIG.maxRetryDelayMs, retryAfterSeconds * 1000);
  }
  const base = Math.min(
    HEALTH_CONFIG.maxRetryDelayMs,
    HEALTH_CONFIG.initialRetryDelayMs * Math.pow(HEALTH_CONFIG.backoffFactor, Math.max(0, attempt - 1)),
  );
  const jitter = base * HEALTH_CONFIG.jitterRatio * (Math.random() * 2 - 1);
  return Math.max(1_000, Math.round(base + jitter));
}

export class BackendHealthService {
  private snapshot: BackendHealthSnapshot = { ...INITIAL_SNAPSHOT };
  private listeners = new Set<Listener>();
  private inFlight: Promise<BackendHealthSnapshot> | null = null;
  private abortController: AbortController | null = null;
  private retryTimer: number | null = null;
  private cycleStartedAt: number | null = null;
  private generation = 0;
  private windowListenersAttached = false;
  private readonly getBaseUrl: () => string;

  constructor(getBaseUrl: () => string = () => import.meta.env.VITE_API_URL || '') {
    this.getBaseUrl = getBaseUrl;
  }

  getSnapshot(): BackendHealthSnapshot {
    return this.snapshot;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    this.attachWindowListeners();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.detachWindowListeners();
        // Defer cancellation to a microtask so React Strict Mode remounts do not abort in-flight checks.
        queueMicrotask(() => {
          if (this.listeners.size === 0) {
            this.pausePolling();
          }
        });
      }
    };
  }

  private pausePolling(): void {
    this.generation++;
    this.clearRetryTimer();
    this.abortController?.abort();
    this.abortController = null;
    this.inFlight = null;
  }

  /** Starts a health check if idle/unavailable, deduplicating concurrent calls. */
  ensureChecking(): Promise<BackendHealthSnapshot> {
    if (this.snapshot.status === 'ready') {
      return Promise.resolve(this.snapshot);
    }
    if (this.inFlight) {
      return this.inFlight;
    }
    if (this.retryTimer !== null && (this.snapshot.status === 'starting' || this.snapshot.status === 'retrying')) {
      return Promise.resolve(this.snapshot);
    }
    return this.checkNow();
  }

  /** Resets the retry budget and triggers an immediate manual check. */
  retry(): Promise<BackendHealthSnapshot> {
    this.clearRetryTimer();
    this.cycleStartedAt = Date.now();
    this.snapshot = {
      ...this.snapshot,
      attempts: 0,
      retryAfterSeconds: null,
      exhausted: false,
    };
    return this.checkNow();
  }

  checkNow(): Promise<BackendHealthSnapshot> {
    if (this.inFlight) {
      return this.inFlight;
    }
    this.clearRetryTimer();

    if (!isOnline()) {
      this.updateSnapshot({
        ...this.snapshot,
        status: 'offline',
        retryAfterSeconds: null,
      });
      return Promise.resolve(this.snapshot);
    }

    const cycleGen = ++this.generation;
    if (this.cycleStartedAt === null) {
      this.cycleStartedAt = Date.now();
    }

    const attemptNumber = this.snapshot.attempts + 1;
    const nextStatus: BackendAvailabilityStatus =
      attemptNumber === 1 && this.snapshot.status === 'idle' ? 'checking' : this.snapshot.status === 'starting' ? 'starting' : 'retrying';

    this.updateSnapshot({
      ...this.snapshot,
      status: nextStatus,
      attempts: attemptNumber,
      exhausted: false,
    });

    const controller = new AbortController();
    this.abortController = controller;
    const baseUrl = this.getBaseUrl().replace(/\/+$/, '');
    const url = `${baseUrl}/health`;

    const promise = axios
      .get(url, {
        timeout: HEALTH_CONFIG.requestTimeoutMs,
        signal: controller.signal,
        // Never send credentials/cookies or interceptors
        withCredentials: false,
        headers: { Accept: 'application/json' },
      })
      .then((res) => {
        if (cycleGen !== this.generation) return this.snapshot;
        if (isValidHealthPayload(res.data)) {
          this.cycleStartedAt = null;
          this.updateSnapshot({
            status: 'ready',
            attempts: attemptNumber,
            lastCheckedAt: Date.now(),
            retryAfterSeconds: null,
            exhausted: false,
          });
          return this.snapshot;
        }
        // HTTP 200 with invalid JSON / HTML / unexpected body
        return this.handleFailure(cycleGen, attemptNumber, 'unavailable', null);
      })
      .catch((err: unknown) => {
        if (cycleGen !== this.generation || axios.isCancel(err)) {
          return this.snapshot;
        }
        if (!isOnline()) {
          this.updateSnapshot({
            ...this.snapshot,
            status: 'offline',
            lastCheckedAt: Date.now(),
            retryAfterSeconds: null,
          });
          return this.snapshot;
        }
        if (axios.isAxiosError(err) && err.response) {
          const status = err.response.status;
          if (status === 429) {
            const retryAfter = parseRetryAfterSeconds(err.response.headers?.['retry-after']) ?? 15;
            return this.handleFailure(cycleGen, attemptNumber, 'retrying', retryAfter);
          }
          if (status === 502 || status === 503 || status === 504) {
            return this.handleFailure(cycleGen, attemptNumber, 'starting', null);
          }
          // HTTP 500 or unexpected 4xx/5xx on /health
          return this.handleFailure(cycleGen, attemptNumber, 'unavailable', null);
        }
        // Network error, connection reset, or request timeout: treat as starting during cold-start window
        return this.handleFailure(cycleGen, attemptNumber, 'starting', null);
      })
      .finally(() => {
        if (this.inFlight === promise) {
          this.inFlight = null;
        }
        if (this.abortController === controller) {
          this.abortController = null;
        }
      });

    this.inFlight = promise;
    return promise;
  }

  dispose(): void {
    this.generation++;
    this.clearRetryTimer();
    this.abortController?.abort();
    this.abortController = null;
    this.inFlight = null;
    this.cycleStartedAt = null;
    this.detachWindowListeners();
  }

  resetForTests(): void {
    this.dispose();
    this.snapshot = { ...INITIAL_SNAPSHOT };
    this.listeners.clear();
  }

  private handleFailure(
    cycleGen: number,
    attemptNumber: number,
    failureStatus: 'starting' | 'retrying' | 'unavailable',
    retryAfterSeconds: number | null,
  ): BackendHealthSnapshot {
    if (cycleGen !== this.generation) return this.snapshot;

    const elapsed = this.cycleStartedAt ? Date.now() - this.cycleStartedAt : 0;
    const budgetExhausted =
      attemptNumber >= HEALTH_CONFIG.maxAttempts || elapsed >= HEALTH_CONFIG.maxWaitMs;

    if (budgetExhausted) {
      this.cycleStartedAt = null;
      this.updateSnapshot({
        status: 'unavailable',
        attempts: attemptNumber,
        lastCheckedAt: Date.now(),
        retryAfterSeconds: null,
        exhausted: true,
      });
      return this.snapshot;
    }

    this.updateSnapshot({
      status: failureStatus,
      attempts: attemptNumber,
      lastCheckedAt: Date.now(),
      retryAfterSeconds,
      exhausted: false,
    });

    if (!isTabHidden() && isOnline()) {
      const delay = computeNextDelayMs(attemptNumber, retryAfterSeconds);
      this.scheduleRetry(cycleGen, delay);
    }

    return this.snapshot;
  }

  private scheduleRetry(cycleGen: number, delayMs: number): void {
    this.clearRetryTimer();
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      if (cycleGen !== this.generation) return;
      if (isTabHidden() || !isOnline()) return;
      void this.checkNow();
    }, delayMs);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private updateSnapshot(next: BackendHealthSnapshot): void {
    this.snapshot = next;
    this.listeners.forEach((listener) => listener(next));
  }

  private readonly onOnline = () => {
    if (this.snapshot.status === 'offline' || this.snapshot.status === 'starting' || this.snapshot.status === 'retrying') {
      void this.checkNow();
    }
  };

  private readonly onOffline = () => {
    this.clearRetryTimer();
    this.abortController?.abort();
    this.updateSnapshot({
      ...this.snapshot,
      status: 'offline',
      retryAfterSeconds: null,
    });
  };

  private readonly onVisibilityChange = () => {
    if (isTabHidden()) {
      this.clearRetryTimer();
      return;
    }
    if (
      (this.snapshot.status === 'starting' || this.snapshot.status === 'retrying') &&
      !this.snapshot.exhausted &&
      !this.inFlight &&
      this.retryTimer === null &&
      isOnline()
    ) {
      void this.checkNow();
    }
  };

  private attachWindowListeners(): void {
    if (this.windowListenersAttached || typeof window === 'undefined') return;
    this.windowListenersAttached = true;
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private detachWindowListeners(): void {
    if (!this.windowListenersAttached || typeof window === 'undefined') return;
    this.windowListenersAttached = false;
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }
}

export const backendHealthService = new BackendHealthService();
