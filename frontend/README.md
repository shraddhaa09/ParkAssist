<div align="center">

# 🚗 ParkAssist

### Smarter parking operations, from entry to exit.

A full-stack parking management platform for facility administrators and gate staff.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Explore_ParkAssist-2563EB?style=for-the-badge&logo=netlify&logoColor=white)](https://parkassist-ijah.netlify.app)
[![Find Parking](https://img.shields.io/badge/Find_Parking-View_Availability-0F766E?style=for-the-badge&logo=googlemaps&logoColor=white)](https://parkassist-ijah.netlify.app/find-parking)
[![Repository](https://img.shields.io/badge/GitHub-View_Source-181717?style=for-the-badge&logo=github)](https://github.com/shraddhaa09/ParkAssist)

![Java](https://img.shields.io/badge/Java-25-ED8B00?style=flat-square)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.1.1-6DB33F?style=flat-square&logo=springboot&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)

**[Overview](#-overview)** · **[Features](#-key-features)** · **[Architecture](#-architecture)** · **[Getting Started](#-getting-started)** · **[Deployment](#-deployment)**

</div>

---

## 🌟 Overview

Parking operators need to know which spaces are available, allocate a suitable spot, track vehicles and calculate fees. When these tasks are handled separately, staff can lose time switching between records.

**ParkAssist brings these operations together** in one web application. It supports facility administrators and gate staff throughout the parking journey, while offering a public page for viewing availability.

> 🎓 Developed as an academic web technology project and portfolio application.

## 🚀 Live demo

**[Open ParkAssist →](https://parkassist-ijah.netlify.app)** &nbsp; | &nbsp; **[View parking availability →](https://parkassist-ijah.netlify.app/find-parking)**

| Role | Demo username | Explore |
|:---|:---|:---|
| 🛠️ Facility admin | `demo_admin` | Facility setup, staff, pricing and reports |
| 🎫 Entry staff | `demo_entry` | Vehicle entry, allocation and tickets |
| 🚪 Exit staff | `demo_exit` | Vehicle lookup, payment and exit |

The shared demo password is configured by the project owner. Contact the owner for access. Account availability depends on the deployed demo database.

> ⏳ The free backend can sleep after inactivity, so the first request may take a minute or more. Demo data is shared and may be changed by other visitors. Please use fictional information.

## 🧭 How it works

| Step | What happens |
|:---:|:---|
| **01 · Configure** | An admin sets up parking areas, vehicle categories, pricing and staff. |
| **02 · Enter** | Entry staff register a vehicle and review the recommended parking allocation. |
| **03 · Exit** | Exit staff find the session, record the applicable payment and complete the exit. |
| **04 · Review** | Admins review parking activity, occupancy and revenue reports. |

## ✨ Key features

### 🅿️ Parking and allocation

- Manage **slot-based** areas and **capacity-based** zones.
- Recommend compatible spaces based on vehicle category, EV requirements and available features.
- Review recommendations and use a manual override where applicable.
- Record vehicle entry, issue tickets and release spaces on exit.

### 💳 Pricing and operations

- Configure **flat, hourly, daily and slab** pricing.
- Record payments at entry or exit, including bank-transfer verification.
- View parking activity, occupancy and revenue reports.
- Track operational actions through audit logs.

### 🔐 Access and experience

- Use separate roles for facility admin, entry staff, exit staff and platform administration.
- Authenticate requests with Spring Security and JWT.
- Receive live availability updates through WebSockets, with polling as a fallback.
- Switch between **English, Hindi and Marathi**.

## 🛠️ Tech stack

| Layer | Technologies |
|:---|:---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios, Recharts |
| **Backend** | Java 25, Spring Boot 4.1.1, Spring Security, Spring Data JPA, Hibernate, WebSockets |
| **Database** | PostgreSQL |
| **Deployment** | Docker, Netlify, Render, Neon |

## 🏗️ Architecture

```mermaid
flowchart LR
    A["React frontend · Netlify"] -->|"HTTPS API"| B["Spring Boot backend · Render"]
    A -->|"Live updates"| B
    B --> C["PostgreSQL · Neon"]
```

The frontend sends API requests to the backend, which handles authentication, parking operations and database access. Live availability uses WebSockets with a polling fallback.

## 📂 Project structure

| Path | Purpose |
|:---|:---|
| `frontend/` | React application |
| `backend/` | Spring Boot application and tests |
| `database/` | Database-related scripts |
| `Docs/` | Project and deployment documentation |

## ⚙️ Getting started

### Prerequisites

- Java 25
- Node.js 22 and npm
- PostgreSQL and a local database named `parkassist`

### 1. Clone the repository

```bash
git clone https://github.com/shraddhaa09/ParkAssist.git
cd ParkAssist
```

### 2. Start the backend

In PowerShell, from the repository root:

```powershell
cd backend
$env:PARKASSIST_DB_PASSWORD = "your-local-postgres-password"
$env:PARKASSIST_JWT_SECRET = "your-local-jwt-secret"
$env:SPRING_PROFILES_ACTIVE = "dev"
.\mvnw.cmd spring-boot:run
```

The backend defaults to `http://localhost:8080`. You can configure the database address and username with `PARKASSIST_DB_URL` and `PARKASSIST_DB_USERNAME`. Use a private JWT secret and keep credentials out of Git.

### 3. Start the frontend

Open a second terminal in the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite development server proxies API requests to the backend.

## 🧪 Tests and build

Backend tests require a configured PostgreSQL test database. Check the backend test configuration for connection settings.

```powershell
# From the repository root
cd backend
$env:PARKASSIST_TEST_DB_PASSWORD = "your-test-database-password"
.\mvnw.cmd test
```

In a separate terminal, from the repository root:

```powershell
cd frontend
npm install
npm run build
npm run lint
```

## ☁️ Deployment

The demo uses **Netlify** for the frontend, a Docker-based **Render** web service for the backend, and **Neon PostgreSQL** for data. `VITE_API_URL` points the frontend to the backend; `PARKASSIST_CORS_ORIGINS` configures the allowed frontend origin.

See the [deployment guide](Docs/deployment-guide.md) for setup. Free services have usage limits and can sleep. This deployment is for demonstration, not real parking or payment data.

---

<div align="center">

Built by **[Shraddha Khetmalis](https://github.com/shraddhaa09)**

⭐ If you find ParkAssist interesting, consider starring the repository.

</div>
