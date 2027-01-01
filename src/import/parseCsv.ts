import { ImportError } from './errors';
import {
  fileNameFromUrl,
  guessAttachmentKind,
  syntheticDedupeKey,
} from './helpers';
import { parseTimestamp } from './parseTimestamp';
import { FILESIZE_LIMITS } from './types';
import type {
  AttachmentMeta,
  ChannelType,
  NormalizedMessage,
  ParsedMeta,
  ParseResult,
  ParserContext,
  ReactionMeta,
} from './types';

/** RFC-4180-style CSV reader. Handles quoted fields, escaped quotes and embedded newlines. */
export function parseCsvRows(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const len = text.length;

  for (let i = 0; i < len; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }
    if (ch === '\r') continue;
    if (ch === '\n') {
      row.push(field);
      field = '';
      fieldStarted = false;
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      continue;
    }
    field += ch;
    fieldStarted = true;
  }
  if (field !== '' || fieldStarted || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

const HEADER_ALIASES: Record<string, string[]> = {
  authorId: ['authorid', 'userid', 'author_id', 'user_id'],
  author: ['author', 'authorname', 'author_name', 'user', 'username', 'name'],
  date: ['date', 'timestamp', 'time', 'datetime', 'dateutc', 'createdat'],
  content: ['content', 'message', 'text', 'messagecontent', 'message_content', 'body'],
  attachments: ['attachments', 'attachment', 'files'],
  reactions: ['reactions', 'reaction'],
  guild: ['guild', 'server', 'servername', 'server_name'],
  channel: ['channel', 'channelname', 'channel_name'],
  messageId: ['messageid', 'message_id', 'id'],
};

function normalizeKey(raw: string): string {
  return raw.trim().replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function mapHeader(header: string[]): Record<string, number> {
  const index = new Map<string, number>();
  header.forEach((cell, i) => index.set(normalizeKey(cell), i));
  const mapped: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    for (const alias of aliases) {
      const found = index.get(alias);
      if (found !== undefined) {
        mapped[field] = found;
        break;
      }
    }
  }
  return mapped;
}

function parseAttachmentsCell(cell: string): AttachmentMeta[] {
  if (!cell.trim()) return [];
  const parts = cell
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: AttachmentMeta[] = [];
  for (const part of parts) {
    // Ignore Discord CDN query debris, keep the readable name.
    const fileName = (/^https?:\/\//i.test(part) ? fileNameFromUrl(part) : part) || 'attachment';
    out.push({ fileName, kind: guessAttachmentKind(fileName), sizeBytes: null });
  }
  return out;
}

/** DCE CSV reactions: "👍 (2), party_blob (1)". */
export function parseReactionsCell(cell: string): ReactionMeta[] {
  if (!cell.trim()) return [];
  const out: ReactionMeta[] = [];
  for (const part of cell.split(',')) {
    const item = part.trim();
    if (!item) continue;
    const m = /^(.*?)\s*\((\d+)\)\s*$/.exec(item);
    const rawEmoji = (m ? m[1]! : item).trim();
    const count = m ? Math.max(1, Number(m[2])) : 1;
    if (!rawEmoji) continue;
    const wrapped = /^:([A-Za-z0-9_~]+):$/.exec(rawEmoji);
    if (wrapped) {
      out.push({ emoji: `:${wrapped[1]}:`, count, isCustom: true });
      continue;
    }
    const isUnicodeEmoji = /\p{Extended_Pictographic}/u.test(rawEmoji);
    if (isUnicodeEmoji) {
      out.push({ emoji: rawEmoji, count, isCustom: false });
    } else if (/^[A-Za-z0-9_~-]+$/.test(rawEmoji)) {
      // Custom emoji names are exported without colons.
      out.push({ emoji: `:${rawEmoji}:`, count, isCustom: true });
    } else {
      out.push({ emoji: rawEmoji, count, isCustom: false });
    }
  }
  return out;
}

function inferChannelType(guildName: string | null, channelName: string | null): ChannelType {
  if (channelName && channelName.trim().startsWith('#')) return 'server';
  if (guildName && /^direct messages?$/i.test(guildName.trim())) return 'dm';
  if (guildName) return 'server';
  return 'unknown';
}

export function parseCsvExport(text: string, ctx: ParserContext): ParseResult {
  if (!text.trim()) {
    throw new ImportError('EMPTY_FILE', 'This CSV file is empty.', { fileName: ctx.fileName });
  }

  // Pick the delimiter from the header line.
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  let delimiter = ',';
  if (!firstLine.includes(',') && firstLine.includes('\t')) delimiter = '\t';
  else if (!firstLine.includes(',') && firstLine.includes(';')) delimiter = ';';

  const rows = parseCsvRows(text.replace(/^\uFEFF/, ''), delimiter);
  if (rows.length < 2) {
    throw new ImportError('INVALID_CSV', 'This CSV file doesn’t have a header row followed by messages.', {
      fileName: ctx.fileName,
      hint: 'Use a CSV exported by DiscordChatExporter, or export as JSON for the most reliable import.',
    });
  }

  const header = rows[0]!;
  const cols = mapHeader(header);
  const missing: string[] = [];
  if (cols.author === undefined) missing.push('Author');
  if (cols.date === undefined) missing.push('Date');
  if (cols.content === undefined) missing.push('Content');
  if (missing.length > 0) {
    throw new ImportError(
      'INVALID_CSV',
      `This CSV is missing the expected column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`,
      {
        fileName: ctx.fileName,
        hint: 'Expected headers look like: AuthorID, Author, Date, Content, Attachments, Reactions. Export from DiscordChatExporter to be sure.',
      },
    );
  }

  const cell = (row: string[], key: string): string => {
    const idx = cols[key];
    if (idx === undefined) return '';
    const value = row[idx];
    return typeof value === 'string' ? value : '';
  };

  let guildName: string | null = null;
  let channelName: string | null = null;

  const dataRows = rows.slice(1);
  if (dataRows.length > FILESIZE_LIMITS.maxMessages) {
    throw new ImportError(
      'TOO_MANY_MESSAGES',
      `This CSV contains ${dataRows.length.toLocaleString('en-US')} rows, above the current limit of ${FILESIZE_LIMITS.maxMessages.toLocaleString('en-US')} messages.`,
      { fileName: ctx.fileName, hint: 'Export a narrower date range or split the file.' },
    );
  }

  const messages: NormalizedMessage[] = [];
  const fingerprintOccurrences = new Map<string, number>();
  let skipped = 0;
  let skippedNoTimestamp = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i]!;
    if (row.every((c) => !c.trim())) continue;
    if (i % 2000 === 0) ctx.onProgress?.(0.05 + 0.9 * (i / Math.max(1, dataRows.length)));

    const guildCell = cell(row, 'guild').trim();
    const channelCell = cell(row, 'channel').trim();
    if (!guildName && guildCell) guildName = guildCell;
    if (!channelName && channelCell) channelName = channelCell;

    const timestamp = parseTimestamp(cell(row, 'date').trim());
    const authorName = cell(row, 'author').trim();
    if (timestamp === null || !authorName) {
      skipped += 1;
      if (timestamp === null) skippedNoTimestamp += 1;
      continue;
    }

    const rawContent = cell(row, 'content');
    const content = rawContent.replace(/\r\n?/g, '\n').trim();
    const attachments = parseAttachmentsCell(cell(row, 'attachments'));
    const reactions = parseReactionsCell(cell(row, 'reactions'));
    const authorIdRaw = cell(row, 'authorId').trim();
    const authorId = authorIdRaw || null;
    const idRaw = cell(row, 'messageId').trim();
    const id = idRaw || null;

    const base = syntheticDedupeKey({
      channel: channelCell || channelName,
      authorId,
      authorName,
      timestamp,
      content,
      attachmentNames: attachments.map((a) => a.fileName),
    });
    const seen = fingerprintOccurrences.get(base) ?? 0;
    fingerprintOccurrences.set(base, seen + 1);
    const dedupeKey = id ? `id:${id}` : seen === 0 ? base : `${base}#${seen}`;

    messages.push({
      id,
      authorId,
      authorName,
      timestamp,
      content,
      attachments,
      stickers: [],
      reactions,
      replyToId: null,
      edited: false,
      type: content || attachments.length > 0 ? 'default' : 'other',
      channelId: null,
      channelName: channelCell || channelName,
      channelType: inferChannelType(guildCell || guildName, channelCell || channelName),
      mentionCount: 0,
      embedsCount: 0,
      sourceFile: ctx.fileName,
      sourceFormat: 'csv',
      dedupeKey,
      syntheticId: !id,
      callDurationMs: null,
    });
  }

  if (guildName && !channelName) {
    const anyChannel = messages.find((m) => m.channelName)?.channelName ?? null;
    channelName = anyChannel;
  }

  const meta: ParsedMeta = {
    guildName,
    channelId: null,
    channelName,
    channelType: inferChannelType(guildName, channelName),
  };

  if (messages.length === 0) {
    if (skippedNoTimestamp > 0) {
      throw new ImportError('UNPARSABLE_TIMESTAMPS', 'None of the rows had a timestamp that could be read.', {
        fileName: ctx.fileName,
        hint: 'CSV dates depend on the export language. Export as JSON from DiscordChatExporter instead.',
      });
    }
    throw new ImportError('NO_MESSAGES', 'This CSV has headers but no readable message rows.', {
      fileName: ctx.fileName,
      hint: 'Make sure the export finished and contains messages.',
    });
  }

  const warnings: string[] = [];
  if (skippedNoTimestamp > 0) {
    warnings.push(
      `${skippedNoTimestamp} ${skippedNoTimestamp === 1 ? 'row' : 'rows'} had an unreadable date and ${skippedNoTimestamp === 1 ? 'was' : 'were'} skipped.`,
    );
  }
  if (skipped - skippedNoTimestamp > 0) {
    warnings.push(`${skipped - skippedNoTimestamp} ${skipped === 1 ? 'row was' : 'rows were'} skipped because the author was missing.`);
  }
  warnings.push(
    'CSV exports don’t include replies, edits or bot/system flags — a few system events may be counted as regular messages. Without explicit AuthorID columns, participants are matched by name.',
  );

  ctx.onProgress?.(1);

  return {
    format: 'csv',
    meta,
    messages,
    warnings,
    stats: { rawMessages: dataRows.length, skippedMessages: skipped },
  };
}
