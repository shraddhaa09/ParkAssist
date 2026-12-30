# ParkAssist Deployment Guide

This guide explains how to deploy ParkAssist as a public portfolio demonstration using:

1. **Neon** for PostgreSQL.
2. **Render** for the Dockerized Spring Boot backend.
3. **Netlify** for the React and Vite frontend.

The recommended configuration supports one main demo facility with separate accounts for Facility Admin, Entry Staff and Exit Staff.

A separate Super Admin account manages the platform.

---

## Deployment Order

1. Create the Neon database.
2. Deploy the backend on Render.
3. Deploy the frontend on Netlify.
4. Configure CORS on Render.
5. Verify demo accounts and Super Admin access.

---

## Step 1. Create the Neon Database

1. Sign in to [Neon](https://neon.tech).
2. Create a project named `parkassist-demo`.
3. Create or select the database for the demonstration.
4. Open the connection details for the intended database and branch.
5. Note the following values privately.

| Setting | Example format |
|---|---|
| Host | `ep-xxxx.region.aws.neon.tech` |
| Database | `neondb` |
| Username | Your Neon database user |
| Password | Your Neon database password |

Construct the JDBC URL using your actual connection details.

```text
jdbc:postgresql://<neon-host>/<database-name>?sslmode=require
```

Use a new, empty database for a fresh demonstration.

Keep existing databases and backups intact if you are updating an existing deployment.

The application initializes its schema and creates eligible demo records during startup.

---

## Step 2. Deploy the Backend on Render

1. Sign in to [Render](https://dashboard.render.com/).
2. Select **New → Web Service**.
3. Connect the ParkAssist GitHub repository.
4. Configure the service.

| Setting | Value |
|---|---|
| Service name | `ParkAssist` |
| Branch | `main` |
| Root directory | `backend` |
| Runtime | Docker |
| Dockerfile | `Dockerfile` |
| Instance type | Free, for the portfolio demo |
| Health check path | `/health` |

The backend Dockerfile uses Java 25.

### Environment Variables

Add these variables in Render's Environment settings.

| Variable | Example format or value | Purpose |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod,public-demo,mall-demo` | Enables production configuration and demo initialization |
| `PARKASSIST_DB_URL` | `jdbc:postgresql://<neon-host>/<db>?sslmode=require` | Neon database connection |
| `PARKASSIST_DB_USERNAME` | `<neon-username>` | Database username |
| `PARKASSIST_DB_PASSWORD` | `<private-database-password>` | Database password |
| `PARKASSIST_JWT_SECRET` | `<base64-encoded-key>` | JWT signing key |
| `PARKASSIST_DATA_KEY` | `<base64-encoded-32-byte-key>` | Optional dedicated data encryption key |
| `PARKASSIST_DEMO_PASSWORD` | `<private-demo-password>` | Password for newly created shared demo accounts |
| `PARKASSIST_DEMO_PROTECT` | `true` | Protects shared demo account credentials |
| `PARKASSIST_DEMO_LOGIN_ENABLED` | `true` | Allow shared demo sign-in while the demo is open |
| `PARKASSIST_DEMO_FACILITY_ID` | `<demo-facility-uuid>` | Optional explicit facility UUID for demo seeding and maintenance |
| `PARKASSIST_DEMO_MAINTENANCE_ENABLED` | `true` | Close eligible parking sessions under the public-demo profile |
| `PARKASSIST_DEMO_STALE_SESSION_HOURS` | `4` | Age threshold for stale sessions |
| `PARKASSIST_DEMO_TIMEZONE` | `Asia/Kolkata` | Time zone for demo history |
| `PARKASSIST_DEMO_PLATFORM` | `false` | Skips additional fictional mall creation |
| `PARKASSIST_CORS_ORIGINS` | `https://<site>.netlify.app` | Allowed frontend origin |

Generate a random JWT key containing at least 32 bytes before Base64 encoding.

Use a separate random key for `PARKASSIST_DATA_KEY` if configuring dedicated encryption.

For example, on a system with OpenSSL installed, run

```bash
openssl rand -base64 32
```

Store generated secrets privately.

Keep the same JWT and data encryption keys across deployments unless you have a planned rotation process.

### Single-Facility Configuration

For the current portfolio demonstration, use

```text
PARKASSIST_DEMO_PLATFORM=false
PARKASSIST_DEMO_PROTECT=true
```

Keep `public-demo` and `mall-demo` active if you want the application to initialize the main demonstration facility and its sample parking data.

Disabling platform demo data creation leaves existing mall records unchanged.

### Deploy

Save the environment variables and deploy the service.

After deployment, open

```text
https://<render-service>.onrender.com/health
```

Expected response

```json
{"status":"UP"}
```

The free instance may take time to start.

---

## Step 3. Deploy the Frontend on Netlify

1. Sign in to [Netlify](https://app.netlify.com/).
2. Select **Add new site → Import an existing project**.
3. Connect the ParkAssist repository.
4. Configure the build settings.

| Setting | Value |
|---|---|
| Base directory | `frontend` |
| Build command | `npm run build` |
| Publish directory | `dist` |

The repository includes a `netlify.toml` configuration file.

Check that the detected build settings match the values above.

### Frontend environment variables

For an existing site, open **Manage → Keys and secrets**. Configure the **Live app (Production)** values for the frontend build.

| Netlify key | Production value |
|---|---|
| `VITE_API_URL` | Render origin, such as `https://<render-service>.onrender.com`, without a trailing slash |
| `VITE_ENABLE_DEMO_LOGIN` | `true` when the public demo is ready |
| `VITE_DEMO_ADMIN_PASSWORD` | Current login password for `demo_admin` |
| `VITE_DEMO_ENTRY_PASSWORD` | Current login password for `demo_entry` |
| `VITE_DEMO_EXIT_PASSWORD` | Current login password for `demo_exit` |

Only publish credentials for restricted accounts in an isolated facility with fictional data. Use the exact password for each account. A BCrypt hash cannot fill the sign-in form. Anyone who downloads the enabled frontend can read these demo values.

Deploy the backend protections first. Check that the demo roles have access only to the intended facility. Then build the frontend and confirm the new production deployment is live. Copy the primary Netlify site URL for the CORS configuration.

Vite embeds these values during the build. After **every** change, rebuild and publish the frontend. A previously built version retains its old values. See the [Netlify environment variable guide](https://docs.netlify.com/build/environment-variables/get-started/) and [Vite environment documentation](https://vite.dev/guide/env-and-mode).

---

## Step 4. Configure CORS

Open Render and select the ParkAssist service.

Under **Environment**, set

```text
PARKASSIST_CORS_ORIGINS=https://<site>.netlify.app
```

Replace `<site>` with your actual Netlify site name.

Save and deploy the updated environment configuration.

This permits requests from the configured frontend origin.

The backend also uses the configured origin for WebSocket access.

---

## Step 5. Verify Demo Accounts

With a bootstrap password of at least eight characters, `public-demo` creates the following accounts when they do not already exist.

| Username | Role |
|---|---|
| `demo_admin` | Facility Admin |
| `demo_entry` | Entry Staff |
| `demo_exit` | Exit Staff |

Verify that all three accounts have the expected role and only the intended demo facility. Existing usernames are skipped during initialization, so their previous assignments remain in effect.

For newly created accounts, the initializer uses the configured demo password.

Existing accounts retain their stored passwords.

### Verify Login

1. Open the primary site in a private window. Choose a role under **Explore ParkAssist** and confirm that the fields fill before any login request is sent.
2. Select **Sign In** and verify the dashboard or console. Sign out between roles.
3. Repeat with the other two roles. Check that a normal operator can still sign in manually in a separate test environment.

Changing `PARKASSIST_DEMO_PASSWORD` does not reset existing accounts.

---

## Step 6. Create the Super Admin

The Super Admin manages platform-level operations.

In Render's Environment settings, add

| Variable | Value |
|---|---|
| `PARKASSIST_SUPER_ADMIN_USERNAME` | Your chosen owner username |
| `PARKASSIST_SUPER_ADMIN_PASSWORD` | A unique private password |
| `PARKASSIST_SUPER_ADMIN_NAME` | Your display name |

The password must contain 12 to 100 characters, including uppercase and lowercase letters, a digit and a symbol.

Save and deploy.

Check the Render logs for confirmation that the Super Admin account was created.

Open

```text
https://<site>.netlify.app/super-admin/login
```

Sign in with your Super Admin credentials.

After verifying access, remove `PARKASSIST_SUPER_ADMIN_PASSWORD` from Render's environment settings and deploy the updated configuration.

The account remains stored in Neon.

Keep Super Admin credentials private.

---

## Step 7. Manage Demo Data

### Main Demo Facility

The main demonstration includes

- Facility administration.
- Parking area configuration.
- Vehicle entry and allocation.
- Ticket generation.
- Payment recording.
- Vehicle exit.
- Reports and dashboards.

### Additional Mall Facilities

To skip additional fictional mall creation, set

```text
PARKASSIST_DEMO_PLATFORM=false
```

Existing mall facilities and accounts remain in the database.

If they are no longer needed for the public demonstration, review them in the Super Admin dashboard and suspend the fictional facilities.

Keep their historical records unless you have a specific reason to remove them.

### Optional SQL Seeder

The file `database/mall-demo-data.sql` contains an optional PostgreSQL demonstration script.

It requires `psql` and a private Spring-compatible bcrypt hash supplied through the `PARKASSIST_DEMO_HASH` environment variable.

The script is intended for a dedicated demonstration database.

Never commit the hash to GitHub.

Review the script and back up the target database before running it.

The main deployed demo does not require running this script.

---

## Step 8. Verify the Deployment

Check the following items.

| Check | Expected result |
|---|---|
| Backend health | `/health` returns `{"status":"UP"}` |
| Frontend | ParkAssist login page opens |
| Public parking | Availability page loads |
| Facility Admin | Dashboard opens |
| Entry Staff | Entry console opens |
| Exit Staff | Exit console opens |
| Super Admin | Platform dashboard opens |
| CORS | Requests from the configured frontend succeed |
| Database | Backend connects to Neon |

Use fictional vehicle and payment information during testing. Verify the frontend and backend revisions independently. In staging, check that two distinct client addresses get separate login counters. Visitors sharing one address can share a limit. See [backend defaults](../backend/README.md#login-limits).

---

## Troubleshooting

### CORS Errors

Check that `PARKASSIST_CORS_ORIGINS` matches the Netlify origin exactly.

Example format

```text
https://<site>.netlify.app
```

Remove any trailing slash.

Check `/health` as well. A Render gateway error can appear as a CORS failure in the browser.

### Manual sign-in works but a role button fails

1. Confirm the autofilled username matches the working account. For **Admin**, use `demo_admin` and the production key `VITE_DEMO_ADMIN_PASSWORD`.
2. Verify that the value belongs to **Live app (Production)** and is available to builds. Preserve intentional characters. Avoid extra quotes, line breaks and spaces.
3. Under **Activity → Deploys**, open a production deploy for `main` and retry with the latest branch commit. Use the option to retry without cache if needed. Wait until the build started after the edit is **Live**. Publishing a previous version reuses its bundled values.
4. Open the main site in a new private window with password-manager autofill disabled. Choose **Admin** and verify the filled value privately before signing in once. Keep passwords out of logs, screenshots and support requests.
5. If only local development is stale, update the local Vite environment and restart the development server. Check for a conflicting shell variable or development-only preset.

If manual sign-in succeeds for the same username, leave the backend password alone. For HTTP 429, follow `Retry-After` before another attempt.

### HTTP 401 During Login

Check the username and password assigned to the account.

Verify that the account is active and its facility is active.

Existing account passwords are stored as hashes in Neon.

Changing Render environment variables does not update those stored hashes.

Use the supported password recovery process for ordinary accounts. For a protected demo account, coordinate an administrative rotation, update the matching Netlify value and rebuild.

### Backend Startup and 502 Errors

Free Render services (512 MB RAM, 0.15 CPU) spin down after inactivity and may take 30–120+ seconds to cold-start.

- **Render-generated 502 (`x-render-routing: no-deploy` or gateway timeout)** vs **CORS**: When Render's reverse proxy returns 502 before the Spring Boot container is listening (or after a deploy health-check timeout), the 502 response does not pass through Spring Security's `CorsFilter`, so the browser reports a missing `Access-Control-Allow-Origin` header. Verify `GET /health` directly before assuming a CORS misconfiguration.
- **Health Check Path**: Keep Render's Health Check Path set to `/health` (not `/health/live`). `/health` returns `503 {"status":"STARTING"}` until migrations and essential `public-demo` accounts are ready, `503 {"status":"SHUTTING_DOWN"}` on `SIGTERM`, `503 {"status":"DOWN"}` if the cached `SELECT 1` database probe fails, and `200 {"status":"UP"}` when ready.
- **Background demo seeding**: `MallDemoInitializer` runs asynchronously in the background (`app.demo-data.async=true`) so it does not block `/health` readiness. Once the initial demo data is seeded, you may optionally remove `mall-demo` from `SPRING_PROFILES_ACTIVE` (keeping `prod,public-demo`) to reduce cold-start background work.
- **Memory budget**: `Dockerfile` caps heap at `55%` of container RAM (`~281 MB`) with `UseSerialGC`, `MaxMetaspaceSize=128m`, `ReservedCodeCacheSize=48m`, and `-Xss256k`, while `application-prod.properties` caps Tomcat threads at `25` to prevent OOM kills in 512 MB containers.
- **Rollback**: If a deployment fails health checks, redeploy the previous working commit from Render's **Events / Deploys** history; no schema migrations are destructive.

### Database Connection Errors

Verify

- The Neon project and branch.
- The database name.
- The JDBC URL.
- The database username and password.
- SSL configuration.

### Demo Accounts Already Exist

The demo initializer skips existing usernames.

A log message stating that demo accounts were left unchanged is expected when the accounts already exist.

Password changes require a separate account update.

### Pause or resume the demo

To temporarily pause access, set `PARKASSIST_DEMO_LOGIN_ENABLED=false` on Render and redeploy. While disabled, initial login, MFA completion, token issuance, token refresh, protected API requests, and WebSocket handshakes/broadcasts for the three shared demo accounts are rejected (`DEMO_LOGIN_DISABLED`). Existing sessions are not guaranteed to resume after re-enabling (tokens may have expired or been cleared during client error handling); to permanently revoke access, deactivate the accounts and revoke their refresh tokens. To hide the buttons, set `VITE_ENABLE_DEMO_LOGIN=false` in Netlify and rebuild. Removing a Spring profile alone leaves existing accounts in the database.

To reopen, verify the [backend safeguards](../backend/README.md), enable demo login and deploy the backend first. Then enable the frontend flag, rebuild and repeat the role checks.

### Safe Demo Maintenance

Before changing demo data, create a private backup or a Neon branch. Set `PARKASSIST_DEMO_FACILITY_ID` to pin the maintenance target explicitly; if unset, maintenance runs only when a single facility named **ParkAssist Demo Facility** exists and its demo account ownership is verified. Keep maintenance disabled (`PARKASSIST_DEMO_MAINTENANCE_ENABLED=false`) for a walkthrough that depends on older tickets.

Avoid dropping the `public` schema on an active deployment.

For a completely fresh demo, create a separate empty database and configure the backend to use it.

Keep the existing deployment available until the new database has been verified.

---

## Security Checklist

- [ ] Database credentials are stored privately in Render.
- [ ] JWT signing key is private and stable.
- [ ] Public presets use dedicated demo passwords that have no private use.
- [ ] The production build uses the intended values for all three roles.
- [ ] No passwords or hashes are committed to GitHub.
- [ ] Super Admin credentials are private.
- [ ] Super Admin bootstrap password has been removed after verification.
- [ ] `PARKASSIST_DEMO_PROTECT` is set to `true`.
- [ ] `PARKASSIST_DEMO_PLATFORM` is set to `false` for a single-facility demo.
- [ ] CORS allows the intended frontend origin.
- [ ] Demo accounts use fictional data.
- [ ] Production customer data is kept separate from public demo data.

---

## Related Documentation

- [Project README](../README.md)
- [Mall Demo Guide](demo-guide.md)

---

Built by [Shraddha Khetmalis](https://github.com/shraddhaa09).