package com.parkassist.auth.service;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.dto.AuthenticatedUserResponse;
import com.parkassist.auth.dto.LoginResponse;
import com.parkassist.auth.entity.RefreshToken;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.RefreshTokenRepository;
import com.parkassist.common.exception.InvalidTokenException;
import com.parkassist.common.exception.ParkAssistException;
import com.parkassist.facility.entity.Facility;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Rotating refresh tokens. Each token remembers the facility its session works in, and every refresh re-checks
 * that the user may still work there. Platform administrator sessions use a shorter refresh lifetime.
 */
@Service
public class RefreshTokenService {
    private final RefreshTokenRepository refreshTokenRepository;
    private final AccessTokenFactory accessTokenFactory;
    private final FacilityAccessService facilityAccessService;
    private final Duration refreshLifetime;
    private final Duration platformRefreshLifetime;
    private final DemoAccountProtection demoAccountProtection;
    private final SecureRandom secureRandom = new SecureRandom();

    public RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            AccessTokenFactory accessTokenFactory,
            FacilityAccessService facilityAccessService,
            Duration refreshLifetime,
            Duration platformRefreshLifetime
    ) {
        this(refreshTokenRepository, accessTokenFactory, facilityAccessService, refreshLifetime, platformRefreshLifetime, null);
    }

    @Autowired
    public RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            AccessTokenFactory accessTokenFactory,
            FacilityAccessService facilityAccessService,
            @Value("${app.jwt.refresh-expiration:P7D}") Duration refreshLifetime,
            @Value("${app.jwt.super-admin-refresh-expiration:PT12H}") Duration platformRefreshLifetime,
            DemoAccountProtection demoAccountProtection
    ) {
        this.refreshTokenRepository = refreshTokenRepository;
        this.accessTokenFactory = accessTokenFactory;
        this.facilityAccessService = facilityAccessService;
        this.refreshLifetime = refreshLifetime;
        this.platformRefreshLifetime = platformRefreshLifetime;
        this.demoAccountProtection = demoAccountProtection;
    }

    @Transactional
    public String createRefreshToken(User user, Facility facility) {
        byte[] randomBytes = new byte[48];
        secureRandom.nextBytes(randomBytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        Duration lifetime = user.getRole() == UserRole.SUPER_ADMIN ? platformRefreshLifetime : refreshLifetime;
        refreshTokenRepository.saveAndFlush(new RefreshToken(user, facility, hashToken(rawToken), Instant.now().plus(lifetime)));
        return rawToken;
    }

    /** Issues an access token and a refresh token for a session working in {@code facility} (null for platform admins). */
    @Transactional
    public LoginResponse issue(User user, Facility facility) {
        if (demoAccountProtection != null) {
            demoAccountProtection.assertDemoLoginEnabled(user.getUsername());
        }
        String access = accessTokenFactory.create(user, facility);
        String refresh = createRefreshToken(user, facility);
        return new LoginResponse(access, refresh, identity(user, facility));
    }

    @Transactional(noRollbackFor = ParkAssistException.class)
    public LoginResponse refresh(String rawRefreshToken) {
        RefreshToken entity = refreshTokenRepository.findByTokenHashAndRevokedFalse(hashToken(rawRefreshToken))
                .orElseThrow(() -> new InvalidTokenException("Invalid or revoked refresh token"));
        User user = entity.getUser();
        if (demoAccountProtection != null) {
            demoAccountProtection.assertDemoLoginEnabled(user.getUsername());
        }
        entity.revoke();
        if (entity.isExpired()) throw new InvalidTokenException("Refresh token has expired");
        if (!user.isActive()) throw new InvalidTokenException("User account is inactive");
        Facility facility = entity.getFacility();
        if (user.getRole() != UserRole.SUPER_ADMIN) {
            if (facility == null || !facilityAccessService.canAccess(user, facility.getId()) || !facility.isOperational()) {
                throw new InvalidTokenException("Access to this facility is no longer available. Please sign in again.");
            }
        } else if (facility != null) {
            throw new InvalidTokenException("Invalid or revoked refresh token");
        }
        return issue(user, facility);
    }

    @Transactional
    public void revokeAllForUser(UUID userId) {
        refreshTokenRepository.revokeAllByUserId(userId);
    }

    public static AuthenticatedUserResponse identity(User user, Facility facility) {
        return new AuthenticatedUserResponse(user.getId(), user.getRole(), facility == null ? null : facility.getId(),
                user.getUsername(), user.getName(), facility == null ? null : facility.getName());
    }

    private String hashToken(String rawToken) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(rawToken.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm missing", e);
        }
    }
}
