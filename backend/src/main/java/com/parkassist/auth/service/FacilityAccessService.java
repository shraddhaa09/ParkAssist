package com.parkassist.auth.service;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.ForbiddenException;
import com.parkassist.facility.entity.Facility;
import com.parkassist.platform.entity.FacilityAdminAssignment;
import com.parkassist.platform.repository.FacilityAdminAssignmentRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Decides which facilities a user may work in. Staff only work in their home facility. Facility administrators
 * work in the facilities a Super Admin assigned them to. Super Admins have no facility session at all.
 *
 * <p>{@link #verifyRequest(Jwt)} runs on every authenticated request, so deactivating an account, suspending a
 * facility or removing an assignment takes effect immediately rather than when the token expires.
 */
@Service
public class FacilityAccessService {
    private final UserRepository userRepository;
    private final FacilityAdminAssignmentRepository assignmentRepository;
    private DemoAccountProtection demoAccountProtection;

    public FacilityAccessService(UserRepository userRepository, FacilityAdminAssignmentRepository assignmentRepository) {
        this.userRepository = userRepository;
        this.assignmentRepository = assignmentRepository;
    }

    @Autowired(required = false)
    void setDemoAccountProtection(DemoAccountProtection demoAccountProtection) {
        this.demoAccountProtection = demoAccountProtection;
    }

    /** Facilities the user may work in (any status), home facility first. */
    @Transactional(readOnly = true)
    public List<Facility> accessibleFacilities(User user) {
        if (user.getRole() == UserRole.SUPER_ADMIN) return List.of();
        Map<UUID, Facility> facilities = new LinkedHashMap<>();
        if (user.getFacility() != null) facilities.put(user.getFacility().getId(), user.getFacility());
        if (user.getRole() == UserRole.ADMIN) {
            for (FacilityAdminAssignment assignment : assignmentRepository.findAllByUserIdFetched(user.getId())) {
                facilities.putIfAbsent(assignment.getFacility().getId(), assignment.getFacility());
            }
        }
        return new ArrayList<>(facilities.values());
    }

    @Transactional(readOnly = true)
    public boolean canAccess(User user, UUID facilityId) {
        if (facilityId == null || user.getRole() == UserRole.SUPER_ADMIN) return false;
        if (user.getFacility() != null && user.getFacility().getId().equals(facilityId)) return true;
        return user.getRole() == UserRole.ADMIN && assignmentRepository.existsByUserIdAndFacilityId(user.getId(), facilityId);
    }

    /** Facility a facility user signs into: the home facility if operational, otherwise the first operational assignment. */
    @Transactional(readOnly = true)
    public Facility loginFacility(User user) {
        if (user.getRole() == UserRole.SUPER_ADMIN) return null;
        List<Facility> facilities = accessibleFacilities(user);
        return facilities.stream().filter(Facility::isOperational).findFirst()
                .orElseThrow(() -> new ForbiddenException("FACILITY_UNAVAILABLE", facilities.isEmpty()
                        ? "Your account is not assigned to any facility. Contact the platform administrator."
                        : "Your facility is " + facilities.get(0).getStatus().name().toLowerCase()
                        + ". Contact the platform administrator."));
    }

    /** Facility a facility user may switch to; throws when not assigned or not operational. */
    @Transactional(readOnly = true)
    public Facility switchTarget(User user, UUID facilityId) {
        Facility facility = accessibleFacilities(user).stream().filter(f -> f.getId().equals(facilityId)).findFirst()
                .orElseThrow(() -> new ForbiddenException("You are not assigned to this facility."));
        if (!facility.isOperational()) {
            throw new ForbiddenException("FACILITY_UNAVAILABLE", facility.getName() + " is " + facility.getStatus().name().toLowerCase() + ".");
        }
        return facility;
    }

    /** Per-request check of a valid token against the current database state. */
    @Transactional(readOnly = true)
    public void verifyRequest(Jwt jwt) {
        String userId = jwt.getClaimAsString("userId");
        String role = jwt.getClaimAsString("role");
        if (userId == null || role == null) throw new AccessRevokedException("INVALID_TOKEN", "The access token is not valid.");
        User user;
        try {
            user = userRepository.findByIdWithFacility(UUID.fromString(userId)).orElse(null);
        } catch (IllegalArgumentException exception) {
            throw new AccessRevokedException("INVALID_TOKEN", "The access token is not valid.");
        }
        if (user == null || !user.isActive()) {
            throw new AccessRevokedException("ACCOUNT_DISABLED", "This account has been deactivated. Contact your administrator.");
        }
        if (demoAccountProtection != null && !demoAccountProtection.isLoginEnabled()
                && DemoAccountProtection.isSharedDemoUsername(user.getUsername())) {
            throw new AccessRevokedException("DEMO_LOGIN_DISABLED", "Public demo access is currently disabled.");
        }
        if (!Objects.equals(user.getRole().name(), role)) {
            throw new AccessRevokedException("ROLE_CHANGED", "Your permissions changed. Please sign in again.");
        }
        String facilityClaim = jwt.getClaimAsString("facilityId");
        if (user.getRole() == UserRole.SUPER_ADMIN) {
            if (facilityClaim != null) throw new AccessRevokedException("INVALID_TOKEN", "The access token is not valid.");
            return;
        }
        if (facilityClaim == null) throw new AccessRevokedException("INVALID_TOKEN", "The access token is not valid.");
        UUID facilityId = UUID.fromString(facilityClaim);
        Facility facility = accessibleFacilities(user).stream().filter(f -> f.getId().equals(facilityId)).findFirst()
                .orElseThrow(() -> new AccessRevokedException("FACILITY_ACCESS_REVOKED", "You no longer have access to this facility."));
        if (!facility.isOperational()) {
            throw new AccessRevokedException("FACILITY_UNAVAILABLE", facility.getName() + " is " + facility.getStatus().name().toLowerCase()
                    + ". Contact the platform administrator.");
        }
    }
}
