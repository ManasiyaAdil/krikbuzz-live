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

function mockHomeMatchResponses() {
  return vi.fn().mockImplementation((url: string) => {
    if (url.includes('/api/matches/demo/scorecard')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          matchId: 'demo',
          title: 'Deccan Volt vs Coastal Titans',
          isSimulated: true,
          formatLabel: 'Simulated 5-Over Showcase',
          status: 'live',
          currentSeq: 2,
          cycleNumber: 1,
          targetRuns: null,
          resultText: null,
          innings: [
            {
              inningsNumber: 1,
              status: 'in_progress',
              battingTeam: { id: 'tA', name: 'Deccan Volt', shortName: 'DVT', primaryColor: '#B9F227' },
              bowlingTeam: { id: 'tB', name: 'Coastal Titans', shortName: 'CTN', primaryColor: '#38BDF8' },
              runs: 10,
              wickets: 0,
              legalBalls: 2,
              overs: '0.2',
              extras: 0,
              wides: 0,
              noBalls: 0,
              runRate: 30,
              batting: [
                {
                  playerId: 'p1',
                  name: 'Aarav Kulkarni',
                  battingOrder: 1,
                  runs: 10,
                  ballsFaced: 2,
                  fours: 1,
                  sixes: 1,
                  strikeRate: 500,
                  isOut: false,
                  dismissalText: null,
                  isOnStrike: true,
                  isAtCrease: true
                }
              ],
              bowling: [
                {
                  playerId: 'b1',
                  name: 'Sahil Gokhale',
                  legalBalls: 2,
                  overs: '0.2',
                  runsConceded: 10,
                  wickets: 0,
                  wides: 0,
                  noBalls: 0,
                  economyRate: 30,
                  isCurrentBowler: true
                }
              ],
              fallOfWickets: []
            }
          ]
        })
      });
    }
    if (url.includes('/api/matches/demo/balls')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          balls: [
            {
              id: 'b1',
              matchId: 'demo',
              matchCycleId: 'c1',
              cycleNumber: 1,
              seq: 1,
              innings: 1,
              over: 1,
              ballInOver: 1,
              batterId: 'p1',
              batterName: 'Aarav Kulkarni',
              bowlerId: 'b1',
              bowlerName: 'Sahil Gokhale',
              runsOffBat: 4,
              extraRuns: 0,
              runs: 4,
              extraType: 'none',
              isLegal: true,
              isWicket: false,
              wicketType: null,
              dismissedPlayerId: null,
              description: '0.1 Sahil Gokhale to Aarav Kulkarni: FOUR! Boundary off the bat.',
              descriptionSource: 'deterministic',
              isAiGenerated: false,
              createdAt: new Date().toISOString()
            }
          ]
        })
      });
    }
    if (url.endsWith('/api/matches')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          matches: [
            {
              id: 'demo',
              title: 'Deccan Volt vs Coastal Titans',
              formatLabel: 'Simulated 5-Over Showcase',
              isSimulated: true,
              status: 'live',
              oversPerInnings: 5,
              currentSeq: 2,
              teamA: { id: 'tA', name: 'Deccan Volt', shortName: 'DVT', primaryColor: '#B9F227' },
              teamB: { id: 'tB', name: 'Coastal Titans', shortName: 'CTN', primaryColor: '#38BDF8' },
              currentCycle: { id: 'c1', cycleNumber: 1, status: 'live', targetRuns: null, resultText: null, winnerTeamId: null },
              currentInnings: {
                id: 'inn1',
                inningsNumber: 1,
                status: 'in_progress',
                battingTeamId: 'tA',
                battingTeamName: 'Deccan Volt',
                battingTeamShortName: 'DVT',
                bowlingTeamId: 'tB',
                bowlingTeamName: 'Coastal Titans',
                bowlingTeamShortName: 'CTN',
                runs: 10,
                wickets: 0,
                legalBalls: 2,
                overs: '0.2',
                currentOverNumber: 1,
                extras: 0,
                wides: 0,
                noBalls: 0,
                runRate: 30,
                targetRuns: null,
                requiredRunRate: null,
                remainingLegalBalls: 28
              },
              lastCompletedResult: null,
              updatedAt: new Date().toISOString()
            }
          ]
        })
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ status: 'ok' })
    });
  });
}

describe('Krikbuzz Live Frontend (Phase 2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('renders live scoreboard, scorecard table, deterministic ball feed, and HTTP polling label', async () => {
    vi.stubGlobal('fetch', mockHomeMatchResponses());
    renderAt('/');

    expect(
      await screen.findByRole('heading', { name: /Deccan Volt vs Coastal Titans/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/HTTP Polling/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulated Match/i)).toBeInTheDocument();
    expect(screen.getAllByText(/10\/0/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Aarav Kulkarni/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Sahil Gokhale/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Deterministic description/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/API Online/i)).toBeInTheDocument();
    });
  });

  it('shows inline API error state when backend match fetch fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network down'))
    );
    renderAt('/');

    expect(await screen.findByText(/Live sync error/i)).toBeInTheDocument();
    expect(screen.getByText(/API Offline/i)).toBeInTheDocument();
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
