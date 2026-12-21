import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="font-mono text-sm font-bold text-stadium-volt">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold text-stadium-text">Page not found</h1>
      <p className="mt-2 text-sm text-stadium-muted">
        That route does not exist inside Krikbuzz Live.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center justify-center rounded-xl bg-stadium-volt px-5 py-2.5 text-sm font-bold text-stadium-bg transition hover:brightness-105"
      >
        Back to Match Centre
      </Link>
    </div>
  );
}
