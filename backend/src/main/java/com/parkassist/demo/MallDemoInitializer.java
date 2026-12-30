package com.parkassist.demo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Fills a shopping-mall facility (and the Super Admin platform around it) with demonstration data when the
 * {@code mall-demo} profile is active. Safe to run again: on later runs it only tops up today's activity and
 * re-parks any demo vehicle that has left. See Docs/demo-guide.md.
 *
 * <p>By default ({@code app.demo-data.async=true}), seeding executes on a bounded single-thread background
 * executor after startup so it does not delay {@code ApplicationReadyEvent} or {@code GET /health}.
 */
@Component
@Profile("mall-demo")
@Order(Ordered.LOWEST_PRECEDENCE)
public class MallDemoInitializer implements ApplicationRunner, DisposableBean {
    private static final Logger log = LoggerFactory.getLogger(MallDemoInitializer.class);

    private final MallDemoService mallDemo;
    private final DemoDataService history;
    private final String facilityId;
    private final int days;
    private final String timezone;
    private final boolean platform;
    private final String accountPassword;
    private final boolean asyncEnabled;
    private final AtomicBoolean seedingInProgress = new AtomicBoolean(false);
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "parkassist-mall-demo-init");
        t.setDaemon(true);
        return t;
    });

    public MallDemoInitializer(MallDemoService mallDemo, DemoDataService history,
                               String facilityId, int days, String timezone,
                               boolean platform, String accountPassword) {
        this(mallDemo, history, facilityId, days, timezone, platform, accountPassword, true);
    }

    @Autowired
    public MallDemoInitializer(MallDemoService mallDemo, DemoDataService history,
                               @Value("${app.demo-data.facility-id:}") String facilityId,
                               @Value("${app.demo-data.days:90}") int days,
                               @Value("${app.demo-data.timezone:Asia/Kolkata}") String timezone,
                               @Value("${app.demo-data.platform:true}") boolean platform,
                               @Value("${app.demo-data.account-password:}") String accountPassword,
                               @Value("${app.demo-data.async:true}") boolean asyncEnabled) {
        this.mallDemo = mallDemo;
        this.history = history;
        this.facilityId = facilityId;
        this.days = days;
        this.timezone = timezone;
        this.platform = platform;
        this.accountPassword = accountPassword;
        this.asyncEnabled = asyncEnabled;
    }

    public boolean isSeedingInProgress() {
        return seedingInProgress.get();
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!asyncEnabled) {
            seedSafely();
            return;
        }
        log.info("Scheduling mall demo initialization in background so server readiness is not blocked.");
        executor.execute(this::seedSafely);
    }

    void seedSafely() {
        if (!seedingInProgress.compareAndSet(false, true)) {
            log.info("Mall demo initialization already in progress; skipping duplicate run.");
            return;
        }
        long startNanos = System.nanoTime();
        try {
            runSeeding();
            long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000L;
            log.info("Mall demo initialization finished in {} ms.", elapsedMs);
        } catch (Exception exception) {
            log.error("Mall demo initialization failed: {}", exception.getMessage(), exception);
        } finally {
            seedingInProgress.set(false);
        }
    }

    private void runSeeding() {
        ZoneId zone = ZoneId.of(timezone);
        Optional<UUID> target = mallDemo.resolveFacility(facilityId);
        if (target.isEmpty()) {
            log.warn("Mall demo data not added: no facility named 'ParkAssist Demo Facility' was found. Set PARKASSIST_DEMO_FACILITY_ID.");
            return;
        }
        UUID id = target.get();
        step("mall setup", () -> mallDemo.prepareFacility(id));
        step("history", () -> {
            if (history.alreadySeeded(id)) return List.of("history already present; kept as is");
            DemoDataService.Result result = history.seed(id, Math.max(7, Math.min(days, 365)), 20261201L, zone);
            return List.of(result.message());
        });
        step("live demo", () -> mallDemo.showcase(id, zone));
        if (platform && (accountPassword == null
        || accountPassword.isBlank()
        || accountPassword.length() < 8)) {
            log.warn("Extra demo mall accounts skipped: set PARKASSIST_DEMO_PASSWORD.");
        } else if (platform) {
            step("platform", () -> {
                List<UUID> malls = mallDemo.preparePlatform(id, accountPassword);
                int seeded = 0;
                for (int i = 0; i < malls.size(); i++) {
                    if (!history.alreadySeeded(malls.get(i))) {
                        history.seed(malls.get(i), 30, 7000L + i, zone);
                        seeded++;
                    }
                }
                List<String> lines = new java.util.ArrayList<>(mallDemo.finishPlatform(accountPassword));
                if (seeded > 0) lines.add(0, seeded + " demo malls given 30 days of history");
                return lines;
            });
        }
        log.info("Mall demo ready. Demo vehicles to look up at the exit desk: MH12DE1001 (normal), MH12EV1002 (EV), "
                + "MH12VP1003 (prepaid valet), MH12LS1004 (overnight, use override), MH12BT1006 / MH12BT1007 (transfers to verify / reject).");
    }

    private void step(String name, java.util.function.Supplier<List<String>> work) {
        try {
            List<String> lines = work.get();
            log.info("Mall demo {}: {}", name, lines.isEmpty() ? "nothing to add" : String.join("; ", lines));
        } catch (RuntimeException exception) {
            log.error("Mall demo {} failed: {}", name, exception.getMessage(), exception);
        }
    }

    @Override
    public void destroy() {
        executor.shutdownNow();
        try {
            if (!executor.awaitTermination(5, TimeUnit.SECONDS)) {
                log.warn("Mall demo background executor did not terminate within 5 seconds.");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
