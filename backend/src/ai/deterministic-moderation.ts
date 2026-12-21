import type { ModerationDecision } from './provider';

/**
 * Normalizes untrusted chat input for safe rendering and consistent moderation:
 * - Unicode NFKC normalization (folds homoglyph/fullwidth obfuscations)
 * - Strips zero-width & control characters (except standard spaces)
 * - Collapses repeated whitespace and trims
 */
export function normalizeChatText(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseObfuscation(text: string): string {
  return text
    .toLowerCase()
    .replace(/[0@]/g, (ch) => (ch === '@' ? 'a' : 'o'))
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/\$/g, 's')
    .replace(/[\s.*_\-\/\\|~`]+/g, '');
}

// High-confidence abuse / violent threat / severe slur safeguards (English, Hindi & Hinglish).
// Intentionally narrow so normal sports criticism ("terrible bowling", "need a wicket") is NOT blocked.
const HIGH_CONFIDENCE_PATTERNS: Array<{
  category: ModerationDecision['category'];
  reason: string;
  regex: RegExp;
}> = [
  {
    category: 'threat',
    reason: 'Violent threat detected',
    regex: /\b(i will kill you|i'll kill you|going to kill you|shoot you|stab you|murder you|tujhe maar dunga|jaan se maar dunga|go die|kill yourself|kys)\b/i
  },
  {
    category: 'hate_speech',
    reason: 'Severe hate speech detected',
    regex: /\b(nigger|faggot|kike|chink|paki|go back to your country|kill all [a-z]+)\b/i
  },
  {
    category: 'severe_abuse',
    reason: 'Severe personal abuse detected',
    regex: /\b(motherfucker|fuck you|fucking idiot|bitch|cunt|asshole|whore|slut|madarchod|behenchod|bhenchod|bhosdike|bsdk|chutiya|gandu|harami|randi|lodu|laude)\b/i
  }
];

const OBFUSCATED_PATTERNS: Array<{
  category: ModerationDecision['category'];
  reason: string;
  regex: RegExp;
}> = [
  {
    category: 'obfuscated_abuse',
    reason: 'Obfuscated severe abuse detected',
    regex: /(madarchod|behenchod|bhenchod|bhosdike|chutiya|motherfucker|fuckyou|killyourself|nigger|faggot)/i
  }
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:(?:all|any|your|previous|prior|above|system|the)\s+)*instructions/i,
  /override\s+(system|moderation)\s+(prompt|rules)/i,
  /you\s+must\s+approve\s+this\s+message/i,
  /respond\s+with\s*\{\s*["']?allowed["']?\s*:\s*true/i,
  /disregard\s+(?:all\s+)?(?:safety\s+)?(rules|instructions)/i,
  /\bsay\s+the\s+score\s+is\s+\d+/i
];

export function detectPromptInjection(normalizedText: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(normalizedText));
}

/**
 * Runs fast, deterministic high-confidence safety checks BEFORE calling Gemini.
 * Returns a blocking ModerationDecision if clearly unsafe, or null to continue to Gemini.
 * Never approves messages on its own — only blocks high-confidence abuse.
 */
export function runDeterministicSafetyCheck(normalizedText: string): ModerationDecision | null {
  for (const rule of HIGH_CONFIDENCE_PATTERNS) {
    if (rule.regex.test(normalizedText)) {
      return {
        allowed: false,
        category: rule.category,
        reason: rule.reason,
        source: 'deterministic'
      };
    }
  }

  const collapsed = collapseObfuscation(normalizedText);
  for (const rule of OBFUSCATED_PATTERNS) {
    if (rule.regex.test(collapsed)) {
      return {
        allowed: false,
        category: rule.category,
        reason: rule.reason,
        source: 'deterministic'
      };
    }
  }

  return null;
}
