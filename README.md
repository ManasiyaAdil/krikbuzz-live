# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 1 (Foundation, Database Schema, Auth & UI Shell)

Implemented in Phase 1:
- Monorepo layout (`frontend/`, `backend/`, `tests/`, `docs/`, `.github/`)
- Express + strict TypeScript backend with Helmet, restricted CORS, rate limiting, Zod validation, structured JSON logging, and centralized error handling
- PostgreSQL + Prisma ORM schema (all core models, unique constraints, indexes) and offline-generated initial SQL migration
- Idempotent seed script (`demo` match + 2 fictional teams with 11 fictional players each — no fake users/chat/predictions)
- Secure admin provisioning script reading from env vars or interactive input (no hardcoded passwords)
- Exact endpoints: `GET /api/health`, `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/admin/status`
- React + Vite + TypeScript + Tailwind CSS mobile-first shell with live `/api/health` check, Signup, Login, Profile, and Admin RBAC verification pages
- Unit tests (Vitest + Supertest + React Testing Library) and CI workflow

**Not yet implemented (scheduled):**
- Phase 2: Cricket simulation engine & scoreboard (`POST /api/matches/:id/simulate`, `GET /api/matches`)
- Phase 3: Native WebSocket (`/ws?matchId=demo&since=0`), replay, heartbeat
- Phase 4: Predictions & leaderboard
- Phase 5: Fan chat, rate limit (5/10s), AI moderation (HTTP 422)
- Phase 6: AI commentary, Ask the Match, innings summary
- Phase 7–9: Complete UX, Redis scaling, bonus features, performance & deployment

## Quick Start (Local)

### Prerequisites
- Node.js >= 20 (tested with v22.13.1)
- npm >= 10
- PostgreSQL 16 (via Docker Compose or local PostgreSQL installation)

### 1. Environment Setup
Copy `.env.example` to `backend/.env` and fill in `DATABASE_URL` and a strong `JWT_SECRET`:
```bash
cp .env.example backend/.env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Optionally copy frontend variables to `frontend/.env`:
```env
VITE_API_URL=http://localhost:4000
VITE_WS_URL=ws://localhost:4000/ws
```

### 2. Start PostgreSQL (with Docker Compose)
```bash
docker compose up -d postgres
```

### 3. Install, Migrate & Seed
```bash
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
```

### 4. Provision an Admin Account (Optional)
```bash
# PowerShell
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="YourStrongPassword123!"
$env:ADMIN_NAME="Match Admin"
npm run db:create-admin
```

### 5. Run Dev Servers
```bash
# Terminal 1
npm run dev:backend

# Terminal 2
npm run dev:frontend
```

Backend: `http://localhost:4000` (health check: `http://localhost:4000/api/health`)
Frontend: `http://localhost:5173`

## Scripts
- `npm run typecheck` — strict TypeScript checks across backend & frontend
- `npm test` — runs backend & frontend Vitest suites
- `npm run build` — production builds for backend & frontend
- `npm run db:validate` — validates Prisma schema
- `npm run db:generate` — generates Prisma Client
- `npm run db:deploy` — applies migrations to PostgreSQL
- `npm run db:seed` — idempotently seeds teams, players, and `demo` match

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [AI Usage](docs/AI_USAGE.md)
- [Bug Fix Log](docs/BUG_FIX_LOG.md)
- [Test Report](docs/TEST_REPORT.md)
- [Walkthrough Guide](docs/WALKTHROUGH_GUIDE.md)
- [Deployment](docs/DEPLOYMENT.md)
