import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { AdminStatusResponse } from '../types/auth';

export function AdminPage() {
  const { token } = useAuth();
  const [data, setData] = useState<AdminStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
                Verified via <code className="font-mono text-stadium-sky">GET /api/admin/status</code>
              </p>
            </div>
          </div>
          <StatusBadge tone="sky">Phase 1 RBAC Shell</StatusBadge>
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
          <div className="mt-8 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Authorization</p>
                <p className="mt-1 font-mono text-sm font-bold text-stadium-volt">{data.status}</p>
              </div>
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Active Phase</p>
                <p className="mt-1 font-mono text-sm font-bold text-stadium-text">Phase {data.phase}</p>
              </div>
              <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
                <p className="text-xs uppercase tracking-wider text-stadium-muted">Simulation Engine</p>
                <p className="mt-1 font-mono text-xs font-semibold text-stadium-sky">
                  {data.simulationEngine}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-stadium-border bg-stadium-bg/50 p-4 text-sm text-stadium-muted">
              Manual ball simulation controls (<code className="font-mono text-stadium-text">POST /api/matches/:id/simulate</code>)
              will be added in Phase 2 using the same transaction-safe engine as the automatic simulator.
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
