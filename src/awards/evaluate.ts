import { AWARD_DEFINITIONS } from './definitions';
import type {
  AwardCandidate,
  AwardInput,
  AwardResult,
  AwardResults,
  AwardWinner,
} from './types';

/** Round metric values so float dust (0.30000000000000004) never splits a tie. */
export function normaliseMetric(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function toWinner(candidate: AwardCandidate): AwardWinner {
  return {
    participantKey: candidate.participantKey,
    name: candidate.name,
    metricValue: candidate.metricValue,
    metricDisplay: candidate.metricDisplay,
    secondary: candidate.secondary,
  };
}

/**
 * Evaluate all 40 award definitions deterministically.
 * - Higher primary metric wins.
 * - Ties: every candidate sharing the top (rounded) value wins jointly; `tied` is true.
 * - Runner-up: highest ranked candidate with a strictly lower metric.
 * - Ineligible: result is `skipped` with a plain-language reason.
 */
export function evaluateAwards(input: AwardInput): AwardResults {
  const results: AwardResult[] = [];

  for (const def of AWARD_DEFINITIONS) {
    const base = {
      id: def.id,
      name: def.name,
      tagline: def.tagline,
      description: def.description,
      category: def.category,
      scope: def.scope,
      glyph: def.glyph,
      accent: def.accent,
      sensitive: Boolean(def.sensitive),
      metricLabel: def.metricLabel,
    };

    let raw: AwardCandidate[];
    try {
      raw = def.candidates(input);
    } catch {
      raw = [];
    }

    const cleaned = raw
      .filter((c) => Number.isFinite(c.metricValue) && c.name.length > 0)
      .map((c) => ({ ...c, metricValue: normaliseMetric(c.metricValue) }));

    if (cleaned.length === 0) {
      results.push({
        ...base,
        status: 'skipped',
        winners: [],
        runnerUp: null,
        tied: false,
        commentary: '',
        skipReason: def.ineligibleReason,
        eligibleCount: 0,
      });
      continue;
    }

    // Stable sort: ties keep definition order (participants are already ranked by message count).
    const ranked = cleaned
      .map((c, index) => ({ c, index }))
      .sort((a, b) => b.c.metricValue - a.c.metricValue || a.index - b.index)
      .map((entry) => entry.c);

    const topValue = ranked[0]!.metricValue;
    const winners = ranked.filter((c) => c.metricValue === topValue);
    const runnerUpCandidate = ranked.find((c) => c.metricValue < topValue) ?? null;
    const tied = winners.length > 1;

    const winnerNames = winners.map((w) => w.name);
    const primary = winners[0]!;

    const commentary = def.commentary({
      name: primary.name,
      names: winnerNames,
      who: joinNames(winnerNames),
      value: topValue,
      display: primary.metricDisplay,
      primary,
      input,
      tied,
    });

    results.push({
      ...base,
      status: 'awarded',
      winners: winners.map(toWinner),
      runnerUp: runnerUpCandidate ? toWinner(runnerUpCandidate) : null,
      tied,
      commentary,
      skipReason: null,
      eligibleCount: cleaned.length,
    });
  }

  const awardedCount = results.filter((r) => r.status === 'awarded').length;
  return {
    results,
    awardedCount,
    skippedCount: results.length - awardedCount,
    totalDefined: AWARD_DEFINITIONS.length,
  };
}

/** Look up a single award result by id. */
export function findAward(results: AwardResults, id: string): AwardResult | undefined {
  return results.results.find((r) => r.id === id);
}
