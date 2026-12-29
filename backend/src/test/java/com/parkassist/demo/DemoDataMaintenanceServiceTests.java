package com.parkassist.demo;

import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.auth.repository.UserRepository;
import com.parkassist.facility.entity.Facility;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.repository.FacilityRepository;
import com.parkassist.parking.entity.ParkingArea;
import com.parkassist.parking.entity.ParkingAreaType;
import com.parkassist.parking.entity.ParkingSession;
import com.parkassist.parking.entity.ParkingSessionStatus;
import com.parkassist.parking.entity.ParkingSlot;
import com.parkassist.parking.entity.ParkingSlotStatus;
import com.parkassist.parking.entity.Vehicle;
import com.parkassist.parking.entity.VehicleCategory;
import com.parkassist.parking.repository.ParkingSessionRepository;
import com.parkassist.parking.repository.ParkingSlotRepository;
import com.parkassist.realtime.service.LiveAvailabilityPublisher;
import com.parkassist.ticket.entity.Ticket;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class DemoDataMaintenanceServiceTests {

    private static final Instant NOW = Instant.parse("2026-12-29T12:00:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(NOW, ZoneId.of("UTC"));

    private static void setId(Object target, UUID id) throws Exception {
        Field f = target.getClass().getDeclaredField("id");
        f.setAccessible(true);
        f.set(target, id);
    }

    private Facility demoFacility() throws Exception {
        Facility f = new Facility("ParkAssist Demo Facility", FacilityType.MALL, "Demo", 120);
        setId(f, UUID.randomUUID());
        return f;
    }

    private User demoEntryUser(Facility f) {
        return new User(f, "demo_entry", "hash", UserRole.STAFF_ENTRY, "Entry", "Gate");
    }

    private ParkingSession physicalSession(Facility f, ParkingArea area, ParkingSlot slot, User staff,
                                           String plate, Instant entryTime) throws Exception {
        Vehicle v = new Vehicle(f, VehicleCategory.FOUR_WHEELER, false, plate);
        ParkingSession s = new ParkingSession(f, new Ticket("T-" + plate), v, area, slot, staff);
        setId(s, UUID.randomUUID());
        s.setEntryTime(entryTime);
        return s;
    }

    private ParkingSession capacitySession(Facility f, ParkingArea area, User staff,
                                           String plate, Instant entryTime) throws Exception {
        Vehicle v = new Vehicle(f, VehicleCategory.TWO_WHEELER, false, plate);
        ParkingSession s = new ParkingSession(f, new Ticket("T-" + plate), v, area, null, staff);
        setId(s, UUID.randomUUID());
        s.setEntryTime(entryTime);
        return s;
    }

    @Test
    void skipsWhenConfiguredIdIsInvalidMissingOrNonDemoWithoutFallback() throws Exception {
        Facility realDemo = demoFacility();
        Facility customer = new Facility("Customer Facility", FacilityType.COMMERCIAL, "Prod", 120);
        setId(customer, UUID.randomUUID());

        FacilityRepository facilityRepo = mock(FacilityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        ParkingSessionRepository sessionRepo = mock(ParkingSessionRepository.class);
        ParkingSlotRepository slotRepo = mock(ParkingSlotRepository.class);
        LiveAvailabilityPublisher publisher = mock(LiveAvailabilityPublisher.class);

        when(facilityRepo.findById(customer.getId())).thenReturn(Optional.of(customer));
        when(userRepo.findAllByFacilityId(customer.getId()))
                .thenReturn(List.of(new User(customer, "cust_admin", "h", UserRole.ADMIN, "Cust", null)));
        when(facilityRepo.findAll()).thenReturn(List.of(realDemo, customer));

        // Invalid UUID
        var badUuid = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, "not-a-uuid", 4, FIXED_CLOCK);
        assertEquals(0, badUuid.runMaintenance());

        // Missing UUID
        UUID missingId = UUID.randomUUID();
        var missing = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, missingId.toString(), 4, FIXED_CLOCK);
        assertEquals(0, missing.runMaintenance());

        // Non-demo facility configured
        var nonDemo = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, customer.getId().toString(), 4, FIXED_CLOCK);
        assertEquals(0, nonDemo.runMaintenance());

        verifyNoInteractions(sessionRepo, slotRepo, publisher);
    }

    @Test
    void skipsWhenDuplicateDemoNamesExistWithoutConfiguredIdOrNoDemoOwner() throws Exception {
        Facility demo1 = demoFacility();
        Facility demo2 = demoFacility();

        FacilityRepository facilityRepo = mock(FacilityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        ParkingSessionRepository sessionRepo = mock(ParkingSessionRepository.class);
        ParkingSlotRepository slotRepo = mock(ParkingSlotRepository.class);
        LiveAvailabilityPublisher publisher = mock(LiveAvailabilityPublisher.class);

        when(facilityRepo.findAll()).thenReturn(List.of(demo1, demo2));
        var dup = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, "", 4, FIXED_CLOCK);
        assertEquals(0, dup.runMaintenance());

        // Single facility with matching name, but no shared demo accounts
        when(facilityRepo.findAll()).thenReturn(List.of(demo1));
        when(userRepo.findAllByFacilityId(demo1.getId())).thenReturn(List.of());
        assertEquals(0, dup.runMaintenance());

        verifyNoInteractions(sessionRepo, slotRepo, publisher);
    }

    @Test
    void respectsExactStaleCutoffReleasesCapacityOnlyWhenStaleAndIsIdempotent() throws Exception {
        Facility demo = demoFacility();
        User entry = demoEntryUser(demo);
        ParkingArea slotArea = new ParkingArea(demo, "B1", ParkingAreaType.SLOT_BASED, null);
        setId(slotArea, UUID.randomUUID());
        ParkingArea capArea = new ParkingArea(demo, "TW", ParkingAreaType.CAPACITY_BASED, 50);
        setId(capArea, UUID.randomUUID());
        capArea.reserveCapacity();

        ParkingSlot exactCutoffSlot = new ParkingSlot(slotArea, "B1-01");
        setId(exactCutoffSlot, UUID.randomUUID());
        exactCutoffSlot.setStatus(ParkingSlotStatus.OCCUPIED);

        ParkingSlot justUnderSlot = new ParkingSlot(slotArea, "B1-02");
        setId(justUnderSlot, UUID.randomUUID());
        justUnderSlot.setStatus(ParkingSlotStatus.OCCUPIED);

        ParkingSession exactCutoff = physicalSession(demo, slotArea, exactCutoffSlot, entry, "MH12AA0001", NOW.minus(Duration.ofHours(4)));
        ParkingSession justUnder = physicalSession(demo, slotArea, justUnderSlot, entry, "MH12AA0002", NOW.minus(Duration.ofHours(4)).plusSeconds(1));
        ParkingSession staleCap = capacitySession(demo, capArea, entry, "MH12AA0003", NOW.minus(Duration.ofHours(5)));

        FacilityRepository facilityRepo = mock(FacilityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        ParkingSessionRepository sessionRepo = mock(ParkingSessionRepository.class);
        ParkingSlotRepository slotRepo = mock(ParkingSlotRepository.class);
        LiveAvailabilityPublisher publisher = mock(LiveAvailabilityPublisher.class);

        when(facilityRepo.findAll()).thenReturn(List.of(demo));
        when(userRepo.findAllByFacilityId(demo.getId())).thenReturn(List.of(entry));
        when(sessionRepo.findAllByFacilityIdAndStatusFetched(demo.getId(), ParkingSessionStatus.ACTIVE))
                .thenReturn(List.of(exactCutoff, justUnder, staleCap))
                .thenReturn(List.of(justUnder));
        when(sessionRepo.findByIdAndFacilityIdForUpdate(exactCutoff.getId(), demo.getId())).thenReturn(Optional.of(exactCutoff));
        when(sessionRepo.findByIdAndFacilityIdForUpdate(staleCap.getId(), demo.getId())).thenReturn(Optional.of(staleCap));
        when(slotRepo.findByIdAndFacilityIdForUpdate(exactCutoffSlot.getId(), demo.getId())).thenReturn(Optional.of(exactCutoffSlot));
        when(slotRepo.findAllByAreaFacilityId(demo.getId())).thenReturn(List.of(exactCutoffSlot, justUnderSlot));

        var service = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, "", 4, FIXED_CLOCK);
        assertEquals(2, service.runMaintenance());
        assertEquals(ParkingSessionStatus.COMPLETED, exactCutoff.getStatus());
        assertEquals(ParkingSlotStatus.AVAILABLE, exactCutoffSlot.getStatus());
        assertEquals(ParkingSessionStatus.COMPLETED, staleCap.getStatus());
        assertEquals(0, capArea.getCurrentOccupancy());
        assertEquals(ParkingSessionStatus.ACTIVE, justUnder.getStatus());

        // Second run closes nothing
        assertEquals(0, service.runMaintenance());
        verify(publisher, times(1)).publishAvailabilitySnapshot(demo.getId());
    }

    @Test
    void enforcesHighOccupancyThresholdsBlockedBaysAgeRuleCapacityExclusionAndConcurrency() throws Exception {
        Facility demo = demoFacility();
        User entry = demoEntryUser(demo);
        ParkingArea slotArea = new ParkingArea(demo, "B1", ParkingAreaType.SLOT_BASED, null);
        setId(slotArea, UUID.randomUUID());
        ParkingArea capArea = new ParkingArea(demo, "TW", ParkingAreaType.CAPACITY_BASED, 50);
        setId(capArea, UUID.randomUUID());

        // 10 physical unblocked slots + 2 blocked slots; 9 occupied (90%) -> target <= 75% (<= 7 occupied, so close 2)
        List<ParkingSlot> slots = new ArrayList<>();
        List<ParkingSession> sessions = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            ParkingSlot s = new ParkingSlot(slotArea, "S-" + i);
            setId(s, UUID.randomUUID());
            s.setStatus(i < 9 ? ParkingSlotStatus.OCCUPIED : ParkingSlotStatus.AVAILABLE);
            slots.add(s);
            if (i < 9) {
                // First 2 are >= 15m old (oldest is concurrent exit already completed on lock!), 3rd is >= 15m, rest < 15m
                Instant entryTime = switch (i) {
                    case 0 -> NOW.minus(Duration.ofMinutes(40)); // concurrent normal exit simulation
                    case 1 -> NOW.minus(Duration.ofMinutes(30));
                    case 2 -> NOW.minus(Duration.ofMinutes(15)); // exact 15m cutoff
                    case 3 -> NOW.minus(Duration.ofMinutes(14)).minusSeconds(59); // too young
                    default -> NOW.minus(Duration.ofMinutes(5));
                };
                sessions.add(physicalSession(demo, slotArea, s, entry, "MH12P00" + i, entryTime));
            }
        }
        // Blocked bay should not be counted in denominator
        ParkingSlot blocked = new ParkingSlot(slotArea, "BLK-1");
        setId(blocked, UUID.randomUUID());
        blocked.setStatus(ParkingSlotStatus.BLOCKED);
        slots.add(blocked);

        // Fresh capacity-only session must NEVER be closed to relieve physical-slot occupancy
        ParkingSession capSession = capacitySession(demo, capArea, entry, "MH12CAP1", NOW.minus(Duration.ofMinutes(60)));
        sessions.add(capSession);

        FacilityRepository facilityRepo = mock(FacilityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        ParkingSessionRepository sessionRepo = mock(ParkingSessionRepository.class);
        ParkingSlotRepository slotRepo = mock(ParkingSlotRepository.class);
        LiveAvailabilityPublisher publisher = mock(LiveAvailabilityPublisher.class);

        when(facilityRepo.findAll()).thenReturn(List.of(demo));
        when(userRepo.findAllByFacilityId(demo.getId())).thenReturn(List.of(entry));
        when(sessionRepo.findAllByFacilityIdAndStatusFetched(demo.getId(), ParkingSessionStatus.ACTIVE)).thenReturn(sessions);
        when(slotRepo.findAllByAreaFacilityId(demo.getId())).thenReturn(slots);

        // Simulate concurrent exit completing sessions[0] before maintenance locks it
        ParkingSession alreadyExited = physicalSession(demo, slotArea, slots.get(0), entry, "MH12P000", NOW.minus(Duration.ofMinutes(40)));
        alreadyExited.complete(entry, NOW.minusSeconds(5));
        when(sessionRepo.findByIdAndFacilityIdForUpdate(sessions.get(0).getId(), demo.getId())).thenReturn(Optional.of(alreadyExited));

        for (int i = 1; i <= 2; i++) {
            ParkingSession ps = sessions.get(i);
            ParkingSlot sl = slots.get(i);
            when(sessionRepo.findByIdAndFacilityIdForUpdate(ps.getId(), demo.getId())).thenReturn(Optional.of(ps));
            when(slotRepo.findByIdAndFacilityIdForUpdate(sl.getId(), demo.getId())).thenReturn(Optional.of(sl));
        }

        var service = new DemoDataMaintenanceService(facilityRepo, userRepo, sessionRepo, slotRepo, publisher, "", 4, FIXED_CLOCK);
        int closed = service.runMaintenance();

        // Closed sessions[1] and sessions[2] (2 total); sessions[0] skipped due to concurrent exit; capSession untouched; sessions[3] (<15m) untouched
        assertEquals(2, closed);
        assertEquals(ParkingSessionStatus.COMPLETED, sessions.get(1).getStatus());
        assertEquals(ParkingSessionStatus.COMPLETED, sessions.get(2).getStatus());
        assertEquals(ParkingSessionStatus.ACTIVE, sessions.get(3).getStatus());
        assertEquals(ParkingSessionStatus.ACTIVE, capSession.getStatus());
        verify(publisher, times(2)).publishVehicleExit(eq(demo.getId()), any(), any(), eq(slotArea.getId()), any());
        verify(publisher, times(1)).publishAvailabilitySnapshot(demo.getId());
        verify(sessionRepo, never()).findByIdAndFacilityIdForUpdate(capSession.getId(), demo.getId());
    }
}
