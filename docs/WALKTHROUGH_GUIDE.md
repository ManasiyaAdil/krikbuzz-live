# Walkthrough Guide — Krikbuzz Live (Through Phase 6)

## Key Phase 6 Files
1. **`backend/src/ai/gemini.provider.ts`**: Official `@google/genai` `3.12.0` (`gemini-3.5-flash-lite`) with separate per-task concurrency limits (`moderation`, `commentary`, `ask`, `summary`).
2. **`backend/src/ai/grounding.ts`**: Semantic fact validators rejecting invented shot zones, crowds, speeds, contradictory wickets/extras, `"1 runs"`, and mathematically impossible boundary claims (`N sixes` × 6 > runs).
3. **`backend/src/services/commentary.service.ts`**: Async queue, exponential backoff, circuit breaker, daily budget, recovery, and idempotent WS `commentary_updated` (`ballSeq`, no `seq`).
4. **`backend/src/services/facts.service.ts` & `ask.service.ts`**: Cycle-isolated PostgreSQL match facts engine + exact `POST /api/matches/:id/ask` with prompt-injection/secret refusals.
5. **`backend/src/services/summary.service.ts`**: Async 3-highlight grounded `InningsSummary` generator (G2) with WS `innings_summary` event and startup recovery.
6. **`frontend/src/components/AskMatchPanel.tsx` & `InningsSummaryPanel.tsx`**: Accessible Q&A card with suggested chips/refusals/retry and 3-highlight summary viewer.
