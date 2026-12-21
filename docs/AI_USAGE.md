# AI Usage Log — Krikbuzz Live

Honest record of where AI assisted development, how code was reviewed/verified, and where deterministic logic is intentionally preferred.

## Phase 1
- **Where AI assisted:** Scaffolding repository layout, writing TypeScript Express boilerplate, Prisma schema drafting, React/Tailwind responsive UI shell, unit test suites, and documentation templates.
- **Why AI was used:** Accelerate clean boilerplate setup so focus remains on correctness, security boundaries, and thorough verification before the competition deadline.
- **Manual review checklist (to be completed by developer):**
  - Review `backend/prisma/schema.prisma` unique constraints and `MatchCycle` isolation.
  - Review `backend/src/services/auth.service.ts` role lock (`role: 'fan'`).
  - Review `backend/src/middleware/auth.middleware.ts` DB role re-check.
  - Review `backend/prisma/create-admin.ts` credential handling.
- **How generated code was verified:** Automated checks run in terminal (`prisma validate`, `prisma generate`, `tsc --noEmit`, `vitest run`, `vite build`, and live browser checks). Live PostgreSQL migration/integration verification is explicitly marked pending until PostgreSQL is installed locally.
- **Where deterministic logic was preferred over AI:**
  - All authentication, password hashing (bcrypt), JWT signing/verification, role checks, and input validation (Zod).
  - Database constraints and future cricket scoring, run-rate math, prediction locking, and chat rate limiting.
  - No Gemini/LLM calls exist in Phase 1.

## Phase 2
- **Where AI assisted:** Pure cricket rules engine (`rules.ts`, `stats.ts`, `events.ts`), transactional `PrismaMatchRepository` with row locking, `MatchSimulatorScheduler`, match/replay/scorecard/simulate REST handlers, React live scoreboard + `ScorecardPanel`, unit/API/integration tests, and documentation updates.
- **How generated code was verified:** `tsc --noEmit` (backend + frontend), 34/34 backend tests (including live isolated `krikbuzz_test` Neon DB concurrency/rollback/restart/full-cycle tests), 5/5 frontend tests, production builds, 65s live soak + 32s optimized soak, backend restart continuity test, and live desktop/mobile browser verification (including fixing a discovered mobile table overflow).
- **Where deterministic logic was preferred over AI:**
  - 100% of cricket scoring, overs formatting, CRR/RRR/SR/Econ math, strike rotation, dismissal validation, sequence allocation, and ball-by-ball descriptions (`descriptionSource: "deterministic"`, `isAiGenerated: false`). No LLM calls exist in Phase 2.
