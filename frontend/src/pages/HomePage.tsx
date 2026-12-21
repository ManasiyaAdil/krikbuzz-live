import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  Radio,
  ShieldCheck,
  Target,
  Trophy,
  AlertCircle,
  Loader2,
  ArrowRight
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

type HealthState =
  | { status: 'loading' }
  | { status: 'online' }
  | { status: 'offline'; message: string };

const ROADMAP_MODULES = [
  {
    title: 'Live Scoreboard & Engine',
    phase: 'Phase 2',
    description: 'Always-live simulated 5-over showcase (ID: "demo"), legal balls, extras, strike rotation, run rate.',
    icon: Activity
  },
  {
    title: 'WebSocket Replay Feed',
    phase: 'Phase 3',
    description: 'Native ws broadcast under 1s with persistent sequence numbers and gap-free reconnect replay.',
    icon: Radio
  },
  {
    title: 'Detailed Scorecard',
    phase: 'Phase 2',
    description: 'Live batter, bowler, extras, and fall-of-wickets breakdown synced across match cycles.',
    icon: ClipboardList
  },
  {
    title: 'Over Predictions',
    phase: 'Phase 4',
    description: 'Pick 0-5, 6-10, or 11+ before each over starts. Atomic locking with 10 / 3 / 0 scoring.',
    icon: Target
  },
  {
    title: 'Live Leaderboard',
    phase: 'Phase 4',
    description: 'Real-time fan rankings with deterministic tie-breaking after every settled over.',
    icon: Trophy
  },
  {
    title: 'Fan Chat & Moderation',
    phase: 'Phase 5',
    description: 'Match-specific chat with 5 msg / 10s rate limit and AI abuse filtering returning HTTP 422.',
    icon: MessageSquare
  },
  {
    title: 'Ask the Match (AI)',
    phase: 'Phase 6',
    description: 'Grounded Q&A using verified PostgreSQL stats, prompt-injection defense, and safe refusals.',
    icon: Bot
  },
  {
    title: 'AI Commentary & Summary',
    phase: 'Phase 6',
    description: 'Async one-line ball commentary and three grounded innings highlights without delaying feed.',
    icon: BarChart3
  }
];

export function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const [health, setHealth] = useState<HealthState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    api
      .getHealth()
      .then((res) => {
        if (!active) return;
        if (res.status === 'ok') {
          setHealth({ status: 'online' });
        } else {
          setHealth({ status: 'offline', message: 'Unexpected health response' });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setHealth({
          status: 'offline',
          message: error instanceof Error ? error.message : 'Backend unreachable'
        });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Hero stadium card */}
      <section
        aria-labelledby="hero-heading"
        className="stadium-grid relative overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/90 p-6 shadow-card sm:p-10"
      >
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-stadium-volt/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-stadium-sky/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="volt">Phase 1 · Foundation</StatusBadge>
              <StatusBadge tone="sky">Simulated Match Format</StatusBadge>
              {health.status === 'loading' ? (
                <StatusBadge tone="muted">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Checking API…
                </StatusBadge>
              ) : health.status === 'online' ? (
                <StatusBadge tone="volt" pulse>
                  API Online
                </StatusBadge>
              ) : (
                <StatusBadge tone="live">API Offline</StatusBadge>
              )}
            </div>

            <h1
              id="hero-heading"
              className="mt-4 font-display text-3xl font-bold tracking-tight text-stadium-text sm:text-5xl"
            >
              Every ball, every call,{' '}
              <span className="text-stadium-volt">verified in real time.</span>
            </h1>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-stadium-muted sm:text-base">
              Krikbuzz Live is a real-time simulated cricket match centre built for reliable
              ball-by-ball replay, over-based fan predictions, moderated live chat, and grounded AI
              match analytics. No fake international scores — simulated showcase only.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/profile"
                    className="inline-flex items-center gap-2 rounded-xl bg-stadium-volt px-5 py-3 text-sm font-bold text-stadium-bg shadow-volt transition hover:brightness-105"
                  >
                    Open Profile ({user?.role})
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {user?.role === 'admin' ? (
                    <Link
                      to="/admin"
                      className="inline-flex items-center gap-2 rounded-xl border border-stadium-sky/40 bg-stadium-sky/10 px-5 py-3 text-sm font-semibold text-stadium-sky transition hover:bg-stadium-sky/20"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      Admin Dashboard
                    </Link>
                  ) : null}
                </>
              ) : (
                <>
                  <Link
                    to="/signup"
                    className="inline-flex items-center gap-2 rounded-xl bg-stadium-volt px-5 py-3 text-sm font-bold text-stadium-bg shadow-volt transition hover:brightness-105"
                  >
                    Create Fan Account
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 rounded-xl border border-stadium-border bg-stadium-bg/70 px-5 py-3 text-sm font-semibold text-stadium-text transition hover:border-stadium-volt/50"
                  >
                    Log In
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Honest Phase 1 fixture preview card */}
          <aside
            aria-label="Scheduled demo match preview"
            className="w-full max-w-sm shrink-0 rounded-2xl border border-stadium-border bg-stadium-bg/85 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-stadium-muted">
                Match ID: <span className="text-stadium-volt">demo</span>
              </span>
              <StatusBadge tone="warn">Simulator Phase 2</StatusBadge>
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-stadium-border/70 bg-stadium-surface px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-stadium-volt/15 font-mono text-xs font-bold text-stadium-volt"
                    aria-hidden="true"
                  >
                    DVT
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-stadium-text">Deccan Volt</p>
                    <p className="text-[11px] text-stadium-muted">Fictional squad · 11 players</p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-stadium-muted">—</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-stadium-border/70 bg-stadium-surface px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-stadium-sky/15 font-mono text-xs font-bold text-stadium-sky"
                    aria-hidden="true"
                  >
                    CTN
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-stadium-text">Coastal Titans</p>
                    <p className="text-[11px] text-stadium-muted">Fictional squad · 11 players</p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold text-stadium-muted">—</span>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-stadium-muted">
              Simulated 5-over showcase. Live ball generation, sequence replay, and scoreboards are
              scheduled for Phases 2–3 and intentionally not mocked here.
            </p>
          </aside>
        </div>

        {/* Live API health error alert if backend offline */}
        {health.status === 'offline' ? (
          <div
            role="alert"
            className="mt-6 flex items-start gap-3 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3.5 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
            <div>
              <p className="font-semibold">Backend health check failed</p>
              <p className="mt-0.5 text-red-200/80">{health.message}</p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Active Phase 1 Capabilities */}
      <section aria-labelledby="active-heading" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="active-heading" className="font-display text-xl font-bold text-stadium-text">
            Active in Phase 1
          </h2>
          <span className="text-xs text-stadium-muted">Implemented & wired to backend API</span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            {
              title: 'Health Endpoint',
              detail: 'GET /api/health returns {"status":"ok"} with Helmet, CORS, and structured logging.'
            },
            {
              title: 'Fan Auth & JWT',
              detail: 'POST /api/auth/signup & /login with bcrypt hashing, Zod validation, and role lock.'
            },
            {
              title: 'Backend RBAC',
              detail: 'Public signup always assigns fan. GET /api/admin/status enforces admin role server-side.'
            }
          ].map((item) => (
            <article
              key={item.title}
              className="rounded-2xl border border-stadium-volt/25 bg-stadium-surface/80 p-5"
            >
              <div className="flex items-center gap-2 text-stadium-volt">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-stadium-text">{item.title}</h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-stadium-muted">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Upcoming Modules (Honest Empty/Planned States) */}
      <section aria-labelledby="roadmap-heading" className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="roadmap-heading" className="font-display text-xl font-bold text-stadium-text">
            Match Centre Modules
          </h2>
          <span className="text-xs text-stadium-muted">Scheduled in Phases 2–6</span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROADMAP_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <article
                key={mod.title}
                className="flex flex-col rounded-2xl border border-stadium-border bg-stadium-surface/60 p-5 opacity-95"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stadium-border bg-stadium-bg text-stadium-sky">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <StatusBadge tone="muted">{mod.phase}</StatusBadge>
                </div>
                <h3 className="mt-4 text-sm font-semibold text-stadium-text">{mod.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stadium-muted">{mod.description}</p>
                <span className="mt-auto pt-4 font-mono text-[10px] uppercase tracking-wider text-stadium-muted/80">
                  Not implemented yet
                </span>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
