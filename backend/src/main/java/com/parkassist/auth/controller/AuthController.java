package com.parkassist.auth.controller;

import com.parkassist.auth.dto.AuthenticatedUserResponse;
import com.parkassist.auth.dto.LoginRequest;
import com.parkassist.auth.dto.LoginResponse;
import com.parkassist.auth.dto.MfaSetupResponse;
import com.parkassist.auth.dto.MfaToggleRequest;
import com.parkassist.auth.dto.MfaVerifyRequest;
import com.parkassist.auth.dto.OnboardingStatusResponse;
import com.parkassist.auth.dto.PasswordResetConfirmRequest;
import com.parkassist.auth.dto.PasswordResetRequest;
import com.parkassist.auth.dto.RefreshTokenRequest;
import com.parkassist.auth.dto.RegisterFacilityAdminRequest;
import com.parkassist.auth.dto.RegisterFacilityAdminResponse;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.auth.service.AuthenticationService;
import com.parkassist.auth.service.MfaService;
import com.parkassist.auth.service.OnboardingService;
import com.parkassist.auth.service.PasswordResetService;
import com.parkassist.auth.service.RefreshTokenService;
import com.parkassist.auth.service.TokenRevocationService;
import com.parkassist.common.api.MessageResponse;
import com.parkassist.common.exception.ResourceNotFoundException;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthenticationService authenticationService;
    private final OnboardingService onboardingService;
    private final TokenRevocationService tokenRevocationService;
    private final RefreshTokenService refreshTokenService;
    private final PasswordResetService passwordResetService;
    private final MfaService mfaService;
    private final com.parkassist.auth.service.AccountService accountService;
    private final UserRepository userRepository;
    private final boolean passwordResetTokenExposureEnabled;
    private final Environment environment;

    public AuthController(
            AuthenticationService authenticationService,
            OnboardingService onboardingService,
            TokenRevocationService tokenRevocationService,
            RefreshTokenService refreshTokenService,
            PasswordResetService passwordResetService,
            MfaService mfaService,
            com.parkassist.auth.service.AccountService accountService,
            UserRepository userRepository,
            @Value("${app.password-reset.expose-token:false}") boolean passwordResetTokenExposureEnabled,
            Environment environment
    ) {
        this.authenticationService = authenticationService;
        this.onboardingService = onboardingService;
        this.tokenRevocationService = tokenRevocationService;
        this.refreshTokenService = refreshTokenService;
        this.passwordResetService = passwordResetService;
        this.mfaService = mfaService;
        this.accountService = accountService;
        this.userRepository = userRepository;
        this.passwordResetTokenExposureEnabled = passwordResetTokenExposureEnabled;
        this.environment = environment;
    }

    @GetMapping("/onboarding/status")
    public OnboardingStatusResponse onboardingStatus() {
        return new OnboardingStatusResponse(
                onboardingService.isInitialSetupRequired(),
                onboardingService.getFacilityCount()
        );
    }

    @PostMapping("/onboarding")
    @ResponseStatus(HttpStatus.CREATED)
    public RegisterFacilityAdminResponse onboard(@Valid @RequestBody RegisterFacilityAdminRequest request) {
        return onboardingService.registerFacilityAndAdmin(request);
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return authenticationService.login(request);
    }

    /** Separate sign-in for platform administrators. Facility accounts are refused here. */
    @PostMapping("/super-admin/login")
    public LoginResponse superAdminLogin(@Valid @RequestBody LoginRequest request) {
        return authenticationService.superAdminLogin(request);
    }

    /** Facilities the signed-in facility user may work in. */
    @GetMapping("/facilities")
    @PreAuthorize("hasAnyRole('ADMIN', 'STAFF_ENTRY', 'STAFF_EXIT')")
    public java.util.List<com.parkassist.auth.dto.MyFacilityResponse> myFacilities(@AuthenticationPrincipal Jwt jwt) {
        com.parkassist.auth.dto.AuthenticatedUser user = com.parkassist.auth.dto.AuthenticatedUser.from(jwt);
        return accountService.facilities(user.userId(), user.facilityId());
    }

    /** Starts a new session in another facility the administrator is assigned to. */
    @PostMapping("/switch-facility")
    @PreAuthorize("hasRole('ADMIN')")
    public LoginResponse switchFacility(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody com.parkassist.auth.dto.SwitchFacilityRequest request) {
        return accountService.switchFacility(UUID.fromString(jwt.getClaimAsString("userId")), request.facilityId());
    }

    @PostMapping("/change-password")
    public MessageResponse changePassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody com.parkassist.auth.dto.ChangePasswordRequest request) {
        accountService.changePassword(UUID.fromString(jwt.getClaimAsString("userId")), request.currentPassword(),
                request.newPassword(), request.confirmPassword());
        tokenRevocationService.revokeToken(jwt.getId(), jwt.getExpiresAt());
        return new MessageResponse("Password changed. Please sign in again with your new password.");
    }

    @PostMapping("/logout")
    public MessageResponse logout(@AuthenticationPrincipal Jwt jwt) {
        if (jwt != null) {
            tokenRevocationService.revokeToken(jwt.getId(), jwt.getExpiresAt());
            String userIdStr = jwt.getClaimAsString("userId");
            if (userIdStr != null) {
                refreshTokenService.revokeAllForUser(UUID.fromString(userIdStr));
                accountService.recordLogout(UUID.fromString(userIdStr));
            }
        }
        return new MessageResponse("Logged out successfully.");
    }

    @PostMapping("/refresh")
    public LoginResponse refresh(@Valid @RequestBody RefreshTokenRequest request) {
        return refreshTokenService.refresh(request.refreshToken());
    }

    @PostMapping("/password-reset/request")
    public Map<String, String> requestPasswordReset(@Valid @RequestBody PasswordResetRequest request) {
        String resetToken = passwordResetService.requestReset(request.username().trim());
        if (resetToken == null
                || !passwordResetTokenExposureEnabled
                || !environment.acceptsProfiles(Profiles.of("test", "local-recovery"))
                || environment.acceptsProfiles(Profiles.of("prod"))) {
            return Map.of(
                    "message",
                    "Password reset request accepted. The reset token is not returned by this server."
            );
        }
        return Map.of(
                "message", "Password reset token generated successfully.",
                "resetToken", resetToken
        );
    }

    @PostMapping("/password-reset/confirm")
    public MessageResponse confirmPasswordReset(@Valid @RequestBody PasswordResetConfirmRequest request) {
        passwordResetService.confirmReset(request.token(), request.newPassword(), request.confirmPassword());
        return new MessageResponse("Password has been reset successfully. Please sign in with your new password.");
    }

    @PostMapping("/mfa/verify")
    public LoginResponse verifyMfa(@Valid @RequestBody MfaVerifyRequest request) {
        User user = mfaService.verifyMfaSession(request.mfaToken(), request.code());
        return authenticationService.completeMfaLogin(user);
    }

    @PostMapping("/mfa/setup")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public MfaSetupResponse setupMfa(@AuthenticationPrincipal Jwt jwt) {
        UUID userId = UUID.fromString(jwt.getClaimAsString("userId"));
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        return mfaService.setupMfa(user);
    }

    @PostMapping("/mfa/toggle")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public MessageResponse toggleMfa(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MfaToggleRequest request) {
        UUID userId = UUID.fromString(jwt.getClaimAsString("userId"));
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        mfaService.toggleMfa(user, request.enable(), request.code());
        return new MessageResponse("Multi-factor authentication " + (request.enable() ? "enabled" : "disabled") + " successfully.");
    }

    @GetMapping("/me")
    public AuthenticatedUserResponse currentUser(@AuthenticationPrincipal Jwt jwt) {
        String facility = jwt.getClaimAsString("facilityId");
        return accountService.me(UUID.fromString(jwt.getClaimAsString("userId")), facility == null ? null : UUID.fromString(facility));
    }
}
