import { Link, Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/auth';

export function ProtectedRoute({
  children,
  requiredRole
}: {
  children: ReactNode;
  requiredRole?: UserRole;
}) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-live="polite">
        <div className="flex items-center gap-2.5 text-sm text-stadium-muted">
          <Loader2 className="h-5 w-5 animate-spin text-stadium-volt" aria-hidden="true" />
          Verifying session…
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requiredRole && user?.role !== requiredRole) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-3xl border border-stadium-border bg-stadium-surface/95 p-8 text-center shadow-card">
          <span className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/10 text-amber-300">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="font-display text-2xl font-bold text-stadium-text">Access restricted</h1>
          <p className="mt-2 text-sm text-stadium-muted [text-wrap:balance]">
            This section requires an <span className="font-semibold text-stadium-sky">{requiredRole}</span>{' '}
            account. Role permissions are enforced server-side.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-stadium-volt px-5 py-2.5 text-sm font-bold text-stadium-bg transition hover:brightness-105"
          >
            Back to Match Centre
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
