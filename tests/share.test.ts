import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeConversation } from '../src/analytics/analyze';
import type { AnalysisResult } from '../src/analytics/types';
import { generateDemoFiles } from '../src/demo/generateDemo';
import { buildDataset, listParticipants } from '../src/import/pipeline';
import { parseJsonExport } from '../src/import/parseJson';
import type { NormalizedMessage } from '../src/import/types';
import { awardCategoryHeadline, localiseAwardText } from '../src/share/awardCard';
import {
  joinNames,
  cleanQuoteText,
  usableQuote,
} from '../src/share/cardFrame';
import {
  CARD_FORMATS,
  CARD_FORMAT_ORDER,
  CARD_THEMES,
  CARD_THEME_ORDER,
  CARD_TYPES,
  CARD_TYPE_ORDER,
  DEFAULT_CARD_OPTIONS,
  awardWinnerNames,
  defaultCardOptions,
  displayNameFor,
  findAward,
  frameFor,
  isAwardShareable,
  resolveCardSubject,
  spotFor,
  withAlpha,
} from '../src/share/cardKit';
import { quoteCandidates, quoteScore, quoteSnippet, toCardQuote } from '../src/share/quotes';
import { cardFileName, cardHeadline } from '../src/share/renderCard';
import type { CardOptions } from '../src/share/cardKit';
import { makeMessage, utc, MIN } from './helpers';

let demoAnalysis: AnalysisResult;
let demoMessages: NormalizedMessage[];

beforeAll(async () => {
  const files = generateDemoFiles();
  const parsed = files.map((f) => ({
    result: parseJsonExport(f.content, { fileName: f.name }),
    file: { name: f.name, format: 'json' as const, sizeBytes: f.content.length, rawMessages: 0, keptMessages: 0 },
  }));
  const dataset = buildDataset(parsed, { demo: true });
  demoMessages = dataset.messages;
  const keys = listParticipants(dataset.messages).map((p) => p.key);
  demoAnalysis = await analyzeConversation(
    dataset.messages,
    { participantKeys: keys, dateFrom: null, dateTo: null, timezone: 'UTC' },
    {
      title: dataset.meta.title,
      subtitle: dataset.meta.subtitle,
      demo: true,
      files: dataset.files,
      formats: dataset.meta.formats,
      now: utc(2026, 1, 1),
    },
  );
});

const opts = (overrides: Partial<CardOptions> = {}): CardOptions => ({
  ...DEFAULT_CARD_OPTIONS,
  ...overrides,
});

describe('card formats, types, themes and geometry', () => {
  it('exposes the documented sizes and orders', () => {
    expect(CARD_FORMAT_ORDER).toEqual(['square', 'story', 'landscape']);
    expect(CARD_FORMATS.square).toMatchObject({ width: 1080, height: 1080 });
    expect(CARD_FORMATS.story).toMatchObject({ width: 1080, height: 1920 });
    expect(CARD_FORMATS.landscape).toMatchObject({ width: 1600, height: 900 });
    expect(CARD_TYPE_ORDER).toEqual(['recap', 'award', 'participant', 'group']);
    expect(CARD_TYPES.map((t) => t.id)).toEqual(CARD_TYPE_ORDER);
    expect(CARD_THEME_ORDER).toEqual(['paper', 'ink', 'cobalt', 'lavender']);
    expect(CARD_THEME_ORDER.map((t) => CARD_THEMES[t].label)).toEqual([
      'Newsprint',
      'After Hours',
      'Electric',
      'Lavender Hour',
    ]);
  });

  it('frames content inside the canvas for every format', () => {
    for (const format of CARD_FORMAT_ORDER) {
      const f = frameFor(format);
      const size = CARD_FORMATS[format];
      expect(f.w).toBe(size.width);
      expect(f.h).toBe(size.height);
      expect(f.left).toBe(f.m);
      expect(f.right).toBe(f.w - f.m);
      expect(f.contentTop).toBeGreaterThan(f.headerRule);
      expect(f.contentBottom).toBeLessThan(f.footerRule);
      expect(f.footerRule).toBeLessThan(f.h);
      expect(f.footerBase).toBeLessThan(f.h);
      expect(f.contentW).toBeGreaterThan(500);
      expect(f.isWide).toBe(format === 'landscape');
      expect(f.isTall).toBe(format === 'story');
    }
  });

  it('keeps spot colours readable on every theme', () => {
    expect(spotFor(CARD_THEMES.paper, 'coral')).toEqual({ bg: '#ff6259', ink: '#141414' });
    expect(spotFor(CARD_THEMES.paper, 'lime')).toEqual({ bg: '#d4f54a', ink: '#141414' });
    expect(spotFor(CARD_THEMES.ink, 'lavender')).toEqual({ bg: '#bba5f4', ink: '#141414' });
    expect(spotFor(CARD_THEMES.paper, 'cobalt')).toEqual({ bg: '#4055ed', ink: '#fffdf7' });
    expect(spotFor(CARD_THEMES.cobalt, 'cobalt')).toEqual({ bg: '#d4f54a', ink: '#141414' });
    expect(spotFor(CARD_THEMES.lavender, 'cobalt')).toEqual({ bg: '#141414', ink: '#fffdf7' });
  });

  it('withAlpha converts hex to rgba', () => {
    expect(withAlpha('#ff6259', 0.5)).toBe('rgba(255, 98, 89, 0.5)');
    expect(withAlpha('#141414', 1)).toBe('rgba(20, 20, 20, 1)');
    // Only 6-digit hex values are converted; anything else is passed through unchanged.
    expect(withAlpha('#fff', 0.2)).toBe('#fff');
    expect(withAlpha('rgba(0, 0, 0, 0.5)', 0.2)).toBe('rgba(0, 0, 0, 0.5)');
  });
});

describe('subject resolution and privacy', () => {
  it('defaultCardOptions picks the first awarded non-sensitive award and top participant', () => {
    const base = defaultCardOptions();
    expect(base).toEqual(DEFAULT_CARD_OPTIONS);
    expect(base).not.toBe(DEFAULT_CARD_OPTIONS); // a copy

    const d = defaultCardOptions(demoAnalysis);
    const firstSafe = demoAnalysis.awards.results.find((a) => a.status === 'awarded' && !a.sensitive);
    expect(d.awardId).toBe(firstSafe?.id ?? null);
    expect(d.participantKey).toBe(demoAnalysis.participants[0]!.key);
    expect(d).toMatchObject({ type: 'recap', format: 'square', theme: 'paper', anonymise: false, hideSensitive: true, quote: null });
  });

  it('isAwardShareable hides sensitive and skipped awards when requested', () => {
    const yapper = findAward(demoAnalysis, 'certified-yapper')!;
    expect(isAwardShareable(yapper, true)).toBe(true);
    const sensitive = demoAnalysis.awards.results.find((a) => a.sensitive && a.status === 'awarded');
    if (sensitive) {
      expect(isAwardShareable(sensitive, true)).toBe(false);
      expect(isAwardShareable(sensitive, false)).toBe(true);
    }
    const skipped = demoAnalysis.awards.results.find((a) => a.status === 'skipped');
    if (skipped) {
      expect(isAwardShareable(skipped, false)).toBe(false);
      expect(isAwardShareable(skipped, true)).toBe(false);
    }
  });

  it('resolveCardSubject returns only valid, shareable subjects', () => {
    const firstShareable = demoAnalysis.awards.results.find((a) => a.status === 'awarded' && !a.sensitive)!;
    const sensitive = demoAnalysis.awards.results.find((a) => a.sensitive)!;

    // Explicit award.
    const yapper = resolveCardSubject(demoAnalysis, opts({ type: 'award', awardId: 'certified-yapper' }));
    expect(yapper.award?.id).toBe('certified-yapper');
    expect(yapper.participant).toBeNull();

    // Requesting a sensitive award while hiding sensitive stats falls back to the first shareable award.
    const hidden = resolveCardSubject(
      demoAnalysis,
      opts({ type: 'award', awardId: sensitive.id, hideSensitive: true }),
    );
    expect(hidden.award?.id).toBe(firstShareable.id);
    expect(hidden.award?.sensitive).toBe(false);

    // Allow sensitive stats and the same award is honoured if it was awarded.
    const shown = resolveCardSubject(
      demoAnalysis,
      opts({ type: 'award', awardId: sensitive.id, hideSensitive: false }),
    );
    if (sensitive.status === 'awarded') expect(shown.award?.id).toBe(sensitive.id);

    // Unknown or skipped award falls back; no awards at all → null.
    const skipped = demoAnalysis.awards.results.find((a) => a.status === 'skipped');
    if (skipped) {
      expect(resolveCardSubject(demoAnalysis, opts({ type: 'award', awardId: skipped.id })).award?.id).toBe(
        firstShareable.id,
      );
    }
    expect(resolveCardSubject(demoAnalysis, opts({ type: 'award', awardId: 'does-not-exist' })).award?.id).toBe(
      firstShareable.id,
    );
    const none = resolveCardSubject(
      { ...demoAnalysis, awards: { ...demoAnalysis.awards, results: [] } },
      opts({ type: 'award' }),
    );
    expect(none.award).toBeNull();

    // Participant type.
    const second = demoAnalysis.participants[1]!;
    expect(resolveCardSubject(demoAnalysis, opts({ type: 'participant', participantKey: second.key })).participant?.key).toBe(
      second.key,
    );
    expect(resolveCardSubject(demoAnalysis, opts({ type: 'participant', participantKey: 'missing' })).participant?.key).toBe(
      demoAnalysis.participants[0]!.key,
    );

    // Recap / group carry no subject.
    expect(resolveCardSubject(demoAnalysis, opts({ type: 'recap' }))).toEqual({ award: null, participant: null });
    expect(resolveCardSubject(demoAnalysis, opts({ type: 'group' }))).toEqual({ award: null, participant: null });
  });

  it('displayNameFor prefers custom names, then anonymised labels, then real names', () => {
    const a = demoAnalysis.participants[0]!;
    const b = demoAnalysis.participants[1]!;
    expect(displayNameFor(demoAnalysis, a.key, a.name, opts())).toBe(a.name);
    expect(displayNameFor(demoAnalysis, a.key, a.name, opts({ anonymise: true }))).toBe('Member A');
    expect(displayNameFor(demoAnalysis, b.key, b.name, opts({ anonymise: true }))).toBe('Member B');
    expect(displayNameFor(demoAnalysis, null, 'Fallback', opts({ anonymise: true }))).toBe('Fallback');
    expect(displayNameFor(demoAnalysis, 'unknown-key', 'Fallback', opts({ anonymise: true }))).toBe('Member A');
    // Custom name wins even when anonymising, and is trimmed.
    expect(
      displayNameFor(demoAnalysis, a.key, a.name, opts({ anonymise: true, customNames: { [a.key]: '  The Landlord  ' } })),
    ).toBe('The Landlord');
    expect(
      displayNameFor(demoAnalysis, a.key, a.name, opts({ customNames: { [a.key]: '   ' } })),
    ).toBe(a.name);
  });

  it('awardWinnerNames maps winners through displayNameFor', () => {
    const yapper = demoAnalysis.awards.results.find(
      (a) => a.status === 'awarded' && a.winners.some((w) => w.participantKey),
    )!;
    const real = awardWinnerNames(demoAnalysis, yapper, opts());
    expect(real).toEqual(yapper.winners.map((w) => w.name));
    const anon = awardWinnerNames(demoAnalysis, yapper, opts({ anonymise: true }));
    for (const name of anon) expect(name).toMatch(/^Member [A-Z]$/);
  });
});

describe('award text localisation', () => {
  it('replaces whole winner names in commentary and respects custom/anonymised names', () => {
    const yapper = findAward(demoAnalysis, 'certified-yapper')!;
    const winner = yapper.winners[0]!;
    const text = `${winner.name} sent 200 messages. Meanwhile ${winner.name.toLowerCase()} fans celebrated.`;
    const options = opts({ customNames: { [winner.participantKey!]: 'Captain Yap' } });
    const localised = localiseAwardText(text, yapper, demoAnalysis, options);
    expect(localised).toContain('Captain Yap sent 200 messages.');
    // Lowercase word "maya" (not the name) must not be rewritten as part of another word.
    expect(localised).toContain(`${winner.name.toLowerCase()} fans`);

    const anon = localiseAwardText(text, yapper, demoAnalysis, opts({ anonymise: true }));
    expect(anon).toMatch(/^Member [A-Z] sent 200 messages\./);
    expect(anon).not.toContain(winner.name);

    // Category headlines.
    expect(awardCategoryHeadline(yapper)).toBe('VOLUME AWARD');
    const group = demoAnalysis.awards.results.find((a) => a.scope === 'group')!;
    expect(awardCategoryHeadline(group)).toBe('GROUP HONOUR');
  });
});

describe('quotes', () => {
  it('cleans Discord syntax into presentable plain text', () => {
    expect(
      cleanQuoteText(
        '**bold** __under__ ~~strike~~ `code` <:party_blob:123> <@!456> <@&789> <#321> [the docs](https://example.com/docs)',
      ),
    ).toBe('bold under strike code :party_blob: @user @role #channel the docs');
    expect(cleanQuoteText('  lots\n\n of   space  ')).toBe('lots of space');
    expect(cleanQuoteText('<a:dance:999> <@123> [link](https://x.test/a)')).toBe(':dance: @user link');
  });

  it('joinNames handles zero, one, two and many names', () => {
    expect(joinNames([])).toBe('Nobody');
    expect(joinNames(['Maya'])).toBe('Maya');
    expect(joinNames(['Maya', 'Dev'])).toBe('Maya & Dev');
    expect(joinNames(['Maya', 'Dev', 'Noor'])).toBe('Maya, Dev & Noor');
  });

  it('usableQuote returns null for missing or blank quotes', () => {
    expect(usableQuote(opts())).toBeNull();
    const blank = { text: '   ', authorKey: 'id:1', authorName: 'Maya', timestamp: null };
    expect(usableQuote(opts({ quote: blank }))).toBeNull();
    const good = { text: 'hello there', authorKey: 'id:1', authorName: 'Maya', timestamp: 123 };
    expect(usableQuote(opts({ quote: good }))).toEqual(good);
  });

  it('quoteScore rejects unusable text and rewards medium, punctuated, sentence-length quotes', () => {
    expect(quoteScore('too short')).toBe(-1);
    expect(quoteScore('https://example.com/some/very/long/path')).toBe(-1);
    expect(quoteScore('a '.repeat(120).trim())).toBe(-1); // > 180 chars
    expect(quoteScore('two words')).toBe(-1); // fewer than 3 words
    expect(quoteScore('a'.repeat(24))).toBe(-1); // one "word"
    const good = 'Honestly I think we should just order pizza tonight?';
    expect(good.length).toBeGreaterThanOrEqual(24);
    expect(good.length).toBeLessThanOrEqual(90);
    expect(quoteScore(good)).toBe(4); // 2 (length) + 1 (punctuation) + 1 (word count)
    const longGood = `${'word '.repeat(20)}finally.`;
    expect(quoteScore(longGood)).toBe(1 + 1 + 1);
  });

  it('quoteCandidates filters excluded types and unselected authors, cleans text and sorts deterministically', () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const messages: NormalizedMessage[] = [
      makeMessage({ id: 'q1', authorId: '1', authorName: 'Maya', timestamp: t0, content: '**Honestly** I think we should just order pizza tonight?' }),
      makeMessage({ id: 'q2', authorId: '1', authorName: 'Maya', timestamp: t0 + MIN, content: 'short' }),
      makeMessage({ id: 'q3', authorId: '2', authorName: 'Dev', timestamp: t0 + 2 * MIN, content: 'ok' }),
      makeMessage({ id: 'q4', authorId: '3', authorName: 'Noor', timestamp: t0 + 3 * MIN, content: 'This is a great quote from someone outside the scope.' }),
      makeMessage({ id: 'q5', authorId: '1', authorName: 'Maya', timestamp: t0 + 4 * MIN, type: 'bot', content: 'Bots should never be quoted in a card.' }),
      makeMessage({ id: 'q6', authorId: '1', authorName: 'Maya', timestamp: t0 + 5 * MIN, content: '<:party_blob:9> we are so back and it is only Tuesday.' }),
      makeMessage({ id: 'q7', authorId: '1', authorName: 'Maya', timestamp: t0 + 6 * MIN, content: 'https://example.com/only-a-link' }),
      makeMessage({ id: 'q8', authorId: '1', authorName: 'Maya', timestamp: t0 + 7 * MIN, content: 'First we panic, then we figure it out.' }),
    ];
    const scopeKeys = ['id:1', 'id:2'];
    const analysis = {
      meta: { selection: { participantKeys: scopeKeys } },
      participants: [
        { key: 'id:1', name: 'Maya' },
        { key: 'id:2', name: 'Dev' },
      ],
    } as unknown as AnalysisResult;

    const cands = quoteCandidates(messages, analysis);
    expect(cands.every((c) => c.authorKey === 'id:1')).toBe(true);
    expect(cands.map((c) => c.key)).not.toContain('q2');
    expect(cands.map((c) => c.key)).not.toContain('q4');
    expect(cands.map((c) => c.key)).not.toContain('q5');
    expect(cands.map((c) => c.key)).not.toContain('q7');
    // Cleaned text, author name resolved from participants.
    const party = cands.find((c) => c.key === 'q6')!;
    expect(party.text).toBe(':party_blob: we are so back and it is only Tuesday.');
    expect(party.authorName).toBe('Maya');
    // All three usable quotes score 4 (length + punctuation + word count); ties break chronologically.
    expect(cands[0]!.key).toBe('q1');
    expect(cands.map((c) => c.key)).toEqual(['q1', 'q6', 'q8']);

    // Deterministic across calls and limit respected.
    expect(quoteCandidates(messages, analysis)).toEqual(cands);
    expect(quoteCandidates(messages, analysis, 1).map((c) => c.key)).toEqual(['q1']);
    expect(quoteCandidates(messages, analysis, 0)).toEqual([]);

    // toCardQuote drops the React key and internal score.
    const cardQuote = toCardQuote(cands[0]!);
    expect(cardQuote).toEqual({
      text: 'Honestly I think we should just order pizza tonight?',
      authorKey: 'id:1',
      authorName: 'Maya',
      timestamp: t0,
    });
    expect('key' in cardQuote).toBe(false);
  });

  it('quoteSnippet flattens whitespace and truncates with an ellipsis', () => {
    expect(quoteSnippet('  hello   world \n again ')).toBe('hello world again');
    expect(quoteSnippet('abcdefghijklmnopqrstuvwxyz', 10)).toBe('abcdefghi…');
    expect(quoteSnippet('exactly ten', 11)).toBe('exactly ten');
  });

  it('finds real quote candidates in the demo dataset', () => {
    const cands = quoteCandidates(demoMessages, demoAnalysis, 5);
    expect(cands).toHaveLength(5);
    for (const c of cands) {
      expect(c.text.length).toBeGreaterThanOrEqual(12);
      expect(c.text.length).toBeLessThanOrEqual(180);
      expect(c.authorKey).toMatch(/^id:/);
    }
  });
});

describe('file names and headlines', () => {
  it('builds descriptive, anonymisation-safe download names', () => {
    const top = demoAnalysis.participants[0]!;
    const customNames = { [top.key]: 'Maya' };
    expect(cardFileName(demoAnalysis, opts({ type: 'recap' }))).toBe('yap-wrapped-demo-recap.png');
    expect(cardFileName(demoAnalysis, opts({ type: 'recap', format: 'story' }))).toBe('yap-wrapped-demo-recap-story.png');
    expect(cardFileName(demoAnalysis, opts({ type: 'recap', format: 'landscape' }))).toBe(
      'yap-wrapped-demo-recap-landscape.png',
    );
    expect(cardFileName(demoAnalysis, opts({ type: 'group' }))).toBe('yap-wrapped-demo-group-summary.png');
    expect(cardFileName(demoAnalysis, opts({ type: 'award', awardId: 'certified-yapper' }))).toBe(
      'yap-wrapped-demo-award-certified-yapper.png',
    );
    expect(
      cardFileName(demoAnalysis, opts({ type: 'award', awardId: 'certified-yapper', format: 'story' })),
    ).toBe('yap-wrapped-demo-award-certified-yapper-story.png');

    // Real name by default (demo mode keeps the demo prefix).
    expect(cardFileName(demoAnalysis, opts({ type: 'participant', participantKey: top.key, customNames }))).toBe(
      `yap-wrapped-demo-participant-${top.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
    );
    // Anonymised cards never leak the real name in the filename.
    const anonFile = cardFileName(
      demoAnalysis,
      opts({ type: 'participant', participantKey: top.key, anonymise: true }),
    );
    expect(anonFile).toBe('yap-wrapped-demo-participant-member-a.png');
    expect(anonFile).not.toContain(top.name.toLowerCase());

    // Non-demo datasets drop the demo prefix; summary overrides options.
    const real = { ...demoAnalysis, meta: { ...demoAnalysis.meta, demo: false } };
    expect(cardFileName(real, opts({ type: 'recap' }))).toBe('yap-wrapped-recap.png');
    expect(
      cardFileName(real, opts({ type: 'recap' }), { type: 'award', awardId: 'the-echo', participantKey: null }),
    ).toBe('yap-wrapped-award-the-echo.png');
  });

  it('builds plain-language headlines', () => {
    const top = demoAnalysis.participants[0]!;
    expect(cardHeadline(demoAnalysis, opts({ type: 'award', awardId: 'certified-yapper' }))).toBe(
      'Certified Yapper — award card',
    );
    expect(cardHeadline(demoAnalysis, opts({ type: 'participant', participantKey: top.key }))).toBe(
      `${top.name} — participant card`,
    );
    expect(cardHeadline(demoAnalysis, opts({ type: 'group' }))).toContain('The Group Chat — group summary');
    expect(cardHeadline(demoAnalysis, opts({ type: 'recap' }))).toContain('The Group Chat — overall recap');
  });
});
