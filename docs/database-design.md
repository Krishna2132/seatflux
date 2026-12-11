# SeatFlux — Database Design

SeatFlux uses **PostgreSQL 16** with **raw parameterized SQL** through the `pg` (`node-postgres`) connection pool—without an ORM. Development (`seatflux_db`) and isolated testing (`seatflux_test`) databases share the same schema via sequential SQL migrations.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ bookings : "places"
    events ||--o{ bookings : "receives"

    users {
        uuid id PK "gen_random_uuid()"
        varchar name "NOT NULL"
        varchar email "UNIQUE (LOWER(email))"
        text password_hash "NOT NULL"
        varchar role "USER | ADMIN (default USER)"
        timestamptz created_at "NOT NULL"
        timestamptz updated_at "NOT NULL"
    }

    events {
        uuid id PK "gen_random_uuid()"
        varchar event_code UK "UNIQUE, NOT NULL"
        varchar name "NOT NULL"
        text description "nullable"
        varchar venue "NOT NULL"
        varchar category "NOT NULL"
        timestamptz event_date "NOT NULL"
        numeric price "NUMERIC(10,2) >= 0"
        integer total_seats ">= 0"
        integer available_seats "0..total_seats"
        timestamptz created_at "NOT NULL"
        timestamptz updated_at "NOT NULL"
    }

    bookings {
        uuid id PK "gen_random_uuid()"
        uuid user_id FK "REFERENCES users(id) ON DELETE RESTRICT"
        uuid event_id FK "REFERENCES events(id) ON DELETE RESTRICT"
        integer tickets "> 0"
        numeric unit_price "NUMERIC(10,2) >= 0"
        numeric total_price "NUMERIC(10,2) >= 0"
        varchar status "CONFIRMED | CANCELLED"
        timestamptz booked_at "NOT NULL"
        timestamptz cancelled_at "nullable"
        timestamptz updated_at "NOT NULL"
    }

    schema_migrations {
        text filename PK "Migration file name"
        text checksum "SHA-256 hex digest"
        timestamptz applied_at "NOT NULL"
    }
```

---

## Tables, Keys, and Constraints

### 1. `users` (`001_create_users.sql`)
Stores registered accounts and role assignments.
- **Primary Key:** `id UUID DEFAULT gen_random_uuid()` (PostgreSQL 16 built-in UUID generator, no extension required).
- **Case-insensitive Email Uniqueness:** `CREATE UNIQUE INDEX users_email_lower_unique ON users (LOWER(email))` prevents duplicate accounts regardless of letter casing (`Alice@example.com` vs `alice@example.com`) without duplicating a case-sensitive unique index.
- **Role Guard:** `role VARCHAR(20) NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN'))` ensures registrations default to `'USER'` and invalid roles are rejected at the database level.
- **Required Fields & Security:** Non-empty `CHECK (char_length(trim(...)) > 0)` constraints on `name` and `email`, `password_hash TEXT NOT NULL` (never plaintext passwords), and `TIMESTAMPTZ` audit columns.

### 2. `events` (`002_create_events.sql`)
Stores ticketed events, pricing, and capacity.
- **Primary Key:** `id UUID DEFAULT gen_random_uuid()`.
- **Unique Event Code:** `event_code VARCHAR(50) NOT NULL UNIQUE` enforces unique codes (`events_event_code_key`).
- **Exact Monetary Storage:** `price NUMERIC(10, 2) NOT NULL CHECK (price >= 0)` prevents JavaScript/SQL floating-point rounding drift and allows free (`0.00`) events while rejecting negative prices.
- **Seat Inventory Invariants:** `total_seats INTEGER NOT NULL CHECK (total_seats >= 0)` and `available_seats INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats)` guarantee available seats can never drop below zero or exceed total capacity.
- **Past Event Dates Allowed in Schema:** `event_date TIMESTAMPTZ NOT NULL` intentionally has no `event_date > NOW()` `CHECK` constraint because valid upcoming events naturally become past events over time; booking cutoff rules are enforced in the service layer.

### 3. `bookings` (`003_create_bookings.sql`)
Stores ticket orders and historical pricing snapshots.
- **Primary Key:** `id UUID DEFAULT gen_random_uuid()`.
- **Relationships & Deletion Policy (`ON DELETE RESTRICT`):**
  - One `users` row can own many `bookings`; one `events` row can have many `bookings`.
  - There is **no** `UNIQUE (user_id, event_id)` constraint, so a user may place multiple separate bookings for the same event.
  - Both `user_id REFERENCES users(id) ON DELETE RESTRICT` and `event_id REFERENCES events(id) ON DELETE RESTRICT` forbid deleting any user or event that has booking records, preserving historical financial and audit data instead of silently cascading deletions.
- **Ticket & Monetary Checks:** `tickets > 0`, `unit_price >= 0`, `total_price >= 0` (`NUMERIC(10, 2)`).
- **Historical Price Preservation:** Capturing `unit_price` and `total_price` at booking time keeps past booking records accurate even if an admin later updates `events.price`.
- **Status & Cancellation Timestamp Invariant:**
  ```sql
  CHECK (
    (status = 'CONFIRMED' AND cancelled_at IS NULL)
    OR (status = 'CANCELLED' AND cancelled_at IS NOT NULL)
  )
  ```
  ensures `'CONFIRMED'` bookings never store a `cancelled_at` timestamp and `'CANCELLED'` bookings always record when cancellation happened.

---

## Indexes (`004_create_indexes.sql`)

| Index Name | Target | Purpose |
| --- | --- | --- |
| `idx_events_event_date` | `events (event_date)` | Speeds up upcoming event sorting (`event_date > NOW()`) and date-range filters. |
| `idx_events_category_event_date` | `events (LOWER(category), event_date)` | Optimizes case-insensitive category filtering ordered by event date. |
| `idx_events_venue_lower` | `events (LOWER(venue))` | Accelerates case-insensitive venue lookups and prefix matches. |
| `idx_events_price` | `events (price)` | Optimizes minimum/maximum ticket price range queries. |
| `idx_bookings_user_id_booked_at` | `bookings (user_id, booked_at DESC)` | Serves user booking history (`GET /api/bookings/me`) newest first. |
| `idx_bookings_event_id_status` | `bookings (event_id, status)` | Supports event booking lookups and status filtering (e.g., before event deletion). |

- **No redundant indexes:** Primary keys (`users_pkey`, `events_pkey`, `bookings_pkey`) and unique indexes (`users_email_lower_unique`, `events_event_code_key`) are not duplicated.
- **Partial text search note:** Ordinary B-tree indexes accelerate exact, prefix (`LIKE 'term%'`), and range queries. Substring searches (`ILIKE '%term%'`) perform sequential scans on small datasets and would require a `pg_trgm` GIN index only if catalog volume grows significantly (not enabled now to avoid unapproved PostgreSQL extensions).

---

## Automated SQL Migrations, Seeding, and Isolation

### Migration Runner (`backend/src/database/migration-runner.ts` & `backend/scripts/migrate.ts`)
1. Checks out a single `PoolClient` from `pg.Pool` so session state stays consistent.
2. Acquires a PostgreSQL session advisory lock (`SELECT pg_advisory_lock(748291034)`) to block concurrent migration runs during multi-instance deployments.
3. Ensures `schema_migrations (filename TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())` exists.
4. Validates filenames (`NNN_description.sql`), sorts deterministically by numeric prefix, and compares SHA-256 checksums for already-applied files (aborting immediately if an applied migration was altered).
5. Executes each pending migration inside `BEGIN` → SQL → `INSERT INTO schema_migrations` → `COMMIT` (or `ROLLBACK` on error, halting subsequent migrations).
6. Releases the advisory lock (`pg_advisory_unlock`) and returns the pool client in `finally`.

### Migrations vs. Seeding vs. Admin Creation
- **Migrations (`npm run db:migrate`):** Schema structure only; safe and mandatory in development, test, and production before app startup.
- **Seeding (`npm run db:seed` via `backend/scripts/seed.ts`):** Development-only sample events using `ON CONFLICT (event_code) DO NOTHING` so repeated runs never duplicate rows, reset `available_seats`, or overwrite bookings. Explicitly refuses `NODE_ENV=production` and creates no demo user or admin credentials.
- **Admin Creation:** Handled separately via a dedicated provisioning script in the authentication phase (never hardcoded into migrations or demo seeds).

### Test Isolation & Concurrency Readiness
- `NODE_ENV=test` connects strictly to `TEST_DATABASE_URL` (`seatflux_test`), enforced in both `tests/setup.ts` and `src/config/database.ts`.
- Database constraints (`available_seats >= 0`, `status`/`cancelled_at` checks) act as the final safety net against negative inventory, while Phase 3 booking and cancellation services will wrap seat updates and booking inserts/cancellations inside explicit PostgreSQL transactions (`BEGIN` / conditional atomic `UPDATE` / `SELECT ... FOR UPDATE` / `COMMIT` / `ROLLBACK`) using a single `PoolClient`.
