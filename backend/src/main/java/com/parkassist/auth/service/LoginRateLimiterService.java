package com.parkassist.auth.service;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.dto.CaptchaChallenge;
import com.parkassist.common.exception.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * Thread-safe, bounded-memory rate limiter for authentication, CAPTCHA challenges, and shared public demo logins.
 * <p>
 * Normal and Super Admin accounts are tracked per username for failed attempts (preserving existing thresholds),
 * while shared public demo accounts ({@code demo_admin}, {@code demo_entry}, {@code demo_exit}) isolate failed
 * attempts and temporary lockouts per {@code (clientKey, username)} so one visitor's mistakes never lock out
 * other visitors. All clients are additionally bounded by per-client sliding-window request limits that are
 * never cleared by a successful login.
 */
@Service
public class LoginRateLimiterService {

    private static final int DEFAULT_MAX_TRACKED_KEYS = 10_000;
    private static final Duration REQUEST_WINDOW = Duration.ofMinutes(1);
    private static final String DEFAULT_CLIENT_KEY = "local";

    private final int captchaThreshold;
    private final int lockoutThreshold;
    private final Duration lockoutDuration;
    private final Duration captchaExpiration;
    private final int demoLoginRequestsPerMinute;
    private final int clientLoginRequestsPerMinute;
    private final int maxTrackedKeys;
    private final Clock clock;

    private final Map<String, AttemptRecord> attempts = new ConcurrentHashMap<>();
    private final Map<String, CaptchaRecord> activeCaptchas = new ConcurrentHashMap<>();
    private final Map<String, Deque<Instant>> requestWindows = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    @Autowired
    public LoginRateLimiterService(
            @Value("${app.security.captcha-threshold:3}") int captchaThreshold,
            @Value("${app.security.lockout-threshold:5}") int lockoutThreshold,
            @Value("${app.security.lockout-minutes:15}") int lockoutMinutes,
            @Value("${app.security.captcha-expiration-minutes:5}") int captchaExpirationMinutes,
            @Value("${app.security.demo-login-requests-per-minute:10}") int demoLoginRequestsPerMinute,
            @Value("${app.security.client-login-requests-per-minute:30}") int clientLoginRequestsPerMinute,
            @Value("${app.security.max-tracked-keys:10000}") int maxTrackedKeys
    ) {
        this(captchaThreshold, lockoutThreshold, lockoutMinutes, captchaExpirationMinutes,
                demoLoginRequestsPerMinute, clientLoginRequestsPerMinute, maxTrackedKeys, Clock.systemUTC());
    }

    public LoginRateLimiterService(
            int captchaThreshold,
            int lockoutThreshold,
            int lockoutMinutes
    ) {
        this(captchaThreshold, lockoutThreshold, lockoutMinutes, 5, 10, 30, DEFAULT_MAX_TRACKED_KEYS, Clock.systemUTC());
    }

    public LoginRateLimiterService(
            int captchaThreshold,
            int lockoutThreshold,
            int lockoutMinutes,
            int captchaExpirationMinutes,
            int demoLoginRequestsPerMinute,
            int clientLoginRequestsPerMinute,
            int maxTrackedKeys,
            Clock clock
    ) {
        this.captchaThreshold = Math.max(1, captchaThreshold);
        this.lockoutThreshold = Math.max(1, lockoutThreshold);
        this.lockoutDuration = Duration.ofMinutes(Math.max(1, lockoutMinutes));
        this.captchaExpiration = Duration.ofMinutes(Math.max(1, captchaExpirationMinutes));
        this.demoLoginRequestsPerMinute = Math.max(1, demoLoginRequestsPerMinute);
        this.clientLoginRequestsPerMinute = Math.max(1, clientLoginRequestsPerMinute);
        this.maxTrackedKeys = Math.max(10, maxTrackedKeys);
        this.clock = clock;
    }

    /**
     * Enforces per-client request rate limits before authentication runs.
     * Successful logins do NOT reset these request-window counters.
     */
    public void checkAndRecordRequest(String username, String clientKey) {
        String normalizedClient = normalizeClient(clientKey);
        if (DemoAccountProtection.isSharedDemoUsername(username)) {
            enforceWindow("demo-req:" + normalizedClient, demoLoginRequestsPerMinute,
                    "Too many demo sign-in attempts from your connection. Please wait a moment and try again.");
        }
        enforceWindow("client-req:" + normalizedClient, clientLoginRequestsPerMinute,
                "Too many sign-in attempts from your connection. Please wait a moment and try again.");
    }

    private void enforceWindow(String windowKey, int limit, String message) {
        ensureCapacity(requestWindows, () -> evictOldestWindowEntries(Math.max(1, maxTrackedKeys / 10)));
        Instant now = clock.instant();
        Instant cutoff = now.minus(REQUEST_WINDOW);
        Deque<Instant> timestamps = requestWindows.computeIfAbsent(windowKey, k -> new ConcurrentLinkedDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && !timestamps.peekFirst().isAfter(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= limit) {
                Instant oldest = timestamps.peekFirst();
                long retryAfter = oldest == null ? 60L : Math.max(1L, Duration.between(now, oldest.plus(REQUEST_WINDOW)).getSeconds() + 1);
                throw new RateLimitExceededException(message, retryAfter);
            }
            timestamps.addLast(now);
        }
    }

    public boolean isLockedOut(String username) {
        return isLockedOut(username, DEFAULT_CLIENT_KEY);
    }

    public boolean isLockedOut(String username, String clientKey) {
        if (username == null) return false;
        String key = attemptKey(username, clientKey);
        AttemptRecord record = attempts.get(key);
        if (record == null) return false;
        Instant now = clock.instant();
        if (record.lockedUntil != null) {
            if (now.isBefore(record.lockedUntil)) {
                return true;
            }
            attempts.computeIfPresent(key, (k, existing) -> {
                if (existing.lockedUntil != null && !now.isBefore(existing.lockedUntil)) {
                    return null;
                }
                return existing;
            });
        }
        return false;
    }

    public long getRemainingLockoutSeconds(String username, String clientKey) {
        if (username == null) return 0;
        AttemptRecord record = attempts.get(attemptKey(username, clientKey));
        if (record != null && record.lockedUntil != null) {
            long seconds = Duration.between(clock.instant(), record.lockedUntil).getSeconds();
            return Math.max(1L, seconds);
        }
        return 0;
    }

    public long getRemainingLockoutMinutes(String username) {
        return getRemainingLockoutMinutes(username, DEFAULT_CLIENT_KEY);
    }

    public long getRemainingLockoutMinutes(String username, String clientKey) {
        long seconds = getRemainingLockoutSeconds(username, clientKey);
        return seconds <= 0 ? 0 : Math.max(1L, (seconds + 59) / 60);
    }

    public boolean isCaptchaRequired(String username) {
        return isCaptchaRequired(username, DEFAULT_CLIENT_KEY);
    }

    public boolean isCaptchaRequired(String username, String clientKey) {
        if (username == null) return false;
        AttemptRecord record = attempts.get(attemptKey(username, clientKey));
        return record != null && record.count >= captchaThreshold;
    }

    public void recordFailedAttempt(String username) {
        recordFailedAttempt(username, DEFAULT_CLIENT_KEY);
    }

    public void recordFailedAttempt(String username, String clientKey) {
        if (username == null) return;
        ensureCapacity(attempts, () -> evictOldestAttemptEntries(Math.max(1, maxTrackedKeys / 10)));
        String key = attemptKey(username, clientKey);
        Instant now = clock.instant();
        attempts.compute(key, (k, existing) -> {
            if (existing == null || (existing.lockedUntil != null && !now.isBefore(existing.lockedUntil))) {
                return new AttemptRecord(1, now, 1 >= lockoutThreshold ? now.plus(lockoutDuration) : null);
            }
            int newCount = existing.count + 1;
            Instant lockedUntil = existing.lockedUntil;
            if (newCount >= lockoutThreshold) {
                lockedUntil = now.plus(lockoutDuration);
            }
            return new AttemptRecord(newCount, now, lockedUntil);
        });
    }

    public void resetAttempts(String username) {
        resetAttempts(username, DEFAULT_CLIENT_KEY);
    }

    public void resetAttempts(String username, String clientKey) {
        if (username == null) return;
        attempts.remove(attemptKey(username, clientKey));
    }

    public CaptchaChallenge generateCaptcha(String username) {
        return generateCaptcha(username, DEFAULT_CLIENT_KEY);
    }

    public CaptchaChallenge generateCaptcha(String username, String clientKey) {
        ensureCapacity(activeCaptchas, () -> evictOldestCaptchaEntries(Math.max(1, maxTrackedKeys / 10)));
        int a = random.nextInt(10) + 1;
        int b = random.nextInt(10) + 1;
        int answer = a + b;
        String challengeId = UUID.randomUUID().toString();
        String question = "What is " + a + " + " + b + "?";
        activeCaptchas.put(challengeId, new CaptchaRecord(
                String.valueOf(answer),
                normalizeUsername(username),
                normalizeClient(clientKey),
                clock.instant().plus(captchaExpiration)
        ));
        return new CaptchaChallenge(challengeId, question);
    }

    public boolean validateCaptcha(String challengeId, String answer) {
        return validateCaptcha(challengeId, answer, null, DEFAULT_CLIENT_KEY);
    }

    public boolean validateCaptcha(String challengeId, String answer, String username, String clientKey) {
        if (challengeId == null || answer == null) return false;
        CaptchaRecord record = activeCaptchas.remove(challengeId);
        if (record == null) return false;
        if (clock.instant().isAfter(record.expiresAt)) return false;
        if (username != null && !record.username.equals(normalizeUsername(username))) return false;
        if (!record.clientKey.equals(normalizeClient(clientKey))) return false;
        return record.answer.trim().equalsIgnoreCase(answer.trim());
    }

    @Scheduled(fixedRate = 300_000)
    public void cleanupExpired() {
        Instant now = clock.instant();
        Instant staleCutoff = now.minus(lockoutDuration.multipliedBy(2));
        Instant windowCutoff = now.minus(REQUEST_WINDOW);
        activeCaptchas.entrySet().removeIf(entry -> now.isAfter(entry.getValue().expiresAt));
        attempts.entrySet().removeIf(entry -> {
            AttemptRecord r = entry.getValue();
            boolean lockExpired = r.lockedUntil == null || !now.isBefore(r.lockedUntil);
            return lockExpired && r.lastAttempt.isBefore(staleCutoff);
        });
        requestWindows.entrySet().removeIf(entry -> {
            Deque<Instant> q = entry.getValue();
            synchronized (q) {
                while (!q.isEmpty() && !q.peekFirst().isAfter(windowCutoff)) {
                    q.pollFirst();
                }
                return q.isEmpty();
            }
        });
    }

    int trackedAttemptCount() {
        return attempts.size();
    }

    int trackedCaptchaCount() {
        return activeCaptchas.size();
    }

    int trackedRequestWindowCount() {
        return requestWindows.size();
    }

    private String attemptKey(String username, String clientKey) {
        String normalizedUser = normalizeUsername(username);
        if (DemoAccountProtection.isSharedDemoUsername(normalizedUser)) {
            return "demo:" + normalizeClient(clientKey) + ":" + normalizedUser;
        }
        return "user:" + normalizedUser;
    }

    private static String normalizeUsername(String username) {
        return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeClient(String clientKey) {
        return (clientKey == null || clientKey.isBlank()) ? DEFAULT_CLIENT_KEY : clientKey.trim();
    }

    private void ensureCapacity(Map<String, ?> map, Runnable evictOldest) {
        if (map.size() >= maxTrackedKeys) {
            cleanupExpired();
            if (map.size() >= maxTrackedKeys) {
                evictOldest.run();
            }
        }
    }

    private void evictOldestAttemptEntries(int count) {
        attempts.entrySet().stream()
                .sorted(Comparator.comparing(e -> e.getValue().lastAttempt))
                .limit(count)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(attempts::remove);
    }

    private void evictOldestCaptchaEntries(int count) {
        activeCaptchas.entrySet().stream()
                .sorted(Comparator.comparing(e -> e.getValue().expiresAt))
                .limit(count)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(activeCaptchas::remove);
    }

    private void evictOldestWindowEntries(int count) {
        requestWindows.entrySet().stream()
                .limit(count)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(requestWindows::remove);
    }

    private static class AttemptRecord {
        final int count;
        final Instant lastAttempt;
        final Instant lockedUntil;

        AttemptRecord(int count, Instant lastAttempt, Instant lockedUntil) {
            this.count = count;
            this.lastAttempt = lastAttempt;
            this.lockedUntil = lockedUntil;
        }
    }

    private static class CaptchaRecord {
        final String answer;
        final String username;
        final String clientKey;
        final Instant expiresAt;

        CaptchaRecord(String answer, String username, String clientKey, Instant expiresAt) {
            this.answer = answer;
            this.username = username;
            this.clientKey = clientKey;
            this.expiresAt = expiresAt;
        }
    }
}
