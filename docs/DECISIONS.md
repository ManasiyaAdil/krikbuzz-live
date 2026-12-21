# Architecture & Technical Decisions — Krikbuzz Live

## ADR-001: Express 4 + Strict TypeScript
- **Decision:** Use `express@4.21.2` with strict TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`).
- **Why:** Stable ecosystem compatibility with `helmet`, `cors`, `express-rate-limit`, `supertest`, and `@types/express`.

## ADR-002: Prisma 6 + PostgreSQL
- **Decision:** Pin Prisma `^6.5.0` with PostgreSQL datasource and explicit relational models.
- **Why:** Mature `prisma-client-js` generator, strong transaction support for Phase 2/4 concurrency, and predictable migration SQL generation. No SQLite or in-memory fallback is substituted for PostgreSQL.

## ADR-003: `bcryptjs` for Password Hashing
- **Decision:** Use pure-JavaScript `bcryptjs` (cost factor 12 in production/admin script, 4 in unit tests).
- **Why:** Produces standard bcrypt hashes compatible with `bcrypt.compare` without requiring native C++ build tools (`node-gyp` / Python / MSVC) on Windows developer machines or minimal containers.

## ADR-004: Separate `MatchCycle` Identity from Public Match ID `"demo"`
- **Decision:** Keep `Match.id = "demo"` stable forever with monotonically increasing `currentSeq`, while each loop creates a new `MatchCycle` row linked to its own `Innings`, `Ball`, and `Prediction` rows.
- **Why:** Prevents prediction identity collisions and scorecard corruption when the continuously looping demo match restarts, without ever resetting WebSocket replay sequence numbers.

## ADR-005: Repository Injection for Testability
- **Decision:** `createApp()` accepts an optional `userRepository` implementation defaulting to `PrismaUserRepository`.
- **Why:** Enables fast, honest unit testing of HTTP/auth/security/RBAC layers when PostgreSQL isn't running locally, while keeping `server.ts` strictly bound to PostgreSQL and clearly isolating live DB tests in `tests/backend/db.integration.test.ts`.

## ADR-006: Zod 3 + Explicit Env Validation
- **Decision:** Validate request bodies and startup env vars with Zod. Public signup omits `role` and service layer hardcodes `role = 'fan'`.
- **Why:** Prevents privilege escalation and fails fast on weak or missing `JWT_SECRET`, while keeping `GEMINI_API_KEY` and `REDIS_URL` optional in Phase 1.

## ADR-007: Fictional Teams & Honest Phase 1 UI
- **Decision:** Seed two original fictional teams (**Deccan Volt** and **Coastal Titans**) with 11 fictional players each. Phase 2–6 UI modules are marked as upcoming rather than mocked with fake live scores.
- **Why:** Avoids trademark/impersonation issues and satisfies engineering honesty guidelines.
