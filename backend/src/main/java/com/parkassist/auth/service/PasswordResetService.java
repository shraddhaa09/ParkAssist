package com.parkassist.auth.service;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.entity.PasswordResetToken;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.repository.PasswordResetTokenRepository;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.InvalidTokenException;
import com.parkassist.common.exception.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Deque;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

@Service
public class PasswordResetService {

    private static final int MAX_RESET_REQUESTS_PER_WINDOW = 5;
    private static final int MAX_TRACKED_KEYS = 10_000;
    private static final Duration RESET_WINDOW = Duration.ofMinutes(15);

    private final PasswordResetTokenRepository resetTokenRepository;
    private final UserRepository userRepository;
    private final RefreshTokenService refreshTokenService;
    private final PasswordEncoder passwordEncoder;
    private final DemoAccountProtection demoAccountProtection;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ConcurrentHashMap<String, Deque<Instant>> resetAttempts = new ConcurrentHashMap<>();

    public PasswordResetService(
            PasswordResetTokenRepository resetTokenRepository,
            UserRepository userRepository,
            RefreshTokenService refreshTokenService,
            PasswordEncoder passwordEncoder
    ) {
        this(resetTokenRepository, userRepository, refreshTokenService, passwordEncoder, null);
    }

    @Autowired
    public PasswordResetService(
            PasswordResetTokenRepository resetTokenRepository,
            UserRepository userRepository,
            RefreshTokenService refreshTokenService,
            PasswordEncoder passwordEncoder,
            DemoAccountProtection demoAccountProtection
    ) {
        this.resetTokenRepository = resetTokenRepository;
        this.userRepository = userRepository;
        this.refreshTokenService = refreshTokenService;
        this.passwordEncoder = passwordEncoder;
        this.demoAccountProtection = demoAccountProtection;
    }

    @Transactional
    public String requestReset(String username) {
        String trimmed = username == null ? "" : username.trim();
        String normalized = trimmed.toLowerCase(Locale.ROOT);
        enforceResetRateLimit(normalized);

        // Return null silently for protected demo accounts so the response never reveals whether a username exists.
        if (demoAccountProtection != null && demoAccountProtection.isProtected(trimmed)) {
            return null;
        }

        User user = userRepository.findByUsername(trimmed)
                .filter(User::isActive)
                .orElse(null);
        if (user == null) {
            // Return null instead of 404 to prevent username enumeration.
            return null;
        }

        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        String tokenHash = hashToken(rawToken);

        PasswordResetToken entity = new PasswordResetToken(
                user,
                tokenHash,
                Instant.now().plus(Duration.ofMinutes(15))
        );
        resetTokenRepository.saveAndFlush(entity);
        return rawToken;
    }

    private void enforceResetRateLimit(String key) {
        if (resetAttempts.size() >= MAX_TRACKED_KEYS) {
            cleanupExpiredResetAttempts();
            if (resetAttempts.size() >= MAX_TRACKED_KEYS) {
                resetAttempts.clear();
            }
        }
        Instant now = Instant.now();
        Instant cutoff = now.minus(RESET_WINDOW);
        Deque<Instant> timestamps = resetAttempts.computeIfAbsent(key, k -> new ConcurrentLinkedDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_RESET_REQUESTS_PER_WINDOW) {
                throw new RateLimitExceededException("Too many password reset requests. Please try again later.");
            }
            timestamps.addLast(now);
        }
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedRate = 300_000)
    public void cleanupExpiredResetAttempts() {
        Instant cutoff = Instant.now().minus(RESET_WINDOW);
        resetAttempts.entrySet().removeIf(entry -> {
            Deque<Instant> q = entry.getValue();
            synchronized (q) {
                while (!q.isEmpty() && q.peekFirst().isBefore(cutoff)) {
                    q.pollFirst();
                }
                return q.isEmpty();
            }
        });
    }

    @Transactional
    public void confirmReset(String rawToken, String newPassword, String confirmPassword) {
        if (newPassword == null || newPassword.length() < 8 || newPassword.length() > 100) {
            throw new IllegalArgumentException("Password must be between 8 and 100 characters");
        }
        if (!newPassword.matches("^(?=.*[A-Za-z])(?=.*\\d).*$")) {
            throw new IllegalArgumentException("Password must contain at least one letter and one number");
        }
        if (!newPassword.equals(confirmPassword)) {
            throw new IllegalArgumentException("New password and confirm password do not match");
        }

        String tokenHash = hashToken(rawToken);
        PasswordResetToken entity = resetTokenRepository.findByTokenHashAndUsedFalse(tokenHash)
                .orElseThrow(() -> new InvalidTokenException("Invalid or already used password reset token"));

        if (entity.isExpired()) {
            throw new InvalidTokenException("Password reset token has expired");
        }

        User user = entity.getUser();
        if (demoAccountProtection != null) {
            demoAccountProtection.assertCanModifyCredentials(user.getUsername());
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.saveAndFlush(user);

        entity.markUsed();
        resetTokenRepository.saveAndFlush(entity);

        // Revoke all refresh tokens for this user
        refreshTokenService.revokeAllForUser(user.getId());
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 algorithm missing", e);
        }
    }
}
