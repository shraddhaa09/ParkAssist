package com.parkassist.realtime.config;

import com.parkassist.auth.service.AccessRevokedException;
import com.parkassist.auth.service.FacilityAccessService;
import com.parkassist.realtime.handler.LiveAvailabilityWebSocketHandler;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Arrays;
import java.util.Map;
import java.util.UUID;

/**
 * Live availability socket. Browsers cannot set an Authorization header on a WebSocket, so the access token is
 * passed as the {@code token} query parameter and validated during the handshake. Each connection only
 * receives events for the facility in its token.
 */
@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    public static final String FACILITY_ATTRIBUTE = "facilityId";
    public static final String JWT_ATTRIBUTE = "jwt";

    private final LiveAvailabilityWebSocketHandler handler;
    private final JwtDecoder jwtDecoder;
    private final FacilityAccessService facilityAccessService;
    private final String[] allowedOrigins;

    public WebSocketConfig(LiveAvailabilityWebSocketHandler handler, JwtDecoder jwtDecoder,
                           FacilityAccessService facilityAccessService,
                           @Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins) {
        this.handler = handler;
        this.jwtDecoder = jwtDecoder;
        this.facilityAccessService = facilityAccessService;
        this.allowedOrigins = Arrays.stream(allowedOrigins.split(",")).map(String::trim).filter(o -> !o.isEmpty()).toArray(String[]::new);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/live", "/ws/availability")
                .addInterceptors(new TokenHandshakeInterceptor())
                .setAllowedOrigins(allowedOrigins);
    }

    private final class TokenHandshakeInterceptor implements HandshakeInterceptor {
        @Override
        public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler wsHandler,
                                       Map<String, Object> attributes) {
            if (!(request instanceof ServletServerHttpRequest servletRequest)) return false;
            String token = servletRequest.getServletRequest().getParameter("token");
            if (token == null || token.isBlank()) {
                response.setStatusCode(org.springframework.http.HttpStatus.UNAUTHORIZED);
                return false;
            }
            try {
                Jwt jwt = jwtDecoder.decode(token);
                facilityAccessService.verifyRequest(jwt);
                attributes.put(FACILITY_ATTRIBUTE, UUID.fromString(jwt.getClaimAsString("facilityId")));
                attributes.put(JWT_ATTRIBUTE, jwt);
                return true;
            } catch (AccessRevokedException | JwtException | IllegalArgumentException | NullPointerException exception) {
                response.setStatusCode(org.springframework.http.HttpStatus.UNAUTHORIZED);
                return false;
            }
        }

        @Override
        public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler wsHandler,
                                   Exception exception) {
        }
    }
}
