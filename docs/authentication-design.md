# SeatFlux — Authentication & Authorization Design

SeatFlux uses stateless **JWT Bearer authentication** (`HS256`) backed by **bcrypt password hashing**, **Zod strict request validation**, **PostgreSQL parameterized queries**, and **live database role verification** on protected requests.

---

## Request Lifecycle & Architecture

```mermaid
sequenceDiagram
    participant C as Client
    participant R as auth.routes.ts
    participant Ctrl as auth.controller.ts
    participant V as auth.validator.ts
    participant S as auth.service.ts
    participant Repo as user.repository.ts
    participant DB as PostgreSQL (users)

    C->>R: POST /api/auth/register or /login
    R->>Ctrl: Route handler
    Ctrl->>V: validateRegisterInput / validateLoginInput
    V-->>Ctrl: Validated input (or 400 error)
    Ctrl->>S: registerUser / loginUser
    S->>Repo: findUserByEmail / createUser
    Repo->>DB: Parameterized SQL ($1, ...)
    DB-->>Repo: UserRecord (or 23505 -> 409)
    Repo-->>S: UserRecord
    S-->>Ctrl: PublicUser (or { token, user })
    Ctrl-->>C: 201 / 200 JSON (never password_hash)
```

---

## Core Security Controls Implemented

### 1. Environment Configuration (`backend/src/config/env.ts`)
- `JWT_SECRET`: Must be at least 32 characters and cannot match the `.env.example` placeholder (`replace-with-a-long-random-secret-at-least-32-characters`). Error messages never echo the secret value.
- `JWT_EXPIRES_IN`: Defaults to `1h` and validates positive durations (`15m`, `1h`, `7d`, or positive seconds).
- `BCRYPT_SALT_ROUNDS`: Defaults to `12` (`10..15` enforced in `production`, `4..15` allowed in `development`/`test` so `tests/setup.ts` can use cost `4` for fast isolated runs).

### 2. Password Hashing (`backend/src/utils/password.ts`)
- Uses asynchronous `bcrypt.hash()` and `bcrypt.compare()`.
- Enforces **8 characters minimum** and **72 UTF-8 bytes maximum** (`Buffer.byteLength(password, 'utf8') <= 72`) to prevent silent bcrypt truncation on multi-byte Unicode passwords.
- `verifyPassword()` returns `false` early for empty inputs or values over 72 UTF-8 bytes.

### 3. JWT Access Tokens (`backend/src/utils/jwt.ts`)
- Signs minimal claims `{ sub: user.id, role: user.role }` with `HS256` (`algorithm: 'HS256'`) and configured `expiresIn`.
- Never includes `password`, `password_hash`, `email`, or DB credentials inside the token.
- `verifyAccessToken()` pins `algorithms: ['HS256']`, verifies signature and `exp`, validates UUID `sub` and `'USER' | 'ADMIN'` role, and masks all failures as HTTP `401` (`Invalid or expired token`).

### 4. Request Validation & Privilege Escalation Prevention (`backend/src/validators/auth.validator.ts`)
- Trims `name` (`1..150`) and normalizes `email` (`trim().toLowerCase()`, max `255`) to match `users_email_lower_unique`.
- Uses Zod `.strict()` on both `registerSchema` and `loginSchema`, returning HTTP `400` if clients submit unexpected fields such as `role` or `password_hash`.

### 5. User Repository & Duplicate Race Safety (`backend/src/repositories/user.repository.ts`)
- Uses parameterized SQL (`$1..$4`) for all reads and writes.
- `createUser()` hardcodes `role = 'USER'`; `createAdminUser()` is an internal-only helper never reachable from public routes.
- Preliminary `findUserByEmail()` avoids unnecessary bcrypt hashing on obvious duplicates, while PostgreSQL's `users_email_lower_unique` index catches concurrent duplicate signups (`23505` → HTTP `409`).

### 6. Anti-Enumeration & Sanitized Responses (`backend/src/services/auth.service.ts`)
- `registerUser()` and `loginUser()` map database records to `PublicUser` (`{ id, name, email, role }`), never returning `password_hash` or timestamps.
- `loginUser()` returns the exact same HTTP `401` message (`Invalid email or password`) whether the email does not exist or the password is wrong, preventing account enumeration.

### 7. Authentication & RBAC Middleware (`auth.middleware.ts` & `authorization.middleware.ts`)
- `authenticate`: Parses `Authorization: Bearer <token>`, verifies the JWT, queries `findUserById(payload.sub)`, rejects deleted/missing users with `401`, and attaches `req.user = { id: user.id, role: user.role }` using the **current database role** (so role demotions or promotions take effect immediately even before token expiry).
- `requireRole(...allowedRoles)`: Returns `401` if `req.user` is absent and `403` (`Insufficient permissions`) if `req.user.role` is not permitted, ignoring any `role` in request body or query params.

### 8. Secure Administrator Provisioning (`admin.service.ts` & `scripts/create-admin.ts`)
- Exposed only via `npm run db:create-admin` (`tsx scripts/create-admin.ts`), never via public HTTP endpoints, server startup, or migrations.
- Rejects command-line arguments (`process.argv.length > 2`), reads `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` or masked TTY prompts (`promptHidden`), refuses to auto-promote existing `USER` accounts (`409`), never prints passwords, and closes `pg.Pool` on exit.

---

## Security Review & Pre-Deployment Follow-Ups

| Area | Current Status | Notes / Follow-up |
| --- | --- | --- |
| Password hashing & 72-byte limit | Implemented | `bcrypt` async + UTF-8 byte length check |
| JWT algorithm pinning & expiry | Implemented | `HS256` pinned, `1h` default expiry |
| Role escalation & SQL injection | Implemented | Zod `.strict()`, `createUser` `'USER'`, `$1..$4` SQL |
| Live user & role check on auth | Implemented | `authenticate` reads current user/role from PostgreSQL |
| Auth endpoint rate limiting | Pending | Add rate limiting on `/api/auth/login` and `/api/auth/register` before deployment |
| CORS & HTTP security headers | Pending | Configure CORS origin allowlist and security headers when API/frontend integration begins |
| Local `.env` JWT secret | Operator action | Replace placeholder `JWT_SECRET` in local `backend/.env` before running `npm run dev` or `db:create-admin` |
