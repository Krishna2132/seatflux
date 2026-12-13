# SeatFlux — Engineering Decisions

| Topic | Selected Approach | Alternatives Considered | Reasoning & Trade-offs |
|---|---|---|---|
| **Database** | PostgreSQL (`pg`) | In-memory / SQLite | ACID transactions, `CHECK` constraints, `TIMESTAMPTZ`, and `SELECT FOR UPDATE` row locking across instances. |
| **Data Access** | Native parameterized SQL | Prisma / TypeORM | Full visibility into SQL, exact `NUMERIC` arithmetic, explicit lock ordering, and zero ORM abstraction overhead. |
| **Type Safety & Validation** | Strict TypeScript + Zod | TypeScript-only / Joi | TS catches compile-time errors; Zod validates untrusted HTTP payloads at runtime and rejects unknown fields. |
| **Authentication** | Stateless JWT (`HS256`) + `bcrypt` | Session cookies / Passport.js | Lightweight, explicit algorithm/secret checks, `bcrypt` cost factor `12` with 72-byte UTF-8 guard. |
| **Authorization** | DB-backed `authenticate` + `requireRole` | Token-only claims | Re-reads current user role from DB; enforces booking ownership on cancellation (no admin bypass). |
| **Booking Concurrency** | `BEGIN` + `SELECT FOR UPDATE` + conditional `UPDATE` | Optimistic JS mutex / Redis | Prevents overselling when concurrent requests target the last seats; `clock_timestamp()` checks post-lock start time. |
| **Price Integrity** | `unit_price` & `total_price` snapshots in `bookings` | Dynamic join to `events.price` | Preserves historical booking amounts even if an admin updates `events.price` later. |
| **Cancellation Integrity** | Event-first lock + `status = 'CONFIRMED'` guard | Soft delete / client-supplied seats | Prevents double seat restoration on concurrent cancel requests; restores exact `booked_tickets`. |
| **Error Handling** | Centralized `error.middleware.ts` + `AppError` | Per-route try/catch responses | Consistent JSON error shape, safe HTTP status codes (`400/401/403/404/409/429/500`), no SQL/stack leaks. |
| **Frontend** | React + Vite + Tailwind + Context API | Next.js / Redux | Fast SPA build, typed `apiRequest` client, clean `AuthContext`/`ThemeContext`, reusable `Button`/`Modal`/`States`. |
| **Deployment** | Vercel + Render + Neon + GitHub Actions | Full Kubernetes / paid PaaS | Free-tier friendly HTTPS stack with automated CI (`typecheck`, `lint`, `tests`, `build`); trade-off is Render cold starts. |
| **Testing** | Vitest + Supertest + RTL + Playwright | Unit-only mocks | Real PostgreSQL (`seatflux_test`) integration + concurrency tests + E2E browser verification. |
