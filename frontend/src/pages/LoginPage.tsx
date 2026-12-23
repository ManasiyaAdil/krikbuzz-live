import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

interface LocationState {
  from?: string;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState | null)?.from || '/profile';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const validateClient = () => {
    const next: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      next.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      next.email = 'Enter a valid email address.';
    }
    if (!password) {
      next.password = 'Password is required.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validateClient()) return;

    setSubmitting(true);
    try {
      await login(email.trim().toLowerCase(), password);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to log in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full min-w-0 max-w-md items-center justify-center px-4 py-10">
      <div className="w-full rounded-3xl border border-stadium-border bg-stadium-surface/95 p-6 shadow-card sm:p-8">
        <div className="mb-6">
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-stadium-volt">
            Fan & Admin Access
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold text-stadium-text">
            Log in to Krikbuzz Live
          </h1>
          <p className="mt-1 text-sm text-stadium-muted">
            Sign in with your verified account to manage your profile and access match features.
          </p>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3 text-sm text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-stadium-text">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              placeholder="fan@example.com"
              className="mt-1.5 w-full rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-volt focus:outline-none focus:ring-2 focus:ring-stadium-volt/25"
            />
            {fieldErrors.email ? (
              <p id="login-email-error" className="mt-1 text-xs text-red-300">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-stadium-text">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 pr-11 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-volt focus:outline-none focus:ring-2 focus:ring-stadium-volt/25"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-stadium-muted hover:text-stadium-text"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.password ? (
              <p id="login-password-error" className="mt-1 text-xs text-red-300">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stadium-volt px-4 py-3 text-sm font-bold text-stadium-bg shadow-volt transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Log in
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stadium-muted">
          New to Krikbuzz Live?{' '}
          <Link to="/signup" className="font-semibold text-stadium-sky hover:underline">
            Create a fan account
          </Link>
        </p>
      </div>
    </div>
  );
}
