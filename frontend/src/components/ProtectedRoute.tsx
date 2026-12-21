import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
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
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-stadium-text">Access restricted</h1>
        <p className="mt-2 text-sm text-stadium-muted">
          This section requires an <span className="font-semibold text-stadium-sky">{requiredRole}</span>{' '}
          account. Role checks are enforced by the backend API.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
