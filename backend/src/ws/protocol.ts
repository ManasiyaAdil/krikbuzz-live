import type { ExtraType, InningsStatus, MatchStatus, WicketType } from '@prisma/client';
import type { PredictionWindowInfo, RankedLeaderboardEntry } from '../predictions/rules';
import type { InningsSummaryDTO } from '../services/summary.service';

export interface WsScoreboardSnapshot {
  status: MatchStatus;
  cycleNumber: number;
  inningsNumber: number;
  inningsStatus: InningsStatus;
  battingTeamId: string;
  battingTeamName: string;
  battingTeamShortName: string;
  bowlingTeamId: string;
  bowlingTeamName: string;
  bowlingTeamShortName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  currentOverNumber: number;
  extras: number;
  wides: number;
  noBalls: number;
  runRate: number;
  targetRuns: number | null;
  requiredRunRate: number | null;
  remainingLegalBalls: number;
  lastCompletedResult: {
    cycleNumber: number;
    resultText: string | null;
    winnerTeamId: string | null;
  } | null;
}

/**
 * Canonical WebSocket delivery message shared by BOTH historical replay and live fan-out.
 * Mandated top-level fields: type = "ball" and increasing integer seq.
 */
export interface WsBallMessage {
  type: 'ball';
  seq: number;
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  innings: number;
  over: number;
  ballInOver: number;
  batterId: string;
  batterName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extraRuns: number;
  runs: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  description: string | null;
  descriptionSource: 'deterministic' | 'ai' | 'fallback';
  isAiGenerated: boolean;
  isReplay: boolean;
  createdAt: string;
  committedAt: string;
  broadcastAt: string;
  scoreboard?: WsScoreboardSnapshot;
}

export interface WsStatusMessage {
  type: 'replay_complete';
  matchId: string;
  lastSeq: number;
  replayedCount: number;
}

export interface WsErrorMessage {
  type: 'error';
  code: string;
  error: string;
}

/**
 * Non-ball realtime events (intentionally carry NO `seq` field so they never interfere
 * with ball replay cursors or deduplication).
 */
export interface WsPredictionWindowMessage {
  type: 'prediction_window';
  matchId: string;
  window: PredictionWindowInfo;
  updatedAt: string;
}

export interface WsLeaderboardUpdatedMessage {
  type: 'leaderboard_updated';
  matchId: string;
  leaderboard: RankedLeaderboardEntry[];
  updatedAt: string;
}

export interface WsChatMessage {
  type: 'chat';
  matchId: string;
  message: {
    id: string;
    userId: string;
    name: string;
    text: string;
    createdAt: string;
  };
}

/**
 * Non-ball commentary update referencing an existing delivery via `ballSeq`.
 * Intentionally carries NO top-level `seq` field so ball replay cursors never advance.
 */
export interface WsCommentaryUpdatedMessage {
  type: 'commentary_updated';
  matchId: string;
  ballSeq: number;
  commentary: string;
  source: 'ai' | 'fallback';
  model?: string | null;
}

export interface WsInningsSummaryMessage {
  type: 'innings_summary';
  matchId: string;
  summary: InningsSummaryDTO;
}

export type WsServerMessage =
  | WsBallMessage
  | WsStatusMessage
  | WsErrorMessage
  | WsPredictionWindowMessage
  | WsLeaderboardUpdatedMessage
  | WsChatMessage
  | WsCommentaryUpdatedMessage
  | WsInningsSummaryMessage;

export interface ParsedUpgradeParams {
  matchId: string;
  since: number;
}

const MATCH_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const NON_NEG_INT_RE = /^\d+$/;

/**
 * Validates the WebSocket upgrade request URL.
 * Exact supported endpoint: /ws?matchId=demo&since=0
 * - When `since` is omitted, defaults to 0 (full ordered replay from seq 1).
 * - Rejects malformed matchId or non-integer/negative/unsafe `since`.
 */
export function parseUpgradeRequest(
  rawUrl: string | undefined
): { ok: true; value: ParsedUpgradeParams } | { ok: false; status: number; message: string } {
  if (!rawUrl) {
    return { ok: false, status: 400, message: 'Missing WebSocket URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://localhost');
  } catch {
    return { ok: false, status: 400, message: 'Malformed WebSocket URL' };
  }

  if (parsed.pathname !== '/ws') {
    return { ok: false, status: 404, message: 'WebSocket endpoint not found' };
  }

  const matchId = (parsed.searchParams.get('matchId') ?? '').trim();
  if (!matchId || !MATCH_ID_RE.test(matchId)) {
    return { ok: false, status: 400, message: 'Query parameter "matchId" is required and must be valid' };
  }

  const rawSince = parsed.searchParams.get('since');
  let since = 0;
  if (rawSince !== null) {
    const trimmed = rawSince.trim();
    if (!NON_NEG_INT_RE.test(trimmed)) {
      return {
        ok: false,
        status: 400,
        message: 'Query parameter "since" must be a non-negative integer'
      };
    }
    const numeric = Number(trimmed);
    if (!Number.isSafeInteger(numeric) || numeric < 0) {
      return {
        ok: false,
        status: 400,
        message: 'Query parameter "since" must be a safe non-negative integer'
      };
    }
    since = numeric;
  }

  return { ok: true, value: { matchId, since } };
}
