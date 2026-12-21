import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '../../frontend/src/components/ChatPanel';
import type { ChatMessageItem } from '../../frontend/src/types/match';

function renderChatPanel(props: Partial<Parameters<typeof ChatPanel>[0]> = {}) {
  const onApprovedMessage = props.onApprovedMessage ?? vi.fn();
  const result = render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ChatPanel
        matchId="demo"
        messages={props.messages ?? []}
        loading={props.loading ?? false}
        historyError={props.historyError ?? null}
        connectionState={props.connectionState ?? 'live'}
        isAuthenticated={props.isAuthenticated ?? true}
        token={props.token === undefined ? 'jwt-test' : props.token}
        currentUserId={props.currentUserId === undefined ? 'u-self' : props.currentUserId}
        onApprovedMessage={onApprovedMessage}
      />
    </MemoryRouter>
  );
  return { ...result, onApprovedMessage };
}

describe('ChatPanel UI, Accessibility & XSS Safety (Phase 5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows login CTA when unauthenticated and hides composer', () => {
    renderChatPanel({ isAuthenticated: false, token: null, currentUserId: null });
    expect(screen.getByText(/Log in as a fan to join the live chat/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Log in to Chat/i })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('textbox', { name: /Chat message/i })).not.toBeInTheDocument();
  });

  it('renders XSS payloads strictly as plain text with zero executable DOM elements', () => {
    const xssText = '<script>window.__xss=1</script><img src="x" onerror="window.__xss=2" />';
    const msgs: ChatMessageItem[] = [
      {
        id: 'm-xss',
        matchId: 'demo',
        userId: 'u-other',
        name: '<b>Mallory</b>',
        text: xssText,
        createdAt: new Date().toISOString()
      }
    ];
    const { container } = renderChatPanel({ messages: msgs });
    expect(screen.getByText(xssText)).toBeInTheDocument();
    expect(screen.getByText('<b>Mallory</b>')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('sends approved message, updates counter, and invokes onApprovedMessage only after 201', async () => {
    const saved: ChatMessageItem = {
      id: 'm-1',
      matchId: 'demo',
      userId: 'u-self',
      name: 'Self Fan',
      text: 'Kya six tha!',
      createdAt: new Date().toISOString()
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ message: saved })
      })
    );

    const user = userEvent.setup();
    const { onApprovedMessage } = renderChatPanel();
    const input = screen.getByRole('textbox', { name: /Chat message/i });

    await user.type(input, 'Kya six tha!');
    expect(screen.getByText('12/500')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Send chat message/i }));

    expect(await screen.findByDisplayValue('')).toBeInTheDocument();
    expect(onApprovedMessage).toHaveBeenCalledTimes(1);
    expect(onApprovedMessage).toHaveBeenCalledWith(saved);
  });

  it('clears input on 422 moderation block and never adds message publicly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          error: 'Message blocked by moderation policy for abusive or unsafe content.',
          code: 'MODERATION_REJECTED'
        })
      })
    );

    const user = userEvent.setup();
    const { onApprovedMessage } = renderChatPanel();
    const input = screen.getByRole('textbox', { name: /Chat message/i });

    await user.type(input, 'bad words here');
    await user.click(screen.getByRole('button', { name: /Send chat message/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/blocked by moderation policy/i);
    expect(input).toHaveValue('');
    expect(onApprovedMessage).not.toHaveBeenCalled();
  });

  it('preserves user text for retry on 429 rate limit and 503 moderation outage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          error: 'Rate limit exceeded: maximum 5 messages per 10 seconds.',
          code: 'CHAT_RATE_LIMITED'
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          error: 'Chat moderation service is temporarily unavailable.',
          code: 'SERVICE_UNAVAILABLE'
        })
      });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { onApprovedMessage } = renderChatPanel();
    const input = screen.getByRole('textbox', { name: /Chat message/i });

    await user.type(input, 'Keep my cheer!');
    await user.click(screen.getByRole('button', { name: /Send chat message/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Rate limit exceeded/i);
    expect(input).toHaveValue('Keep my cheer!');

    await user.click(screen.getByRole('button', { name: /Send chat message/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    expect(input).toHaveValue('Keep my cheer!');
    expect(onApprovedMessage).not.toHaveBeenCalled();
  });
});
