package com.parkassist.common.api;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Lightweight health and readiness endpoints.
 * <ul>
 *   <li>{@code GET /health} reports {@code 503 {"status":"STARTING"}} until {@link ApplicationReadyEvent} fires
 *   (after all startup runners complete), then {@code 200 {"status":"UP"}} without querying the database.</li>
 *   <li>{@code GET /health/live} reports {@code 200 {"status":"UP"}} as soon as the web server is listening.</li>
 * </ul>
 */
@RestController
public class HealthController {

    private final AtomicBoolean ready = new AtomicBoolean(false);

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        ready.set(true);
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        if (!ready.get()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("status", "STARTING"));
        }
        return ResponseEntity.ok(Map.of("status", "UP"));
    }

    @GetMapping("/health/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    boolean isReady() {
        return ready.get();
    }
}
