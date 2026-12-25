package com.parkassist.realtime.handler;

import com.parkassist.auth.service.AccessRevokedException;
import com.parkassist.auth.service.FacilityAccessService;
import com.parkassist.auth.service.TokenRevocationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LiveAvailabilityWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(LiveAvailabilityWebSocketHandler.class);
    private final Set<WebSocketSession> sessions = ConcurrentHashMap.newKeySet();
    private final ObjectMapper objectMapper;
    private final FacilityAccessService facilityAccessService;
    private final TokenRevocationService tokenRevocationService;

    public LiveAvailabilityWebSocketHandler(ObjectMapper objectMapper) {
        this(objectMapper, null, null);
    }

    @Autowired
    public LiveAvailabilityWebSocketHandler(ObjectMapper objectMapper,
                                            FacilityAccessService facilityAccessService,
                                            TokenRevocationService tokenRevocationService) {
        this.objectMapper = objectMapper;
        this.facilityAccessService = facilityAccessService;
        this.tokenRevocationService = tokenRevocationService;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        sessions.add(session);
        log.info("WebSocket client connected. Session ID: {}", session.getId());
        try {
            String welcomeJson = objectMapper.writeValueAsString(Map.of(
                    "type", "CONNECTED",
                    "sessionId", session.getId(),
                    "timestamp", Instant.now().toString(),
                    "message", "Connected to ParkAssist Live Availability & Security WebSocket"
            ));
            session.sendMessage(new TextMessage(welcomeJson));
        } catch (IOException e) {
            log.warn("Failed to deliver welcome message to session {}: {}", session.getId(), e.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        sessions.remove(session);
        log.info("WebSocket client disconnected. Session ID: {}, Status: {}", session.getId(), status);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String payload = message.getPayload();
        if (payload != null && "ping".equalsIgnoreCase(payload.trim())) {
            try {
                session.sendMessage(new TextMessage("{\"type\":\"PONG\",\"timestamp\":\"" + Instant.now() + "\"}"));
            } catch (IOException ignored) {}
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("WebSocket transport error for session {}: {}", session.getId(), exception.getMessage());
        sessions.remove(session);
    }

    /** Sends the event only to connections authenticated for the event's facility. */
    public void broadcast(Object event) {
        if (sessions.isEmpty()) {
            return;
        }
        java.util.UUID facilityId = event instanceof com.parkassist.realtime.dto.LiveEvent liveEvent ? liveEvent.facilityId() : null;
        if (facilityId == null) {
            log.debug("Dropping live event without a facility scope");
            return;
        }
        try {
            String json = objectMapper.writeValueAsString(event);
            TextMessage textMessage = new TextMessage(json);
            for (WebSocketSession session : sessions) {
                if (!session.isOpen() || !facilityId.equals(session.getAttributes().get(
                        com.parkassist.realtime.config.WebSocketConfig.FACILITY_ATTRIBUTE))) {
                    continue;
                }
                if (!isSessionStillAuthorized(session)) {
                    revokeSession(session);
                    continue;
                }
                try {
                    synchronized (session) {
                        session.sendMessage(textMessage);
                    }
                } catch (Exception ex) {
                    log.warn("Failed to send WebSocket message to session {}: {}", session.getId(), ex.getMessage());
                }
            }
        } catch (Exception ex) {
            log.error("Failed to serialize WebSocket event", ex);
        }
    }

    private boolean isSessionStillAuthorized(WebSocketSession session) {
        Object attr = session.getAttributes().get(com.parkassist.realtime.config.WebSocketConfig.JWT_ATTRIBUTE);
        if (!(attr instanceof Jwt jwt)) {
            return false;
        }
        if (jwt.getExpiresAt() != null && Instant.now().isAfter(jwt.getExpiresAt())) {
            return false;
        }
        if (tokenRevocationService != null && jwt.getId() != null && tokenRevocationService.isRevoked(jwt.getId())) {
            return false;
        }
        if (facilityAccessService != null) {
            try {
                facilityAccessService.verifyRequest(jwt);
            } catch (AccessRevokedException ex) {
                return false;
            }
        }
        return true;
    }

    private void revokeSession(WebSocketSession session) {
        sessions.remove(session);
        try {
            if (session.isOpen()) {
                session.close(CloseStatus.POLICY_VIOLATION);
            }
        } catch (IOException ignored) {
        }
    }

    public int getActiveSessionCount() {
        return sessions.size();
    }
}
