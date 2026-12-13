# SeatFlux

Every Seat. Every Experience.

SeatFlux is an event ticket booking API built for the Incubyte TDD assessment. It uses Express, TypeScript, PostgreSQL, and native SQL.

## Run the backend

Use Node.js 22.12 or newer in the 22.x line, or Node.js 24 LTS, for the backend and test tooling.

1. Start the existing PostgreSQL service with `docker compose up -d postgres` from the repository root.
2. Copy `backend/.env.example` to `backend/.env`. Set a random `JWT_SECRET` of at least 32 characters and confirm the development and test database URLs.
3. From `backend/`, run `npm ci`, `npm run db:migrate`, and `npm run dev`.
4. Check `GET http://localhost:5000/api/health`. Use `npm run db:create-admin` to provision an admin for event management.

The [API integration guide](docs/api-documentation.md) covers authentication, payloads, errors, and frontend CORS. The [OpenAPI contract](docs/openapi.yaml) can be imported into Swagger UI. The [development log](docs/development-log.md) records TDD and verification checkpoints.

Run `npm test` or `npm run test:coverage` from `backend/` with the isolated `seatflux_test` database available. Use `npm run typecheck`, `npm run lint`, and `npm run build` for static checks and the production build.

## My AI Usage

I used Gemini in Google Antigravity during the initial backend development through the Phase 6 service checkpoint. I then used OpenAI Codex to review the handover, complete the admin inventory endpoint, verify concurrency, harden the backend, and prepare the API contract. The local commits record contributions with `Co-authored-by` trailers. The original AI conversations are separate submission materials.


## Deployment & CI/CD

- **CI:** `.github/workflows/ci.yml` runs backend (`typecheck`, `lint`, `test:coverage`, `build`) and frontend (`typecheck`, `lint`, `test`, `build`) on pushes/PRs to `main`.
- **Cloud Stack:** Neon PostgreSQL + Render (`render.yaml`) + Vercel (`frontend/vercel.json`).
- See [docs/deployment.md](docs/deployment.md) for full setup and environment variable instructions.
