# SeatFlux — Ticket Booking & Concurrency Design

SeatFlux enforces oversell-proof, atomic ticket bookings directly inside PostgreSQL using single-client transactions, pessimistic row-level locking (`SELECT ... FOR UPDATE`), post-lock `clock_timestamp()` checks, fixed-point `NUMERIC(10, 2)` multiplication, and JWT-scoped history isolation.

---

## Booking Architecture

HTTP booking requests flow through dedicated Express layers:

1. Routes ([event.routes.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/routes/event.routes.ts), [booking.routes.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/routes/booking.routes.ts)) enforce [authenticate](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/middleware/auth.middleware.ts#L22).
2. Controller ([booking.controller.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/controllers/booking.controller.ts)) extracts `req.user.id` and delegates parameter/body parsing to [booking.validator.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/validators/booking.validator.ts).
3. Service ([booking.service.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/services/booking.service.ts)) enforces positive integer invariants, maps `PublicBooking` / `BookingHistoryItem` DTOs, and sanitizes internal errors.
4. Repository ([booking.repository.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/repositories/booking.repository.ts)) executes transactional SQL over one checked-out `PoolClient` from [database.ts](file:///c:/Users/krish/Documents/Incubyte/seatflux/backend/src/config/database.ts).

---

## API Contracts

### 1. `POST /api/events/:id/book` (Authenticated `USER` or `ADMIN`)
- **Request:** `{ "tickets": 2 }` (`tickets` must be a JSON integer between `1` and `2147483647`; strict Zod rejects `userId`, `unitPrice`, `totalPrice`, `status`, or extra keys).
- **Success (`201 Created`):**
  ```json
  {
    "booking": {
      "id": "booking-uuid",
      "eventId": "event-uuid",
      "tickets": 2,
      "unitPrice": "499.99",
      "totalPrice": "999.98",
      "status": "CONFIRMED",
      "bookedAt": "2027-01-10T10:00:00.000Z"
    }
  }
  ```
- **Errors:** `400` (invalid event UUID, invalid `tickets`, or `NUMERIC(10, 2)` total overflow), `401` (missing/invalid/expired JWT), `404` (event not found), `409` (insufficient seats or event started/passed), `500` (sanitized internal failure).

### 2. `GET /api/bookings/me` (Authenticated `USER` or `ADMIN`)
- **Success (`200 OK`):** `{ "bookings": BookingHistoryItem[] }` (returns `[]` when empty).
- Each item contains `id`, `eventId`, `tickets`, `unitPrice`, `totalPrice`, `status` (`'CONFIRMED' | 'CANCELLED'`), `bookedAt`, `cancelledAt`, and nested `event` summary (`id`, `eventCode`, `name`, `venue`, `category`, `eventDate`), sorted `booked_at DESC, id DESC`.
- Includes both `CONFIRMED` and `CANCELLED` records and historical past events; never exposes other users' records, even to `ADMIN` accounts.

---

## Concurrent Booking Sequence

```mermaid
sequenceDiagram
    participant U1 as User A Request
    participant U2 as User B Request
    participant Repo as booking.repository.ts
    participant DB as PostgreSQL (events & bookings)

    par Simultaneous Booking Requests (5 seats remaining, 4 tickets each)
        U1->>Repo: createBooking(userA, eventId, 4)
        U2->>Repo: createBooking(userB, eventId, 4)
    end

    Repo->>DB: User A: BEGIN + SELECT ... FROM events WHERE id=$1 FOR UPDATE
    DB-->>Repo: User A acquires exclusive row lock (available_seats=5)

    Repo->>DB: User B: BEGIN + SELECT ... FROM events WHERE id=$1 FOR UPDATE
    Note over DB: User B blocks waiting on User A's row lock

    Repo->>DB: User A: SELECT (event_date <= clock_timestamp()) -> false
    Repo->>DB: User A: UPDATE events SET available_seats = available_seats - 4 WHERE ...
    Repo->>DB: User A: INSERT INTO bookings (..., status='CONFIRMED')
    Repo->>DB: User A: COMMIT
    DB-->>Repo: Lock released (committed available_seats=1)
    Repo-->>U1: 201 Created

    DB-->>Repo: User B acquires lock with latest committed row (available_seats=1)
    Repo->>Repo: Checks available_seats (1 < 4) -> insufficient seats
    Repo->>DB: User B: ROLLBACK
    Repo-->>U2: 409 Conflict
```

---

## Transaction Sequence, Locking & Safety Guarantees

1. **Single-Client Transaction Scope:** `createBooking` checks out one `PoolClient` via `getClient()`, runs `BEGIN`, executes all lock/check/update/insert statements on that client, and runs `COMMIT` (or `ROLLBACK` on any error) before `client.release()`.
2. **Row-Level Locking (`FOR UPDATE`):** Serializes concurrent bookings and concurrent admin metadata/price edits targeting the same event row across all backend instances without in-memory locks or Redis.
3. **Post-Lock Wall-Clock Check (`clock_timestamp()`):** Evaluates `event_date <= clock_timestamp()` strictly after acquiring `FOR UPDATE` (and again inside the conditional `UPDATE events ... WHERE id = $2 AND available_seats >= $1 AND event_date > clock_timestamp()`). Unlike `NOW()` / `CURRENT_TIMESTAMP` (which stay pinned to transaction start time), `clock_timestamp()` reflects real elapsed time spent waiting on a contested row lock.
4. **Defensive Inventory Guard:** Even after validation, `UPDATE events` re-checks `available_seats >= $1 AND event_date > clock_timestamp()` (`rowCount === 1` required), preserves `total_seats`, and relies on schema `CHECK (available_seats >= 0 AND available_seats <= total_seats)` as the final database invariant.
5. **Rollback Behavior:** Any failure (insufficient seats, started event, `22003` monetary overflow, or injected post-update test failure) executes `ROLLBACK`, reverting seat deductions cleanly and leaving zero partial booking rows.
6. **Price Snapshot Strategy:** Totals are computed in PostgreSQL (`($4::numeric(10, 2) * $3::integer)`) and returned as fixed-scale decimal strings (`"X.YY"`), avoiding JavaScript IEEE-754 floating-point drift. Both `unit_price` and `total_price` remain immutable snapshots inside `bookings`, unaffected by later admin `PUT /api/events/:id` price updates.

---

## Concurrency Verification Scenarios (`booking-concurrency.test.ts`)

| Scenario | Test Condition | Verified DB Outcome |
|---|---|---|
| A — Competing pair | 5 seats, two simultaneous 4-ticket requests | One `201`, one `409`; `available_seats = 1`; `1` booking |
| B — High contention | 10 seats, 20 simultaneous 1-ticket requests | `10` `201`s, `10` `409`s; `available_seats = 0`; `10` confirmed |
| C — Exact capacity | 6 seats, three simultaneous 2-ticket requests | Three `201`s; `available_seats = 0`; `3` confirmed |
| D — Mid-txn failure | Controlled exception after `UPDATE events` | Full `ROLLBACK`; original seats restored; `0` bookings |
| E — Start while locked | Event starts past `clock_timestamp()` under lock | Waiting request rejected `409`; inventory unchanged |
| F — Multi-event load | Concurrent bookings across two separate events | Independent seat counts preserved cleanly |
| G — Concurrent price edit | Simultaneous `POST .../book` and `PUT .../events/:id` | Persisted `(unit_price, total_price)` strictly consistent |

---

## Known Limitations & Phase 6 Considerations

- `GET /api/bookings/me` currently returns the full user history array without pagination (`limit`/`offset`).
- Rate limiting, CORS allowlist, and HTTP security headers remain pending for production hardening.
- **Phase 6 Integration Notes:**
  - `POST /api/bookings/:id/cancel` must verify ownership (`user_id = req.user.id`), run inside a single `PoolClient` transaction locking rows cleanly without deadlocking against booking transactions (lock target event or transition booking state atomically with `WHERE id = $1 AND user_id = $2 AND status = 'CONFIRMED'`), restore `available_seats += tickets`, and set `status = 'CANCELLED'` and `cancelled_at = NOW()`.
  - `POST /api/events/:id/add-seats` must update both `total_seats` and `available_seats` atomically under an event row lock.
