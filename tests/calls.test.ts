import { describe, expect, it } from 'vitest';
import { analyzeConversation } from '../src/analytics/analyze';
import { browserTimeZone } from '../src/analytics/time';
import { parseJsonExport, callDurationFromJson } from '../src/import/parseJson';
import { parseHtmlExport } from '../src/import/parseHtml';
import { parseTxtExport } from '../src/import/parseTxt';
import { parseCsvExport } from '../src/import/parseCsv';
import { callDurationFromText } from '../src/import/helpers';
import { buildDataset, listParticipants } from '../src/import/pipeline';
import { generateDemoFiles } from '../src/demo/generateDemo';
import { BASE_ANALYZE_OPTIONS, HOUR, MIN, makeMessage, utc } from './helpers';

function jsonCall(overrides: Record<string, unknown> = {}) {
  return {
    id: 'call-1',
    type: 'Call',
    timestamp: '2025-03-10T20:00:00.000Z',
    callEndedAt: '2025-03-10T21:12:30.000Z',
    author: { id: '101', name: 'Maya' },
    content: '',
    attachments: [],
    stickers: [],
    reactions: [],
    mentions: [],
    ...overrides,
  };
}

describe('call duration helpers', () => {
  it('reads callEndedAt differences and rejects impossible durations', () => {
    const start = Date.UTC(2025, 2, 10, 20, 0, 0);
    expect(callDurationFromJson(start, '2025-03-10T21:12:30.000Z')).toBe(72 * MIN + 30_000);
    expect(callDurationFromJson(start, '2025-03-10T20:00:01.000Z')).toBe(1_000);
    expect(callDurationFromJson(start, '2025-03-11T20:00:00.000Z')).toBe(24 * HOUR);
    expect(callDurationFromJson(start, '2025-03-10T20:00:00.500Z')).toBeNull();
    expect(callDurationFromJson(start, '2025-03-11T20:00:00.001Z')).toBeNull();
    expect(callDurationFromJson(start, '2025-03-10T19:59:00.000Z')).toBeNull();
    expect(callDurationFromJson(start, null)).toBeNull();
    expect(callDurationFromJson(start, 'not a date')).toBeNull();
  });

  it('parses human-written call lengths from HTML logs', () => {
    expect(callDurationFromText('Maya started a call that lasted 1 hour 12 minutes.')).toBe(
      HOUR + 12 * MIN,
    );
    expect(callDurationFromText('Call lasted 45 minutes.')).toBe(45 * MIN);
    expect(callDurationFromText('Call lasted 2 hours 5 minutes 10 seconds.')).toBe(
      2 * HOUR + 5 * MIN + 10_000,
    );
    expect(callDurationFromText('Maya started a call that lasted less than a minute.')).toBe(30_000);
    expect(callDurationFromText('Call ended after a few seconds.')).toBe(30_000);
    expect(callDurationFromText('Maya started a call.')).toBeNull();
    expect(callDurationFromText('1 hour 12 minutes')).toBeNull();
  });
});

describe('call parsing across formats', () => {
  it('reads DiscordChatExporter Call messages from JSON without counting them as chat messages', () => {
    const parsed = parseJsonExport(
      JSON.stringify({
        guild: { name: 'Direct Messages' },
        channel: { id: 'dm1', type: 'DirectTextChat', name: 'Maya' },
        messages: [
          jsonCall(),
          jsonCall({
            id: 'call-2',
            timestamp: '2025-03-11T20:00:00.000Z',
            callEndedAt: '2025-03-11T20:00:00.200Z',
          }),
          jsonCall({
            id: 'call-3',
            timestamp: '2025-03-12T20:00:00.000Z',
            callEndedAt: null,
          }),
          {
            id: 'm1',
            type: 'Default',
            timestamp: '2025-03-12T21:00:00.000Z',
            author: { id: '101', name: 'Maya' },
            content: 'that call was long',
          },
        ],
      }),
      { fileName: 'dm.json' },
    );

    expect(parsed.meta.channelType).toBe('dm');
    expect(parsed.messages).toHaveLength(4);
    expect(parsed.messages[0]!.type).toBe('call');
    expect(parsed.messages[0]!.callDurationMs).toBe(72 * MIN + 30_000);
    // Too short to be a real call → no duration, still a call event.
    expect(parsed.messages[1]!.type).toBe('call');
    expect(parsed.messages[1]!.callDurationMs).toBeNull();
    expect(parsed.messages[2]!.callDurationMs).toBeNull();
    expect(parsed.messages[3]!.type).toBe('default');
    expect(parsed.messages[3]!.callDurationMs).toBeNull();
  });

  it('reads call notices from HTML logs', () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="preamble"><div class="preamble__entry">Direct Messages</div><div class="preamble__entry">Maya</div></div>
      <div class="chatlog">
        <div class="chatlog__message-container" data-message-id="call-1">
          <div class="chatlog__content">
            <div class="chatlog__system-notification-author" data-user-id="101">Maya</div>
            <div class="chatlog__system-notification-content">Maya started a call that lasted 1 hour 12 minutes.</div>
            <span class="chatlog__system-notification-timestamp" data-timestamp="2025-03-10T20:00:00.000Z">8:00 PM</span>
          </div>
        </div>
      </div>
    </body></html>`;
    const parsed = parseHtmlExport(html, { fileName: 'dm.html' });
    expect(parsed.meta.channelType).toBe('dm');
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0]!.type).toBe('call');
    expect(parsed.messages[0]!.callDurationMs).toBe(HOUR + 12 * MIN);
  });

  it('does not invent call durations in TXT or CSV exports', () => {
    const txt = parseTxtExport(
      `[10-Mar-25 8:00 PM] Maya\nMaya started a call that lasted 1 hour.\n`,
      { fileName: 'dm.txt' },
    );
    expect(txt.messages[0]!.type).toBe('default');
    expect(txt.messages[0]!.callDurationMs).toBeNull();

    const csv = parseCsvExport(
      `Author,Date,Content\nMaya,10-Mar-25 8:00 PM,"Maya started a call that lasted 1 hour."\n`,
      { fileName: 'dm.csv' },
    );
    expect(csv.messages[0]!.type).toBe('default');
    expect(csv.messages[0]!.callDurationMs).toBeNull();
  });
});

describe('call analytics', () => {
  const base = utc(2025, 3, 1);
  const messages = [
    makeMessage({ id: 'c1', authorName: 'Maya', timestamp: base + HOUR, type: 'call', callDurationMs: 2 * HOUR }),
    makeMessage({
      id: 'c2',
      authorName: 'Dev',
      timestamp: base + 26 * HOUR,
      type: 'call',
      callDurationMs: 45 * MIN,
    }),
    makeMessage({
      id: 'c3',
      authorName: 'Maya',
      timestamp: utc(2025, 4, 2, 10),
      type: 'call',
      callDurationMs: 90 * MIN,
    }),
    // A call event without a usable duration is still not a chat message.
    makeMessage({ id: 'c4', authorName: 'Maya', timestamp: utc(2025, 4, 3, 10), type: 'call', callDurationMs: null }),
    makeMessage({ id: 'm1', authorName: 'Maya', timestamp: utc(2025, 3, 2, 12), content: 'hello there' }),
    makeMessage({ id: 'm2', authorName: 'Dev', timestamp: utc(2025, 3, 2, 12, 5), content: 'hi maya' }),
    makeMessage({ id: 'm3', authorName: 'Noor', timestamp: utc(2025, 4, 2, 11), content: 'unrelated' }),
  ];

  it('summarises total, longest, per-starter and monthly call stats without touching message counts', async () => {
    const result = await analyzeConversation(
      messages,
      { participantKeys: ['id:u-maya', 'id:u-dev'], dateFrom: null, dateTo: null, timezone: 'UTC' },
      BASE_ANALYZE_OPTIONS,
    );

    expect(result.overview.totalMessages).toBe(2);
    expect(result.overview.excluded.outsideScope).toBe(1);
    expect(result.overview.excluded.other).toBe(0);
    expect(result.overview.callCount).toBe(4);
    expect(result.overview.totalCallMs).toBe(4 * HOUR + 15 * MIN);
    expect(result.overview.longestCallMs).toBe(2 * HOUR);
    expect(result.overview.longestCall).toMatchObject({
      durationMs: 2 * HOUR,
      starterKey: 'id:u-maya',
      starterName: 'Maya',
      timestamp: base + HOUR,
    });

    const maya = result.participants.find((p) => p.key === 'id:u-maya')!;
    const dev = result.participants.find((p) => p.key === 'id:u-dev')!;
    expect(maya.messages).toBe(1);
    expect(maya.callsStarted).toBe(3);
    expect(maya.callMs).toBe(3 * HOUR + 30 * MIN);
    expect(dev.messages).toBe(1);
    expect(dev.callsStarted).toBe(1);
    expect(dev.callMs).toBe(45 * MIN);

    expect(result.dynamics.callsByMonth).toEqual([
      { month: '2025-03', count: 2, durationMs: 2 * HOUR + 45 * MIN },
      { month: '2025-04', count: 2, durationMs: 90 * MIN },
    ]);
  });

  it('applies participant and date scope to call events', async () => {
    const noMaya = await analyzeConversation(
      messages,
      { participantKeys: ['id:u-dev'], dateFrom: null, dateTo: null, timezone: 'UTC' },
      BASE_ANALYZE_OPTIONS,
    );
    expect(noMaya.overview.callCount).toBe(1);
    expect(noMaya.overview.totalCallMs).toBe(45 * MIN);
    expect(noMaya.overview.longestCall?.starterName).toBe('Dev');

    const marchOnly = await analyzeConversation(
      messages,
      { participantKeys: ['id:u-maya', 'id:u-dev'], dateFrom: '2025-03-01', dateTo: '2025-03-31', timezone: 'UTC' },
      BASE_ANALYZE_OPTIONS,
    );
    expect(marchOnly.overview.callCount).toBe(2);
    expect(marchOnly.overview.totalCallMs).toBe(2 * HOUR + 45 * MIN);
    expect(marchOnly.dynamics.callsByMonth).toHaveLength(1);
    const maya = marchOnly.participants.find((p) => p.key === 'id:u-maya')!;
    expect(maya.callsStarted).toBe(1);
    expect(maya.callMs).toBe(2 * HOUR);
  });

  it('reports no calls when the dataset has none', async () => {
    const quiet = [makeMessage({ authorName: 'Maya', timestamp: base, content: 'just typing' })];
    const result = await analyzeConversation(
      quiet,
      { participantKeys: ['id:u-maya'], dateFrom: null, dateTo: null, timezone: 'UTC' },
      BASE_ANALYZE_OPTIONS,
    );
    expect(result.overview.callCount).toBe(0);
    expect(result.overview.totalCallMs).toBe(0);
    expect(result.overview.longestCallMs).toBe(0);
    expect(result.overview.longestCall).toBeNull();
    expect(result.dynamics.callsByMonth).toEqual([]);
    expect(result.participants[0]!.callsStarted).toBe(0);
    expect(result.participants[0]!.callMs).toBe(0);
  });
});

describe('demo voice calls', () => {
  it('includes 12 call events totalling 18h 28m, with Maya starting 5', async () => {
    const files = generateDemoFiles();
    const parsed = files.map((f) => ({
      result: parseJsonExport(f.content, { fileName: f.name }),
      file: {
        name: f.name,
        format: 'json' as const,
        sizeBytes: f.content.length,
        rawMessages: 0,
        keptMessages: 0,
      },
    }));
    const dataset = buildDataset(parsed, { demo: true });
    expect(dataset.stats.callEvents).toBe(12);

    const participants = listParticipants(dataset.messages);
    const result = await analyzeConversation(
      dataset.messages,
      {
        participantKeys: participants.map((p) => p.key),
        dateFrom: null,
        dateTo: null,
        timezone: browserTimeZone(),
      },
      {
        title: dataset.meta.title,
        subtitle: dataset.meta.subtitle,
        demo: true,
        files: dataset.files,
        formats: dataset.meta.formats,
        now: Date.UTC(2026, 0, 1),
      },
    );

    expect(result.overview.callCount).toBe(12);
    expect(result.overview.totalCallMs).toBe(18 * HOUR + 28 * MIN);
    expect(result.overview.longestCallMs).toBe(3 * HOUR + 32 * MIN);
    expect(result.overview.longestCall?.starterName).toBe('Maya');
    const maya = result.participants.find((p) => p.name === 'Maya')!;
    expect(maya.callsStarted).toBe(5);
    expect(maya.callMs).toBe(9 * HOUR + MIN);
    expect(result.dynamics.callsByMonth).toHaveLength(12);
    // Calls never inflate the message count.
    expect(result.overview.totalMessages).toBe(dataset.stats.userMessages);
  });
});
