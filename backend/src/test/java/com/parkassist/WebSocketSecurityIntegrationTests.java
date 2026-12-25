package com.parkassist;

import com.parkassist.auth.dto.CreateInvitationRequest;
import com.parkassist.auth.dto.LoginRequest;
import com.parkassist.auth.dto.RegisterFacilityAdminRequest;
import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.auth.service.AuthenticationService;
import com.parkassist.auth.service.InvitationService;
import com.parkassist.auth.service.OnboardingService;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityStatus;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.realtime.dto.LiveEvent;
import com.parkassist.realtime.handler.LiveAvailabilityWebSocketHandler;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class WebSocketSecurityIntegrationTests {

    @LocalServerPort
    private int port;

    @Autowired private OnboardingService onboardingService;
    @Autowired private InvitationService invitationService;
    @Autowired private AuthenticationService authenticationService;
    @Autowired private FacilityRepository facilityRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private LiveAvailabilityWebSocketHandler wsHandler;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final List<UUID> createdUserIds = new ArrayList<>();
    private final List<UUID> createdFacilityIds = new ArrayList<>();
    private final List<String> createdInviteCodes = new ArrayList<>();

    @AfterEach
    void cleanup() {
        for (UUID userId : createdUserIds) {
            jdbcTemplate.update("DELETE FROM facility_registration_requests WHERE admin_user_id = ?", userId);
            jdbcTemplate.update("DELETE FROM refresh_tokens WHERE user_id = ?", userId);
            jdbcTemplate.update("DELETE FROM facility_admin_assignments WHERE user_id = ?", userId);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", userId);
        }
        for (UUID facilityId : createdFacilityIds) {
            jdbcTemplate.update("DELETE FROM facility_registration_requests WHERE facility_id = ?", facilityId);
            jdbcTemplate.update("DELETE FROM facilities WHERE id = ?", facilityId);
        }
        for (String code : createdInviteCodes) {
            jdbcTemplate.update("DELETE FROM invitations WHERE code = ?", code);
        }
        createdUserIds.clear();
        createdFacilityIds.clear();
        createdInviteCodes.clear();
        Long remaining = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM facilities", Long.class);
        if (remaining != null && remaining == 0L) {
            jdbcTemplate.update("UPDATE admin_bootstrap_state SET completed_at = NULL WHERE id = 1");
        }
    }

    private String onboardAndLogin(String prefix) {
        String invite = null;
        if (facilityRepository.count() > 0) {
            invite = invitationService.createInvitation(new CreateInvitationRequest(null, UserRole.ADMIN, 24), "ws-test").code();
            createdInviteCodes.add(invite);
        }
        String username = prefix + "-" + UUID.randomUUID();
        String pass = "WsAudit@2026";
        var res = onboardingService.registerFacilityAndAdmin(new RegisterFacilityAdminRequest(
                "WS Facility " + username, FacilityType.MALL, "Pune", 60,
                "WS Admin", username, pass, pass, invite));
        createdUserIds.add(res.adminUserId());
        createdFacilityIds.add(res.facilityId());
        return authenticationService.login(new LoginRequest(username, pass)).token();
    }

    private WebSocketSession connect(String token, List<String> received, CountDownLatch closedLatch, CountDownLatch messageLatch) throws Exception {
        StandardWebSocketClient client = new StandardWebSocketClient();
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.setOrigin("http://localhost:5173");
        CountDownLatch welcomeLatch = new CountDownLatch(1);
        TextWebSocketHandler handler = new TextWebSocketHandler() {
            @Override
            protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                String payload = message.getPayload();
                received.add(payload);
                if (payload.contains("\"CONNECTED\"")) {
                    welcomeLatch.countDown();
                } else if (messageLatch != null) {
                    messageLatch.countDown();
                }
            }

            @Override
            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                closedLatch.countDown();
            }
        };
        WebSocketSession session = client.execute(handler, headers, URI.create("ws://localhost:" + port + "/ws/live?token=" + token))
                .get(5, TimeUnit.SECONDS);
        assertTrue(welcomeLatch.await(5, TimeUnit.SECONDS));
        return session;
    }

    @Test
    void inactiveUserCannotConnectAndActiveSocketStopsReceivingOnDeactivation() throws Exception {
        String token = onboardAndLogin("ws-user");
        UUID userId = createdUserIds.get(createdUserIds.size() - 1);
        User user = userRepository.findByIdWithFacility(userId).orElseThrow();
        UUID facilityId = user.getFacility().getId();

        List<String> received = new CopyOnWriteArrayList<>();
        CountDownLatch closed = new CountDownLatch(1);
        CountDownLatch beforeLatch = new CountDownLatch(1);
        WebSocketSession session = connect(token, received, closed, beforeLatch);

        // Active user receives broadcast
        wsHandler.broadcast(LiveEvent.of("SLOT_UPDATED", facilityId, Map.of("test", "before")));
        assertTrue(beforeLatch.await(5, TimeUnit.SECONDS));
        assertTrue(received.stream().anyMatch(m -> m.contains("before")));

        // Deactivate user -> next broadcast revokes & closes socket without delivering "after"
        user.setActive(false);
        userRepository.saveAndFlush(user);
        wsHandler.broadcast(LiveEvent.of("SLOT_UPDATED", facilityId, Map.of("test", "after")));
        assertTrue(closed.await(5, TimeUnit.SECONDS));
        assertFalse(received.stream().anyMatch(m -> m.contains("after")));

        // New handshake is also rejected
        assertThrows(ExecutionException.class, () -> connect(token, new CopyOnWriteArrayList<>(), new CountDownLatch(1), null));
        if (session.isOpen()) session.close();
    }

    @Test
    void suspendedFacilityCannotConnectAndActiveSocketStopsReceivingOnSuspension() throws Exception {
        String token = onboardAndLogin("ws-fac");
        UUID userId = createdUserIds.get(createdUserIds.size() - 1);
        Facility facility = userRepository.findByIdWithFacility(userId).orElseThrow().getFacility();

        List<String> received = new CopyOnWriteArrayList<>();
        CountDownLatch closed = new CountDownLatch(1);
        WebSocketSession session = connect(token, received, closed, null);

        // Suspend facility -> next broadcast revokes & closes socket without delivering "suspended"
        facility.changeStatus(FacilityStatus.SUSPENDED, "WS audit test");
        facilityRepository.saveAndFlush(facility);
        wsHandler.broadcast(LiveEvent.of("SLOT_UPDATED", facility.getId(), Map.of("test", "suspended")));
        assertTrue(closed.await(5, TimeUnit.SECONDS));
        assertFalse(received.stream().anyMatch(m -> m.contains("suspended")));

        // New handshake is also rejected
        assertThrows(ExecutionException.class, () -> connect(token, new CopyOnWriteArrayList<>(), new CountDownLatch(1), null));
        if (session.isOpen()) session.close();
    }
}
