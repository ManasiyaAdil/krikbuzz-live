# Walkthrough Guide — Krikbuzz Live (Through Phase 7)

## Key Phase 7 Additions
1. **`frontend/src/components/MatchCharts.tsx`**: Real-data **Runs per Over**, **Cumulative Total** SVG polyline, and **Scoring Mix** visualizations derived strictly from stored balls.
2. **`frontend/src/index.css`**: Reusable `:root` CSS design tokens, reduced-motion safety, and `.dark-scroll` / `.no-scrollbar` utilities.
3. **`frontend/src/App.tsx`**: Route-level `React.lazy` code splitting (`index`: `259.65 kB` / `76.22 kB` gzip).
4. **`backend/src/ai/gemini.provider.ts` & `grounding.ts`**: Micro-batched commentary (`batchSize=6`, **6× fewer requests**), cross-ball `validateBatchedCommentary()`, attribution swap & `>10` wicket checks.
5. **`scripts/check-secrets.cjs` & `.github/workflows/ci.yml`**: Redacted secret scan run locally and in CI.
