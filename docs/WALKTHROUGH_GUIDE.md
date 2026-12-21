# Walkthrough Guide — Krikbuzz Live (Phase 1)

This guide helps explain the Phase 1 codebase quickly during interviews or evaluations.

## Key Files to Know
1. **`backend/src/app.ts`**: Express factory applying Helmet, CORS allowlist, request IDs, JSON limit, logging, `/api` routes, 404, and centralized error handler.
2. **`backend/src/services/auth.service.ts`**: Signup (hashes password with bcrypt, always assigns `role: "fan"`), login (constant error message on failure), and `getCurrentUser`.
3. **`backend/src/services/token.service.ts`**: HS256 JWT signing & verification with `issuer` and `audience` checks.
4. **`backend/src/middleware/auth.middleware.ts`**: Extracts Bearer token, verifies JWT, reloads authoritative user role from DB, and enforces `requireRole('admin')`.
5. **`backend/prisma/schema.prisma`**: Full relational model including `MatchCycle` to isolate looping demo matches without resetting `Ball.seq`.
6. **`frontend/src/context/AuthContext.tsx`**: Manages token storage and calls `GET /api/auth/me` on app load to hydrate the real authenticated user.

## Demo Flow (Once PostgreSQL is Running)
1. Start Postgres (`docker compose up -d postgres` or local PostgreSQL).
2. Run `npm run db:deploy` and `npm run db:seed`.
3. Provision an admin with `npm run db:create-admin`.
4. Start backend (`npm run dev:backend`) and frontend (`npm run dev:frontend`).
5. Show `GET /api/health` returning `{"status":"ok"}`.
6. Sign up on `/signup`, verify profile shows role `fan`, confirm `/admin` is denied (`403` on backend).
7. Log in as the provisioned admin and verify `/admin` renders `authorized` from `GET /api/admin/status`.
