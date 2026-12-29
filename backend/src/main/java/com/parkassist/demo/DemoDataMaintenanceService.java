package com.parkassist.demo;

import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.parking.entity.ParkingSession;
import com.parkassist.parking.entity.ParkingSessionStatus;
import com.parkassist.parking.entity.ParkingSlot;
import com.parkassist.parking.entity.ParkingSlotStatus;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import com.parkassist.realtime.service.LiveAvailabilityPublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/**
 * Controlled maintenance for the isolated {@code ParkAssist Demo Facility} when {@code public-demo} is active.
 * <p>
 * Automatically closes abandoned active sessions older than {@code staleSessionHours} and relieves
 * near-full occupancy (>= 90%) so new demo visitors can continue testing entry, allocation, and exit
 * workflows. Never modifies other facilities or user accounts.
 */
@Service
@Profile("public-demo")
@ConditionalOnProperty(name = "app.demo-mode.maintenance.enabled", havingValue = "true", matchIfMissing = true)
public class DemoDataMaintenanceService {

    static final String DEMO_FACILITY_NAME = "ParkAssist Demo Facility";
    private static final double HIGH_OCCUPANCY_THRESHOLD = 0.90;
    private static final double TARGET_OCCUPANCY_THRESHOLD = 0.75;
    private static final Duration MIN_AGE_FOR_CAPACITY_RELIEF = Duration.ofMinutes(15);

    private static final Logger log = LoggerFactory.getLogger(DemoDataMaintenanceService.class);

    private final FacilityRepository facilityRepository;
    private final ParkingSessionRepository sessionRepository;
    private final ParkingSlotRepository slotRepository;
    private final LiveAvailabilityPublisher liveAvailabilityPublisher;
    private final Duration staleSessionAge;
    private final Clock clock;

    @Autowired
    public DemoDataMaintenanceService(
            FacilityRepository facilityRepository,
            ParkingSessionRepository sessionRepository,
            ParkingSlotRepository slotRepository,
            LiveAvailabilityPublisher liveAvailabilityPublisher,
            @Value("${app.demo-mode.maintenance.stale-session-hours:4}") int staleSessionHours
    ) {
        this(facilityRepository, sessionRepository, slotRepository, liveAvailabilityPublisher,
                staleSessionHours, Clock.systemUTC());
    }

    public DemoDataMaintenanceService(
            FacilityRepository facilityRepository,
            ParkingSessionRepository sessionRepository,
            ParkingSlotRepository slotRepository,
            LiveAvailabilityPublisher liveAvailabilityPublisher,
            int staleSessionHours,
            Clock clock
    ) {
        this.facilityRepository = facilityRepository;
        this.sessionRepository = sessionRepository;
        this.slotRepository = slotRepository;
        this.liveAvailabilityPublisher = liveAvailabilityPublisher;
        this.staleSessionAge = Duration.ofHours(Math.max(1, staleSessionHours));
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${app.demo-mode.maintenance.interval-ms:1800000}")
    @Transactional
    public int runMaintenance() {
        Facility demoFacility = facilityRepository.findAll().stream()
                .filter(f -> DEMO_FACILITY_NAME.equalsIgnoreCase(f.getName()))
                .findFirst()
                .orElse(null);
        if (demoFacility == null) {
            return 0;
        }

        Instant now = clock.instant();
        Instant staleCutoff = now.minus(staleSessionAge);
        List<ParkingSession> activeSessions = sessionRepository
                .findAllByFacilityIdAndStatusFetched(demoFacility.getId(), ParkingSessionStatus.ACTIVE);
        if (activeSessions.isEmpty()) {
            return 0;
        }

        int closed = 0;
        for (ParkingSession session : activeSessions) {
            if (session.getEntryTime() != null && session.getEntryTime().isBefore(staleCutoff)) {
                closeDemoSession(session, now, "Auto-closed stale demo session");
                closed++;
            }
        }

        // If demo slots are still >= 90% occupied, release oldest visitor sessions (> 15m old) down to < 75%.
        List<ParkingSlot> allSlots = slotRepository.findAllByAreaFacilityId(demoFacility.getId());
        long totalSlots = allSlots.stream().filter(s -> s.getStatus() != ParkingSlotStatus.BLOCKED).count();
        if (totalSlots > 0) {
            long occupiedSlots = allSlots.stream()
                    .filter(s -> s.getStatus() == ParkingSlotStatus.OCCUPIED || s.getStatus() == ParkingSlotStatus.HELD)
                    .count();
            if ((double) occupiedSlots / totalSlots >= HIGH_OCCUPANCY_THRESHOLD) {
                Instant capacityCutoff = now.minus(MIN_AGE_FOR_CAPACITY_RELIEF);
                List<ParkingSession> remainingOldestFirst = activeSessions.stream()
                        .filter(s -> s.getStatus() == ParkingSessionStatus.ACTIVE)
                        .filter(s -> s.getEntryTime() != null && s.getEntryTime().isBefore(capacityCutoff))
                        .sorted(Comparator.comparing(ParkingSession::getEntryTime))
                        .toList();
                for (ParkingSession session : remainingOldestFirst) {
                    if ((double) occupiedSlots / totalSlots <= TARGET_OCCUPANCY_THRESHOLD) {
                        break;
                    }
                    closeDemoSession(session, now, "Auto-closed to preserve demo slot availability");
                    if (session.getSlot() != null) {
                        occupiedSlots--;
                    }
                    closed++;
                }
            }
        }

        if (closed > 0) {
            log.info("Demo maintenance closed {} session(s) in '{}'.", closed, demoFacility.getName());
        }
        return closed;
    }

    private void closeDemoSession(ParkingSession session, Instant now, String reason) {
        session.recordOverride(BigDecimal.ZERO, reason);
        session.complete(null, now);
        sessionRepository.save(session);
        ParkingSlot slot = session.getSlot();
        if (slot != null && (slot.getStatus() == ParkingSlotStatus.OCCUPIED || slot.getStatus() == ParkingSlotStatus.HELD)) {
            slot.setStatus(ParkingSlotStatus.AVAILABLE);
            slotRepository.save(slot);
        }
        if (liveAvailabilityPublisher != null) {
            liveAvailabilityPublisher.publishVehicleExit(
                    session.getFacility().getId(),
                    session.getId(),
                    session.getVehicle() != null ? session.getVehicle().getLicensePlate() : "",
                    session.getArea().getId(),
                    slot != null ? slot.getId() : null
            );
        }
    }
}
