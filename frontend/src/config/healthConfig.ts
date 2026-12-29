export const HEALTH_CONFIG = {
  /** Timeout for each individual GET /health request (ms). */
  requestTimeoutMs: 10_000,
  /** Initial delay before the first retry when the server is starting (ms). */
  initialRetryDelayMs: 5_000,
  /** Maximum delay between automatic retries (ms). */
  maxRetryDelayMs: 25_000,
  /** Exponential backoff multiplier per attempt. */
  backoffFactor: 1.5,
  /** Random jitter ratio (+/- 20%) applied to retry delays. */
  jitterRatio: 0.2,
  /** Maximum total automatic waiting duration (~4 minutes, covering ~3-minute cold starts). */
  maxWaitMs: 240_000,
  /** Maximum number of automatic health check requests before requiring manual retry. */
  maxAttempts: 14,
  /** Grace period before showing the cold-start message so fast responses do not flicker. */
  coldStartGraceMs: 1_500,
} as const;
