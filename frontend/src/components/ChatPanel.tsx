import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, MessageSquare, Send, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { api, ApiError } from '../lib/api';
import type { ChatMessageItem, WsConnectionState } from '../types/match';

const CHAT_MAX_LENGTH = 500;

export function ChatPanel({
  matchId,
  messages,
  loading,
  historyError,
  connectionState,
  isAuthenticated,
  token,
  currentUserId,
  onApprovedMessage
}: {
  matchId: string;
  messages: ChatMessageItem[];
  loading: boolean;
  historyError: string | null;
  connectionState: WsConnectionState;
  isAuthenticated: boolean;
  token: string | null;
  currentUserId: string | null;
  onApprovedMessage: (msg: ChatMessageItem) => void;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'error' | 'warn' | 'info';
    message: string;
  } | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef<boolean>(true);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  };

  useEffect(() => {
    const el = listRef.current;
    if (!el || !nearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || sending) return;

    const trimmed = text.trim();
    if (!trimmed) {
      setFeedback({ tone: 'error', message: 'Please enter a message before sending.' });
      return;
    }
    if (trimmed.length > CHAT_MAX_LENGTH) {
      setFeedback({
        tone: 'error',
        message: `Message must be ${CHAT_MAX_LENGTH} characters or fewer.`
      });
      return;
    }

    setSending(true);
    setFeedback(null);

    try {
      const res = await api.sendChatMessage(matchId, token, trimmed);
      // Only add AFTER server moderation approval & DB persistence.
      onApprovedMessage(res.message);
      setText('');
      nearBottomRef.current = true;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setFeedback({
            tone: 'error',
            message: err.message || 'Message blocked by moderation policy.'
          });
          // Clear rejected abusive message so user writes a fresh safe comment.
          setText('');
        } else if (err.status === 429) {
          setFeedback({
            tone: 'warn',
            message: err.message || 'Slow down — max 5 messages every 10 seconds.'
          });
          // Preserve text so user can send after window resets.
        } else if (err.status === 503) {
          setFeedback({
            tone: 'warn',
            message:
              err.message ||
              'Moderation service temporarily unavailable. Your message was kept below — please retry shortly.'
          });
          // Preserve text so user can retry deliberately!
        } else {
          setFeedback({ tone: 'error', message: err.message });
        }
      } else {
        setFeedback({
          tone: 'error',
          message: 'Unable to send message right now. Your text was preserved — please retry.'
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      id="fan-chat"
      aria-labelledby="fan-chat-heading"
      className="flex min-w-0 max-w-full scroll-mt-20 flex-col overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="fan-chat-heading" className="font-display text-lg font-bold text-stadium-text">
              Live Fan Chat
            </h2>
            <p className="text-xs text-stadium-muted">
              AI-moderated · Max 5 msgs / 10s · Match ID: <span className="font-mono">{matchId}</span>
            </p>
          </div>
        </div>

        <StatusBadge
          tone={
            connectionState === 'live'
              ? 'volt'
              : connectionState === 'reconnecting'
                ? 'warn'
                : 'muted'
          }
          pulse={connectionState === 'live'}
        >
          {connectionState === 'live' ? (
            <Wifi className="h-3 w-3" aria-hidden="true" />
          ) : (
            <WifiOff className="h-3 w-3" aria-hidden="true" />
          )}
          {connectionState === 'live' ? 'Chat Live' : connectionState}
        </StatusBadge>
      </div>

      {/* Approved Messages Stream (plain-text React rendering — zero dangerouslySetInnerHTML) */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Approved fan chat messages"
        className="mt-4 h-[300px] space-y-2.5 overflow-y-auto rounded-2xl border border-stadium-border/80 bg-stadium-bg/80 p-3"
      >
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-stadium-muted">
            <Loader2 className="h-4 w-4 animate-spin text-stadium-sky" aria-hidden="true" />
            Loading chat history…
          </div>
        ) : historyError ? (
          <div role="alert" className="flex items-start gap-2 p-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-stadium-live" aria-hidden="true" />
            <span>Unable to load chat history: {historyError}</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <MessageSquare className="h-6 w-6 text-stadium-muted/60" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-stadium-text">No messages yet</p>
            <p className="mt-0.5 text-[11px] text-stadium-muted">
              Be the first fan to cheer a boundary or call the next wicket!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = currentUserId !== null && msg.userId === currentUserId;
            return (
              <article
                key={msg.id}
                className={`flex items-start gap-2.5 rounded-xl border p-2.5 ${
                  isSelf
                    ? 'border-stadium-volt/35 bg-stadium-volt/[0.06]'
                    : 'border-stadium-border/60 bg-stadium-surface/80'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold ${
                    isSelf
                      ? 'bg-stadium-volt text-stadium-bg'
                      : 'bg-stadium-sky/20 text-stadium-sky'
                  }`}
                >
                  {(msg.name || 'F').slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <span className="truncate text-xs font-semibold text-stadium-text">
                      {msg.name}
                      {isSelf ? (
                        <span className="ml-1 font-mono text-[10px] text-stadium-volt">(You)</span>
                      ) : null}
                    </span>
                    <time
                      dateTime={msg.createdAt}
                      className="shrink-0 font-mono text-[10px] text-stadium-muted"
                    >
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </time>
                  </div>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-stadium-text/95">
                    {msg.text}
                  </p>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role="alert"
          className={`mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs ${
            feedback.tone === 'warn'
              ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
              : 'border-stadium-live/40 bg-stadium-live/10 text-red-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      ) : null}

      {/* Composer */}
      {!isAuthenticated ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stadium-border bg-stadium-bg/70 px-4 py-3 text-xs">
          <span className="text-stadium-muted">Log in as a fan to join the live chat.</span>
          <Link
            to="/login"
            className="rounded-lg bg-stadium-volt px-3.5 py-1.5 text-xs font-bold text-stadium-bg hover:brightness-105"
          >
            Log in to Chat
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-2" noValidate>
          <label htmlFor="fan-chat-input" className="sr-only">
            Chat message
          </label>
          <div className="flex gap-2">
            <input
              id="fan-chat-input"
              type="text"
              maxLength={CHAT_MAX_LENGTH}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (feedback) setFeedback(null);
              }}
              disabled={sending}
              placeholder="Share a cheer or match take…"
              className="min-w-0 flex-1 rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-volt focus:outline-none focus:ring-2 focus:ring-stadium-volt/25 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || text.trim().length === 0}
              aria-label="Send chat message"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stadium-volt px-4 py-2.5 text-sm font-bold text-stadium-bg transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{sending ? 'Checking…' : 'Send'}</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] text-stadium-muted">
            <span>Plain-text safe rendering. Abusive messages are blocked before posting.</span>
            <span className="font-mono">
              {text.length}/{CHAT_MAX_LENGTH}
            </span>
          </div>
        </form>
      )}
    </section>
  );
}
