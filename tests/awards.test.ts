import { describe, expect, it } from 'vitest';
import { analyzeConversation } from '../src/analytics/analyze';
import { AWARD_COUNT, AWARD_DEFINITIONS, awardCategoryLabel, pick } from '../src/awards/definitions';
import { evaluateAwards, findAward, normaliseMetric } from '../src/awards/evaluate';
import type { AwardInput } from '../src/awards/types';
import type { NormalizedMessage } from '../src/import/types';
import { BASE_ANALYZE_OPTIONS, MIN, makeMessage, makeScope, utc } from './helpers';

async function inputFor(messages: NormalizedMessage[], participantKeys: string[]): Promise<AwardInput> {
  const res = await analyzeConversation(
    messages,
    makeScope(participantKeys, {}),
    BASE_ANALYZE_OPTIONS,
  );
  return { meta: res.meta, overview: res.overview, participants: res.participants, dynamics: res.dynamics };
}

describe('award definitions', () => {
  it('defines exactly 40 awards with unique ids and required fields', () => {
    expect(AWARD_DEFINITIONS).toHaveLength(40);
    expect(AWARD_COUNT).toBe(40);
    const ids = new Set(AWARD_DEFINITIONS.map((d) => d.id));
    expect(ids.size).toBe(40);
    for (const def of AWARD_DEFINITIONS) {
      expect(def.name.length).toBeGreaterThan(2);
      expect(def.tagline.length).toBeGreaterThan(5);
      expect(def.description.length).toBeGreaterThan(10);
      expect(def.metricLabel.length).toBeGreaterThan(2);
      expect(['lime', 'lavender', 'coral', 'cobalt']).toContain(def.accent);
      expect(['volume', 'voice', 'clock', 'chaos', 'group']).toContain(def.category);
      expect(['participant', 'group']).toContain(def.scope);
      expect(def.glyph.length).toBeGreaterThan(0);
      expect(typeof def.candidates).toBe('function');
      expect(typeof def.commentary).toBe('function');
    }
  });

  it('has at least one award per category and marks exactly the five sensitive awards', () => {
    const categories = new Set(AWARD_DEFINITIONS.map((d) => d.category));
    expect(categories).toEqual(new Set(['volume', 'voice', 'clock', 'chaos', 'group']));
    expect(AWARD_DEFINITIONS.filter((d) => d.sensitive).map((d) => d.id)).toEqual([
      'sleep-schedule-criminal',
      'night-shift',
      'professional-ghoster',
      'quick-draw',
      'the-comeback',
    ]);
    expect(awardCategoryLabel('group')).toBe('Group honours');
    expect(awardCategoryLabel('volume')).toBe('Volume');
  });

  it('pick is deterministic for a seed and list', () => {
    const items = ['a', 'b', 'c', 'd'];
    expect(pick('seed-1', items)).toBe(pick('seed-1', items));
    expect(items).toContain(pick('seed-2', items));
    expect(pick('x', ['only'])).toBe('only');
  });
});

describe('evaluateAwards', () => {
  it('marks awards skipped with a plain-language reason when nobody qualifies', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const input = await inputFor(
      [makeMessage({ authorId: '1', authorName: 'Maya', timestamp: t0, content: 'hello there' })],
      ['id:1'],
    );
    const res = evaluateAwards(input);
    expect(res.totalDefined).toBe(40);
    expect(res.awardedCount + res.skippedCount).toBe(40);
    expect(res.results).toHaveLength(40);
    for (const r of res.results) {
      if (r.status === 'skipped') {
        expect(r.winners).toEqual([]);
        expect(r.runnerUp).toBeNull();
        expect(r.tied).toBe(false);
        expect(r.commentary).toBe('');
        expect(r.skipReason).toBe(
          AWARD_DEFINITIONS.find((d) => d.id === r.id)!.ineligibleReason,
        );
        expect(r.eligibleCount).toBe(0);
      } else {
        expect(r.winners.length).toBeGreaterThan(0);
        expect(r.commentary.length).toBeGreaterThan(10);
        expect(r.skipReason).toBeNull();
      }
    }
    // A single "hello there" message cannot win a volume award; counting awards stay skipped.
    expect(findAward(res, 'certified-yapper')?.status).toBe('skipped');
  });

  it('awards joint winners on an exact tie, with no runner-up below a two-way tie', async () => {
    // Ana and Ben each send exactly 20 messages, alternating every 30 seconds.
    const t0 = utc(2024, 3, 14, 12, 0);
    const messages: NormalizedMessage[] = [];
    for (let i = 0; i < 40; i += 1) {
      const isAna = i % 2 === 0;
      messages.push(
        makeMessage({
          authorId: isAna ? '1' : '2',
          authorName: isAna ? 'Ana' : 'Ben',
          timestamp: t0 + i * 30_000,
          content: `message number ${i} about the weekend plans`,
        }),
      );
    }
    const input = await inputFor(messages, ['id:1', 'id:2']);
    const res = evaluateAwards(input);
    const yapper = findAward(res, 'certified-yapper')!;
    expect(yapper.status).toBe('awarded');
    expect(yapper.tied).toBe(true);
    expect(yapper.winners.map((w) => w.name)).toEqual(['Ana', 'Ben']);
    expect(yapper.winners.map((w) => w.metricValue)).toEqual([20, 20]);
    expect(yapper.runnerUp).toBeNull();
    expect(yapper.eligibleCount).toBe(2);
    expect(yapper.commentary).toContain('Ana');
    expect(yapper.commentary).toContain('Ben');
    expect(yapper.commentary).not.toMatch(/\bundefined\b|\bnull\b/);

    // Every awarded result with a single winner and two eligible candidates has a runner-up.
    for (const r of res.results) {
      if (r.status !== 'awarded') continue;
      expect(r.commentary).not.toMatch(/undefined|NaN|\[object/);
      for (const w of r.winners) {
        expect(Number.isFinite(w.metricValue)).toBe(true);
        expect(w.metricDisplay.length).toBeGreaterThan(0);
      }
      if (!r.tied && r.eligibleCount >= 2) {
        expect(r.runnerUp).not.toBeNull();
        expect(r.runnerUp!.metricValue).toBeLessThan(r.winners[0]!.metricValue);
      }
      if (r.tied) {
        expect(r.winners.length).toBeGreaterThan(1);
        expect(new Set(r.winners.map((w) => w.metricValue)).size).toBe(1);
      }
    }
  });

  it('picks the single clear winners by metric and names a runner-up', async () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const messages: NormalizedMessage[] = [];
    // Maya sends 25 messages, Dev sends 21 (both clear the 20-message threshold) → Maya wins, Dev runner-up.
    for (let i = 0; i < 25; i += 1) {
      messages.push(
        makeMessage({
          authorId: '1',
          authorName: 'Maya',
          timestamp: t0 + i * MIN,
          content: i % 5 === 0 ? 'who wants pizza tonight?' : 'pizza night is honestly the best night of the week',
        }),
      );
    }
    for (let i = 0; i < 21; i += 1) {
      messages.push(
        makeMessage({
          authorId: '2',
          authorName: 'Dev',
          timestamp: t0 + i * MIN + 30_000,
          content: 'sounds good to me',
        }),
      );
    }
    const input = await inputFor(messages, ['id:1', 'id:2']);
    const res = evaluateAwards(input);

    const yapper = findAward(res, 'certified-yapper')!;
    expect(yapper.tied).toBe(false);
    expect(yapper.winners).toHaveLength(1);
    expect(yapper.winners[0]).toMatchObject({ participantKey: 'id:1', name: 'Maya', metricValue: 25 });
    expect(yapper.runnerUp).toMatchObject({ name: 'Dev', metricValue: 21 });
    expect(yapper.commentary).toContain('Maya');
    expect(yapper.commentary).not.toContain('undefined');

    const question = findAward(res, 'question-machine')!;
    // Only 5 questions total: below the 10-question eligibility threshold.
    expect(question.status).toBe('skipped');
    expect(question.skipReason).toMatch(/10/);
  });

  it('is deterministic: the same input always produces the same awards and commentary', async () => {
    const t0 = utc(2024, 6, 1, 9, 0);
    const messages: NormalizedMessage[] = [];
    for (let i = 0; i < 60; i += 1) {
      const authors = [
        { id: '1', name: 'Maya' },
        { id: '2', name: 'Dev' },
        { id: '3', name: 'Noor' },
      ];
      const a = authors[i % 3]!;
      messages.push(
        makeMessage({
          authorId: a.id,
          authorName: a.name,
          timestamp: t0 + i * 7 * MIN,
          content: i % 4 === 0 ? 'lol that is actually hilarious' : i % 4 === 1 ? 'no notes' : 'okay but what about the plan?',
        }),
      );
    }
    const input = await inputFor(messages, ['id:1', 'id:2', 'id:3']);
    const first = evaluateAwards(input);
    const second = evaluateAwards(input);
    expect(second).toEqual(first);
  });

  it('findAward returns undefined for unknown ids and normaliseMetric rounds to 4 places', () => {
    const input = { meta: {}, overview: {}, participants: [], dynamics: {} } as unknown as AwardInput;
    const res = evaluateAwards(input);
    expect(res.skippedCount).toBe(40);
    expect(findAward(res, 'nope')).toBeUndefined();
    expect(normaliseMetric(0.1 + 0.2)).toBe(0.3);
    expect(normaliseMetric(1.23456)).toBe(1.2346);
  });
});
