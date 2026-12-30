# ParkAssist Backend

Spring Boot 4.1.1 modular monolith, Java 25 target, PostgreSQL, Spring Security, and JPA.

## Prerequisites

- Java 25 or newer
- PostgreSQL with a `parkassist` database
- Maven Wrapper (`mvnw.cmd` on Windows)

## Configuration

Set the database password and JWT key outside source control. The JWT key must be base64 that decodes to at least 32 bytes.

PowerShell example:

```powershell
$env:PARKASSIST_DB_URL = 'jdbc:postgresql://localhost:5432/parkassist'
$env:PARKASSIST_DB_USERNAME = 'postgres'
$env:PARKASSIST_DB_PASSWORD = '<database password>'
$env:PARKASSIST_JWT_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:PARKASSIST_CORS_ORIGINS = 'http://localhost:5173'
```

`PARKASSIST_DB_URL` defaults to the local `parkassist` database, the username defaults to `postgres`, and the development CORS origin defaults to `http://localhost:5173`. `PARKASSIST_DB_PASSWORD` and `PARKASSIST_JWT_SECRET` are required at runtime.

## Run and test

Prepare the separate `parkassist_test` database and set `PARKASSIST_TEST_DB_PASSWORD` before running tests. Start the app with the development profile only for local work.

```powershell
.\mvnw.cmd clean test
$env:SPRING_PROFILES_ACTIVE = 'dev'
.\mvnw.cmd spring-boot:run
```

Tests use `PARKASSIST_TEST_DB_URL`, which defaults to the separate local `parkassist_test` database, and `PARKASSIST_TEST_DB_USERNAME` (default `postgres`). `PARKASSIST_TEST_DB_PASSWORD` is required; do not copy `PARKASSIST_DB_PASSWORD` into it, and do not point test runs at production. No test database or credentials are provisioned by Maven. Startup uses Hibernate `ddl-auto=update`; it does not drop the database or schema.

The `dev` profile creates local development accounts at startup. Existing accounts are never modified. Do not activate this profile in production.

## Shared public demo

The `public-demo` profile provisions missing facility accounts when `PARKASSIST_DEMO_PASSWORD` contains at least eight characters. The [frontend](../frontend/README.md) offers three presets that go through the usual `POST /auth/login` endpoint when the visitor chooses **Sign In**.

| Account | Role |
|---|---|
| `demo_admin` | `ADMIN` |
| `demo_entry` | `STAFF_ENTRY` |
| `demo_exit` | `STAFF_EXIT` |

`PARKASSIST_DEMO_PASSWORD` seeds new accounts. The initializer skips existing usernames. Keep each existing password in sync with its corresponding frontend preset. Never reuse public passwords for private users.

### Access controls

- Enable `PARKASSIST_DEMO_PROTECT=true` or the `public-demo` profile for the shared-account credential and deactivation safeguards. A protected account gets a generic acknowledgement for a reset request, with no reset token. A blocked credential change can return `403 DEMO_ACCOUNT_PROTECTED`.
- Set `PARKASSIST_DEMO_LOGIN_ENABLED=false` and restart or redeploy the backend to **temporarily pause** shared demo access. While disabled, initial login, MFA completion, token issuance, refresh, protected API requests, and WebSocket handshakes/broadcasts for `demo_admin`, `demo_entry`, and `demo_exit` are rejected (`DEMO_LOGIN_DISABLED`). Existing sessions are not guaranteed to resume if re-enabled (tokens may expire or be cleared by client error handling); to permanently revoke access, deactivate the accounts and revoke their refresh tokens.
- Removing the profile leaves existing accounts in place. Hiding frontend buttons has no effect on API access.

### Login limits

These are application defaults. Test configuration can override them.

| Environment variable | Default | Effect |
|---|---|---|
| `PARKASSIST_DEMO_LOGIN_RATE_LIMIT` | 10 | Requests per minute per client across the three demo roles |
| `PARKASSIST_CLIENT_LOGIN_RATE_LIMIT` | 30 | Aggregate login requests per minute per client |
| `PARKASSIST_CAPTCHA_THRESHOLD` | 3 | Failures before a CAPTCHA is required |
| `PARKASSIST_CAPTCHA_EXPIRATION_MINUTES` | 5 | Lifetime of a single-use challenge in minutes |
| `PARKASSIST_LOCKOUT_THRESHOLD` | 5 | Failed attempts before a temporary lockout |
| `PARKASSIST_LOCKOUT_MINUTES` | 15 | Lockout duration in minutes |

Demo failure counters use the normalized username and client address. Ordinary accounts retain username-based failure counters. A client may share an address with other visitors. On HTTP 429, wait for `Retry-After` before retrying. The in-memory counters reset on restart and are local to each instance. The limiter defaults to 10,000 tracked keys per map. The separate JWT revocation map removes expired entries on a schedule and has no matching fixed count limit.

`ClientIpResolver` uses the servlet remote address. Verify the proxy configuration with distinct networks in staging. Only trust forwarding information from verified proxy hops.

### Demo session maintenance

With `public-demo` active, `PARKASSIST_DEMO_MAINTENANCE_ENABLED` defaults to `true`. When `PARKASSIST_DEMO_FACILITY_ID` (`app.demo-data.facility-id`) is set, maintenance targets that exact facility ID (never falling back if invalid or missing); otherwise it runs only when a single facility named **ParkAssist Demo Facility** (ignoring case) exists and its ownership by shared demo accounts is verified.

The default delay between runs is 30 minutes. The job closes active sessions older than `PARKASSIST_DEMO_STALE_SESSION_HOURS` (default 4), releasing physical slots or capacity-based occupancy. If at least 90% of unblocked physical slots are occupied or held, it closes only physical-slot sessions older than 15 minutes, oldest first, until physical occupancy reaches 75% or eligible sessions run out (capacity-only visits are not closed for physical-slot relief). This can close seeded examples (including the 27-hour and 4-hour mall examples) as well as visitor sessions.

For a presentation that relies on older tickets, review the [mall walkthrough](../Docs/demo-guide.md) before enabling cleanup. See the [deployment guide](../Docs/deployment-guide.md) for rollout checks.

### Health endpoints and startup

- `GET /health` returns `503 {"status":"STARTING"}` while startup runners execute, `503 {"status":"SHUTTING_DOWN"}` during graceful shutdown (`ContextClosedEvent`), `503 {"status":"DOWN"}` if the lightweight database probe (`SELECT 1`, 2s timeout, cached for 15s via `app.health.db-cache-ttl-ms`) fails, and `200 {"status":"UP"}` when ready. Render should use `/health` as its Health Check Path.
- `GET /health/live` returns `200 {"status":"UP"}` as soon as the web server is listening.
- `Dockerfile` extracts the Spring Boot JAR (`java -Djarmode=tools ... extract`) in the build stage and configures `JAVA_TOOL_OPTIONS` for a 512 MB RAM / 0.15 CPU container (`-XX:MaxRAMPercentage=55.0 -XX:InitialRAMPercentage=25.0 -XX:+UseSerialGC -XX:MaxMetaspaceSize=128m -XX:ReservedCodeCacheSize=48m -Xss256k`).
- `application-prod.properties` bounds Tomcat threads (`max=25`, `min-spare=4`), enables graceful shutdown (`server.shutdown=graceful`) and proxy forwarding (`server.forward-headers-strategy=native`), and tunes HikariCP (`connection-timeout=20000`, `max-lifetime=600000`, `keepalive-time=120000`, `leak-detection-threshold=30000`) for Neon PostgreSQL.
- `MallDemoInitializer` runs asynchronously in a bounded single-thread background executor (`app.demo-data.async=true`) after `PublicDemoInitializer` provisions the essential demo accounts, so demo data seeding does not block `/health` readiness. `DemoDataMaintenanceService` waits for an initial delay (`120s`) and skips any cycle while `MallDemoInitializer` is still running.

## Database migrations (automatic)

The SQL files in `src/main/resources/db/migration` (`V<version>__<name>.sql`) are applied automatically at startup, after Hibernate's `update` and before the web server accepts requests. Each one runs once, in its own transaction, under a PostgreSQL advisory lock so two instances cannot run them together. Applied versions and checksums are recorded in `parkassist_schema_history`. If a migration fails, its transaction rolls back and the backend refuses to start; nothing is half-applied.

The migrations only add tables, nullable columns, indexes and widened CHECK constraints, and backfill new columns. They never drop, truncate or delete rows, and never change passwords. Back up the database before upgrading anyway. Set `app.schema.migrations.enabled=false` only if your DBA applies the files by hand (they are idempotent and can be run with `psql -f`).

Because Hibernate `update` cannot widen existing enum CHECK constraints, the backend also widens them at startup when new values such as `BANK_TRANSFER` or `SUPER_ADMIN` are missing. This changes no data. Set `app.schema.sync-enum-checks=false` to disable it.

Optional: `PARKASSIST_DATA_KEY` (base64 of 32 random bytes) encrypts stored bank account numbers. Without it, a key is derived from `PARKASSIST_JWT_SECRET`, so set a dedicated data key **before** you ever rotate the JWT secret, or re-enter the bank account afterwards.

## Sample data for demonstrations

The opt-in `demo-data` profile adds about 90 days of realistic history (sessions, payments by method, a few verified bank transfers and admin override exits) plus vehicles currently parked and two transfers awaiting verification:

```powershell
$env:SPRING_PROFILES_ACTIVE = 'dev,demo-data'          # 'dev' also creates the demo accounts
$env:PARKASSIST_DEMO_FACILITY_ID = '<facility uuid>'   # required only if the database has more than one facility
.\mvnw.cmd spring-boot:run
```

It is additive and conservative. It reuses existing areas, pricing and features, and creates a sample layout only when the facility has none. Live vehicles only take slots that are currently free. Seeded tickets start with `DM-`, and a second run does nothing. It never writes payment/bank settings. Remove `demo-data` from the profiles afterwards. Optional: `PARKASSIST_DEMO_DAYS` (default 90) and `PARKASSIST_DEMO_TIMEZONE` (default `Asia/Kolkata`).

## Super Admin (platform administration)

A separate `SUPER_ADMIN` role manages all facilities from `/super-admin/login` (frontend). It is not tied to any facility and cannot sign in through the facility login; facility accounts cannot sign in through the Super Admin login.

The account is created **once** from environment variables at startup:

```powershell
$env:PARKASSIST_SUPER_ADMIN_USERNAME = 'platform.owner'
$env:PARKASSIST_SUPER_ADMIN_PASSWORD = '<12+ chars: upper, lower, digit, symbol>'
$env:PARKASSIST_SUPER_ADMIN_NAME     = 'Platform Owner'     # optional
```

On the first start with these set, the account is created, the time is stored in `platform_settings`, and the log says so without the password. Every later start does nothing (even if the variables change), so remove `PARKASSIST_SUPER_ADMIN_PASSWORD` from the environment afterwards. If the username is already taken by another account, or the password is too weak, nothing is created and the log explains why. Change the password later from the Super Admin "My account" page.

Existing data is preserved on upgrade: existing facilities get a code (`FAC-00001`, ...), status `ACTIVE` and source `LEGACY`, and each existing `ADMIN` keeps its login and password and is assigned to its existing facility.

Main API groups (all require `SUPER_ADMIN`): `/platform/overview`, `/platform/facilities`, `/platform/registrations`, `/platform/invitations`, `/platform/admins`, `/platform/analytics`, `/platform/audit-logs`, `/platform/settings`. Public, unauthenticated: `GET /public/facilities?q=` (active facilities with live free spaces). Facility administrators assigned to several facilities use `GET /auth/facilities` and `POST /auth/switch-facility`. See the platform administration notes in `Docs/super-admin.md`.

## Mall demo for presentations

The opt-in `mall-demo` profile prepares a local mall walkthrough. Verify the target in an isolated demo database. Set `PARKASSIST_DEMO_FACILITY_ID` explicitly for an existing facility. With no ID, the seeder can fall back to a facility belonging to `admin` or the only eligible facility. Available examples include

- the mall layout, pricing, features and payment methods;
- about 90 days of history, credited to the facility's own entry and exit staff;
- up to eight sample vehicles showing different exit scenarios, subject to space and session cleanup,
- other demo malls, registrations and invitation codes for the Super Admin screens.

Check the logs and current tickets after each run. Setup can update facility records and add platform examples. See the [mall presentation guide](../Docs/demo-guide.md).

```bat
set SPRING_PROFILES_ACTIVE=mall-demo
mvnw.cmd spring-boot:run
```

New demo accounts use the password configured through PARKASSIST_DEMO_PASSWORD. Set `PARKASSIST_DEMO_PLATFORM=false` to skip the extra malls in this profile. The standalone SQL seed has separate behaviour.

## First use

1. `POST /auth/onboarding` creates the first facility and its ADMIN user atomically.
2. `POST /auth/login` accepts `username` and `password`, returning an HS256 bearer token.
3. Send `Authorization: Bearer <token>` to protected endpoints.
4. `/auth/me` returns the authenticated user and facility identity.

Initial setup (`POST /auth/onboarding` without a code) is only possible while the database has no facility and no Super Admin. After that, self-registration needs an invitation code issued by the Super Admin; the registration waits in the Super Admin's queue (no facility or account exists until it is approved) unless the invitation was created as pre-approved. No shared default invitation code is accepted.

If existing facilities have no administrator, recovery can create one for an explicitly supplied existing `facilityId` without creating a facility:

1. Review and apply the admin-recovery migration above, back up the database, and confirm the exact facility ID to retain.
2. Set `PARKASSIST_ADMIN_RECOVERY_TOKEN` to a securely generated secret of at least 32 characters, then restart the backend. The token is not given a default value.
3. Submit one `POST /auth/admin-recovery` with `X-Admin-Recovery-Token` and JSON fields `facilityId`, `name`, `username`, and a password you choose.
4. After success, remove `PARKASSIST_ADMIN_RECOVERY_TOKEN` from the runtime environment and restart the backend. The database bootstrap state also rejects further recovery after an ADMIN exists.

The endpoint does not select a facility automatically. It uses the application's password encoder, sets MFA disabled until configured by the account owner, and writes a system-attributed audit event. Do not send the recovery token or password to logs or source control.

API docs are generated at `/v3/api-docs` and `/swagger-ui/index.html`. Endpoints are role-scoped; request DTOs do not accept facility IDs for operational access.

## Limitations

- Payment capture records a payment method and amount; no external payment gateway is integrated.
- The current reporting endpoints return facility-scoped MVP datasets without pagination.
- Login uses the existing unique `username` identity; legacy API examples that say `email` are not implemented as a separate identity field.
