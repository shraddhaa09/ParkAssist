package com.parkassist.auth.service;

import com.parkassist.auth.dto.CaptchaChallenge;
import com.parkassist.common.exception.RateLimitExceededException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoginRateLimiterServiceTests {

    private static final class MutableClock extends Clock {
        private Instant current;

        MutableClock(Instant initial) {
            this.current = initial;
        }

        void advance(Duration duration) {
            this.current = this.current.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneId.of("UTC");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return current;
        }
    }

    private static int solveMathQuestion(String question) {
        String[] tokens = question.replace("?", "").trim().split("\\s+");
        int a = Integer.parseInt(tokens[2]);
        int b = Integer.parseInt(tokens[4]);
        return a + b;
    }

    @Test
    void enforcesCaptchaAndLockoutThresholdsAndExpiresDeterministically() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-29T10:00:00Z"));
        LoginRateLimiterService limiter = new LoginRateLimiterService(3, 5, 15, 5, 10, 30, 1000, clock);

        String user = "regular_user";
        String client = "198.51.100.10";

        limiter.recordFailedAttempt(user, client);
        limiter.recordFailedAttempt(user, client);
        assertFalse(limiter.isCaptchaRequired(user, client));
        assertFalse(limiter.isLockedOut(user, client));

        // 3rd failure triggers CAPTCHA
        limiter.recordFailedAttempt(user, client);
        assertTrue(limiter.isCaptchaRequired(user, client));
        assertFalse(limiter.isLockedOut(user, client));

        // 5th failure triggers 15-minute lockout
        limiter.recordFailedAttempt(user, client);
        limiter.recordFailedAttempt(user, client);
        assertTrue(limiter.isLockedOut(user, client));
        assertEquals(15, limiter.getRemainingLockoutMinutes(user, client));
        assertEquals(900, limiter.getRemainingLockoutSeconds(user, client));

        // Advancing clock past 15 minutes clears lockout
        clock.advance(Duration.ofMinutes(15).plusSeconds(1));
        assertFalse(limiter.isLockedOut(user, client));
    }

    @Test
    void validatesCaptchaContextExpiryAndSingleUse() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-29T10:00:00Z"));
        LoginRateLimiterService limiter = new LoginRateLimiterService(3, 5, 15, 5, 10, 30, 1000, clock);

        CaptchaChallenge challenge = limiter.generateCaptcha("demo_admin", "198.51.100.10");
        String answer = String.valueOf(solveMathQuestion(challenge.question()));

        // Wrong answer or missing answer fails and consumes challenge
        assertFalse(limiter.validateCaptcha(challenge.challengeId(), null, "demo_admin", "198.51.100.10"));
        assertFalse(limiter.validateCaptcha(challenge.challengeId(), "999", "demo_admin", "198.51.100.10"));

        // Context isolation: challenge for demo_admin / client A cannot be used for demo_entry or client B
        CaptchaChallenge scoped = limiter.generateCaptcha("demo_admin", "198.51.100.10");
        String scopedAnswer = String.valueOf(solveMathQuestion(scoped.question()));
        assertFalse(limiter.validateCaptcha(scoped.challengeId(), scopedAnswer, "demo_entry", "198.51.100.10"));

        CaptchaChallenge clientScoped = limiter.generateCaptcha("demo_admin", "198.51.100.10");
        String clientAnswer = String.valueOf(solveMathQuestion(clientScoped.question()));
        assertFalse(limiter.validateCaptcha(clientScoped.challengeId(), clientAnswer, "demo_admin", "203.0.113.20"));

        // Valid context succeeds once, then reuse is rejected
        CaptchaChallenge valid = limiter.generateCaptcha("demo_admin", "198.51.100.10");
        String validAnswer = String.valueOf(solveMathQuestion(valid.question()));
        assertTrue(limiter.validateCaptcha(valid.challengeId(), validAnswer, "demo_admin", "198.51.100.10"));
        assertFalse(limiter.validateCaptcha(valid.challengeId(), validAnswer, "demo_admin", "198.51.100.10"));

        // Expired CAPTCHA fails
        CaptchaChallenge expiring = limiter.generateCaptcha("demo_admin", "198.51.100.10");
        String expiringAnswer = String.valueOf(solveMathQuestion(expiring.question()));
        clock.advance(Duration.ofMinutes(5).plusSeconds(1));
        assertFalse(limiter.validateCaptcha(expiring.challengeId(), expiringAnswer, "demo_admin", "198.51.100.10"));
    }

    @Test
    void isolatesSharedDemoFailuresByClientWhilePreservingRequestWindowLimits() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-29T10:00:00Z"));
        LoginRateLimiterService limiter = new LoginRateLimiterService(3, 5, 15, 5, 10, 30, 1000, clock);

        String visitorA = "198.51.100.10";
        String visitorB = "203.0.113.20";

        for (int i = 0; i < 5; i++) {
            limiter.recordFailedAttempt("demo_admin", visitorA);
        }
        assertTrue(limiter.isLockedOut("demo_admin", visitorA));
        assertFalse(limiter.isLockedOut("demo_admin", visitorB));
        assertFalse(limiter.isCaptchaRequired("demo_admin", visitorB));

        // Normal accounts remain locked globally across clients
        for (int i = 0; i < 5; i++) {
            limiter.recordFailedAttempt("normal_admin", visitorA);
        }
        assertTrue(limiter.isLockedOut("normal_admin", visitorB));

        // Demo request limit (10/min per client across all demo roles) is not erased by successful login
        for (int i = 0; i < 10; i++) {
            String role = (i % 2 == 0) ? "demo_admin" : "demo_entry";
            assertDoesNotThrow(() -> limiter.checkAndRecordRequest(role, visitorB));
        }
        limiter.resetAttempts("demo_admin", visitorB);

        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> limiter.checkAndRecordRequest("demo_exit", visitorB));
        assertTrue(ex.getRetryAfterSeconds() > 0 && ex.getRetryAfterSeconds() <= 61);

        // After 1 minute window slides, visitorB can sign in again
        clock.advance(Duration.ofSeconds(61));
        assertDoesNotThrow(() -> limiter.checkAndRecordRequest("demo_exit", visitorB));
    }

    @Test
    void enforcesBoundedMemoryAndCleansUpExpiredRecordsWithoutWipingActiveLockouts() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-29T10:00:00Z"));
        LoginRateLimiterService limiter = new LoginRateLimiterService(3, 5, 15, 5, 10, 30, 20, clock);

        for (int i = 0; i < 5; i++) {
            limiter.recordFailedAttempt("active_locked_user", "10.0.0.1");
        }
        assertTrue(limiter.isLockedOut("active_locked_user", "10.0.0.1"));

        // Advance slightly so active_locked_user is still locked, and flood 25 other keys
        clock.advance(Duration.ofSeconds(10));
        for (int i = 0; i < 25; i++) {
            limiter.recordFailedAttempt("flood_" + i, "10.0.0.2");
            limiter.generateCaptcha("flood_" + i, "10.0.0.2");
        }

        assertTrue(limiter.trackedAttemptCount() <= 20);
        assertTrue(limiter.trackedCaptchaCount() <= 20);

        // Cleanup after expiry removes stale records
        clock.advance(Duration.ofMinutes(40));
        limiter.cleanupExpired();
        assertEquals(0, limiter.trackedAttemptCount());
        assertEquals(0, limiter.trackedCaptchaCount());
    }

    @Test
    void handlesConcurrentFailedAttemptsSafely() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-29T10:00:00Z"));
        LoginRateLimiterService limiter = new LoginRateLimiterService(3, 5, 15, 5, 10, 30, 1000, clock);

        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch ready = new CountDownLatch(8);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await();
                limiter.recordFailedAttempt("concurrent_user", "192.0.2.5");
                return null;
            }));
        }
        ready.await();
        start.countDown();
        for (Future<?> f : futures) {
            f.get();
        }
        pool.shutdown();

        assertTrue(limiter.isCaptchaRequired("concurrent_user", "192.0.2.5"));
        assertTrue(limiter.isLockedOut("concurrent_user", "192.0.2.5"));
    }

    @Test
    void clientIpResolverIgnoresUntrustedForwardedHeadersUnlessConfigured() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.5");
        request.addHeader("X-Forwarded-For", "198.51.100.99, 203.0.113.42");

        ClientIpResolver untrusted = new ClientIpResolver(false);
        assertEquals("10.0.0.5", untrusted.resolveFromRequest(request));

        ClientIpResolver trusted = new ClientIpResolver(true);
        assertEquals("203.0.113.42", trusted.resolveFromRequest(request));
        assertNotNull(trusted.resolveClientKey());
    }
}
