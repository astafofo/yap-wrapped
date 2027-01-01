/** Deterministic quote suggestions for share cards. Pure — no DOM, no network. */

import type { AnalysisResult } from '../analytics/types';
import type { NormalizedMessage } from '../import/types';
import { authorKeyOf, isExcludedType } from '../import/types';
import { cleanQuoteText } from './cardFrame';
import type { CardQuote } from './cardKit';

export interface QuoteCandidate extends CardQuote {
  /** Stable key for React lists. */
  key: string;
}

/** How quotable a message looks, purely from its cleaned text. Higher is better. */
export function quoteScore(text: string): number {
  const len = text.length;
  if (len < 12 || len > 180) return -1;
  const words = text.split(' ').length;
  if (words < 3) return -1;
  // Mostly a bare link: skip.
  if (/^https?:\/\/\S+$/.test(text)) return -1;
  let score = 0;
  if (len >= 24 && len <= 90) score += 2;
  else if (len > 90 && len <= 140) score += 1;
  if (/[?!.]/.test(text)) score += 1;
  if (words >= 6 && words <= 24) score += 1;
  return score;
}

/**
 * Pick plausible quote candidates from the loaded dataset for the analysed scope.
 * Deterministic: best scores first, then chronological, then by key.
 */
export function quoteCandidates(
  messages: NormalizedMessage[],
  analysis: AnalysisResult,
  limit = 120,
): QuoteCandidate[] {
  const allowed = new Set(analysis.meta.selection.participantKeys);
  const names = new Map(analysis.participants.map((p) => [p.key, p.name]));
  const out: (QuoteCandidate & { score: number })[] = [];

  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i]!;
    if (isExcludedType(m.type)) continue;
    const key = authorKeyOf(m);
    if (allowed.size > 0 && !allowed.has(key)) continue;
    const text = cleanQuoteText(m.content);
    const score = quoteScore(text);
    if (score < 0) continue;
    out.push({
      key: `${m.id ?? `${m.sourceFile}:${i}`}`,
      text,
      authorKey: key,
      authorName: names.get(key) ?? m.authorName,
      timestamp: m.timestamp,
      score,
    });
  }

  out.sort((a, b) => b.score - a.score || (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.key.localeCompare(b.key));
  return out.slice(0, Math.max(0, limit)).map((c) => ({
    key: c.key,
    text: c.text,
    authorKey: c.authorKey,
    authorName: c.authorName,
    timestamp: c.timestamp,
  }));
}

export function toCardQuote(candidate: QuoteCandidate): CardQuote {
  return {
    text: candidate.text,
    authorKey: candidate.authorKey,
    authorName: candidate.authorName,
    timestamp: candidate.timestamp,
  };
}

/** A short single-line snippet for the quote picker. */
export function quoteSnippet(text: string, max = 64): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}
