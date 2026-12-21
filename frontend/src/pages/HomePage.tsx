import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bot,
  Loader2,
  MessageSquare,
  Radio,
  RefreshCw,
  ShieldCheck,
  Target,
  Trophy
} from 'lucide-react';
import { getBallBadge, ScorecardPanel } from '../components/ScorecardPanel';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { BallItem, MatchScorecard, MatchSummary } from '../types/match';

const DEMO_MATCH_ID = 'demo';
// Temporary HTTP polling interval until Phase 3 implements native WebSocket push.
const POLL_INTERVAL_MS = 2500;

const UPCOMING_MODULES = [
  {
    title: 'Native WebSocket Replay',
    phase: 'Phase 3',
    description: 'Ordered missed-ball replay over /ws before live events under 1s delivery.',
    icon: Radio
  },
  {
    title: 'Over Predictions',
    phase: 'Phase 4',
    description: 'Pick 0-5, 6-10, or 11+ before each over starts with atomic 10/3/0 scoring.',
    icon: Target
  },
  {
    title: 'Live Leaderboard',
    phase: 'Phase 4',
    description: 'Ranked fan totals with deterministic tie-breaking after settled overs.',
    icon: Trophy
  },
  {
    title: 'Fan Chat & Moderation',
    phase: 'Phase 5',
    description: 'Real-time chat with 5 msg/10s rate limit and AI abuse blocking (HTTP 422).',
    icon: MessageSquare
  },
  {
    title: 'Ask the Match (AI)',
    phase: 'Phase 6',
    description: 'Grounded Q&A using verified database statistics and safe refusal rules.',
    icon: Bot
  },
  {
    title: 'AI Commentary & Summary',
    phase: 'Phase 6',
    description: 'Async one-line ball commentary and three grounded innings highlights.',
    icon: BarChart3
  }
];

export function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallItem[]>([]);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const lastSeqRef = useRef<number>(0);

  const syncMatchData = useCallback(async () => {
    try {
      const [matchesRes, scorecardRes, ballsRes] = await Promise.all([
        api.getMatches(),
        api.getScorecard(DEMO_MATCH_ID),
        api.getBalls(DEMO_MATCH_ID, lastSeqRef.current)
      ]);

      const demo =
        matchesRes.matches.find((m) => m.id === DEMO_MATCH_ID) ?? matchesRes.matches[0] ?? null;
      setMatch(demo);
      setScorecard(scorecardRes);
      setApiOnline(true);
      setError(null);
      setLastSyncedAt(new Date());

      if (ballsRes.balls.length > 0) {
        const newestSeq = ballsRes.balls[ballsRes.balls.length - 1]!.seq;
        lastSeqRef.current = Math.max(lastSeqRef.current, newestSeq);
        setBalls((prev) => {
          const seen = new Set(prev.map((b) => b.seq));
          const merged = [...prev];
          for (const b of ballsRes.balls) {
            if (!seen.has(b.seq)) {
              seen.add(b.seq);
              merged.push(b);
            }
          }
          merged.sort((a, b) => a.seq - b.seq);
          // Retain up to latest 150 deliveries in the UI feed for snappy rendering.
          return merged.length > 150 ? merged.slice(merged.length - 150) : merged;
        });
      }
    } catch (err) {
      setApiOnline(false);
      setError(err instanceof Error ? err.message : 'Unable to fetch match data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncMatchData();
    const timer = window.setInterval(() => {
      void syncMatchData();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [syncMatchData]);

  const currentCycleBalls = match?.currentCycle
    ? balls.filter((b) => b.matchCycleId === match.currentCycle!.id)
    : balls;
  const recentBalls = currentCycleBalls.slice(-12).reverse();
  const feedBalls = [...balls].reverse().slice(0, 40);
  const inn = match?.currentInnings ?? null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Live Scoreboard Hero Card */}
      <section
        aria-labelledby="scoreboard-hero-heading"
        className="stadium-grid relative overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-5 shadow-card sm:p-8"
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
              {match?.status === 'live' ? (
                <StatusBadge tone="live" pulse>
                  Live
                </StatusBadge>
              ) : (
                <StatusBadge tone="warn">Scheduled</StatusBadge>
              )}
              <StatusBadge tone="sky">Simulated Match</StatusBadge>
              <StatusBadge tone="muted">HTTP Polling · 2.5s (WS in Phase 3)</StatusBadge>
              {apiOnline === null ? (
                <StatusBadge tone="muted">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Connecting…
                </StatusBadge>
              ) : apiOnline ? (
                <StatusBadge tone="volt" pulse>
                  API Online
                </StatusBadge>
              ) : (
                <StatusBadge tone="live">API Offline</StatusBadge>
              )}
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px] text-stadium-muted">
              <span>
                Match ID: <strong className="text-stadium-volt">{match?.id ?? DEMO_MATCH_ID}</strong>
              </span>
              {match ? (
                <span>
                  · Seq: <strong className="text-stadium-text">#{match.currentSeq}</strong>
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => void syncMatchData()}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-stadium-border bg-stadium-bg px-2 py-1 text-[10px] font-semibold text-stadium-muted hover:text-stadium-text"
                aria-label="Refresh live scoreboard"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3 text-xs text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
              <div>
                <p className="font-semibold">Live sync error — retrying automatically</p>
                <p className="mt-0.5 text-red-200/80">{error}</p>
              </div>
            </div>
          ) : null}

          {loading && !match ? (
            <div className="mt-8 flex items-center gap-3 py-8 text-sm text-stadium-muted" role="status">
              <Loader2 className="h-5 w-5 animate-spin text-stadium-volt" aria-hidden="true" />
              Loading live simulated match state from PostgreSQL…
            </div>
          ) : match ? (
            <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-center">
              {/* Primary Score Readout */}
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-stadium-muted">
                  {match.formatLabel} · Cycle #{match.currentCycle?.cycleNumber ?? 1} ·{' '}
                  {inn ? `Innings ${inn.inningsNumber} of 2` : 'Pre-match'}
                </p>

                <h1
                  id="scoreboard-hero-heading"
                  className="mt-2 font-display text-2xl font-bold tracking-tight text-stadium-text sm:text-3xl"
                >
                  {match.teamA.name}{' '}
                  <span className="text-stadium-muted">vs</span> {match.teamB.name}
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

                {/* Previous cycle result banner */}
                {match.lastCompletedResult?.resultText ? (
                  <p className="mt-4 rounded-xl border border-stadium-sky/30 bg-stadium-sky/10 px-3.5 py-2 text-xs text-stadium-sky">
                    <strong>Last result (Cycle #{match.lastCompletedResult.cycleNumber}):</strong>{' '}
                    {match.lastCompletedResult.resultText}
                  </p>
                ) : null}
              </div>

              {/* Right Column: Teams + Recent Balls + Quick Actions */}
              <div className="space-y-4 rounded-2xl border border-stadium-border bg-stadium-bg/80 p-4 sm:p-5">
                <div className="space-y-2.5">
                  {[match.teamA, match.teamB].map((team) => {
                    const isBatting = inn?.battingTeamId === team.id;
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
                              {isBatting ? 'Batting now' : 'Fielding now'}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-stadium-muted">
                          {isBatting && inn ? `${inn.runs}/${inn.wickets}` : '—'}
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
                    <div className="flex flex-wrap gap-1.5">
                      {recentBalls.map((ball) => {
                        const badge = getBallBadge(ball);
                        return (
                          <span
                            key={ball.seq}
                            title={`Seq #${ball.seq} · Over ${ball.over} · ${ball.description ?? ''}`}
                            className={`inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stadium-border/70 pt-3">
                  <span className="text-[11px] text-stadium-muted">
                    {lastSyncedAt
                      ? `Synced ${lastSyncedAt.toLocaleTimeString()}`
                      : 'Not synced yet'}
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

      {/* Main Content: Detailed Scorecard + Ball-by-ball Feed */}
      <div className="mt-8 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.95fr]">
        <ScorecardPanel
          scorecard={scorecard}
          loading={loading}
          error={error}
          onRetry={() => void syncMatchData()}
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
                Deterministic factual descriptions (AI commentary in Phase 6)
              </p>
            </div>
            <StatusBadge tone="muted">{feedBalls.length} shown</StatusBadge>
          </div>

          <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
            {feedBalls.length === 0 ? (
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-6 text-center text-xs text-stadium-muted">
                No deliveries committed yet. The simulator runs automatically when the backend is
                started with PostgreSQL configured.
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
                      <span className="mt-1 inline-block font-mono text-[9px] uppercase tracking-wider text-stadium-muted/75">
                        {ball.isAiGenerated ? 'AI Commentary' : 'Deterministic description'}
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Upcoming Modules (Honest Phase 3–6 Status) */}
      <section aria-labelledby="roadmap-heading" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="roadmap-heading" className="font-display text-xl font-bold text-stadium-text">
            Upcoming Modules
          </h2>
          <span className="text-xs text-stadium-muted">Scheduled in Phases 3–6</span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {UPCOMING_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <article
                key={mod.title}
                className="flex flex-col rounded-2xl border border-stadium-border bg-stadium-surface/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stadium-border bg-stadium-bg text-stadium-sky">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <StatusBadge tone="muted">{mod.phase}</StatusBadge>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-stadium-text">{mod.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-stadium-muted">{mod.description}</p>
                <span className="mt-auto pt-3 font-mono text-[10px] uppercase tracking-wider text-stadium-muted/80">
                  Not implemented yet
                </span>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
