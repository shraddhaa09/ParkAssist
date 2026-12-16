# ParkAssist

> **Configurable Operator-Assisted Parking Management and Preference-Aware Slot Allocation Platform**

ParkAssist is a full-stack parking operations platform built for parking facility **Administrators**, **Entry Gate Staff**, and **Exit Gate Staff**, with a public live-availability finder (`/find-parking`) for drivers.

---

## Live Demo (Placeholder)

- **Live App:** `https://<your-netlify-site>.netlify.app` *(replace after Netlify deployment)*
- **Public Availability Finder:** `https://<your-netlify-site>.netlify.app/find-parking`

> **Free-Tier Notice:** The backend runs on Render's free tier and sleeps after inactivity. The first request after idle time may take 30–60 seconds to wake up.

### Demo Accounts (Isolated Demo Environment Only)

| Role | Username | Password |
| :--- | :--- | :--- |
| **Facility Admin** | `demo_admin` | Configured via `PARKASSIST_DEMO_PASSWORD` on Render |
| **Entry Staff** | `demo_entry` | Configured via `PARKASSIST_DEMO_PASSWORD` on Render |
| **Exit Staff** | `demo_exit` | Configured via `PARKASSIST_DEMO_PASSWORD` on Render |

*Demo accounts are provisioned only when the `public-demo` profile is enabled. Shared demo accounts are protected against password changes, MFA lockouts, and deactivation.*

---

## Key Features

- **Slot-Based & Capacity-Based Areas:** Manage discrete numbered bays (e.g., `B1-01`) alongside open capacity zones (e.g., two-wheeler areas).
- **Preference-Aware Allocation Engine:** Recommends spaces based on vehicle category (`TWO_WHEELER`, `FOUR_WHEELER`, `COMMERCIAL`), EV charging needs, and facility features, with concurrency-safe (`SELECT ... FOR UPDATE`) temporary holds.
- **Entry-to-Exit Ticketing:** Printable tickets (`@media print`), live hold countdowns, manual staff override with audit logging, and admin exit overrides.
- **Flexible Pricing Strategies:** Supports `FLAT`, `HOURLY`, `DAILY`, and `SLAB` pricing models with `PAY_AT_ENTRY` and `PAY_AT_EXIT` workflows.
- **Payment Recording & Verification:** Supports Cash, UPI, Card, and Bank Transfer (UTR reference verification workflow), with AES-256-GCM encryption for stored bank account numbers.
- **Real-Time Live Availability:** Facility-scoped WebSocket updates (`/ws/live`) with automatic polling fallback.
- **Analytics & Audit Trail:** Facility occupancy/revenue charts, session reports, and immutable audit logs.
- **Multilingual UI:** Instant switching between **English**, **हिन्दी (Hindi)**, and **मराठी (Marathi)**.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend** | Java 25, Spring Boot 4.1.1, Spring Security (Stateless HS256 JWT + Refresh Rotation), Spring Data JPA / Hibernate, Spring WebSocket, Springdoc OpenAPI |
| **Database** | PostgreSQL (with `SchemaMigrationRunner` incremental SQL migrations) |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 3, React Router 7, Axios, Recharts, Lucide React |

---

## Architecture Overview

```text
  Browser (React 19 SPA on Netlify)
     ├── HTTPS REST (VITE_API_URL) ──▶ Spring Boot Modular Monolith (Render Docker)
     └── WSS (/ws/live?token=...)  ──▶   ├── auth, facility, parking, allocation
                                         ├── pricing, payment, ticket, reporting
                                         └── realtime, audit, platform, demo
                                                   │
                                                   ▼
                                         PostgreSQL (Neon Free)
```

---

## Local Setup & Verification

### Prerequisites
- Java 25+
- PostgreSQL 16+ (databases `parkassist` and `parkassist_test`)
- Node.js 22+ and npm

### Backend
```powershell
cd backend
$env:PARKASSIST_DB_PASSWORD="your_postgres_password"
$env:PARKASSIST_JWT_SECRET="your_base64_32byte_secret"
$env:SPRING_PROFILES_ACTIVE="dev"
.\mvnw.cmd spring-boot:run
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
The Vite dev server runs at `http://localhost:5173` and proxies API and WebSocket traffic to `http://localhost:8080`.

### Tests & Build Checks
```powershell
# Backend tests (requires PARKASSIST_TEST_DB_PASSWORD for integration tests)
cd backend
$env:PARKASSIST_TEST_DB_PASSWORD="your_postgres_password"
.\mvnw.cmd test

# Frontend type-check, production build, and lint
cd frontend
npm run build
npm run lint
```

---

## Deployment & Limitations

See [Docs/deployment-guide.md](Docs/deployment-guide.md) for step-by-step instructions to deploy on **Neon Free** (PostgreSQL), **Render Free** (Dockerized Spring Boot), and **Netlify Free** (React SPA).

**Important Demo Limitations:**
- Free-tier Render instances sleep after 15 minutes of inactivity (30–60s cold start) and have 512 MB RAM.
- Neon Free tier has storage/compute limits; if exceeded, the database pauses until the next billing cycle or manual intervention.
- Public demo visitors share the same demo facility data; while demo account credentials are protected, operational data (slots, sessions, pricing) can be modified by visitors until reset.
