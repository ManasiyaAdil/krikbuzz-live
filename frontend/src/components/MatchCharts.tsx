import { BarChart3 } from 'lucide-react';
import type { BallItem } from '../types/match';

interface OverBucket {
  over: number;
  runs: number;
  wickets: number;
  cumulative: number;
}

/**
 * Lightweight, zero-dependency cricket visualizations computed strictly from
 * persisted ball deliveries for the active cycle & innings (zero mock data).
 */
export function MatchCharts({
  balls,
  cycleNumber,
  inningsNumber,
  battingShortName
}: {
  balls: BallItem[];
  cycleNumber: number | null;
  inningsNumber: number | null;
  battingShortName: string | null;
}) {
  const activeBalls = balls.filter(
    (b) =>
      (cycleNumber === null || b.cycleNumber === cycleNumber) &&
      (inningsNumber === null || b.innings === inningsNumber)
  );

  if (activeBalls.length === 0) {
    return (
      <section
        id="charts"
        aria-labelledby="charts-heading"
        className="scroll-mt-24 rounded-3xl border border-stadium-border bg-stadium-surface/90 p-5 shadow-card"
      >
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-stadium-sky" aria-hidden="true" />
          <h2 id="charts-heading" className="font-display text-base font-bold text-stadium-text">
            Innings Progression
          </h2>
        </div>
        <p className="mt-3 text-xs text-stadium-muted">
          Over-by-over scoring charts will appear as soon as the first delivery of this innings is bowled.
        </p>
      </section>
    );
  }

  const byOver = new Map<number, { runs: number; wickets: number }>();
  let fours = 0;
  let sixes = 0;
  let extraRuns = 0;
  let runningRuns = 0;

  for (const b of activeBalls) {
    const entry = byOver.get(b.over) ?? { runs: 0, wickets: 0 };
    entry.runs += b.runs;
    if (b.isWicket) entry.wickets += 1;
    byOver.set(b.over, entry);

    if (b.runsOffBat === 4) fours += 1;
    else if (b.runsOffBat === 6) sixes += 1;
    else runningRuns += b.runsOffBat;
    extraRuns += b.extraRuns;
  }

  const overs: OverBucket[] = [];
  let runningTotal = 0;
  for (const [over, val] of Array.from(byOver.entries()).sort((a, b) => a[0] - b[0])) {
    runningTotal += val.runs;
    overs.push({ over, runs: val.runs, wickets: val.wickets, cumulative: runningTotal });
  }

  const maxOverRuns = Math.max(12, ...overs.map((o) => o.runs));
  const maxCum = Math.max(1, runningTotal);
  const totalRuns = runningTotal || 1;
  const boundaryFourRuns = fours * 4;
  const boundarySixRuns = sixes * 6;

  // SVG cumulative line points
  const chartW = 280;
  const chartH = 72;
  const points =
    overs.length === 1
      ? `10,${chartH - 10} ${chartW - 10},${Math.round(chartH - 10 - (overs[0]!.cumulative / maxCum) * (chartH - 20))}`
      : overs
          .map((o, idx) => {
            const x = Math.round(12 + (idx / (overs.length - 1)) * (chartW - 24));
            const y = Math.round(chartH - 10 - (o.cumulative / maxCum) * (chartH - 20));
            return `${x},${y}`;
          })
          .join(' ');

  return (
    <section
      id="charts"
      aria-labelledby="charts-heading"
      className="min-w-0 max-w-full scroll-mt-32 overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/90 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="charts-heading" className="font-display text-base font-bold text-stadium-text">
              Innings Momentum
            </h2>
            <p className="text-[11px] text-stadium-muted">
              {battingShortName ? `${battingShortName} · ` : ''}Cycle #{cycleNumber ?? '-'} · Inn{' '}
              {inningsNumber ?? '-'} · Derived from stored balls
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 font-mono text-[11px] text-stadium-muted">
          <span>
            4s: <strong className="text-stadium-volt">{fours}</strong>
          </span>
          <span>
            6s: <strong className="text-stadium-sky">{sixes}</strong>
          </span>
          <span>
            Extras: <strong className="text-amber-200">{extraRuns}</strong>
          </span>
        </div>
      </div>

      <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        {/* Runs per over bar chart */}
        <div className="rounded-2xl border border-stadium-border/75 bg-stadium-bg/75 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stadium-muted">
            Runs per Over
          </p>
          <div
            className="mt-3 flex h-[108px] items-end gap-2"
            role="img"
            aria-label={`Runs per over: ${overs.map((o) => `Over ${o.over} has ${o.runs} runs and ${o.wickets} wickets`).join(', ')}`}
          >
            {overs.map((o) => {
              const pct = Math.max(8, Math.round((o.runs / maxOverRuns) * 100));
              return (
                <div key={o.over} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-[10px] font-bold text-stadium-text">
                    {o.runs}
                    {o.wickets > 0 ? (
                      <span className="ml-0.5 text-stadium-live">({o.wickets}W)</span>
                    ) : null}
                  </span>
                  <div className="flex h-[68px] w-full max-w-[44px] items-end rounded-lg bg-stadium-surface/70 p-0.5">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full rounded-md motion-safe:transition-all motion-safe:duration-300 ${
                        o.wickets > 0
                          ? 'bg-stadium-live/85'
                          : o.runs >= 11
                            ? 'bg-stadium-volt'
                            : 'bg-stadium-sky'
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-stadium-muted">Ov {o.over}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Cumulative progression + scoring mix */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-stadium-border/75 bg-stadium-bg/75 p-3.5">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stadium-muted">
                Cumulative Total
              </p>
              <span className="font-mono text-xs font-bold text-stadium-volt">{runningTotal} runs</span>
            </div>
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="mt-1 h-[72px] w-full"
              role="img"
              aria-label={`Cumulative runs progressed to ${runningTotal} across ${overs.length} overs`}
            >
              <line x1="10" y1={chartH - 10} x2={chartW - 10} y2={chartH - 10} stroke="#1e293b" strokeWidth="1" />
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
              {overs.map((o, idx) => {
                const x =
                  overs.length === 1
                    ? chartW - 10
                    : Math.round(12 + (idx / (overs.length - 1)) * (chartW - 24));
                const y = Math.round(chartH - 10 - (o.cumulative / maxCum) * (chartH - 20));
                return <circle key={o.over} cx={x} cy={y} r="3.5" fill="#b9f227" />;
              })}
            </svg>
          </div>

          {/* Scoring Mix Stacked Bar */}
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-stadium-muted">
              Scoring Mix
            </p>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-stadium-surface">
              <div
                style={{ width: `${(boundaryFourRuns / totalRuns) * 100}%` }}
                className="bg-stadium-volt"
                title={`Fours: ${boundaryFourRuns} runs`}
              />
              <div
                style={{ width: `${(boundarySixRuns / totalRuns) * 100}%` }}
                className="bg-stadium-sky"
                title={`Sixes: ${boundarySixRuns} runs`}
              />
              <div
                style={{ width: `${(runningRuns / totalRuns) * 100}%` }}
                className="bg-slate-400"
                title={`Running: ${runningRuns} runs`}
              />
              <div
                style={{ width: `${(extraRuns / totalRuns) * 100}%` }}
                className="bg-amber-400"
                title={`Extras: ${extraRuns} runs`}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-stadium-muted">
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-stadium-volt" aria-hidden="true" />
                4s ({boundaryFourRuns})
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-stadium-sky" aria-hidden="true" />
                6s ({boundarySixRuns})
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
                Run ({runningRuns})
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                Ext ({extraRuns})
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
