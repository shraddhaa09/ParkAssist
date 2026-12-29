package com.parkassist.auth.service;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Resolves a trusted client identifier for rate limiting.
 * <p>
 * Arbitrary {@code X-Forwarded-For} headers are ignored unless {@code app.security.trust-forwarded-headers=true}
 * is explicitly configured (or Spring's {@code server.forward-headers-strategy} rewrites {@code remoteAddr}
 * at the servlet layer).
 */
@Component
public class ClientIpResolver {

    private static final String DEFAULT_CLIENT_KEY = "local";

    private final boolean trustForwardedHeaders;

    public ClientIpResolver(@Value("${app.security.trust-forwarded-headers:false}") boolean trustForwardedHeaders) {
        this.trustForwardedHeaders = trustForwardedHeaders;
    }

    public String resolveClientKey() {
        var attrs = RequestContextHolder.getRequestAttributes();
        if (!(attrs instanceof ServletRequestAttributes servletAttrs)) {
            return DEFAULT_CLIENT_KEY;
        }
        return resolveFromRequest(servletAttrs.getRequest());
    }

    public String resolveFromRequest(HttpServletRequest request) {
        if (request == null) {
            return DEFAULT_CLIENT_KEY;
        }
        if (trustForwardedHeaders) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                // Take the rightmost entry added by the trusted edge proxy to prevent client spoofing.
                String[] parts = forwarded.split(",");
                for (int i = parts.length - 1; i >= 0; i--) {
                    String candidate = parts[i].trim();
                    if (!candidate.isEmpty()) {
                        return candidate;
                    }
                }
            }
        }
        String remoteAddr = request.getRemoteAddr();
        return (remoteAddr == null || remoteAddr.isBlank()) ? DEFAULT_CLIENT_KEY : remoteAddr.trim();
    }
}
