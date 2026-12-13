# SeatFlux — Event Ticket Booking System

> **Every Seat. Every Experience.**

SeatFlux is a full-stack event discovery and transactional ticket booking platform built for the Incubyte TDD Kata. It prevents ticket overselling under concurrent load using PostgreSQL row-level locking (`SELECT FOR UPDATE`), enforces role-based access control, and preserves historical booking price snapshots.

- **Live Frontend:** https://seatflux.vercel.app
- **Backend Health:** https://seatflux-api.onrender.com/api/health
- **Repository:** https://github.com/Krishna2132/seatflux

---

## Features

### User Experience
- **Authentication:** Registration and login with `bcrypt` password hashing and `HS256` JWT bearer tokens.
- **Event Discovery:** Browse upcoming events and filter by name, venue, category, date range, and price range.
- **Ticket Booking:** Quantity selection, exact paise-based total calculation, atomic seat reservation, and instant confirmation.
- **Digital Ticket Wallet:** View `All`, `Upcoming`, `Past`, and `Cancelled` bookings in `/bookings`, and cancel eligible upcoming bookings with atomic seat restoration.
- **Responsive UI & Themes:** Mobile, tablet, laptop, and desktop layouts with persistent dark and light themes.

### Administrator Experience
- **Admin Dashboard:** Live inventory metrics computed from upcoming events (`/admin`).
- **Event Management:** Create, edit, and delete events (deletion blocked with `409` if booking history exists).
- **Seat Inventory:** Atomically add seat capacity via `POST /api/events/:id/add-seats`.

### Engineering & Reliability
- **PostgreSQL Persistence:** Native parameterized SQL (`pg`) with transactional migrations.
- **Concurrency Safety:** `SELECT FOR UPDATE` row-level locking and post-lock `clock_timestamp()` checks.
- **Validation & Security:** Strict Zod schemas, centralized error handling, CORS allowlist, and auth rate limiting.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, Framer Motion |
| **Backend** | Node.js 22, Express.js, TypeScript, PostgreSQL (`pg`), Zod, `jsonwebtoken`, `bcrypt` |
| **Testing** | Vitest, Supertest, React Testing Library, Playwright |
| **Infrastructure** | Docker Compose (local PostgreSQL 16), GitHub Actions, Neon PostgreSQL, Render, Vercel |

---

## Local Installation

### Prerequisites
- Node.js 22+ and npm
- Docker Desktop (for local PostgreSQL 16)

### 1. Start PostgreSQL
```bash
docker compose up -d
```

### 2. Backend Setup
```bash
cd backend
npm ci
cp .env.example .env
# Set a 32+ character JWT_SECRET in backend/.env
npm run migrate
npm run dev
```
Optional development-only seed & admin provisioning:
```bash
npm run seed
```

### 3. Frontend Setup
```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

### 4. Tests, Coverage & Builds
```bash
# Backend
cd backend && npm run typecheck && npm run lint && npm run test:coverage && npm run build

# Frontend
cd frontend && npm run typecheck && npm run lint && npm run test:coverage && npm run build
```

---

## Application Screenshots

| Dark Theme Landing | Light Theme Landing |
|---|---|
| ![Landing Dark](docs/screenshots/landing-dark.png) | ![Landing Light](docs/screenshots/landing-light.png) |

| Event Discovery | My Bookings Wallet | Mobile View |
|---|---|---|
| ![Events](docs/screenshots/events-desktop.png) | ![Bookings](docs/screenshots/bookings-wallet.png) | ![Mobile](docs/screenshots/mobile-landing.png) |

---

## Documentation

- [System Architecture](docs/architecture.md)
- [Engineering Decisions](docs/engineering-decisions.md)
- [Database Design](docs/database-design.md)
- [API Documentation](docs/api-documentation.md) & [OpenAPI Spec](docs/openapi.yaml)
- [Testing & QA Report](docs/testing-report.md)
- [Cloud Deployment Guide](docs/deployment.md)
- [AI Conversation Archive](prompts/README.md)

---

## Known Limitations
- **Render Free Tier:** Backend spins down after inactivity (~30–50s cold start on first request).
- **Quantity-Based Booking:** Manages ticket quantities rather than individual numbered seat maps (per assessment scope).
- **No Payment Gateway:** Out of scope for the assessment.
- **Frontend Coverage:** `47.37%` statement/line coverage; core helpers, API client, route guards, auth, booking, and admin flows are tested.

---

## My AI Usage

I used **Gemini** (via Google Antigravity), **OpenAI Codex**, and **ChatGPT** as engineering assistants throughout this project:
- **Planning & Architecture:** Used ChatGPT and Gemini to break down assessment requirements into incremental phases, design the layered Express + PostgreSQL architecture, and plan the `ONE FILE = ONE COMMIT` workflow.
- **Implementation & Testing:** Used Gemini for scaffolding TypeScript modules, Zod validators, React components, Vitest/RTL tests, and Playwright E2E checks. Used OpenAI Codex to review the Phase 6 handover, complete `add-seats`, and harden concurrency/timestamp locking.
- **Review & Verification:** Every AI-generated change was reviewed, type-checked, linted, and executed against real PostgreSQL (`seatflux_test`) and live Render/Vercel deployments. AI suggestions occasionally required manual correction (e.g., aligning frontend component prop types and Playwright async selectors).
- **Attribution:** Contributions are recorded in Git via `Co-authored-by` trailers and indexed in [prompts/README.md](prompts/README.md).
