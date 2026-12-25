<div align="center">

# 🚗 ParkAssist

### Smarter parking operations, from entry to exit.

A full-stack parking management platform for facility administrators, gate staff and platform owners.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Explore_ParkAssist-2563EB?style=for-the-badge&logo=netlify&logoColor=white)](https://parkassist-ijah.netlify.app)
[![Find Parking](https://img.shields.io/badge/Find_Parking-View_Availability-0F766E?style=for-the-badge&logo=googlemaps&logoColor=white)](https://parkassist-ijah.netlify.app/find-parking)
[![Repository](https://img.shields.io/badge/GitHub-View_Source-181717?style=for-the-badge&logo=github)](https://github.com/shraddhaa09/ParkAssist)

![Java](https://img.shields.io/badge/Java-25-ED8B00?style=flat-square)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.1.1-6DB33F?style=flat-square&logo=springboot&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)

**[Overview](#-overview)** · **[Live Demo](#-live-demo)** · **[Features](#-key-features)** · **[Architecture](#-architecture)** · **[Getting Started](#-getting-started)** · **[Deployment](#-deployment)**

</div>

---

## 🌟 Overview

Parking operators need to know which spaces are available, allocate suitable parking spaces, track vehicles and calculate parking fees.

ParkAssist brings these operations together in one web application. It supports vehicle entry, parking allocation, payment recording, vehicle exit and facility reporting.

The platform includes a separate Super Admin interface for managing multiple parking facilities.

ParkAssist began as an academic Web Technology project and was later extended with cloud deployment, role-based access and multiple facility management.

---

## 🚀 Live Demo

**[Open ParkAssist →](https://parkassist-ijah.netlify.app)**

**[View Parking Availability →](https://parkassist-ijah.netlify.app/find-parking)**

### Demo Accounts

| Role | Username | Explore |
|---|---|---|
| Facility Admin | `demo_admin` | Parking areas, staff, pricing and reports |
| Entry Staff | `demo_entry` | Vehicle entry, allocation and tickets |
| Exit Staff | `demo_exit` | Vehicle lookup, payment recording and exit |

Demo credentials are available upon request from the project owner.

### Platform Administration

The Super Admin dashboard provides access to platform management features.

- Manage parking facilities.
- Review facility registration requests.
- Manage invitation codes.
- Suspend and reactivate facilities.
- Review platform activity and audit logs.

Super Admin access is reserved for authorized platform owners.

### Demo Notes

- The frontend is hosted on Netlify.
- The backend runs on Render's free tier and may take some time to start after inactivity.
- Demo data is shared among visitors.
- Please use fictional vehicle and payment information.
- The demonstration is intended for exploring ParkAssist features.

---

## 🧭 How It Works

| Step | What happens |
|---|---|
| **01 · Configure** | A facility admin configures parking areas, vehicle categories, pricing and staff. |
| **02 · Enter** | Entry staff register a vehicle and review the recommended parking allocation. |
| **03 · Exit** | Exit staff retrieve the parking session, record or verify payment and complete the exit. |
| **04 · Review** | Admins review parking activity, occupancy and revenue reports. |

---

## ✨ Key Features

### 🅿️ Parking and Allocation

- Manage slot-based parking areas and capacity-based zones.
- Support two-wheelers, four-wheelers and commercial vehicles.
- Recommend compatible spaces based on vehicle category, EV requirements and available features.
- Review allocation recommendations and use manual overrides where permitted.
- Record vehicle entries and issue parking tickets.
- Release parking spaces when vehicles exit.
- Track parking availability and occupancy.
- Support temporary parking holds and expiry.

### 💳 Pricing and Operations

- Configure flat, hourly, daily and slab pricing.
- Support payment at entry or exit.
- Record payments and manually verify bank transfers.
- Support authorized exit overrides with recorded reasons.
- View parking activity, occupancy and revenue reports.
- Track operational actions through audit logs.

### 🔐 Authentication and Access

- Separate roles for Super Admin, Facility Admin, Entry Staff and Exit Staff.
- Secure API access using Spring Security and JWT authentication.
- Support refresh tokens and password recovery workflows.
- Restrict facility access according to user roles and assignments.

### 🏢 Platform Administration

- Manage multiple parking facilities.
- Review facility registration requests.
- Manage invitation codes.
- Suspend and reactivate facilities.
- Review platform audit records.

### 🌐 User Experience

- Support English, Hindi and Marathi.
- Receive live availability updates through WebSockets, with polling as a fallback.
- View public parking availability.
- Explore operational dashboards and charts using Recharts.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios, Recharts |
| **Backend** | Java 25, Spring Boot 4.1.1, Spring Security, Spring Data JPA, Hibernate, WebSockets |
| **Database** | PostgreSQL |
| **Authentication** | JWT, Spring Security |
| **Containerization** | Docker |
| **Deployment** | Netlify, Render, Neon |
| **Version Control** | Git, GitHub |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    A["React frontend · Netlify"] -->|"HTTPS API"| B["Spring Boot backend · Render"]
    A -->|"WebSocket updates"| B
    B -->|"JPA / Hibernate"| C["PostgreSQL · Neon"]
```

The frontend communicates with the Spring Boot backend through REST APIs.

The backend handles authentication, role-based access, parking operations, pricing and database access.

Live availability updates use WebSockets with a polling fallback.

---

## 📂 Project Structure

| Path | Purpose |
|---|---|
| `frontend/` | React application |
| `backend/` | Spring Boot application and tests |
| `database/` | SQL scripts for database operations and demonstration data |
| `Docs/` | Project, demonstration and deployment documentation |

---

## ⚙️ Getting Started

### Prerequisites

- Java 25
- Node.js 22.12 or newer in the 22.x release line
- npm
- PostgreSQL
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/shraddhaa09/ParkAssist.git
cd ParkAssist
```

### 2. Prepare the Local Database

Create a PostgreSQL database named `parkassist`.

The default local connection settings are shown below.

| Setting | Default |
|---|---|
| Database | `parkassist` |
| Host | `localhost` |
| Port | `5432` |
| Username | `postgres` |

You can configure a different connection using `PARKASSIST_DB_URL` and `PARKASSIST_DB_USERNAME`.

### 3. Start the Backend

Open PowerShell from the repository root.

```powershell
cd backend

$env:PARKASSIST_DB_URL = "jdbc:postgresql://localhost:5432/parkassist"
$env:PARKASSIST_DB_USERNAME = "postgres"
$env:PARKASSIST_DB_PASSWORD = "your-local-postgres-password"

$keyBytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($keyBytes)
$rng.Dispose()

$env:PARKASSIST_JWT_SECRET = [Convert]::ToBase64String($keyBytes)
$env:SPRING_PROFILES_ACTIVE = "dev"

.\mvnw.cmd spring-boot:run
```

Replace the database password placeholder with your local database password.

The JWT secret must decode to at least 32 bytes.

The backend defaults to `http://localhost:8080`.

Keep your JWT key consistent across restarts when you need existing tokens and encrypted data to remain usable. Store it securely outside Git.

### 4. Start the Frontend

Open a second PowerShell terminal from the repository root.

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

The Vite development server proxies API requests to the local backend.

### Local Configuration

Keep local passwords, JWT secrets and database credentials out of Git.

For public demo accounts and additional fictional mall data, see the deployment and demonstration guides in `Docs/`.

---

## 🧪 Tests and Build

### Backend Tests

Create a separate local PostgreSQL database named `parkassist_test`.

Run the following from the repository root.

```powershell
cd backend

$env:PARKASSIST_TEST_DB_URL = "jdbc:postgresql://localhost:5432/parkassist_test"
$env:PARKASSIST_TEST_DB_USERNAME = "postgres"
$env:PARKASSIST_TEST_DB_PASSWORD = "your-local-test-database-password"
$env:SPRING_PROFILES_ACTIVE = "test"

.\mvnw.cmd test
```

Use an isolated test database. Automated tests may create or modify database records.

### Backend Package

From the `backend` directory, run

```powershell
.\mvnw.cmd -DskipTests package
```

### Frontend Build and Lint

From the repository root in a separate terminal, run

```powershell
cd frontend
npm install
npm run build
npm run lint
```

---

## ☁️ Deployment

The public demonstration uses the following services.

| Component | Platform |
|---|---|
| Frontend | Netlify |
| Backend | Render |
| Database | Neon PostgreSQL |

The frontend uses `VITE_API_URL` to locate the deployed backend.

The backend uses `PARKASSIST_CORS_ORIGINS` to configure allowed frontend origins.

### Environment Variables

| Variable | Purpose |
|---|---|
| `PARKASSIST_DB_URL` | PostgreSQL JDBC connection URL |
| `PARKASSIST_DB_USERNAME` | PostgreSQL username |
| `PARKASSIST_DB_PASSWORD` | PostgreSQL password |
| `PARKASSIST_JWT_SECRET` | Base64-encoded JWT signing key |
| `PARKASSIST_CORS_ORIGINS` | Allowed frontend origins |
| `PARKASSIST_DEMO_PASSWORD` | Password used when creating new shared demo accounts |
| `PARKASSIST_DEMO_PROTECT` | Protects shared demo account credentials |
| `PARKASSIST_DEMO_TIMEZONE` | Time zone for demo data |
| `PARKASSIST_DEMO_PLATFORM` | Controls additional fictional mall data creation |
| `PARKASSIST_SUPER_ADMIN_USERNAME` | Initial Super Admin username |
| `PARKASSIST_SUPER_ADMIN_PASSWORD` | One-time Super Admin bootstrap password |
| `PARKASSIST_SUPER_ADMIN_NAME` | Initial Super Admin display name |
| `SPRING_PROFILES_ACTIVE` | Active Spring Boot profiles |

### Single-Facility Demo

For a demonstration focused on ParkAssist Demo Facility, configure

```text
SPRING_PROFILES_ACTIVE=prod,public-demo,mall-demo
PARKASSIST_DEMO_PLATFORM=false
PARKASSIST_DEMO_PROTECT=true
PARKASSIST_DEMO_TIMEZONE=Asia/Kolkata
```

Setting `PARKASSIST_DEMO_PLATFORM=false` skips additional demo platform data creation. Existing facilities and accounts remain in the database.

### Security

- Store sensitive values in private environment settings.
- Keep passwords, password hashes and JWT secrets out of the repository.
- Remove the Super Admin bootstrap password after successful account creation and login verification.
- Changing demo password environment variables does not reset existing account passwords.
- Keep demonstration data separate from real customer data.

### Deployment Guide

See the [ParkAssist Deployment Guide](Docs/deployment-guide.md) for complete setup instructions.

Free hosting services may have usage limits and startup delays.

This deployment is intended for portfolio demonstrations.

---

<div align="center">

Built by **[Shraddha Khetmalis](https://github.com/shraddhaa09)**

⭐ If you find ParkAssist interesting, consider starring the repository.

</div>