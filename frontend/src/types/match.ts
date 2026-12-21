export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed';
export type InningsStatus = 'pending' | 'in_progress' | 'completed';
export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
}

export interface MatchSummary {
  id: string;
  title: string;
  formatLabel: string;
  isSimulated: boolean;
  status: MatchStatus;
  oversPerInnings: number;
  currentSeq: number;
  teamA: TeamSummary;
  teamB: TeamSummary;
  currentCycle: {
    id: string;
    cycleNumber: number;
    status: MatchStatus;
    targetRuns: number | null;
    resultText: string | null;
    winnerTeamId: string | null;
  } | null;
  currentInnings: {
    id: string;
    inningsNumber: number;
    status: InningsStatus;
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
  } | null;
  lastCompletedResult: {
    cycleNumber: number;
    resultText: string | null;
    winnerTeamId: string | null;
  } | null;
  updatedAt: string;
}

export interface BallItem {
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  seq: number;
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
  wicketType: string | null;
  dismissedPlayerId: string | null;
  description: string | null;
  descriptionSource: 'deterministic' | 'ai' | 'fallback';
  isAiGenerated: boolean;
  createdAt: string;
}

export interface BatterStat {
  playerId: string;
  name: string;
  battingOrder: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStat {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economyRate: number;
  isCurrentBowler: boolean;
}

export interface InningsScorecard {
  inningsNumber: number;
  status: InningsStatus;
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: number;
  wides: number;
  noBalls: number;
  runRate: number;
  batting: BatterStat[];
  bowling: BowlerStat[];
  fallOfWickets: Array<{
    wicketNumber: number;
    seq: number;
    overNumber: number;
    ballInOver: number;
    batterName: string;
    wicketType: string | null;
    scoreAtDismissal: string;
  }>;
}

export interface MatchScorecard {
  matchId: string;
  title: string;
  isSimulated: boolean;
  formatLabel: string;
  status: MatchStatus;
  currentSeq: number;
  cycleNumber: number;
  targetRuns: number | null;
  resultText: string | null;
  innings: InningsScorecard[];
}

export interface SimulateResponse {
  ball: BallItem;
  match: MatchSummary;
}

export type WsConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline' | 'error';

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

export interface WsBallMessage extends BallItem {
  type: 'ball';
  isReplay: boolean;
  committedAt: string;
  broadcastAt: string;
  scoreboard?: WsScoreboardSnapshot;
}

export interface WsReplayCompleteMessage {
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

export type PredictionBucket = '0-5' | '6-10' | '11+';
export type PredictionStatus = 'pending' | 'locked' | 'settled' | 'voided';

export interface PredictionWindowInfo {
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  currentInnings: number;
  currentOver: number;
  currentOverLocked: boolean;
  oversPerInnings: number;
  eligibleInnings: number | null;
  eligibleOver: number | null;
  isOpen: boolean;
  lockReason: string | null;
}

export interface PredictionItem {
  id: string;
  matchId: string;
  matchCycleId: string;
  cycleNumber: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: PredictionStatus;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  createdAt: string;
  lockedAt: string | null;
  settledAt: string | null;
}

export interface MyPredictionsResponse {
  predictions: PredictionItem[];
  totalPoints: number;
  correctCount: number;
  settledCount: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  correctCount: number;
  settledCount: number;
}

export interface LeaderboardResponse {
  scope: 'all' | 'current';
  cycleNumber: number | null;
  leaderboard: LeaderboardEntry[];
}

export interface WsPredictionWindowMessage {
  type: 'prediction_window';
  matchId: string;
  window: PredictionWindowInfo;
  updatedAt: string;
}

export interface WsLeaderboardUpdatedMessage {
  type: 'leaderboard_updated';
  matchId: string;
  leaderboard: LeaderboardEntry[];
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface ChatHistoryResponse {
  messages: ChatMessageItem[];
  nextCursor: string | null;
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

export interface AskMatchResponse {
  answer: string;
  source?: 'gemini_intent_db_facts' | 'deterministic_db_facts' | 'refused';
  cycleNumber?: number | null;
}

export interface InningsSummaryItem {
  id: string;
  inningsId: string;
  matchCycleId: string;
  cycleNumber: number;
  inningsNumber: number;
  battingTeamName: string;
  bowlingTeamName: string;
  totalRuns: number;
  wickets: number;
  overs: string;
  highlights: [string, string, string];
  source: 'ai' | 'fallback';
  model: string | null;
  generatedAt: string;
}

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
  summary: InningsSummaryItem;
}

export type WsServerMessage =
  | WsBallMessage
  | WsReplayCompleteMessage
  | WsErrorMessage
  | WsPredictionWindowMessage
  | WsLeaderboardUpdatedMessage
  | WsChatMessage
  | WsCommentaryUpdatedMessage
  | WsInningsSummaryMessage;
