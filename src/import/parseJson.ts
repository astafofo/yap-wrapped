import { ImportError } from './errors';
import {
  cleanString,
  fileNameFromUrl,
  guessAttachmentKind,
  parseReactionList,
  resolveChannelType,
  syntheticDedupeKey,
} from './helpers';
import { parseTimestamp } from './parseTimestamp';
import { FILESIZE_LIMITS } from './types';
import type {
  AttachmentMeta,
  ChannelType,
  NormalizedMessage,
  NormalizedMessageType,
  ParsedMeta,
  ParseResult,
  ParserContext,
} from './types';
import { countMentions } from '../lib/text';

const SYSTEM_KINDS = new Set([
  'channelpinnedmessage',
  'recipientadd',
  'recipientremove',
  'channelnamechange',
  'channeliconchange',
  'threadcreated',
  'guildmemberjoin',
  'pollresult',
  'channelstart',
  'threadstartermessage',
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseTimestampValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Heuristic for epoch seconds vs milliseconds (Discord snowflakes are not timestamps).
    if (value > 1e11) return Math.round(value);
    if (value > 1e8) return Math.round(value * 1000);
    return null;
  }
  if (typeof value === 'string') return parseTimestamp(value);
  return null;
}

const CALL_MIN_MS = 1_000;
const CALL_MAX_MS = 24 * 60 * 60 * 1000;

/** Duration of a DiscordChatExporter `Call` message from its `callEndedAt` field, if sane. */
export function callDurationFromJson(timestamp: number, callEndedAt: unknown): number | null {
  const end = parseTimestampValue(callEndedAt);
  if (end === null) return null;
  const duration = end - timestamp;
  if (!Number.isFinite(duration) || duration < CALL_MIN_MS || duration > CALL_MAX_MS) return null;
  return Math.round(duration);
}

function mapKind(rawKind: unknown, hasReply: boolean, hasContent: boolean): NormalizedMessageType | 'call' | 'system' {
  if (typeof rawKind === 'string') {
    const key = rawKind.trim().toLowerCase();
    if (key === 'default') return hasReply ? 'reply' : 'default';
    if (key === 'reply') return 'reply';
    if (key === 'call') return 'call';
    if (SYSTEM_KINDS.has(key)) return 'system';
    if (!key) return hasReply ? 'reply' : hasContent ? 'default' : 'other';
    // Unknown kinds: keep readable content, skip empty events.
    return hasContent ? 'default' : 'other';
  }
  if (rawKind === undefined || rawKind === null) return hasReply ? 'reply' : hasContent ? 'default' : 'other';
  return hasContent ? 'default' : 'other';
}

function parseAttachments(raw: unknown): AttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: AttachmentMeta[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const fileName =
      cleanString(rec.fileName) ?? fileNameFromUrl(cleanString(rec.url)) ?? 'attachment';
    const size = typeof rec.fileSizeBytes === 'number' && Number.isFinite(rec.fileSizeBytes) && rec.fileSizeBytes >= 0
      ? Math.round(rec.fileSizeBytes)
      : null;
    out.push({ fileName, kind: guessAttachmentKind(fileName), sizeBytes: size });
  }
  return out;
}

export function parseJsonExport(text: string, ctx: ParserContext): ParseResult {
  if (!text.trim()) {
    throw new ImportError('EMPTY_FILE', 'This JSON file is empty.', { fileName: ctx.fileName });
  }

  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new ImportError('INVALID_JSON', 'This file isn’t valid JSON, so it can’t be read.', {
      fileName: ctx.fileName,
      hint: 'If the export was interrupted while downloading, export it again from DiscordChatExporter.',
    });
  }

  const rootObj = asRecord(root);
  if (!rootObj || !Array.isArray(rootObj.messages)) {
    throw new ImportError(
      'NOT_A_CHAT_EXPORT',
      'This JSON file doesn’t look like a DiscordChatExporter export (no “messages” list).',
      {
        fileName: ctx.fileName,
        hint: 'In DiscordChatExporter, choose JSON as the export format. Other JSON files — including Discord API responses — aren’t supported.',
      },
    );
  }

  const rawMessages = rootObj.messages as unknown[];
  if (rawMessages.length > FILESIZE_LIMITS.maxMessages) {
    throw new ImportError(
      'TOO_MANY_MESSAGES',
      `This export contains ${rawMessages.length.toLocaleString('en-US')} messages, which is above the current limit of ${FILESIZE_LIMITS.maxMessages.toLocaleString('en-US')}.`,
      {
        fileName: ctx.fileName,
        hint: 'Export a narrower date range, or split the export into multiple files and import them together.',
      },
    );
  }

  const guild = asRecord(rootObj.guild);
  const channel = asRecord(rootObj.channel);
  const channelType: ChannelType = resolveChannelType(channel?.type);
  const channelId = channel ? cleanString(channel.id) ?? (typeof channel.id === 'number' ? String(channel.id) : null) : null;
  let channelName = channel ? cleanString(channel.name) : null;
  const guildName = guild ? cleanString(guild.name) : null;

  // Direct message exports often carry a generic channel name; keep it honest.
  if (channelType === 'dm' && !channelName) channelName = null;

  const meta: ParsedMeta = {
    guildName: guildName ?? null,
    channelId,
    channelName,
    channelType,
  };

  const messages: NormalizedMessage[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let skippedNoTimestamp = 0;
  let synthetic = 0;
  const fingerprintOccurrences = new Map<string, number>();
  const total = rawMessages.length;
  const progressEvery = Math.max(250, Math.floor(total / 20));

  for (let i = 0; i < total; i += 1) {
    if (total >= 5000 && i % progressEvery === 0) {
      ctx.onProgress?.(0.15 + 0.85 * (i / total));
    }
    const rec = asRecord(rawMessages[i]);
    if (!rec) {
      skipped += 1;
      continue;
    }

    const timestamp = parseTimestampValue(rec.timestamp);
    if (timestamp === null) {
      skipped += 1;
      skippedNoTimestamp += 1;
      continue;
    }

    const author = asRecord(rec.author) ?? {};
    const authorIdRaw = author.id;
    const authorId =
      typeof authorIdRaw === 'string' && authorIdRaw.trim()
        ? authorIdRaw.trim()
        : typeof authorIdRaw === 'number'
          ? String(authorIdRaw)
          : null;
    const authorName =
      cleanString(author.nickname) ?? cleanString(author.name) ?? cleanString(author.username) ?? 'Unknown user';

    const contentRaw = typeof rec.content === 'string' ? rec.content : '';
    const content = contentRaw.replace(/\r\n?/g, '\n');
    const attachments = parseAttachments(rec.attachments);
    const stickers = Array.isArray(rec.stickers)
      ? rec.stickers
          .map((s) => {
            const so = asRecord(s);
            return so ? cleanString(so.name) ?? 'sticker' : null;
          })
          .filter((s): s is string => Boolean(s))
      : [];
    const reactions = parseReactionList(rec.reactions);
    const reference = asRecord(rec.reference);
    const replyToId = reference
      ? cleanString(reference.messageId) ??
        (typeof reference.messageId === 'number' ? String(reference.messageId) : null)
      : null;

    const mappedKind = mapKind(rec.type, Boolean(replyToId), content.trim().length > 0);
    let type: NormalizedMessageType;
    if (mappedKind === 'system') type = 'system';
    else if (mappedKind === 'call') type = 'call';
    else if (author.isBot === true) type = 'bot';
    else type = mappedKind;
    const callDurationMs = type === 'call' ? callDurationFromJson(timestamp, rec.callEndedAt) : null;

    const idRaw = rec.id;
    const id =
      typeof idRaw === 'string' && idRaw.trim()
        ? idRaw.trim()
        : typeof idRaw === 'number'
          ? String(idRaw)
          : null;

    const mentionsArr = Array.isArray(rec.mentions) ? rec.mentions : null;
    const mentionCount = countMentions(content) || (mentionsArr ? mentionsArr.length : 0);

    let dedupeKey: string;
    let syntheticId: boolean;
    if (id) {
      dedupeKey = `id:${id}`;
      syntheticId = false;
    } else {
      syntheticId = true;
      synthetic += 1;
      const base = syntheticDedupeKey({
        channel: channelId ?? channelName,
        authorId,
        authorName,
        timestamp,
        content,
        attachmentNames: attachments.map((a) => a.fileName),
      });
      const seen = fingerprintOccurrences.get(base) ?? 0;
      fingerprintOccurrences.set(base, seen + 1);
      dedupeKey = seen === 0 ? base : `${base}#${seen}`;
    }

    messages.push({
      id,
      authorId,
      authorName,
      timestamp,
      content,
      attachments,
      stickers,
      reactions,
      replyToId,
      edited: Boolean(rec.timestampEdited),
      type,
      channelId,
      channelName,
      channelType,
      mentionCount,
      embedsCount: Array.isArray(rec.embeds) ? rec.embeds.length : 0,
      sourceFile: ctx.fileName,
      sourceFormat: 'json',
      dedupeKey,
      syntheticId,
      callDurationMs,
    });
  }

  if (messages.length === 0) {
    if (skippedNoTimestamp > 0) {
      throw new ImportError('UNPARSABLE_TIMESTAMPS', 'None of the messages had a timestamp that could be read.', {
        fileName: ctx.fileName,
        hint: 'Export again as JSON with DiscordChatExporter.',
      });
    }
    throw new ImportError('NO_MESSAGES', 'This export doesn’t contain any messages.', {
      fileName: ctx.fileName,
      hint: 'Pick a channel or DM that has message history, or widen the export date range.',
    });
  }

  if (skippedNoTimestamp > 0) {
    const noun = skippedNoTimestamp === 1 ? 'message' : 'messages';
    warnings.push(`${skippedNoTimestamp} ${noun} had no usable timestamp and ${skippedNoTimestamp === 1 ? 'was' : 'were'} skipped.`);
  }
  if (skipped - skippedNoTimestamp > 0) {
    warnings.push(`${skipped - skippedNoTimestamp} malformed message entries were skipped.`);
  }
  if (synthetic > 0) {
    warnings.push(
      `${synthetic} ${synthetic === 1 ? 'message' : 'messages'} had no message ID; a content fingerprint is used to spot duplicates.`,
    );
  }

  ctx.onProgress?.(1);

  return {
    format: 'json',
    meta,
    messages,
    warnings,
    stats: { rawMessages: total, skippedMessages: skipped },
  };
}
