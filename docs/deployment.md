# SeatFlux — Cloud Deployment & CI/CD Guide

## 1. Architecture
- **Frontend:** Vercel (`frontend/`, Vite + React SPA with `vercel.json` rewrites)
- **Backend:** Render (`backend/`, Node.js 22 + Express + TypeScript via `render.yaml`)
- **Database:** Neon PostgreSQL (SSL-enabled `DATABASE_URL`)
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)

## 2. Neon PostgreSQL Setup
1. Create a Neon project and copy the pooled or direct SSL connection string (`?sslmode=require`).
2. Keep `seatflux_db` (local) and Neon (production) strictly separate. Never run automated tests against Neon.
3. Migrations run automatically on Render startup via `npm run db:migrate && npm start`.

## 3. Render Backend Configuration
- **Root Directory:** `backend`
- **Build Command:** `npm ci --include=dev && npm run build`
- **Start Command:** `npm run db:migrate && npm start`
- **Health Check:** `/api/health`
- **Required Environment Variables:**
  - `NODE_ENV=production`
  - `PORT=5000`
  - `DATABASE_URL=<neon-ssl-connection-string>`
  - `JWT_SECRET=<32+-char-random-secret>`
  - `JWT_EXPIRES_IN=1h`
  - `BCRYPT_SALT_ROUNDS=12`
  - `CORS_ORIGIN=<https://your-vercel-app.vercel.app>`

## 4. Vercel Frontend Configuration
- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variable:** `VITE_API_BASE_URL=<https://your-render-api.onrender.com/api>`
- **SPA Routing:** Configured in `frontend/vercel.json` so nested React Router paths work on refresh.

## 5. Free-Tier Limitations & Troubleshooting
- Render free web services spin down after inactivity (first request may take ~30–50s).
- If CORS errors occur, verify `CORS_ORIGIN` on Render matches the exact Vercel URL (no trailing slash).
