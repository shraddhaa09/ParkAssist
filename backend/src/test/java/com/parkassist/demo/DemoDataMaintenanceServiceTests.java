package com.parkassist.demo;

import com.parkassist.auth.entity.User;
import com.parkassist.auth.entity.UserRole;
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
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DemoDataMaintenanceServiceTests {

    private static void setId(Object target, UUID id) throws Exception {
        Field f = target.getClass().getDeclaredField("id");
        f.setAccessible(true);
        f.set(target, id);
    }

    @Test
    void closesStaleSessionsAndReleasesSlotsOnlyForDemoFacility() throws Exception {
        Instant now = Instant.parse("2026-12-29T12:00:00Z");
        Clock fixedClock = Clock.fixed(now, ZoneId.of("UTC"));

        Facility demoFacility = new Facility("ParkAssist Demo Facility", FacilityType.MALL, "Demo", 120);
        setId(demoFacility, UUID.randomUUID());

        Facility customerFacility = new Facility("Customer Facility", FacilityType.COMMERCIAL, "Prod", 120);
        setId(customerFacility, UUID.randomUUID());

        ParkingArea area = new ParkingArea(demoFacility, "B1", ParkingAreaType.SLOT_BASED, null);
        ParkingSlot staleSlot = new ParkingSlot(area, "B1-01");
        staleSlot.setStatus(ParkingSlotStatus.OCCUPIED);

        ParkingSlot freshSlot = new ParkingSlot(area, "B1-02");
        freshSlot.setStatus(ParkingSlotStatus.OCCUPIED);

        User entryStaff = new User(demoFacility, "demo_entry", "hash", UserRole.STAFF_ENTRY, "Entry", "Gate");
        Vehicle v1 = new Vehicle(demoFacility, VehicleCategory.FOUR_WHEELER, false, "MH12DM0001");
        Vehicle v2 = new Vehicle(demoFacility, VehicleCategory.FOUR_WHEELER, false, "MH12DM0002");

        ParkingSession staleSession = new ParkingSession(demoFacility, new Ticket("T-1"), v1, area, staleSlot, entryStaff);
        staleSession.setEntryTime(now.minusSeconds(5 * 3600));

        ParkingSession freshSession = new ParkingSession(demoFacility, new Ticket("T-2"), v2, area, freshSlot, entryStaff);
        freshSession.setEntryTime(now.minusSeconds(10 * 60));

        FacilityRepository facilityRepo = mock(FacilityRepository.class);
        ParkingSessionRepository sessionRepo = mock(ParkingSessionRepository.class);
        ParkingSlotRepository slotRepo = mock(ParkingSlotRepository.class);
        LiveAvailabilityPublisher publisher = mock(LiveAvailabilityPublisher.class);

        when(facilityRepo.findAll()).thenReturn(List.of(customerFacility, demoFacility));
        when(sessionRepo.findAllByFacilityIdAndStatusFetched(demoFacility.getId(), ParkingSessionStatus.ACTIVE))
                .thenReturn(List.of(staleSession, freshSession));
        when(slotRepo.findAllByAreaFacilityId(demoFacility.getId())).thenReturn(List.of(staleSlot, freshSlot));

        DemoDataMaintenanceService maintenance = new DemoDataMaintenanceService(
                facilityRepo, sessionRepo, slotRepo, publisher, 4, fixedClock);

        int closed = maintenance.runMaintenance();

        assertEquals(1, closed);
        assertEquals(ParkingSessionStatus.COMPLETED, staleSession.getStatus());
        assertEquals(ParkingSlotStatus.AVAILABLE, staleSlot.getStatus());
        assertEquals(ParkingSessionStatus.ACTIVE, freshSession.getStatus());
        assertEquals(ParkingSlotStatus.OCCUPIED, freshSlot.getStatus());
        verify(publisher).publishVehicleExit(
                demoFacility.getId(),
                staleSession.getId(),
                "MH12DM0001",
                area.getId(),
                staleSlot.getId()
        );
        verify(sessionRepo).findAllByFacilityIdAndStatusFetched(demoFacility.getId(), ParkingSessionStatus.ACTIVE);
    }
}
