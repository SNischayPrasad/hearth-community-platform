/**
 * Toxicity stub — a deterministic, dependency-free scorer.
 * Swap `scoreToxicity` for a real model (Perspective API, Detoxify, a moderation endpoint, ...)
 * without touching callers: it only has to return a score in [0, 1].
 */
const WEIGHTS: Record<string, number> = {
  idiot: 0.35, stupid: 0.3, moron: 0.4, dumb: 0.25, loser: 0.3, trash: 0.2,
  hate: 0.25, kill: 0.45, scam: 0.35, spam: 0.3, ugly: 0.25, pathetic: 0.35,
};

const SPAM_PATTERNS: Array<[string, RegExp]> = [
  ['many-links', /(https?:\/\/\S+[\s\S]*){4,}/i],
  ['spam-phrase', /\b(buy now|free money|click here|crypto giveaway)\b/i],
  ['repeated-chars', /(.)\1{9,}/],
];

export interface ToxicityResult { score: number; reasons: string[] }

export function scoreToxicity(text: string): ToxicityResult {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const reasons = new Set<string>();
  let score = 0;
  for (const w of words) {
    if (WEIGHTS[w]) { score += WEIGHTS[w]; reasons.add(`word:${w}`); }
  }
  for (const [name, p] of SPAM_PATTERNS) if (p.test(text)) { score += 0.5; reasons.add(name); }
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length > 24 && letters === letters.toUpperCase()) { score += 0.2; reasons.add('shouting'); }
  return { score: Math.min(1, Number(score.toFixed(2))), reasons: [...reasons] };
}
