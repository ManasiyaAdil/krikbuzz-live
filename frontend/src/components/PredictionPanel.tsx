import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock, Loader2, Lock, Target } from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { api, ApiError } from '../lib/api';
import type {
  PredictionBucket,
  PredictionItem,
  PredictionWindowInfo
} from '../types/match';

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big over' }
];

function getResultBadge(item: PredictionItem): {
  label: string;
  tone: 'volt' | 'sky' | 'warn' | 'live' | 'muted';
} {
  if (item.status === 'pending') return { label: 'Open · Pending', tone: 'sky' };
  if (item.status === 'locked') return { label: 'Locked · In play', tone: 'warn' };
  if (item.status === 'voided') return { label: 'Voided · 0 pts', tone: 'muted' };
  if (item.points === 10) return { label: 'Exact · +10 pts', tone: 'volt' };
  if (item.points === 3) return { label: 'Adjacent · +3 pts', tone: 'sky' };
  return { label: 'Miss · 0 pts', tone: 'live' };
}

export function PredictionPanel({
  matchId,
  windowInfo,
  myPredictions,
  totalPoints,
  isAuthenticated,
  token,
  loading,
  onSubmitted,
  onRefreshState
}: {
  matchId: string;
  windowInfo: PredictionWindowInfo | null;
  myPredictions: PredictionItem[];
  totalPoints: number;
  isAuthenticated: boolean;
  token: string | null;
  loading: boolean;
  onSubmitted: (prediction: PredictionItem, window: PredictionWindowInfo) => void;
  onRefreshState: () => void;
}) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Clear stale confirmation banner once the prediction target rolls to a new cycle/innings/over.
  useEffect(() => {
    setSubmitSuccess(null);
  }, [windowInfo?.cycleNumber, windowInfo?.eligibleInnings, windowInfo?.eligibleOver]);

  const existingForTarget =
    windowInfo && windowInfo.isOpen && windowInfo.eligibleInnings !== null && windowInfo.eligibleOver !== null
      ? myPredictions.find(
          (p) =>
            p.cycleNumber === windowInfo.cycleNumber &&
            p.innings === windowInfo.eligibleInnings &&
            p.over === windowInfo.eligibleOver
        ) ?? null
      : null;

  const handleSubmit = async () => {
    if (!token || !windowInfo || !windowInfo.isOpen || !selectedBucket) return;
    if (windowInfo.eligibleInnings === null || windowInfo.eligibleOver === null) return;

    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    try {
      const res = await api.placePrediction(matchId, token, {
        innings: windowInfo.eligibleInnings,
        over: windowInfo.eligibleOver,
        bucket: selectedBucket,
        expectedCycleNumber: windowInfo.cycleNumber
      });
      onSubmitted(res.prediction, res.window);
      setSubmitSuccess(
        `Locked in "${res.prediction.bucket}" for Cycle #${res.prediction.cycleNumber}, Inn ${res.prediction.innings}, Over ${res.prediction.over}.`
      );
      setSelectedBucket(null);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to submit prediction. Please try again.';
      setSubmitError(message);
      // Always re-sync authoritative window/predictions after rejection (e.g. over locked mid-flight).
      onRefreshState();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="predictions-heading"
      className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-volt/40 bg-stadium-volt/15 text-stadium-volt">
            <Target className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="predictions-heading" className="font-display text-lg font-bold text-stadium-text">
              Over Predictions
            </h2>
            <p className="text-xs text-stadium-muted">
              10 pts exact · 3 pts adjacent · 0 miss (incl. extras)
            </p>
          </div>
        </div>

        {!windowInfo ? (
          <StatusBadge tone="muted">Loading</StatusBadge>
        ) : existingForTarget ? (
          <StatusBadge tone="sky">Predicted</StatusBadge>
        ) : windowInfo.isOpen ? (
          <StatusBadge tone="volt" pulse>
            Open
          </StatusBadge>
        ) : (
          <StatusBadge tone="warn">Locked</StatusBadge>
        )}
      </div>

      {/* Authoritative target window summary */}
      {loading && !windowInfo ? (
        <div className="mt-4 h-28 animate-pulse rounded-2xl bg-stadium-bg/70" />
      ) : windowInfo ? (
        <div className="mt-4 rounded-2xl border border-stadium-border bg-stadium-bg/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-stadium-muted">
              Cycle <strong className="text-stadium-text">#{windowInfo.cycleNumber}</strong>
              {windowInfo.isOpen && windowInfo.eligibleOver !== null ? (
                <>
                  {' '}
                  · Target:{' '}
                  <strong className="text-stadium-volt">
                    Inn {windowInfo.eligibleInnings}, Over {windowInfo.eligibleOver}
                  </strong>
                </>
              ) : null}
            </span>
            {windowInfo.currentOverLocked ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-amber-300">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Over {windowInfo.currentOver} locked
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-stadium-sky">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Locks on 1st ball
              </span>
            )}
          </div>

          {!isAuthenticated ? (
            <div className="mt-4 rounded-xl border border-stadium-border bg-stadium-surface p-4 text-center">
              <p className="text-xs text-stadium-muted">
                Sign in with a fan account to submit over predictions and climb the leaderboard.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Link
                  to="/login"
                  className="rounded-lg bg-stadium-volt px-4 py-2 text-xs font-bold text-stadium-bg transition hover:brightness-105"
                >
                  Log in to Predict
                </Link>
                <Link
                  to="/signup"
                  className="rounded-lg border border-stadium-border bg-stadium-bg px-4 py-2 text-xs font-semibold text-stadium-text hover:border-stadium-sky/60"
                >
                  Sign up
                </Link>
              </div>
            </div>
          ) : !windowInfo.isOpen ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>{windowInfo.lockReason ?? 'Prediction window is currently locked.'}</span>
            </div>
          ) : existingForTarget ? (
            <div
              role={submitSuccess ? 'status' : undefined}
              className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs text-stadium-text ${
                submitSuccess
                  ? 'border-stadium-volt/40 bg-stadium-volt/10'
                  : 'border-stadium-sky/35 bg-stadium-sky/10'
              }`}
            >
              <CheckCircle2
                className={`mt-0.5 h-4 w-4 shrink-0 ${submitSuccess ? 'text-stadium-volt' : 'text-stadium-sky'}`}
                aria-hidden="true"
              />
              <div>
                <p className={`font-semibold ${submitSuccess ? 'text-stadium-volt' : 'text-stadium-sky'}`}>
                  {submitSuccess
                    ? submitSuccess
                    : `Prediction placed for Inn ${existingForTarget.innings}, Over ${existingForTarget.over}`}
                </p>
                <p className="mt-0.5 text-stadium-muted">
                  Your pick:{' '}
                  <strong className="font-mono text-stadium-text">{existingForTarget.bucket} runs</strong>{' '}
                  · Awaiting over completion.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div
                role="radiogroup"
                aria-label={`Runs bucket for innings ${windowInfo.eligibleInnings} over ${windowInfo.eligibleOver}`}
                className="grid grid-cols-3 gap-2"
              >
                {BUCKETS.map((b) => {
                  const active = selectedBucket === b.value;
                  return (
                    <button
                      key={b.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={submitting}
                      onClick={() => {
                        setSelectedBucket(b.value);
                        setSubmitError(null);
                        setSubmitSuccess(null);
                      }}
                      className={`rounded-xl border px-2 py-3 text-center transition focus-visible:outline-stadium-volt ${
                        active
                          ? 'border-stadium-volt bg-stadium-volt/15 text-stadium-volt shadow-volt'
                          : 'border-stadium-border bg-stadium-surface text-stadium-text hover:border-stadium-sky/50'
                      }`}
                    >
                      <span className="block font-mono text-sm font-bold">{b.label}</span>
                      <span className="mt-0.5 block text-[10px] text-stadium-muted">{b.hint}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!selectedBucket || submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stadium-volt px-4 py-2.5 text-sm font-bold text-stadium-bg transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Submitting prediction…
                  </>
                ) : selectedBucket ? (
                  `Submit "${selectedBucket}" for Over ${windowInfo.eligibleOver}`
                ) : (
                  'Select a runs bucket'
                )}
              </button>
            </div>
          )}

          {submitError ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3 text-xs text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          ) : null}

          {submitSuccess && !existingForTarget ? (
            <div
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl border border-stadium-volt/40 bg-stadium-volt/10 p-3 text-xs text-stadium-text"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-stadium-volt" aria-hidden="true" />
              <span>{submitSuccess}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Personal prediction history */}
      {isAuthenticated ? (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stadium-muted">
              Your Predictions
            </h3>
            <span className="font-mono text-xs font-bold text-stadium-volt">
              {totalPoints} pts total
            </span>
          </div>

          {myPredictions.length === 0 ? (
            <p className="rounded-xl border border-stadium-border/70 bg-stadium-bg/60 p-3 text-center text-xs text-stadium-muted">
              No predictions placed yet. Pick a bucket above before the next over starts!
            </p>
          ) : (
            <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {myPredictions.map((item) => {
                const badge = getResultBadge(item);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stadium-border/70 bg-stadium-bg/75 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-semibold text-stadium-text">
                        C{item.cycleNumber} · Inn {item.innings} · Ov {item.over}{' '}
                        <span className="text-stadium-volt">({item.bucket})</span>
                      </p>
                      <p className="text-[11px] text-stadium-muted">
                        {item.status === 'settled'
                          ? `Actual: ${item.actualRuns} runs (${item.actualBucket})`
                          : item.status === 'voided'
                            ? 'Over never started (voided)'
                            : item.status === 'locked'
                              ? 'Over underway — waiting to settle'
                              : 'Waiting for over to start'}
                      </p>
                    </div>
                    <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
