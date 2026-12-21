import { useState, type FormEvent } from 'react';
import { AlertCircle, Bot, Loader2, RotateCcw, Send, Sparkles } from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { api, ApiError } from '../lib/api';

interface QaEntry {
  id: string;
  question: string;
  answer: string;
  source?: 'gemini_intent_db_facts' | 'deterministic_db_facts' | 'refused';
  cycleNumber?: number | null;
  error?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has taken the most wickets?',
  'How many runs are needed to win?',
  'How many sixes have been hit?',
  'What happened in the previous over?'
];

const ASK_MAX_LENGTH = 300;

export function AskMatchPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QaEntry[]>([]);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;
    if (trimmed.length > ASK_MAX_LENGTH) {
      setErrorBanner(`Question must be ${ASK_MAX_LENGTH} characters or fewer.`);
      return;
    }

    setLoading(true);
    setErrorBanner(null);
    setLastFailedQuestion(null);

    try {
      const res = await api.askMatch(matchId, trimmed);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: trimmed,
          answer: res.answer,
          source: res.source,
          cycleNumber: res.cycleNumber
        },
        ...prev.slice(0, 14)
      ]);
      setQuestion('');
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to reach Ask the Match right now. Please retry.';
      setErrorBanner(msg);
      setLastFailedQuestion(trimmed);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      id="ask-match"
      aria-labelledby="ask-match-heading"
      className="flex min-w-0 max-w-full scroll-mt-20 flex-col overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-volt/40 bg-stadium-volt/15 text-stadium-volt">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="ask-match-heading" className="font-display text-lg font-bold text-stadium-text">
              Ask the Match
            </h2>
            <p className="text-xs text-stadium-muted">
              Grounded strictly in verified PostgreSQL match statistics
            </p>
          </div>
        </div>
        <StatusBadge tone="sky">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          Grounded AI
        </StatusBadge>
      </div>

      {/* Suggested Question Chips */}
      <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Suggested match questions">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => {
              setQuestion(q);
              void submitQuestion(q);
            }}
            className="rounded-full border border-stadium-border bg-stadium-bg/80 px-3 py-1 text-[11px] font-medium text-stadium-muted transition hover:border-stadium-sky/50 hover:text-stadium-text disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="mt-4 space-y-2" noValidate>
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <div className="flex gap-2">
          <input
            id="ask-match-input"
            type="text"
            maxLength={ASK_MAX_LENGTH}
            value={question}
            disabled={loading}
            onChange={(e) => {
              setQuestion(e.target.value);
              if (errorBanner) setErrorBanner(null);
            }}
            placeholder="Ask about scores, top scorer, run rate, wickets…"
            className="min-w-0 flex-1 rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-sky focus:outline-none focus:ring-2 focus:ring-stadium-sky/25 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            aria-label="Ask match question"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stadium-sky px-4 py-2.5 text-sm font-bold text-stadium-bg transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{loading ? 'Checking…' : 'Ask'}</span>
          </button>
        </div>
      </form>

      {/* Error Banner with Retry */}
      {errorBanner ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stadium-live/40 bg-stadium-live/10 p-3 text-xs text-red-200"
        >
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {errorBanner}
          </span>
          {lastFailedQuestion ? (
            <button
              type="button"
              onClick={() => void submitQuestion(lastFailedQuestion)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300/40 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-500/20"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Session Q&A History */}
      <div
        aria-live="polite"
        className="mt-4 max-h-[280px] space-y-2.5 overflow-y-auto pr-1"
      >
        {history.length === 0 ? (
          <div className="rounded-2xl border border-stadium-border/70 bg-stadium-bg/70 p-4 text-center text-xs text-stadium-muted">
            Ask a match question or tap a chip above. Unsupported questions are safely refused.
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-stadium-border/75 bg-stadium-bg/80 p-3"
            >
              <p className="text-xs font-semibold text-stadium-text">{item.question}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-stadium-text/90">
                {item.answer}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-stadium-muted">
                {item.cycleNumber ? <span>Cycle #{item.cycleNumber}</span> : null}
                <span>
                  {item.source === 'gemini_intent_db_facts'
                    ? 'AI Intent · DB Facts'
                    : item.source === 'refused'
                      ? 'Safe Refusal'
                      : 'Verified DB Facts'}
                </span>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
