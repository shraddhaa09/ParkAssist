# ParkAssist — Security & Reliability Audit Report (Phase 2)

**Audit Date:** 2026-12-25  
**Scope:** Local backend (Java 25, Spring Boot 4.1.1, Spring Security, JPA, PostgreSQL), frontend (React 19, TypeScript, Vite 8, Tailwind CSS), Git tracking/history, and local PostgreSQL backup/recovery. No changes were pushed to GitHub, deployed to Render/Netlify, or executed against production Neon.

---

## 1. Architecture & Security Baseline

- **Existing Behavior:** Modular monolith with stateless HS256 JWT access tokens (`PT15M`), rotating refresh tokens (`P7D` facility, `PT12H` Super Admin), per-request database verification in `FacilityAccessService.verifyRequest(Jwt)`, and `GlobalExceptionHandler` normalizing errors without leaking stack traces.
- **Issue Found:** None in core architecture.
- **Fix Applied:** None required.
- **Test Result:** `BackendApplicationTests` & `GlobalExceptionHandlerTests` pass (`96/96` total backend tests).
- **Remaining Manual Action:** None.

---

## 2. Facility Data Isolation

- **Existing Behavior:** All operational controllers (`ParkingAdminController`, `StaffController`, `EntryController`, `ExitController`, `TicketController`, `PaymentController`, `PaymentSettingsController`, `ReportController`, `AvailabilityController`) derive `facilityId` from the verified JWT (`AuthenticatedUser.from(jwt).facilityId()`). Multi-facility Admins switch facilities via `POST /auth/switch-facility` backed by `facility_admin_assignments`.
- **Issue Found:** `WebSocketConfig.TokenHandshakeInterceptor` decoded the JWT and read `facilityId`, but did **not** invoke `FacilityAccessService.verifyRequest(Jwt)` during handshake—meaning a deactivated user or suspended facility could open a WebSocket connection until the 15-minute access token expired.
- **Fixes Applied:**
  - Updated [WebSocketConfig.java](file:///c:/sem5/wt/ParkAssist/backend/src/main/java/com/parkassist/realtime/config/WebSocketConfig.java) to inject `FacilityAccessService`, call `facilityAccessService.verifyRequest(jwt)` in `beforeHandshake`, and store `JWT_ATTRIBUTE` on the session.
  - Updated [LiveAvailabilityWebSocketHandler.java](file:///c:/sem5/wt/ParkAssist/backend/src/main/java/com/parkassist/realtime/handler/LiveAvailabilityWebSocketHandler.java) to re-verify `TokenRevocationService`, token expiry, and `FacilityAccessService.verifyRequest(jwt)` before delivering any `LiveEvent` to an already-connected socket, closing revoked/suspended sessions with `CloseStatus.POLICY_VIOLATION` (`1008`).
- **Test Result:** Verified via `ScenarioVerificationIntegrationTests.testScenario8_FacilityDataIsolation`, `SuperAdminPlatformIntegrationTests`, `SecurityAuditIntegrationTests.crossFacilityIsolationCoversStaffTicketsPaymentsAndReports`, and `WebSocketSecurityIntegrationTests` (`2/2` pass: handshake rejected for inactive user and suspended facility, and already-connected sockets stop receiving broadcasts and close with `1008` upon user deactivation or facility suspension).
- **Remaining Manual Action:** None.

---

## 3. Role Permissions

- **Existing Behavior:** Method-level `@PreAuthorize` guards enforce `SUPER_ADMIN` (`/platform/**`), `ADMIN` (facility config, staff, pricing, payment settings, reports, override-exit), `STAFF_ENTRY` (vehicles, recommend, assign, sessions), and `STAFF_EXIT` (ticket lookup, exit). `FacilityAccessService` blocks suspended facilities and inactive users on every HTTP request.
- **Issue Found:** None beyond the WebSocket handshake gap noted in Section 2.
- **Fix Applied:** See Section 2 (`WebSocketConfig`).
- **Test Result:** Verified via `ScenarioVerificationIntegrationTests.testScenario7_RoleBasedAuthorizationEnforcement`, `SuperAdminPlatformIntegrationTests.suspendingFacilityAndDeactivatingAdminBlockAccess`, and `SecurityAuditIntegrationTests.tamperedJwtLogoutRevocationAndSuspendedFacilityAreBlocked`.
- **Remaining Manual Action:** None.

---

## 4. Authentication & JWT Lifecycle

- **Existing Behavior:** `AuthenticationService` separates `/auth/login` (facility roles) and `/auth/super-admin/login` (`SUPER_ADMIN`), enforces `LoginRateLimiterService` (lockout + math CAPTCHA), and issues HS256 JWTs (`PT15M`) + SHA-256-hashed rotating refresh tokens. `logout` and `changePassword` revoke the current `jti` via `TokenRevocationService` and revoke all refresh tokens.
- **Issue Found:** None in token validation or rotation.
  - **JWT Revocation Limitations (Restarts & Multi-Instance):** `TokenRevocationService` stores revoked `jti` values in an in-memory `ConcurrentHashMap`. On a Render container restart (including free-tier sleep/wake) or across multiple backend instances, in-memory `jti` revocations are lost—meaning a logged-out access token could remain valid until its 15-minute `exp` expires unless backed by a shared store (PostgreSQL/Redis). Note that `RefreshToken` revocation *is* persisted in PostgreSQL, and `FacilityAccessService.verifyRequest` still immediately blocks deactivated users, role changes, and suspended facilities via PostgreSQL on every HTTP request and WebSocket broadcast.
- **Fix Applied:** Documented limitation; no shared Redis/DB `jti` table added for single-instance Render Free deployment.
- **Test Result:** Verified via `AuthenticationWorkflowTests` (12/12 pass) and `SecurityAuditIntegrationTests.tamperedJwtLogoutRevocationAndSuspendedFacilityAreBlocked` (tampered JWT `401`, logout revokes access + refresh token).
- **Remaining Manual Action:** Ensure `PARKASSIST_JWT_SECRET` in Render is a strong, unique 32+ byte base64 secret.

---

## 5. Password Recovery & Demo Account Protection

- **Existing Behavior:** `PasswordResetService` generates 32-byte random tokens stored as SHA-256 hashes with 15-minute expiry, marks tokens used on confirm, and revokes all refresh tokens. `AuthController` suppresses `resetToken` in `prod`. `DemoAccountProtection` blocks `changePassword`, `toggleMfa`, and staff deactivation for `demo_admin`, `demo_entry`, `demo_exit`.
- **Issues Found:**
  1. **Account Enumeration:** `PasswordResetService.requestReset` threw `ResourceNotFoundException` (`404`) for unknown/inactive usernames, leaking valid usernames.
  2. **Missing Demo Protection on Reset:** `PasswordResetService` did not check `DemoAccountProtection`, allowing reset requests/confirmations against `demo_admin`, `demo_entry`, `demo_exit`.
  3. **No Reset Rate Limiting:** `POST /auth/password-reset/request` had no per-username rate limit.
- **Fixes Applied:**
  - Updated [PasswordResetService.java](file:///c:/sem5/wt/ParkAssist/backend/src/main/java/com/parkassist/auth/service/PasswordResetService.java) to return `null` (silent `200 OK`) for unknown, inactive, **and protected demo** usernames so `POST /auth/password-reset/request` never reveals whether a username exists; kept `DemoAccountProtection.assertCanModifyCredentials` in `confirmReset`; added a 5-requests / 15-minutes per-username rate limit with scheduled cleanup (`@Scheduled(fixedRate = 300_000)`) and a `10,000`-key cap to prevent unbounded memory growth.
  - Updated [LoginRateLimiterService.java](file:///c:/sem5/wt/ParkAssist/backend/src/main/java/com/parkassist/auth/service/LoginRateLimiterService.java) to use `SecureRandom` for CAPTCHA generation, add `@Scheduled(fixedRate = 300_000)` cleanup for expired CAPTCHAs and stale attempt records, and cap `attempts` and `activeCaptchas` at `10,000` keys.
  - Updated [AuthController.java](file:///c:/sem5/wt/ParkAssist/backend/src/main/java/com/parkassist/auth/controller/AuthController.java) to always return the generic acceptance message when `resetToken == null`.
- **Test Result:** Verified via `PasswordResetTokenExposureTests` (3/3), `AuthenticationWorkflowTests.passwordResetWorkflow`, `PublicDemoProtectionTests` (2/2), and `SecurityAuditIntegrationTests.passwordResetPreventsEnumerationEnforcesExpiryReuseAndRateLimits` (all pass).
- **Remaining Manual Action:** Confirm `PARKASSIST_DEMO_PROTECT=true` and `SPRING_PROFILES_ACTIVE=prod,public-demo,mall-demo` (with `PARKASSIST_DEMO_PLATFORM=false`) are set in Render.

---

## 6. Parking Allocation Concurrency

- **Existing Behavior:** `AssignmentService.assign` acquires pessimistic write locks (`SELECT ... FOR UPDATE` via `findByIdAndFacilityIdForUpdate`) on `ParkingArea` and `ParkingSlot`, expires stale holds atomically, and prevents capacity overflow.
- **Issue Found:** None.
- **Fix Applied:** None required.
- **Test Result:** Verified via `AssignmentConcurrencyTests` (3/3 pass, including multi-threaded `simultaneousRequestsForOneSlotOnlyCreateOneHold`) and `OptimalAllocationIntegrationTests` (5/5 pass).
- **Remaining Manual Action:** None.

---

## 7. Payments & Exit Security

- **Existing Behavior:** `PaymentService` calculates charges server-side (`SessionChargeService`), validates enabled facility payment methods, requires unique UTR references for `BANK_TRANSFER` (`PENDING` until verified by `ADMIN` or `STAFF_EXIT`), and encrypts stored bank account numbers with AES-256-GCM (`SensitiveDataCipher`). `ExitService.overrideExit` is `@PreAuthorize("hasRole('ADMIN')")` and records `EXIT_OVERRIDE` audit logs.
- **Issue Found:** None.
- **Fix Applied:** None required.
- **Test Result:** Verified via `EnhancementsIntegrationTests` (10/10 pass), `PayAtEntryWorkflowIntegrationTests` (3/3 pass), and `SecurityAuditIntegrationTests` (cross-facility `override-exit` returns `404`).
- **Remaining Manual Action:** Set a dedicated 32-byte base64 `PARKASSIST_DATA_KEY` in Render so bank encryption is decoupled from `PARKASSIST_JWT_SECRET`.

---

## 8. Secret Review (Tracked Files & Git History)

- **Existing Behavior:** Production secrets are environment-backed (`PARKASSIST_DB_PASSWORD`, `PARKASSIST_JWT_SECRET`, `PARKASSIST_DATA_KEY`, `PARKASSIST_DEMO_PASSWORD`).
- **Issues Found (No Secret Values Printed):**
  1. `creditionals.txt` (committed in `7d49292`, tracked in HEAD prior to this audit): contained plaintext **Super Admin**, **Facility Admin**, and **Staff** credentials.
  2. `backups/parkassist_before_admin_recovery.dump` & `backups/backup_contents.txt` (committed in `ff2c4c6`, removed from HEAD in `d6a6025`, **still in Git history**): full `pg_dump` containing `users` bcrypt password hashes, `refresh_tokens` SHA-256 hashes, `password_reset_tokens` SHA-256 hashes, and `invitations`.
  3. `backend.zip` (committed in `78da1b5`, removed from HEAD in `4391ca3`, **still in Git history**): archive containing `application.properties` (env-backed placeholders) and `application-test.properties` (local test-only JWT secret).
- **Fixes Applied:** Removed `creditionals.txt` from the working tree and index (`git rm -f creditionals.txt`), verified `git ls-files creditionals.txt backend.zip backups/` returns empty, and added root [.gitignore](file:///c:/sem5/wt/ParkAssist/.gitignore) ignoring `creditionals.txt`, `*.dump`, and `.env*`. Git history was **not** rewritten.
- **Git History Cleanup Plan (Manual, With Backup):**
  1. **Rotate all exposed credentials first** (Super Admin, Admin, Staff passwords, and `PARKASSIST_JWT_SECRET` / `PARKASSIST_DATA_KEY` if ever used with the old dump).
  2. **Create a full mirror backup** outside the repo before rewriting history:
     ```powershell
     git clone --mirror https://github.com/<owner>/<repo>.git parkassist-backup.git
     ```
  3. **Purge sensitive paths from all commits** using `git-filter-repo` on a fresh clone:
     ```powershell
     git filter-repo --invert-paths `
       --path creditionals.txt `
       --path backend.zip `
       --path backups/parkassist_before_admin_recovery.dump `
       --path backups/backup_contents.txt
     ```
  4. **Verify** with `git log --all --stat -- creditionals.txt backend.zip backups/` (must return empty), then **coordinate force-push** (`git push --force --all && git push --force --tags`) and ask collaborators to re-clone.

---

## 9. Backup and Recovery Procedure (Neon / PostgreSQL)

- **Backup Command (Neon):**
  ```powershell
  pg_dump "postgresql://<user>:<password>@<neon-host>/<db>?sslmode=require" -Fc -f parkassist_backup.dump
  ```
- **Recovery Command (Fresh Target DB):**
  ```powershell
  pg_restore --no-owner --no-privileges -d "postgresql://<user>:<password>@<target-host>/<target-db>?sslmode=require" parkassist_backup.dump
  ```
- **Local Verification Result:** Tested `pg_dump.exe` (PostgreSQL 18) on local `parkassist_test` → `pg_restore.exe` into isolated scratch DB `parkassist_backup_verify` → verified **32 public tables** restored → dropped `parkassist_backup_verify` and deleted scratch dump. Production Neon was **not** touched.

---

## 10. Verification Summary

| Check | Result | Notes |
| :--- | :--- | :--- |
| Backend Maven Suite (`.\mvnw.cmd test` with `PARKASSIST_TEST_DB_PASSWORD`) | **PASSED (98/98)** | 22 test classes, 0 failures, 0 errors, 0 skipped in `58.67s` against local `parkassist_test` (includes `WebSocketSecurityIntegrationTests` 2/2 and `SecurityAuditIntegrationTests` 3/3). |
| Frontend Build (`npm run build`) | **PASSED** | `tsc -b && vite build` completed in `1.23s`. |
| Frontend Lint (`npm run lint`) | **PASSED (0 errors, 44 warnings)** | Pre-existing React compiler/hooks warnings in `oxlint`. |
| Local PG Backup/Restore (`pg_dump` + `pg_restore`) | **PASSED** | 32 tables restored cleanly to isolated local DB, then cleaned up. |
| Docker Build (`docker build`) | **NOT VERIFIED** | Docker Desktop daemon was not running in this session (`docker info` failed). |
| Live Render / Netlify / Neon | **NOT VERIFIED** | Local-only phase; no remote deploy or Neon changes performed. |

---

## Checklist

- **Completed:** Facility isolation & RBAC audit, WebSocket handshake + live broadcast revocation fix + `WebSocketSecurityIntegrationTests`, password reset anti-enumeration (including protected demo accounts) + rate limiting + bounded memory cleanup in `LoginRateLimiterService` & `PasswordResetService`, `SecurityAuditIntegrationTests`, `creditionals.txt` removal + `.gitignore` + Git history cleanup plan, local `pg_dump`/`pg_restore` verified, `98/98` backend tests & frontend build/lint verified.
- **Failed:** None.
- **Not verified:** Docker image build (Docker daemon not running), live Render/Netlify/Neon runtime behavior.
- **Manual actions required:**
  1. Rotate any credentials that appeared in `creditionals.txt` or `backups/parkassist_before_admin_recovery.dump` (if previously pushed to a public remote).
  2. Review `git status` / `git diff`, then commit and push to GitHub when ready.
  3. Confirm Render environment variables (`PARKASSIST_DEMO_PLATFORM=false`, `PARKASSIST_DEMO_PROTECT=true`, `PARKASSIST_JWT_SECRET`, `PARKASSIST_DATA_KEY`, `PARKASSIST_DEMO_PASSWORD`).
