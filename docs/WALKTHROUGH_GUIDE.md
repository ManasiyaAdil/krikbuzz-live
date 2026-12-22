# Walkthrough Guide — Krikbuzz Live (Through Phase 8)

## Key Phase 8 Additions
1. **`backend/src/ws/redis-transport.ts` & `redis/client.ts`**: Separate pub/sub + command Redis clients (TLS-ready), echo suppression by `originInstanceId`, all 6 realtime event types across instances.
2. **`backend/src/chat/redis-rate-limiter.ts` & `ai/quota.ts`**: Atomic Lua sliding-window `5/10s` limiter and shared atomic daily AI quota tracker.
3. **`backend/src/services/push.service.ts` & `routes/push.routes.ts`**: SSRF-safe HTTPS-only wicket Web Push (`web-push`), deduplicated by `(matchId, seq)`, cleans up `404`/`410` expired endpoints.
4. **`frontend/public/manifest.webmanifest`, `sw.js`, `icons/*.png`, `lib/offline-scorecard.ts`**: Installable PWA, app-shell cache (excludes sensitive routes), and public-only offline scorecard snapshot.
5. **`frontend/src/components/InstallAppButton.tsx`, `WicketPushToggle.tsx`, & Voice `AskMatchPanel.tsx`**: Genuine opt-in install button, push alert toggle, and Web Speech API (`en-IN`/`hi-IN`) voice input with editable transcript & TTS Listen.
