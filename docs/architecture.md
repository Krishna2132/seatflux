# SeatFlux — System Architecture

## 1. Overall System & Deployment Architecture

```mermaid
flowchart LR
  User["User / Admin Browser"] -->|HTTPS| Vercel["Vercel (React + Vite SPA)"]
  Vercel -->|"/api/* (HTTPS + JWT)"| Render["Render (Node.js 22 + Express)"]
  Render -->|"pg Pool (SSL)"| Neon["Neon PostgreSQL"]
```

## 2. Backend Request Lifecycle

```mermaid
flowchart LR
  Req["HTTP Request"] --> Route["Express Route"]
  Route --> Auth["authenticate (JWT)"]
  Auth --> Role["requireRole (RBAC)"]
  Role --> Ctrl["Controller"]
  Ctrl --> Val["Zod Validator"]
  Val --> Svc["Service"]
  Svc --> Repo["Repository (pg)"]
  Repo --> DB["PostgreSQL"]
  Ctrl -.->|next err| Err["Centralized Error Handler"]
```

- **Routes (`src/routes/`):** Endpoint registration, rate limiting (`auth.routes.ts`), `authenticate`, and `requireRole('ADMIN')`.
- **Controllers (`src/controllers/`):** Parse HTTP params/body/query, invoke Zod validators and services, return HTTP status codes.
- **Validators (`src/validators/`):** Strict runtime schema validation and normalization (Zod).
- **Services (`src/services/`):** Business rules, domain errors, DTO mapping.
- **Repositories (`src/repositories/`):** Parameterized SQL queries, `SELECT FOR UPDATE` locking, and PostgreSQL transactions.
- **Middleware (`src/middleware/`):** JWT verification (`auth.middleware.ts`), role checks (`authorization.middleware.ts`), and centralized error mapping (`error.middleware.ts`).

## 3. Transactional Ticket Booking & Cancellation

```mermaid
sequenceDiagram
  participant C as Client
  participant S as BookingService
  participant DB as PostgreSQL
  C->>S: POST /api/events/:id/book { tickets }
  S->>DB: BEGIN
  S->>DB: SELECT ... FROM events WHERE id=$1 FOR UPDATE
  S->>DB: UPDATE events SET available_seats = available_seats - $1 WHERE available_seats >= $1 AND event_date > clock_timestamp()
  S->>DB: INSERT INTO bookings (status='CONFIRMED', unit_price, total_price)
  S->>DB: COMMIT
  S-->>C: 201 Created { booking }
```

Cancellation (`POST /api/bookings/:id/cancel`) follows the same event-row-first lock order: verifies ownership, `CONFIRMED` status, and `event_date > clock_timestamp()`, marks `CANCELLED` with `cancelled_at`, and atomically restores `available_seats`.

## 4. Frontend Architecture
- **API Client (`frontend/src/api/client.ts`):** Centralized `apiRequest` wrapper with `Authorization: Bearer` injection, `ApiError`, and `429 Retry-After` parsing.
- **Contexts (`frontend/src/context/`):** `AuthContext` (JWT + user session in `localStorage`) and `ThemeContext` (dark/light mode).
- **Route Guards (`frontend/src/routes/ProtectedRoute.tsx`):** `ProtectedRoute` and `AdminRoute` redirecting unauthorized users.
