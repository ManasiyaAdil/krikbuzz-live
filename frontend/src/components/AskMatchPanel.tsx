import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { api, ApiError } from '../lib/api';

interface QaEntry {
  id: string;
  question: string;
  answer: string;
  source?: 'gemini_intent_db_facts' | 'deterministic_db_facts' | 'refused';
  cycleNumber?: number | null;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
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

  // Voice Ask the Match state (Web Speech API)
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    setVoiceSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore unmount stop errors
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote('Voice recognition is not supported in this browser — type your question instead.');
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setListening(false);
      return;
    }

    setVoiceNote(null);
    setErrorBanner(null);

    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setQuestion(transcript.slice(0, ASK_MAX_LENGTH));
          setVoiceNote('Review or edit your spoken question, then tap Ask.');
        }
      };
      rec.onerror = (event) => {
        const msg =
          event.error === 'not-allowed'
            ? 'Microphone permission denied. Allow mic access or type your question.'
            : 'Could not recognize speech. Please try again or type your question.';
        setVoiceNote(msg);
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setVoiceNote('Unable to start microphone input right now.');
      setListening(false);
    }
  };

  const speakAnswer = (text: string) => {
    if (!canSpeak) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = voiceLang;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis errors
    }
  };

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
    setVoiceNote(null);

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
      className="flex min-w-0 max-w-full scroll-mt-32 flex-col overflow-hidden rounded-3xl border border-stadium-border bg-stadium-surface/95 p-4 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stadium-volt/40 bg-stadium-volt/15 text-stadium-volt">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="ask-match-heading" className="font-display text-lg font-bold text-stadium-text">
              Ask the Match
            </h2>
            <p className="text-xs text-stadium-muted">
              Grounded strictly in verified match statistics
            </p>
          </div>
        </div>
        <div className="shrink-0 whitespace-nowrap">
          <StatusBadge tone="sky">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Grounded AI
          </StatusBadge>
        </div>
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

      {/* Composer + Optional Voice Input */}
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
            placeholder="Ask a match question…"
            className="min-w-0 flex-1 rounded-xl border border-stadium-border bg-stadium-bg px-3.5 py-2.5 text-sm text-stadium-text placeholder:text-stadium-muted/60 focus:border-stadium-sky focus:outline-none focus:ring-2 focus:ring-stadium-sky/25 disabled:opacity-60"
          />
          {voiceSupported ? (
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={loading}
              aria-pressed={listening}
              aria-label={listening ? 'Stop voice input' : 'Ask using voice microphone'}
              className={`inline-flex shrink-0 items-center justify-center rounded-xl border px-3 py-2.5 transition disabled:opacity-50 ${
                listening
                  ? 'border-stadium-live bg-stadium-live/20 text-red-200'
                  : 'border-stadium-border bg-stadium-bg text-stadium-muted hover:text-stadium-text'
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4 animate-pulse" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          ) : null}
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

        {/* Voice Controls & Privacy Disclosure */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-stadium-muted">
          <span>
            {voiceSupported
              ? listening
                ? 'Listening… tap mic to stop.'
                : 'Voice uses your browser speech service; review transcript before asking.'
              : 'Voice input unavailable in this browser; text input is active.'}
          </span>
          {voiceSupported ? (
            <div className="flex items-center gap-1" role="group" aria-label="Voice language">
              {(['en-IN', 'hi-IN'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setVoiceLang(lang)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    voiceLang === lang
                      ? 'bg-stadium-sky/20 text-stadium-sky'
                      : 'text-stadium-muted hover:text-stadium-text'
                  }`}
                >
                  {lang === 'en-IN' ? 'EN' : 'HI'}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </form>

      {voiceNote ? (
        <p className="mt-2 text-xs text-stadium-sky" role="status">
          {voiceNote}
        </p>
      ) : null}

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
      <div aria-live="polite" className="dark-scroll mt-4 max-h-[280px] space-y-2.5 overflow-y-auto pr-1">
        {history.length === 0 ? (
          <div className="rounded-2xl border border-stadium-border/70 bg-stadium-bg/70 p-4 text-center text-xs text-stadium-muted [text-wrap:balance]">
            Ask a match question or tap a chip above. Unsupported questions are safely refused.
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-stadium-border/75 bg-stadium-bg/80 p-3"
            >
              <p className="text-xs font-semibold text-stadium-text">{item.question}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-stadium-text/90">{item.answer}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-stadium-muted">
                <div className="flex flex-wrap items-center gap-2">
                  {item.cycleNumber ? <span>Cycle #{item.cycleNumber}</span> : null}
                  <span>
                    {item.source === 'gemini_intent_db_facts'
                      ? 'AI Intent · DB Facts'
                      : item.source === 'refused'
                        ? 'Safe Refusal'
                        : 'Verified DB Facts'}
                  </span>
                </div>
                {canSpeak ? (
                  <button
                    type="button"
                    onClick={() => speakAnswer(item.answer)}
                    aria-label="Read answer aloud"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-stadium-muted hover:text-stadium-sky"
                  >
                    <Volume2 className="h-3 w-3" aria-hidden="true" />
                    Listen
                  </button>
                ) : null}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
