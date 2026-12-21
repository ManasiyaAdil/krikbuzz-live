# Walkthrough Guide — Krikbuzz Live (Through Phase 5)

## Key Phase 5 Files
1. **`backend/src/ai/provider.ts`**: Reusable `AiProvider` interface, Zod `moderationResultSchema`, and `AiProviderUnavailableError`.
2. **`backend/src/ai/deterministic-moderation.ts`**: NFKC + zero-width normalization, high-confidence EN/HI/Hinglish/obfuscated abuse check, and prompt-injection detector.
3. **`backend/src/ai/gemini.provider.ts`**: Official `@google/genai` `3.12.0` provider (`gemini-3.5-flash-lite`), lazy ESM import, structured JSON output, timeout/retry/semaphore, fail-closed errors.
4. **`backend/src/chat/rate-limiter.ts`**: True rolling 5-per-10s sliding-window limiter behind Redis-ready `ChatRateLimiter`.
5. **`backend/src/services/chat.service.ts` & `repositories/chat.repository.ts`**: 9-step moderation pipeline, approved-only DB persistence, match-isolated cursor pagination.
6. **`frontend/src/components/ChatPanel.tsx` & `hooks/useMatchWebSocket.ts`**: XSS-safe plain-text chat UI (`422` clear, `429`/`503` text preservation), non-ball `chat` WS merge/dedup by ID.
