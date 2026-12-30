package com.parkassist.common.config;

import com.parkassist.audit.entity.AuditActionType;
import com.parkassist.auth.entity.UserRole;
import com.parkassist.facility.entity.FacilityStatus;
import com.parkassist.facility.entity.FacilityType;
import com.parkassist.facility.entity.RegistrationSource;
import com.parkassist.parking.entity.FeatureCategory;
import com.parkassist.parking.entity.FeatureLocationStatus;
import com.parkassist.parking.entity.FeatureStatus;
import com.parkassist.payment.entity.PaymentMethod;
import com.parkassist.payment.entity.PaymentStatus;
import com.parkassist.platform.entity.AuditOutcome;
import com.parkassist.platform.entity.PlatformAuditAction;
import com.parkassist.platform.entity.RegistrationStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Applies the versioned SQL files in {@code classpath:db/migration} automatically and records each one in
 * {@code parkassist_schema_history}, so nobody has to run them by hand.
 *
 * <p>Runs after Hibernate has initialised (which, with {@code ddl-auto=update}, may already have created new
 * tables) and before the web server accepts requests. Every migration is idempotent and additive, runs in a
 * single transaction, and is recorded only on success. A PostgreSQL advisory lock serialises concurrent
 * instances. Startup fails if a migration fails, so the application never runs against a half-migrated schema.
 *
 * <p>Afterwards, enum CHECK constraints are widened to the current Java enum values (Hibernate cannot widen
 * them itself). That step never changes data.
 */
@Component
public class SchemaMigrationRunner implements SmartInitializingSingleton {
    private static final Logger log = LoggerFactory.getLogger(SchemaMigrationRunner.class);
    private static final Pattern FILE = Pattern.compile("^V([0-9_]+)__([A-Za-z0-9_]+)\\.sql$");
    private static final long LOCK_KEY = 7_270_201_205L;

    private static final List<EnumTarget> ENUM_TARGETS = List.of(
            new EnumTarget("users", "role", UserRole.class),
            new EnumTarget("invitations", "role", UserRole.class),
            new EnumTarget("payments", "payment_method", PaymentMethod.class),
            new EnumTarget("payments", "payment_status", PaymentStatus.class),
            new EnumTarget("audit_logs", "action_type", AuditActionType.class),
            new EnumTarget("facility_payment_methods", "payment_method", PaymentMethod.class),
            new EnumTarget("parking_features", "category", FeatureCategory.class),
            new EnumTarget("parking_features", "status", FeatureStatus.class),
            new EnumTarget("feature_locations", "status", FeatureLocationStatus.class),
            new EnumTarget("facilities", "facility_type", FacilityType.class),
            new EnumTarget("facilities", "status", FacilityStatus.class),
            new EnumTarget("facilities", "registration_source", RegistrationSource.class),
            new EnumTarget("facility_registration_requests", "status", RegistrationStatus.class),
            new EnumTarget("facility_registration_requests", "source", RegistrationSource.class),
            new EnumTarget("facility_registration_requests", "facility_type", FacilityType.class),
            new EnumTarget("platform_audit_logs", "action", PlatformAuditAction.class),
            new EnumTarget("platform_audit_logs", "outcome", AuditOutcome.class),
            new EnumTarget("platform_audit_logs", "actor_role", UserRole.class)
    );

    private final DataSource dataSource;
    private final boolean migrationsEnabled;
    private final boolean syncEnumChecks;

    public SchemaMigrationRunner(DataSource dataSource,
                                 @Value("${app.schema.migrations.enabled:true}") boolean migrationsEnabled,
                                 @Value("${app.schema.sync-enum-checks:true}") boolean syncEnumChecks) {
        this.dataSource = dataSource;
        this.migrationsEnabled = migrationsEnabled;
        this.syncEnumChecks = syncEnumChecks;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (!migrationsEnabled && !syncEnumChecks) return;
        long startNanos = System.nanoTime();
        try (Connection connection = dataSource.getConnection()) {
            connection.setAutoCommit(true);
            try (Statement statement = connection.createStatement()) {
                statement.execute("select pg_advisory_lock(" + LOCK_KEY + ")");
            }
            try {
                if (migrationsEnabled) migrate(connection);
                if (syncEnumChecks) syncEnumChecks(connection);
            } finally {
                connection.setAutoCommit(true);
                try (Statement statement = connection.createStatement()) {
                    statement.execute("select pg_advisory_unlock(" + LOCK_KEY + ")");
                }
            }
        } catch (SQLException | IOException exception) {
            throw new IllegalStateException("Database migration failed; the application was not started. " + exception.getMessage(), exception);
        }
        long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000L;
        log.info("SchemaMigrationRunner completed in {} ms", elapsedMs);
    }

    private void migrate(Connection connection) throws SQLException, IOException {
        try (Statement statement = connection.createStatement()) {
            statement.execute("""
                    create table if not exists parkassist_schema_history (
                        version     varchar(50) primary key,
                        description varchar(200) not null,
                        checksum    varchar(64) not null,
                        applied_at  timestamptz not null default now()
                    )""");
        }
        Map<String, String> applied = new HashMap<>();
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery("select version, checksum from parkassist_schema_history")) {
            while (rows.next()) applied.put(rows.getString(1), rows.getString(2));
        }
        Resource[] resources = new PathMatchingResourcePatternResolver().getResources("classpath*:db/migration/V*.sql");
        List<Resource> ordered = Arrays.stream(resources)
                .filter(resource -> resource.getFilename() != null && FILE.matcher(resource.getFilename()).matches())
                .sorted(Comparator.comparing(Resource::getFilename))
                .toList();
        for (Resource resource : ordered) {
            Matcher matcher = FILE.matcher(resource.getFilename());
            matcher.matches();
            String version = matcher.group(1);
            String description = matcher.group(2).replace('_', ' ');
            String sql = read(resource);
            String checksum = sha256(sql);
            if (applied.containsKey(version)) {
                if (!applied.get(version).equals(checksum)) {
                    log.warn("Migration {} changed after it was applied; it is not re-run.", version);
                }
                continue;
            }
            connection.setAutoCommit(false);
            try (Statement statement = connection.createStatement()) {
                statement.execute(sql);
                try (PreparedStatement insert = connection.prepareStatement(
                        "insert into parkassist_schema_history (version, description, checksum) values (?, ?, ?)")) {
                    insert.setString(1, version);
                    insert.setString(2, description);
                    insert.setString(3, checksum);
                    insert.executeUpdate();
                }
                connection.commit();
                log.info("Applied database migration {} ({})", version, description);
            } catch (SQLException exception) {
                connection.rollback();
                throw new SQLException("Migration " + resource.getFilename() + " failed and was rolled back: " + exception.getMessage(), exception);
            } finally {
                connection.setAutoCommit(true);
            }
        }
    }

    private void syncEnumChecks(Connection connection) throws SQLException {
        // Fetch existing columns and check constraints in two bulk queries instead of 2*N round-trips.
        java.util.Set<String> existingColumns = new java.util.HashSet<>();
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery("""
                     select table_name, column_name from information_schema.columns
                     where table_schema = current_schema()""")) {
            while (rows.next()) {
                existingColumns.add(rows.getString(1) + "." + rows.getString(2));
            }
        }
        Map<String, String> existingConstraints = new HashMap<>();
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery("""
                     select t.relname, c.conname, pg_get_constraintdef(c.oid) from pg_constraint c
                     join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
                     where n.nspname = current_schema() and c.contype = 'c'""")) {
            while (rows.next()) {
                existingConstraints.put(rows.getString(1) + "." + rows.getString(2), rows.getString(3));
            }
        }
        for (EnumTarget target : ENUM_TARGETS) {
            if (!existingColumns.contains(target.table + "." + target.column)) {
                continue;
            }
            try {
                syncEnum(connection, target, existingConstraints.get(target.table + "." + target.table + "_" + target.column + "_check"));
            } catch (SQLException exception) {
                log.warn("Could not widen check constraint for {}.{}: {}", target.table, target.column, exception.getMessage());
            }
        }
    }

    private void syncEnum(Connection connection, EnumTarget target, String existingDefinition) throws SQLException {
        String name = target.table + "_" + target.column + "_check";
        List<String> values = Arrays.stream(target.type.getEnumConstants()).map(Enum::name).toList();
        if (existingDefinition != null && values.stream().allMatch(value -> existingDefinition.contains("'" + value + "'"))) return;
        String allowed = values.stream().map(value -> "'" + value + "'").collect(Collectors.joining(", "));
        try (Statement statement = connection.createStatement()) {
            statement.execute("alter table " + target.table + " drop constraint if exists " + name);
            statement.execute("alter table " + target.table + " add constraint " + name
                    + " check (" + target.column + " is null or " + target.column + " in (" + allowed + "))");
        }
        log.info("Widened check constraint {} to {}", name, values);
    }

    private static String read(Resource resource) throws IOException {
        try (InputStream input = resource.getInputStream()) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private record EnumTarget(String table, String column, Class<? extends Enum<?>> type) {
    }
}
