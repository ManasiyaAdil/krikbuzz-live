# Architecture — Krikbuzz Live

## Overview
Krikbuzz Live uses a clean, modular full-stack architecture separating the React SPA frontend, Express API backend, PostgreSQL persistence layer (via Prisma ORM), and planned WebSocket/Redis/AI services.

```mermaid
flowchart LR
  Browser["React + Vite Frontend"] -->|REST HTTPS / JSON| API["Express API (TypeScript)"]
  Browser -.->|Phase 3: Native WS| WS["ws Server"]
  API --> AuthMW["Auth & RBAC Middleware"]
  AuthMW --> Services["Domain Services"]
  Services --> Repos["Repository Layer (Prisma)"]
  Repos --> PG[("PostgreSQL")]
  WS -.-> Redis[("Redis Pub/Sub (Phase 8)")]
  Services -.-> AI["AI Provider Abstraction (Gemini)"]
```

## Backend Layering (`backend/src/`)
1. **Config (`config/`)**: Zod-validated environment configuration (`env.ts`) and secret-redacting JSON logger (`logger.ts`).
2. **Middleware (`middleware/`)**: Request ID assignment, Helmet security headers, CORS allowlist, auth rate limiter, Zod validation, JWT authentication + DB role verification, 404 handler, and centralized error handler.
3. **Routes (`routes/`)**: Thin HTTP route declarations mapping paths to middleware and controllers.
4. **Controllers (`controllers/`)**: Translate validated HTTP requests into service calls and exact contract responses.
5. **Services (`services/`)**: Business logic (`AuthService`, `TokenService`). Enforces security rules such as always assigning `role: "fan"` on public signup.
6. **Repositories (`repositories/`)**: Parameterized PostgreSQL queries via Prisma behind clean interfaces (`UserRepository`) enabling isolated unit testing without replacing PostgreSQL in production.

## Frontend Layering (`frontend/src/`)
- **Context (`context/AuthContext.tsx`)**: Manages JWT token persistence and server-verified session hydration (`GET /api/auth/me`).
- **API Client (`lib/api.ts`)**: Typed `fetch` wrapper with centralized error handling (`ApiError`).
- **Components (`components/`)**: Original brand mark, accessible responsive Navbar, StatusBadge, ProtectedRoute UX guard.
- **Pages (`pages/`)**: `HomePage`, `LoginPage`, `SignupPage`, `ProfilePage`, `AdminPage`, `NotFoundPage`.

## Database Design (PostgreSQL + Prisma)
Core relational models defined in `backend/prisma/schema.prisma`:
- `User` (`email` unique, `password_hash`, `role` enum `fan | admin`)
- `Team`, `Player` (fictional squads for simulated match)
- `Match` (string PK allowing exact `"demo"`, `current_seq` monotonically increasing across restarts and match loops)
- `MatchCycle` (separates each demo loop internally so scorecards, innings, and predictions never collide)
- `Innings` (one per cycle and innings number, tracks legal balls, wickets, runs, extras, striker/non-striker/bowler)
- `Ball` (`@@unique([matchId, seq])`, ordered replay index)
- `Prediction` (`@@unique([userId, matchCycleId, inningsNumber, overNumber])`, locked atomically in Phase 4)
- `ChatMessage` (indexed for match history and rolling rate limit)
- `InningsSummary` (stores 3 grounded highlights per innings in Phase 6)

## Security Boundaries
- Backend enforces all authentication, role checks, validation, and data integrity.
- Client-supplied `role` fields are ignored/stripped on public signup and hardcoded to `fan`.
- `authenticate` middleware verifies JWT signature, issuer, audience, algorithm (`HS256`), and reloads the user's authoritative role from the database.
- Errors never leak stack traces or secrets in production responses.
- Frontend `ProtectedRoute` is for UX convenience only; security relies solely on backend middleware.
