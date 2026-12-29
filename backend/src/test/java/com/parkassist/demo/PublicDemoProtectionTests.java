package com.parkassist.demo;

import com.parkassist.auth.config.DemoAccountProtection;
import com.parkassist.common.exception.ForbiddenException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PublicDemoProtectionTests {

    @Test
    void protectsSharedDemoAccountsWhenPublicDemoProfileIsActive() {
        MockEnvironment env = new MockEnvironment().withProperty("spring.profiles.active", "prod,public-demo");
        env.setActiveProfiles("prod", "public-demo");
        DemoAccountProtection protection = new DemoAccountProtection(false, env);

        assertTrue(protection.isProtected("demo_admin"));
        assertTrue(protection.isProtected("demo_entry"));
        assertTrue(protection.isProtected("demo_exit"));
        assertFalse(protection.isProtected("custom_staff"));

        assertThrows(ForbiddenException.class, () -> protection.assertCanModifyCredentials("demo_admin"));
        assertThrows(ForbiddenException.class, () -> protection.assertCanDeactivate("demo_entry", false));
        assertDoesNotThrow(() -> protection.assertCanDeactivate("demo_entry", true));
        assertDoesNotThrow(() -> protection.assertCanModifyCredentials("custom_staff"));
        assertDoesNotThrow(() -> protection.assertDemoLoginEnabled("demo_admin"));

        DemoAccountProtection loginDisabled = new DemoAccountProtection(true, false, env);
        assertFalse(loginDisabled.isLoginEnabled());
        assertThrows(ForbiddenException.class, () -> loginDisabled.assertDemoLoginEnabled("demo_admin"));
        assertThrows(ForbiddenException.class, () -> loginDisabled.assertDemoLoginEnabled("DEMO_ENTRY"));
        assertDoesNotThrow(() -> loginDisabled.assertDemoLoginEnabled("custom_staff"));
    }

    @Test
    void allowsNormalOperationsWhenProtectionIsDisabled() {
        MockEnvironment env = new MockEnvironment();
        DemoAccountProtection protection = new DemoAccountProtection(false, env);

        assertFalse(protection.isProtected("demo_admin"));
        assertDoesNotThrow(() -> protection.assertCanModifyCredentials("demo_admin"));
        assertDoesNotThrow(() -> protection.assertCanDeactivate("demo_entry", false));
    }
}
