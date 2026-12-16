package com.parkassist.auth.service;

import com.parkassist.auth.dto.CreateStaffRequest;
import com.parkassist.auth.dto.StaffResponse;
import com.parkassist.auth.dto.UpdateStaffRequest;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.common.exception.ConflictException;
import com.parkassist.common.exception.DuplicateUsernameException;
import com.parkassist.common.exception.ResourceNotFoundException;
import com.parkassist.facility.repository.FacilityRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class StaffService {

    private final UserRepository userRepository;
    private final FacilityRepository facilityRepository;
    private final PasswordEncoder passwordEncoder;
    private final com.parkassist.auth.config.DemoAccountProtection demoAccountProtection;

    public StaffService(UserRepository userRepository, FacilityRepository facilityRepository, PasswordEncoder passwordEncoder) {
        this(userRepository, facilityRepository, passwordEncoder, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public StaffService(UserRepository userRepository, FacilityRepository facilityRepository, PasswordEncoder passwordEncoder,
                        com.parkassist.auth.config.DemoAccountProtection demoAccountProtection) {
        this.userRepository = userRepository;
        this.facilityRepository = facilityRepository;
        this.passwordEncoder = passwordEncoder;
        this.demoAccountProtection = demoAccountProtection;
    }

    @Transactional
    public StaffResponse create(UUID facilityId, CreateStaffRequest request) {
        if (request.role() != UserRole.STAFF_ENTRY && request.role() != UserRole.STAFF_EXIT) {
            throw new ConflictException("Staff account role must be STAFF_ENTRY or STAFF_EXIT");
        }
        if (userRepository.existsByUsername(request.username())) throw new DuplicateUsernameException("Username is already registered");
        var facility = facilityRepository.findById(facilityId)
                .orElseThrow(() -> new ResourceNotFoundException("Facility not found"));
        try {
            User staff = new User(facility, request.username(), passwordEncoder.encode(request.password()),
                    request.role(), request.name(), request.shiftZone());
            staff.setMfaEnabled(false);
            return response(userRepository.saveAndFlush(staff));
        } catch (DataIntegrityViolationException exception) {
            throw new DuplicateUsernameException("Username is already registered");
        }
    }

    @Transactional(readOnly = true)
    public List<StaffResponse> list(UUID facilityId) {
        return userRepository.findAllByFacilityId(facilityId).stream()
                .filter(user -> user.getRole() == UserRole.STAFF_ENTRY || user.getRole() == UserRole.STAFF_EXIT)
                .map(this::response).toList();
    }

    @Transactional
    public StaffResponse update(UUID facilityId, UUID userId, UpdateStaffRequest request) {
        User user = userRepository.findByIdAndFacilityId(userId, facilityId)
                .orElseThrow(() -> new ResourceNotFoundException("Staff user not found"));
        if (user.getRole() != UserRole.STAFF_ENTRY && user.getRole() != UserRole.STAFF_EXIT) throw new ResourceNotFoundException("Staff user not found");
        if (demoAccountProtection != null) demoAccountProtection.assertCanDeactivate(user.getUsername(), request.active());
        user.setName(request.name());
        user.setShiftZone(request.shiftZone());
        user.setActive(request.active());
        return response(user);
    }

    private StaffResponse response(User user) {
        return new StaffResponse(user.getId(), user.getUsername(), user.getName(), user.getRole(), user.getShiftZone(), user.isActive(), user.getCreatedAt());
    }
}
