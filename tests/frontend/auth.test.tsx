import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../frontend/src/App';
import { AuthProvider } from '../../frontend/src/context/AuthContext';

function renderAt(initialPath: string) {
  return render(
    <MemoryRouter
      initialEntries={[initialPath]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Krikbuzz Live Frontend (Phase 1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('renders home match centre shell with honest Phase 1 status and live health check', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ status: 'ok' })
      })
    );

    renderAt('/');

    expect(screen.getByText(/Every ball, every call/i)).toBeInTheDocument();
    expect(screen.getByText(/Deccan Volt/i)).toBeInTheDocument();
    expect(screen.getByText(/Coastal Titans/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/API Online/i)).toBeInTheDocument();
    });
  });

  it('shows inline validation errors on empty signup submission', async () => {
    const user = userEvent.setup();
    renderAt('/signup');

    await user.click(screen.getByRole('button', { name: /create fan account/i }));

    expect(await screen.findByText(/Name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Email is required/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
  });

  it('submits login form to backend API and navigates to profile page on success', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/api/auth/login')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            token: 'jwt-test-token',
            user: {
              id: 'u-123',
              email: 'fan@example.com',
              name: 'Aarav Fan',
              role: 'fan'
            }
          })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          user: {
            id: 'u-123',
            email: 'fan@example.com',
            name: 'Aarav Fan',
            role: 'fan'
          }
        })
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderAt('/login');

    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'password123');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByRole('heading', { name: 'Aarav Fan' })).toBeInTheDocument();
    expect(screen.getByText('fan@example.com')).toBeInTheDocument();
    expect(window.localStorage.getItem('krikbuzz_live_token')).toBe('jwt-test-token');
  });

  it('displays backend error message when login fails with 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Invalid email or password', code: 'UNAUTHORIZED' })
      })
    );

    const user = userEvent.setup();
    renderAt('/login');

    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
