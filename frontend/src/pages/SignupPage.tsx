import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const validateClient = () => {
    const next: FieldErrors = {};
    if (name.trim().length < 2) {
      next.name = 'Name must be at least 2 characters long.';
    }
    if (!email.trim()) {
      next.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      next.password = 'Password must be at least 8 characters long.';
    } else if (password.length > 72) {
      next.password = 'Password must be 72 characters or fewer.';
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
      await signup(name.trim(), email.trim().toLowerCase(), password);
      navigate('/profile', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.details?.length) {
          const mapped: FieldErrors = {};
          for (const item of err.details) {
            if (item.field === 'name' || item.field === 'email' || item.field === 'password') {
              mapped[item.field] = item.message;
            }
          }
          setFieldErrors(mapped);
        }
        setError(err.message);
      } else {
        setError('Unable to create your account right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] w-full min-w-0 max-w-md items-center justify-center px-4 py-10">
      <div className="w-full rounded-3xl border border-stadium-border bg-stadium-surface/95 p-6 shadow-card sm:p-8">
        <div className="mb-6">
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-stadium-sky">
            Public Registration
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold text-stadium-text">
            Join Krikbuzz Live
          </h1>
          <p className="mt-1 text-sm text-stadium-muted">
            Public registration always creates a <span className="font-semibold text-stadium-text">fan</span>{' '}
            account. Admin accounts are provisioned securely by backend script only.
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
            <label htmlFor="signup-name" className="block text-sm font-medium text-stadium-text">
              Full name
            </label>
            <input
              id="signup-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'signup-name-error' : undefined}
              placeholder="Aarav Sharma"
              className="mt-1.5 w-full rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-volt focus:outline-none focus:ring-2 focus:ring-stadium-volt/25"
            />
            {fieldErrors.name ? (
              <p id="signup-name-error" className="mt-1 text-xs text-red-300">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-sm font-medium text-stadium-text">
              Email address
            </label>
            <input
              id="signup-email"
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
              aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined}
              placeholder="fan@example.com"
              className="mt-1.5 w-full rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-volt focus:outline-none focus:ring-2 focus:ring-stadium-volt/25"
            />
            {fieldErrors.email ? (
              <p id="signup-email-error" className="mt-1 text-xs text-red-300">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-sm font-medium text-stadium-text">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="signup-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby="signup-password-hint"
                placeholder="At least 8 characters"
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
            <p
              id="signup-password-hint"
              className={`mt-1 text-xs ${fieldErrors.password ? 'text-red-300' : 'text-stadium-muted'}`}
            >
              {fieldErrors.password ?? 'Use 8–72 characters. Passwords are hashed with bcrypt.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stadium-volt px-4 py-3 text-sm font-bold text-stadium-bg shadow-volt transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Creating account…
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Create fan account
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stadium-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-stadium-volt hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
