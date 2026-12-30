package com.parkassist.parking.entity;

import com.parkassist.auth.entity.User;
import com.parkassist.facility.entity.Facility;
import com.parkassist.ticket.entity.Ticket;
import jakarta.persistence.Column;
import org.hibernate.annotations.CreationTimestamp;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ParkingSessionTests {

    @Test
    void onPrePersistSetsServerTimestampWhenUnsetAndPreservesHistoricalTimestamp() {
        Facility facility = mock(Facility.class);
        Ticket ticket = mock(Ticket.class);
        Vehicle vehicle = mock(Vehicle.class);
        ParkingArea area = mock(ParkingArea.class);
        when(area.getAreaType()).thenReturn(ParkingAreaType.CAPACITY_BASED);
        User staff = mock(User.class);

        ParkingSession liveSession = new ParkingSession(facility, ticket, vehicle, area, null, staff);
        assertNull(liveSession.getEntryTime());
        liveSession.onPrePersist();
        assertNotNull(liveSession.getEntryTime());

        Instant historical = Instant.parse("2026-10-01T10:15:30Z");
        ParkingSession historicalSession = new ParkingSession(facility, ticket, vehicle, area, null, staff);
        historicalSession.setEntryTime(historical);
        historicalSession.onPrePersist();
        assertEquals(historical, historicalSession.getEntryTime());
    }

    @Test
    void entryTimeColumnIsNonUpdatableAndDoesNotUseCreationTimestamp() throws NoSuchFieldException {
        Field field = ParkingSession.class.getDeclaredField("entryTime");
        assertNull(field.getAnnotation(CreationTimestamp.class));
        Column column = field.getAnnotation(Column.class);
        assertNotNull(column);
        assertFalse(column.nullable());
        assertFalse(column.updatable());
    }
}
