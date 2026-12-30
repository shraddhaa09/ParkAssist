package com.parkassist.auth.config;

import com.parkassist.auth.service.AccessRevokedException;
import com.parkassist.auth.service.FacilityAccessService;
import com.parkassist.common.api.ErrorResponse;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectMapper objectMapper,
                                            FacilityAccessService facilityAccessService) throws Exception {
        JwtAuthenticationConverter roles = new JwtAuthenticationConverter();
        roles.setJwtGrantedAuthoritiesConverter(jwt -> {
            String role = jwt.getClaimAsString("role");
            return role == null ? List.of() : List.of(new SimpleGrantedAuthority("ROLE_" + role));
        });
        // Every request re-checks the token against current account, assignment and facility state.
        Converter<Jwt, AbstractAuthenticationToken> converter = jwt -> {
            facilityAccessService.verifyRequest(jwt);
            return roles.convert(jwt);
        };
        AuthenticationEntryPoint entryPoint = (request, response, exception) -> {
            String code = "UNAUTHORIZED";
            String message = "Authentication is required.";
            if (exception instanceof AccessRevokedException revoked) {
                code = revoked.getCode();
                message = revoked.getMessage();
            } else if (exception instanceof InvalidBearerTokenException) {
                code = "SESSION_EXPIRED";
                message = "Your session has expired. Please sign in again.";
            }
            response.setStatus(HttpStatus.UNAUTHORIZED.value());
            response.setHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getOutputStream(), new ErrorResponse(
                    Instant.now(), HttpStatus.UNAUTHORIZED.value(), code, message));
        };
        return http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(authorize -> authorize
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.POST, "/auth/onboarding", "/auth/login", "/auth/super-admin/login", "/auth/refresh",
                                "/auth/password-reset/request", "/auth/password-reset/confirm", "/auth/mfa/verify",
                                "/auth/admin-recovery").permitAll()
                        .requestMatchers(HttpMethod.GET, "/auth/onboarding/status", "/health", "/health/live").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        .requestMatchers("/ws/**").permitAll()
                        .requestMatchers("/availability/public/**", "/public/**").permitAll()
                        // Platform administration is for Super Admins only (also enforced on every controller method).
                        .requestMatchers("/platform/**").hasRole("SUPER_ADMIN")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .bearerTokenResolver(publicEndpointAwareTokenResolver())
                        .authenticationEntryPoint(entryPoint)
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(converter)))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler((request, response, exception) -> {
                            response.setStatus(HttpStatus.FORBIDDEN.value());
                            response.setHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE);
                            objectMapper.writeValue(response.getOutputStream(), new ErrorResponse(
                                    Instant.now(), HttpStatus.FORBIDDEN.value(), "FORBIDDEN", "You are not authorized to perform this operation."));
                        }))
                .build();
    }

    /**
     * Sign-in, token refresh, registration and public endpoints ignore any bearer token the browser still holds.
     * Otherwise an expired or stale token (for example after the signing key changed) would make even a correct
     * sign-in fail with 401 before the credentials are checked.
     */
    static BearerTokenResolver publicEndpointAwareTokenResolver() {
        DefaultBearerTokenResolver delegate = new DefaultBearerTokenResolver();
        return request -> {
            String path = request.getRequestURI().substring(request.getContextPath().length());
            boolean publicAuth = "POST".equals(request.getMethod()) && PUBLIC_AUTH_POSTS.contains(path);
            boolean publicRead = path.equals("/auth/onboarding/status") || path.equals("/health") || path.equals("/health/live") || path.startsWith("/public/") || path.startsWith("/availability/public/");
            return publicAuth || publicRead ? null : delegate.resolve(request);
        };
    }

    private static final java.util.Set<String> PUBLIC_AUTH_POSTS = java.util.Set.of(
            "/auth/onboarding", "/auth/login", "/auth/super-admin/login", "/auth/refresh", "/auth/password-reset/request",
            "/auth/password-reset/confirm", "/auth/mfa/verify", "/auth/admin-recovery");

    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins) {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
                .map(String::trim).filter(origin -> !origin.isEmpty()).toList());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE));
        configuration.setExposedHeaders(List.of(HttpHeaders.RETRY_AFTER));
        configuration.setAllowCredentials(true);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
