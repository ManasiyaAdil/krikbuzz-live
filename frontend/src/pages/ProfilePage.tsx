import { LogOut, Mail, Shield, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  const handleSignOut = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="rounded-3xl border border-stadium-border bg-stadium-surface/95 p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-stadium-volt/40 bg-stadium-volt/15 font-display text-xl font-bold text-stadium-volt">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-stadium-text">{user.name}</h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-stadium-muted">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {user.email}
              </p>
            </div>
          </div>

          <StatusBadge tone={user.role === 'admin' ? 'sky' : 'volt'}>
            {user.role === 'admin' ? 'Admin' : 'Fan'}
          </StatusBadge>
        </div>

        <dl className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
            <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-stadium-muted">
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              User ID
            </dt>
            <dd className="mt-1.5 break-all font-mono text-xs text-stadium-text">{user.id}</dd>
          </div>
          <div className="rounded-2xl border border-stadium-border bg-stadium-bg/70 p-4">
            <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-stadium-muted">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Server-Verified Role
            </dt>
            <dd className="mt-1.5 text-sm font-semibold capitalize text-stadium-text">{user.role}</dd>
          </div>
        </dl>

        <div className="mt-6 rounded-2xl border border-stadium-border bg-stadium-bg/50 p-4 text-xs text-stadium-muted">
          Over predictions, live leaderboard standings, AI-moderated fan chat, async AI commentary,
          Ask the Match Q&amp;A, and innings summaries are all live on the{' '}
          <Link to="/" className="font-semibold text-stadium-volt hover:underline">
            Live Match Centre
          </Link>
          .
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {user.role === 'admin' ? (
            <Link
              to="/admin"
              className="inline-flex items-center gap-2 rounded-xl bg-stadium-sky/15 px-4 py-2.5 text-sm font-semibold text-stadium-sky border border-stadium-sky/40 transition hover:bg-stadium-sky/25"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              Open Admin Dashboard
            </Link>
          ) : null}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-stadium-border bg-stadium-bg px-4 py-2.5 text-sm font-medium text-stadium-text transition hover:border-stadium-live/50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
