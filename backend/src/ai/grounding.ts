import type { BallCommentaryFacts, InningsSummaryFacts } from './provider';

export interface ValidationOutcome {
  valid: boolean;
  reason?: string;
}

// Disallowed fabricated details never recorded by our simulation engine.
const FORBIDDEN_COMMENTARY_PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  { reason: 'Invented shot direction or fielding zone', regex: /\b(cover drive|square drive|on drive|off drive|straight drive|mid-?wicket|mid-?on|mid-?off|long-?on|long-?off|square leg|fine leg|third man|deep extra|extra cover|backward point|short fine|slip|gully|silly point|midwicket|sweep shot|reverse sweep|pull shot|hook shot|upper cut|scoop|helicopter)\b/i },
  { reason: 'Invented fielding/crowd/stadium detail', regex: /\b(crowd|stadium|stands|roars?|cheering|applause|fans erupt|spectators|diving|dived|leapt|sprinted|sliding stop|brilliant catch|great catch|juggling|throws? down the stumps|direct hit)\b/i },
  { reason: 'Invented speed, distance, weather or emotion', regex: /\b(km\/h|kmph|mph|speed|metre|meter|yards?|feet|weather|rain|wind|dew|cloudy|sunny|pitch|bounce|seam|swing|spin|nervous|angry|furious|smiling|celebrating|fist pump|dejected)\b/i }
];

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  single: 1,
  double: 2,
  triple: 3
};

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/**
 * Validates AI-generated single-ball commentary against strictly verified DB ball facts.
 * Checks meaning (not just a numeric whitelist):
 * - Length, plain-text safety (no HTML/markdown/newlines)
 * - No invented shot direction, fielding, crowd, speed, distance, weather, emotions
 * - Wicket & dismissal consistency
 * - Extras consistency (wide / no-ball)
 * - Numeric & verbal run claim consistency
 * - Player name grounding (no unknown capitalized names)
 */
export function validateBallCommentary(
  commentary: string,
  facts: BallCommentaryFacts
): ValidationOutcome {
  const trimmed = commentary.trim();
  if (trimmed.length < 5 || trimmed.length > 160) {
    return { valid: false, reason: 'Commentary length out of bounds' };
  }
  if (/[\r\n<>`#*]/.test(trimmed)) {
    return { valid: false, reason: 'Commentary contains disallowed formatting characters' };
  }

  for (const rule of FORBIDDEN_COMMENTARY_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      return { valid: false, reason: rule.reason };
    }
  }

  const lower = trimmed.toLowerCase();

  // Wicket consistency
  const mentionsWicket = /\b(wicket|bowled|caught|lbw|run out|stumped|hit wicket|dismissed|clean bowled|out!)\b/i.test(lower);
  if (!facts.isWicket && mentionsWicket) {
    return { valid: false, reason: 'Contradictory wicket claim on non-wicket ball' };
  }
  if (facts.isWicket && !mentionsWicket) {
    return { valid: false, reason: 'Wicket ball missing wicket mention' };
  }
  if (facts.isWicket && facts.wicketType) {
    const types: Array<{ type: string; re: RegExp }> = [
      { type: 'bowled', re: /\bbowled\b/i },
      { type: 'caught', re: /\bcaught\b/i },
      { type: 'lbw', re: /\blbw\b/i },
      { type: 'run_out', re: /\brun[- ]out\b/i },
      { type: 'stumped', re: /\bstumped\b/i },
      { type: 'hit_wicket', re: /\bhit[- ]wicket\b/i }
    ];
    for (const t of types) {
      if (t.type !== facts.wicketType && t.re.test(lower)) {
        return { valid: false, reason: `Contradictory dismissal type (${t.type} vs ${facts.wicketType})` };
      }
    }
  }

  // Extras consistency
  const mentionsWide = /\bwide\b/i.test(lower);
  const mentionsNoBall = /\bno[- ]?ball\b/i.test(lower);
  if (facts.extraType === 'wide' && !mentionsWide) {
    return { valid: false, reason: 'Wide ball missing wide mention' };
  }
  if (facts.extraType !== 'wide' && mentionsWide) {
    return { valid: false, reason: 'Contradictory wide mention' };
  }
  if (facts.extraType === 'no_ball' && !mentionsNoBall) {
    return { valid: false, reason: 'No-ball missing no-ball mention' };
  }
  if (facts.extraType !== 'no_ball' && mentionsNoBall) {
    return { valid: false, reason: 'Contradictory no-ball mention' };
  }

  // Numeric & boundary meaning consistency
  const allowedNumbers = new Set<number>([
    facts.totalRuns,
    facts.runsOffBat,
    facts.extraRuns,
    facts.inningsNumber,
    facts.overNumber,
    facts.ballInOver,
    Math.max(0, facts.overNumber - 1)
  ]);

  const digits = trimmed.match(/\d+(?:\.\d+)?/g) ?? [];
  for (const d of digits) {
    if (d.includes('.')) {
      const expectedOv = `${Math.max(0, facts.overNumber - 1)}.${facts.ballInOver}`;
      if (d !== expectedOv) {
        return { valid: false, reason: `Unexpected decimal value "${d}"` };
      }
    } else {
      const n = Number(d);
      if (!allowedNumbers.has(n)) {
        return { valid: false, reason: `Unsupported numeric claim "${d}"` };
      }
    }
  }

  // Verify verbal run claims against actual ball outcome
  if (facts.runsOffBat !== 6 && /\b(six|maximum)\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed six on non-six delivery' };
  }
  if (facts.runsOffBat !== 4 && /\bfour\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed four on non-four delivery' };
  }
  if (facts.runsOffBat < 4 && /\bboundary\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed boundary on non-boundary delivery' };
  }
  if (facts.runsOffBat !== 1 && /\bsingle\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed single when runsOffBat != 1' };
  }
  if (facts.runsOffBat !== 2 && /\bdouble\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed double when runsOffBat != 2' };
  }
  if (facts.runsOffBat !== 3 && /\btriple\b/i.test(lower)) {
    return { valid: false, reason: 'Claimed triple when runsOffBat != 3' };
  }

  // Grammar hygiene: reject awkward "1 runs" so AI commentary reads naturally
  if (/\b1\s+runs\b/i.test(lower)) {
    return { valid: false, reason: 'Ungrammatical plural "1 runs"' };
  }

  // Check "<word> run(s)" phrases
  const words = tokenizeWords(trimmed);
  for (let i = 0; i < words.length - 1; i++) {
    const val = NUMBER_WORDS[words[i]!];
    if (val !== undefined && (words[i + 1] === 'run' || words[i + 1] === 'runs' || words[i + 1] === 'extra' || words[i + 1] === 'extras')) {
      if (!allowedNumbers.has(val)) {
        return { valid: false, reason: `Verbal run mismatch "${words[i]} ${words[i + 1]}"` };
      }
    }
  }

  // Reject any unexpected player-like capitalized words mid-sentence not belonging to batter/bowler
  const allowedNameTokens = new Set([
    ...facts.batterName.toLowerCase().split(/\s+/),
    ...facts.bowlerName.toLowerCase().split(/\s+/),
    'four', 'six', 'wide', 'ball', 'no', 'noball', 'dot', 'out', 'wicket', 'bowled',
    'caught', 'lbw', 'run', 'stumped', 'hit', 'single', 'double', 'triple', 'boundary',
    'extra', 'extras', 'over', 'innings', 'total', 'runs', 'added', 'maximum', 'scored',
    'delivery', 'clean', 'dismissed', 'batter', 'bowler', 'one', 'two', 'three', 'zero',
    'another', 'no-ball', 'penalty'
  ]);
  const sentences = trimmed.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  for (const s of sentences) {
    const tokens = s.split(/\s+/);
    for (let i = 1; i < tokens.length; i++) {
      const clean = tokens[i]!.replace(/[^A-Za-z]/g, '');
      if (clean.length >= 3 && /^[A-Z][a-z]+$/.test(clean) && !allowedNameTokens.has(clean.toLowerCase())) {
        return { valid: false, reason: `Unrecognized capitalized name "${clean}"` };
      }
    }
  }

  return { valid: true };
}

/**
 * Deterministic factual fallback highlights for an innings summary (always 3 distinct facts).
 */
export function buildDeterministicInningsHighlights(
  facts: InningsSummaryFacts
): [string, string, string] {
  const h1 = `${facts.battingTeamName} finished Innings ${facts.inningsNumber} (Cycle ${facts.cycleNumber}) at ${facts.totalRuns}/${facts.wickets} in ${facts.overs} overs (RR ${facts.runRate.toFixed(2)}, ${facts.fours} fours, ${facts.sixes} sixes, ${facts.extras} extras).`;

  const h2 = facts.topScorer
    ? `Top batter: ${facts.topScorer.name} scored ${facts.topScorer.runs} runs off ${facts.topScorer.ballsFaced} balls.`
    : `No batter recorded runs in Innings ${facts.inningsNumber}.`;

  let h3: string;
  if (facts.resultText && facts.inningsNumber === 2) {
    h3 = `Match result: ${facts.resultText}`;
  } else if (facts.topWicketTaker && facts.topWicketTaker.wickets > 0) {
    h3 = `Top bowler: ${facts.topWicketTaker.name} took ${facts.topWicketTaker.wickets} wicket${facts.topWicketTaker.wickets === 1 ? '' : 's'} conceding ${facts.topWicketTaker.runsConceded} runs.`;
  } else if (facts.highestOver) {
    h3 = `Highest-scoring over: Over ${facts.highestOver.overNumber} produced ${facts.highestOver.runs} runs.`;
  } else {
    h3 = facts.targetRuns !== null
      ? `Target set for ${facts.bowlingTeamName}: ${facts.targetRuns} runs.`
      : `${facts.bowlingTeamName} bowled ${facts.overs} overs.`;
  }

  return [h1, h2, h3];
}

/**
 * Validates AI-generated 3-highlight innings summaries against verified facts.
 */
export function validateInningsHighlights(
  highlights: string[],
  facts: InningsSummaryFacts
): ValidationOutcome {
  if (highlights.length !== 3) {
    return { valid: false, reason: 'Innings summary must contain exactly 3 highlights' };
  }

  const normalizedSet = new Set<string>();
  const allowedNumbers = new Set<string>([
    String(facts.cycleNumber),
    String(facts.inningsNumber),
    String(facts.totalRuns),
    String(facts.wickets),
    facts.overs,
    String(facts.extras),
    String(facts.fours),
    String(facts.sixes),
    facts.runRate.toFixed(2),
    facts.runRate.toFixed(1),
    String(Math.round(facts.runRate)),
    String(Math.floor(facts.runRate))
  ]);
  if (facts.targetRuns !== null) allowedNumbers.add(String(facts.targetRuns));
  if (facts.topScorer) {
    allowedNumbers.add(String(facts.topScorer.runs));
    allowedNumbers.add(String(facts.topScorer.ballsFaced));
  }
  if (facts.topWicketTaker) {
    allowedNumbers.add(String(facts.topWicketTaker.wickets));
    allowedNumbers.add(String(facts.topWicketTaker.runsConceded));
  }
  if (facts.highestOver) {
    allowedNumbers.add(String(facts.highestOver.overNumber));
    allowedNumbers.add(String(facts.highestOver.runs));
  }
  if (facts.resultText) {
    for (const n of facts.resultText.match(/\d+/g) ?? []) allowedNumbers.add(n);
  }

  for (const raw of highlights) {
    const h = raw.trim();
    if (h.length < 8 || h.length > 180) {
      return { valid: false, reason: 'Highlight length out of bounds' };
    }
    if (/[\r\n<>`#*]/.test(h)) {
      return { valid: false, reason: 'Highlight contains disallowed formatting' };
    }
    const key = h.toLowerCase();
    if (normalizedSet.has(key)) {
      return { valid: false, reason: 'Duplicate highlight returned' };
    }
    normalizedSet.add(key);

    for (const rule of FORBIDDEN_COMMENTARY_PATTERNS) {
      if (rule.regex.test(h)) {
        return { valid: false, reason: rule.reason };
      }
    }

    const nums = h.match(/\d+(?:\.\d+)?/g) ?? [];
    for (const n of nums) {
      if (!allowedNumbers.has(n)) {
        return { valid: false, reason: `Unsupported number "${n}" in summary highlight` };
      }
    }

    // Semantic boundary validation: prevent cross-stat confusion like "38 runs off 8 balls, hitting 8 sixes"
    const sixMatches = h.matchAll(/(\d+)\s+six(?:es)?\b/gi);
    for (const m of sixMatches) {
      const count = Number(m[1]);
      if (count > facts.sixes) {
        return { valid: false, reason: `Claimed ${count} sixes exceeds innings total ${facts.sixes}` };
      }
      if (facts.topScorer && h.toLowerCase().includes(facts.topScorer.name.toLowerCase())) {
        if (count * 6 > facts.topScorer.runs) {
          return { valid: false, reason: `Impossible ${count} sixes (${count * 6} runs) for ${facts.topScorer.runs}-run knock` };
        }
        if (facts.topScorer.sixes !== undefined && count !== facts.topScorer.sixes) {
          return { valid: false, reason: `Player sixes mismatch (${count} vs ${facts.topScorer.sixes})` };
        }
      }
    }

    const fourMatches = h.matchAll(/(\d+)\s+four(?:s)?\b/gi);
    for (const m of fourMatches) {
      const count = Number(m[1]);
      if (count > facts.fours) {
        return { valid: false, reason: `Claimed ${count} fours exceeds innings total ${facts.fours}` };
      }
      if (facts.topScorer && h.toLowerCase().includes(facts.topScorer.name.toLowerCase())) {
        if (count * 4 > facts.topScorer.runs) {
          return { valid: false, reason: `Impossible ${count} fours (${count * 4} runs) for ${facts.topScorer.runs}-run knock` };
        }
        if (facts.topScorer.fours !== undefined && count !== facts.topScorer.fours) {
          return { valid: false, reason: `Player fours mismatch (${count} vs ${facts.topScorer.fours})` };
        }
      }
    }

    // Batting / bowling cross-attribution check (when distinct players hold each title)
    if (
      facts.topScorer &&
      facts.topWicketTaker &&
      facts.topScorer.name.toLowerCase() !== facts.topWicketTaker.name.toLowerCase()
    ) {
      const hLower = h.toLowerCase();
      if (
        hLower.includes(facts.topWicketTaker.name.toLowerCase()) &&
        /\btop[- ]?scor|\bhighest[- ]?scor|\bscored\b/i.test(hLower) &&
        !hLower.includes(facts.topScorer.name.toLowerCase())
      ) {
        return { valid: false, reason: 'Bowling/batting attribution swap detected' };
      }
      if (
        hLower.includes(facts.topScorer.name.toLowerCase()) &&
        /\btook\s+\d+\s+wicket|\btop\s+bowler|\bhighest\s+wicket/i.test(hLower) &&
        !hLower.includes(facts.topWicketTaker.name.toLowerCase())
      ) {
        return { valid: false, reason: 'Batting/bowling attribution swap detected' };
      }
    }

    // Wicket sanity cap
    const wicketClaims = h.matchAll(/(\d+)\s+wickets?\b/gi);
    for (const wm of wicketClaims) {
      if (Number(wm[1]) > 10) {
        return { valid: false, reason: `Impossible wicket count "${wm[1]}" (>10)` };
      }
    }
  }

  return { valid: true };
}

/**
 * Validates a micro-batched commentary response strictly per ball sequence.
 * Rejects duplicate seqs, foreign seqs (cross-ball leakage), and any item failing
 * single-ball semantic validation.
 */
export function validateBatchedCommentary(
  items: Array<{ seq: number; commentary: string }>,
  factsBatch: BallCommentaryFacts[]
): {
  accepted: Array<{ seq: number; commentary: string }>;
  rejected: Array<{ seq: number; reason: string }>;
} {
  const bySeq = new Map(factsBatch.map((f) => [f.seq, f]));
  const seen = new Set<number>();
  const accepted: Array<{ seq: number; commentary: string }> = [];
  const rejected: Array<{ seq: number; reason: string }> = [];

  for (const item of items) {
    if (!bySeq.has(item.seq)) {
      rejected.push({ seq: item.seq, reason: 'Unknown or foreign seq in batch response' });
      continue;
    }
    if (seen.has(item.seq)) {
      rejected.push({ seq: item.seq, reason: 'Duplicate seq in batch response' });
      continue;
    }
    seen.add(item.seq);
    const facts = bySeq.get(item.seq)!;
    const check = validateBallCommentary(item.commentary, facts);
    if (check.valid) {
      accepted.push({ seq: item.seq, commentary: item.commentary.trim() });
    } else {
      rejected.push({ seq: item.seq, reason: check.reason ?? 'Validation failed' });
    }
  }

  for (const f of factsBatch) {
    if (!seen.has(f.seq)) {
      rejected.push({ seq: f.seq, reason: 'Missing from batch response' });
    }
  }

  return { accepted, rejected };
}
