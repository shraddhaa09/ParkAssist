package com.parkassist.auth.service;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Resolves a trusted client identifier for rate limiting.
 * <p>
 * Always reads {@link HttpServletRequest#getRemoteAddr()} and never trusts raw {@code X-Forwarded-For}
 * headers in application code. When deployed behind a trusted reverse proxy (such as Render), configure
 * Spring Boot's {@code server.forward-headers-strategy=native} with appropriate
 * {@code server.tomcat.remoteip.internal-proxies} so the servlet container validates proxy hops before
 * populating {@code remoteAddr}.
 */
@Component
public class ClientIpResolver {

    private static final String DEFAULT_CLIENT_KEY = "local";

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
        String remoteAddr = request.getRemoteAddr();
        return (remoteAddr == null || remoteAddr.isBlank()) ? DEFAULT_CLIENT_KEY : remoteAddr.trim();
    }
}
