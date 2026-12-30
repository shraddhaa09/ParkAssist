package com.parkassist.demo;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.parking.entity.ParkingAreaType;
import com.parkassist.parking.entity.ParkingSession;
import com.parkassist.parking.entity.ParkingSessionStatus;
import com.parkassist.parking.entity.ParkingSlot;
import com.parkassist.parking.entity.ParkingSlotStatus;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import com.parkassist.realtime.service.LiveAvailabilityPublisher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Controlled maintenance for the isolated {@code ParkAssist Demo Facility} when {@code public-demo} is active.
 * <p>
 * Targets either the configured {@code app.demo-data.facility-id} or an unambiguous single facility named
 * {@code ParkAssist Demo Facility} whose ownership is verified against the shared demo accounts. Never
 * falls back from an invalid configured ID and never modifies non-demo facilities or user accounts.
 */
@Service
@Profile("public-demo")
@ConditionalOnProperty(name = "app.demo-mode.maintenance.enabled", havingValue = "true", matchIfMissing = true)
public class DemoDataMaintenanceService {

    static final String DEMO_FACILITY_NAME = "ParkAssist Demo Facility";
    private static final int HIGH_OCCUPANCY_PERCENT = 90;
    private static final int TARGET_OCCUPANCY_PERCENT = 75;
    private static final Duration MIN_AGE_FOR_CAPACITY_RELIEF = Duration.ofMinutes(15);

    private static final Logger log = LoggerFactory.getLogger(DemoDataMaintenanceService.class);

    private final FacilityRepository facilityRepository;
    private final UserRepository userRepository;
    private final ParkingSessionRepository sessionRepository;
    private final ParkingSlotRepository slotRepository;
    private final LiveAvailabilityPublisher liveAvailabilityPublisher;
    private final String configuredFacilityId;
    private final Duration staleSessionAge;
    private final Clock clock;
    private MallDemoInitializer mallDemoInitializer;

    @Autowired(required = false)
    void setMallDemoInitializer(ObjectProvider<MallDemoInitializer> provider) {
        this.mallDemoInitializer = provider.getIfAvailable();
    }

    @Autowired
    public DemoDataMaintenanceService(
            FacilityRepository facilityRepository,
            UserRepository userRepository,
            ParkingSessionRepository sessionRepository,
            ParkingSlotRepository slotRepository,
            LiveAvailabilityPublisher liveAvailabilityPublisher,
            @Value("${app.demo-data.facility-id:}") String configuredFacilityId,
            @Value("${app.demo-mode.maintenance.stale-session-hours:4}") int staleSessionHours
    ) {
        this(facilityRepository, userRepository, sessionRepository, slotRepository, liveAvailabilityPublisher,
                configuredFacilityId, staleSessionHours, Clock.systemUTC());
    }

    public DemoDataMaintenanceService(
            FacilityRepository facilityRepository,
            UserRepository userRepository,
            ParkingSessionRepository sessionRepository,
            ParkingSlotRepository slotRepository,
            LiveAvailabilityPublisher liveAvailabilityPublisher,
            String configuredFacilityId,
            int staleSessionHours,
            Clock clock
    ) {
        this.facilityRepository = facilityRepository;
        this.userRepository = userRepository;
        this.sessionRepository = sessionRepository;
        this.slotRepository = slotRepository;
        this.liveAvailabilityPublisher = liveAvailabilityPublisher;
        this.configuredFacilityId = configuredFacilityId;
        this.staleSessionAge = Duration.ofHours(Math.max(1, staleSessionHours));
        this.clock = clock;
    }

    @Scheduled(
            initialDelayString = "${app.demo-mode.maintenance.initial-delay-ms:120000}",
            fixedDelayString = "${app.demo-mode.maintenance.interval-ms:1800000}"
    )
    @Transactional
    public int runMaintenance() {
        if (mallDemoInitializer != null && mallDemoInitializer.isSeedingInProgress()) {
            log.debug("Skipping demo maintenance while mall demo initialization is in progress.");
            return 0;
        }
        Facility demoFacility = resolveVerifiedDemoFacility().orElse(null);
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

        List<ClosedSessionEvent> closedEvents = new ArrayList<>();
        Set<UUID> closedSessionIds = new HashSet<>();

        // 1. Ordinary stale-session cleanup (>= staleSessionHours old, including capacity-based areas).
        for (ParkingSession session : activeSessions) {
            if (session.getEntryTime() != null && !session.getEntryTime().isAfter(staleCutoff)) {
                ClosedSessionEvent event = closeLockedSession(demoFacility.getId(), session.getId(), now, "Auto-closed stale demo session");
                if (event != null) {
                    closedEvents.add(event);
                    closedSessionIds.add(session.getId());
                }
            }
        }

        // 2. High-occupancy physical-slot relief (>= 90% -> <= 75%), closing only sessions that release a counted slot.
        List<ParkingSlot> allSlots = slotRepository.findAllByAreaFacilityId(demoFacility.getId());
        long totalSlots = allSlots.stream().filter(s -> s.getStatus() != ParkingSlotStatus.BLOCKED).count();
        if (totalSlots > 0) {
            long occupiedSlots = allSlots.stream()
                    .filter(s -> s.getStatus() == ParkingSlotStatus.OCCUPIED || s.getStatus() == ParkingSlotStatus.HELD)
                    .count();
            if (occupiedSlots * 100 >= totalSlots * HIGH_OCCUPANCY_PERCENT) {
                Instant capacityCutoff = now.minus(MIN_AGE_FOR_CAPACITY_RELIEF);
                Set<UUID> seenSlotIds = new HashSet<>();
                List<ParkingSession> eligiblePhysicalSessions = activeSessions.stream()
                        .filter(s -> !closedSessionIds.contains(s.getId()))
                        .filter(s -> s.getStatus() == ParkingSessionStatus.ACTIVE)
                        .filter(s -> s.getSlot() != null)
                        .filter(s -> s.getSlot().getStatus() == ParkingSlotStatus.OCCUPIED
                                || s.getSlot().getStatus() == ParkingSlotStatus.HELD)
                        .filter(s -> s.getEntryTime() != null && !s.getEntryTime().isAfter(capacityCutoff))
                        .filter(s -> seenSlotIds.add(s.getSlot().getId()))
                        .sorted(Comparator.comparing(ParkingSession::getEntryTime))
                        .toList();

                for (ParkingSession session : eligiblePhysicalSessions) {
                    if (occupiedSlots * 100 <= totalSlots * TARGET_OCCUPANCY_PERCENT) {
                        break;
                    }
                    ClosedSessionEvent event = closeLockedSession(
                            demoFacility.getId(), session.getId(), now, "Auto-closed to preserve demo slot availability");
                    if (event != null) {
                        closedEvents.add(event);
                        closedSessionIds.add(session.getId());
                        if (event.releasedPhysicalSlot()) {
                            occupiedSlots = Math.max(0, occupiedSlots - 1);
                        }
                    }
                }
            }
        }

        if (!closedEvents.isEmpty()) {
            log.info("Demo maintenance closed {} session(s) in '{}'.", closedEvents.size(), demoFacility.getName());
            publishAfterCommit(demoFacility.getId(), closedEvents);
        }
        return closedEvents.size();
    }

    Optional<Facility> resolveVerifiedDemoFacility() {
        if (configuredFacilityId != null && !configuredFacilityId.isBlank()) {
            UUID targetId;
            try {
                targetId = UUID.fromString(configuredFacilityId.trim());
            } catch (IllegalArgumentException ex) {
                log.warn("Skipping demo maintenance: invalid app.demo-data.facility-id '{}'.", configuredFacilityId);
                return Optional.empty();
            }
            Optional<Facility> configured = facilityRepository.findById(targetId);
            if (configured.isEmpty()) {
                log.warn("Skipping demo maintenance: configured facility '{}' was not found.", targetId);
                return Optional.empty();
            }
            if (!isVerifiedDemoFacility(configured.get())) {
                log.warn("Skipping demo maintenance: configured facility '{}' is not owned by shared demo accounts.", targetId);
                return Optional.empty();
            }
            return configured;
        }

        List<Facility> matches = facilityRepository.findAll().stream()
                .filter(f -> f.getName() != null && DEMO_FACILITY_NAME.equalsIgnoreCase(f.getName()))
                .toList();
        if (matches.isEmpty()) {
            log.debug("Skipping demo maintenance: no facility named '{}' found.", DEMO_FACILITY_NAME);
            return Optional.empty();
        }
        if (matches.size() > 1) {
            log.warn("Skipping demo maintenance: found {} facilities named '{}'. Set PARKASSIST_DEMO_FACILITY_ID.",
                    matches.size(), DEMO_FACILITY_NAME);
            return Optional.empty();
        }
        Facility candidate = matches.get(0);
        if (!isVerifiedDemoFacility(candidate)) {
            log.warn("Skipping demo maintenance: facility '{}' has no shared demo accounts assigned.", candidate.getName());
            return Optional.empty();
        }
        return Optional.of(candidate);
    }

    private boolean isVerifiedDemoFacility(Facility facility) {
        return userRepository.findAllByFacilityId(facility.getId()).stream()
                .anyMatch(user -> DemoAccountProtection.isSharedDemoUsername(user.getUsername()));
    }

    private ClosedSessionEvent closeLockedSession(UUID facilityId, UUID sessionId, Instant now, String reason) {
        ParkingSession session = sessionRepository.findByIdAndFacilityIdForUpdate(sessionId, facilityId).orElse(null);
        if (session == null || session.getStatus() != ParkingSessionStatus.ACTIVE) {
            return null;
        }

        boolean releasedPhysicalSlot = false;
        ParkingSlot slot = session.getSlot();
        if (slot != null) {
            ParkingSlot lockedSlot = slotRepository.findByIdAndFacilityIdForUpdate(slot.getId(), facilityId).orElse(null);
            if (lockedSlot != null && (lockedSlot.getStatus() == ParkingSlotStatus.OCCUPIED
                    || lockedSlot.getStatus() == ParkingSlotStatus.HELD)) {
                lockedSlot.setStatus(ParkingSlotStatus.AVAILABLE);
                lockedSlot.setHeldUntil(null);
                slotRepository.save(lockedSlot);
                releasedPhysicalSlot = true;
            }
        } else if (session.getArea() != null && session.getArea().getAreaType() == ParkingAreaType.CAPACITY_BASED) {
            session.getArea().releaseCapacity();
        }

        session.recordOverride(BigDecimal.ZERO, reason);
        session.complete(null, now);
        sessionRepository.save(session);

        return new ClosedSessionEvent(
                facilityId,
                session.getId(),
                session.getVehicle() != null ? session.getVehicle().getLicensePlate() : "",
                session.getArea() != null ? session.getArea().getId() : null,
                slot != null ? slot.getId() : null,
                releasedPhysicalSlot
        );
    }

    private void publishAfterCommit(UUID facilityId, List<ClosedSessionEvent> events) {
        if (liveAvailabilityPublisher == null) {
            return;
        }
        Runnable publishTask = () -> {
            for (ClosedSessionEvent event : events) {
                liveAvailabilityPublisher.publishVehicleExit(
                        event.facilityId(), event.sessionId(), event.licensePlate(), event.areaId(), event.slotId());
            }
            liveAvailabilityPublisher.publishAvailabilitySnapshot(facilityId);
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    publishTask.run();
                }
            });
        } else {
            publishTask.run();
        }
    }

    private record ClosedSessionEvent(
            UUID facilityId,
            UUID sessionId,
            String licensePlate,
            UUID areaId,
            UUID slotId,
            boolean releasedPhysicalSlot
    ) {
    }
}
