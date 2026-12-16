package com.parkassist.auth.service;

import com.parkassist.auth.dto.AuthenticatedUserResponse;
import com.parkassist.auth.dto.LoginResponse;
import com.parkassist.auth.dto.MyFacilityResponse;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.BusinessRuleException;
import com.parkassist.common.exception.ResourceNotFoundException;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.platform.entity.AuditOutcome;
import com.parkassist.platform.entity.PlatformAuditAction;
import com.parkassist.platform.service.PlatformAuditService;
import com.parkassist.platform.service.SuperAdminBootstrapService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Self-service account operations for any signed-in user. */
@Service
public class AccountService {
    private final UserRepository userRepository;
    private final FacilityRepository facilityRepository;
    private final FacilityAccessService accessService;
    private final RefreshTokenService refreshTokenService;
    private final PasswordEncoder passwordEncoder;
    private final PlatformAuditService auditService;
    private final com.parkassist.auth.config.DemoAccountProtection demoAccountProtection;

    public AccountService(UserRepository userRepository, FacilityRepository facilityRepository, FacilityAccessService accessService,
                          RefreshTokenService refreshTokenService, PasswordEncoder passwordEncoder, PlatformAuditService auditService,
                          com.parkassist.auth.config.DemoAccountProtection demoAccountProtection) {
        this.userRepository = userRepository;
        this.facilityRepository = facilityRepository;
        this.accessService = accessService;
        this.refreshTokenService = refreshTokenService;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.demoAccountProtection = demoAccountProtection;
    }

    @Transactional(readOnly = true)
    public AuthenticatedUserResponse me(UUID userId, UUID facilityId) {
        User user = user(userId);
        Facility facility = facilityId == null ? null : facilityRepository.findById(facilityId).orElse(null);
        return RefreshTokenService.identity(user, facility);
    }

    @Transactional(readOnly = true)
    public List<MyFacilityResponse> facilities(UUID userId, UUID currentFacilityId) {
        User user = user(userId);
        UUID home = user.getFacility() == null ? null : user.getFacility().getId();
        return accessService.accessibleFacilities(user).stream()
                .map(f -> new MyFacilityResponse(f.getId(), f.getCode(), f.getName(), f.getCity(), f.getStatus(),
                        f.getId().equals(home), f.getId().equals(currentFacilityId)))
                .toList();
    }

    @Transactional
    public LoginResponse switchFacility(UUID userId, UUID facilityId) {
        User user = user(userId);
        Facility facility = accessService.switchTarget(user, facilityId);
        auditService.record(PlatformAuditService.Actor.of(user), PlatformAuditAction.FACILITY_SWITCHED, "FACILITY",
                facility.getId(), facility, AuditOutcome.SUCCESS, null);
        return refreshTokenService.issue(user, facility);
    }

    @Transactional
    public void changePassword(UUID userId, String currentPassword, String newPassword, String confirmPassword) {
        User user = user(userId);
        demoAccountProtection.assertCanModifyCredentials(user.getUsername());
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new BusinessRuleException("INVALID_CURRENT_PASSWORD", "The current password is incorrect.");
        }
        if (!newPassword.equals(confirmPassword)) throw new BusinessRuleException("PASSWORD_MISMATCH", "The new passwords do not match.");
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw new BusinessRuleException("PASSWORD_UNCHANGED", "Choose a password you have not used for this account.");
        }
        String problem = user.getRole() == UserRole.SUPER_ADMIN
                ? SuperAdminBootstrapService.passwordProblem(newPassword)
                : (newPassword.length() >= 8 && newPassword.matches(".*[A-Za-z].*") && newPassword.matches(".*\\d.*")
                        ? null : "Use at least 8 characters with letters and digits.");
        if (problem != null) throw new BusinessRuleException("WEAK_PASSWORD", problem);
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        refreshTokenService.revokeAllForUser(user.getId());
        auditService.record(PlatformAuditService.Actor.of(user), PlatformAuditAction.PASSWORD_CHANGED, "USER", user.getId(),
                user.getFacility(), AuditOutcome.SUCCESS, Map.of("username", user.getUsername()));
    }

    @Transactional
    public void recordLogout(UUID userId) {
        userRepository.findById(userId).filter(User::isSuperAdmin).ifPresent(user ->
                auditService.record(PlatformAuditService.Actor.of(user), PlatformAuditAction.LOGOUT, "USER", user.getId(),
                        null, AuditOutcome.SUCCESS, null));
    }

    private User user(UUID userId) {
        return userRepository.findByIdWithFacility(userId).orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }
}
