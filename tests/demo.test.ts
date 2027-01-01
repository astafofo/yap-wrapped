import { describe, expect, it } from 'vitest';
import { analyzeConversation } from '../src/analytics/analyze';
import { browserTimeZone } from '../src/analytics/time';
import {
  DEMO_CHANNELS,
  DEMO_GUILD_NAME,
  DEMO_PEOPLE,
  generateDemoFiles,
} from '../src/demo/generateDemo';
import { buildDataset, listParticipants } from '../src/import/pipeline';
import { parseJsonExport } from '../src/import/parseJson';

function buildDemo() {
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
  return { files, dataset };
}

describe('demo generator', () => {
  it('produces two DCE-JSON files with the documented guild, channels and people', () => {
    const files = generateDemoFiles();
    expect(files).toHaveLength(2);
    expect(files.map((f) => f.name)).toEqual([
      'The Group Chat - main-character-energy.json',
      'The Group Chat - 3am-thoughts.json',
    ]);
    expect(DEMO_GUILD_NAME).toBe('The Group Chat');
    expect(DEMO_PEOPLE).toHaveLength(6);
    expect(DEMO_PEOPLE.map((p) => p.name)).toEqual(['Maya', 'Dev', 'Priya', 'Sam', 'Noor', 'Theo']);
    expect(new Set(DEMO_PEOPLE.map((p) => p.id)).size).toBe(6);
    expect(DEMO_CHANNELS.length).toBe(2);

    for (const file of files) {
      const root = JSON.parse(file.content) as {
        guild: { name: string };
        channel: { name: string; type: string };
        messages: Array<{ id: string; timestamp: string; author: { name: string }; type: string }>;
        messageCount: number;
      };
      expect(root.guild.name).toBe('The Group Chat');
      expect(root.channel.type).toBe('GuildTextChat');
      expect(root.messages).toHaveLength(root.messageCount);
      expect(root.messages.length).toBeGreaterThan(100);
      // Timestamps are sorted ascending and unique message ids.
      const ids = new Set(root.messages.map((m) => m.id));
      expect(ids.size).toBe(root.messages.length);
      for (let i = 1; i < root.messages.length; i += 1) {
        expect(Date.parse(root.messages[i]!.timestamp)).toBeGreaterThanOrEqual(
          Date.parse(root.messages[i - 1]!.timestamp),
        );
      }
    }
  });

  it('is deterministic within a timezone and cached across calls', () => {
    const a = generateDemoFiles();
    const b = generateDemoFiles();
    expect(b).toBe(a); // cached array
    expect(b[0]!.content).toBe(a[0]!.content);
    expect(b[1]!.content).toBe(a[1]!.content);
  });

  it('parses, merges and analyses cleanly with all six people plus a bot', () => {
    const { dataset } = buildDemo();
    expect(dataset.demo).toBe(true);
    expect(dataset.meta.title).toBe('The Group Chat');
    expect(dataset.meta.channels).toEqual(['main-character-energy', '3am-thoughts']);
    expect(dataset.stats.botMessages).toBeGreaterThan(0);
    expect(dataset.stats.participants).toBe(6);
    expect(dataset.stats.duplicatesRemoved).toBe(0);

    const participants = listParticipants(dataset.messages);
    expect(participants.map((p) => p.name).sort()).toEqual(['Dev', 'Maya', 'Noor', 'Priya', 'Sam', 'Theo']);
    expect(dataset.meta.formats).toEqual(['json']);
  });

  it('analyses into a full result with awards and dates inside 2025', async () => {
    const { dataset } = buildDemo();
    const participants = listParticipants(dataset.messages);
    const keys = participants.map((p) => p.key);
    const result = await analyzeConversation(
      dataset.messages,
      {
        participantKeys: keys,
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
    expect(result.meta.demo).toBe(true);
    expect(result.overview.participants).toBe(6);
    expect(result.overview.excluded.bot).toBeGreaterThan(0);
    expect(result.overview.firstDate.startsWith('2025-')).toBe(true);
    expect(result.overview.busiestDay).not.toBeNull();
    expect(result.overview.busiestDay!.count).toBeGreaterThanOrEqual(20);
    expect(result.participants).toHaveLength(6);
    expect(result.participants[0]!.messages).toBeGreaterThan(result.participants[5]!.messages);
    expect(result.awards.totalDefined).toBe(40);
    expect(result.awards.awardedCount).toBeGreaterThanOrEqual(20);
    expect(result.dynamics.sessions.count).toBeGreaterThan(20);

    // The same dataset always yields the same awards and commentary.
    const repeat = await analyzeConversation(
      dataset.messages,
      { participantKeys: keys, dateFrom: null, dateTo: null, timezone: browserTimeZone() },
      {
        title: dataset.meta.title,
        subtitle: dataset.meta.subtitle,
        demo: true,
        files: dataset.files,
        formats: dataset.meta.formats,
        now: Date.UTC(2026, 0, 1),
      },
    );
    expect(repeat).toEqual(result);
  });
});
