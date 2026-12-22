import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { BallItem, MatchScorecard } from '../types/match';

export function getBallBadge(ball: BallItem): { label: string; className: string } {
  if (ball.isWicket) {
    return {
      label: 'W',
      className: 'bg-stadium-live text-white border-stadium-live'
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: ball.extraRuns > 1 ? `${ball.extraRuns}Wd` : 'Wd',
      className: 'bg-amber-500/20 text-amber-200 border-amber-400/50'
    };
  }
  if (ball.extraType === 'no_ball') {
    return {
      label: ball.runsOffBat > 0 ? `${ball.runsOffBat}+Nb` : 'Nb',
      className: 'bg-amber-500/20 text-amber-200 border-amber-400/50'
    };
  }
  if (ball.runsOffBat === 6) {
    return {
      label: '6',
      className: 'bg-stadium-sky text-stadium-bg border-stadium-sky'
    };
  }
  if (ball.runsOffBat === 4) {
    return {
      label: '4',
      className: 'bg-stadium-volt text-stadium-bg border-stadium-volt'
    };
  }
  return {
    label: String(ball.runs),
    className:
      ball.runs === 0
        ? 'bg-stadium-bg text-stadium-muted border-stadium-border'
        : 'bg-stadium-elevated text-stadium-text border-stadium-border'
  };
}

export function ScorecardPanel({
  scorecard,
  loading,
  error,
  onRetry
}: {
  scorecard: MatchScorecard | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const [selectedInnings, setSelectedInnings] = useState<number>(1);

  if (loading && !scorecard) {
    return (
      <div className="rounded-3xl border border-stadium-border bg-stadium-surface/80 p-6">
        <div className="h-5 w-40 animate-pulse rounded bg-stadium-elevated" />
        <div className="mt-4 space-y-2.5">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="h-9 animate-pulse rounded-lg bg-stadium-bg/70" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !scorecard) {
    return (
      <div
        role="alert"
        className="rounded-3xl border border-stadium-live/40 bg-stadium-live/10 p-6 text-sm text-red-200"
      >
        <p className="font-semibold">Unable to load scorecard</p>
        <p className="mt-1 text-xs text-red-200/80">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-red-300/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500/20"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <div className="rounded-3xl border border-stadium-border bg-stadium-surface/80 p-6 text-sm text-stadium-muted">
        Scorecard will populate as soon as deliveries are recorded for the active match cycle.
      </div>
    );
  }

  const activeInn =
    scorecard.innings.find((inn) => inn.inningsNumber === selectedInnings) ??
    scorecard.innings[0]!;

  return (
    <section
      id="scorecard"
      aria-labelledby="scorecard-heading"
      className="min-w-0 max-w-full scroll-mt-32 overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/90 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="scorecard-heading" className="font-display text-lg font-bold text-stadium-text">
            Detailed Scorecard
          </h2>
          <p className="text-xs text-stadium-muted">
            Cycle #{scorecard.cycleNumber} · Single source of truth from persisted deliveries
          </p>
        </div>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="Innings selector">
          {scorecard.innings.map((inn) => {
            const isSelected = activeInn.inningsNumber === inn.inningsNumber;
            return (
              <button
                key={inn.inningsNumber}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => setSelectedInnings(inn.inningsNumber)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-stadium-volt text-stadium-bg'
                    : 'border border-stadium-border bg-stadium-bg text-stadium-muted hover:text-stadium-text'
                }`}
              >
                {inn.battingTeam.shortName} · Inn {inn.inningsNumber}
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary strip + mobile scroll cue */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stadium-border bg-stadium-bg/75 px-4 py-3">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-base font-bold text-stadium-text">
            {activeInn.battingTeam.name}
          </span>
          <span className="font-mono text-lg font-bold text-stadium-volt">
            {activeInn.runs}/{activeInn.wickets}
          </span>
          <span className="font-mono text-xs text-stadium-muted">({activeInn.overs} ov)</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-stadium-muted">
          <span>
            Extras: <strong className="text-stadium-text">{activeInn.extras}</strong> (wd{' '}
            {activeInn.wides}, nb {activeInn.noBalls})
          </span>
          <span>
            RR: <strong className="text-stadium-sky">{activeInn.runRate.toFixed(2)}</strong>
          </span>
        </div>
      </div>
      <p className="mt-2.5 text-right font-mono text-[10px] uppercase tracking-wider text-stadium-muted sm:hidden">
        Swipe tables sideways for full stats →
      </p>

      {/* Batting Table */}
      <div className="mt-5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stadium-muted">
          Batting
        </h3>
        <div className="max-w-full overflow-x-auto rounded-2xl border border-stadium-border/80">
          <table className="w-full min-w-[440px] border-collapse text-left text-xs">
            <thead className="bg-stadium-bg text-[11px] uppercase tracking-wider text-stadium-muted">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Batter</th>
                <th className="px-2 py-2.5 text-right font-semibold">R</th>
                <th className="px-2 py-2.5 text-right font-semibold">B</th>
                <th className="px-2 py-2.5 text-right font-semibold">4s</th>
                <th className="px-2 py-2.5 text-right font-semibold">6s</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stadium-border/60">
              {activeInn.batting.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-4 text-center text-stadium-muted">
                    No deliveries faced in this innings yet.
                  </td>
                </tr>
              ) : (
                activeInn.batting.map((b) => (
                  <tr
                    key={b.playerId}
                    className={b.isAtCrease ? 'bg-stadium-volt/[0.04]' : 'bg-transparent'}
                  >
                    <td className="px-3.5 py-2.5">
                      <p className="font-medium text-stadium-text">
                        {b.name}
                        {b.isOnStrike && activeInn.status === 'in_progress' ? (
                          <span className="ml-1 font-mono text-stadium-volt" title="On strike">
                            *
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-stadium-muted">
                        {b.isOut ? b.dismissalText : b.isAtCrease ? 'not out' : 'batted'}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-stadium-text">
                      {b.runs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {b.ballsFaced}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {b.fours}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {b.sixes}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-stadium-sky">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="mt-5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stadium-muted">
          Bowling
        </h3>
        <div className="max-w-full overflow-x-auto rounded-2xl border border-stadium-border/80">
          <table className="w-full min-w-[400px] border-collapse text-left text-xs">
            <thead className="bg-stadium-bg text-[11px] uppercase tracking-wider text-stadium-muted">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Bowler</th>
                <th className="px-2 py-2.5 text-right font-semibold">O</th>
                <th className="px-2 py-2.5 text-right font-semibold">R</th>
                <th className="px-2 py-2.5 text-right font-semibold">W</th>
                <th className="px-2 py-2.5 text-right font-semibold">Wd</th>
                <th className="px-2 py-2.5 text-right font-semibold">Nb</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stadium-border/60">
              {activeInn.bowling.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3.5 py-4 text-center text-stadium-muted">
                    No overs bowled in this innings yet.
                  </td>
                </tr>
              ) : (
                activeInn.bowling.map((bw) => (
                  <tr
                    key={bw.playerId}
                    className={
                      activeInn.status === 'in_progress' && bw.isCurrentBowler
                        ? 'bg-stadium-sky/[0.04]'
                        : 'bg-transparent'
                    }
                  >
                    <td className="px-3.5 py-2.5 font-medium text-stadium-text">
                      {bw.name}
                      {activeInn.status === 'in_progress' && bw.isCurrentBowler ? (
                        <span className="ml-1.5 font-mono text-[10px] text-stadium-sky">
                          BOWLING
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-text">{bw.overs}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {bw.runsConceded}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-stadium-volt">
                      {bw.wickets}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {bw.wides}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-stadium-muted">
                      {bw.noBalls}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-stadium-sky">
                      {bw.economyRate.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {activeInn.fallOfWickets.length > 0 ? (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stadium-muted">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-2">
            {activeInn.fallOfWickets.map((fow) => (
              <span
                key={fow.seq}
                className="rounded-lg border border-stadium-border bg-stadium-bg px-2.5 py-1 font-mono text-[11px] text-stadium-muted"
              >
                <strong className="text-stadium-text">{fow.scoreAtDismissal}</strong> ({fow.batterName},{' '}
                {fow.overNumber - 1}.{fow.ballInOver} ov)
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
