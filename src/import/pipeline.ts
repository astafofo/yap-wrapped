import { authorKeyOf, FILESIZE_LIMITS, isExcludedType } from './types';
import type {
  ChannelType,
  ConversationMeta,
  Dataset,
  DatasetStats,
  ExportFormat,
  NormalizedMessage,
  ParseResult,
  SourceFileInfo,
} from './types';
import { extensionOf } from './detectFormat';

export interface FileLike {
  name: string;
  size: number;
}

export interface RejectedFile {
  name: string;
  code: 'UNSUPPORTED_TYPE' | 'TOO_LARGE' | 'EMPTY_FILE';
  message: string;
  hint?: string;
}

/** Validate file names and sizes before reading anything. */
export function validateFiles<T extends FileLike>(files: T[]): { accepted: T[]; rejected: RejectedFile[] } {
  const accepted: T[] = [];
  const rejected: RejectedFile[] = [];

  if (files.length > FILESIZE_LIMITS.maxFiles) {
    for (const f of files.slice(FILESIZE_LIMITS.maxFiles)) {
      rejected.push({
        name: f.name,
        code: 'TOO_LARGE',
        message: `Only ${FILESIZE_LIMITS.maxFiles} files can be imported at once.`,
        hint: 'Import the rest in a second batch; participants with the same ID are merged automatically.',
      });
    }
  }

  let runningTotal = 0;
  for (const file of files.slice(0, FILESIZE_LIMITS.maxFiles)) {
    const ext = extensionOf(file.name);
    if (!['json', 'html', 'htm', 'txt', 'csv'].includes(ext)) {
      rejected.push({
        name: file.name,
        code: 'UNSUPPORTED_TYPE',
        message: `.${ext || '???'} files aren’t supported.`,
        hint: 'Upload DiscordChatExporter exports in JSON, HTML, TXT or CSV format.',
      });
      continue;
    }
    if (file.size === 0) {
      rejected.push({
        name: file.name,
        code: 'EMPTY_FILE',
        message: 'This file is empty (0 bytes).',
        hint: 'Export it again from DiscordChatExporter.',
      });
      continue;
    }
    if (file.size > FILESIZE_LIMITS.maxFileBytes) {
      rejected.push({
        name: file.name,
        code: 'TOO_LARGE',
        message: `This file is ${formatMb(file.size)}, above the ${formatMb(FILESIZE_LIMITS.maxFileBytes)} per-file limit.`,
        hint: 'Split the export into smaller date ranges with DiscordChatExporter (or use JSON, which is more compact).',
      });
      continue;
    }
    runningTotal += file.size;
    if (runningTotal > FILESIZE_LIMITS.maxTotalBytes) {
      rejected.push({
        name: file.name,
        code: 'TOO_LARGE',
        message: `The batch is larger than the ${formatMb(FILESIZE_LIMITS.maxTotalBytes)} total limit.`,
        hint: 'Import fewer files at a time.',
      });
      continue;
    }
    accepted.push(file);
  }
  return { accepted, rejected };
}

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

function stripHash(name: string): string {
  return name.replace(/^#+/, '').trim();
}

function pushUnique(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}

/**
 * Merge parsed files into one de-duplicated, chronologically sorted dataset.
 * Input order is preserved for deterministic tie-breaking.
 */
export function buildDataset(
  results: Array<{ result: ParseResult; file: SourceFileInfo }>,
  options: { demo?: boolean } = {},
): Dataset {
  const seen = new Set<string>();
  const merged: NormalizedMessage[] = [];
  let duplicatesRemoved = 0;

  for (const { result } of results) {
    for (const message of result.messages) {
      if (seen.has(message.dedupeKey)) {
        duplicatesRemoved += 1;
        continue;
      }
      seen.add(message.dedupeKey);
      merged.push(message);
    }
  }

  const sorted = merged
    .map((message, index) => ({ message, index }))
    .sort((a, b) => a.message.timestamp - b.message.timestamp || a.index - b.index)
    .map((entry) => entry.message);

  let user = 0;
  let system = 0;
  let bot = 0;
  let other = 0;
  let callEvents = 0;
  const participantKeys = new Set<string>();
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;

  for (const m of sorted) {
    if (m.type === 'system') system += 1;
    else if (m.type === 'bot') bot += 1;
    else if (m.type === 'call') callEvents += 1;
    else if (m.type === 'other') other += 1;
    else {
      user += 1;
      participantKeys.add(authorKeyOf(m));
      if (m.timestamp < first) first = m.timestamp;
      if (m.timestamp > last) last = m.timestamp;
    }
  }

  if (!Number.isFinite(first)) {
    first = sorted[0]?.timestamp ?? 0;
    last = sorted[sorted.length - 1]?.timestamp ?? 0;
  }

  const stats: DatasetStats = {
    userMessages: user,
    systemMessages: system,
    botMessages: bot,
    otherMessages: other,
    callEvents,
    duplicatesRemoved,
    participants: participantKeys.size,
    firstTimestamp: first,
    lastTimestamp: last,
  };

  /* Conversation metadata ------------------------------------------------- */
  const guilds: string[] = [];
  const channels: string[] = [];
  const channelTypes: ChannelType[] = [];
  const serverGuilds: string[] = [];
  const formats: ExportFormat[] = [];

  for (const { result } of results) {
    const g = result.meta.guildName?.trim() || null;
    if (g) {
      pushUnique(guilds, g);
      if (!/^direct messages?$/i.test(g)) pushUnique(serverGuilds, g);
    }
    const c = result.meta.channelName?.trim() || null;
    if (c && !/^direct messages?$/i.test(c)) {
      pushUnique(channels, stripHash(c));
    }
    if (!channelTypes.includes(result.meta.channelType)) channelTypes.push(result.meta.channelType);
    if (!formats.includes(result.format)) formats.push(result.format);
  }

  // Channel names can also exist only on individual messages (CSV rows).
  for (const m of sorted) {
    const c = m.channelName?.trim() || null;
    if (c && !/^direct messages?$/i.test(c)) pushUnique(channels, stripHash(c));
  }

  const isDirectLike =
    serverGuilds.length === 0 &&
    (channelTypes.includes('dm') || channelTypes.includes('group-dm') || guilds.some((g) => /^direct messages?$/i.test(g)));
  const isServer = channelTypes.includes('server') || serverGuilds.length > 0;

  let title: string;
  if (serverGuilds.length === 1) {
    title = serverGuilds[0]!;
  } else if (serverGuilds.length > 1) {
    title = `${serverGuilds.slice(0, 2).join(' + ')}${serverGuilds.length > 2 ? ` +${serverGuilds.length - 2}` : ''}`;
  } else if (channels.length > 0) {
    title = channels.slice(0, 2).map((c) => (isDirectLike ? c : `#${c}`)).join(' + ');
    if (channels.length > 2) title += ` +${channels.length - 2}`;
  } else if (guilds.length > 0) {
    title = guilds[0]!;
  } else {
    title = isDirectLike ? 'Direct messages' : 'Group chat';
  }

  let subtitle: string;
  const shownChannels = channels.slice(0, 3).map((c) => (isServer && !isDirectLike ? `#${c}` : c));
  if (shownChannels.length > 0) {
    subtitle = shownChannels.join(' · ');
    if (channels.length > 3) subtitle += ` · +${channels.length - 3} more`;
  } else if (results.length === 1) {
    subtitle = `1 ${results[0]!.result.format.toUpperCase()} export`;
  } else {
    subtitle = `${results.length} exports`;
  }

  const meta: ConversationMeta = {
    title,
    subtitle,
    guilds,
    channels,
    channelTypes,
    formats,
  };

  const warnings: string[] = [];
  for (const { result } of results) {
    for (const w of result.warnings) pushUnique(warnings, w);
  }

  return {
    meta,
    messages: sorted,
    files: results.map((r) => r.file),
    warnings,
    stats,
    demo: Boolean(options.demo),
  };
}

/** Collect unique authors that actually have analysable messages. */
export function listParticipants(messages: NormalizedMessage[]): Array<{
  key: string;
  name: string;
  messageCount: number;
  firstTimestamp: number;
}> {
  const map = new Map<string, { nameCounts: Map<string, number>; count: number; first: number }>();
  for (const m of messages) {
    if (isExcludedType(m.type)) continue;
    const key = authorKeyOf(m);
    let entry = map.get(key);
    if (!entry) {
      entry = { nameCounts: new Map(), count: 0, first: m.timestamp };
      map.set(key, entry);
    }
    entry.count += 1;
    entry.nameCounts.set(m.authorName, (entry.nameCounts.get(m.authorName) ?? 0) + 1);
    if (m.timestamp < entry.first) entry.first = m.timestamp;
  }
  const list = Array.from(map.entries()).map(([key, entry]) => {
    let bestName = '';
    let bestCount = -1;
    for (const [name, count] of entry.nameCounts) {
      if (count > bestCount) {
        bestName = name;
        bestCount = count;
      }
    }
    return { key, name: bestName || 'Unknown user', messageCount: entry.count, firstTimestamp: entry.first };
  });
  list.sort((a, b) => b.messageCount - a.messageCount || a.firstTimestamp - b.firstTimestamp || a.key.localeCompare(b.key));
  return list;
}
