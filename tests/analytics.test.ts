import { describe, expect, it } from 'vitest';
import { analyzeConversation } from '../src/analytics/analyze';
import { ANALYTICS_PARAMS } from '../src/analytics/constants';
import {
  dateToDayIndex,
  dayIndexToDate,
  isValidTimeZone,
  localDateOf,
  weekdayMon0FromDayIndex,
  zonedParts,
} from '../src/analytics/time';
import type { AnalysisResult } from '../src/analytics/types';
import { authorKeyOf } from '../src/import/types';
import type { NormalizedMessage, ScopeOptions } from '../src/import/types';
import { BASE_ANALYZE_OPTIONS, DAY, HOUR, MIN, makeMessage, makeScope, utc } from './helpers';

async function analyze(messages: NormalizedMessage[], scope: Partial<ScopeOptions> & { participantKeys: string[] }) {
  return analyzeConversation(messages, makeScope(scope.participantKeys, scope), BASE_ANALYZE_OPTIONS);
}

const maya = (ts: number, content: string, extra: Partial<NormalizedMessage> = {}) =>
  makeMessage({ authorId: '101', authorName: 'Maya', timestamp: ts, content, ...extra });
const dev = (ts: number, content: string, extra: Partial<NormalizedMessage> = {}) =>
  makeMessage({ authorId: '102', authorName: 'dev', timestamp: ts, content, ...extra });

describe('time helpers', () => {
  it('validates IANA timezones', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
  });

  it('converts day indexes to dates and weekdays (Monday = 0)', () => {
    expect(dateToDayIndex('1970-01-01')).toBe(0);
    expect(dayIndexToDate(0)).toBe('1970-01-01');
    // 2024-03-14 was a Thursday.
    expect(weekdayMon0FromDayIndex(dateToDayIndex('2024-03-14'))).toBe(3);
    expect(weekdayMon0FromDayIndex(dateToDayIndex('2024-03-18'))).toBe(0);
    expect(weekdayMon0FromDayIndex(dateToDayIndex('2024-03-17'))).toBe(6);
  });

  it('splits timestamps into local calendar parts for any timezone', () => {
    const ts = utc(2024, 3, 14, 23, 30);
    const ist = zonedParts(ts, 'Asia/Kolkata'); // UTC+5:30 → 05:00 next day
    expect(ist).toMatchObject({ year: 2024, month: 3, day: 15, hour: 5, minute: 0, date: '2024-03-15' });
    expect(ist.weekdayMon0).toBe(4); // Friday

    const ny = zonedParts(ts, 'America/New_York'); // EDT UTC-4 → 19:30 same day
    expect(ny).toMatchObject({ year: 2024, month: 3, day: 14, hour: 19, minute: 30, date: '2024-03-14' });
    expect(ny.weekdayMon0).toBe(3);

    expect(localDateOf(ts, 'America/New_York')).toBe('2024-03-14');
  });

  it('handles DST transitions (spring forward in New York, 2024-03-10)', () => {
    // 06:59 UTC = 01:59 EST; 07:00 UTC = 03:00 EDT.
    expect(zonedParts(utc(2024, 3, 10, 6, 59), 'America/New_York').hour).toBe(1);
    const after = zonedParts(utc(2024, 3, 10, 7, 0), 'America/New_York');
    expect(after.hour).toBe(3);
    expect(after.date).toBe('2024-03-10');
  });
});

describe('analyzeConversation — scope and counts', () => {
  const t0 = utc(2024, 3, 14, 18, 0);
  const messages: NormalizedMessage[] = [
    maya(t0, 'okay who is around tonight?'),
    dev(t0 + 2 * MIN, 'bro I am already here'),
    maya(t0 + 4 * MIN, 'I HAVE NEWS!!!'),
    makeMessage({ authorId: '900', authorName: 'Bot', timestamp: t0 + 5 * MIN, type: 'bot', content: 'beep' }),
    makeMessage({ authorId: '101', authorName: 'Maya', timestamp: t0 + 6 * MIN, type: 'system', content: 'pinned' }),
    makeMessage({ authorId: '103', authorName: 'Noor', timestamp: t0 + 7 * MIN, type: 'other', content: '' }),
    dev(t0 + DAY, 'next day completely different topic', { attachments: [{ fileName: 'photo.png', kind: 'image', sizeBytes: 10 }] }),
  ];
  const keys = ['id:101', 'id:102'];

  it('excludes system, bot, other, unselected participants and applies date windows', async () => {
    const all = await analyze(messages, { participantKeys: keys });
    expect(all.overview.totalMessages).toBe(4);
    expect(all.overview.excluded).toEqual({ system: 1, bot: 1, other: 1, outsideScope: 0 });

    const onlyMaya = await analyze(messages, { participantKeys: ['id:101'] });
    expect(onlyMaya.overview.totalMessages).toBe(2);
    expect(onlyMaya.participants.map((p) => p.name)).toEqual(['Maya']);
    expect(onlyMaya.overview.excluded.outsideScope).toBe(2);

    const day1 = await analyze(messages, {
      participantKeys: keys,
      dateFrom: '2024-03-14',
      dateTo: '2024-03-14',
    });
    expect(day1.overview.totalMessages).toBe(3);
    expect(day1.overview.excluded.outsideScope).toBe(1);

    const none = await analyze(messages, { participantKeys: [] });
    expect(none.overview.totalMessages).toBe(0);
    expect(none.participants).toEqual([]);
    expect(none.awards.awardedCount).toBe(0);
    expect(none.awards.skippedCount).toBe(40);
    expect(none.overview.busiestDay).toBeNull();
    expect(none.overview.spanDays).toBe(0);
  });

  it('reports meta thresholds, selection and timezone', async () => {
    const res = await analyze(messages, { participantKeys: keys, timezone: 'Asia/Kolkata' });
    expect(res.meta.timezone).toBe('Asia/Kolkata');
    expect(res.meta.demo).toBe(false);
    expect(res.meta.title).toBe('Test Chat');
    expect(res.meta.datasetMessages).toBe(messages.length);
    expect(res.meta.includedMessages).toBe(4);
    expect(res.meta.selection.participantKeys).toEqual(keys);
    expect(res.meta.selection.participantNames).toEqual({ 'id:101': 'Maya', 'id:102': 'dev' });
    expect(res.meta.thresholds).toEqual({
      sessionGapMinutes: ANALYTICS_PARAMS.sessionGapMinutes,
      initiationGapMinutes: ANALYTICS_PARAMS.initiationGapMinutes,
      responseWindowHours: ANALYTICS_PARAMS.responseWindowHours,
      nightStartHour: ANALYTICS_PARAMS.nightStartHour,
      nightEndHour: ANALYTICS_PARAMS.nightEndHour,
      extendedNightStartHour: ANALYTICS_PARAMS.extendedNightStartHour,
      extendedNightEndHour: ANALYTICS_PARAMS.extendedNightEndHour,
      earlyBirdStartHour: ANALYTICS_PARAMS.earlyBirdStartHour,
      earlyBirdEndHour: ANALYTICS_PARAMS.earlyBirdEndHour,
      typingWordsPerMinute: ANALYTICS_PARAMS.typingWordsPerMinute,
    });
  });

  it('falls back to UTC for an invalid timezone', async () => {
    const res = await analyze(messages, { participantKeys: keys, timezone: 'Not/AZone' });
    expect(res.meta.timezone).toBe('UTC');
  });

  it('computes overview totals, participant ranking and per-message signals', async () => {
    const res = await analyze(messages, { participantKeys: keys });
    const o = res.overview;
    expect(o.totalWords).toBe(18);
    expect(o.totalEmoji).toBe(0);
    expect(o.estimatedTypingMinutes).toBeCloseTo(18 / ANALYTICS_PARAMS.typingWordsPerMinute, 6);
    expect(o.spanDays).toBe(2);
    expect(o.activeDays).toBe(2);
    expect(o.avgMessagesPerActiveDay).toBe(2);
    expect(o.busiestDay).toEqual({ date: '2024-03-14', count: 3, tiedWith: [] });
    expect(o.busiestMonth).toEqual({ month: '2024-03', count: 4 });
    expect(o.longestActiveStreak).toEqual({ days: 2, startDate: '2024-03-14', endDate: '2024-03-15' });
    expect(o.firstDate).toBe('2024-03-14');
    expect(o.lastDate).toBe('2024-03-15');

    // Maya 3 messages, dev 2? Let's count: Maya t0 + t0+4m = 2; dev t0+2m + next day = 2 → tie resolved by name.
    expect(res.participants.map((p) => [p.name, p.messages])).toEqual([
      ['dev', 2],
      ['Maya', 2],
    ]);
    const devP = res.participants[0]!;
    const mayaP = res.participants[1]!;
    expect(mayaP.rank).toBe(1);
    expect(mayaP.sharePercent).toBe(50);
    expect(mayaP.questions).toBe(1); // "okay who is around tonight?"
    expect(mayaP.exclamations).toBe(3); // "!!!"
    expect(mayaP.shoutyMessages).toBe(1); // "I have NEWS!!!"
    expect(mayaP.lowercaseMessages).toBe(1); // "okay who is around tonight?"
    expect(mayaP.shoutySharePercent).toBe(50); // 1 of her 2 messages, not 1 of all 4
    expect(mayaP.lowercaseSharePercent).toBe(50);
    expect(mayaP.actuallyCount).toBe(0);
    expect(mayaP.lateNightMessages).toBe(0);
    expect(devP.attachments).toBe(1);
    expect(devP.imageAttachments).toBe(1);
    expect(devP.broCount).toBe(1);
    expect(devP.broPer1000Words).toBeGreaterThan(0);
    expect(devP.shortMessages).toBe(0);
    expect(mayaP.longestMessage?.characters).toBe('okay who is around tonight?'.length);

    // The "next day" dev message is 23h56m after the previous message.
    expect(res.dynamics.longestSilence).toMatchObject({
      gapMs: DAY - 4 * MIN,
      beforeName: 'Maya',
      afterName: 'dev',
    });
  });

  it('uses the selected timezone for hours, weekdays, late-night and date boundaries', async () => {
    // 2024-03-14 23:30 UTC = 2024-03-15 05:00 IST = 2024-03-14 19:30 EDT
    const ts = utc(2024, 3, 14, 23, 30);
    const msgs = [maya(ts, 'hello from everywhere')];

    const ist = await analyze(msgs, { participantKeys: ['id:101'], timezone: 'Asia/Kolkata' });
    expect(ist.overview.firstDate).toBe('2024-03-15');
    expect(ist.participants[0]!.mostActiveHour).toBe(5);
    expect(ist.participants[0]!.earlyBirdMessages).toBe(1);
    // 05:00 falls inside the extended 22:00–06:00 night-shift window but not the 00:00–05:00 late-night window.
    expect(ist.participants[0]!.nightShiftMessages).toBe(1);
    expect(ist.participants[0]!.lateNightMessages).toBe(0);
    expect(ist.participants[0]!.mostActiveWeekday).toBe(4); // Friday

    const ny = await analyze(msgs, { participantKeys: ['id:101'], timezone: 'America/New_York' });
    expect(ny.overview.firstDate).toBe('2024-03-14');
    expect(ny.participants[0]!.mostActiveHour).toBe(19);
    expect(ny.participants[0]!.nightShiftMessages).toBe(0);
    expect(ny.participants[0]!.earlyBirdMessages).toBe(0);

    const istDay1 = await analyze(msgs, {
      participantKeys: ['id:101'],
      timezone: 'Asia/Kolkata',
      dateFrom: '2024-03-14',
      dateTo: '2024-03-14',
    });
    expect(istDay1.overview.totalMessages).toBe(0);
    expect(istDay1.overview.excluded.outsideScope).toBe(1);

    // Night shift: 23:30 local UTC is 23:30 in UTC → between 22:00 and 06:00.
    const night = await analyze([maya(utc(2024, 3, 14, 23, 30), 'late night thoughts')], {
      participantKeys: ['id:101'],
    });
    expect(night.participants[0]!.nightShiftMessages).toBe(1);
    expect(night.participants[0]!.lateNightMessages).toBe(0);

    const late = await analyze([maya(utc(2024, 3, 14, 3, 0), 'it is three am')], {
      participantKeys: ['id:101'],
    });
    expect(late.participants[0]!.lateNightMessages).toBe(1);
    expect(late.participants[0]!.nightShiftMessages).toBe(1);
    expect(late.overview.lateNightMessages).toBe(1);
    expect(late.overview.lateNightSharePercent).toBe(100);
  });
});

describe('analyzeConversation — timeline dynamics', () => {
  it('sessions break when the gap exceeds 45 minutes and keep the exact boundary', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const msgs = [
      maya(t0, 'session one starts'),
      dev(t0 + 20 * MIN, 'still session one'),
      maya(t0 + 20 * MIN + ANALYTICS_PARAMS.sessionGapMinutes * MIN, 'exactly on the boundary'),
      dev(t0 + 20 * MIN + ANALYTICS_PARAMS.sessionGapMinutes * MIN + 46 * MIN, 'forty-six minutes later breaks it'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(res.dynamics.sessions.count).toBe(2);
    // Session 1: 0 → 65 min (3 messages, all three participants? two), initiator Maya.
    expect(res.dynamics.sessions.longest).toMatchObject({
      start: t0,
      end: t0 + 65 * MIN,
      durationMs: 65 * MIN,
      messages: 3,
      participantCount: 2,
      initiatorName: 'Maya',
      dominantName: 'Maya',
    });
    expect(res.dynamics.sessions.avgMessagesPerSession).toBe(2);
    // Session endings: Maya ends session 1, dev ends session 2.
    const mayaP = res.participants.find((p) => p.name === 'Maya')!;
    const devP = res.participants.find((p) => p.name === 'dev')!;
    expect(mayaP.sessionEndings).toBe(1);
    expect(devP.sessionEndings).toBe(1);
  });

  it('initiations count bursts after a 120-minute quiet gap', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const msgs = [
      maya(t0, 'first'),
      dev(t0 + 30 * MIN, 'same burst'),
      maya(t0 + 30 * MIN + ANALYTICS_PARAMS.initiationGapMinutes * MIN, 'exactly two hours later starts a new burst'),
      dev(t0 + 30 * MIN + ANALYTICS_PARAMS.initiationGapMinutes * MIN + 5 * MIN, 'same burst again'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(res.dynamics.initiations.bursts).toBe(2);
    const mayaP = res.participants.find((p) => p.name === 'Maya')!;
    const devP = res.participants.find((p) => p.name === 'dev')!;
    expect(mayaP.initiations).toBe(2);
    expect(devP.initiations).toBe(0);
    expect(mayaP.initiationSharePercent).toBe(100);
    expect(devP.initiationSharePercent).toBe(0);
  });

  it('tracks consecutive-message streaks and session-end streaks', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const msgs = [
      maya(t0, 'one'),
      maya(t0 + MIN, 'two'),
      maya(t0 + 2 * MIN, 'three'),
      dev(t0 + 3 * MIN, 'interrupt'),
      dev(t0 + 4 * MIN, 'still dev'),
      maya(t0 + 5 * MIN, 'maya again'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(res.participants.find((p) => p.name === 'Maya')!.longestMessageStreak).toBe(3);
    expect(res.participants.find((p) => p.name === 'dev')!.longestMessageStreak).toBe(2);
  });

  it('computes reply prompts, responses and median within the 12-hour window', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const msgs = [
      maya(t0, 'anyone around?'),
      dev(t0 + 10 * MIN, 'yes'),
      maya(t0 + 20 * MIN, 'great'),
      // 13 hours later: dev's prompt to Maya expires without a response
      dev(t0 + 20 * MIN + 13 * HOUR, 'hello?'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    const mayaP = res.participants.find((p) => p.name === 'Maya')!;
    const devP = res.participants.find((p) => p.name === 'dev')!;
    expect(mayaP.response.prompts).toBe(2);
    expect(mayaP.response.responses).toBe(1);
    expect(mayaP.response.responseRatePercent).toBe(50);
    expect(mayaP.response.medianMs).toBe(10 * MIN);
    expect(devP.response.prompts).toBe(2);
    expect(devP.response.responses).toBe(1); // the 13-hour late reply falls outside the 12-hour window
    expect(devP.response.responseRatePercent).toBe(50);
    expect(res.dynamics.responses.windowHours).toBe(12);
    expect(res.dynamics.responses.byParticipant['id:101']).toEqual(mayaP.response);
  });

  it('computes top words, phrases, emoji, topics and messages-per-day series', async () => {
    const t0 = utc(2024, 3, 14, 18, 40);
    const msgs = [
      maya(t0, 'pizza night is the best night 🍕🍕'),
      dev(t0 + MIN, 'pizza night forever :party_blob: :party_blob:'),
      maya(t0 + 2 * MIN, 'pizza night again https://example.com/menu'),
      dev(t0 + 3 * MIN, "I'm not actually hungry, bro"),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    const d = res.dynamics;
    expect(d.topWords[0]).toEqual({ word: 'night', count: 4 });
    expect(d.topWords).toContainEqual({ word: 'pizza', count: 3 });
    expect(d.topPhrases.some((p) => p.phrase === 'pizza night' && p.count === 3)).toBe(true);
    expect(d.topEmoji).toEqual([
      { emoji: '🍕', count: 2, custom: false },
      { emoji: ':party_blob:', count: 2, custom: true },
    ]);
    expect(d.topics.slice(0, 2)).toEqual([
      { word: 'night', messageCount: 3 },
      { word: 'pizza', messageCount: 3 },
    ]);
    expect(d.busiestHour).toBe(18);
    expect(d.hourCounts[18]).toBe(4);
    expect(d.weekdayCounts[3]).toBe(4); // Thursday
    expect(d.daily).toEqual([{ date: '2024-03-14', count: 4, dayIndex: dateToDayIndex('2024-03-14') }]);
    expect(d.monthly).toEqual([{ month: '2024-03', count: 4 }]);
    const devP = res.participants.find((p) => p.name === 'dev')!;
    expect(devP.links).toBe(0);
    expect(devP.lowercaseMessages).toBe(1); // "pizza night forever :party_blob: ..."
    expect(devP.actuallyCount).toBe(1);
    expect(devP.laughMessages).toBe(0);
    expect(devP.emoji.total).toBe(2);
    expect(devP.emoji.custom).toBe(2);
    expect(res.participants.find((p) => p.name === 'Maya')!.links).toBe(1);
    expect(res.participants.find((p) => p.name === 'Maya')!.emoji.unicode).toBe(2);
    // Only content words are counted; stopwords like "is", "the", "not" are skipped.
    expect(d.topWords.some((w) => w.word === 'the')).toBe(false);
  });

  it('detects laughter, agreement, ellipsis and multi-line messages', async () => {
    const t0 = utc(2024, 3, 14, 12, 0);
    const msgs = [
      maya(t0, 'lmao that is wild'),
      maya(t0 + MIN, 'fr fr'),
      dev(t0 + 2 * MIN, 'wait...'),
      dev(t0 + 3 * MIN, 'line one\nline two\nline three'),
      dev(t0 + 4 * MIN, 'ok'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    const mayaP = res.participants.find((p) => p.name === 'Maya')!;
    const devP = res.participants.find((p) => p.name === 'dev')!;
    expect(mayaP.laughMessages).toBe(1);
    expect(mayaP.agreementMessages).toBe(1);
    expect(devP.ellipsisMessages).toBe(1);
    expect(devP.multilineMessages).toBe(1);
    expect(devP.shortMessages).toBe(2); // "wait..." and "ok"
    expect(devP.shortSharePercent).toBeCloseTo(66.666, 2);
  });

  it('averages and medians session durations across many sessions', async () => {
    const t0 = utc(2024, 3, 1, 12, 0);
    const msgs: NormalizedMessage[] = [];
    // 5 sessions on separate days: durations 10, 15, 20, 30, 40 minutes (all within the 45-minute session gap).
    const durations = [10, 15, 20, 30, 40];
    durations.forEach((dur, i) => {
      const start = t0 + i * DAY;
      msgs.push(maya(start, `day ${i} start`));
      msgs.push(dev(start + dur * MIN, `day ${i} end`));
    });
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(res.dynamics.sessions.count).toBe(5);
    expect(res.dynamics.sessions.medianDurationMs).toBe(20 * MIN);
    expect(res.dynamics.sessions.avgDurationMs).toBe(23 * MIN);
    expect(res.dynamics.sessions.topSessions.map((s) => s.durationMs)).toEqual([40 * MIN, 30 * MIN, 20 * MIN]);
  });

  it('resolves a tie for busiest day and busiest hour deterministically', async () => {
    const t0 = utc(2024, 3, 14, 9, 0);
    const msgs = [
      maya(t0, 'morning one'),
      maya(t0 + 10 * MIN, 'morning two'),
      dev(t0 + DAY, 'next day one'),
      dev(t0 + DAY + 10 * MIN, 'next day two'),
    ];
    const res = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(res.overview.busiestDay).toEqual({ date: '2024-03-14', count: 2, tiedWith: ['2024-03-15'] });
    expect(res.overview.longestActiveStreak).toEqual({ days: 2, startDate: '2024-03-14', endDate: '2024-03-15' });
    expect(res.dynamics.busiestHour).toBe(9);
  });

  it('produces deterministic output apart from generatedAt', async () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const msgs = [maya(t0, 'hello there friends'), dev(t0 + MIN, 'hi Maya how are you')];
    const a: AnalysisResult = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    const b: AnalysisResult = await analyze(msgs, { participantKeys: ['id:101', 'id:102'] });
    expect(b).toEqual(a);
  });
});

describe('authorKeyOf', () => {
  it('prefers ids and falls back to folded names', () => {
    expect(authorKeyOf({ authorId: '42', authorName: 'Maya' })).toBe('id:42');
    expect(authorKeyOf({ authorId: null, authorName: '  Noor  ' })).toBe('name:noor');
  });
});
