package com.parkassist.demo;

import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MallDemoInitializerTests {

    @Test
    void asyncRunCompletesWithoutBlockingAndShutsDownCleanly() throws Exception {
        MallDemoService mallDemo = mock(MallDemoService.class);
        DemoDataService history = mock(DemoDataService.class);
        CountDownLatch resolved = new CountDownLatch(1);
        when(mallDemo.resolveFacility(anyString())).thenAnswer(inv -> {
            resolved.countDown();
            return Optional.empty();
        });

        MallDemoInitializer initializer = new MallDemoInitializer(
                mallDemo, history, "", 90, "Asia/Kolkata", false, "", true);

        initializer.run(new DefaultApplicationArguments());
        assertTrue(resolved.await(3, TimeUnit.SECONDS));
        verify(mallDemo, times(1)).resolveFacility("");

        initializer.destroy();
    }

    @Test
    void handlesBackgroundFailureSafelyWithoutThrowing() {
        MallDemoService mallDemo = mock(MallDemoService.class);
        DemoDataService history = mock(DemoDataService.class);
        when(mallDemo.resolveFacility(anyString())).thenThrow(new RuntimeException("simulated db outage"));

        MallDemoInitializer initializer = new MallDemoInitializer(
                mallDemo, history, "", 90, "Asia/Kolkata", false, "", false);

        initializer.run(new DefaultApplicationArguments());
        assertFalse(initializer.isSeedingInProgress());
        initializer.destroy();
    }

    @Test
    void preventsConcurrentExecutionWhileSeedingIsInProgress() throws Exception {
        MallDemoService mallDemo = mock(MallDemoService.class);
        DemoDataService history = mock(DemoDataService.class);
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        UUID facilityId = UUID.randomUUID();

        when(mallDemo.resolveFacility(anyString())).thenAnswer(inv -> {
            entered.countDown();
            release.await(3, TimeUnit.SECONDS);
            return Optional.of(facilityId);
        });

        MallDemoInitializer initializer = new MallDemoInitializer(
                mallDemo, history, "", 90, "Asia/Kolkata", false, "", true);

        initializer.run(new DefaultApplicationArguments());
        assertTrue(entered.await(3, TimeUnit.SECONDS));
        assertTrue(initializer.isSeedingInProgress());

        // Second concurrent trigger should be skipped
        initializer.seedSafely();
        verify(mallDemo, times(1)).resolveFacility("");

        release.countDown();
        initializer.destroy();
    }
}
