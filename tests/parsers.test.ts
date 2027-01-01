import { describe, expect, it } from 'vitest';
import { ImportError } from '../src/import/errors';
import { parseJsonExport } from '../src/import/parseJson';
import { parseHtmlExport } from '../src/import/parseHtml';
import { parseTxtExport } from '../src/import/parseTxt';
import { parseCsvExport, parseCsvRows, parseReactionsCell } from '../src/import/parseCsv';
import { detectFormat, parseExportText } from '../src/import/detectFormat';

const ctx = (fileName: string) => ({ fileName });

function expectCode(fn: () => unknown, code: string): ImportError {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ImportError);
  expect((caught as ImportError).code).toBe(code);
  return caught as ImportError;
}

const JSON_EXPORT = {
  guild: { name: 'The Group Chat' },
  channel: { id: '300', type: 'GuildTextChat', name: 'main-character-energy' },
  messages: [
    {
      id: '1',
      type: 'Default',
      timestamp: '2024-03-14T18:40:00.000Z',
      timestampEdited: null,
      author: { id: '101', name: 'maya', nickname: 'Maya', isBot: false },
      content: 'okay who is around tonight?',
      attachments: [],
      stickers: [],
      reactions: [{ emoji: { id: null, name: '👀' }, count: 5 }],
      reference: null,
      mentions: [],
      embeds: [],
    },
    {
      id: '2',
      type: 'Reply',
      timestamp: '2024-03-14T18:42:00.000Z',
      timestampEdited: '2024-03-14T18:43:00.000Z',
      author: { id: '102', name: 'dev', nickname: '', isBot: false },
      content: 'bro I am already here <@101>',
      attachments: [
        { fileName: 'receipt.png', url: 'https://cdn.discordapp.com/x', fileSizeBytes: 2048 },
        { fileName: 'notes.pdf', url: 'https://cdn.discordapp.com/y', fileSizeBytes: null },
      ],
      stickers: [{ name: 'party_blob' }],
      reactions: [
        { emoji: { id: '555', name: 'party_blob' }, count: 2 },
        { emoji: { id: null, name: '💀' }, count: 1 },
      ],
      reference: { messageId: '1' },
      mentions: [{ id: '101' }],
      embeds: [{ title: 'x' }],
    },
    {
      id: '3',
      type: 'ChannelPinnedMessage',
      timestamp: '2024-03-14T18:45:00.000Z',
      author: { id: '101', name: 'maya', isBot: false },
      content: 'pinned a message',
    },
    {
      id: '4',
      type: 'Default',
      timestamp: '2024-03-14T18:46:00.000Z',
      author: { id: '900', name: 'Server Sentinel', isBot: true },
      content: 'beep boop',
    },
    {
      // no id → synthetic fingerprint
      type: 'Default',
      timestamp: '2024-03-14T18:47:00.000Z',
      author: { name: 'noor' },
      content: 'no notes',
    },
    {
      // unreadable timestamp → skipped
      id: '6',
      timestamp: 'not a date',
      author: { id: '101', name: 'maya' },
      content: 'ghost',
    },
  ],
};

describe('parseJsonExport', () => {
  it('normalises messages, flags and metadata', () => {
    const res = parseJsonExport(JSON.stringify(JSON_EXPORT), ctx('main.json'));
    expect(res.format).toBe('json');
    expect(res.meta).toEqual({
      guildName: 'The Group Chat',
      channelId: '300',
      channelName: 'main-character-energy',
      channelType: 'server',
    });
    expect(res.messages).toHaveLength(5);
    expect(res.stats).toEqual({ rawMessages: 6, skippedMessages: 1 });

    const [m1, m2, m3, m4, m5] = res.messages;
    expect(m1!.type).toBe('default');
    expect(m1!.authorName).toBe('Maya');
    expect(m1!.reactions).toEqual([{ emoji: '👀', count: 5, isCustom: false }]);
    expect(m1!.dedupeKey).toBe('id:1');

    expect(m2!.type).toBe('reply');
    expect(m2!.replyToId).toBe('1');
    expect(m2!.edited).toBe(true);
    expect(m2!.authorName).toBe('dev');
    expect(m2!.mentionCount).toBe(1);
    expect(m2!.attachments).toEqual([
      { fileName: 'receipt.png', kind: 'image', sizeBytes: 2048 },
      { fileName: 'notes.pdf', kind: 'file', sizeBytes: null },
    ]);
    expect(m2!.stickers).toEqual(['party_blob']);
    expect(m2!.reactions).toEqual([
      { emoji: ':party_blob:', count: 2, isCustom: true },
      { emoji: '💀', count: 1, isCustom: false },
    ]);
    expect(m2!.embedsCount).toBe(1);

    expect(m3!.type).toBe('system');
    expect(m4!.type).toBe('bot');
    expect(m5!.id).toBeNull();
    expect(m5!.syntheticId).toBe(true);
    expect(m5!.dedupeKey).toMatch(/^syn:/);
    expect(res.warnings.some((w) => /no usable timestamp/.test(w))).toBe(true);
    expect(res.warnings.some((w) => /no message ID/.test(w))).toBe(true);
  });

  it('gives repeated identical id-less messages distinct dedupe keys', () => {
    const msg = {
      type: 'Default',
      timestamp: '2024-03-14T18:47:00.000Z',
      author: { name: 'noor' },
      content: 'same',
    };
    const res = parseJsonExport(JSON.stringify({ messages: [msg, msg] }), ctx('dup.json'));
    expect(res.messages).toHaveLength(2);
    expect(res.messages[0]!.dedupeKey).not.toBe(res.messages[1]!.dedupeKey);
  });

  it('reports clear errors for bad files', () => {
    expectCode(() => parseJsonExport('  ', ctx('a.json')), 'EMPTY_FILE');
    expectCode(() => parseJsonExport('{not json', ctx('a.json')), 'INVALID_JSON');
    expectCode(() => parseJsonExport('{"hello": true}', ctx('a.json')), 'NOT_A_CHAT_EXPORT');
    expectCode(() => parseJsonExport('{"messages": []}', ctx('a.json')), 'NO_MESSAGES');
    expectCode(
      () =>
        parseJsonExport(
          JSON.stringify({ messages: [{ timestamp: 'nah', author: { name: 'a' }, content: 'x' }] }),
          ctx('a.json'),
        ),
      'UNPARSABLE_TIMESTAMPS',
    );
  });
});

const HTML_EXPORT = `<!DOCTYPE html>
<html><body>
<div class="preamble">
  <div class="preamble__entry">The Group Chat</div>
  <div class="preamble__entry">#main-character-energy</div>
  <div class="preamble__entry preamble__entry--small">Exported</div>
</div>
<div class="chatlog">
  <div class="chatlog__message-group">
    <div class="chatlog__message-container" data-message-id="1001">
      <div class="chatlog__content">
        <span class="chatlog__timestamp" data-timestamp="2024-03-14T18:40:00.000Z">14-Mar-24 6:40 PM</span>
        <span class="chatlog__author" data-user-id="101" title="maya#0">Maya</span>
        <span class="chatlog__content chatlog__markdown">
          <span class="chatlog__markdown-preserve">okay who is around tonight? <a href="https://example.com/plan">the plan</a></span>
        </span>
      </div>
      <div class="chatlog__reactions">
        <div class="chatlog__reaction" title="👀"><span class="chatlog__reaction-count">5</span></div>
      </div>
    </div>
  </div>
  <div class="chatlog__message-group">
    <div class="chatlog__message-container" data-message-id="1002">
      <div class="chatlog__content">
        <span class="chatlog__timestamp" data-timestamp="2024-03-14T18:42:00.000Z">14-Mar-24 6:42 PM</span>
        <span class="chatlog__author" data-user-id="102" title="dev#0">dev</span>
        <span class="chatlog__content chatlog__markdown">beep <strong>boop</strong></span>
      </div>
    </div>
    <div class="chatlog__message-container" data-message-id="1003">
      <div class="chatlog__reply">
        <a href="#chatlog__message-container-1001">replying to Maya</a>
      </div>
      <div class="chatlog__content">
        <span class="chatlog__short-timestamp" title="14-Mar-24 6:44 PM">6:44 PM</span>
        <span class="chatlog__content chatlog__markdown">
          <span class="chatlog__markdown-preserve">first line<br>second line</span>
        </span>
        <span class="chatlog__edited-timestamp" title="edited">(edited)</span>
      </div>
      <div class="chatlog__attachment">
        <a href="https://cdn.discordapp.com/attachments/1/2/cat.png"><img title="Image: cat.png (1.2 MB)" alt="cat.png"></a>
      </div>
    </div>
  </div>
  <div class="chatlog__message-group">
    <div class="chatlog__message-container" data-message-id="1005">
      <div class="chatlog__content">
        <span class="chatlog__timestamp" data-timestamp="2024-03-14T18:48:00.000Z">14-Mar-24 6:48 PM</span>
        <span class="chatlog__author" data-user-id="900" title="Server Sentinel#0">Server Sentinel</span>
        <span class="chatlog__author-tag">BOT</span>
        <span class="chatlog__content chatlog__markdown">beep boop</span>
      </div>
    </div>
  </div>
  <div class="chatlog__message-group">
    <div class="chatlog__message-container" id="chatlog__message-container-1004">
      <div class="chatlog__content">
        <div class="chatlog__system-notification-author" data-user-id="101">Maya</div>
        <div class="chatlog__system-notification-content">pinned a message</div>
        <span class="chatlog__system-notification-timestamp" data-timestamp="2024-03-14T18:50:00.000Z">6:50 PM</span>
      </div>
    </div>
  </div>
  <script>window.alert('never runs')</script>
</div>
</body></html>`;

describe('parseHtmlExport', () => {
  it('reads preamble, grouped authors, bot tag, reply, attachment and system notices', () => {
    const res = parseHtmlExport(HTML_EXPORT, ctx('main.html'));
    expect(res.meta.guildName).toBe('The Group Chat');
    expect(res.meta.channelName).toBe('#main-character-energy');
    expect(res.meta.channelType).toBe('server');

    const byId = new Map(res.messages.map((m) => [m.id, m]));
    expect(res.messages).toHaveLength(5);

    const m1 = byId.get('1001')!;
    expect(m1.type).toBe('default');
    expect(m1.authorName).toBe('Maya');
    expect(m1.authorId).toBe('101');
    expect(m1.content).toBe('okay who is around tonight? [the plan](https://example.com/plan)');
    expect(m1.reactions).toEqual([{ emoji: '👀', count: 5, isCustom: false }]);

    const m2 = byId.get('1002')!;
    expect(m2.type).toBe('default');
    expect(m2.authorName).toBe('dev');
    expect(m2.content).toBe('beep boop');

    const bot = byId.get('1005')!;
    expect(bot.type).toBe('bot');
    expect(bot.authorName).toBe('Server Sentinel');

    const m3 = byId.get('1003')!;
    // Author is inherited from 1002 inside the same group; the first timestamp in the container wins.
    expect(m3.type).toBe('reply');
    expect(m3.authorName).toBe('dev');
    expect(m3.replyToId).toBe('1001');
    expect(m3.edited).toBe(true);
    // The reply preview is excluded from the body; <br> becomes a newline; the "(edited)" marker is dropped.
    expect(m3.content).toBe('first line\nsecond line');
    expect(m3.timestamp).toBe(Date.UTC(2024, 2, 14, 18, 44, 0));
    expect(m3.attachments).toEqual([{ fileName: 'cat.png', kind: 'image', sizeBytes: 1258291 }]);

    const m4 = byId.get('1004')!;
    expect(m4.type).toBe('system');
    expect(m4.authorName).toBe('Maya');
    expect(m4.content).toBe('pinned a message');
    expect(m4.timestamp).toBe(Date.UTC(2024, 2, 14, 18, 50, 0));
  });

  it('never executes or preserves script content', () => {
    const res = parseHtmlExport(HTML_EXPORT, ctx('main.html'));
    for (const m of res.messages) {
      expect(m.content).not.toContain('alert');
      expect(m.content).not.toContain('<script');
    }
  });

  it('reports errors for non-exports', () => {
    expectCode(() => parseHtmlExport('', ctx('a.html')), 'EMPTY_FILE');
    expectCode(() => parseHtmlExport('just words', ctx('a.html')), 'INVALID_HTML');
    expectCode(() => parseHtmlExport('<html><body><p>Hi</p></body></html>', ctx('a.html')), 'NOT_A_CHAT_EXPORT');
  });
});

const TXT_EXPORT = `==============================
Guild: The Group Chat
Channel: #main-character-energy
Topic: nothing productive
==============================

[14-Mar-24 6:40 PM] Maya
okay who is around tonight?
{Reactions}
👀 (5)

[14-Mar-24 6:42 PM] dev
[the plan](https://example.com/plan)
second line
{Attachments}
cat.png
{Reactions}
:party_blob: (2) 💀 (1)

[14-Mar-24 6:50 PM] Noor
no notes

==============================
Exported 3 message(s)
==============================`;

describe('parseTxtExport', () => {
  it('reads preamble, multi-line bodies and trailing sections', () => {
    const res = parseTxtExport(TXT_EXPORT, ctx('main.txt'));
    expect(res.meta.guildName).toBe('The Group Chat');
    expect(res.meta.channelName).toBe('#main-character-energy');
    expect(res.meta.channelType).toBe('server');
    expect(res.messages).toHaveLength(3);
    expect(res.messages[0]!.authorName).toBe('Maya');
    expect(res.messages[0]!.content).toBe('okay who is around tonight?');
    expect(res.messages[0]!.reactions).toEqual([{ emoji: '👀', count: 5, isCustom: false }]);
    expect(res.messages[0]!.timestamp).toBe(Date.UTC(2024, 2, 14, 18, 40, 0));

    const m2 = res.messages[1]!;
    expect(m2.authorName).toBe('dev');
    expect(m2.content).toBe('[the plan](https://example.com/plan)\nsecond line');
    expect(m2.attachments).toEqual([{ fileName: 'cat.png', kind: 'image', sizeBytes: null }]);
    expect(m2.reactions).toEqual([
      { emoji: ':party_blob:', count: 2, isCustom: true },
      { emoji: '💀', count: 1, isCustom: false },
    ]);
    expect(m2.syntheticId).toBe(true);
    expect(m2.dedupeKey).toMatch(/^syn:/);
    expect(res.messages[2]!.content).toBe('no notes');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('reads the legacy inline "Author: message" layout', () => {
    const legacy = `[14-Mar-24 6:40 PM] Maya: hello: there\n[14-Mar-24 6:41 PM] dev: hi`;
    const res = parseTxtExport(legacy, ctx('legacy.txt'));
    expect(res.messages).toHaveLength(2);
    expect(res.messages[0]!.authorName).toBe('Maya');
    expect(res.messages[0]!.content).toBe('hello: there');
    expect(res.warnings.some((w) => /legacy/.test(w))).toBe(true);
  });

  it('reports errors for non-exports', () => {
    expectCode(() => parseTxtExport('', ctx('a.txt')), 'EMPTY_FILE');
    expectCode(() => parseTxtExport('hello there\nno headers', ctx('a.txt')), 'NOT_A_CHAT_EXPORT');
    expectCode(() => parseTxtExport('[not a date] Maya\nhello', ctx('a.txt')), 'UNPARSABLE_TIMESTAMPS');
  });
});

describe('parseCsvExport', () => {
  it('parses RFC-4180 style rows including quoted commas, quotes and newlines', () => {
    const rows = parseCsvRows('a,b\r\n"x, y","he said ""hi"""\r\n"multi\nline",z\r\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
      ['multi\nline', 'z'],
    ]);
  });

  it('reads reaction cells in DiscordChatExporter format', () => {
    expect(parseReactionsCell('👍 (2), party_blob (1), :wave: (3), x (0)')).toEqual([
      { emoji: '👍', count: 2, isCustom: false },
      { emoji: ':party_blob:', count: 1, isCustom: true },
      { emoji: ':wave:', count: 3, isCustom: true },
      { emoji: ':x:', count: 1, isCustom: true },
    ]);
  });

  const CSV = [
    'Guild,Channel,AuthorID,Author,Date,Content,Attachments,Reactions,MessageID',
    'The Group Chat,#main-character-energy,101,Maya,14-Mar-24 6:40 PM,"okay who is around tonight?",,👀 (5),1001',
    'The Group Chat,#main-character-energy,102,dev,14-Mar-24 6:42 PM,"bro, I am already here",cat.png,"party_blob (2), 💀 (1)",1002',
    'The Group Chat,#main-character-energy,103,Noor,not a date,ghost,,,1003',
    'The Group Chat,#main-character-energy,104,Sam,14-Mar-24 6:45 PM,"multi\nline",,,1004',
  ].join('\n');

  it('normalises rows, guild/channel metadata, attachments and reactions', () => {
    const res = parseCsvExport(CSV, ctx('main.csv'));
    expect(res.meta.guildName).toBe('The Group Chat');
    expect(res.meta.channelName).toBe('#main-character-energy');
    expect(res.meta.channelType).toBe('server');
    expect(res.messages).toHaveLength(3);
    expect(res.stats).toEqual({ rawMessages: 4, skippedMessages: 1 });
    const [m1, m2, m3] = res.messages;
    expect(m1!.id).toBe('1001');
    expect(m1!.authorId).toBe('101');
    expect(m1!.content).toBe('okay who is around tonight?');
    expect(m1!.reactions).toEqual([{ emoji: '👀', count: 5, isCustom: false }]);
    expect(m2!.content).toBe('bro, I am already here');
    expect(m2!.attachments).toEqual([{ fileName: 'cat.png', kind: 'image', sizeBytes: null }]);
    expect(m2!.reactions).toEqual([
      { emoji: ':party_blob:', count: 2, isCustom: true },
      { emoji: '💀', count: 1, isCustom: false },
    ]);
    expect(m3!.content).toBe('multi\nline');
    expect(res.warnings.some((w) => /unreadable date/.test(w))).toBe(true);
  });

  it('supports alternate header names and semicolon delimiters', () => {
    const alt = 'Timestamp;Username;Message\n2024-03-14 18:40;Maya;hello\n';
    const res = parseCsvExport(alt, ctx('alt.csv'));
    expect(res.messages).toHaveLength(1);
    expect(res.messages[0]!.authorName).toBe('Maya');
    expect(res.messages[0]!.content).toBe('hello');
    expect(res.messages[0]!.syntheticId).toBe(true);
  });

  it('reports missing columns and empty files', () => {
    expectCode(() => parseCsvExport('', ctx('a.csv')), 'EMPTY_FILE');
    expectCode(() => parseCsvExport('Author,Date\nMaya,2024-03-14', ctx('a.csv')), 'INVALID_CSV');
    expectCode(() => parseCsvExport('Author,Date,Content\nMaya,bad,hi', ctx('a.csv')), 'UNPARSABLE_TIMESTAMPS');
    expectCode(() => parseCsvExport('Author,Date,Content\n', ctx('a.csv')), 'INVALID_CSV');
  });
});

describe('detectFormat / parseExportText', () => {
  it('detects formats by extension and by content', () => {
    expect(detectFormat('chat.JSON')).toBe('json');
    expect(detectFormat('chat.htm')).toBe('html');
    expect(detectFormat('chat.txt')).toBe('txt');
    expect(detectFormat('chat.csv')).toBe('csv');
    expect(detectFormat('chat.jsonl', '{"messages":[]}')).toBeNull();
    expect(detectFormat('export', '{"messages": []}')).toBe('json');
    expect(detectFormat('export', '<!DOCTYPE html><html></html>')).toBe('html');
    expect(detectFormat('export', 'Guild: x')).toBe('csv');
    expect(detectFormat('export', 'random text')).toBeNull();
  });

  it('dispatches to the right parser', () => {
    const res = parseExportText('main.json', JSON.stringify(JSON_EXPORT), 'json');
    expect(res.format).toBe('json');
    expect(res.messages).toHaveLength(5);
  });
});
