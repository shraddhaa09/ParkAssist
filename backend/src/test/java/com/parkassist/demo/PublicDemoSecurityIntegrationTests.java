package com.parkassist.demo;

import com.jayway.jsonpath.JsonPath;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.auth.service.MfaService;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.repository.FacilityRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.hamcrest.Matchers.greaterThan;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.demo-mode.protect-accounts=true",
        "app.security.demo-login-requests-per-minute=100"
})
@Transactional
class PublicDemoSecurityIntegrationTests {

    private static final String DEMO_PASS = "DemoTest@2026";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private FacilityRepository facilityRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private MfaService mfaService;

    private void ensureDemoUsersExist() {
        if (userRepository.findByUsername("demo_admin").isPresent()) {
            return;
        }
        Facility demoFacility = facilityRepository.save(new Facility("ParkAssist Demo Facility", FacilityType.MALL, "Demo Road", 120));
        userRepository.save(new User(demoFacility, "demo_admin", passwordEncoder.encode(DEMO_PASS), UserRole.ADMIN, "Demo Facility Admin", null));
        userRepository.save(new User(demoFacility, "demo_entry", passwordEncoder.encode(DEMO_PASS), UserRole.STAFF_ENTRY, "Demo Entry Staff", "Entry Gate"));
        userRepository.save(new User(demoFacility, "demo_exit", passwordEncoder.encode(DEMO_PASS), UserRole.STAFF_EXIT, "Demo Exit Staff", "Exit Gate"));
    }

    private String login(String username, String password) throws Exception {
        var res = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(status().isOk())
                .andReturn();
        return JsonPath.read(res.getResponse().getContentAsString(), "$.token");
    }

    @Test
    void enforcesRoleBoundariesDemoProtectionsAndCrossFacilityIsolation() throws Exception {
        ensureDemoUsersExist();
        String adminToken = login("demo_admin", DEMO_PASS);
        String entryToken = login("demo_entry", DEMO_PASS);
        String exitToken = login("demo_exit", DEMO_PASS);

        // Role boundaries
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + entryToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + exitToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/platform/overview").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        // Demo account protections: password change, MFA setup/toggle, staff deactivation, password reset
        mockMvc.perform(post("/auth/change-password")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"%s\",\"newPassword\":\"NewPass@2026\",\"confirmPassword\":\"NewPass@2026\"}".formatted(DEMO_PASS)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_ACCOUNT_PROTECTED"));

        mockMvc.perform(post("/auth/mfa/setup").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_ACCOUNT_PROTECTED"));

        mockMvc.perform(post("/auth/mfa/toggle")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enable\":true,\"code\":\"123456\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_ACCOUNT_PROTECTED"));

        User demoEntryUser = userRepository.findByUsername("demo_entry").orElseThrow();
        mockMvc.perform(put("/staff/{id}", demoEntryUser.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Demo Entry Staff\",\"shiftZone\":\"Entry Gate\",\"active\":false}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_ACCOUNT_PROTECTED"));

        // Password reset request for protected demo account never exposes a token
        mockMvc.perform(post("/auth/password-reset/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"demo_admin\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resetToken").doesNotExist());

        // Cross-facility isolation: another facility's areas are invisible to demo_admin
        Facility otherFacility = facilityRepository.save(new Facility("Other Tenant Facility", FacilityType.COMMERCIAL, "Other", 120));
        User otherAdmin = userRepository.save(new User(otherFacility, "other_admin_" + UUID.randomUUID(),
                passwordEncoder.encode("OtherPass@123"), UserRole.ADMIN, "Other Admin", null));
        assertNotNull(otherAdmin.getId());
        mockMvc.perform(get("/parking-areas").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(result -> assertFalse(result.getResponse().getContentAsString().contains(otherFacility.getId().toString())));
    }

    @Test
    void fullDemoParkingLifecycleRegressionSucceedsAndPreventsDuplicateExit() throws Exception {
        ensureDemoUsersExist();
        String adminToken = login("demo_admin", DEMO_PASS);

        var areaResult = mockMvc.perform(post("/parking-areas")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Demo Level " + UUID.randomUUID() + "\",\"areaType\":\"SLOT_BASED\",\"maxCapacity\":null,\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}"))
                .andExpect(status().isCreated()).andReturn();
        String areaId = JsonPath.read(areaResult.getResponse().getContentAsString(), "$.id");

        mockMvc.perform(post("/slots")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":\"%s\",\"slotNumber\":\"D-101\",\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}".formatted(areaId)))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/pricing-rules")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":\"%s\",\"vehicleCategory\":\"FOUR_WHEELER\",\"supportsEv\":false,\"pricingModel\":\"FLAT\",\"baseRate\":40.00,\"hourlyRate\":null,\"paymentTiming\":\"PAY_AT_EXIT\",\"slabs\":[]}".formatted(areaId)))
                .andExpect(status().isCreated());

        // 1. Entry staff registers vehicle, allocates slot, issues ticket
        String entryToken = login("demo_entry", DEMO_PASS);
        String plate = "MH12DM" + (int) (Math.random() * 9000 + 1000);
        var vehicleResult = mockMvc.perform(post("/vehicles")
                        .header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"%s\"}".formatted(plate)))
                .andExpect(status().isCreated()).andReturn();
        String vehicleId = JsonPath.read(vehicleResult.getResponse().getContentAsString(), "$.id");

        var recResult = mockMvc.perform(post("/parking/recommend")
                        .header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"preference\":\"ANY\"}"))
                .andExpect(status().isOk()).andReturn();
        String recAreaId = JsonPath.read(recResult.getResponse().getContentAsString(), "$.recommendation.areaId");
        String recSlotId = JsonPath.read(recResult.getResponse().getContentAsString(), "$.recommendation.slotId");

        var assignResult = mockMvc.perform(post("/parking/assign")
                        .header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"recommendedAreaId\":\"%s\",\"recommendedSlotId\":\"%s\",\"preference\":\"ANY\"}"
                                .formatted(vehicleId, recAreaId, recSlotId, recAreaId, recSlotId)))
                .andExpect(status().isCreated()).andReturn();
        String assignmentId = JsonPath.read(assignResult.getResponse().getContentAsString(), "$.assignmentId");

        var entryResult = mockMvc.perform(post("/sessions")
                        .header("Authorization", "Bearer " + entryToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\"}".formatted(assignmentId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACTIVE")).andReturn();
        String ticketNumber = JsonPath.read(entryResult.getResponse().getContentAsString(), "$.ticket.ticketNumber");

        // 2. Demo Admin sees occupancy >= 1
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.occupiedCapacity").value(greaterThan(0)));

        // 3. Exit staff retrieves ticket, processes payment & exit, and duplicate exit is rejected
        String exitToken = login("demo_exit", DEMO_PASS);
        var ticketResult = mockMvc.perform(get("/tickets/{ticketNumber}", ticketNumber)
                        .header("Authorization", "Bearer " + exitToken))
                .andExpect(status().isOk()).andReturn();
        String sessionId = JsonPath.read(ticketResult.getResponse().getContentAsString(), "$.sessionId");

        mockMvc.perform(post("/sessions/{sessionId}/exit", sessionId)
                        .header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        // Duplicate exit prevented
        mockMvc.perform(post("/sessions/{sessionId}/exit", sessionId)
                        .header("Authorization", "Bearer " + exitToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentId\":null,\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().is4xxClientError());
    }

    @Test
    void loginReturnsCaptchaChallengeThen429WithRetryAfterAndMfaAttemptsAreRateLimited() throws Exception {
        ensureDemoUsersExist();
        String targetUser = "ratelimit_http_" + UUID.randomUUID();

        // 3 failed logins -> 3rd returns 400 CAPTCHA_REQUIRED with challenge
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"%s\",\"password\":\"Wrong@123\"}".formatted(targetUser)))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"Wrong@123\"}".formatted(targetUser)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAPTCHA_REQUIRED"))
                .andExpect(jsonPath("$.details.challengeId").isNotEmpty());

        // 4th and 5th failures -> 6th hits lockout 429 with Retry-After header
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"Wrong@123\"}".formatted(targetUser)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"Wrong@123\"}".formatted(targetUser)))
                .andExpect(status().isBadRequest());

        var lockedRes = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"Wrong@123\"}".formatted(targetUser)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("RATE_LIMIT_EXCEEDED"))
                .andReturn();
        assertTrue(Integer.parseInt(lockedRes.getResponse().getHeader("Retry-After")) > 0);

        // MFA verification rate limit: 5 wrong codes -> 429 with Retry-After
        User demoAdmin = userRepository.findByUsername("demo_admin").orElseThrow();
        String mfaToken = mfaService.createMfaSession(demoAdmin);
        for (int i = 0; i < 4; i++) {
            mockMvc.perform(post("/auth/mfa/verify")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"mfaToken\":\"%s\",\"code\":\"000000\"}".formatted(mfaToken)))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mfaToken\":\"%s\",\"code\":\"000000\"}".formatted(mfaToken)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
    }
}
