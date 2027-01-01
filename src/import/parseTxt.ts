import { ImportError } from './errors';
import { fileNameFromUrl, guessAttachmentKind, syntheticDedupeKey } from './helpers';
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

const SECTION_RE = /^\{(Attachments|Embed|Stickers|Reactions|Forwarded Message)\}$/;
const HEADER_LINE_RE = /^\[([^\]]+)\]\s*(.*)$/;
const RULE_RE = /^={20,}$/;

interface RawBlock {
  timestamp: number;
  authorName: string;
  inlineContent: string | null;
  bodyLines: string[];
}

interface ChannelInfo {
  name: string | null;
  type: ChannelType;
}

function inferChannelType(guildName: string | null, channelName: string | null): ChannelType {
  if (channelName && channelName.trim().startsWith('#')) return 'server';
  if (guildName && /^direct messages?$/i.test(guildName.trim())) return 'dm';
  if (guildName) return 'server';
  return 'unknown';
}

function parseReactionLine(text: string): ReactionMeta[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const out: ReactionMeta[] = [];
  for (const token of tokens) {
    const countMatch = /^\((\d+)\)$/.exec(token);
    if (countMatch) {
      const prev = out[out.length - 1];
      if (prev) prev.count = Math.max(1, Number(countMatch[1]));
      continue;
    }
    out.push({ emoji: token, count: 1, isCustom: /^:[A-Za-z0-9_~]+:$/.test(token) });
  }
  return out;
}

function buildMessages(blocks: RawBlock[], ctx: ParserContext, channel: ChannelInfo): NormalizedMessage[] {
  const messages: NormalizedMessage[] = [];
  const fingerprintOccurrences = new Map<string, number>();
  let skipped = 0;

  for (const block of blocks) {
    if (messages.length >= FILESIZE_LIMITS.maxMessages) {
      throw new ImportError(
        'TOO_MANY_MESSAGES',
        `This export contains more than ${FILESIZE_LIMITS.maxMessages.toLocaleString('en-US')} messages, above the current limit.`,
        { fileName: ctx.fileName, hint: 'Export a narrower date range.' },
      );
    }

    const attachments: AttachmentMeta[] = [];
    const stickers: string[] = [];
    const reactions: ReactionMeta[] = [];
    let embedsCount = 0;
    let contentEnd = block.bodyLines.length;

    let section: string | null = null;
    for (let i = 0; i < block.bodyLines.length; i += 1) {
      const line = block.bodyLines[i]!;
      const m = SECTION_RE.exec(line.trim());
      if (m) {
        if (section === null) contentEnd = i;
        section = m[1]!;
        if (section === 'Embed') embedsCount += 1;
        continue;
      }
      if (section === null) continue;
      const trimmed = line.trim();
      if (section === 'Attachments') {
        if (!trimmed) {
          section = null;
          continue;
        }
        const fileName = (/^https?:\/\//i.test(trimmed) ? fileNameFromUrl(trimmed) : trimmed) ?? 'attachment';
        attachments.push({ fileName, kind: guessAttachmentKind(fileName), sizeBytes: null });
      } else if (section === 'Stickers') {
        if (!trimmed) {
          section = null;
          continue;
        }
        stickers.push(fileNameFromUrl(trimmed) ?? 'sticker');
      } else if (section === 'Reactions') {
        if (!trimmed) {
          section = null;
          continue;
        }
        reactions.push(...parseReactionLine(trimmed));
      }
    }

    const contentLines =
      block.inlineContent !== null
        ? [block.inlineContent, ...block.bodyLines.slice(0, contentEnd)]
        : block.bodyLines.slice(0, contentEnd);
    const content = contentLines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!content && attachments.length === 0 && stickers.length === 0) {
      skipped += 1;
      continue;
    }

    const base = syntheticDedupeKey({
      channel: channel.name,
      authorId: null,
      authorName: block.authorName,
      timestamp: block.timestamp,
      content,
      attachmentNames: attachments.map((a) => a.fileName),
    });
    const seen = fingerprintOccurrences.get(base) ?? 0;
    fingerprintOccurrences.set(base, seen + 1);

    messages.push({
      id: null,
      authorId: null,
      authorName: block.authorName,
      timestamp: block.timestamp,
      content,
      attachments,
      stickers,
      reactions,
      replyToId: null,
      edited: false,
      type: 'default',
      channelId: null,
      channelName: channel.name,
      channelType: channel.type,
      mentionCount: 0,
      embedsCount,
      sourceFile: ctx.fileName,
      sourceFormat: 'txt',
      dedupeKey: seen === 0 ? base : `${base}#${seen}`,
      syntheticId: true,
      callDurationMs: null,
    });
  }

  if (skipped > 0) {
    // Count is reported through stats only; messages stay clean.
  }
  return messages;
}

export function parseTxtExport(text: string, ctx: ParserContext): ParseResult {
  if (!text.trim()) {
    throw new ImportError('EMPTY_FILE', 'This text file is empty.', { fileName: ctx.fileName });
  }

  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  /* Preamble ------------------------------------------------------------- */
  let guildName: string | null = null;
  let channelName: string | null = null;
  let startIndex = 0;
  let sawPreambleField = false;

  let firstRule = -1;
  for (let i = 0; i < Math.min(lines.length, 20); i += 1) {
    if (RULE_RE.test(lines[i]!.trim())) {
      firstRule = i;
      break;
    }
  }
  if (firstRule !== -1) {
    let secondRule = -1;
    for (let i = firstRule + 1; i < Math.min(lines.length, 60); i += 1) {
      if (RULE_RE.test(lines[i]!.trim())) {
        secondRule = i;
        break;
      }
    }
    const preambleEnd = secondRule === -1 ? firstRule + 1 : secondRule;
    for (let i = firstRule + 1; i < preambleEnd; i += 1) {
      const line = lines[i]!;
      if (line.startsWith('Guild:')) {
        guildName = line.slice(6).trim() || null;
        sawPreambleField = true;
      } else if (line.startsWith('Channel:')) {
        channelName = line.slice(8).trim() || null;
        sawPreambleField = true;
      } else if (line.startsWith('Topic:')) {
        sawPreambleField = true;
      }
    }
    if (sawPreambleField) startIndex = secondRule === -1 ? firstRule + 1 : secondRule + 1;
  }

  const channelType = inferChannelType(guildName, channelName);
  const meta: ParsedMeta = { guildName, channelId: null, channelName, channelType };

  /* Message scan --------------------------------------------------------- */
  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;
  let mode: 'unknown' | 'block' | 'inline' = 'unknown';
  let candidateHeaders = 0;
  let unparsableHeaders = 0;
  let inPostamble = false;

  const flush = () => {
    if (current) {
      blocks.push(current);
      current = null;
    }
  };

  const totalLines = lines.length;
  for (let i = startIndex; i < totalLines; i += 1) {
    const line = lines[i]!;
    if (i % 5000 === 0) ctx.onProgress?.(0.05 + 0.85 * (i / Math.max(1, totalLines)));
    if (inPostamble) continue;

    if (RULE_RE.test(line.trim())) {
      let next = i + 1;
      while (next < totalLines && !lines[next]!.trim()) next += 1;
      const nextLine = next < totalLines ? lines[next]! : '';
      const isPostamble = /^Exported\b/i.test(nextLine) || (nextLine !== '' && RULE_RE.test(nextLine.trim())) || next === totalLines;
      if (isPostamble) {
        flush();
        inPostamble = true;
        continue;
      }
    }

    const hm = HEADER_LINE_RE.exec(line);
    if (hm) {
      const ts = parseTimestamp(hm[1]!);
      const rest = (hm[2] ?? '').trim();
      if (ts !== null && rest) {
        candidateHeaders += 1;
        let authorName = rest;
        let inlineContent: string | null = null;

        if (mode === 'unknown') mode = rest.includes(': ') ? 'inline' : 'block';

        if (mode === 'inline') {
          const colonIdx = rest.indexOf(':');
          if (colonIdx > 0) {
            authorName = rest.slice(0, colonIdx).trim();
            inlineContent = rest.slice(colonIdx + 1).replace(/^ /, '');
          }
        }
        const pinnedMatch = /\s+\(pinned\)$/.exec(authorName);
        if (pinnedMatch) authorName = authorName.slice(0, pinnedMatch.index).trim();

        if (!authorName) {
          unparsableHeaders += 1;
          continue;
        }
        flush();
        current = { timestamp: ts, authorName, inlineContent, bodyLines: [] };
        continue;
      }
      if (ts === null) unparsableHeaders += 1;
    }

    if (current) current.bodyLines.push(line);
  }
  flush();

  if (candidateHeaders === 0) {
    if (unparsableHeaders > 0) {
      throw new ImportError(
        'UNPARSABLE_TIMESTAMPS',
        'Found message-like lines, but none of their timestamps could be read.',
        {
          fileName: ctx.fileName,
          hint: 'TXT timestamps depend on the export language. Re-export as JSON from DiscordChatExporter for reliable results.',
        },
      );
    }
    throw new ImportError('NOT_A_CHAT_EXPORT', 'This text file doesn’t contain any recognisable chat messages.', {
      fileName: ctx.fileName,
      hint: 'Use DiscordChatExporter’s Plain Text export, or export as JSON for the most reliable import.',
    });
  }

  const messages = buildMessages(blocks, ctx, { name: channelName, type: channelType });

  if (messages.length === 0) {
    throw new ImportError('NO_MESSAGES', 'No readable messages were found in this text export.', {
      fileName: ctx.fileName,
      hint: 'If the file was edited by hand, some message headers may have been lost. Re-export from DiscordChatExporter.',
    });
  }

  const warnings: string[] = [
    'TXT exports don’t record message IDs, replies, edits, attachment sizes or bot/system flags — a few system events may be counted as regular messages.',
  ];
  if (unparsableHeaders > 0) {
    warnings.push(
      `${unparsableHeaders} timestamp-looking ${unparsableHeaders === 1 ? 'line was' : 'lines were'} not recognised as message headers.`,
    );
  }
  if (mode === 'inline') {
    warnings.push('This TXT export uses the legacy “Author: message” layout; colons in a first line may be misread.');
  }

  ctx.onProgress?.(1);

  return {
    format: 'txt',
    meta,
    messages,
    warnings,
    stats: { rawMessages: candidateHeaders, skippedMessages: 0 },
  };
}
