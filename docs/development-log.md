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
- [x] Verify local Docker Desktop + WSL 2 + `seatflux-postgres` (`postgres:16-alpine`) running with `seatflux_db` and `seatflux_test`

### Phase 1 — Backend Foundation, PostgreSQL Connectivity & Testing
- [x] Set up `backend/` (`seatflux-api`) with TypeScript, Express, ESLint, Prettier, Vitest, and Supertest
- [x] Implement centralized environment validation (`src/config/env.ts`) and `backend/.env.example`
- [x] Implement PostgreSQL `pg` connection pool with test database isolation (`src/config/database.ts`)
- [x] Implement database health check service, controller, route (`GET /api/health`), and integration tests via TDD
- [x] Implement centralized `404` / error middleware (`not-found.middleware.ts`, `error.middleware.ts`) via TDD
- [x] Implement graceful `SIGINT` / `SIGTERM` server and pool shutdown (`src/server.ts`)
- [x] Verify live PostgreSQL connectivity (`seatflux_db` / `seatflux_test`), `GET /api/health` (`200`), typecheck, lint, build, tests, and coverage

### Phase 2 — PostgreSQL Schema Design & Automated SQL Migrations
- [x] Create sequential SQL migrations (`001_create_users.sql` .. `004_create_indexes.sql`)
- [x] Implement advisory-locked SQL migration runner (`src/database/migration-runner.ts`, `scripts/migrate.ts`) and migration tests
- [x] Implement repeatable development seeding (`scripts/seed.ts`) and document database design (`docs/database-design.md`)
- [ ] Secure admin account creation (`scripts/create-admin.ts` — planned with authentication in Phase 3)

### Phase 3 — Backend Core Features via TDD (Next)
- [ ] Authentication (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, JWT + bcrypt + RBAC)
- [ ] Event management (`POST/GET/PUT/DELETE /api/events`, unique `event_code`, safe deletion policy)
- [ ] Event search & filters (`GET /api/events/search` by name, venue, category, date range, price range)
- [ ] Ticket booking & concurrency (`POST /api/events/:id/book`, atomic seat reduction, transaction rollback, race-condition tests)
- [ ] Booking history & cancellation (`GET /api/bookings/me`, `POST /api/bookings/:id/cancel`, concurrent cancellation safety)
- [ ] Admin seat management (`POST /api/events/:id/add-seats`)
- [ ] Security hardening (rate limiting, headers, CORS, Swagger/OpenAPI docs)

### Phase 4 — Frontend SPA & Component Tests
- [ ] Set up `frontend/` (`seatflux-web`) React, TypeScript, Vite, Tailwind CSS, React Router, Lucide icons, Vitest + RTL
- [ ] Implement SeatFlux design system (Deep Navy + Teal, custom ticket logo)
- [ ] Build Landing, Register, Login, AuthContext, and Protected/Admin routes
- [ ] Build Event Discovery Dashboard, Search/Filter bar, Event Details, Booking Dialog
- [ ] Build My Bookings page (with cancellation confirmation) and Admin Dashboard (create/edit/delete/add-seats)
- [ ] Write and verify React Testing Library tests

### Phase 5 — E2E, CI/CD, Documentation & Final Submission
- [ ] Write and run Playwright end-to-end tests
- [ ] Configure GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [ ] Generate real test & coverage reports (`reports/`)
- [ ] Capture genuine application screenshots (`docs/screenshots/`)
- [ ] Complete `docs/architecture.md`, `docs/database-design.md`, `docs/api-documentation.md`, `docs/deployment.md`, `docs/interview-preparation.md`
- [ ] Complete `README.md` (including `## My AI Usage`) and collect unedited chat histories in `prompts/`
- [ ] Final regression testing, traceability audit, and submission preparation (GitHub / `Krishna-Israni.bundle`)

---

## Log

### 2026-12-11 — Phase 0: Initial Inspection & Repository Initialization
- **Environment observed initially:**
  - OS: Windows
  - Node.js: `v22.16.0`
  - npm: `10.9.2` (`npm.cmd`; `npm.ps1` blocked by PowerShell execution policy)
  - Git: `git version 2.45.2.windows.1` (`Krishna Israni <krishnaisrani2132k@gmail.com>`)
- **PDF requirements verified:**
  - Auth: `POST /api/auth/register`, `POST /api/auth/login` (JWT).
  - Events (protected): `POST /api/events` (Admin), `GET /api/events`, `GET /api/events/search`, `PUT /api/events/:id` (Admin), `DELETE /api/events/:id` (Admin).
  - Bookings (protected): `POST /api/events/:id/book`, `POST /api/events/:id/add-seats` (Admin), `GET /api/bookings/me`, `POST /api/bookings/:id/cancel`.
  - Rules: unique `event_code`, whole-number `tickets >= 1` and `<= available_seats`, no booking past events, historical price preservation + total price + status (`CONFIRMED`/`CANCELLED`), owner-only pre-start cancellation without double cancellation.
  - Process: TDD (Red-Green-Refactor), clean code, fresh repo, `Co-authored-by` trailers, `## My AI Usage` in `README.md`, original chat exports in `prompts/`, test report, screenshots.
- **Decisions:**
  - Deferred `package.json` + `package-lock.json` creation to the backend/frontend setup steps so lockfiles are generated accurately alongside dependency installation.

### 2026-12-11 — Phase 1: Backend Foundation, PostgreSQL Connectivity & Verification
- **Implementation completed:**
  - Package & tooling: `backend/package.json` (`seatflux-api`), `backend/package-lock.json`, `backend/tsconfig.json` (strict TS targeting `ES2022` CommonJS), `backend/eslint.config.js` (ESLint 9 flat config + `typescript-eslint` + Prettier compatibility), `backend/vitest.config.ts` (sequential file execution + V8 coverage), `backend/tests/setup.ts`.
  - Core server & config: `backend/src/config/env.ts` (validated `NODE_ENV`, `PORT`, `DATABASE_URL`, `TEST_DATABASE_URL`, `PG_SSL`), `backend/src/config/database.ts` (`pg.Pool` with timeouts, idle error handler, `PG_SSL` verification, and strict `seatflux_test` isolation), `backend/src/app.ts`, `backend/src/server.ts` (graceful `SIGINT`/`SIGTERM` HTTP + pool shutdown).
  - Health & error handling: `backend/src/services/database-health.service.ts`, `backend/src/controllers/health.controller.ts`, `backend/src/routes/health.routes.ts` (`GET /api/health`), `backend/src/middleware/not-found.middleware.ts`, `backend/src/middleware/error.middleware.ts`.
- **Genuine TDD checkpoints:**
  - **Database connectivity:** `6e443e8` (RED: `tests/unit/database-health.test.ts` failed on missing service) → `9fb4080` (GREEN: `database-health.service.ts`, 8/8 unit tests passed) → `6364055` (real PostgreSQL integration test `tests/integration/database.test.ts`).
  - **Health endpoint:** `a577be1` (RED: `tests/integration/health.test.ts` failed with 404) → `4435151` + `667ed33` + `3b177f5` (GREEN: controller, route, and `app.ts` mounting, 12/12 passing).
  - **Centralized error handling:** `21f5fee` (RED: `tests/integration/error.test.ts` failed on missing middleware) → `8538801` + `ae60a1b` + `9569ad7` (GREEN: `not-found.middleware.ts`, `error.middleware.ts`, and `app.ts` registration, 18/18 unit/HTTP tests passing).
  - **Refactoring review:** Reviewed all Phase 1 files; confirmed no duplicate business logic, unused dependencies, connection leaks, or unsafe error exposure, so no artificial refactoring commit was created.
- **Database & runtime verification:**
  - Docker container `seatflux-postgres` (`postgres:16-alpine`, port `5432`) verified `Up (healthy)` via `docker compose ps` and `pg_isready`.
  - Confirmed `seatflux_db` and `seatflux_test` exist and are owned by `seatflux`.
  - Configured local `backend/.env` (gitignored) and verified DB isolation via `SELECT current_database()`: `NODE_ENV=development` → `seatflux_db`, `NODE_ENV=test` → `seatflux_test`.
  - Verified live `GET /api/health` against `dist/server.js` + PostgreSQL returned HTTP `200` (`{"status":"ok","service":"seatflux-api","database":"connected"}`), followed by clean `SIGINT` shutdown (`SeatFlux API shut down cleanly.`).
- **Actual verification & test results (2026-12-11):**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **PASS** (exit `0`)
  - `npm.cmd run lint` (`eslint .`): **PASS** (exit `0`)
  - `npm.cmd run build` (`tsc`): **PASS** (exit `0`)
  - `npm.cmd test` (`vitest run`): **5 passed files, 21 passed tests, 0 failed, 0 skipped** (`3.85s`)
    - `tests/integration/database.test.ts`: 3 passed
    - `tests/integration/error.test.ts`: 6 passed
    - `tests/unit/app.test.ts`: 3 passed
    - `tests/integration/health.test.ts`: 4 passed
    - `tests/unit/database-health.test.ts`: 5 passed
  - `npm.cmd run test:coverage` (`vitest run --coverage`): **5 passed files, 21 passed tests** (`4.22s`)
    - **All files:** `79.32%` Stmts | `62.06%` Branch | `94.11%` Funcs | `79.32%` Lines
    - `src/app.ts`: `100%` | `src/routes/health.routes.ts`: `100%` | `src/services/database-health.service.ts`: `100%` | `src/middleware/not-found.middleware.ts`: `100%`
    - `src/controllers/health.controller.ts`: `95%` lines (`75%` branch)
    - `src/middleware/error.middleware.ts`: `94.11%` lines (`86.36%` branch)
    - `src/config/database.ts`: `74.19%` lines (`46.15%` branch)
    - `src/config/env.ts`: `57.97%` lines (`31.25%` branch)
- **Known limitations & open items:**
  - `npm install` reported `7 vulnerabilities (5 moderate, 2 critical)` in transitive dev-only packages (via ESLint/Vitest toolchain).
  - Dedicated unit tests for `env.ts` edge cases and `error.middleware.ts` `res.headersSent` branch have not been written yet; `database.ts` `getClient()` will be exercised once transactional queries/migrations begin in Phase 2.
  - Database schema migrations, authentication, events, bookings, and frontend are not implemented yet.
- **Next planned phase:**
  - **Phase 2:** PostgreSQL schema design (`users`, `events`, `bookings`, indexes) and automated advisory-locked SQL migrations.

### 2026-12-11 — Phase 2: PostgreSQL Database Schema & Automated SQL Migrations
- **Implementation completed:**
  - Transactional migration runner (`backend/src/database/migration-runner.ts`) using a single `PoolClient`, PostgreSQL advisory lock (`748291034`), `schema_migrations` tracking with SHA-256 checksum verification, deterministic numeric-prefix sorting, and per-migration `BEGIN` / `COMMIT` / `ROLLBACK`.
  - Migration CLI (`backend/scripts/migrate.ts`) and `npm run db:migrate` script (`backend/package.json`).
  - Sequential raw SQL migrations:
    - `001_create_users.sql` (`users` table, `gen_random_uuid()`, `USER`/`ADMIN` role check, `LOWER(email)` unique index).
    - `002_create_events.sql` (`events` table, unique `event_code`, `NUMERIC(10, 2)` pricing, `total_seats` / `available_seats` checks).
    - `003_create_bookings.sql` (`bookings` table, `ON DELETE RESTRICT` foreign keys, historical `unit_price`/`total_price`, `CONFIRMED`/`CANCELLED` status and `cancelled_at` invariant).
    - `004_create_indexes.sql` (6 targeted B-tree/functional indexes on `events` and `bookings` without duplicating PK/unique indexes).
  - Idempotent dev seed script (`backend/scripts/seed.ts` + `npm run db:seed`) inserting 7 representative events across all 6 categories (`ON CONFLICT (event_code) DO NOTHING`) with a `NODE_ENV=production` refusal guard.
  - Database documentation (`docs/database-design.md`) with Mermaid ER diagram, constraints, indexes, and migration/seeding architecture.
- **Genuine TDD checkpoints:**
  - **Migration runner:** `69dfcfc` (RED: `tests/unit/migration-runner.test.ts` import failure) → `8ed2669` (GREEN: `src/database/migration-runner.ts`, 26/26 tests passing).
  - **Users schema:** `86804f1` (RED: `tests/integration/users-schema.test.ts` failed without `migrations/`) → `7abb70c` (GREEN: `001_create_users.sql`, 31/31 tests passing).
  - **Events schema:** `108d35c` (RED: `tests/integration/events-schema.test.ts` failed with `42P01`) → `c7181ce` (GREEN: `002_create_events.sql`, 39/39 tests passing).
  - **Bookings schema:** `f4e0f08` (RED: `tests/integration/bookings-schema.test.ts` failed with `42P01`) → `51774f0` (GREEN: `003_create_bookings.sql`, 46/46 tests passing).
  - **Database indexes:** `36805bb` (RED: `tests/integration/indexes.test.ts` failed on missing `pg_indexes` rows) → `9ca6fd2` (GREEN: `004_create_indexes.sql`, 49/49 tests passing).
- **Database & CLI verification:**
  - Verified `npm.cmd run db:migrate` applied `001`–`004` to `seatflux_db` and skipped all 4 on repeated runs (`Database is up to date. Skipped 4 already-applied migration(s).`).
  - Verified `npm.cmd run db:seed` inserted 7 demo events on first run, skipped all 7 on second run, and exited `1` when `NODE_ENV=production`.
  - Verified all schema tests run strictly against `seatflux_test` (`SELECT current_database()` guard).
- **Actual verification & test results (2026-12-11):**
  - `npm.cmd run typecheck`: **PASS** (exit `0`)
  - `npm.cmd run lint`: **PASS** (exit `0`)
  - `npm.cmd run build`: **PASS** (exit `0`)
  - `npm.cmd test`: **10 passed files, 49 passed tests, 0 failed, 0 skipped** (`7.08s`):
    - `tests/integration/bookings-schema.test.ts`: 7 passed
    - `tests/integration/events-schema.test.ts`: 8 passed
    - `tests/integration/users-schema.test.ts`: 5 passed
    - `tests/integration/indexes.test.ts`: 3 passed
    - `tests/integration/database.test.ts`: 3 passed
    - `tests/integration/health.test.ts`: 4 passed
    - `tests/integration/error.test.ts`: 6 passed
    - `tests/unit/migration-runner.test.ts`: 5 passed
    - `tests/unit/database-health.test.ts`: 5 passed
    - `tests/unit/app.test.ts`: 3 passed
  - `npm.cmd run test:coverage`: **10 passed files, 49 passed tests** (`7.66s`)
    - **All files:** `84.24%` Stmts | `67.77%` Branch | `100%` Funcs | `84.24%` Lines
    - `src/database/migration-runner.ts`: `91.96%` lines (`77.41%` branch, `100%` funcs)
- **Known limitations & open items:**
  - `scripts/migrate.ts` and `scripts/seed.ts` currently execute via `tsx` (`backend/tsconfig.json` compiles `src/**/*.ts`); compiling `scripts/` into `dist/` for `tsx`-free production containers can be added before deployment.
  - Real concurrent advisory-lock contention between two simultaneous `runMigrations()` processes and API endpoints (`auth`, `events`, `bookings`, `create-admin.ts`) belong to Phase 3.
- **Next planned phase:**
  - **Phase 3:** Backend authentication, RBAC, event management, search, transactional ticket booking, concurrency protection, cancellation, and admin seat management.
