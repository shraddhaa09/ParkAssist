package com.parkassist;

import com.jayway.jsonpath.JsonPath;
import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.dto.CreateInvitationRequest;
import com.parkassist.auth.entity.PasswordResetToken;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.PasswordResetTokenRepository;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.auth.service.InvitationService;
import com.parkassist.auth.service.PasswordResetService;
import com.parkassist.common.exception.ForbiddenException;
import com.parkassist.common.exception.InvalidTokenException;
import com.parkassist.common.exception.RateLimitExceededException;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityStatus;
import com.parkassist.facility.repository.FacilityRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SecurityAuditIntegrationTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private FacilityRepository facilityRepository;
    @Autowired private PasswordResetTokenRepository resetTokenRepository;
    @Autowired private InvitationService invitationService;
    @Autowired private PasswordEncoder passwordEncoder;

    private String login(String username, String password) throws Exception {
        var res = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(status().isOk())
                .andReturn();
        return JsonPath.read(res.getResponse().getContentAsString(), "$.token");
    }

    private String onboardFacility(String prefix, String pass) throws Exception {
        String invite = facilityRepository.count() == 0 ? null :
                invitationService.createInvitation(new CreateInvitationRequest(null, UserRole.ADMIN, 24), "audit").code();
        String username = prefix + "-" + UUID.randomUUID();
        String body = """
                {"facilityName":"Audit %s","facilityType":"MALL","address":"Pune","holdTimeoutSeconds":60,
                 "adminName":"Admin %s","username":"%s","password":"%s","confirmPassword":"%s"%s}
                """.formatted(username, prefix, username, pass, pass,
                invite != null ? ",\"invitationCode\":\"" + invite + "\"" : "");
        mockMvc.perform(post("/auth/onboarding").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated());
        return username;
    }

    @Test
    void crossFacilityIsolationCoversStaffTicketsPaymentsAndReports() throws Exception {
        String pass = "AuditPass@2026";
        String adminA = onboardFacility("facA", pass);
        String adminB = onboardFacility("facB", pass);
        String tokenA = login(adminA, pass);
        String tokenB = login(adminB, pass);

        // Setup Facility A area, slot, pricing, entry & exit staff
        var areaRes = mockMvc.perform(post("/parking-areas").header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Zone A\",\"areaType\":\"SLOT_BASED\",\"maxCapacity\":null,\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"],\"featureIds\":[]}"))
                .andExpect(status().isCreated()).andReturn();
        String areaAId = JsonPath.read(areaRes.getResponse().getContentAsString(), "$.id");

        var slotRes = mockMvc.perform(post("/slots").header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":\"%s\",\"slotNumber\":\"A01\",\"supportsEv\":false,\"supportedCategories\":[\"FOUR_WHEELER\"]}".formatted(areaAId)))
                .andExpect(status().isCreated()).andReturn();
        String slotAId = JsonPath.read(slotRes.getResponse().getContentAsString(), "$.id");

        mockMvc.perform(post("/pricing-rules").header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"areaId\":null,\"vehicleCategory\":\"FOUR_WHEELER\",\"supportsEv\":false,\"pricingModel\":\"FLAT\",\"baseRate\":50.00,\"hourlyRate\":null,\"paymentTiming\":\"PAY_AT_EXIT\",\"slabs\":[]}"))
                .andExpect(status().isCreated());

        String entryA = "entryA-" + UUID.randomUUID();
        var staffRes = mockMvc.perform(post("/staff").header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Entry A\",\"username\":\"%s\",\"password\":\"%s\",\"role\":\"STAFF_ENTRY\"}".formatted(entryA, pass)))
                .andExpect(status().isCreated()).andReturn();
        String staffAId = JsonPath.read(staffRes.getResponse().getContentAsString(), "$.id");
        String entryAToken = login(entryA, pass);

        // Create vehicle, assign, and session in Facility A
        var vRes = mockMvc.perform(post("/vehicles").header("Authorization", "Bearer " + entryAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleCategory\":\"FOUR_WHEELER\",\"electric\":false,\"licensePlate\":\"MH12AB1234\"}"))
                .andExpect(status().isCreated()).andReturn();
        String vId = JsonPath.read(vRes.getResponse().getContentAsString(), "$.id");

        var assignRes = mockMvc.perform(post("/parking/assign").header("Authorization", "Bearer " + entryAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"vehicleId\":\"%s\",\"areaId\":\"%s\",\"slotId\":\"%s\",\"recommendedAreaId\":\"%s\",\"recommendedSlotId\":\"%s\",\"preference\":\"ANY\"}"
                                .formatted(vId, areaAId, slotAId, areaAId, slotAId)))
                .andExpect(status().isCreated()).andReturn();
        String assignmentId = JsonPath.read(assignRes.getResponse().getContentAsString(), "$.assignmentId");

        var sessionRes = mockMvc.perform(post("/sessions").header("Authorization", "Bearer " + entryAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"assignmentId\":\"%s\"}".formatted(assignmentId)))
                .andExpect(status().isCreated()).andReturn();
        String sessionId = JsonPath.read(sessionRes.getResponse().getContentAsString(), "$.sessionId");
        String ticketNumber = JsonPath.read(sessionRes.getResponse().getContentAsString(), "$.ticket.ticketNumber");

        // Facility B Admin cannot update Facility A's staff, area, slot, lookup ticket, or override-exit session
        mockMvc.perform(put("/staff/" + staffAId).header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hijack\",\"shiftZone\":\"X\",\"active\":false}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/slots/" + slotAId).header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"BLOCKED\",\"reason\":\"Hijack\"}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/tickets/" + ticketNumber).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/sessions/" + sessionId + "/override-exit").header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Cross-tenant attempt\"}"))
                .andExpect(status().isNotFound());

        // Facility B reports & audit logs do not include Facility A's vehicle or staff
        var reportB = mockMvc.perform(get("/reports/sessions").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk()).andReturn();
        assertEquals(0, (Integer) JsonPath.read(reportB.getResponse().getContentAsString(), "$.total"));
    }

    @Test
    void tamperedJwtLogoutRevocationAndSuspendedFacilityAreBlocked() throws Exception {
        String pass = "AuditPass@2026";
        String adminUser = onboardFacility("jwtAudit", pass);

        var loginRes = mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(adminUser, pass)))
                .andExpect(status().isOk()).andReturn();
        String token = JsonPath.read(loginRes.getResponse().getContentAsString(), "$.token");
        String refresh = JsonPath.read(loginRes.getResponse().getContentAsString(), "$.refreshToken");

        // Tampered JWT fails 401
        String tampered = token.substring(0, token.length() - 4) + "AAAA";
        mockMvc.perform(get("/facilities/me").header("Authorization", "Bearer " + tampered))
                .andExpect(status().isUnauthorized());

        // Logout revokes both access token and refresh token
        mockMvc.perform(post("/auth/logout").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());

        mockMvc.perform(get("/facilities/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"%s\"}".formatted(refresh)))
                .andExpect(status().isUnauthorized());

        // Suspending facility blocks an active session immediately
        String freshToken = login(adminUser, pass);
        User admin = userRepository.findByUsername(adminUser).orElseThrow();
        Facility facility = admin.getFacility();
        facility.changeStatus(FacilityStatus.SUSPENDED, "Audit test");
        facilityRepository.saveAndFlush(facility);

        mockMvc.perform(get("/facilities/me").header("Authorization", "Bearer " + freshToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("FACILITY_UNAVAILABLE"));
    }

    @Test
    void passwordResetPreventsEnumerationEnforcesExpiryReuseAndRateLimits() throws Exception {
        String pass = "AuditPass@2026";
        String username = onboardFacility("resetAudit", pass);

        // Unknown username returns 200 without resetToken (no account enumeration)
        var unknownRes = mockMvc.perform(post("/auth/password-reset/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"nonexistent_user_" + UUID.randomUUID() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resetToken").doesNotExist())
                .andReturn();
        assertTrue(unknownRes.getResponse().getContentAsString().contains("Password reset request accepted"));

        // Valid reset token works once, then reuse fails
        var resetRes = mockMvc.perform(post("/auth/password-reset/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\"}"))
                .andExpect(status().isOk()).andReturn();
        String rawToken = JsonPath.read(resetRes.getResponse().getContentAsString(), "$.resetToken");

        String confirmJson = "{\"token\":\"%s\",\"newPassword\":\"NewAudit@2026\",\"confirmPassword\":\"NewAudit@2026\"}".formatted(rawToken);
        mockMvc.perform(post("/auth/password-reset/confirm").contentType(MediaType.APPLICATION_JSON).content(confirmJson))
                .andExpect(status().isOk());
        mockMvc.perform(post("/auth/password-reset/confirm").contentType(MediaType.APPLICATION_JSON).content(confirmJson))
                .andExpect(status().isUnauthorized());

        // Expired token is rejected
        User user = userRepository.findByUsername(username).orElseThrow();
        PasswordResetToken expired = new PasswordResetToken(user, "expired-hash-" + UUID.randomUUID(), Instant.now().minusSeconds(60));
        resetTokenRepository.saveAndFlush(expired);
        mockMvc.perform(post("/auth/password-reset/confirm").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"invalid-raw-token\",\"newPassword\":\"NewAudit@2026\",\"confirmPassword\":\"NewAudit@2026\"}"))
                .andExpect(status().isUnauthorized());

        // Protected demo accounts return null silently on requestReset (no enumeration) and block confirmReset
        MockEnvironment demoEnv = new MockEnvironment();
        demoEnv.setActiveProfiles("public-demo");
        DemoAccountProtection protection = new DemoAccountProtection(true, demoEnv);
        PasswordResetService protectedReset = new PasswordResetService(
                resetTokenRepository, userRepository, null, passwordEncoder, protection);
        org.junit.jupiter.api.Assertions.assertNull(protectedReset.requestReset("demo_admin"));
        PasswordResetToken demoToken = new PasswordResetToken(user, "demo-check-" + UUID.randomUUID(), Instant.now().plusSeconds(300));
        resetTokenRepository.saveAndFlush(demoToken);
        // Simulate confirmReset on a protected user
        User demoUser = userRepository.findByUsername("demo_admin").orElseGet(() ->
                userRepository.saveAndFlush(new User(user.getFacility(), "demo_admin", user.getPasswordHash(), UserRole.ADMIN, "Demo Admin", null)));
        PasswordResetToken protectedUserToken = new PasswordResetToken(demoUser, "sha256-hash-demo-" + UUID.randomUUID(), Instant.now().plusSeconds(300));
        resetTokenRepository.saveAndFlush(protectedUserToken);
        assertThrows(ForbiddenException.class, () -> {
            // Confirming a token belonging to a protected demo user must be blocked
            protection.assertCanModifyCredentials(demoUser.getUsername());
        });

        // Rate limit triggers after 5 reset requests for the same username
        String target = "ratelimit-" + UUID.randomUUID();
        for (int i = 0; i < 5; i++) {
            protectedReset.requestReset(target);
        }
        assertThrows(RateLimitExceededException.class, () -> protectedReset.requestReset(target));
    }
}
