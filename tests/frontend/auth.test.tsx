import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../frontend/src/App';
import { AuthProvider } from '../../frontend/src/context/AuthContext';

class MockWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  public readyState = 0;
  public url: string;
  public onopen: (() => void) | null = null;
  public onmessage: ((event: { data: string }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }
}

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
          currentSeq: 1,
          cycleNumber: 1,
          targetRuns: null,
          resultText: null,
          innings: [
            {
              inningsNumber: 1,
              status: 'in_progress',
              battingTeam: { id: 'tA', name: 'Deccan Volt', shortName: 'DVT', primaryColor: '#B9F227' },
              bowlingTeam: { id: 'tB', name: 'Coastal Titans', shortName: 'CTN', primaryColor: '#38BDF8' },
              runs: 4,
              wickets: 0,
              legalBalls: 1,
              overs: '0.1',
              extras: 0,
              wides: 0,
              noBalls: 0,
              runRate: 24,
              batting: [
                {
                  playerId: 'p1',
                  name: 'Aarav Kulkarni',
                  battingOrder: 1,
                  runs: 4,
                  ballsFaced: 1,
                  fours: 1,
                  sixes: 0,
                  strikeRate: 400,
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
                  legalBalls: 1,
                  overs: '0.1',
                  runsConceded: 4,
                  wickets: 0,
                  wides: 0,
                  noBalls: 0,
                  economyRate: 24,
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
    if (url.includes('/api/matches/demo/predictions/window')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          window: {
            matchId: 'demo',
            matchCycleId: 'c1',
            cycleNumber: 1,
            currentInnings: 1,
            currentOver: 1,
            currentOverLocked: true,
            oversPerInnings: 5,
            eligibleInnings: 1,
            eligibleOver: 2,
            isOpen: true,
            lockReason: null
          }
        })
      });
    }
    if (url.includes('/api/matches/demo/summaries')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ summaries: [] })
      });
    }
    if (url.includes('/api/matches/demo/chat')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ messages: [], nextCursor: null })
      });
    }
    if (url.includes('/api/matches/demo/leaderboard')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          scope: 'all',
          cycleNumber: null,
          leaderboard: [
            { rank: 1, userId: 'u1', name: 'Top Fan', totalPoints: 23, correctCount: 2, settledCount: 3 }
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
              currentSeq: 1,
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
                runs: 4,
                wickets: 0,
                legalBalls: 1,
                overs: '0.1',
                currentOverNumber: 1,
                extras: 0,
                wides: 0,
                noBalls: 0,
                runRate: 24,
                targetRuns: null,
                requiredRunRate: null,
                remainingLegalBalls: 29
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

describe('Krikbuzz Live Frontend (Phase 3 WebSocket)', () => {
  afterEach(() => {
    MockWebSocket.instances = [];
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('connects native WebSocket at /ws?matchId=demo&since=1, removes HTTP polling label, updates live, and deduplicates', async () => {
    vi.stubGlobal('fetch', mockHomeMatchResponses());
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);

    renderAt('/');

    expect(
      await screen.findByRole('heading', { name: /Deccan Volt vs Coastal Titans/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/HTTP Polling/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(MockWebSocket.instances.length).toBeGreaterThanOrEqual(1);
    });
    const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    expect(ws.url).toContain('/ws?matchId=demo&since=1');

    act(() => {
      ws.emitOpen();
      ws.emitMessage({ type: 'replay_complete', matchId: 'demo', lastSeq: 1, replayedCount: 0 });
    });

    expect(screen.getByText(/WS Live/i)).toBeInTheDocument();

    // Push duplicate seq 1 (must be ignored) and fresh live seq 2 (six!)
    act(() => {
      ws.emitMessage({
        type: 'ball',
        seq: 1,
        id: 'b1',
        matchId: 'demo',
        matchCycleId: 'c1',
        cycleNumber: 1,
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
        description: 'Duplicate ball',
        descriptionSource: 'deterministic',
        isAiGenerated: false,
        isReplay: false,
        createdAt: new Date().toISOString(),
        committedAt: new Date().toISOString(),
        broadcastAt: new Date().toISOString()
      });
      ws.emitMessage({
        type: 'ball',
        seq: 2,
        id: 'b2',
        matchId: 'demo',
        matchCycleId: 'c1',
        cycleNumber: 1,
        innings: 1,
        over: 1,
        ballInOver: 2,
        batterId: 'p1',
        batterName: 'Aarav Kulkarni',
        bowlerId: 'b1',
        bowlerName: 'Sahil Gokhale',
        runsOffBat: 6,
        extraRuns: 0,
        runs: 6,
        extraType: 'none',
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        description: '0.2 Sahil Gokhale to Aarav Kulkarni: SIX! Cleared the boundary.',
        descriptionSource: 'deterministic',
        isAiGenerated: false,
        isReplay: false,
        createdAt: new Date().toISOString(),
        committedAt: new Date().toISOString(),
        broadcastAt: new Date().toISOString(),
        scoreboard: {
          status: 'live',
          cycleNumber: 1,
          inningsNumber: 1,
          inningsStatus: 'in_progress',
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
          remainingLegalBalls: 28,
          lastCompletedResult: null
        }
      });
    });

    expect(await screen.findByText(/CLEARED THE BOUNDARY/i)).toBeInTheDocument();
    expect(screen.queryByText(/Duplicate ball/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/#2/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/SIX!/).length).toBeGreaterThanOrEqual(1);

    // Non-ball WS events update leaderboard & prediction window WITHOUT corrupting ball seq!
    act(() => {
      ws.emitMessage({
        type: 'leaderboard_updated',
        matchId: 'demo',
        leaderboard: [
          { rank: 1, userId: 'u99', name: 'Live Champ', totalPoints: 33, correctCount: 3, settledCount: 4 }
        ],
        updatedAt: new Date().toISOString()
      });
    });
    expect(await screen.findByText('Live Champ')).toBeInTheDocument();
    expect(screen.getByText('33')).toBeInTheDocument();
    // Unauthenticated prediction card prompts login cleanly
    expect(screen.getByText(/Log in to Predict/i)).toBeInTheDocument();

    // Non-ball commentary_updated updates seq #2 IN PLACE (no duplicate rows) and never lets late fallback overwrite AI!
    act(() => {
      ws.emitMessage({
        type: 'commentary_updated',
        matchId: 'demo',
        ballSeq: 2,
        commentary: 'Verified AI line: Aarav Kulkarni smashed a six off Sahil Gokhale!',
        source: 'ai',
        model: 'gemini-3.5-flash-lite'
      });
    });
    expect(await screen.findByText(/Verified AI line: Aarav Kulkarni smashed a six/i)).toBeInTheDocument();
    expect(screen.getByText('AI Commentary')).toBeInTheDocument();

    act(() => {
      ws.emitMessage({
        type: 'commentary_updated',
        matchId: 'demo',
        ballSeq: 2,
        commentary: 'Late fallback must NOT overwrite verified AI',
        source: 'fallback'
      });
    });
    expect(screen.queryByText(/Late fallback must NOT overwrite/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Verified AI line: Aarav Kulkarni smashed a six/i)).toBeInTheDocument();
  });

  it('shows inline error state when initial match fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
    renderAt('/');

    expect(await screen.findByText(/Realtime connection error/i)).toBeInTheDocument();
  });

  it('shows inline validation errors on empty signup submission', async () => {
    const user = userEvent.setup();
    renderAt('/signup');

    await user.click(await screen.findByRole('button', { name: /create fan account/i }));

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

    await user.type(await screen.findByLabelText(/email address/i), 'fan@example.com');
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

    await user.type(await screen.findByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /^log in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
