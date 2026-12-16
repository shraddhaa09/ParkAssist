# ParkAssist Resume-Demo Deployment Guide

This guide walks through deploying ParkAssist as a free, public portfolio demo using:
1. **Neon Free** (PostgreSQL database)
2. **Render Free Web Service** (Dockerized Spring Boot backend)
3. **Netlify Free** (React + Vite frontend)

> **Order matters:** Create **Neon** first (for the DB connection details), then **Render** (for the backend URL), then **Netlify** (for the frontend URL), and finally update Render's `PARKASSIST_CORS_ORIGINS` with your Netlify URL.

---

## Step 1: Create the Database on Neon (Requires Your Account)

1. Sign in to [Neon](https://neon.tech) and create a new project (e.g., `parkassist-demo`, PostgreSQL 16 or 17).
2. From the Neon **Connection Details** panel, note:
   - **Host:** `ep-xxxx.region.aws.neon.tech`
   - **Database:** `neondb` (or your chosen database name)
   - **User / Password:** shown in your Neon dashboard
3. Construct the JDBC URL (Neon requires SSL):
   ```text
   jdbc:postgresql://<your-neon-host>/<your-db-name>?sslmode=require
   ```
4. **Do not** restore `backups/parkassist_before_admin_recovery.dump` into Neon—start with a completely empty database so `PublicDemoInitializer` and `MallDemoInitializer` seed clean fictional data.

---

## Step 2: Deploy the Backend on Render (Requires Your Account)

1. Sign in to [Render](https://render.com) → **New +** → **Web Service** → connect your GitHub repository.
2. Configure the service settings:
   - **Root Directory:** `backend`
   - **Runtime:** `Docker` (uses `backend/Dockerfile` with Java 25)
   - **Instance Type:** `Free` (512 MB RAM)
   - **Health Check Path:** `/health`
3. Add the following **Environment Variables** privately in the Render dashboard (never commit these values):

| Variable | Example Format / Value | Notes |
| :--- | :--- | :--- |
| `SPRING_PROFILES_ACTIVE` | `prod,public-demo,mall-demo` | Enables production hardening + dedicated demo accounts + fictional mall data. Remove `mall-demo` after first boot if desired, or keep it for automatic idempotent top-ups. |
| `PARKASSIST_DB_URL` | `jdbc:postgresql://<neon-host>/<db>?sslmode=require` | From Step 1 |
| `PARKASSIST_DB_USERNAME` | `<neon-username>` | From Step 1 |
| `PARKASSIST_DB_PASSWORD` | `<neon-password>` | From Step 1 |
| `PARKASSIST_JWT_SECRET` | `<base64-encoded-32-byte-secret>` | Generate locally, e.g. `openssl rand -base64 32` |
| `PARKASSIST_DATA_KEY` | `<base64-encoded-32-byte-secret>` | Optional dedicated AES-256 key; generate with `openssl rand -base64 32` |
| `PARKASSIST_DEMO_PASSWORD` | `<your-chosen-demo-password>` | Password for `demo_admin`, `demo_entry`, `demo_exit` (8+ chars) |
| `PARKASSIST_DEMO_PROTECT` | `true` | Prevents visitors from changing demo passwords/MFA or deactivating demo staff |
| `PARKASSIST_DEMO_TIMEZONE` | `Asia/Kolkata` | Timezone for seeded demo history |
| `PARKASSIST_CORS_ORIGINS` | `https://<your-site>.netlify.app` | Update after Step 3 |

4. Deploy and wait for the build to finish. Verify `https://<your-render-service>.onrender.com/health` returns `{"status":"UP"}`.

---

## Step 3: Deploy the Frontend on Netlify (Requires Your Account)

1. Sign in to [Netlify](https://app.netlify.com) → **Add new site** → **Import an existing project** → connect your GitHub repository.
2. Netlify will automatically read `netlify.toml` at the repo root:
   - **Base directory:** `frontend`
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
3. In **Site configuration → Environment variables**, add:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Trigger a deploy. Once live, note your Netlify URL (e.g., `https://parkassist-demo.netlify.app`).

---

## Step 4: Connect CORS & WebSockets

1. Go back to **Render → Environment** and set:
   ```text
   PARKASSIST_CORS_ORIGINS=https://<your-site>.netlify.app
   ```
2. Save changes (Render will redeploy). Both HTTP CORS and WebSocket (`wss://<render-host>/ws/live`) use this variable.

---

## Step 5: Verify & Reset the Demo

1. Open `https://<your-site>.netlify.app/find-parking` to confirm public availability loads from Neon.
2. Sign in at `https://<your-site>.netlify.app` with `demo_admin`, `demo_entry`, and `demo_exit` using the `PARKASSIST_DEMO_PASSWORD` you set in Render.
3. **Safe Demo Reset:**
   - **Light reset (re-park demo showcase vehicles):** Restart the Render service with `mall-demo` active.
   - **Full reset:** Drop/recreate the `public` schema in Neon's SQL Editor (`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`) and restart the Render service.

---

## Troubleshooting Free-Tier Limits

- **Render cold starts:** Render Free sleeps after 15 minutes of inactivity. The first request takes ~30–60s.
- **Neon compute/storage limits:** Neon Free provides limited compute hours and 0.5 GB storage. Keep `PARKASSIST_DB_POOL_SIZE=5` (default in `application-prod.properties`).
