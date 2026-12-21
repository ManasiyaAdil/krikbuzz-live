import { AlertCircle, RefreshCw, Trophy } from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import type { LeaderboardEntry } from '../types/match';

export function LeaderboardPanel({
  entries,
  scope,
  cycleNumber,
  currentUserId,
  loading,
  error,
  onScopeChange,
  onRetry
}: {
  entries: LeaderboardEntry[];
  scope: 'all' | 'current';
  cycleNumber: number | null;
  currentUserId: string | null;
  loading: boolean;
  error: string | null;
  onScopeChange: (scope: 'all' | 'current') => void;
  onRetry: () => void;
}) {
  return (
    <section
      aria-labelledby="leaderboard-heading"
      className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky">
            <Trophy className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="leaderboard-heading" className="font-display text-lg font-bold text-stadium-text">
              Live Leaderboard
            </h2>
            <p className="text-xs text-stadium-muted">
              {scope === 'all'
                ? 'Cumulative points across all cycles'
                : `Cycle #${cycleNumber ?? '—'} rankings only`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Leaderboard scope">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            onClick={() => onScopeChange('all')}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              scope === 'all'
                ? 'bg-stadium-volt text-stadium-bg'
                : 'border border-stadium-border bg-stadium-bg text-stadium-muted hover:text-stadium-text'
            }`}
          >
            All Cycles
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'current'}
            onClick={() => onScopeChange('current')}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              scope === 'current'
                ? 'bg-stadium-volt text-stadium-bg'
                : 'border border-stadium-border bg-stadium-bg text-stadium-muted hover:text-stadium-text'
            }`}
          >
            Current Cycle
          </button>
        </div>
      </div>

      {loading && entries.length === 0 ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((row) => (
            <div key={row} className="h-11 animate-pulse rounded-xl bg-stadium-bg/70" />
          ))}
        </div>
      ) : error && entries.length === 0 ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unable to load leaderboard</p>
            <p className="mt-0.5 opacity-85">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 inline-flex items-center gap-1 rounded-md border border-red-300/40 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500/20"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          </div>
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-stadium-border bg-stadium-bg/70 p-6 text-center">
          <p className="text-sm font-medium text-stadium-text">No settled scores yet</p>
          <p className="mt-1 text-xs text-stadium-muted">
            Place a prediction for the next over — rankings update live once the over completes.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {entries.map((entry) => {
            const isSelf = currentUserId !== null && entry.userId === currentUserId;
            const rankStyle =
              entry.rank === 1
                ? 'border-stadium-volt/50 bg-stadium-volt/15 text-stadium-volt'
                : entry.rank === 2
                  ? 'border-stadium-sky/50 bg-stadium-sky/15 text-stadium-sky'
                  : entry.rank === 3
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-stadium-border bg-stadium-surface text-stadium-muted';

            return (
              <div
                key={entry.userId}
                className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                  isSelf
                    ? 'border-stadium-volt/50 bg-stadium-volt/[0.07]'
                    : 'border-stadium-border/75 bg-stadium-bg/75'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold ${rankStyle}`}
                  >
                    #{entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-stadium-text">
                      {entry.name}
                      {isSelf ? (
                        <span className="ml-1.5 align-middle">
                          <StatusBadge tone="volt">You</StatusBadge>
                        </span>
                      ) : null}
                    </p>
                    <p className="font-mono text-[11px] text-stadium-muted">
                      {entry.correctCount} exact · {entry.settledCount} settled
                    </p>
                  </div>
                </div>

                <span className="shrink-0 font-mono text-base font-bold text-stadium-volt">
                  {entry.totalPoints}
                  <span className="ml-1 text-[10px] font-normal text-stadium-muted">pts</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
