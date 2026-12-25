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

### Frontend Environment Variable

Add the following in Netlify's Environment variables.

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://<render-service>.onrender.com` |

Use the backend URL without a trailing slash.

Trigger a deployment.

After deployment, copy the Netlify site URL.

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

The `public-demo` profile creates the following accounts when they do not already exist.

| Username | Role |
|---|---|
| `demo_admin` | Facility Admin |
| `demo_entry` | Entry Staff |
| `demo_exit` | Exit Staff |

All three accounts belong to ParkAssist Demo Facility.

For newly created accounts, the initializer uses the configured demo password.

Existing accounts retain their stored passwords.

### Verify Login

1. Open the deployed Netlify website.
2. Sign in as `demo_admin`.
3. Verify the facility dashboard.
4. Sign out.
5. Sign in as `demo_entry`.
6. Verify the entry console.
7. Sign out.
8. Sign in as `demo_exit`.
9. Verify the exit console.

Use the password assigned to each account in Neon.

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

Use fictional vehicle and payment information during testing.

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

### HTTP 401 During Login

Check the username and password assigned to the account.

Verify that the account is active and its facility is active.

Existing account passwords are stored as hashes in Neon.

Changing Render environment variables does not update those stored hashes.

Use the application's supported password reset process or a controlled administrative password rotation.

### Backend Startup

Free Render services may spin down after inactivity.

The first request can take time while Spring Boot and the database connection start.

Check Render logs for startup errors, database connection failures and memory limits.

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

### Safe Demo Maintenance

Before changing demo data, create a private backup or a Neon branch.

Avoid dropping the `public` schema on an active deployment.

For a completely fresh demo, create a separate empty database and configure the backend to use it.

Keep the existing deployment available until the new database has been verified.

---

## Security Checklist

- [ ] Database credentials are stored privately in Render.
- [ ] JWT signing key is private and stable.
- [ ] Demo passwords are private.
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