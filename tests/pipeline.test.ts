import { describe, expect, it } from 'vitest';
import { buildDataset, listParticipants, validateFiles } from '../src/import/pipeline';
import { parseJsonExport } from '../src/import/parseJson';
import { FILESIZE_LIMITS } from '../src/import/types';
import type { NormalizedMessage, ParseResult } from '../src/import/types';
import { makeMessage, utc } from './helpers';

const MB = 1024 * 1024;

describe('validateFiles', () => {
  it('accepts supported files within limits', () => {
    const files = [
      { name: 'a.json', size: 100 },
      { name: 'b.HTML', size: 200 },
      { name: 'c.htm', size: 10 },
      { name: 'd.txt', size: 20 },
      { name: 'e.csv', size: 30 },
    ];
    const { accepted, rejected } = validateFiles(files);
    expect(accepted).toHaveLength(5);
    expect(rejected).toHaveLength(0);
  });

  it('rejects unsupported extensions, empty files and oversized files', () => {
    const files = [
      { name: 'notes.pdf', size: 100 },
      { name: 'noext', size: 100 },
      { name: 'empty.json', size: 0 },
      { name: 'huge.json', size: FILESIZE_LIMITS.maxFileBytes + 1 },
      { name: 'ok.json', size: 100 },
    ];
    const { accepted, rejected } = validateFiles(files);
    expect(accepted.map((f) => f.name)).toEqual(['ok.json']);
    expect(rejected.map((r) => [r.name, r.code])).toEqual([
      ['notes.pdf', 'UNSUPPORTED_TYPE'],
      ['noext', 'UNSUPPORTED_TYPE'],
      ['empty.json', 'EMPTY_FILE'],
      ['huge.json', 'TOO_LARGE'],
    ]);
  });

  it('enforces the total size limit across a batch', () => {
    const files = [
      { name: 'a.json', size: 80 * MB },
      { name: 'b.json', size: 80 * MB },
      { name: 'c.json', size: 80 * MB },
    ];
    const { accepted, rejected } = validateFiles(files);
    // 80 + 80 = 160 MB accepted; adding another 80 MB would exceed 200 MB.
    expect(accepted.map((f) => f.name)).toEqual(['a.json', 'b.json']);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ name: 'c.json', code: 'TOO_LARGE' });
  });

  it('rejects files beyond the 24-file batch limit with a clear message', () => {
    const files = Array.from({ length: 26 }, (_, i) => ({ name: `f${i}.txt`, size: 10 }));
    const { accepted, rejected } = validateFiles(files);
    expect(accepted).toHaveLength(24);
    expect(rejected).toHaveLength(2);
    expect(rejected[0]!.code).toBe('TOO_LARGE');
    expect(rejected[0]!.message).toContain('24 files');
  });
});

function parseResult(messages: NormalizedMessage[], overrides: Partial<ParseResult> = {}): ParseResult {
  return {
    format: 'json',
    meta: { guildName: 'The Group Chat', channelId: 'c1', channelName: 'general', channelType: 'server' },
    messages,
    warnings: [],
    stats: { rawMessages: messages.length, skippedMessages: 0 },
    ...overrides,
  };
}

const fileInfo = (name: string, format: ParseResult['format'] = 'json') => ({
  name,
  format,
  sizeBytes: 100,
  rawMessages: 10,
  keptMessages: 10,
});

describe('buildDataset', () => {
  it('dedupes by dedupeKey, sorts chronologically and counts message kinds', () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const msgs = [
      makeMessage({ id: '3', authorName: 'Maya', timestamp: t0 + 3000, content: 'third' }),
      makeMessage({ id: '1', authorName: 'Dev', timestamp: t0 + 1000, content: 'first' }),
      makeMessage({ id: '2', authorName: 'Maya', timestamp: t0 + 2000, content: 'second' }),
      makeMessage({ authorName: 'Server', timestamp: t0 + 4000, type: 'system', content: 'pinned' }),
      makeMessage({ authorName: 'Bot', timestamp: t0 + 5000, type: 'bot', content: 'beep' }),
      makeMessage({ authorName: 'X', timestamp: t0 + 6000, type: 'other', content: '' }),
    ];
    const ds = buildDataset([
      { result: parseResult(msgs.slice(0, 3)), file: fileInfo('a.json') },
      // Duplicate id:3 plus a new message and a system message.
      {
        result: parseResult([
          msgs[0]!,
          makeMessage({ id: '4', authorName: 'Noor', timestamp: t0 + 7000, content: 'fourth' }),
        ]),
        file: fileInfo('b.json'),
      },
      { result: parseResult(msgs.slice(3)), file: fileInfo('c.json') },
    ]);

    expect(ds.messages.map((m) => m.id)).toEqual(['1', '2', '3', 'm4', 'm5', 'm6', '4']);
    expect(ds.stats).toMatchObject({
      userMessages: 4,
      systemMessages: 1,
      botMessages: 1,
      otherMessages: 1,
      duplicatesRemoved: 1,
      participants: 3,
      firstTimestamp: t0 + 1000,
      lastTimestamp: t0 + 7000,
    });
    expect(ds.files.map((f) => f.name)).toEqual(['a.json', 'b.json', 'c.json']);
    expect(ds.demo).toBe(false);
  });

  it('derives conversation title and subtitle for servers, DMs and multiple servers', () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const m = () => [makeMessage({ authorName: 'Maya', timestamp: t0, content: 'hi' })];

    const server = buildDataset([
      {
        result: parseResult(m()),
        file: fileInfo('a.json'),
      },
    ]);
    expect(server.meta.title).toBe('The Group Chat');
    expect(server.meta.subtitle).toBe('#general');

    const dmMessages = [
      makeMessage({
        authorName: 'Maya',
        timestamp: t0,
        content: 'hi',
        channelId: null,
        channelName: null,
        channelType: 'dm',
      }),
    ];
    const dm = buildDataset([
      {
        result: parseResult(dmMessages, {
          meta: { guildName: 'Direct Messages', channelId: null, channelName: null, channelType: 'dm' },
        }),
        file: fileInfo('dm.json'),
      },
    ]);
    expect(dm.meta.title).toBe('Direct Messages');
    expect(dm.meta.subtitle).toBe('1 JSON export');
    expect(dm.meta.channels).toEqual([]);

    const twoGuilds = buildDataset([
      {
        result: parseResult(m(), {
          meta: { guildName: 'Alpha', channelId: '1', channelName: 'one', channelType: 'server' },
        }),
        file: fileInfo('a.json'),
      },
      {
        result: parseResult(m(), {
          format: 'csv',
          meta: { guildName: 'Beta', channelId: '2', channelName: 'two', channelType: 'server' },
        }),
        file: fileInfo('b.csv', 'csv'),
      },
      {
        result: parseResult(m(), {
          format: 'html',
          meta: { guildName: 'Gamma', channelId: '3', channelName: 'three', channelType: 'server' },
        }),
        file: fileInfo('c.html', 'html'),
      },
    ]);
    expect(twoGuilds.meta.title).toBe('Alpha + Beta +1');
    // "general" comes from the channelName carried on the messages themselves.
    expect(twoGuilds.meta.subtitle).toBe('#one · #two · #three · +1 more');
    expect(twoGuilds.meta.formats).toEqual(['json', 'csv', 'html']);
    expect(twoGuilds.meta.channels).toEqual(['one', 'two', 'three', 'general']);
  });

  it('dedupes identical warnings across files', () => {
    const ds = buildDataset([
      { result: parseResult([], { warnings: ['Same warning', 'Only once'] }), file: fileInfo('a.json') },
      { result: parseResult([], { warnings: ['Same warning'] }), file: fileInfo('b.json') },
    ]);
    expect(ds.warnings).toEqual(['Same warning', 'Only once']);
  });
});

describe('listParticipants', () => {
  it('excludes system/bot/other, picks the most-used name and sorts by message count', () => {
    const t0 = utc(2024, 3, 14, 18, 0);
    const messages = [
      makeMessage({ authorId: '1', authorName: 'maya', timestamp: t0, content: 'a' }),
      makeMessage({ authorId: '1', authorName: 'Maya', timestamp: t0 + 1, content: 'b' }),
      makeMessage({ authorId: '1', authorName: 'Maya', timestamp: t0 + 2, content: 'c' }),
      makeMessage({ authorId: '2', authorName: 'dev', timestamp: t0 + 3, content: 'd' }),
      makeMessage({ authorId: '2', authorName: 'dev', timestamp: t0 + 4, content: 'e' }),
      makeMessage({ authorId: '3', authorName: 'Bot', timestamp: t0 + 5, type: 'bot', content: 'f' }),
      makeMessage({ authorName: 'System', timestamp: t0 + 6, type: 'system', content: 'g' }),
    ];
    const list = listParticipants(messages);
    expect(list).toEqual([
      { key: 'id:1', name: 'Maya', messageCount: 3, firstTimestamp: t0 },
      { key: 'id:2', name: 'dev', messageCount: 2, firstTimestamp: t0 + 3 },
    ]);
  });

  it('keys name-only authors by folded name', () => {
    const msgs = [makeMessage({ authorId: null, authorName: '  Noor  ', timestamp: utc(2024, 1, 1), content: 'x' })];
    expect(listParticipants(msgs)[0]!.key).toBe('name:noor');
  });
});

describe('parse result integration', () => {
  it('parses a JSON export and builds a dataset through the real pipeline', () => {
    const text = JSON.stringify({
      guild: { name: 'Test Guild' },
      channel: { id: '1', type: 'GuildTextChat', name: 'general' },
      messages: [
        {
          id: '10',
          type: 'Default',
          timestamp: '2024-03-14T18:00:00Z',
          author: { id: 'a', name: 'Maya', isBot: false },
          content: 'hello world',
        },
      ],
    });
    const parsed = parseJsonExport(text, { fileName: 'test.json' });
    const ds = buildDataset([{ result: parsed, file: fileInfo('test.json') }]);
    expect(ds.meta.title).toBe('Test Guild');
    expect(ds.messages).toHaveLength(1);
    expect(ds.stats.userMessages).toBe(1);
  });
});
