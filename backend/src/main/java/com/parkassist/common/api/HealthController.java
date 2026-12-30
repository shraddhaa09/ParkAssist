package com.parkassist.common.api;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.lang.management.ManagementFactory;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Lightweight health and readiness endpoints.
 * <ul>
 *   <li>{@code GET /health} reports {@code 503 {"status":"STARTING"}} until {@link ApplicationReadyEvent} fires,
 *   {@code 503 {"status":"SHUTTING_DOWN"}} on {@link ContextClosedEvent}, {@code 503 {"status":"DOWN"}} if the
 *   database connectivity probe fails, and {@code 200 {"status":"UP"}} when ready (with a short TTL cache so
 *   rapid polling never exhausts the connection pool).</li>
 *   <li>{@code GET /health/live} reports {@code 200 {"status":"UP"}} as soon as the web server is listening.</li>
 * </ul>
 */
@RestController
public class HealthController {

    private static final Logger log = LoggerFactory.getLogger(HealthController.class);
    private static final int DB_QUERY_TIMEOUT_SECONDS = 2;

    private final DataSource dataSource;
    private final long dbCacheTtlMs;
    private final AtomicBoolean ready = new AtomicBoolean(false);
    private final AtomicBoolean shuttingDown = new AtomicBoolean(false);
    private final AtomicBoolean dbCheckInProgress = new AtomicBoolean(false);

    private volatile boolean lastDbHealthy = true;
    private volatile long lastDbCheckAtMs = 0L;

    public HealthController() {
        this.dataSource = null;
        this.dbCacheTtlMs = 15_000L;
    }

    @Autowired
    public HealthController(
            ObjectProvider<DataSource> dataSourceProvider,
            @Value("${app.health.db-cache-ttl-ms:15000}") long dbCacheTtlMs
    ) {
        this.dataSource = dataSourceProvider.getIfAvailable();
        this.dbCacheTtlMs = Math.max(0L, dbCacheTtlMs);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        ready.set(true);
        shuttingDown.set(false);
        long uptimeMs = ManagementFactory.getRuntimeMXBean().getUptime();
        log.info("ParkAssist backend ready (JVM uptime: {} ms).", uptimeMs);
    }

    @EventListener(ContextClosedEvent.class)
    public void onContextClosed() {
        shuttingDown.set(true);
        ready.set(false);
        log.info("ParkAssist backend shutting down; /health now returning 503 SHUTTING_DOWN.");
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        if (shuttingDown.get()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("status", "SHUTTING_DOWN"));
        }
        if (!ready.get()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("status", "STARTING"));
        }
        if (!isDatabaseHealthy()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("status", "DOWN"));
        }
        return ResponseEntity.ok(Map.of("status", "UP"));
    }

    @GetMapping("/health/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    boolean isReady() {
        return ready.get() && !shuttingDown.get();
    }

    boolean isShuttingDown() {
        return shuttingDown.get();
    }

    private boolean isDatabaseHealthy() {
        if (dataSource == null) {
            return true;
        }
        long now = System.currentTimeMillis();
        if (lastDbCheckAtMs > 0L && (now - lastDbCheckAtMs) < dbCacheTtlMs) {
            return lastDbHealthy;
        }
        if (!dbCheckInProgress.compareAndSet(false, true)) {
            return lastDbHealthy;
        }
        try {
            boolean ok = probeDatabase();
            lastDbHealthy = ok;
            lastDbCheckAtMs = System.currentTimeMillis();
            return ok;
        } finally {
            dbCheckInProgress.set(false);
        }
    }

    private boolean probeDatabase() {
        try (Connection connection = dataSource.getConnection();
             Statement statement = connection.createStatement()) {
            statement.setQueryTimeout(DB_QUERY_TIMEOUT_SECONDS);
            statement.execute("SELECT 1");
            return true;
        } catch (SQLException exception) {
            log.warn("Readiness database probe failed: {}", exception.getSQLState());
            return false;
        }
    }
}
