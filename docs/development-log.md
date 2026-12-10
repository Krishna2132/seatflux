# SeatFlux — Development Log & Task Checklist

**Developer:** Krishna Israni  
**Assessment:** Incubyte Technical Interview Assessment (TDD Kata: Event Ticket Booking System)  
**Target Deadline:** 13 December 2026 (IST)

---

## Persistent Task Checklist

### Phase 0 — Analysis & Repository Setup
- [x] Inspect workspace, Git identity, and local tool versions
- [x] Read complete original assessment PDF (`TDD Kata: Event Ticket Booking System`)
- [x] Initialize fresh Git repository (`main`) and base configuration files
- [ ] **Blocked / Pending User Verification:** Confirm local PostgreSQL (`psql`) or Docker (`docker`) availability for running `seatflux_db` and `seatflux_test`

### Phase 1 — Backend Foundation & Database
- [ ] Set up `backend/` TypeScript, Express, Vitest, Supertest, ESLint, and Prettier
- [ ] Implement PostgreSQL `pg` connection pool and health endpoint
- [ ] Create sequential SQL migrations (`001_create_users.sql` .. `004_create_indexes.sql`)
- [ ] Implement advisory-locked SQL migration runner (`scripts/migrate.ts`) and migration tests
- [ ] Implement repeatable demo seeding (`scripts/seed.ts`) and secure admin creation (`scripts/create-admin.ts`)

### Phase 2 — Backend Core via TDD (Red-Green-Refactor)
- [ ] Authentication (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, JWT + bcrypt + RBAC)
- [ ] Event management (`POST/GET/PUT/DELETE /api/events`, unique `event_code`, safe deletion policy)
- [ ] Event search & filters (`GET /api/events/search` by name, venue, category, date range, price range)
- [ ] Ticket booking & concurrency (`POST /api/events/:id/book`, atomic seat reduction, transaction rollback, race-condition tests)
- [ ] Booking history & cancellation (`GET /api/bookings/me`, `POST /api/bookings/:id/cancel`, concurrent cancellation safety)
- [ ] Admin seat management (`POST /api/events/:id/add-seats`)
- [ ] Security hardening (rate limiting, headers, CORS, Swagger/OpenAPI docs)

### Phase 3 — Frontend SPA & Component Tests
- [ ] Set up `frontend/` React, TypeScript, Vite, Tailwind CSS, React Router, Lucide icons, Vitest + RTL
- [ ] Implement SeatFlux design system (Deep Navy + Teal, custom ticket logo)
- [ ] Build Landing, Register, Login, AuthContext, and Protected/Admin routes
- [ ] Build Event Discovery Dashboard, Search/Filter bar, Event Details, Booking Dialog
- [ ] Build My Bookings page (with cancellation confirmation) and Admin Dashboard (create/edit/delete/add-seats)
- [ ] Write and verify React Testing Library tests

### Phase 4 — E2E, CI/CD, Documentation & Final Submission
- [ ] Write and run Playwright end-to-end tests
- [ ] Configure GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [ ] Generate real test & coverage reports (`reports/`)
- [ ] Capture genuine application screenshots (`docs/screenshots/`)
- [ ] Complete `docs/architecture.md`, `docs/database-design.md`, `docs/api-documentation.md`, `docs/deployment.md`, `docs/interview-preparation.md`
- [ ] Complete `README.md` (including `## My AI Usage`) and collect unedited chat histories in `prompts/`
- [ ] Final regression testing, traceability audit, and submission preparation (GitHub / `Krishna-Israni.bundle`)

---

## Log

### 2026-12-11 — Initial Inspection & Repository Initialization
- **Environment observed:**
  - OS: Windows
  - Node.js: `v22.16.0`
  - npm: `10.9.2` (`npm.cmd`; `npm.ps1` blocked by PowerShell execution policy)
  - Git: `2.45.2.windows.1` (`Krishna Israni <krishnaisrani2132k@gmail.com>`)
  - `psql` and `docker`: Not detected on `PATH` during sandboxed shell check.
- **PDF requirements verified:**
  - Auth: `POST /api/auth/register`, `POST /api/auth/login` (JWT).
  - Events (protected): `POST /api/events` (Admin), `GET /api/events`, `GET /api/events/search`, `PUT /api/events/:id` (Admin), `DELETE /api/events/:id` (Admin).
  - Bookings (protected): `POST /api/events/:id/book`, `POST /api/events/:id/add-seats` (Admin), `GET /api/bookings/me`, `POST /api/bookings/:id/cancel`.
  - Rules: unique `event_code`, whole-number `tickets >= 1` and `<= available_seats`, no booking past events, historical price preservation + total price + status (`CONFIRMED`/`CANCELLED`), owner-only pre-start cancellation without double cancellation.
  - Process: TDD (Red-Green-Refactor), clean code, fresh repo, `Co-authored-by` trailers, `## My AI Usage` in `README.md`, original chat exports in `prompts/`, test report, screenshots.
- **Decisions:**
  - Deferred `package.json` + `package-lock.json` creation to the backend/frontend setup steps so lockfiles are generated accurately alongside dependency installation.
