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
- [x] Secure admin account creation (`scripts/create-admin.ts` + `npm run db:create-admin` — completed in Phase 3)

### Phase 3 — Backend Authentication & Authorization (TDD)
- [x] Validate auth configuration (`JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_SALT_ROUNDS`) and isolate test auth settings (`tests/setup.ts`)
- [x] Implement password hashing (`utils/password.ts`), JWT signing/verification (`utils/jwt.ts`), and Zod request validation (`validators/auth.validator.ts`)
- [x] Implement PostgreSQL `user.repository.ts`, `auth.service.ts`, `auth.controller.ts`, and `auth.routes.ts` (`POST /api/auth/register`, `POST /api/auth/login`)
- [x] Implement reusable `authenticate` and `requireRole` RBAC middleware (`express.d.ts`, `auth.middleware.ts`, `authorization.middleware.ts`)
- [x] Implement controlled admin provisioning (`admin.service.ts`, `scripts/create-admin.ts`, `docs/authentication-design.md`)
- [x] Auth endpoint rate limiting and frontend CORS allowlist

### Phase 4 — Event Management, Search, Bookings & Hardening
- [x] Event management (`POST/GET/PUT/DELETE /api/events`, unique `event_code`, safe deletion policy)
- [x] Event search & filters (`GET /api/events/search` by name, venue, category, date range, price range)
- [x] Ticket booking & concurrency (`POST /api/events/:id/book`, atomic seat reduction, transaction rollback, race-condition tests)
- [x] Booking history and cancellation (`GET /api/bookings/me`, `POST /api/bookings/:id/cancel`, concurrent cancellation safety)
- [x] Admin seat management (`POST /api/events/:id/add-seats`)
- [x] Backend security review and OpenAPI contract

### Phase 5 — Frontend SPA & Component Tests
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

### 2026-12-12 — Phase 3: Authentication & Authorization
- **Implementation completed:**
  - Auth dependencies (`bcrypt`, `jsonwebtoken`, `zod`, `@types/bcrypt`, `@types/jsonwebtoken`), updated `backend/.env.example` (`JWT_EXPIRES_IN=1h`, `BCRYPT_SALT_ROUNDS=12`), extended `src/config/env.ts` (`getAuthConfig`), and isolated test-only auth config in `tests/setup.ts`.
  - Auth core: `src/types/auth.types.ts`, `src/types/express.d.ts`, `src/utils/password.ts` (8-char / 72-UTF-8-byte bcrypt hashing & verification), `src/utils/jwt.ts` (`HS256` pinned signing & verification), `src/validators/auth.validator.ts` (Zod `.strict()` rejecting client `role`/`password_hash`).
  - Persistence & services: `src/repositories/user.repository.ts` (`createUser` hardcoded `'USER'`, `createAdminUser`, `findUserByEmail`, `findUserById`, `23505` → `409`), `src/services/auth.service.ts` (anti-enumeration `401`, sanitized `PublicUser`), `src/services/admin.service.ts` (`provisionAdmin` blocking regular-user auto-promotion).
  - HTTP & RBAC middleware: `src/middleware/auth.middleware.ts` (`authenticate` verifying JWT + live DB user/role), `src/middleware/authorization.middleware.ts` (`requireRole`), `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, mounted under `/api/auth` in `src/app.ts`.
  - Operator CLI & docs: `backend/scripts/create-admin.ts` + `npm run db:create-admin`, plus `docs/authentication-design.md`.
- **Genuine TDD checkpoints:**
  - **Auth env validation:** `d91bc9f` (RED) → `291fbba` (GREEN) + `38a365e` (`tests/setup.ts`).
  - **Password utility:** `b9b23b6` (RED) → `6f01a24` (GREEN).
  - **JWT utility:** `539a9d8` (RED) → `772c83c` (GREEN).
  - **Request validation:** `b54bdbd` (RED) → `b24cba9` (GREEN).
  - **User repository:** `f9ed705` (RED) → `4566ebe` (GREEN).
  - **Auth service:** `06e861f` (RED) → `88e17b7` (GREEN).
  - **Auth middleware:** `0ac2b9a` (RED) → `e8ee441` (GREEN).
  - **Authorization middleware:** `c9c3c32` (RED) → `8c227e5` (GREEN).
  - **Auth API endpoints:** `16d4c64` (RED) → `06825f2` + `1c7b5f4` + `949c77f` (GREEN).
  - **Admin provisioning:** `c4dcc1e` (RED) → `484db4f` (GREEN).
- **Live HTTP & CLI verification (against `seatflux_test`):**
  - `npm.cmd run db:create-admin` created an `ADMIN` account (`exit 0`, zero password output) and rejected duplicate emails (`exit 1`) and CLI arguments (`exit 1`).
  - Live `dist/server.js` HTTP checks: `POST /api/auth/register` returned `201` (`role: 'USER'`, no `password_hash`); `POST /api/auth/login` returned `200` with a verified `HS256` JWT for both `USER` and `ADMIN`; `SIGINT` shut down HTTP + PostgreSQL pool cleanly.
- **Actual verification & test results (2026-12-12):**
  - `npm.cmd run typecheck`: **PASS** (exit `0`)
  - `npm.cmd run lint`: **PASS** (exit `0`)
  - `npm.cmd run build`: **PASS** (exit `0`)
  - `npm.cmd test`: **20 passed files, 113 passed tests, 0 failed, 0 skipped** (`16.39s`)
  - `npm.cmd run test:coverage`: **20 passed files, 113 passed tests** (`17.56s`)
    - **All files:** `92.74%` Stmts | `86.25%` Branch | `100%` Funcs | `92.74%` Lines
    - `src/validators/auth.validator.ts`: `100%` lines | `src/utils/password.ts`: `100%` lines | `src/controllers/auth.controller.ts`: `100%` lines | `src/routes/auth.routes.ts`: `100%` lines | `src/middleware/auth.middleware.ts`: `100%` lines | `src/middleware/authorization.middleware.ts`: `100%` lines
    - `src/services/auth.service.ts`: `97.22%` lines | `src/utils/jwt.ts`: `96.36%` lines | `src/repositories/user.repository.ts`: `95.83%` lines | `src/services/admin.service.ts`: `94.73%` lines
- **Known limitations & security follow-ups:**
  - Rate limiting on `/api/auth/register` and `/api/auth/login`, CORS allowlist, and security HTTP headers are pending before production deployment.
  - Local gitignored `backend/.env` still holds the `.env.example` `JWT_SECRET` placeholder and must be replaced with a random 32+ character secret before running the local dev server or `db:create-admin` in `development`.
  - `npm install` reported `12 vulnerabilities (6 moderate, 3 high, 3 critical)` in transitive install/dev packages (`bcrypt` node-pre-gyp helpers and lint/test tooling).
- **Next planned phase:**
  - **Phase 4:** Event Management and Search (reusing `authenticate` and `requireRole('ADMIN')`).

### 2026-12-12 — Phase 4: Event Management & Search
- **Implementation completed:**
  - Types & validation: `backend/src/types/event.types.ts` (`EventId`, `EventRecord`, `PublicEvent`, `CreateEventInput`, `UpdateEventInput`, `EventSearchFilters`), `backend/src/validators/event.validator.ts` (Zod `.strict()` schemas enforcing uppercase `eventCode` normalization, explicit-timezone ISO 8601 dates with UTC calendar checks, `NUMERIC(10, 2)` fixed-point price normalization + `BigInt` range checks, query parameter integrity, and seat-inventory update restrictions).
  - Persistence & business logic: `backend/src/repositories/event.repository.ts` (parameterized queries, `event_date > NOW()` chronological upcoming listing including sold-out events, literal `\`/`%`/`_` escaping for `ILIKE` filters, `LOWER(category)` filtering, metadata-only `UPDATE`, `23505`/`23503` → `409`), `backend/src/services/event.service.ts` (`PublicEvent` mapping, defensive `sanitizeUpdateInput`, `404`/`409` propagation, generic error wrapping).
  - HTTP routing & docs: `backend/src/controllers/event.controller.ts`, `backend/src/routes/event.routes.ts` (`authenticate` across all routes + `requireRole('ADMIN')` on `POST`/`PUT`/`DELETE`), mounted at `/api/events` in `backend/src/app.ts`, and `docs/event-management-design.md`.
- **Genuine TDD checkpoints:**
  - **Types:** `becd672` (`src/types/event.types.ts`).
  - **Validation:** `fb39615` (RED: `tests/unit/event-validation.test.ts` import failure) → `f0d7996` (GREEN: `src/validators/event.validator.ts`, 14/14 passing).
  - **Repository:** `d22de67` (RED: `tests/integration/event.repository.test.ts` import failure) → `280dc37` (GREEN: `src/repositories/event.repository.ts`, 6/6 PostgreSQL tests passing).
  - **Service:** `45beea1` (RED: `tests/unit/event.service.test.ts` import failure) → `5999ed7` (GREEN: `src/services/event.service.ts`, 9/9 passing).
  - **Event API endpoints:** `334cd7a` (RED: `tests/integration/events.test.ts` failed with HTTP `404` across all 8 endpoint suites) → `127056f` + `47a86d9` + `36a37b2` (GREEN: controller, router, and `app.ts` mount, 8/8 passing).
  - **Concurrency & integrity verification:** `8681458` (`tests/integration/event-integrity.test.ts`, 4/4 passing covering concurrent duplicate `eventCode` `POST`/`PUT` races, booking price snapshot & inventory immutability, and transactional `ON DELETE RESTRICT` conflict handling).
  - **Documentation:** `2731753` (`docs/event-management-design.md`).
- **Live HTTP verification (local `dist/server.js` against `seatflux_test` with disposable local fixtures):**
  - Confirmed `GET /api/health` (`200`), admin login (`200`), admin `POST /api/events` (`201`), user registration/login (`201`/`200`), `GET /api/events` (`200`), all five individual and combined `GET /api/events/search` filters (`200`), regular user `403` blocks on `POST`/`PUT`/`DELETE`, admin `PUT /api/events/:id` (`200`), duplicate `eventCode` rejection (`409`), admin `DELETE /api/events/:id` (`204`), post-delete exclusion (`200`), and clean fixture removal + `SIGINT` shutdown.
- **Actual verification & test results (2026-12-12):**
  - `npm.cmd run typecheck`: **PASS** (exit `0`)
  - `npm.cmd run lint`: **PASS** (exit `0`)
  - `npm.cmd run build`: **PASS** (exit `0`)
  - `npm.cmd test`: **25 passed files, 154 passed tests, 0 failed, 0 skipped** (`21.39s`)
  - `npm.cmd run test:coverage`: **25 passed files, 154 passed tests** (`23.10s`)
    - **All files:** `93.87%` Stmts | `87.41%` Branch | `100%` Funcs | `93.87%` Lines
    - `src/app.ts`: `100%` | `src/routes/event.routes.ts`: `100%` | `src/validators/event.validator.ts`: `99.21%` lines (`95.52%` branch) | `src/controllers/event.controller.ts`: `97.01%` lines (`93.33%` branch) | `src/services/event.service.ts`: `91.73%` lines (`85.71%` branch) | `src/repositories/event.repository.ts`: `91.06%` lines (`80.76%` branch)
- **Known limitations & next steps:**
  - `GET /api/events` and `GET /api/events/search` currently return all matching upcoming rows without pagination (`limit`/`offset`).
  - Search date filters require explicit-timezone ISO 8601 timestamps (`Z` or `±HH:MM`); date-only `YYYY-MM-DD` strings are rejected to prevent timezone ambiguity.
  - Rate limiting, CORS allowlist, security headers, ticket booking (`POST /api/events/:id/book`), booking history (`GET /api/bookings/me`), cancellation (`POST /api/bookings/:id/cancel`), and admin seat addition (`POST /api/events/:id/add-seats`) remain for upcoming phases.
- **Next planned phase:**
  - **Phase 5:** Ticket Booking, Concurrency Control, Booking History & Cancellation.

### 2026-12-13 — Phase 5: Ticket Booking & Concurrency Management
- **Implementation completed:**
  - Types & validation: `backend/src/types/booking.types.ts` (`BookingId`, `BookingStatus`, `BookingRecord`, `BookingHistoryRecord`, `CreateBookingInput`, `PublicBooking`, `BookingEventSummary`, `BookingHistoryItem`, `BookingTransactionResult`), `backend/src/validators/booking.validator.ts` (Zod `.strict()` ticket integer validation `1..2147483647` + shared `validateEventId`).
  - Persistence & business logic: `backend/src/repositories/booking.repository.ts` (single-client `BEGIN`/`SELECT ... FOR UPDATE`/`clock_timestamp()` eligibility checks/conditional `UPDATE events`/`($4::numeric(10, 2) * $3::integer)` calculation/`COMMIT`/`ROLLBACK`, `22003` overflow mapping, user-scoped `findBookingsByUserId`), `backend/src/services/booking.service.ts` (`bookEventTickets`, `getUserBookings`, `PublicBooking` / `BookingHistoryItem` DTO mappers, sanitized error handling).
  - HTTP routing & documentation: `backend/src/controllers/booking.controller.ts` (`bookEvent`, `getMyBookings` deriving `userId` exclusively from `req.user.id`), `backend/src/routes/event.routes.ts` (`POST /:id/book`), `backend/src/routes/booking.routes.ts` (`GET /me`), mounted at `/api/bookings` in `backend/src/app.ts`, and `docs/booking-design.md` (with Mermaid concurrent booking sequence diagram).
- **Genuine TDD & concurrency checkpoints:**
  - **Types:** `e500d0e` (`src/types/booking.types.ts`).
  - **Validation:** `70d5d9d` (RED: `tests/unit/booking-validation.test.ts` import failure) → `53c0e86` (GREEN: `src/validators/booking.validator.ts`, 7/7 passing).
  - **Transactional Repository:** `a0b132b` (RED: `tests/integration/booking.repository.test.ts` import failure) → `918597c` (GREEN: `src/repositories/booking.repository.ts`, 5/5 PostgreSQL tests passing).
  - **Service:** `5efb27d` (RED: `tests/unit/booking.service.test.ts` import failure) → `04517b9` (GREEN: `src/services/booking.service.ts`, 6/6 passing).
  - **Booking API endpoints:** `3bcdab2` (RED: `tests/integration/bookings.test.ts` failed 5/6 with HTTP `404` on unmounted endpoints) → `5376664` + `74f600c` (`4/6` passing after `POST /:id/book` mount) → `4edc1f3` + `83e340b` (GREEN: `6/6` passing after `/api/bookings` mount).
  - **Mandatory Concurrency Scenarios (A–G):** `57abab0` (`tests/integration/booking-concurrency.test.ts`, 7/7 passing against `seatflux_test`).
  - **Documentation:** `21f7af2` (`docs/booking-design.md`).
- **Live HTTP verification (local `dist/server.js` against `seatflux_test` with disposable fixtures cleaned afterward):**
  - Verified user registration (`201`) and login (`200`) for regular users and admin, admin event creation (`201`), upcoming event listing (`200`), ticket booking (`201` with `'499.99'` unit and `'999.98'` total), inventory decrement (`5 → 3`), insufficient-seat rejection (`409`), past-event rejection (`409`), user-specific history isolation and historical price preservation after admin price update (`PUT /api/events/:id` → `200`, history retained `'499.99'`/`'999.98'`), and concurrent booking competition (`[201, 409]`, remaining seats `1`).
- **Actual verification & test results (2026-12-13):**
  - `npm.cmd run typecheck`: **PASS** (exit `0`)
  - `npm.cmd run lint`: **PASS** (exit `0`)
  - `npm.cmd run build`: **PASS** (exit `0`)
  - `npm.cmd run test:coverage` (including all unit, integration, and Scenarios A–G concurrency tests): **30 passed files, 185 passed tests, 0 failed, 0 skipped** (`29.47s`)
    - **All files:** `93.82%` Stmts | `86.98%` Branch | `100%` Funcs | `93.82%` Lines
    - `src/app.ts`: `100%` | `src/routes/booking.routes.ts`: `100%` | `src/routes/event.routes.ts`: `100%`
    - `src/validators/booking.validator.ts`: `100%` lines (`75%` branch) | `src/services/booking.service.ts`: `96.96%` lines (`95%` branch)
    - `src/repositories/booking.repository.ts`: `90.52%` lines (`81.81%` branch) | `src/controllers/booking.controller.ts`: `88.88%` lines (`71.42%` branch)
- **Known limitations & next steps:**
  - Booking cancellation (`POST /api/bookings/:id/cancel`), admin seat addition (`POST /api/events/:id/add-seats`), pagination for `GET /api/bookings/me`, and security hardening (rate limiting, CORS allowlist, security headers) remain for upcoming phases.
- **Next planned phase:**
  - **Phase 6:** Booking Cancellation (`POST /api/bookings/:id/cancel`), Admin Add-Seats (`POST /api/events/:id/add-seats`), and Security Hardening.

### 2026-12-13 — Phase 6 completion and backend handover

- **Starting state.** `main` was at `4092cf6` with an empty index and one modified file, `backend/src/services/event.service.ts`. Booking cancellation was already implemented and routed in `55eaab2`. The seat validator, repository, and their tests were committed. The inventory service was present in the working tree and verified in the 206-test baseline. It was committed as `296e507` with Gemini attribution. The earlier RED evidence was recorded in existing commit messages and was not re-created during this handover.
- **Observed TDD.** The new HTTP seat tests failed with `404` before the route existed (`9a37ffa`) and passed after the controller and protected route (`d93a2ef`, `40c2d55`). The PostgreSQL inventory suite reproduced a cancellation timestamp from before the event lock was released (`ddff062`), then passed after the timestamp fix (`9bcd407`). Four security assertions failed before their fixes (`b51ebdc`, `565a3fd`), then passed after adding CORS and authentication throttling and requiring an expiry claim on signed access tokens.
- **Security review.** Checked JWT signature, expiry, live roles, bcrypt password handling, ownership enforcement, bound SQL parameters, strict validation, error handling, environment configuration, transaction cleanup, and graceful shutdown. Added exact-origin CORS, per-process IP throttling, and environment-file ignore rules. Upgraded bcrypt, Zod, and Vitest to resolve npm advisories. Both full and production-only npm audits reported zero vulnerabilities.
- **PostgreSQL.** Docker Compose PostgreSQL 16.16 was healthy. The configured `seatflux_db` and `seatflux_test` were accessible. Two migration CLI runs per database skipped the four already-applied migrations. The four SQL files also applied to a fresh schema within a transaction on `seatflux_test`, which was rolled back. Integration tests verified schema constraints, rollback, booking and inventory races, and test database isolation.
- **Final checks.** `npm test` and `npm run test:coverage` each passed 216 tests across 31 files, with zero failures or skips. Coverage with Vitest 5 was 93.31% statements, 84.49% branches, 98.21% functions, and 93.46% lines. TypeScript type checking, ESLint, and the production build passed. The compiled server passed HTTP smoke checks for all 12 operations against disposable `seatflux_test` fixtures and completed its shutdown handler. The OpenAPI YAML parsed with all local references resolved.
- **Integration.** The [backend API guide](api-documentation.md), [OpenAPI contract](openapi.yaml), and [inventory design](inventory-management-design.md) record the delivered behavior. Authentication throttling uses the connection IP and local process memory. A shared proxy or multiple instances need throttling at the trusted ingress. The original assessment PDF and AI conversation exports were not present in the repository reviewed for this handover.
