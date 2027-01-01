import { ImportError } from './errors';
import {
  findAll,
  findFirst,
  hasAnyClass,
  hasClass,
  innerTextTrimmed,
  parseHtmlLite,
} from './htmlLite';
import type { HtmlElement, HtmlNode } from './htmlLite';
import {
  callDurationFromText,
  fileNameFromUrl,
  guessAttachmentKind,
  normalizeReactionEmoji,
  syntheticDedupeKey,
  toNonNegativeInt,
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
  ReactionMeta,
} from './types';

interface AuthorState {
  authorId: string | null;
  authorName: string;
  isBot: boolean;
}

const PRUNE_FOR_CONTENT = [
  'chatlog__reply',
  'chatlog__forwarded',
  'chatlog__embed',
  'chatlog__attachment',
  'chatlog__attachments',
  'chatlog__sticker',
  'chatlog__stickers',
  'chatlog__reactions',
  'chatlog__poll',
  'chatlog__poll-result',
];

const PRUNE_FOR_META = ['chatlog__reply', 'chatlog__forwarded'];

function pruneWith(classes: readonly string[]) {
  return (el: HtmlElement) => hasAnyClass(el, classes);
}

/** Turn a rendered markdown subtree into readable plain text. Never returns HTML. */
function renderMarkdownNode(node: HtmlNode): string {
  if (node.type === 'text') return node.text;
  const el = node;
  if (hasClass(el, 'chatlog__edited-timestamp')) return '';
  if (el.tag === 'br') return '\n';
  if (el.tag === 'img') {
    if (hasClass(el, 'chatlog__emoji')) return el.attrs.alt ?? el.attrs.title ?? '';
    return '';
  }
  if (el.tag === 'script' || el.tag === 'style' || el.tag === 'svg') return '';
  if (el.tag === 'a') {
    const inner = renderChildren(el);
    const href = el.attrs.href ?? '';
    if (/^https?:\/\//i.test(href)) {
      const label = inner.trim();
      if (!label || label === href) return href;
      return `[${label}](${href})`;
    }
    return inner;
  }
  if (hasClass(el, 'chatlog__markdown-quote') || el.tag === 'blockquote') {
    const inner = renderChildren(el).trim();
    return inner ? `\n> ${inner}\n` : '';
  }
  if (el.tag === 'h1' || el.tag === 'h2' || el.tag === 'h3') {
    return `\n${renderChildren(el)}\n`;
  }
  if (el.tag === 'li') return `\n- ${renderChildren(el)}`;
  if (el.tag === 'p' || el.tag === 'div') return `${renderChildren(el)}\n`;
  return renderChildren(el);
}

function renderChildren(el: HtmlElement): string {
  let out = '';
  for (const child of el.children) out += renderMarkdownNode(child);
  return out;
}

function cleanContent(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '');
}

function parseSizeToBytes(text: string): number | null {
  const m = /([\d.,]+)\s*(b|kb|mb|gb)\b/i.exec(text);
  if (!m) return null;
  const value = Number(m[1]!.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const unit = m[2]!.toLowerCase();
  const mult = unit === 'gb' ? 1024 ** 3 : unit === 'mb' ? 1024 ** 2 : unit === 'kb' ? 1024 : 1;
  return Math.round(value * mult);
}

function extractAttachment(container: HtmlElement): AttachmentMeta[] {
  const nodes = findAll(container, (el) => hasClass(el, 'chatlog__attachment'), {
    prune: pruneWith(PRUNE_FOR_META),
  });
  const out: AttachmentMeta[] = [];
  for (const node of nodes) {
    const img = findFirst(node, (el) => el.tag === 'img');
    const video = findFirst(node, (el) => el.tag === 'video');
    const audio = findFirst(node, (el) => el.tag === 'audio');
    const nameEl = findFirst(node, (el) => hasClass(el, 'chatlog__attachment-generic-name'));
    const anchor = findFirst(node, (el) => el.tag === 'a');
    const title = img?.attrs.title ?? video?.attrs.title ?? anchor?.attrs.title ?? '';
    let fileName: string | null = null;
    let sizeBytes: number | null = null;

    // Titles look like "Image: cat.png (1.2 MB)" in current exports.
    const titleMatch = /^[A-Za-z ]+:\s*(.+?)\s*\(([^)]+)\)\s*$/.exec(title);
    if (titleMatch) {
      fileName = titleMatch[1] ?? null;
      sizeBytes = parseSizeToBytes(titleMatch[2] ?? '');
    } else if (nameEl) {
      fileName = innerTextTrimmed(nameEl) || null;
    }
    if (!fileName && anchor?.attrs.href) fileName = fileNameFromUrl(anchor.attrs.href);
    if (!fileName && title && !/^(image|video|audio|file) attachment$/i.test(title)) fileName = title;

    const kind = img ? 'image' : video ? 'video' : audio ? 'audio' : guessAttachmentKind(fileName);
    if (sizeBytes === null && nameEl) {
      // generic attachment may include a sibling size line; try the anchor title
      if (anchor?.attrs.title) sizeBytes = parseSizeToBytes(anchor.attrs.title);
    }
    out.push({ fileName: fileName ?? 'attachment', kind, sizeBytes });
  }
  return out;
}

function extractReactions(container: HtmlElement): ReactionMeta[] {
  const nodes = findAll(container, (el) => hasClass(el, 'chatlog__reaction'), {
    prune: pruneWith(PRUNE_FOR_META),
  });
  const out: ReactionMeta[] = [];
  for (const node of nodes) {
    const countEl = findFirst(node, (el) => hasClass(el, 'chatlog__reaction-count'));
    const count = countEl ? toNonNegativeInt(innerTextTrimmed(countEl)) : 1;
    if (count <= 0) continue;
    const img = findFirst(node, (el) => el.tag === 'img');
    let rawEmoji = node.attrs.title ?? img?.attrs.alt ?? '';
    const textWithoutCount = countEl ? innerTextTrimmed(node).replace(innerTextTrimmed(countEl), '').trim() : innerTextTrimmed(node);
    if (!rawEmoji) rawEmoji = textWithoutCount;
    const em = normalizeReactionEmoji(rawEmoji);
    if (em) out.push({ emoji: em.emoji, count, isCustom: em.isCustom });
  }
  return out;
}

function extractReplyId(container: HtmlElement): { isReply: boolean; replyToId: string | null } {
  const replyEl = findFirst(container, (el) => hasClass(el, 'chatlog__reply'));
  if (!replyEl) return { isReply: false, replyToId: null };
  const clickable = findAll(replyEl, (el) => typeof el.attrs.onclick === 'string' || typeof el.attrs.href === 'string');
  for (const el of clickable) {
    const onclick = el.attrs.onclick ?? '';
    const m = /scrollToMessage\(\s*event\s*,\s*['"](\d+)['"]\s*\)/.exec(onclick);
    if (m) return { isReply: true, replyToId: m[1] ?? null };
    const href = el.attrs.href ?? '';
    const h = /#chatlog__message-container-(\d+)/.exec(href);
    if (h) return { isReply: true, replyToId: h[1] ?? null };
  }
  return { isReply: true, replyToId: null };
}

function getTimestamp(container: HtmlElement): number | null {
  // Prefer explicit machine-readable attributes where present.
  const withData = findAll(container, (el) => typeof el.attrs['data-timestamp'] === 'string');
  for (const el of withData) {
    const t = parseTimestamp(el.attrs['data-timestamp']);
    if (t !== null) return t;
  }
  const timeEl = findFirst(container, (el) => el.tag === 'time' && typeof el.attrs.datetime === 'string');
  if (timeEl) {
    const t = parseTimestamp(timeEl.attrs.datetime);
    if (t !== null) return t;
  }
  // Current exports: .chatlog__timestamp[title] on the first message in a group,
  // .chatlog__short-timestamp[title] on grouped follow-ups.
  const tsCandidates = [
    ...findAll(container, (el) => hasClass(el, 'chatlog__timestamp')),
    ...findAll(container, (el) => hasClass(el, 'chatlog__short-timestamp')),
    ...findAll(container, (el) => hasClass(el, 'chatlog__system-notification-timestamp')),
  ];
  for (const el of tsCandidates) {
    if (el.attrs.title) {
      const t = parseTimestamp(el.attrs.title);
      if (t !== null) return t;
    }
  }
  // Last resort: visible text.
  for (const el of tsCandidates) {
    const t = parseTimestamp(innerTextTrimmed(el));
    if (t !== null) return t;
  }
  return null;
}

function inferChannelType(
  guildName: string | null,
  channelName: string | null,
): ChannelType {
  if (channelName && channelName.trim().startsWith('#')) return 'server';
  if (guildName && /^direct messages?$/i.test(guildName.trim())) return 'dm';
  if (channelName && /^direct messages?$/i.test(channelName.trim())) return 'dm';
  if (guildName) return 'server';
  return 'unknown';
}

export function parseHtmlExport(text: string, ctx: ParserContext): ParseResult {
  if (!text.trim()) {
    throw new ImportError('EMPTY_FILE', 'This HTML file is empty.', { fileName: ctx.fileName });
  }
  if (!/<[a-zA-Z]/.test(text)) {
    throw new ImportError('INVALID_HTML', 'This file doesn’t contain any HTML.', {
      fileName: ctx.fileName,
    });
  }

  ctx.onProgress?.(0.05);
  const root = parseHtmlLite(text);
  ctx.onProgress?.(0.35);

  const preamble = findFirst(root, (el) => hasClass(el, 'preamble'));
  const entries = preamble
    ? findAll(preamble, (el) => hasClass(el, 'preamble__entry') && !hasClass(el, 'preamble__entry--small'))
    : [];
  let guildName: string | null = null;
  let channelName: string | null = null;
  if (entries.length > 0) {
    guildName = innerTextTrimmed(entries[0]!) || null;
    if (entries.length > 1) channelName = innerTextTrimmed(entries[1]!) || null;
  }
  const altGuild = findFirst(root, (el) => hasClass(el, 'preamble__guild-name'));
  const altChannel = findFirst(root, (el) => hasClass(el, 'preamble__channel-name'));
  if (altGuild && !guildName) guildName = innerTextTrimmed(altGuild) || null;
  if (altChannel && !channelName) channelName = innerTextTrimmed(altChannel) || null;
  if (guildName && channelName && guildName === channelName) channelName = null;

  const channelType = inferChannelType(guildName, channelName);
  const meta: ParsedMeta = { guildName, channelId: null, channelName, channelType };

  // Collect message containers, grouped where possible so author inheritance resets per group.
  const groups = findAll(root, (el) => hasClass(el, 'chatlog__message-group'));
  const containerBatches: HtmlElement[][] = [];
  if (groups.length > 0) {
    for (const group of groups) {
      const containers = findAll(group, (el) => hasClass(el, 'chatlog__message-container'));
      if (containers.length > 0) containerBatches.push(containers);
    }
  }
  if (containerBatches.length === 0) {
    let containers = findAll(root, (el) => hasClass(el, 'chatlog__message-container'));
    if (containers.length === 0) {
      // Very old exports used `.chatlog__message` per message without a container.
      containers = findAll(root, (el) => hasClass(el, 'chatlog__message') && !hasClass(el, 'chatlog__message-group'));
    }
    if (containers.length > 0) containerBatches.push(containers);
  }

  const totalContainers = containerBatches.reduce((n, b) => n + b.length, 0);
  if (totalContainers === 0) {
    throw new ImportError(
      'NOT_A_CHAT_EXPORT',
      'This HTML file doesn’t look like a DiscordChatExporter chat log.',
      {
        fileName: ctx.fileName,
        hint: 'Export the channel from DiscordChatExporter as HTML, or use the JSON format for the most reliable import.',
      },
    );
  }
  if (totalContainers > FILESIZE_LIMITS.maxMessages) {
    throw new ImportError(
      'TOO_MANY_MESSAGES',
      `This export contains ${totalContainers.toLocaleString('en-US')} messages, above the current limit of ${FILESIZE_LIMITS.maxMessages.toLocaleString('en-US')}.`,
      {
        fileName: ctx.fileName,
        hint: 'Export a narrower date range or split the export into multiple files.',
      },
    );
  }

  const messages: NormalizedMessage[] = [];
  let skipped = 0;
  let skippedNoTimestamp = 0;
  let skippedNoAuthor = 0;
  let syntheticCount = 0;
  let missingIds = 0;
  const fingerprintOccurrences = new Map<string, number>();
  let processed = 0;
  const progressEvery = Math.max(200, Math.floor(totalContainers / 20));

  for (const batch of containerBatches) {
    let lastAuthor: AuthorState | null = null;
    for (const container of batch) {
      processed += 1;
      if (totalContainers >= 3000 && processed % progressEvery === 0) {
        ctx.onProgress?.(0.35 + 0.6 * (processed / totalContainers));
      }

      // Message id
      let id: string | null = container.attrs['data-message-id']?.trim() || null;
      if (!id) {
        const idAttr = container.attrs.id ?? '';
        const m = /^chatlog__message-container-(.+)$/.exec(idAttr);
        if (m) id = m[1] ?? null;
      }

      // System notification branch
      const sysAuthorEl = findFirst(container, (el) => hasClass(el, 'chatlog__system-notification-author'));
      if (sysAuthorEl) {
        const timestamp = getTimestamp(container);
        if (timestamp === null) {
          skipped += 1;
          skippedNoTimestamp += 1;
          continue;
        }
        const authorName = innerTextTrimmed(sysAuthorEl) || sysAuthorEl.attrs.title || 'Unknown user';
        const authorId = sysAuthorEl.attrs['data-user-id']?.trim() || null;
        const contentEl = findFirst(container, (el) => hasClass(el, 'chatlog__system-notification-content'));
        const content = contentEl ? cleanContent(innerTextTrimmed(contentEl)) : '';
        const hasCallEl = Boolean(findFirst(container, (el) => hasClass(el, 'chatlog__call-content')));
        const isCall = hasCallEl || (/\bcall\b/i.test(content) && /lasted|started a call|call ended/i.test(content));
        const dedupeKey = id ? `id:${id}` : syntheticDedupeKey({ channel: channelName, authorId, authorName, timestamp, content, attachmentNames: [] });
        if (!id) missingIds += 1;
        messages.push({
          id,
          authorId,
          authorName,
          timestamp,
          content,
          attachments: [],
          stickers: [],
          reactions: [],
          replyToId: null,
          edited: false,
          type: isCall ? 'call' : 'system',
          channelId: null,
          channelName,
          channelType,
          mentionCount: 0,
          embedsCount: 0,
          sourceFile: ctx.fileName,
          sourceFormat: 'html',
          dedupeKey,
          syntheticId: !id,
          callDurationMs: isCall ? callDurationFromText(content) : null,
        });
        continue;
      }

      // Regular message: author (current group's header) or inherited
      const authorEl = findFirst(container, (el) => hasClass(el, 'chatlog__author'));
      if (authorEl) {
        const display = innerTextTrimmed(authorEl);
        const authorName = display || authorEl.attrs.title || 'Unknown user';
        const authorId = authorEl.attrs['data-user-id']?.trim() || null;
        const tagEl = findFirst(container, (el) => hasClass(el, 'chatlog__author-tag'));
        const tagText = tagEl ? innerTextTrimmed(tagEl).toUpperCase() : '';
        lastAuthor = { authorId, authorName, isBot: tagText === 'BOT' };
      }
      if (!lastAuthor) {
        skipped += 1;
        skippedNoAuthor += 1;
        continue;
      }

      const timestamp = getTimestamp(container);
      if (timestamp === null) {
        skipped += 1;
        skippedNoTimestamp += 1;
        continue;
      }

      // Content
      const contentEl = findFirst(container, (el) => hasClass(el, 'chatlog__content'), {
        prune: pruneWith(PRUNE_FOR_CONTENT),
      });
      let content = '';
      let edited = false;
      let mentionEls = 0;
      if (contentEl) {
        const preserveNodes = findAll(contentEl, (el) => hasClass(el, 'chatlog__markdown-preserve'));
        if (preserveNodes.length > 0) {
          content = preserveNodes.map((n) => renderChildren(n)).join('\n');
        } else {
          const markdownEl = findFirst(contentEl, (el) => hasClass(el, 'chatlog__markdown') && el !== contentEl);
          content = renderMarkdownNode(markdownEl ?? contentEl);
        }
        content = cleanContent(content);
        edited = Boolean(findFirst(contentEl, (el) => hasClass(el, 'chatlog__edited-timestamp')));
        mentionEls = findAll(contentEl, (el) => hasClass(el, 'chatlog__markdown-mention')).length;
      }

      const attachments = extractAttachment(container);
      const stickerNodes = findAll(container, (el) => hasClass(el, 'chatlog__sticker'), {
        prune: pruneWith(PRUNE_FOR_META),
      });
      const stickers = stickerNodes.map((el) => {
        const img = findFirst(el, (child) => child.tag === 'img');
        return el.attrs.title || img?.attrs.alt || 'sticker';
      });
      const reactions = extractReactions(container);
      const reply = extractReplyId(container);
      const embedsCount = findAll(container, (el) => hasClass(el, 'chatlog__embed') && !hasClass(el, 'chatlog__embed-content'), {
        prune: pruneWith(PRUNE_FOR_META),
      }).length;

      let type: NormalizedMessageType;
      let callDurationMs: number | null = null;
      if (lastAuthor.isBot) type = 'bot';
      else if (reply.isReply) type = 'reply';
      else if (content.trim().length > 0 || attachments.length > 0 || stickers.length > 0) type = 'default';
      else type = 'other';
      const callEl = findFirst(container, (el) => hasClass(el, 'chatlog__call-content'));
      if (!lastAuthor.isBot && (callEl || (/\bcall\b/i.test(content) && /lasted|started a call|call ended/i.test(content)))) {
        type = 'call';
        callDurationMs = callDurationFromText(callEl ? innerTextTrimmed(callEl) : content);
      }

      let dedupeKey: string;
      const syntheticId = !id;
      if (id) {
        dedupeKey = `id:${id}`;
      } else {
        syntheticCount += 1;
        const base = syntheticDedupeKey({
          channel: channelName,
          authorId: lastAuthor.authorId,
          authorName: lastAuthor.authorName,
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
        authorId: lastAuthor.authorId,
        authorName: lastAuthor.authorName,
        timestamp,
        content,
        attachments,
        stickers,
        reactions,
        replyToId: reply.replyToId,
        edited,
        type,
        channelId: null,
        channelName,
        channelType,
        mentionCount: mentionEls,
        embedsCount,
        sourceFile: ctx.fileName,
        sourceFormat: 'html',
        dedupeKey,
        syntheticId,
        callDurationMs,
      });
    }
  }

  if (messages.length === 0) {
    if (skippedNoTimestamp > 0) {
      throw new ImportError(
        'UNPARSABLE_TIMESTAMPS',
        'None of the timestamps in this HTML export could be read.',
        {
          fileName: ctx.fileName,
          hint: 'HTML timestamps depend on the export language. Export as JSON instead, or re-export with an English locale.',
        },
      );
    }
    throw new ImportError('NO_MESSAGES', 'This HTML export doesn’t contain any readable messages.', {
      fileName: ctx.fileName,
      hint: 'Try exporting again as JSON with DiscordChatExporter.',
    });
  }

  const warnings: string[] = [];
  if (skippedNoTimestamp > 0) {
    warnings.push(
      `${skippedNoTimestamp} ${skippedNoTimestamp === 1 ? 'message' : 'messages'} had an unreadable timestamp and ${skippedNoTimestamp === 1 ? 'was' : 'were'} skipped (non-English HTML exports may need to be re-exported as JSON).`,
    );
  }
  if (skippedNoAuthor > 0) {
    warnings.push(`${skippedNoAuthor} ${skippedNoAuthor === 1 ? 'message' : 'messages'} had no identifiable author and ${skippedNoAuthor === 1 ? 'was' : 'were'} skipped.`);
  }
  if (missingIds > 0 || syntheticCount > 0) {
    const count = missingIds + syntheticCount;
    warnings.push(
      `${count} ${count === 1 ? 'message' : 'messages'} had no message ID; content fingerprints are used to spot duplicates across files.`,
    );
  }

  ctx.onProgress?.(1);

  return {
    format: 'html',
    meta,
    messages,
    warnings,
    stats: { rawMessages: totalContainers, skippedMessages: skipped },
  };
}
