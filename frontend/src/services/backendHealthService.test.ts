import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { BackendHealthService } from './backendHealthService';
import { HEALTH_CONFIG } from '../config/healthConfig';

function makeAxiosError(status?: number, code?: string, headers?: Record<string, string>) {
  return new AxiosError(
    code ?? 'Error',
    code,
    undefined,
    undefined,
    status
      ? {
          status,
          statusText: 'Error',
          headers: new AxiosHeaders(headers),
          config: { headers: new AxiosHeaders() },
          data: '<html>Gateway Error</html>',
        }
      : undefined,
  );
}

describe('BackendHealthService', () => {
  let service: BackendHealthService;
  let getSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // zero jitter
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    service = new BackendHealthService(() => 'https://api.example.test');
    getSpy = vi.spyOn(axios, 'get');
  });

  afterEach(() => {
    service.dispose();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('becomes ready immediately when GET /health returns { status: "UP" } and sends no auth headers', async () => {
    getSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });

    const snap = await service.ensureChecking();
    expect(snap.status).toBe('ready');
    expect(snap.attempts).toBe(1);
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledWith(
      'https://api.example.test/health',
      expect.objectContaining({ timeout: HEALTH_CONFIG.requestTimeoutMs, withCredentials: false }),
    );
  });

  it.each([
    ['5s', 5_000, 1],
    ['30s', 30_000, 3],
    ['60s', 60_000, 4],
    ['120s', 120_000, 7],
    ['180s', 180_000, 9],
  ])('recovers after a %s cold start and stops polling once ready', async (_label, _duration, failuresBeforeReady) => {
    for (let i = 0; i < failuresBeforeReady; i++) {
      getSpy.mockRejectedValueOnce(makeAxiosError(502));
    }
    getSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });

    await service.ensureChecking();
    expect(service.getSnapshot().status).toBe('starting');

    for (let i = 0; i < failuresBeforeReady; i++) {
      await vi.advanceTimersByTimeAsync(HEALTH_CONFIG.maxRetryDelayMs);
    }

    expect(service.getSnapshot().status).toBe('ready');
    expect(service.getSnapshot().attempts).toBe(failuresBeforeReady + 1);

    // No further polling after ready
    const countAfterReady = getSpy.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getSpy).toHaveBeenCalledTimes(countAfterReady);
  });

  it.each([
    ['timeout', makeAxiosError(undefined, 'ECONNABORTED'), 'starting'],
    ['network error', makeAxiosError(undefined, 'ERR_NETWORK'), 'starting'],
    ['connection reset', makeAxiosError(undefined, 'ECONNRESET'), 'starting'],
    ['HTTP 502', makeAxiosError(502), 'starting'],
    ['HTTP 503', makeAxiosError(503), 'starting'],
    ['HTTP 504', makeAxiosError(504), 'starting'],
    ['HTTP 500', makeAxiosError(500), 'unavailable'],
    ['HTTP 429 with Retry-After', makeAxiosError(429, undefined, { 'retry-after': '12' }), 'retrying'],
  ])('classifies %s appropriately', async (_label, err, expectedStatus) => {
    getSpy.mockRejectedValueOnce(err);
    const snap = await service.checkNow();
    expect(snap.status).toBe(expectedStatus);
  });

  it.each([
    ['invalid JSON / string', 'not-json'],
    ['HTML gateway page', '<html>502</html>'],
    ['empty response', ''],
    ['unexpected health body', { status: 'DOWN' }],
  ])('treats HTTP 200 with %s as unavailable rather than ready', async (_label, payload) => {
    getSpy.mockResolvedValueOnce({ status: 200, data: payload });
    const snap = await service.checkNow();
    expect(snap.status).toBe('unavailable');
  });

  it('exhausts retry budget cleanly and supports manual retry recovery', async () => {
    getSpy.mockRejectedValue(makeAxiosError(503));

    await service.ensureChecking();
    for (let i = 0; i < HEALTH_CONFIG.maxAttempts; i++) {
      await vi.advanceTimersByTimeAsync(HEALTH_CONFIG.maxRetryDelayMs);
    }

    expect(service.getSnapshot().status).toBe('unavailable');
    expect(service.getSnapshot().exhausted).toBe(true);
    expect(service.getSnapshot().attempts).toBeGreaterThanOrEqual(10);
    expect(service.getSnapshot().attempts).toBeLessThanOrEqual(HEALTH_CONFIG.maxAttempts);

    // Manual retry resets budget and succeeds
    getSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });
    const recovered = await service.retry();
    expect(recovered.status).toBe('ready');
    expect(recovered.exhausted).toBe(false);
  });

  it('handles offline state and rechecks automatically when browser reconnects', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const unsub = service.subscribe(() => undefined);

    const offlineSnap = await service.ensureChecking();
    expect(offlineSnap.status).toBe('offline');
    expect(getSpy).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    getSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });
    window.dispatchEvent(new Event('online'));
    await vi.runAllTimersAsync();

    expect(service.getSnapshot().status).toBe('ready');
    unsub();
  });

  it('deduplicates concurrent health checks and ignores cancelled/stale responses', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    getSpy.mockImplementationOnce(
      () => new Promise((_resolve, reject) => {
        rejectFirst = reject;
      }),
    );

    const p1 = service.ensureChecking();
    const p2 = service.ensureChecking();
    expect(getSpy).toHaveBeenCalledTimes(1);

    // Cancel via dispose (simulating unmount / StrictMode cleanup) -> no visible error
    service.dispose();
    rejectFirst(new AxiosError('canceled', 'ERR_CANCELED'));
    await expect(Promise.all([p1, p2])).resolves.toBeDefined();
  });

  it('pauses scheduled retries when tab is hidden and resumes when visible', async () => {
    const unsub = service.subscribe(() => undefined);
    getSpy.mockRejectedValueOnce(makeAxiosError(503));
    await service.ensureChecking();
    expect(service.getSnapshot().status).toBe('starting');

    // Tab hidden: clears retry timer
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const callsWhileHidden = getSpy.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getSpy).toHaveBeenCalledTimes(callsWhileHidden);

    // Tab visible again: resumes check and recovers
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    getSpy.mockResolvedValueOnce({ status: 200, data: { status: 'UP' } });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.runAllTimersAsync();
    expect(service.getSnapshot().status).toBe('ready');
    unsub();
  });

  it('cancels polling when last subscriber unmounts but preserves in-flight check across React Strict Mode remount', async () => {
    let resolveFirst!: (value: unknown) => void;
    getSpy.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );

    // Strict Mode mount -> unmount -> remount in the same tick
    const unsub1 = service.subscribe(() => undefined);
    const p1 = service.ensureChecking();
    unsub1();
    const unsub2 = service.subscribe(() => undefined);
    const p2 = service.ensureChecking();

    // Flush microtasks; should NOT cancel because unsub2 re-subscribed
    await Promise.resolve();
    expect(getSpy).toHaveBeenCalledTimes(1);

    resolveFirst({ status: 200, data: { status: 'UP' } });
    await Promise.all([p1, p2]);
    expect(service.getSnapshot().status).toBe('ready');

    // Now truly unmount last subscriber while a new retry timer is pending
    unsub2();
    getSpy.mockRejectedValueOnce(makeAxiosError(502));
    const unsub3 = service.subscribe(() => undefined);
    await service.checkNow();
    expect(service.getSnapshot().status).toBe('starting');
    unsub3();
    await Promise.resolve(); // microtask runs pausePolling()

    const callsAfterUnmount = getSpy.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getSpy).toHaveBeenCalledTimes(callsAfterUnmount);
  });
});
