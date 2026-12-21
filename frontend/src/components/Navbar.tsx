import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Shield, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-stadium-volt/15 text-stadium-volt'
        : 'text-stadium-muted hover:bg-stadium-elevated hover:text-stadium-text'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-stadium-border/90 bg-stadium-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg pr-2 focus-visible:outline-stadium-volt"
          aria-label="Krikbuzz Live home"
        >
          <BrandMark className="h-9 w-9 shrink-0" />
          <div className="leading-tight">
            <span className="font-display text-lg font-bold tracking-tight text-stadium-text">
              Krikbuzz <span className="text-stadium-volt">Live</span>
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-stadium-muted">
              Match Centre · Simulated
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          <NavLink to="/" end className={navLinkClass}>
            Match Centre
          </NavLink>
          {isAuthenticated ? (
            <>
              <NavLink to="/profile" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-4 w-4" aria-hidden="true" />
                  Profile
                </span>
              </NavLink>
              {user?.role === 'admin' ? (
                <NavLink to="/admin" className={navLinkClass}>
                  <span className="inline-flex items-center gap-1.5">
                    <Shield className="h-4 w-4" aria-hidden="true" />
                    Admin
                  </span>
                </NavLink>
              ) : null}
              <button
                type="button"
                onClick={handleLogout}
                className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-stadium-border bg-stadium-surface px-3 py-2 text-sm font-medium text-stadium-muted transition hover:border-stadium-live/50 hover:text-stadium-text"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <div className="ml-2 flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-stadium-text transition hover:bg-stadium-elevated"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-stadium-volt px-4 py-2 text-sm font-bold text-stadium-bg transition hover:brightness-105 shadow-volt"
              >
                Join as Fan
              </Link>
            </div>
          )}
        </nav>

        {/* Mobile menu trigger */}
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-lg border border-stadium-border p-2 text-stadium-text md:hidden"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {menuOpen ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="border-t border-stadium-border bg-stadium-surface px-4 pb-4 pt-2 md:hidden"
        >
          <div className="flex flex-col gap-1">
            <NavLink to="/" end className={navLinkClass} onClick={() => setMenuOpen(false)}>
              Match Centre
            </NavLink>
            {isAuthenticated ? (
              <>
                <NavLink
                  to="/profile"
                  className={navLinkClass}
                  onClick={() => setMenuOpen(false)}
                >
                  Profile ({user?.name})
                </NavLink>
                {user?.role === 'admin' ? (
                  <NavLink
                    to="/admin"
                    className={navLinkClass}
                    onClick={() => setMenuOpen(false)}
                  >
                    Admin Dashboard
                  </NavLink>
                ) : null}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stadium-border bg-stadium-bg px-4 py-2.5 text-sm font-medium text-stadium-text"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg border border-stadium-border bg-stadium-bg px-4 py-2.5 text-center text-sm font-medium text-stadium-text"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg bg-stadium-volt px-4 py-2.5 text-center text-sm font-bold text-stadium-bg"
                >
                  Join as Fan
                </Link>
              </div>
            )}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
