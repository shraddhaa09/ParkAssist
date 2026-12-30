package com.parkassist.common.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HealthControllerTests {

    @Test
    void lifecycleTransitionsFromStartingToReadyToShuttingDown() {
        HealthController controller = new HealthController();
        assertFalse(controller.isReady());
        assertFalse(controller.isShuttingDown());

        var starting = controller.health();
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, starting.getStatusCode());
        assertEquals("STARTING", starting.getBody().get("status"));
        assertEquals("UP", controller.live().get("status"));

        controller.onApplicationReady();
        assertTrue(controller.isReady());
        var ready = controller.health();
        assertEquals(HttpStatus.OK, ready.getStatusCode());
        assertEquals("UP", ready.getBody().get("status"));

        controller.onContextClosed();
        assertFalse(controller.isReady());
        assertTrue(controller.isShuttingDown());
        var shuttingDown = controller.health();
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, shuttingDown.getStatusCode());
        assertEquals("SHUTTING_DOWN", shuttingDown.getBody().get("status"));
    }

    @Test
    void databaseProbeCachesHealthyResultAndReportsDownOnFailure() throws Exception {
        DataSource dataSource = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        Statement statement = mock(Statement.class);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.createStatement()).thenReturn(statement);
        when(statement.execute("SELECT 1")).thenReturn(true);

        @SuppressWarnings("unchecked")
        ObjectProvider<DataSource> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(dataSource);

        HealthController controller = new HealthController(provider, 60_000L);
        controller.onApplicationReady();

        assertEquals(HttpStatus.OK, controller.health().getStatusCode());
        assertEquals(HttpStatus.OK, controller.health().getStatusCode());
        verify(dataSource, times(1)).getConnection();

        // With TTL=0, failure is observed immediately and exposes no sensitive details
        HealthController uncached = new HealthController(provider, 0L);
        uncached.onApplicationReady();
        when(dataSource.getConnection()).thenThrow(new SQLException("connection refused", "08001"));

        var down = uncached.health();
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, down.getStatusCode());
        assertEquals("DOWN", down.getBody().get("status"));
        assertEquals(1, down.getBody().size());
    }
}
