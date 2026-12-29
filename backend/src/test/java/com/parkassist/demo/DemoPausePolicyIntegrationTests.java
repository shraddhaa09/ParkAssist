package com.parkassist.demo;

import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.auth.service.AccessTokenFactory;
import com.parkassist.auth.service.MfaService;
import com.parkassist.auth.service.RefreshTokenService;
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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.demo-mode.protect-accounts=true",
        "app.demo-mode.login-enabled=false"
})
@Transactional
class DemoPausePolicyIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private FacilityRepository facilityRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AccessTokenFactory accessTokenFactory;

    @Autowired
    private RefreshTokenService refreshTokenService;

    @Autowired
    private MfaService mfaService;

    @Test
    void enforcesDemoPauseAcrossLoginMfaRefreshProtectedApiAndWebSocketWhilePreservingOrdinaryUsers() throws Exception {
        Facility demoFacility = facilityRepository.save(new Facility("ParkAssist Demo Facility", FacilityType.MALL, "Demo", 120));
        User demoAdmin = userRepository.save(new User(demoFacility, "demo_admin", passwordEncoder.encode("DemoPass@123"),
                UserRole.ADMIN, "Demo Admin", null));

        Facility normalFacility = facilityRepository.save(new Facility("Ordinary Facility " + UUID.randomUUID(), FacilityType.COMMERCIAL, "Test", 120));
        String normalUsername = "normal_admin_" + UUID.randomUUID();
        userRepository.save(new User(normalFacility, normalUsername, passwordEncoder.encode("NormalPass@123"),
                UserRole.ADMIN, "Normal Admin", null));

        // 1. Initial login for demo_admin is paused (403 DEMO_LOGIN_DISABLED)
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"demo_admin\",\"password\":\"DemoPass@123\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_LOGIN_DISABLED"));

        // 2. Pending MFA completion for demo_admin is paused
        String mfaToken = mfaService.createMfaSession(demoAdmin);
        mockMvc.perform(post("/auth/mfa/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mfaToken\":\"%s\",\"code\":\"123456\"}".formatted(mfaToken)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_LOGIN_DISABLED"));

        // 3. Refresh token for demo_admin is paused
        String refreshToken = refreshTokenService.createRefreshToken(demoAdmin, demoFacility);
        mockMvc.perform(post("/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"%s\"}".formatted(refreshToken)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("DEMO_LOGIN_DISABLED"));

        // 4. Existing valid demo JWT is rejected on protected API endpoints (401 DEMO_LOGIN_DISABLED)
        String existingDemoJwt = accessTokenFactory.create(demoAdmin, demoFacility);
        mockMvc.perform(get("/reports/summary").header("Authorization", "Bearer " + existingDemoJwt))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("DEMO_LOGIN_DISABLED"));

        // 5. WebSocket handshake with existing demo JWT is rejected
        mockMvc.perform(get("/ws/live").param("token", existingDemoJwt))
                .andExpect(status().isUnauthorized());

        // 6. Ordinary operator login & API access remain unaffected
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"NormalPass@123\"}".formatted(normalUsername)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
    }
}
