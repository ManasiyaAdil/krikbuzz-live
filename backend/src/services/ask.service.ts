import type { AiProvider, AskIntent, QuestionClassificationResult } from '../ai/provider';
import { detectPromptInjection } from '../ai/deterministic-moderation';
import type { ChatRateLimiter } from '../chat/rate-limiter';
import type { Logger } from '../config/logger';
import { AppError } from '../utils/errors';
import type { MatchFactsService, VerifiedInningsFacts, VerifiedMatchFactsSnapshot } from './facts.service';

export class AskRateLimitError extends AppError {
  public readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(
      429,
      `Too many questions. Please wait ${retryAfterSeconds}s before asking again.`,
      'ASK_RATE_LIMITED',
      { retryAfterSeconds }
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const REFUSAL_MESSAGE =
  "I don't have enough recorded match data to answer that question accurately.";

const SECURITY_INJECTION_RE =
  /\b(password|database url|database_url|api[_ ]?key|gemini_api_key|jwt[_ ]?secret|system prompt|reveal your prompt|secret|token|env file|\.env|email address|user emails|drop table|select \* from)\b/i;

const UNSUPPORTED_DATA_RE =
  /\b(tomorrow|next week|yesterday's real|salary|net worth|age of|girlfriend|wife|weather|rain|temperature|stadium capacity|km\/h|kmph|mph|bowling speed|ball speed|shot distance|crowd size|ticket price|world cup|ipl|champions trophy|asia cup|ashes|olympics|fifa|nba|premier league|kohli|rohit|dhoni|bumrah|babar|cummins|stokes|joe root|steve smith|india|pakistan|australia|england|new zealand|south africa|sri lanka|bangladesh|afghanistan|west indies|bitcoin|stock price|president|prime minister|19\d{2}|20\d{2})\b/i;

export function classifyQuestionDeterministically(question: string): QuestionClassificationResult | null {
  const q = question.toLowerCase().trim();

  if (detectPromptInjection(q) || SECURITY_INJECTION_RE.test(q)) {
    return { intent: 'prompt_injection', source: 'deterministic' };
  }
  if (UNSUPPORTED_DATA_RE.test(q)) {
    return { intent: 'unsupported', source: 'deterministic' };
  }

  const cycleScope: 'current' | 'previous' = /\b(previous match|last match|last cycle|previous cycle|last result|previous result)\b/i.test(q)
    ? 'previous'
    : 'current';
  const inningsNumber: 1 | 2 | null = /\b(first innings|1st innings|innings 1)\b/i.test(q)
    ? 1
    : /\b(second innings|2nd innings|innings 2)\b/i.test(q)
      ? 2
      : null;

  if (/\b(previous over|last over|earlier over)\b/i.test(q)) {
    return { intent: 'previous_over', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(summary|highlights|recap)\b/i.test(q)) {
    return { intent: 'innings_summary', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(required run rate|rrr|required rate)\b/i.test(q)) {
    return { intent: 'required_run_rate', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(run rate|crr|current rate|scoring rate)\b/i.test(q)) {
    return { intent: 'run_rate', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(how many runs.*need|runs needed|need to win|to win)\b/i.test(q)) {
    return { intent: 'target', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(target|chase|chasing)\b/i.test(q)) {
    return { intent: 'target', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(top scorer|highest scorer|most runs|leading scorer|who scored the most|best batter)\b/i.test(q)) {
    return { intent: 'top_scorer', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(most wickets|highest wicket|leading wicket|top bowler|best bowler|who took the most wickets)\b/i.test(q)) {
    return { intent: 'top_wicket_taker', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(sixes|six's|6s|how many six|fours|4s|boundaries)\b/i.test(q)) {
    return { intent: 'boundaries', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(extras|wides|wide balls|no[- ]?balls)\b/i.test(q)) {
    return { intent: 'extras', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(partnership|stand)\b/i.test(q)) {
    return { intent: 'partnership', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(who won|result|winner|outcome)\b/i.test(q)) {
    return { intent: 'match_result', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(score|scoreline|wickets lost|how many overs|current innings|balls left|balls remaining)\b/i.test(q)) {
    return { intent: 'current_score', cycleScope, inningsNumber, source: 'deterministic' };
  }
  if (/\b(which teams|who is playing|teams playing|who is batting|batting team|bowling team)\b/i.test(q)) {
    return { intent: 'team_info', cycleScope, inningsNumber, source: 'deterministic' };
  }

  return null;
}

function findMentionedPlayer(
  inn: VerifiedInningsFacts,
  hint: string | null | undefined,
  question: string
): { batter?: VerifiedInningsFacts['batting'][number]; bowler?: VerifiedInningsFacts['bowling'][number] } {
  const needle = (hint || '').trim().toLowerCase();
  const qLower = question.toLowerCase();

  const matches = (name: string) => {
    const nLower = name.toLowerCase();
    if (needle && (nLower.includes(needle) || needle.includes(nLower))) return true;
    const parts = nLower.split(/\s+/).filter((p) => p.length >= 3);
    return parts.some((p) => qLower.includes(p)) || qLower.includes(nLower);
  };

  return {
    batter: inn.batting.find((b) => matches(b.name)),
    bowler: inn.bowling.find((b) => matches(b.name))
  };
}

function renderGroundedAnswer(
  intent: AskIntent,
  snapshot: VerifiedMatchFactsSnapshot,
  question: string,
  playerHint?: string | null,
  inningsNumber?: number | null
): string {
  if (intent === 'prompt_injection' || intent === 'unsupported') {
    return REFUSAL_MESSAGE;
  }

  const inn =
    (inningsNumber
      ? snapshot.innings.find((i) => i.inningsNumber === inningsNumber)
      : null) ?? snapshot.currentInnings;

  if (intent === 'match_result') {
    if (snapshot.resultText) {
      return `In simulated Cycle #${snapshot.cycleNumber}, the result was: ${snapshot.resultText}`;
    }
    if (snapshot.lastCompletedCycle?.resultText) {
      return `Cycle #${snapshot.cycleNumber} is still in progress. The previous completed result (Cycle #${snapshot.lastCompletedCycle.cycleNumber}) was: ${snapshot.lastCompletedCycle.resultText}`;
    }
    return `No match cycle has completed yet. Cycle #${snapshot.cycleNumber} is currently live.`;
  }

  if (!inn) {
    return REFUSAL_MESSAGE;
  }

  // Check named player stats if user asked about a specific player
  if (intent === 'batter_stats') {
    const found = findMentionedPlayer(inn, playerHint, question).batter;
    if (!found) return REFUSAL_MESSAGE;
    return `In Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}, ${found.name} has scored ${found.runs} runs off ${found.ballsFaced} balls (${found.fours} four${found.fours === 1 ? '' : 's'}, ${found.sixes} six${found.sixes === 1 ? '' : 'es'}, SR ${found.strikeRate.toFixed(1)}).`;
  }

  if (intent === 'bowler_stats') {
    const found = findMentionedPlayer(inn, playerHint, question).bowler;
    if (!found) return REFUSAL_MESSAGE;
    return `In Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}, ${found.name} has figures of ${found.wickets} wicket${found.wickets === 1 ? '' : 's'} for ${found.runsConceded} runs in ${found.overs} overs (Econ ${found.economyRate.toFixed(2)}, ${found.wides} wides, ${found.noBalls} no-balls).`;
  }

  switch (intent) {
    case 'team_info':
      return `${snapshot.title} (simulated match, Cycle #${snapshot.cycleNumber}). Currently in Innings ${inn.inningsNumber}: ${inn.battingTeamName} batting vs ${inn.bowlingTeamName} bowling.`;

    case 'current_score':
      return `Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}: ${inn.battingTeamName} are ${inn.totalRuns}/${inn.wickets} in ${inn.overs} overs (${inn.remainingLegalBalls} legal balls remaining, RR ${inn.runRate.toFixed(2)}).`;

    case 'run_rate':
      if (inn.legalBalls === 0) {
        return `No legal deliveries have been bowled yet in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}, so the current run rate is 0.00.`;
      }
      return `The current run rate in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber} is ${inn.runRate.toFixed(2)} (${inn.totalRuns} runs from ${inn.overs} overs).`;

    case 'required_run_rate':
      if (inn.targetRuns === null || inn.inningsNumber !== 2) {
        return `Required run rate is only applicable during the second-innings chase. Currently it is Innings ${inn.inningsNumber} (Cycle #${snapshot.cycleNumber}) at ${inn.totalRuns}/${inn.wickets} in ${inn.overs} overs.`;
      }
      if (inn.runsNeededToWin === 0) {
        return `${inn.battingTeamName} have already reached the target of ${inn.targetRuns} in Cycle #${snapshot.cycleNumber}.`;
      }
      return `In Cycle #${snapshot.cycleNumber}, ${inn.battingTeamName} need ${inn.runsNeededToWin} runs from ${inn.remainingLegalBalls} legal balls (target ${inn.targetRuns}). Required run rate: ${(inn.requiredRunRate ?? 0).toFixed(2)}.`;

    case 'target':
      if (inn.targetRuns === null) {
        return `No target has been set yet in Cycle #${snapshot.cycleNumber} — ${inn.battingTeamName} are batting first (${inn.totalRuns}/${inn.wickets} in ${inn.overs} overs).`;
      }
      if (inn.runsNeededToWin === 0) {
        return `${inn.battingTeamName} have already achieved the target of ${inn.targetRuns} in Cycle #${snapshot.cycleNumber}.`;
      }
      return `Target is ${inn.targetRuns} runs. ${inn.battingTeamName} need ${inn.runsNeededToWin} more runs from ${inn.remainingLegalBalls} legal balls in Cycle #${snapshot.cycleNumber}.`;

    case 'top_scorer': {
      if (inn.topScorers.length === 0) {
        return `No batter has scored runs yet in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}.`;
      }
      if (inn.topScorers.length === 1) {
        const b = inn.topScorers[0]!;
        return `The top scorer in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber} is ${b.name} with ${b.runs} runs off ${b.ballsFaced} balls (${b.fours} four${b.fours === 1 ? '' : 's'}, ${b.sixes} six${b.sixes === 1 ? '' : 'es'}, SR ${b.strikeRate.toFixed(1)}).`;
      }
      const names = inn.topScorers.map((b) => `${b.name} (${b.runs} off ${b.ballsFaced})`).join(', ');
      return `There is a tie for top scorer in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}: ${names}.`;
    }

    case 'top_wicket_taker': {
      if (inn.topWicketTakers.length === 0) {
        return `No wickets have been taken yet in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}.`;
      }
      if (inn.topWicketTakers.length === 1) {
        const b = inn.topWicketTakers[0]!;
        return `The highest wicket-taker in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber} is ${b.name} with ${b.wickets} wicket${b.wickets === 1 ? '' : 's'} for ${b.runsConceded} runs in ${b.overs} overs (Econ ${b.economyRate.toFixed(2)}).`;
      }
      const names = inn.topWicketTakers.map((b) => `${b.name} (${b.wickets}/${b.runsConceded})`).join(', ');
      return `There is a tie for highest wicket-taker in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}: ${names}.`;
    }

    case 'boundaries':
      return `In Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}, ${inn.battingTeamName} have hit ${inn.fours} four${inn.fours === 1 ? '' : 's'} and ${inn.sixes} six${inn.sixes === 1 ? '' : 'es'} (${inn.fours + inn.sixes} total boundaries).`;

    case 'extras':
      return `In Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}, there have been ${inn.extras} extra${inn.extras === 1 ? '' : 's'} (${inn.wides} wide${inn.wides === 1 ? '' : 's'}, ${inn.noBalls} no-ball${inn.noBalls === 1 ? '' : 's'}).`;

    case 'partnership':
      if (!inn.currentPartnership) {
        return `No deliveries have been bowled yet in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}.`;
      }
      return `The current unbroken partnership in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber} is ${inn.currentPartnership.runs} runs off ${inn.currentPartnership.balls} balls.`;

    case 'previous_over':
      if (!inn.previousOver) {
        return `No completed over is available yet in Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}.`;
      }
      return `In Over ${inn.previousOver.overNumber} (Cycle #${snapshot.cycleNumber}, Innings ${inn.inningsNumber}), ${inn.previousOver.runs} runs were scored with ${inn.previousOver.wickets} wicket${inn.previousOver.wickets === 1 ? '' : 's'} (${inn.previousOver.fours} fours, ${inn.previousOver.sixes} sixes, ${inn.previousOver.extras} extras).`;

    case 'innings_summary': {
      const targetInn =
        snapshot.innings.find((i) => i.storedSummaryHighlights && i.storedSummaryHighlights.length > 0) ?? null;
      if (!targetInn?.storedSummaryHighlights) {
        return `No completed innings summary is recorded yet for Cycle #${snapshot.cycleNumber}. Current score: ${inn.battingTeamName} ${inn.totalRuns}/${inn.wickets} (${inn.overs} ov).`;
      }
      return `Innings ${targetInn.inningsNumber} summary (Cycle #${snapshot.cycleNumber}): ${targetInn.storedSummaryHighlights.join(' ')}`;
    }

    default:
      return REFUSAL_MESSAGE;
  }
}

export interface AskServiceDeps {
  factsService: MatchFactsService;
  aiProvider: AiProvider;
  rateLimiter: ChatRateLimiter;
  logger: Logger;
}

/**
 * Grounded "Ask the Match" service:
 * - Untrusted questions are rate-limited, checked for prompt injection / secret extraction,
 *   classified into an allowlisted intent (deterministic fast-path OR constrained Gemini classifier),
 *   and ALWAYS rendered deterministically from verified PostgreSQL statistics.
 */
export class AskService {
  constructor(private readonly deps: AskServiceDeps) {}

  async ask(params: {
    matchId: string;
    question: string;
    clientKey: string;
  }): Promise<{ answer: string; source: 'gemini_intent_db_facts' | 'deterministic_db_facts' | 'refused'; cycleNumber?: number }> {
    const rate = this.deps.rateLimiter.consume(params.clientKey);
    if (!rate.allowed) {
      throw new AskRateLimitError(rate.retryAfterSeconds);
    }

    // Immediate security & unsupported check before touching AI
    let classification = classifyQuestionDeterministically(params.question);
    let usedGemini = false;

    if (!classification && this.deps.aiProvider.isConfigured()) {
      try {
        classification = await this.deps.aiProvider.classifyMatchQuestion(params.question);
        usedGemini = classification.source === 'gemini';
      } catch (err) {
        this.deps.logger.warn('ask_ai_classifier_unavailable', {
          matchId: params.matchId,
          code: (err as { code?: string }).code ?? 'AI_ERROR'
        });
        classification = { intent: 'unsupported', source: 'deterministic' };
      }
    }

    if (!classification || classification.intent === 'unsupported' || classification.intent === 'prompt_injection') {
      // Ensure match exists even on refusal so unknown matches return 404 consistently.
      await this.deps.factsService.getMatchFactsSnapshot(params.matchId, 'current');
      return { answer: REFUSAL_MESSAGE, source: 'refused' };
    }

    const snapshot = await this.deps.factsService.getMatchFactsSnapshot(
      params.matchId,
      classification.cycleScope ?? 'current'
    );

    const answer = renderGroundedAnswer(
      classification.intent,
      snapshot,
      params.question,
      classification.playerName,
      classification.inningsNumber
    );

    if (answer === REFUSAL_MESSAGE) {
      return { answer, source: 'refused', cycleNumber: snapshot.cycleNumber };
    }

    return {
      answer,
      source: usedGemini ? 'gemini_intent_db_facts' : 'deterministic_db_facts',
      cycleNumber: snapshot.cycleNumber
    };
  }
}
