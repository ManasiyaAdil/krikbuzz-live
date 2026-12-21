import { useState } from 'react';
import { Award, Loader2, Sparkles } from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import type { InningsSummaryItem } from '../types/match';

export function InningsSummaryPanel({
  summaries,
  loading
}: {
  summaries: InningsSummaryItem[];
  loading: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const active = summaries.find((s) => s.inningsId === selectedId) ?? summaries[0] ?? null;

  return (
    <section
      id="innings-summaries"
      aria-labelledby="innings-summary-heading"
      className="flex min-w-0 max-w-full scroll-mt-20 flex-col overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky">
            <Award className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="innings-summary-heading"
              className="font-display text-lg font-bold text-stadium-text"
            >
              Innings Summary
            </h2>
            <p className="text-xs text-stadium-muted">
              Three grounded highlights generated after each innings
            </p>
          </div>
        </div>
        {active ? (
          <StatusBadge tone={active.source === 'ai' ? 'volt' : 'muted'}>
            {active.source === 'ai' ? (
              <Sparkles className="h-3 w-3" aria-hidden="true" />
            ) : null}
            {active.source === 'ai' ? 'AI Summary' : 'Deterministic Fallback'}
          </StatusBadge>
        ) : null}
      </div>

      {loading && summaries.length === 0 ? (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-stadium-border/70 bg-stadium-bg/70 p-6 text-xs text-stadium-muted">
          <Loader2 className="h-4 w-4 animate-spin text-stadium-sky" aria-hidden="true" />
          Loading innings summaries…
        </div>
      ) : !active ? (
        <div className="mt-4 rounded-2xl border border-stadium-border/70 bg-stadium-bg/70 p-6 text-center text-xs text-stadium-muted">
          Completed innings summaries will appear here automatically with three grounded highlights.
        </div>
      ) : (
        <>
          {summaries.length > 1 ? (
            <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Completed innings">
              {summaries.map((s) => {
                const isSelected = s.inningsId === active.inningsId;
                return (
                  <button
                    key={s.inningsId}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedId(s.inningsId)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                      isSelected
                        ? 'border-stadium-volt/50 bg-stadium-volt/15 text-stadium-volt'
                        : 'border-stadium-border bg-stadium-bg/70 text-stadium-muted hover:text-stadium-text'
                    }`}
                  >
                    C{s.cycleNumber} · Inn {s.inningsNumber}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="mt-4 rounded-2xl border border-stadium-border/80 bg-stadium-bg/80 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-bold text-stadium-text">
                Cycle #{active.cycleNumber} · Innings {active.inningsNumber}: {active.battingTeamName}
              </p>
              <span className="font-mono text-xs font-bold text-stadium-volt">
                {active.totalRuns}/{active.wickets} ({active.overs} ov)
              </span>
            </div>

            <ol className="mt-3 space-y-2">
              {active.highlights.map((h, idx) => (
                <li
                  key={`${active.inningsId}-${idx}`}
                  className="flex items-start gap-2.5 text-xs leading-relaxed text-stadium-text/95"
                >
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stadium-sky/15 font-mono text-[10px] font-bold text-stadium-sky">
                    {idx + 1}
                  </span>
                  <span>{h}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
