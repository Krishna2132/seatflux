# SeatFlux — Event Management & Search Design

SeatFlux manages live events in PostgreSQL with strict Zod input contracts, normalized uppercase `eventCode` uniqueness, explicit-timezone `TIMESTAMPTZ` timestamps, fixed-point `NUMERIC(10, 2)` pricing, parameterized dynamic search queries, and database-enforced booking history preservation.

---

## Layered Request Architecture

```mermaid
sequenceDiagram
    participant C as Client
    participant R as event.routes.ts
    participant Auth as authenticate / requireRole
    participant Ctrl as event.controller.ts
    participant V as event.validator.ts
    participant S as event.service.ts
    participant Repo as event.repository.ts
    participant DB as PostgreSQL (events)

    C->>R: HTTP Request (/api/events*)
    R->>Auth: Verify Bearer JWT + DB user role
    Auth-->>Ctrl: req.user (or 401 / 403)
    Ctrl->>V: Validate params / query / body
    V-->>Ctrl: Normalized input (or 400)
    Ctrl->>S: Business operation + update sanitization
    S->>Repo: Parameterized SQL ($1, ...)
    Repo->>DB: Execute query / constraint check
    DB-->>Repo: EventRecord (or 23505 / 23503 -> 409)
    Repo-->>S: EventRecord / boolean
    S-->>Ctrl: PublicEvent / PublicEvent[] (or 404)
    Ctrl-->>C: 200 / 201 / 204 JSON response
```

---

## API Endpoints

| Method | Endpoint | Access | Success Status | Response Payload |
|---|---|---|---|---|
| `POST` | `/api/events` | `ADMIN` | `201 Created` | `{ "event": PublicEvent }` |
| `GET` | `/api/events` | Authenticated (`USER`, `ADMIN`) | `200 OK` | `{ "events": PublicEvent[] }` |
| `GET` | `/api/events/search` | Authenticated (`USER`, `ADMIN`) | `200 OK` | `{ "events": PublicEvent[] }` |
| `PUT` | `/api/events/:id` | `ADMIN` | `200 OK` | `{ "event": PublicEvent }` |
| `DELETE` | `/api/events/:id` | `ADMIN` | `204 No Content` | Empty body |

Errors propagate through Express `next(error)` to [error.middleware.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/middleware/error.middleware.ts) as `{ "status": "error", "message": "..." }` with status codes `400`, `401`, `403`, `404`, `409`, or `500` (database internals and stack traces are never exposed).

---

## Validation & Normalization Rules (`backend/src/validators/event.validator.ts`)

1. **Event Identifiers (`validateEventId`):** Trims `req.params.id` and validates standard UUID format (`400` on invalid syntax).
2. **Event Codes (`eventCode`):** Trimmed and normalized to uppercase (`trim().toUpperCase()`, `1..50` chars). Both `POST` and `PUT` rely on the database `UNIQUE` constraint on `events.event_code` (`23505` mapped to HTTP `409`) so concurrent requests cannot race past preliminary lookups.
3. **Explicit-Timezone Timestamps (`eventDate`, `startDate`, `endDate`):**
   - Requires ISO 8601 strings with an explicit timezone suffix (`Z` or `±HH:MM`) to eliminate machine-local timezone ambiguity.
   - Verifies calendar wall-clock fields against UTC rollover (rejecting invalid dates such as `2027-02-30T10:00:00Z`).
   - Requires `eventDate > Date.now()` as an application-layer rule on `POST` creation and `PUT` date changes (while historical past events stay readable/updatable in storage).
   - Returns all dates normalized via `.toISOString()` in `PublicEvent`.
4. **Fixed-Point Monetary Pricing (`price`, `minPrice`, `maxPrice`):**
   - Accepts finite non-negative numbers or trimmed decimal strings with up to 8 integer digits and at most 2 decimal places (compatible with `NUMERIC(10, 2)`, including `0.00`).
   - Normalizes prices to canonical `'X.YY'` strings and validates `minPrice <= maxPrice` via exact `BigInt` minor-unit (`cents`) arithmetic (`priceToCents`), avoiding IEEE-754 floating-point rounding drift.
5. **Strict Schemas & Inventory Protection:** All body and query schemas use `.strict()` to reject unknown fields, repeated query parameter arrays (`?category=A&category=B`), blank filter strings, empty `PUT` payloads, and attempts to directly alter `totalSeats` or `availableSeats`.

---

## Upcoming Listing & Search Semantics (`backend/src/repositories/event.repository.ts`)

- **Default Window:** Both `GET /api/events` and `GET /api/events/search` apply `event_date > NOW()` using PostgreSQL server time so past events are excluded by default while upcoming sold-out events (`availableSeats = 0`) remain visible.
- **Deterministic Ordering:** Results are ordered by `event_date ASC, id ASC` for stable tie-breaking across equal event timestamps.
- **Search Filters (`AND`-combined when supplied):**
  - `name`: Case-insensitive literal substring match (`name ILIKE $n ESCAPE '\'`) with `\`, `%`, and `_` escaped via `escapeLikePattern()`.
  - `venue`: Case-insensitive literal substring match (`venue ILIKE $n ESCAPE '\'`).
  - `category`: Case-insensitive match (`LOWER(category) = LOWER($n)`), directly leveraging index `idx_events_category_event_date`.
  - `startDate` / `endDate`: Inclusive `TIMESTAMPTZ` bounds (`event_date >= $n` and `event_date <= $n`), rejecting `startDate > endDate` with `400`.
  - `minPrice` / `maxPrice`: Inclusive `NUMERIC(10, 2)` bounds (`price >= $n::numeric` and `price <= $n::numeric`), rejecting `minPrice > maxPrice` with `400`.

> **Indexing Note:** `idx_events_event_date`, `idx_events_category_event_date`, `idx_events_venue_lower`, and `idx_events_price` support chronological scans, category/date filtering, lowercased venue indexing, and price ranges. Because `name ILIKE '%term%'` and `venue ILIKE '%term%'` perform substring matching without requiring extensions, if event catalogs grow large enough to warrant indexed trigram search, `pg_trgm` GIN indexes can be added in a future approved migration.

---

## Seat Inventory & Booking History Integrity

- **Initial Inventory:** Creating an event sets `available_seats = total_seats` inside a single parameterized `INSERT`.
- **Metadata-Only `PUT /api/events/:id`:** Dynamically updates only supplied permitted metadata fields plus `updated_at = NOW()`. Both [event.validator.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/validators/event.validator.ts) and `sanitizeUpdateInput()` in [event.service.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/services/event.service.ts) enforce that `total_seats`, `available_seats`, and `created_at` remain untouched, and existing `bookings.unit_price` / `bookings.total_price` snapshots remain independent of later ticket price updates. Seat additions belong to the dedicated Phase 6 capacity-addition flow.
- **Deletion Guard (`DELETE /api/events/:id`):** [003_create_bookings.sql](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/database/migrations/003_create_bookings.sql) defines `bookings(event_id) REFERENCES events(id) ON DELETE RESTRICT`. Attempting to delete an event referenced by any `CONFIRMED` or `CANCELLED` booking fails with SQLSTATE `23503`, which [event.repository.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/repositories/event.repository.ts) maps cleanly to HTTP `409`.
