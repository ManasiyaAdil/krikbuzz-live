import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { loadOfflineScorecard, saveOfflineScorecard } from '../lib/offline-scorecard';
import type {
  BallItem,
  ChatMessageItem,
  InningsSummaryItem,
  LeaderboardEntry,
  MatchScorecard,
  MatchSummary,
  PredictionWindowInfo,
  WsBallMessage,
  WsConnectionState,
  WsServerMessage
} from '../types/match';

const MAX_CLIENT_BALL_HISTORY = 150;
const MAX_CLIENT_CHAT_HISTORY = 120;
const BASE_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 15_000;

function resolveWsBaseUrl(): string {
  const configured = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const apiBase = api.baseUrl.replace(/\/+$/, '');
  if (apiBase.startsWith('https://')) return `${apiBase.replace('https://', 'wss://')}/ws`;
  return `${apiBase.replace('http://', 'ws://')}/ws`;
}

function mergeOrderedBalls(prev: BallItem[], incoming: BallItem[]): BallItem[] {
  const bySeq = new Map<number, BallItem>();
  for (const b of prev) bySeq.set(b.seq, b);
  for (const b of incoming) bySeq.set(b.seq, b);
  const sorted = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  return sorted.length > MAX_CLIENT_BALL_HISTORY
    ? sorted.slice(sorted.length - MAX_CLIENT_BALL_HISTORY)
    : sorted;
}

function mergeChatMessages(prev: ChatMessageItem[], incoming: ChatMessageItem[]): ChatMessageItem[] {
  const byId = new Map<string, ChatMessageItem>();
  for (const m of prev) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  const sorted = Array.from(byId.values()).sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)
  );
  return sorted.length > MAX_CLIENT_CHAT_HISTORY
    ? sorted.slice(sorted.length - MAX_CLIENT_CHAT_HISTORY)
    : sorted;
}

export interface UseMatchWebSocketResult {
  match: MatchSummary | null;
  balls: BallItem[];
  scorecard: MatchScorecard | null;
  predictionWindow: PredictionWindowInfo | null;
  liveLeaderboard: LeaderboardEntry[] | null;
  leaderboardVersion: number;
  liveChatMessages: ChatMessageItem[];
  chatReconnectVersion: number;
  liveSummaries: InningsSummaryItem[];
  connectionState: WsConnectionState;
  offlineSyncedAt: string | null;
  lastSeq: number;
  lastEventAt: Date | null;
  loading: boolean;
  error: string | null;
  flashKind: 'four' | 'six' | 'wicket' | null;
  refreshNow: () => void;
  setPredictionWindow: (window: PredictionWindowInfo) => void;
  addApprovedChatMessage: (msg: ChatMessageItem) => void;
}

export function useMatchWebSocket(matchId: string): UseMatchWebSocketResult {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallItem[]>([]);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [predictionWindow, setPredictionWindowState] = useState<PredictionWindowInfo | null>(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [leaderboardVersion, setLeaderboardVersion] = useState<number>(0);
  const [liveChatMessages, setLiveChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatReconnectVersion, setChatReconnectVersion] = useState<number>(0);
  const [liveSummaries, setLiveSummaries] = useState<InningsSummaryItem[]>([]);
  const [offlineSyncedAt, setOfflineSyncedAt] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<WsConnectionState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting'
  );
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [lastEventAt, setLastEventAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [flashKind, setFlashKind] = useState<'four' | 'six' | 'wicket' | null>(null);

  const mountedRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const attemptRef = useRef<number>(0);
  const lastSeqRef = useRef<number>(0);
  const currentCycleRef = useRef<number | null>(null);
  const currentInningsRef = useRef<number | null>(null);
  const reconcilingRef = useRef<boolean>(false);
  const scorecardRefreshingRef = useRef<boolean>(false);
  const hasConnectedOnceRef = useRef<boolean>(false);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const triggerFlash = useCallback((ball: WsBallMessage) => {
    if (ball.isReplay) return;
    let next: 'four' | 'six' | 'wicket' | null = null;
    if (ball.isWicket) next = 'wicket';
    else if (ball.runsOffBat === 6) next = 'six';
    else if (ball.runsOffBat === 4) next = 'four';
    if (!next) return;

    setFlashKind(next);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setFlashKind(null);
    }, 1800);
  }, []);

  const refreshScorecardQuietly = useCallback(async () => {
    if (scorecardRefreshingRef.current) return;
    scorecardRefreshingRef.current = true;
    try {
      const sc = await api.getScorecard(matchId);
      if (mountedRef.current) setScorecard(sc);
    } catch {
      // Keep last consistent scorecard rendered during transient failures.
    } finally {
      scorecardRefreshingRef.current = false;
    }
  }, [matchId]);

  const applyBallMessage = useCallback(
    (msg: WsBallMessage) => {
      // Strict dedup & ascending cursor guard: never advance cursor before applying state.
      if (msg.seq <= lastSeqRef.current) return;

      const prevCycle = currentCycleRef.current;
      const prevInnings = currentInningsRef.current;

      setBalls((prev) => mergeOrderedBalls(prev, [msg]));

      if (msg.scoreboard) {
        const sb = msg.scoreboard;
        setMatch((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            status: sb.status,
            currentSeq: Math.max(prev.currentSeq, msg.seq),
            currentCycle: prev.currentCycle
              ? {
                  ...prev.currentCycle,
                  id: sb.cycleNumber === prev.currentCycle.cycleNumber ? prev.currentCycle.id : msg.matchCycleId,
                  cycleNumber: sb.cycleNumber,
                  targetRuns: sb.targetRuns ?? prev.currentCycle.targetRuns
                }
              : {
                  id: msg.matchCycleId,
                  cycleNumber: sb.cycleNumber,
                  status: sb.status,
                  targetRuns: sb.targetRuns,
                  resultText: null,
                  winnerTeamId: null
                },
            currentInnings: {
              id: prev.currentInnings?.id ?? '',
              inningsNumber: sb.inningsNumber,
              status: sb.inningsStatus,
              battingTeamId: sb.battingTeamId,
              battingTeamName: sb.battingTeamName,
              battingTeamShortName: sb.battingTeamShortName,
              bowlingTeamId: sb.bowlingTeamId,
              bowlingTeamName: sb.bowlingTeamName,
              bowlingTeamShortName: sb.bowlingTeamShortName,
              runs: sb.runs,
              wickets: sb.wickets,
              legalBalls: sb.legalBalls,
              overs: sb.overs,
              currentOverNumber: sb.currentOverNumber,
              extras: sb.extras,
              wides: sb.wides,
              noBalls: sb.noBalls,
              runRate: sb.runRate,
              targetRuns: sb.targetRuns,
              requiredRunRate: sb.requiredRunRate,
              remainingLegalBalls: sb.remainingLegalBalls
            },
            lastCompletedResult: sb.lastCompletedResult ?? prev.lastCompletedResult,
            updatedAt: msg.committedAt
          };
        });
        currentCycleRef.current = sb.cycleNumber;
        currentInningsRef.current = sb.inningsNumber;
      } else {
        setMatch((prev) =>
          prev
            ? {
                ...prev,
                currentSeq: Math.max(prev.currentSeq, msg.seq)
              }
            : prev
        );
      }

      lastSeqRef.current = msg.seq;
      setLastSeq(msg.seq);
      setLastEventAt(new Date());
      setError(null);
      triggerFlash(msg);

      // Refresh detailed scorecard only on meaningful transitions (wicket, over end, innings/cycle change)
      // to avoid hitting the DB for every single fan on every dot ball.
      const cycleChanged = prevCycle !== null && msg.scoreboard && msg.scoreboard.cycleNumber !== prevCycle;
      const inningsChanged =
        prevInnings !== null && msg.scoreboard && msg.scoreboard.inningsNumber !== prevInnings;
      if (cycleChanged || inningsChanged || msg.isWicket || (msg.isLegal && msg.ballInOver === 6)) {
        void refreshScorecardQuietly();
      }
      if (cycleChanged) {
        // Refresh match summary immediately so `lastCompletedResult` reflects the just-finished cycle.
        api
          .getMatches()
          .then((res) => {
            if (!mountedRef.current) return;
            const latest = res.matches.find((m) => m.id === matchId);
            if (latest) {
              setMatch((prev) =>
                prev
                  ? { ...prev, lastCompletedResult: latest.lastCompletedResult }
                  : latest
              );
            }
          })
          .catch(() => {
            // Keep existing summary on transient failure.
          });
      }
    },
    [matchId, refreshScorecardQuietly, triggerFlash]
  );

  const reconcileGapViaHttp = useCallback(async () => {
    if (reconcilingRef.current) return;
    reconcilingRef.current = true;
    try {
      const [ballsRes, matchesRes, scRes] = await Promise.all([
        api.getBalls(matchId, lastSeqRef.current),
        api.getMatches(),
        api.getScorecard(matchId)
      ]);
      if (!mountedRef.current) return;
      if (ballsRes.balls.length > 0) {
        setBalls((prev) => mergeOrderedBalls(prev, ballsRes.balls));
        const newestSeq = ballsRes.balls[ballsRes.balls.length - 1]!.seq;
        lastSeqRef.current = Math.max(lastSeqRef.current, newestSeq);
        setLastSeq(lastSeqRef.current);
      }
      const found = matchesRes.matches.find((m) => m.id === matchId) ?? null;
      if (found) {
        setMatch(found);
        currentCycleRef.current = found.currentCycle?.cycleNumber ?? null;
        currentInningsRef.current = found.currentInnings?.inningsNumber ?? null;
      }
      setScorecard(scRes);
      setLastEventAt(new Date());
      setError(null);
    } catch {
      // Next reconnect attempt will recover cleanly.
    } finally {
      reconcilingRef.current = false;
    }
  }, [matchId]);

  const connectSocket = useCallback(
    (isReconnect: boolean) => {
      if (!mountedRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      // Guard against duplicate simultaneous sockets (including React StrictMode double-effects).
      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onmessage = null;
          wsRef.current.onerror = null;
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // Ignore close errors.
        }
        wsRef.current = null;
      }

      clearReconnectTimer();
      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');

      const wsUrl = `${resolveWsBaseUrl()}?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(
        String(lastSeqRef.current)
      )}`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch (err) {
        setConnectionState('error');
        setError(err instanceof Error ? err.message : 'Unable to open WebSocket connection.');
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setConnectionState('live');
        setError(null);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        let payload: WsServerMessage;
        try {
          payload = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        if (payload.type === 'replay_complete') {
          setConnectionState('live');
          const isReconnectComplete = hasConnectedOnceRef.current;
          hasConnectedOnceRef.current = true;
          if (isReconnectComplete) {
            if (payload.replayedCount > 0) {
              void refreshScorecardQuietly();
              setLeaderboardVersion((v) => v + 1);
            }
            setChatReconnectVersion((v) => v + 1);
          }
          return;
        }

        if (payload.type === 'prediction_window') {
          // Non-ball event: NEVER touches ball sequence cursor or dedup state.
          setPredictionWindowState(payload.window);
          return;
        }

        if (payload.type === 'leaderboard_updated') {
          // Non-ball event: NEVER touches ball sequence cursor or dedup state.
          // Do NOT trigger a REST re-fetch here so a stale REST response can never overwrite this live push.
          setLiveLeaderboard(payload.leaderboard);
          return;
        }

        if (payload.type === 'chat') {
          // Non-ball event: NEVER touches ball sequence cursor or dedup state.
          setLiveChatMessages((prev) =>
            mergeChatMessages(prev, [{ ...payload.message, matchId: payload.matchId }])
          );
          return;
        }

        if (payload.type === 'commentary_updated') {
          // Non-ball event: updates matching ball entry in-place by ballSeq.
          // NEVER advances lastSeq, NEVER creates duplicate rows, and NEVER lets late fallback overwrite verified AI.
          setBalls((prev) =>
            prev.map((ball) => {
              if (ball.seq !== payload.ballSeq) return ball;
              if (ball.isAiGenerated && payload.source !== 'ai') return ball;
              return {
                ...ball,
                description: payload.commentary,
                descriptionSource: payload.source === 'ai' ? 'ai' : 'deterministic',
                isAiGenerated: payload.source === 'ai'
              };
            })
          );
          return;
        }

        if (payload.type === 'innings_summary') {
          // Non-ball event: dedupe by inningsId and keep newest first.
          setLiveSummaries((prev) => {
            const byInnings = new Map<string, InningsSummaryItem>();
            byInnings.set(payload.summary.inningsId, payload.summary);
            for (const s of prev) {
              if (!byInnings.has(s.inningsId)) byInnings.set(s.inningsId, s);
            }
            return Array.from(byInnings.values()).slice(0, 8);
          });
          return;
        }

        if (payload.type === 'error') {
          setError(payload.error);
          return;
        }

        if (payload.type === 'ball') {
          // Detect unexpected client-side sequence gap and trigger HTTP catch-up cleanly.
          if (lastSeqRef.current > 0 && payload.seq > lastSeqRef.current + 1) {
            void reconcileGapViaHttp();
            return;
          }
          applyBallMessage(payload);
        }
      };

      ws.onerror = () => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        setConnectionState((prev) => (prev === 'offline' ? 'offline' : 'error'));
      };

      ws.onclose = () => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        wsRef.current = null;

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setConnectionState('offline');
          return;
        }

        setConnectionState('reconnecting');
        const attempt = attemptRef.current;
        attemptRef.current += 1;
        const exponential = Math.min(MAX_RECONNECT_MS, BASE_RECONNECT_MS * 2 ** attempt);
        // Full jitter spreads reconnect spikes evenly.
        const delayMs = Math.round(exponential * (0.5 + Math.random() * 0.5));
        reconnectTimerRef.current = window.setTimeout(() => {
          connectSocket(true);
        }, delayMs);
      };
    },
    [applyBallMessage, clearReconnectTimer, matchId, reconcileGapViaHttp, refreshScorecardQuietly]
  );

  const loadInitialAndConnect = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchesRes, scorecardRes, ballsRes] = await Promise.all([
        api.getMatches(),
        api.getScorecard(matchId),
        api.getBalls(matchId, 0)
      ]);
      if (!mountedRef.current) return;

      const found = matchesRes.matches.find((m) => m.id === matchId) ?? matchesRes.matches[0] ?? null;
      const latestBallSeq =
        ballsRes.balls.length > 0 ? ballsRes.balls[ballsRes.balls.length - 1]!.seq : 0;

      // Apply authoritative state BEFORE advancing cursor so there are zero missed balls
      // between initial REST snapshot and WebSocket subscription.
      setMatch(found);
      setScorecard(scorecardRes);
      setBalls(mergeOrderedBalls([], ballsRes.balls));
      currentCycleRef.current = found?.currentCycle?.cycleNumber ?? null;
      currentInningsRef.current = found?.currentInnings?.inningsNumber ?? null;

      // Use the balls cursor if present (never skip a ball ahead of what we actually fetched).
      const safeCursor = ballsRes.balls.length > 0 ? latestBallSeq : found?.currentSeq ?? 0;
      lastSeqRef.current = safeCursor;
      setLastSeq(safeCursor);
      const syncedIso = new Date().toISOString();
      setLastEventAt(new Date(syncedIso));
      setOfflineSyncedAt(null);
      saveOfflineScorecard({
        matchId,
        cycleNumber: found?.currentCycle?.cycleNumber ?? null,
        lastSeq: safeCursor,
        syncedAt: syncedIso,
        match: found,
        scorecard: scorecardRes
      });
      setLoading(false);

      connectSocket(false);
    } catch (err) {
      if (!mountedRef.current) return;
      const cached = loadOfflineScorecard(matchId);
      if (cached) {
        setMatch(cached.match);
        setScorecard(cached.scorecard);
        lastSeqRef.current = cached.lastSeq;
        setLastSeq(cached.lastSeq);
        setOfflineSyncedAt(cached.syncedAt);
        setConnectionState('offline');
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load initial match state.');
        setConnectionState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      }
      setLoading(false);
      // Still schedule retry so app recovers automatically when backend returns.
      clearReconnectTimer();
      reconnectTimerRef.current = window.setTimeout(() => {
        void loadInitialAndConnect();
      }, 3000);
    }
  }, [clearReconnectTimer, connectSocket, matchId]);

  useEffect(() => {
    mountedRef.current = true;
    void loadInitialAndConnect();

    const handleOnline = () => {
      if (!mountedRef.current) return;
      attemptRef.current = 0;
      if (match) {
        connectSocket(true);
      } else {
        void loadInitialAndConnect();
      }
    };

    const handleOffline = () => {
      if (!mountedRef.current) return;
      clearReconnectTimer();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearReconnectTimer();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
    // Intentionally run once per matchId change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  const refreshNow = useCallback(() => {
    if (match) {
      void reconcileGapViaHttp();
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connectSocket(true);
      }
    } else {
      void loadInitialAndConnect();
    }
  }, [connectSocket, loadInitialAndConnect, match, reconcileGapViaHttp]);

  const setPredictionWindow = useCallback((nextWindow: PredictionWindowInfo) => {
    setPredictionWindowState(nextWindow);
  }, []);

  const addApprovedChatMessage = useCallback((msg: ChatMessageItem) => {
    setLiveChatMessages((prev) => mergeChatMessages(prev, [msg]));
  }, []);

  return {
    match,
    balls,
    scorecard,
    predictionWindow,
    liveLeaderboard,
    leaderboardVersion,
    liveChatMessages,
    chatReconnectVersion,
    liveSummaries,
    connectionState,
    offlineSyncedAt,
    lastSeq,
    lastEventAt,
    loading,
    error,
    flashKind,
    refreshNow,
    setPredictionWindow,
    addApprovedChatMessage
  };
}
