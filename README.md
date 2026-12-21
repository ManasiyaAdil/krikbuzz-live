# Krikbuzz Live

A real-time simulated cricket match centre built for the **Full Stack Developer — Build** track.

> **Disclaimer:** Krikbuzz Live simulates fictional teams (**Deccan Volt** vs **Coastal Titans**) and fictional players. Simulated scores are clearly labeled and are not real international cricket results.

## Current Status: Phase 7 (Product Design, Accessibility, Charts & AI Quality Hardening)

Implemented and verified through Phase 7 (real **`gemini-3.5-flash-lite`** API + Neon PostgreSQL 18.7):
- **Design & UX:** Reusable `:root` CSS design tokens, dark custom scrollbar, sticky Quick Section Jump bar (`Live`, `Momentum`, `Predictions`, `Scorecard`, `Chat`, `Ask AI`, `Summaries`) with `scroll-mt-32` clearance, single-row `RECENT DELIVERIES` strip, mobile `Swipe tables sideways →` cue, zero dev-phase labels on user-facing pages, and verified zero clipping across **`320px`, `390px`, `768px`, `1280px`, `1440px`**.
- **Real-Data Cricket Visualizations:** Lightweight zero-dependency `MatchCharts` panel (**Runs per Over**, **Cumulative Total** SVG polyline, **Scoring Mix**) computed strictly from stored ball deliveries.
- **Performance & Session Polish:** Route-level `React.lazy` code splitting (initial match-centre bundle `259.65 kB` / `76.22 kB` gzip), eliminated stale-token unauthenticated `predictions/me` `401` console noise.
- **AI Quality & Quota Hardening:** Micro-batched commentary (`AI_COMMENTARY_BATCH_SIZE=6`, **6× fewer API calls** — verified live `6/6` in **1 Gemini call**), strict cross-ball `validateBatchedCommentary()`, batting/bowling attribution swap & `>10` wicket checks, admin-only `GET /api/matches/:id/ai-metrics`, and persisted-summary audit (`0` suspicious rows).
- **Security Guard:** `scripts/check-secrets.cjs` wired into GitHub Actions CI (`0` leaks across `141+` tracked files).

> **Secret Setup Rule:** Never paste real `DATABASE_URL`, `JWT_SECRET`, or `GEMINI_API_KEY` values into `.env.example`. Copy `.env.example` to `backend/.env` (gitignored) and fill credentials only there. Run `node scripts/check-secrets.cjs` before pushing.

**Not yet implemented (scheduled):**
- Phase 8: Redis pub/sub multi-instance scaling & bonus features
- Phase 9: Final security audit, public WSS 50-client benchmark, contract testing & deployment

## Quick Start (Local)
```powershell
Copy-Item .env.example backend\.env   # Fill DATABASE_URL & 32+ char JWT_SECRET
npm install
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev:backend                   # API + simulator + predictions + native /ws hub
npm run dev:frontend                  # Vite dev server at http://localhost:5173
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [API & WebSocket Contract](docs/API_CONTRACT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Decisions](docs/DECISIONS.md)
- [AI Usage](docs/AI_USAGE.md)
- [Bug Fix Log](docs/BUG_FIX_LOG.md)
- [Test Report](docs/TEST_REPORT.md)
- [Walkthrough Guide](docs/WALKTHROUGH_GUIDE.md)
- [Deployment](docs/DEPLOYMENT.md)
