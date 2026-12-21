import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Play, ShieldCheck } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { AdminStatusResponse } from '../types/auth';
import type { SimulateResponse } from '../types/match';

export function AdminPage() {
  const { token } = useAuth();
  const [data, setData] = useState<AdminStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [lastSim, setLastSim] = useState<SimulateResponse | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoading(false);
      setError('Missing authentication token.');
      return;
    }

    api
      .adminStatus(token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Failed to verify admin status.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSimulate = async () => {
    if (!token) return;
    setSimulating(true);
    setSimError(null);
    try {
      const res = await api.simulateDelivery('demo', token);
      setLastSim(res);
    } catch (err) {
      setSimError(err instanceof ApiError ? err.message : 'Simulation request failed.');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-stadium-border bg-stadium-surface/95 p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-stadium-text">Admin Dashboard</h1>
              <p className="text-xs text-stadium-muted">
                Backend-enforced controls via{' '}
                <code className="font-mono text-stadium-sky">POST /api/matches/demo/simulate</code>
              </p>
            </div>
          </div>
          <StatusBadge tone="volt">Phase 2 Active</StatusBadge>
        </div>

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-stadium-muted" role="status">
            <Loader2 className="h-4 w-4 animate-spin text-stadium-sky" aria-hidden="true" />
            Confirming backend admin authorization…
          </div>
        ) : error ? (
          <div
            role="alert"
            className="mt-8 flex items-start gap-2.5 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-4 text-sm text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : data ? (
          <div className="mt-8 space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Authorization</p>
                <p className="mt-1 font-mono text-sm font-bold text-stadium-volt">{data.status}</p>
              </div>
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Actor</p>
                <p className="mt-1 truncate text-sm font-semibold text-stadium-text">
                  {data.actor?.email}
                </p>
              </div>
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Role</p>
                <p className="mt-1 font-mono text-sm font-bold text-stadium-sky">
                  {data.actor?.role}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-stadium-border bg-stadium-bg/60 p-5">
              <h2 className="font-display text-base font-bold text-stadium-text">
                Manual Delivery Trigger
              </h2>
              <p className="mt-1 text-xs text-stadium-muted">
                Uses the exact same transaction-safe PostgreSQL simulation engine as the automatic
                scheduler (serialized with <code className="font-mono">SELECT ... FOR UPDATE</code>).
              </p>

              <button
                type="button"
                onClick={handleSimulate}
                disabled={simulating}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-stadium-volt px-5 py-2.5 text-sm font-bold text-stadium-bg shadow-volt transition hover:brightness-105 disabled:opacity-60"
              >
                {simulating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Simulating delivery…
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Simulate 1 Delivery
                  </>
                )}
              </button>

              {simError ? (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3 text-xs text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
                  <span>{simError}</span>
                </div>
              ) : null}

              {lastSim ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-stadium-volt/30 bg-stadium-volt/10 p-3.5 text-xs text-stadium-text">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-stadium-volt" aria-hidden="true" />
                  <div>
                    <p className="font-mono font-bold text-stadium-volt">
                      Committed seq #{lastSim.ball.seq} (Cycle #{lastSim.ball.cycleNumber}, Inn{' '}
                      {lastSim.ball.innings}, Over {lastSim.ball.over})
                    </p>
                    <p className="mt-1 text-stadium-text">{lastSim.ball.description}</p>
                    {lastSim.match.currentInnings ? (
                      <p className="mt-1 font-mono text-[11px] text-stadium-muted">
                        Score: {lastSim.match.currentInnings.runs}/
                        {lastSim.match.currentInnings.wickets} ({lastSim.match.currentInnings.overs}{' '}
                        ov)
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
