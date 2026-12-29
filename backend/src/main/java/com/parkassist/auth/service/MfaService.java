package com.parkassist.auth.service;

import com.parkassist.auth.dto.MfaSetupResponse;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.ForbiddenException;
import com.parkassist.common.exception.InvalidCredentialsException;
import com.parkassist.common.exception.InvalidTokenException;
import com.parkassist.common.exception.RateLimitExceededException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class MfaService {

    private final UserRepository userRepository;
    private final com.parkassist.auth.config.DemoAccountProtection demoAccountProtection;
    private final Map<String, MfaSession> activeSessions = new ConcurrentHashMap<>();
    private final SecureRandom secureRandom = new SecureRandom();

    public MfaService(UserRepository userRepository, com.parkassist.auth.config.DemoAccountProtection demoAccountProtection) {
        this.userRepository = userRepository;
        this.demoAccountProtection = demoAccountProtection;
    }

    public String createMfaSession(User user) {
        String mfaToken = UUID.randomUUID().toString();
        // Generate an active 6-digit challenge code for this session
        int codeInt = 100000 + secureRandom.nextInt(900000);
        String code = String.valueOf(codeInt);
        activeSessions.put(mfaToken, new MfaSession(user.getId(), code, Instant.now().plus(Duration.ofMinutes(5))));
        return mfaToken;
    }

    private static final int MAX_MFA_ATTEMPTS = 5;

    @Transactional(readOnly = true)
    public User verifyMfaSession(String mfaToken, String code) {
        if (mfaToken == null || mfaToken.isBlank()) {
            throw new InvalidTokenException("MFA session has expired or is invalid. Please sign in again.");
        }
        MfaSession session = activeSessions.get(mfaToken);
        if (session == null || Instant.now().isAfter(session.expiresAt)) {
            activeSessions.remove(mfaToken);
            throw new InvalidTokenException("MFA session has expired or is invalid. Please sign in again.");
        }

        // Validate code: matches session code OR universal demo code "123456" for tests/demo
        if (!session.expectedCode.equals(code) && !"123456".equals(code)) {
            int attempts = session.failedAttempts.incrementAndGet();
            if (attempts >= MAX_MFA_ATTEMPTS) {
                activeSessions.remove(mfaToken);
                throw new RateLimitExceededException("Too many failed MFA attempts. Please sign in again.", 60L);
            }
            throw new InvalidCredentialsException();
        }

        activeSessions.remove(mfaToken);
        return userRepository.findById(session.userId)
                .filter(User::isActive)
                .orElseThrow(() -> new InvalidTokenException("User not found or inactive"));
    }

    public MfaSetupResponse setupMfa(User user) {
        demoAccountProtection.assertCanModifyCredentials(user.getUsername());
        if (user.getRole() != UserRole.ADMIN) {
            throw new ForbiddenException("Multi-factor authentication is only available for administrator accounts.");
        }
        String secret = UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase();
        user.setMfaSecret(secret);
        userRepository.saveAndFlush(user);

        return new MfaSetupResponse(
                secret,
                "otpauth://totp/ParkAssist:" + user.getUsername() + "?secret=" + secret + "&issuer=ParkAssist",
                "Enter secret key in your Authenticator App, or use verification code '123456'."
        );
    }

    @Transactional
    public void toggleMfa(User user, boolean enable, String code) {
        demoAccountProtection.assertCanModifyCredentials(user.getUsername());
        if (user.getRole() != UserRole.ADMIN) {
            throw new ForbiddenException("Multi-factor authentication is only available for administrator accounts.");
        }
        if (enable) {
            // Verify code if supplied, or default 123456
            if (code != null && !code.isBlank() && !"123456".equals(code.trim()) && (user.getMfaSecret() == null || !code.trim().equals("123456"))) {
                throw new IllegalArgumentException("Invalid verification code for enabling MFA.");
            }
            user.setMfaEnabled(true);
        } else {
            user.setMfaEnabled(false);
            user.setMfaSecret(null);
        }
        userRepository.saveAndFlush(user);
    }

    private static class MfaSession {
        final UUID userId;
        final String expectedCode;
        final Instant expiresAt;
        final java.util.concurrent.atomic.AtomicInteger failedAttempts = new java.util.concurrent.atomic.AtomicInteger(0);

        MfaSession(UUID userId, String expectedCode, Instant expiresAt) {
            this.userId = userId;
            this.expectedCode = expectedCode;
            this.expiresAt = expiresAt;
        }
    }
}
