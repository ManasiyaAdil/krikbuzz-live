import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff
} from 'lucide-react';
import { AskMatchPanel } from '../components/AskMatchPanel';
import { ChatPanel } from '../components/ChatPanel';
import { InningsSummaryPanel } from '../components/InningsSummaryPanel';
import { InstallAppButton } from '../components/InstallAppButton';
import { LeaderboardPanel } from '../components/LeaderboardPanel';
import { MatchCharts } from '../components/MatchCharts';
import { PredictionPanel } from '../components/PredictionPanel';
import { getBallBadge, ScorecardPanel } from '../components/ScorecardPanel';
import { StatusBadge } from '../components/StatusBadge';
import { WicketPushToggle } from '../components/WicketPushToggle';
import { useAuth } from '../context/AuthContext';
import { useMatchWebSocket } from '../hooks/useMatchWebSocket';
import { api } from '../lib/api';
import type {
  ChatMessageItem,
  InningsSummaryItem,
  LeaderboardEntry,
  PredictionItem,
  PredictionWindowInfo,
  WsConnectionState
} from '../types/match';

const DEMO_MATCH_ID = 'demo';

function getConnectionBadge(state: WsConnectionState): {
  label: string;
  tone: 'volt' | 'sky' | 'warn' | 'live' | 'muted';
  pulse: boolean;
} {
  switch (state) {
    case 'live':
      return { label: 'WS Live', tone: 'volt', pulse: true };
    case 'connecting':
      return { label: 'Connecting…', tone: 'sky', pulse: true };
    case 'reconnecting':
      return { label: 'Reconnecting…', tone: 'warn', pulse: true };
    case 'offline':
      return { label: 'Offline', tone: 'live', pulse: false };
    case 'error':
      return { label: 'WS Error', tone: 'live', pulse: false };
  }
}

export function HomePage() {
  const { user, token, isAuthenticated } = useAuth();
  const {
    match,
    balls,
    scorecard,
    predictionWindow: wsPredictionWindow,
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
  } = useMatchWebSocket(DEMO_MATCH_ID);

  const [windowInfo, setWindowInfo] = useState<PredictionWindowInfo | null>(null);
  const [windowLoading, setWindowLoading] = useState(true);
  const [myPredictions, setMyPredictions] = useState<PredictionItem[]>([]);
  const [myTotalPoints, setMyTotalPoints] = useState(0);
  const [lbScope, setLbScope] = useState<'all' | 'current'>('all');
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);
  const [lbCycleNumber, setLbCycleNumber] = useState<number | null>(null);
  const [lbLoading, setLbLoading] = useState(true);
  const [lbError, setLbError] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessageItem[]>([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatHistoryError, setChatHistoryError] = useState<string | null>(null);
  const [fetchedSummaries, setFetchedSummaries] = useState<InningsSummaryItem[]>([]);
  const [summariesLoading, setSummariesLoading] = useState(true);
  const lastPredFetchKeyRef = useRef<string>('');

  const loadPredictionState = useCallback(async () => {
    try {
      const winRes = await api.getPredictionWindow(DEMO_MATCH_ID);
      setWindowInfo(winRes.window);
      setPredictionWindow(winRes.window);
    } catch {
      // Retain last known window state.
    } finally {
      setWindowLoading(false);
    }

    if (isAuthenticated && token) {
      try {
        const mine = await api.getMyPredictions(DEMO_MATCH_ID, token);
        setMyPredictions(mine.predictions);
        setMyTotalPoints(mine.totalPoints);
      } catch {
        // Ignore transient errors.
      }
    } else {
      setMyPredictions([]);
      setMyTotalPoints(0);
    }
  }, [isAuthenticated, setPredictionWindow, token]);

  const loadLeaderboard = useCallback(
    async (scope: 'all' | 'current') => {
      try {
        const res = await api.getLeaderboard(DEMO_MATCH_ID, scope);
        // Never let a stale REST snapshot overwrite a fresher live WS push when viewing All Cycles.
        setLbEntries((prev) =>
          scope === 'all' && liveLeaderboard !== null && prev === liveLeaderboard
            ? prev
            : res.leaderboard
        );
        setLbCycleNumber(res.cycleNumber);
        setLbError(null);
      } catch (err) {
        setLbError(err instanceof Error ? err.message : 'Unable to fetch leaderboard.');
      } finally {
        setLbLoading(false);
      }
    },
    [liveLeaderboard]
  );

  // Sync initial prediction window, personal predictions, and leaderboard.
  useEffect(() => {
    void loadPredictionState();
  }, [loadPredictionState, leaderboardVersion]);

  useEffect(() => {
    void loadLeaderboard(lbScope);
  }, [loadLeaderboard, lbScope, leaderboardVersion]);

  // Apply live WS prediction window updates immediately and refresh personal prediction lock states
  // ONLY when the authoritative window key actually changes (prevents duplicate 304 calls per ball).
  useEffect(() => {
    if (!wsPredictionWindow) return;
    setWindowInfo(wsPredictionWindow);
    const key = `${wsPredictionWindow.cycleNumber}:${wsPredictionWindow.eligibleInnings ?? 'n'}:${wsPredictionWindow.eligibleOver ?? 'n'}:${wsPredictionWindow.currentOver ?? 'n'}:${wsPredictionWindow.isOpen ? 1 : 0}`;
    if (key === lastPredFetchKeyRef.current) return;
    lastPredFetchKeyRef.current = key;
    if (isAuthenticated && token) {
      api
        .getMyPredictions(DEMO_MATCH_ID, token)
        .then((mine) => {
          setMyPredictions(mine.predictions);
          setMyTotalPoints(mine.totalPoints);
        })
        .catch(() => {
          // Keep last known personal history if transient error occurs.
        });
    }
  }, [wsPredictionWindow, isAuthenticated, token]);

  // Apply live WS cumulative leaderboard pushes immediately (when viewing All Cycles)
  // and refresh personal prediction history so settled results/points update without page reload.
  useEffect(() => {
    if (liveLeaderboard === null) return;
    if (lbScope === 'all') {
      setLbEntries(liveLeaderboard);
      setLbError(null);
      setLbLoading(false);
    }
    if (isAuthenticated && token) {
      api
        .getMyPredictions(DEMO_MATCH_ID, token)
        .then((mine) => {
          setMyPredictions(mine.predictions);
          setMyTotalPoints(mine.totalPoints);
        })
        .catch(() => {
          // Keep last known personal history if transient error occurs.
        });
    }
  }, [liveLeaderboard, lbScope, isAuthenticated, token]);

  // Fetch initial chat history and re-sync on reconnect (merging by ID so newer WS messages are NEVER overwritten!).
  useEffect(() => {
    let active = true;
    api
      .getChatHistory(DEMO_MATCH_ID, 50)
      .then((res) => {
        if (!active) return;
        setChatHistory((prev) => {
          const byId = new Map<string, ChatMessageItem>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of res.messages) byId.set(m.id, m);
          return Array.from(byId.values()).sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)
          );
        });
        setChatHistoryError(null);
      })
      .catch((err) => {
        if (!active) return;
        setChatHistoryError(err instanceof Error ? err.message : 'Network error');
      })
      .finally(() => {
        if (active) setChatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [chatReconnectVersion]);

  // Fetch completed innings summaries initially and on reconnect.
  useEffect(() => {
    let active = true;
    api
      .getSummaries(DEMO_MATCH_ID)
      .then((res) => {
        if (!active) return;
        setFetchedSummaries(res.summaries);
      })
      .catch(() => {
        // Keep last known summaries.
      })
      .finally(() => {
        if (active) setSummariesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [chatReconnectVersion]);

  const mergedSummaries = (() => {
    const byInnings = new Map<string, InningsSummaryItem>();
    for (const s of liveSummaries) byInnings.set(s.inningsId, s);
    for (const s of fetchedSummaries) {
      if (!byInnings.has(s.inningsId)) byInnings.set(s.inningsId, s);
    }
    return Array.from(byInnings.values()).slice(0, 8);
  })();

  const mergedChatMessages = (() => {
    const byId = new Map<string, ChatMessageItem>();
    for (const m of chatHistory) byId.set(m.id, m);
    for (const m of liveChatMessages) byId.set(m.id, m);
    return Array.from(byId.values())
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
      .slice(-120);
  })();

  const connBadge = getConnectionBadge(connectionState);

  const currentCycleBalls = match?.currentCycle
    ? balls.filter(
        (b) =>
          b.matchCycleId === match.currentCycle!.id ||
          b.cycleNumber === match.currentCycle!.cycleNumber
      )
    : balls;
  const recentBalls = currentCycleBalls.slice(-10).reverse();
  const feedBalls = [...balls].reverse().slice(0, 40);
  const inn = match?.currentInnings ?? null;

  const flashBorderClass =
    flashKind === 'wicket'
      ? 'border-stadium-live shadow-[0_0_28px_-6px_rgba(239,68,68,0.55)]'
      : flashKind === 'six'
        ? 'border-stadium-sky shadow-[0_0_28px_-6px_rgba(56,189,248,0.5)]'
        : flashKind === 'four'
          ? 'border-stadium-volt shadow-[0_0_28px_-6px_rgba(185,242,39,0.5)]'
          : 'border-stadium-border';

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Live Scoreboard Hero Card */}
      <section
        id="live-score"
        aria-labelledby="scoreboard-hero-heading"
        className={`stadium-grid relative min-w-0 max-w-full scroll-mt-32 overflow-hidden rounded-3xl border bg-stadium-surface/95 p-4 shadow-card motion-safe:transition-all motion-safe:duration-300 sm:p-8 ${flashBorderClass}`}
      >
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-stadium-volt/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-stadium-sky/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          {/* Status bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {match?.status === 'live' && connectionState === 'live' ? (
                <StatusBadge tone="live" pulse>
                  Live
                </StatusBadge>
              ) : (
                <StatusBadge tone="muted">
                  {connectionState === 'offline' ? 'Paused (Offline)' : match?.status ?? 'Loading'}
                </StatusBadge>
              )}
              <StatusBadge tone="sky">Simulated Match</StatusBadge>
              <StatusBadge tone={connBadge.tone} pulse={connBadge.pulse}>
                {connectionState === 'offline' || connectionState === 'error' ? (
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                )}
                {connBadge.label}
              </StatusBadge>
              {flashKind ? (
                <StatusBadge
                  tone={flashKind === 'wicket' ? 'live' : flashKind === 'six' ? 'sky' : 'volt'}
                >
                  {flashKind === 'wicket' ? 'WICKET!' : flashKind === 'six' ? 'SIX!' : 'FOUR!'}
                </StatusBadge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-stadium-muted">
              <span>
                Match ID: <strong className="text-stadium-volt">{match?.id ?? DEMO_MATCH_ID}</strong>
              </span>
              <span>
                · Seq: <strong className="text-stadium-text">#{lastSeq}</strong>
              </span>
              <button
                type="button"
                onClick={refreshNow}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-stadium-border bg-stadium-bg px-2 py-1 text-[10px] font-semibold text-stadium-muted hover:text-stadium-text"
                aria-label="Reconnect and reconcile live scoreboard"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Sync
              </button>
            </div>
          </div>

          {connectionState === 'reconnecting' || connectionState === 'offline' || error ? (
            <div
              role="alert"
              className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                connectionState === 'reconnecting'
                  ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                  : 'border-stadium-live/40 bg-stadium-live/10 text-red-200'
              }`}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {connectionState === 'offline'
                    ? offlineSyncedAt
                      ? `Offline scorecard snapshot (last synced ${new Date(offlineSyncedAt).toLocaleTimeString()}) — not live`
                      : 'You are offline — showing last consistent scoreboard'
                    : connectionState === 'reconnecting'
                      ? 'Connection lost — reconnecting and replaying missed deliveries automatically…'
                      : 'Realtime connection error'}
                </p>
                {error ? <p className="mt-0.5 opacity-85">{error}</p> : null}
              </div>
            </div>
          ) : null}

          {loading && !match ? (
            <div className="mt-8 flex items-center gap-3 py-8 text-sm text-stadium-muted" role="status">
              <Loader2 className="h-5 w-5 animate-spin text-stadium-volt" aria-hidden="true" />
              Loading match state and connecting native WebSocket…
            </div>
          ) : match ? (
            <div className="mt-6 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-center">
              {/* Primary Score Readout */}
              <div className="min-w-0">
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-stadium-muted">
                  {match.formatLabel} · Cycle #{match.currentCycle?.cycleNumber ?? 1} ·{' '}
                  {inn ? `Innings ${inn.inningsNumber} of 2` : 'Pre-match'}
                </p>

                <h1
                  id="scoreboard-hero-heading"
                  className="mt-2 break-words font-display text-2xl font-bold tracking-tight text-stadium-text sm:text-3xl"
                >
                  {match.teamA.name} <span className="text-stadium-muted">vs</span>{' '}
                  {match.teamB.name}
                </h1>

                {inn ? (
                  <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                    <span className="rounded-lg bg-stadium-volt/15 px-2.5 py-1 font-mono text-xs font-bold text-stadium-volt">
                      {inn.battingTeamShortName}
                    </span>
                    <span className="font-display text-4xl font-bold tabular-nums text-stadium-text sm:text-6xl">
                      {inn.runs}
                      <span className="text-stadium-muted">/</span>
                      {inn.wickets}
                    </span>
                    <span className="font-mono text-lg font-semibold text-stadium-sky sm:text-xl">
                      ({inn.overs} ov)
                    </span>
                  </div>
                ) : null}

                {/* Key Rate Metrics */}
                {inn ? (
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-stadium-border bg-stadium-bg/80 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
                        Current RR
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-stadium-volt">
                        {inn.runRate.toFixed(2)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stadium-border bg-stadium-bg/80 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
                        Target
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-stadium-text">
                        {inn.targetRuns ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stadium-border bg-stadium-bg/80 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
                        Required RR
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-stadium-sky">
                        {inn.requiredRunRate !== null ? inn.requiredRunRate.toFixed(2) : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stadium-border bg-stadium-bg/80 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
                        Balls Left
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-stadium-text">
                        {inn.remainingLegalBalls}
                      </p>
                    </div>
                  </div>
                ) : null}

                {match.lastCompletedResult?.resultText ? (
                  <p className="mt-4 rounded-xl border border-stadium-sky/30 bg-stadium-sky/10 px-3.5 py-2 text-xs text-stadium-sky">
                    <strong>Last result (Cycle #{match.lastCompletedResult.cycleNumber}):</strong>{' '}
                    {match.lastCompletedResult.resultText}
                  </p>
                ) : null}
              </div>

              {/* Right Column: Teams + Recent Balls */}
              <div className="min-w-0 max-w-full space-y-4 overflow-hidden rounded-2xl border border-stadium-border bg-stadium-bg/80 p-3.5 sm:p-5">
                <div className="space-y-2.5">
                  {[match.teamA, match.teamB].map((team) => {
                    const isBatting = inn?.battingTeamId === team.id;
                    const completedInn =
                      !isBatting &&
                      scorecard &&
                      match.currentCycle &&
                      scorecard.cycleNumber === match.currentCycle.cycleNumber
                        ? scorecard.innings.find(
                            (i) =>
                              i.battingTeam.id === team.id &&
                              i.status === 'completed'
                          )
                        : null;
                    return (
                      <div
                        key={team.id}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                          isBatting
                            ? 'border-stadium-volt/40 bg-stadium-volt/[0.06]'
                            : 'border-stadium-border/70 bg-stadium-surface'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold text-stadium-bg"
                            style={{ backgroundColor: team.primaryColor }}
                            aria-hidden="true"
                          >
                            {team.shortName}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-stadium-text">{team.name}</p>
                            <p className="text-[11px] text-stadium-muted">
                              {isBatting
                                ? 'Batting now'
                                : completedInn
                                  ? `Inn ${completedInn.inningsNumber} complete`
                                  : 'Fielding now'}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-stadium-muted">
                          {isBatting && inn
                            ? `${inn.runs}/${inn.wickets}`
                            : completedInn
                              ? `${completedInn.runs}/${completedInn.wickets}`
                              : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
                    Recent Deliveries
                  </p>
                  {recentBalls.length === 0 ? (
                    <p className="text-xs text-stadium-muted">Waiting for first delivery…</p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {recentBalls.map((ball) => {
                        const badge = getBallBadge(ball);
                        return (
                          <span
                            key={ball.seq}
                            title={`Seq #${ball.seq} · Over ${ball.over} · ${ball.description ?? ''}`}
                            className={`inline-flex h-7 min-w-[1.75rem] shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stadium-border/70 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <WicketPushToggle matchId={DEMO_MATCH_ID} />
                    <InstallAppButton />
                  </div>
                  <span className="text-[11px] text-stadium-muted">
                    {lastEventAt
                      ? `Updated ${lastEventAt.toLocaleTimeString()}`
                      : 'Awaiting event…'}
                  </span>
                  {isAuthenticated ? (
                    <Link
                      to={user?.role === 'admin' ? '/admin' : '/profile'}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stadium-volt hover:underline"
                    >
                      {user?.role === 'admin' ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Admin Controls
                        </>
                      ) : (
                        <>
                          Profile <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </>
                      )}
                    </Link>
                  ) : (
                    <Link
                      to="/signup"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stadium-volt hover:underline"
                    >
                      Join as Fan <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Quick Section Jump Navigation (mobile & desktop friendly) */}
      <nav
        aria-label="Match sections"
        className="no-scrollbar sticky top-16 z-30 mt-5 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-stadium-border/90 bg-stadium-bg/92 px-2 py-2 backdrop-blur-md"
      >
        {[
          { href: '#live-score', label: 'Live' },
          { href: '#charts', label: 'Momentum' },
          { href: '#predictions', label: 'Predictions' },
          { href: '#scorecard', label: 'Scorecard' },
          { href: '#fan-chat', label: 'Chat' },
          { href: '#ask-match', label: 'Ask AI' },
          { href: '#innings-summaries', label: 'Summaries' }
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold text-stadium-muted transition hover:bg-stadium-elevated hover:text-stadium-volt"
          >
            {item.label}
          </a>
        ))}
      </nav>

      {/* Real-time Cricket Momentum Charts (derived strictly from stored balls) */}
      <div className="mt-6">
        <MatchCharts
          balls={balls}
          cycleNumber={match?.currentCycle?.cycleNumber ?? null}
          inningsNumber={inn?.inningsNumber ?? null}
          battingShortName={inn?.battingTeamShortName ?? null}
        />
      </div>

      {/* Predictions & Live Leaderboard */}
      <div id="predictions" className="mt-8 grid min-w-0 scroll-mt-32 grid-cols-1 gap-6 lg:grid-cols-2">
        <PredictionPanel
          matchId={DEMO_MATCH_ID}
          windowInfo={windowInfo}
          myPredictions={myPredictions}
          totalPoints={myTotalPoints}
          isAuthenticated={isAuthenticated}
          token={token}
          loading={windowLoading}
          onSubmitted={(prediction, nextWindow) => {
            setMyPredictions((prev) => [prediction, ...prev.filter((p) => p.id !== prediction.id)]);
            setWindowInfo(nextWindow);
            setPredictionWindow(nextWindow);
          }}
          onRefreshState={() => {
            void loadPredictionState();
            void loadLeaderboard(lbScope);
          }}
        />

        <LeaderboardPanel
          entries={lbEntries}
          scope={lbScope}
          cycleNumber={lbCycleNumber ?? match?.currentCycle?.cycleNumber ?? null}
          currentUserId={user?.id ?? null}
          loading={lbLoading}
          error={lbError}
          onScopeChange={(scope) => {
            setLbScope(scope);
            setLbLoading(true);
          }}
          onRetry={() => void loadLeaderboard(lbScope)}
        />
      </div>

      {/* Main Content: Detailed Scorecard + Ball-by-ball Feed */}
      <div className="mt-8 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.95fr]">
        <ScorecardPanel
          scorecard={scorecard}
          loading={loading}
          error={error}
          onRetry={refreshNow}
        />

        <section
          aria-labelledby="ball-feed-heading"
          className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/90 p-4 shadow-card sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="ball-feed-heading" className="font-display text-lg font-bold text-stadium-text">
                Ball-by-Ball Feed
              </h2>
              <p className="text-xs text-stadium-muted">
                Native WebSocket stream · Async AI commentary with factual fallback
              </p>
            </div>
            <StatusBadge tone="muted">{feedBalls.length} shown</StatusBadge>
          </div>

          <div className="dark-scroll mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
            {feedBalls.length === 0 ? (
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-6 text-center text-xs text-stadium-muted">
                No deliveries received yet. Live events will appear here over WebSocket automatically.
              </div>
            ) : (
              feedBalls.map((ball) => {
                const badge = getBallBadge(ball);
                return (
                  <article
                    key={ball.seq}
                    className="flex items-start gap-3 rounded-2xl border border-stadium-border/70 bg-stadium-bg/75 p-3"
                  >
                    <span
                      className={`mt-0.5 inline-flex h-8 min-w-[2.1rem] shrink-0 items-center justify-center rounded-xl border px-1.5 font-mono text-xs font-bold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-stadium-muted">
                        <span className="text-stadium-volt">#{ball.seq}</span>
                        <span>C{ball.cycleNumber}</span>
                        <span>Inn {ball.innings}</span>
                        <span>Over {ball.over}</span>
                        <span>· {ball.isLegal ? `Ball ${ball.ballInOver}` : 'Extra'}</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-stadium-text">
                        {ball.description ??
                          `${ball.bowlerName} to ${ball.batterName}: ${ball.runs} run(s).`}
                      </p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider ${
                          ball.isAiGenerated
                            ? 'text-stadium-volt'
                            : 'text-stadium-muted/75'
                        }`}
                      >
                        {ball.isAiGenerated ? 'AI Commentary' : 'Deterministic fallback'}
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Live Fan Chat (Phase 5) & Ask the Match (Phase 6) */}
      <div className="mt-8 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
        <ChatPanel
          matchId={DEMO_MATCH_ID}
          messages={mergedChatMessages}
          loading={chatLoading}
          historyError={chatHistoryError}
          connectionState={connectionState}
          isAuthenticated={isAuthenticated}
          token={token}
          currentUserId={user?.id ?? null}
          onApprovedMessage={addApprovedChatMessage}
        />

        <AskMatchPanel matchId={DEMO_MATCH_ID} />
      </div>

      {/* Grounded Innings Summaries (Phase 6 G2) */}
      <div className="mt-8">
        <InningsSummaryPanel summaries={mergedSummaries} loading={summariesLoading} />
      </div>
    </div>
  );
}
