import type { ReactNode } from 'react';

type Tone = 'live' | 'volt' | 'sky' | 'muted' | 'warn';

const TONE_STYLES: Record<Tone, string> = {
  live: 'border-stadium-live/40 bg-stadium-live/15 text-red-300',
  volt: 'border-stadium-volt/40 bg-stadium-volt/15 text-stadium-volt',
  sky: 'border-stadium-sky/40 bg-stadium-sky/15 text-stadium-sky',
  muted: 'border-stadium-border bg-stadium-elevated/80 text-stadium-muted',
  warn: 'border-amber-400/40 bg-amber-500/15 text-amber-200'
};

export function StatusBadge({
  tone = 'muted',
  pulse = false,
  children
}: {
  tone?: Tone;
  pulse?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${TONE_STYLES[tone]}`}
    >
      {pulse ? (
        <span
          className="h-1.5 w-1.5 rounded-full bg-current animate-pulse-dot"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}
