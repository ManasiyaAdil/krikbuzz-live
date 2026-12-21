import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskMatchPanel } from '../../frontend/src/components/AskMatchPanel';
import { InningsSummaryPanel } from '../../frontend/src/components/InningsSummaryPanel';
import { MatchCharts } from '../../frontend/src/components/MatchCharts';

describe('Phase 6 Frontend Panels (Ask the Match & Innings Summaries)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('submits suggested question chip, renders grounded DB answer, and handles refusal + retry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          answer: 'The top scorer in Cycle #4, Innings 1 is Aarav Kulkarni with 24 runs off 11 balls.',
          source: 'deterministic_db_facts',
          cycleNumber: 4
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          error: 'Too many questions. Please wait 5s before asking again.',
          code: 'ASK_RATE_LIMITED'
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          answer: "I don't have enough recorded match data to answer that question accurately.",
          source: 'refused',
          cycleNumber: 4
        })
      });

    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<AskMatchPanel matchId="demo" />);

    await user.click(screen.getByRole('button', { name: /Who is the top scorer\?/i }));
    expect(await screen.findByText(/Aarav Kulkarni with 24 runs/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Cycle #4/i).length).toBeGreaterThanOrEqual(1);

    const input = screen.getByRole('textbox', { name: /Ask a question about the match/i });
    await user.type(input, 'What is the ball speed?');
    await user.click(screen.getByRole('button', { name: /Ask match question/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many questions/i);

    await user.click(screen.getByRole('button', { name: /Retry/i }));
    expect(
      await screen.findByText(/don't have enough recorded match data/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Safe Refusal/i)).toBeInTheDocument();
  });

  it('renders 3 grounded innings summary highlights, honest AI/fallback badge, and switches tabs', async () => {
    const user = userEvent.setup();
    render(
      <InningsSummaryPanel
        loading={false}
        summaries={[
          {
            id: 's1',
            inningsId: 'i1',
            matchCycleId: 'c4',
            cycleNumber: 4,
            inningsNumber: 1,
            battingTeamName: 'Deccan Volt',
            bowlingTeamName: 'Coastal Titans',
            totalRuns: 48,
            wickets: 2,
            overs: '5.0',
            highlights: ['Highlight one', 'Highlight two', 'Highlight three'],
            source: 'ai',
            model: 'gemini-3.5-flash-lite',
            generatedAt: new Date().toISOString()
          },
          {
            id: 's2',
            inningsId: 'i2',
            matchCycleId: 'c3',
            cycleNumber: 3,
            inningsNumber: 2,
            battingTeamName: 'Coastal Titans',
            bowlingTeamName: 'Deccan Volt',
            totalRuns: 39,
            wickets: 4,
            overs: '5.0',
            highlights: ['Old one', 'Old two', 'Old three'],
            source: 'fallback',
            model: null,
            generatedAt: new Date().toISOString()
          }
        ]}
      />
    );

    expect(screen.getByText('AI Summary')).toBeInTheDocument();
    expect(screen.getByText('Highlight one')).toBeInTheDocument();
    expect(screen.getByText('Highlight two')).toBeInTheDocument();
    expect(screen.getByText('Highlight three')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /C3 · Inn 2/i }));
    expect(screen.getByText('Deterministic Fallback')).toBeInTheDocument();
    expect(screen.getByText('Old one')).toBeInTheDocument();
  });

  it('renders MatchCharts momentum visualization strictly from provided stored deliveries', () => {
    const base = {
      matchId: 'demo',
      matchCycleId: 'c1',
      cycleNumber: 1,
      innings: 1,
      batterId: 'p1',
      batterName: 'Aarav Kulkarni',
      bowlerId: 'b1',
      bowlerName: 'Sahil Gokhale',
      extraType: 'none' as const,
      isLegal: true,
      wicketType: null,
      dismissedPlayerId: null,
      description: 'Ball',
      descriptionSource: 'deterministic' as const,
      isAiGenerated: false,
      createdAt: new Date().toISOString()
    };
    render(
      <MatchCharts
        cycleNumber={1}
        inningsNumber={1}
        battingShortName="DVT"
        balls={[
          { ...base, id: '1', seq: 1, over: 1, ballInOver: 1, runsOffBat: 4, extraRuns: 0, runs: 4, isWicket: false },
          { ...base, id: '2', seq: 2, over: 1, ballInOver: 2, runsOffBat: 6, extraRuns: 0, runs: 6, isWicket: false },
          { ...base, id: '3', seq: 3, over: 2, ballInOver: 1, runsOffBat: 0, extraRuns: 1, runs: 1, extraType: 'wide', isLegal: false, isWicket: false }
        ]}
      />
    );
    expect(screen.getByText(/Innings Momentum/i)).toBeInTheDocument();
    expect(screen.getByText('11 runs')).toBeInTheDocument();
    expect(screen.getByText('Ov 1')).toBeInTheDocument();
    expect(screen.getByText('Ov 2')).toBeInTheDocument();
  });
});
