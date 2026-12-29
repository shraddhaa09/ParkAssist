package com.parkassist.auth.config;

import com.parkassist.common.exception.ForbiddenException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Set;

/**
 * Prevents public demo visitors from changing passwords, enabling MFA, or deactivating the shared demo accounts,
 * and provides a server-side kill switch ({@code app.demo-mode.login-enabled}) to revoke public demo access.
 * Account protection is active when {@code app.demo-mode.protect-accounts=true} or the {@code public-demo} profile is enabled.
 */
@Component
public class DemoAccountProtection {

    public static final Set<String> PROTECTED_USERNAMES = Set.of("demo_admin", "demo_entry", "demo_exit");

    private final boolean enabled;
    private final boolean loginEnabled;

    public DemoAccountProtection(boolean protectAccounts, Environment environment) {
        this(protectAccounts, true, environment);
    }

    @Autowired
    public DemoAccountProtection(
            @Value("${app.demo-mode.protect-accounts:false}") boolean protectAccounts,
            @Value("${app.demo-mode.login-enabled:true}") boolean loginEnabled,
            Environment environment) {
        this.enabled = protectAccounts || environment.acceptsProfiles(Profiles.of("public-demo"));
        this.loginEnabled = loginEnabled;
    }

    /** Returns true if the username is one of the shared public demo accounts, regardless of protection mode. */
    public static boolean isSharedDemoUsername(String username) {
        return username != null && PROTECTED_USERNAMES.contains(username.trim().toLowerCase(Locale.ROOT));
    }

    public boolean isLoginEnabled() {
        return loginEnabled;
    }

    public void assertDemoLoginEnabled(String username) {
        if (!loginEnabled && isSharedDemoUsername(username)) {
            throw new ForbiddenException("DEMO_LOGIN_DISABLED",
                    "Public demo access is currently disabled.");
        }
    }

    public boolean isProtected(String username) {
        return enabled && isSharedDemoUsername(username);
    }

    public void assertCanModifyCredentials(String username) {
        if (isProtected(username)) {
            throw new ForbiddenException("DEMO_ACCOUNT_PROTECTED",
                    "Credential and MFA changes are disabled for shared public demo accounts.");
        }
    }

    public void assertCanDeactivate(String username, boolean active) {
        if (!active && isProtected(username)) {
            throw new ForbiddenException("DEMO_ACCOUNT_PROTECTED",
                    "Shared public demo staff accounts cannot be deactivated.");
        }
    }
}
