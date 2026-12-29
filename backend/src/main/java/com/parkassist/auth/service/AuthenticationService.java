package com.parkassist.auth.service;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.dto.CaptchaChallenge;
import com.parkassist.auth.dto.LoginRequest;
import com.parkassist.auth.dto.LoginResponse;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.CaptchaRequiredException;
import com.parkassist.common.exception.ForbiddenException;
import com.parkassist.common.exception.InvalidCredentialsException;
import com.parkassist.common.exception.RateLimitExceededException;
import com.parkassist.facility.entity.Facility;
import com.parkassist.platform.entity.AuditOutcome;
import com.parkassist.platform.entity.PlatformAuditAction;
import com.parkassist.platform.service.PlatformAuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/**
 * Credential checks for the two sign-in experiences. Facility accounts sign in at /auth/login and receive a
 * facility-scoped session. Platform administrators sign in only at /auth/super-admin/login. Each endpoint refuses
 * the other kind of account, but only after the password has been verified, so the check reveals nothing to
 * someone who does not know it.
 */
@Service
public class AuthenticationService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final LoginRateLimiterService rateLimiterService;
    private final RefreshTokenService refreshTokenService;
    private final MfaService mfaService;
    private final FacilityAccessService facilityAccessService;
    private final PlatformAuditService platformAuditService;
    private final ClientIpResolver clientIpResolver;
    private final DemoAccountProtection demoAccountProtection;

    public AuthenticationService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            LoginRateLimiterService rateLimiterService,
            RefreshTokenService refreshTokenService,
            MfaService mfaService,
            FacilityAccessService facilityAccessService,
            PlatformAuditService platformAuditService
    ) {
        this(userRepository, passwordEncoder, rateLimiterService, refreshTokenService, mfaService,
                facilityAccessService, platformAuditService, new ClientIpResolver(), null);
    }

    @Autowired
    public AuthenticationService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            LoginRateLimiterService rateLimiterService,
            RefreshTokenService refreshTokenService,
            MfaService mfaService,
            FacilityAccessService facilityAccessService,
            PlatformAuditService platformAuditService,
            ClientIpResolver clientIpResolver,
            DemoAccountProtection demoAccountProtection
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.rateLimiterService = rateLimiterService;
        this.refreshTokenService = refreshTokenService;
        this.mfaService = mfaService;
        this.facilityAccessService = facilityAccessService;
        this.platformAuditService = platformAuditService;
        this.clientIpResolver = clientIpResolver;
        this.demoAccountProtection = demoAccountProtection;
    }

    /** Facility administrators and staff. */
    @Transactional
    public LoginResponse login(LoginRequest request) {
        if (demoAccountProtection != null) {
            demoAccountProtection.assertDemoLoginEnabled(request.username());
        }
        User user = authenticate(request, false);
        if (user.getRole() == UserRole.SUPER_ADMIN) {
            throw new ForbiddenException("USE_PLATFORM_LOGIN", "Platform administrators sign in at /super-admin/login.");
        }
        Facility facility = facilityAccessService.loginFacility(user);
        if (user.getRole() == UserRole.ADMIN && user.isMfaEnabled()) {
            return LoginResponse.mfaRequired(mfaService.createMfaSession(user));
        }
        return issueTokens(user, facility);
    }

    /** Platform administrators only. */
    @Transactional
    public LoginResponse superAdminLogin(LoginRequest request) {
        User user = authenticate(request, true);
        if (user.getRole() != UserRole.SUPER_ADMIN) {
            platformAuditService.recordIndependently(PlatformAuditService.Actor.of(user), PlatformAuditAction.LOGIN_FAILED,
                    "USER", user.getId(), null, AuditOutcome.DENIED, Map.of("reason", "not a platform administrator"));
            throw new InvalidCredentialsException();
        }
        if (user.isMfaEnabled()) {
            return LoginResponse.mfaRequired(mfaService.createMfaSession(user));
        }
        return issueTokens(user, null);
    }

    @Transactional
    public LoginResponse completeMfaLogin(User user) {
        if (!user.isActive()) throw new InvalidCredentialsException();
        if (demoAccountProtection != null) {
            demoAccountProtection.assertDemoLoginEnabled(user.getUsername());
        }
        Facility facility = user.getRole() == UserRole.SUPER_ADMIN ? null : facilityAccessService.loginFacility(user);
        return issueTokens(user, facility);
    }

    private User authenticate(LoginRequest request, boolean platform) {
        String username = request.username().trim();
        String clientKey = clientIpResolver.resolveClientKey();
        rateLimiterService.checkAndRecordRequest(username, clientKey);
        if (rateLimiterService.isLockedOut(username, clientKey)) {
            long remainingMins = rateLimiterService.getRemainingLockoutMinutes(username, clientKey);
            long remainingSecs = rateLimiterService.getRemainingLockoutSeconds(username, clientKey);
            if (platform) auditFailure(username, "locked out");
            throw new RateLimitExceededException(
                    "Account is temporarily locked due to repeated failed login attempts. Please try again after " + remainingMins + " minute(s) or reset your password.",
                    remainingSecs
            );
        }
        if (rateLimiterService.isCaptchaRequired(username, clientKey)) {
            if (request.captchaId() == null || request.captchaAnswer() == null ||
                    !rateLimiterService.validateCaptcha(request.captchaId(), request.captchaAnswer(), username, clientKey)) {
                rateLimiterService.recordFailedAttempt(username, clientKey);
                CaptchaChallenge challenge = rateLimiterService.generateCaptcha(username, clientKey);
                throw new CaptchaRequiredException(
                        "Security verification required due to multiple failed login attempts. Please solve the challenge.",
                        challenge
                );
            }
        }
        Optional<User> userOpt = userRepository.findByUsername(username)
                .filter(User::isActive)
                .filter(candidate -> passwordEncoder.matches(request.password(), candidate.getPasswordHash()));
        if (userOpt.isEmpty()) {
            rateLimiterService.recordFailedAttempt(username, clientKey);
            if (platform) auditFailure(username, "invalid credentials");
            if (rateLimiterService.isCaptchaRequired(username, clientKey)) {
                throw new CaptchaRequiredException(
                        "Invalid username or password. Please solve the security verification challenge.",
                        rateLimiterService.generateCaptcha(username, clientKey)
                );
            }
            throw new InvalidCredentialsException();
        }
        rateLimiterService.resetAttempts(username, clientKey);
        return userOpt.get();
    }

    private void auditFailure(String username, String reason) {
        platformAuditService.recordIndependently(PlatformAuditService.Actor.anonymous(username.length() > 100 ? username.substring(0, 100) : username),
                PlatformAuditAction.LOGIN_FAILED, "USER", null, null, AuditOutcome.FAILURE, Map.of("reason", reason));
    }

    private LoginResponse issueTokens(User user, Facility facility) {
        user.setLastLoginAt(Instant.now());
        userRepository.saveAndFlush(user);
        if (user.getRole() == UserRole.SUPER_ADMIN) {
            platformAuditService.record(PlatformAuditService.Actor.of(user), PlatformAuditAction.LOGIN_SUCCEEDED,
                    "USER", user.getId(), null, AuditOutcome.SUCCESS, null);
        }
        return refreshTokenService.issue(user, facility);
    }
}
