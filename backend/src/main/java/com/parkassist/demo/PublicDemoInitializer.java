package com.parkassist.demo;

import com.parkassist.auth.entity.AdminBootstrapState;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.AdminBootstrapStateRepository;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.entity.RegistrationSource;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.platform.entity.FacilityAdminAssignment;
import com.parkassist.platform.repository.FacilityAdminAssignmentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Provisions a clean, isolated demo facility and dedicated demo accounts ({@code demo_admin}, {@code demo_entry},
 * {@code demo_exit}) when the {@code public-demo} profile is active. Never enables {@code dev} credentials or
 * Super Admin access, and never overwrites existing facilities or accounts.
 */
@Component
@Profile("public-demo")
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class PublicDemoInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(PublicDemoInitializer.class);
    private static final String DEMO_FACILITY_NAME = "ParkAssist Demo Facility";

    private static final List<DemoAccount> DEMO_ACCOUNTS = List.of(
            new DemoAccount("demo_admin", UserRole.ADMIN, "Demo Facility Admin", null),
            new DemoAccount("demo_entry", UserRole.STAFF_ENTRY, "Demo Entry Staff", "Entry Gate"),
            new DemoAccount("demo_exit", UserRole.STAFF_EXIT, "Demo Exit Staff", "Exit Gate")
    );

    private final FacilityRepository facilityRepository;
    private final UserRepository userRepository;
    private final AdminBootstrapStateRepository bootstrapStateRepository;
    private final PasswordEncoder passwordEncoder;
    private final String demoPassword;

    private FacilityAdminAssignmentRepository assignmentRepository;

    @Autowired(required = false)
    void setAssignmentRepository(FacilityAdminAssignmentRepository assignmentRepository) {
        this.assignmentRepository = assignmentRepository;
    }

    public PublicDemoInitializer(
            FacilityRepository facilityRepository,
            UserRepository userRepository,
            AdminBootstrapStateRepository bootstrapStateRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.demo-data.account-password:}") String demoPassword) {
        this.facilityRepository = facilityRepository;
        this.userRepository = userRepository;
        this.bootstrapStateRepository = bootstrapStateRepository;
        this.passwordEncoder = passwordEncoder;
        this.demoPassword = demoPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        long startNanos = System.nanoTime();
        if (demoPassword == null || demoPassword.isBlank() || demoPassword.length() < 8) {
            log.warn("Public demo accounts not created: set PARKASSIST_DEMO_PASSWORD (8+ characters).");
            return;
        }

        Facility facility = facilityRepository.findAll().stream()
                .filter(f -> DEMO_FACILITY_NAME.equalsIgnoreCase(f.getName()))
                .findFirst()
                .orElseGet(this::createDemoFacility);

        bootstrapStateRepository.findById(AdminBootstrapState.SINGLETON_ID)
                .ifPresent(AdminBootstrapState::markCompleted);

        int created = 0;
        for (DemoAccount account : DEMO_ACCOUNTS) {
            if (userRepository.existsByUsername(account.username())) {
                continue;
            }
            User user = userRepository.save(new User(
                    facility,
                    account.username(),
                    passwordEncoder.encode(demoPassword),
                    account.role(),
                    account.name(),
                    account.shiftZone()));
            if (account.role() == UserRole.ADMIN && assignmentRepository != null) {
                assignmentRepository.save(new FacilityAdminAssignment(user, facility, null));
            }
            created++;
        }

        long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000L;
        if (created > 0) {
            log.info("Created {} public demo account(s) for '{}' in {} ms.", created, facility.getName(), elapsedMs);
        } else {
            log.info("Public demo accounts already exist for '{}'; leaving unchanged ({} ms).", facility.getName(), elapsedMs);
        }
    }

    private Facility createDemoFacility() {
        Facility facility = new Facility(DEMO_FACILITY_NAME, FacilityType.MALL, "FC Road, Shivajinagar", 120);
        facility.setRegistrationSource(RegistrationSource.INITIAL_SETUP);
        facility.setCode("FAC-" + String.format("%05d", facilityRepository.nextFacilityCodeNumber()));
        return facilityRepository.save(facility);
    }

    private record DemoAccount(String username, UserRole role, String name, String shiftZone) {
    }
}
