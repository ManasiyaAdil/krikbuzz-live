import type { MatchScorecard, MatchSummary } from '../types/match';

const STORAGE_KEY = 'krikbuzz_offline_scorecard_v1';

export interface CachedScorecardSnapshot {
  matchId: string;
  cycleNumber: number | null;
  lastSeq: number;
  syncedAt: string;
  match: MatchSummary | null;
  scorecard: MatchScorecard;
}

/**
 * Stores ONLY public scorecard snapshot metadata for offline viewing.
 * NEVER stores JWT tokens, passwords, admin responses, or private prediction history.
 */
export function saveOfflineScorecard(snapshot: CachedScorecardSnapshot): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or restricted mode failures
  }
}

export function loadOfflineScorecard(matchId: string): CachedScorecardSnapshot | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedScorecardSnapshot>;
    if (!parsed || parsed.matchId !== matchId || !parsed.scorecard || !parsed.syncedAt) {
      return null;
    }
    return parsed as CachedScorecardSnapshot;
  } catch {
    return null;
  }
}
