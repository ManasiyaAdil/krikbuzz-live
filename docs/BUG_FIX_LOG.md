# Bug Fix Log — Krikbuzz Live

Genuine discovered issues and verified fixes only. Do not invent entries.

| Date | Phase | Discovery | Root Cause | Fix | Verification |
|---|---|---|---|---|---|
| 2026-12-21 | Phase 1 | Initial frontend `package.json` omitted explicit `vite` devDependency | Relied on transitive resolution from `@vitejs/plugin-react` | Added `"vite": "^6.2.2"` directly to `frontend/package.json` | Verified during workspace install & `vite build` |
| 2026-12-21 | Phase 1 | `tsc --noEmit` failed with `TS6059` on `../tests/backend/*.ts` | `backend/tsconfig.json` had `rootDir: "."` while including sibling `../tests/backend` | Set `rootDir: ".."` in `backend/tsconfig.json` while keeping `rootDir: "./src"` in `backend/tsconfig.build.json` | `npm -w backend run typecheck` exited 0 |
| 2026-12-21 | Phase 1 | Frontend `tsc -b` failed to resolve React types when `paths: { "*": ... }` was added; Vitest failed to load `bcryptjs`/`supertest` and `../tests/frontend/setup.ts` | Wildcard `paths` matched JS modules before `@types/*`, sibling `tests/` sat outside nested `node_modules/`, and `server.fs.allow` was placed under `test` instead of Vite top-level config | Converted repo to npm workspaces (`"workspaces": ["backend", "frontend"]`), removed wildcard `paths`, moved `server.fs.allow` to top-level in Vitest configs | `npm run typecheck`, `npm test`, and `npm run build` all exited 0 |
| 2026-12-21 | Phase 1 | PowerShell `Out-File -Encoding utf8` adds a UTF-8 BOM to `migration.sql` | Default behavior of Windows PowerShell 5.1 | Rewrote `backend/prisma/migrations/20261221000000_init/migration.sql` as UTF-8 without BOM | Verified file bytes written cleanly |
| 2026-12-21 | Phase 1 | Browser check reported `GET /favicon.ico 404` and React Router v7 future-flag warnings | No favicon asset linked in `index.html`; `BrowserRouter`/`MemoryRouter` omitted v7 future flags | Added original `frontend/public/favicon.svg`, linked it in `frontend/index.html`, enabled `v7_startTransition` and `v7_relativeSplatPath` flags | Re-ran frontend unit tests & production build cleanly (warnings removed) |
