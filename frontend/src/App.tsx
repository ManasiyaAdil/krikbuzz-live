import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { HomePage } from './pages/HomePage';

// Route-level code splitting keeps the primary live match centre bundle lean.
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import('./pages/SignupPage').then((m) => ({ default: m.SignupPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-stadium-muted" role="status">
      <Loader2 className="h-4 w-4 animate-spin text-stadium-volt" aria-hidden="true" />
      Loading view…
    </div>
  );
}

export function App() {
  return (
    <div className="flex min-h-screen flex-col bg-stadium-bg text-stadium-text">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Navbar />
      <main id="main-content" className="flex-1">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute requiredRole="admin">
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="border-t border-stadium-border/80 bg-stadium-bg/90 py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-center text-xs text-stadium-muted sm:flex-row sm:px-6 sm:text-left">
          <p>
            Krikbuzz Live · Simulated cricket match centre. Teams and scores are fictional for
            demonstration.
          </p>
          <p className="font-mono text-[11px] text-stadium-muted">
            Realtime Match Engine · Grounded AI
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
