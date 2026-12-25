package com.parkassist.auth.service;

import com.parkassist.auth.dto.CaptchaChallenge;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class LoginRateLimiterService {

    private static final int MAX_TRACKED_KEYS = 10_000;

    private final int captchaThreshold;
    private final int lockoutThreshold;
    private final Duration lockoutDuration;

    private final Map<String, AttemptRecord> attempts = new ConcurrentHashMap<>();
    private final Map<String, CaptchaRecord> activeCaptchas = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    public LoginRateLimiterService(
            @Value("${app.security.captcha-threshold:3}") int captchaThreshold,
            @Value("${app.security.lockout-threshold:5}") int lockoutThreshold,
            @Value("${app.security.lockout-minutes:15}") int lockoutMinutes
    ) {
        this.captchaThreshold = captchaThreshold;
        this.lockoutThreshold = lockoutThreshold;
        this.lockoutDuration = Duration.ofMinutes(lockoutMinutes);
    }

    public boolean isLockedOut(String username) {
        if (username == null) return false;
        AttemptRecord record = attempts.get(username.toLowerCase());
        if (record == null) return false;
        if (record.lockedUntil != null) {
            if (Instant.now().isBefore(record.lockedUntil)) {
                return true;
            } else {
                record.lockedUntil = null;
                record.count = 0;
            }
        }
        return false;
    }

    public long getRemainingLockoutMinutes(String username) {
        if (username == null) return 0;
        AttemptRecord record = attempts.get(username.toLowerCase());
        if (record != null && record.lockedUntil != null) {
            long seconds = Duration.between(Instant.now(), record.lockedUntil).getSeconds();
            return Math.max(1, (seconds + 59) / 60);
        }
        return 0;
    }

    public boolean isCaptchaRequired(String username) {
        if (username == null) return false;
        AttemptRecord record = attempts.get(username.toLowerCase());
        return record != null && record.count >= captchaThreshold;
    }

    public void recordFailedAttempt(String username) {
        if (username == null) return;
        if (attempts.size() >= MAX_TRACKED_KEYS) {
            cleanupExpired();
            if (attempts.size() >= MAX_TRACKED_KEYS) {
                attempts.clear();
            }
        }
        String key = username.toLowerCase();
        attempts.compute(key, (k, existing) -> {
            Instant now = Instant.now();
            if (existing == null) {
                return new AttemptRecord(1, now, null);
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
        if (username == null) return;
        attempts.remove(username.toLowerCase());
    }

    public CaptchaChallenge generateCaptcha(String username) {
        if (activeCaptchas.size() >= MAX_TRACKED_KEYS) {
            cleanupExpired();
            if (activeCaptchas.size() >= MAX_TRACKED_KEYS) {
                activeCaptchas.clear();
            }
        }
        int a = random.nextInt(10) + 1;
        int b = random.nextInt(10) + 1;
        int answer = a + b;
        String challengeId = UUID.randomUUID().toString();
        String question = "What is " + a + " + " + b + "?";
        activeCaptchas.put(challengeId, new CaptchaRecord(String.valueOf(answer), Instant.now().plus(Duration.ofMinutes(5))));
        return new CaptchaChallenge(challengeId, question);
    }

    public boolean validateCaptcha(String challengeId, String answer) {
        if (challengeId == null || answer == null) return false;
        CaptchaRecord record = activeCaptchas.remove(challengeId);
        if (record == null) return false;
        if (Instant.now().isAfter(record.expiresAt)) return false;
        return record.answer.trim().equalsIgnoreCase(answer.trim());
    }

    @Scheduled(fixedRate = 300_000)
    public void cleanupExpired() {
        Instant now = Instant.now();
        Instant staleCutoff = now.minus(lockoutDuration.multipliedBy(2));
        activeCaptchas.entrySet().removeIf(entry -> now.isAfter(entry.getValue().expiresAt));
        attempts.entrySet().removeIf(entry -> {
            AttemptRecord r = entry.getValue();
            boolean lockExpired = r.lockedUntil == null || now.isAfter(r.lockedUntil);
            return lockExpired && r.lastAttempt.isBefore(staleCutoff);
        });
    }

    private static class AttemptRecord {
        int count;
        Instant lastAttempt;
        Instant lockedUntil;

        AttemptRecord(int count, Instant lastAttempt, Instant lockedUntil) {
            this.count = count;
            this.lastAttempt = lastAttempt;
            this.lockedUntil = lockedUntil;
        }
    }

    private static class CaptchaRecord {
        final String answer;
        final Instant expiresAt;

        CaptchaRecord(String answer, Instant expiresAt) {
            this.answer = answer;
            this.expiresAt = expiresAt;
        }
    }
}
