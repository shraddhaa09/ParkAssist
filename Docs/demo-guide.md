# Faculty demo guide: ParkAssist mall parking

This guide fills **ParkAssist Demo Facility** with realistic shopping-mall data and walks through every feature, role by role.

## 1. Load the demo data (once, on your computer)

**Option A: SQL script (no code changes needed).** Run `database/mall-demo-data.sql` with psql:

```bat
psql -U postgres -d parkassist -f database\mall-demo-data.sql
```

It adds the same data, except that bank transfer is not switched on, because the app encrypts the account number. Enable it once in Admin → Payments.

**Option B: backend profile**, described below.

Back up the database first. This is optional but recommended:

```bat
pg_dump -U postgres -d parkassist -f parkassist-before-demo.sql
```

Start the backend once with the `mall-demo` profile. Use the same values you normally use for the password and secret.

```bat
cd backend
set PARKASSIST_DB_PASSWORD=your-db-password
set PARKASSIST_JWT_SECRET=your-existing-jwt-secret
set SPRING_PROFILES_ACTIVE=mall-demo
mvnw.cmd spring-boot:run
```

The first run takes a minute or two. The console ends with `Mall demo ready`. From then on the backend runs normally.

- **Running it again is safe.** Each later run (for example on the morning of the demo) only:
  - adds today's activity if there is little of it;
  - parks again any demo vehicle you already let out.
- **To start the backend without the demo step,** run `set SPRING_PROFILES_ACTIVE=` first.

### What it adds, and what it never touches

- **Never changed:**
  - accounts and passwords: `admin`, `roshani1010`, `manas1010`;
  - the facility name;
  - existing areas, slots, prices, records and bank details.
- **Facility profile:**
  - type set to **Mall**;
  - city, contact details and opening hours filled in only where they were empty.
- **Layout:** two basements, a ground-floor two-wheeler area and a loading dock.
  - If the facility already has areas, only **EV Charging Zone** and **Premium Valet** are added.
- **Pricing:**
  - hourly rates per vehicle type, plus EV rates;
  - an EV-zone rate;
  - Premium Valet at **₹200 flat, paid at entry**;
  - Basement B2 uses **slab pricing**.
- **Features with locations:**
  - EV chargers (one in use, one out of service), accessible bays, covered parking, CCTV;
  - mall lifts, restrooms, car wash and valet service.
- **Blocked bays:** 2 bays blocked with reasons, and one bay that was blocked and reopened (for status history).
- **Payment methods:**
  - cash, card and UPI (`parkassistmall@okhdfcbank`);
  - bank transfer, with a demo account ending **6789** (your own bank details are kept if you already entered them).
- **History:**
  - about 90 days of visits, every entry by **roshani1010** and every exit by **manas1010**;
  - payments of every type, verified transfers, and a few exits authorised by the admin with the fee waived.
- **Audit trail:** recent entries, exits, verifications, overrides, bay blocks and payment-settings changes.
- **Super Admin data:**
  - three more demo malls: Riverside, Skyline Plaza, and Lakeview (suspended);
  - registration requests and invitation codes;
  - `admin` also manages **Skyline Plaza Mall Parking**, so the facility switcher appears.

New demo accounts use the password **`the configured demo password`**. To change it, set `PARKASSIST_DEMO_PASSWORD` before the first run.

## 2. Demo vehicles parked right now

Use these registration numbers at the exit desk. Typing them with spaces or hyphens also works.

| Plate | Where | What it shows |
|---|---|---|
| `MH12DE1001` | Basement B1 | Normal exit: fee from parked time, pay by UPI/cash/card, bay released |
| `MH12EV1002` | EV Charging Zone | Electric vehicle with EV pricing |
| `MH12VP1003` | Premium Valet | Paid ₹200 at entry; exit shows it already paid |
| `MH12LS1004` | Basement B2 | Parked overnight (27 h): slab pricing, then **admin override exit** |
| `MH14TW1005` | Ground · Two-Wheelers | Capacity-based area (no bay number) |
| `MH12BT1006` | Basement B1 | Bank transfer **DMUTR600601** waiting: **verify** it, then exit |
| `MH12BT1007` | Basement B1 | Bank transfer **DMUTR600702** waiting: **reject** it ("No matching credit") |
| `MH04CV1008` | Loading Dock | Commercial vehicle pricing |

## 3. Suggested demo script (about 15 minutes)

**Before you start:** show the language switcher (EN / हिं / म) at the top of any page. Switching it changes every page.

### Entry desk: sign in as `roshani1010`

1. **Issue a ticket.** Enter a new plate, e.g. `MH12AB4321`, choose a four-wheeler and press issue. The system picks the best bay and stamps the entry time.
2. **Validation.** Try an invalid plate such as `12`, or leave it empty, to show the clear error messages.
3. **Feature-based allocation.** Request a feature (EV charging or accessible parking): the bay changes, and the directions to the feature are shown.
4. **Prepaid valet.** Choose **Premium Valet**: the ₹200 entry fee is collected at entry.
5. **Duplicate prevention.** Try to issue a ticket for `MH12DE1001`: it is refused because that car is already parked.

### Exit desk: sign in as `manas1010`

1. **Normal exit.** Look up `MH12DE1001`: the duration and fee are calculated. Take UPI and complete the exit.
2. **Verify a transfer.** Open *Transfers to verify*. Verify `DMUTR600601` (MH12BT1006), then exit that car.
3. **Reject a transfer.** Reject `DMUTR600702` (MH12BT1007) with a reason. The customer must pay another way.
4. **Lost ticket.** Search by plate, e.g. `mh 12 vp 1003`: it shows the ₹200 already paid.

### Facility admin: sign in as `admin`

1. **Reports & analytics.**
   - Change the period (7/30/90 days).
   - Show revenue, peak hours, the weekday heatmap, payment mix and area performance.
   - Export CSV.
2. **Override exit.** On the Exit console tab, look up `MH12LS1004` and **authorise the exit** with a reason. The waived amount is recorded.
3. **Parking areas.**
   - Show occupancy per area.
   - In Basement B2, open a blocked bay to show its reason and status history.
   - Block or reopen a bay.
4. **Parking features.** Show the chargers with connector and power, and a charger that is out of service.
5. **Pricing rules.** Show the hourly, EV, slab (B2) and flat pay-at-entry (valet) rules.
6. **Payments.** Show payment-method settings; the bank account number is masked.
7. **Staff.** Show the staff accounts (create one to show the form validation).
8. **Audit logs.** Every action is listed with who did it and when.
9. **Facility switcher.** Use it in the header to move to **Skyline Plaza Mall Parking**.

### Super Admin: `/super-admin/login`

1. **Overview.** KPIs across all malls; one mall is suspended and approvals are pending.
2. **Facilities.**
   - Filter by status or city.
   - Open a facility to see its areas, staff, pricing, payments and activity.
   - Suspend and reactivate a facility (a reason is required).
3. **Registrations.**
   - **Approve "Orchid Mall Parking"**, then sign in on the normal login page as `orchid.admin` / `the configured demo password` to show the new mall works.
   - Reject "Harbour Point Mall Parking" with a reason.
4. **Invitations.** Show active, used, expired and revoked codes. For a live registration, open the facility login page → *Onboard facility* and register with code **`PA-DEMO-GALAXY`**. The new request appears in Registrations.
5. **Facility admins.** Assign facilities, and activate or deactivate an admin.
6. **Analytics.** Compare malls; export CSV.
7. **Audit log.** Platform actions; entries cannot be edited or deleted.

### Public

Open `/find-parking` to show live free spaces at the active malls. A suspended mall does not appear.

## 4. Demo accounts created

| Username | Role | Password |
|---|---|---|
| `riverside.admin` | Admin, Riverside Mall Parking | `the configured demo password` |
| `skyline.admin` | Admin, Skyline Plaza Mall Parking | `the configured demo password` |
| `lakeview.admin` | Admin, Lakeview Mall Parking (suspended: sign-in is refused, by design) | `the configured demo password` |
| `orchid.admin`, `harbour.admin` | Created when you approve their registration | `the configured demo password` |

Your own accounts (`admin`, `roshani1010`, `manas1010` and the Super Admin) keep their existing passwords.

---

## 5. Public Demo Autofill & Security

### Purpose & Supported Roles
The login page provides an **Explore ParkAssist** section below the **Sign In** button so visitors, recruiters, and evaluators can autofill credentials for the shared public demo facility without creating an account:

| Button | Username | Role |
|---|---|---|
| **Admin** | `demo_admin` | `ADMIN` |
| **Entry Staff** | `demo_entry` | `STAFF_ENTRY` |
| **Exit Staff** | `demo_exit` | `STAFF_EXIT` |

Clicking a role **only populates the username and password inputs** (password remains masked by default). It never auto-submits the form, calls `/auth/login`, or bypasses CAPTCHA, MFA, rate limiting, or RBAC. Visitors must click **Sign In** manually.

### Frontend Environment Variables
Configure these in `frontend/.env.local` (never commit real `.env*` files) or in Netlify build environment variables:

```env
VITE_API_URL=
VITE_ENABLE_DEMO_LOGIN=false
VITE_DEMO_ADMIN_PASSWORD=<demo-admin-password>
VITE_DEMO_ENTRY_PASSWORD=<demo-entry-password>
VITE_DEMO_EXIT_PASSWORD=<demo-exit-password>
```

- The public demo section is shown **only** when `VITE_ENABLE_DEMO_LOGIN=true` and at least one role has a non-blank password.
- Any role with a missing or whitespace-only password is hidden individually.
- When `VITE_ENABLE_DEMO_LOGIN` is `false` or unset at build time, Vite dead-code elimination omits demo password references from the production bundle.
- **Security note:** `VITE_*` variables are bundled into client-side JavaScript and are intentionally public for the shared demo facility. Never place private secrets, database credentials, JWT secrets, or production admin passwords in `VITE_*` variables.

### Backend Protection, Maintenance & Rate Limiting
- **Demo Account Protection:** Active when `PARKASSIST_DEMO_PROTECT=true` or the `public-demo` Spring profile is active (`DemoAccountProtection`). Blocks password changes, password reset token exposure/confirmation, MFA setup/toggle, and staff deactivation (`403 DEMO_ACCOUNT_PROTECTED`) for `demo_admin`, `demo_entry`, and `demo_exit`.
- **Demo Login Kill Switch:** `app.demo-mode.login-enabled` (`PARKASSIST_DEMO_LOGIN_ENABLED`, default `true`). Setting this to `false` immediately rejects new logins for `demo_admin`, `demo_entry`, and `demo_exit` (`403 DEMO_LOGIN_DISABLED`) and revokes active demo JWTs on their next request.
- **Demo Data Maintenance (`DemoDataMaintenanceService`):** Active when `public-demo` is enabled and `app.demo-mode.maintenance.enabled=true` (default). Strictly scoped to `ParkAssist Demo Facility` only: runs every 30 minutes (`interval-ms=1800000`) to auto-close abandoned `ACTIVE` sessions older than 4 hours (`PARKASSIST_DEMO_STALE_SESSION_HOURS=4`) and release their slots, and if occupancy reaches `>= 90%`, closes oldest visitor sessions (`> 15` minutes old) down to `<= 75%` so new visitors can always allocate slots. Never touches other facilities or user accounts.
- **Rate Limiting (`LoginRateLimiterService`):**
  - `app.security.captcha-threshold=3` (failed attempts before math CAPTCHA)
  - `app.security.lockout-threshold=5` (failed attempts before temporary lockout)
  - `app.security.lockout-minutes=15` (lockout duration)
  - `app.security.captcha-expiration-minutes=5` (single-use, context-scoped CAPTCHA TTL)
  - `app.security.demo-login-requests-per-minute=10` (per-client sliding-window limit across all demo roles, returning HTTP `429` with `Retry-After`)
  - `app.security.client-login-requests-per-minute=30` (per-client aggregate login limit)
- **Reverse Proxy & Client IP Identification (`ClientIpResolver`):** Always reads `HttpServletRequest.getRemoteAddr()` and never trusts raw `X-Forwarded-For` headers in application code (preventing client IP spoofing and multi-hop proxy collapse). Behind Render's reverse proxy, do not blindly enable forwarded headers; configure Spring's `server.forward-headers-strategy=native` with `server.tomcat.remoteip.internal-proxies` matching the trusted proxy hops, and verify with two distinct client IPs that each visitor receives an independent rate-limit bucket rather than sharing a proxy IP.
- **Shared-Account Isolation:** Failed attempts and lockouts for `demo_admin`, `demo_entry`, and `demo_exit` are scoped per `(clientKey, username)` so one visitor's mistakes do not lock out other visitors.
- **Known Limitation:** Rate-limiting and `jti` revocation stores are in-memory (`ConcurrentHashMap`, capped at 10,000 keys with scheduled cleanup); counters reset on backend container restart and are per-instance.

### Disabling, Rotating & Rollback
- **Hide UI buttons only:** Set `VITE_ENABLE_DEMO_LOGIN=false` in Netlify and trigger a frontend rebuild. Note: this hides the login-page buttons but does **not** disable the accounts on the backend.
- **Revoke demo account access completely:** Removing the `public-demo` profile alone does **not** disable existing demo accounts (`PublicDemoInitializer` only creates missing accounts and skips existing ones), and `DemoAccountProtection` blocks deactivating demo staff through the facility API. To revoke access completely:
  1. Set `PARKASSIST_DEMO_LOGIN_ENABLED=false` on Render (blocks new demo logins and invalidates active demo JWTs immediately), **and/or**
  2. Deactivate the accounts and revoke their refresh tokens directly in PostgreSQL:
     ```sql
     UPDATE users SET is_active = false WHERE username IN ('demo_admin', 'demo_entry', 'demo_exit');
     DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE username IN ('demo_admin', 'demo_entry', 'demo_exit'));
     ```
- **Rotate demo passwords:** Update the BCrypt hashes in the database, update `VITE_DEMO_*_PASSWORD` in Netlify, and redeploy the frontend.
- **Netlify / Render Deployment:** `netlify.toml` builds from `base = "frontend"` (`npm run build` -> `dist`, `NODE_VERSION = "22"`). Backend-only commits are skipped by Netlify's frontend change detection; deploy the Render backend first when backend rate-limiting/protection changes are included, then deploy Netlify.
- **Rollback:** Revert the commit and redeploy Render/Netlify, or set `VITE_ENABLE_DEMO_LOGIN=false` in Netlify for an immediate UI rollback.
