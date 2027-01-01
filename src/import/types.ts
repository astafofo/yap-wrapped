/** Shared types for the import pipeline. Everything here stays in browser memory. */

export type ExportFormat = 'json' | 'html' | 'txt' | 'csv';

export type ChannelType = 'dm' | 'group-dm' | 'server' | 'unknown';

export type NormalizedMessageType = 'default' | 'reply' | 'call' | 'system' | 'bot' | 'other';

export type AttachmentKind = 'image' | 'video' | 'audio' | 'file' | 'unknown';

export interface AttachmentMeta {
  fileName: string;
  kind: AttachmentKind;
  sizeBytes: number | null;
}

export interface ReactionMeta {
  emoji: string;
  count: number;
  isCustom: boolean;
}

/**
 * The single internal message shape every parser normalises into.
 * Missing metadata is represented as `null` / empty arrays — never invented.
 */
export interface NormalizedMessage {
  /** Discord message id when the export provides one. */
  id: string | null;
  /** Discord author id when the export provides one. */
  authorId: string | null;
  /** Display name as written in the export (nickname if exported). */
  authorName: string;
  /** UTC epoch milliseconds. */
  timestamp: number;
  /** Message body as readable plain text (markdown-ish, never HTML). */
  content: string;
  attachments: AttachmentMeta[];
  stickers: string[];
  reactions: ReactionMeta[];
  replyToId: string | null;
  edited: boolean;
  type: NormalizedMessageType;
  channelId: string | null;
  channelName: string | null;
  channelType: ChannelType;
  mentionCount: number;
  embedsCount: number;
  sourceFile: string;
  sourceFormat: ExportFormat;
  /** Identity used for duplicate detection across files. */
  dedupeKey: string;
  /** True when the export had no message id and a content fingerprint was used instead. */
  syntheticId: boolean;
  /**
   * Voice-call length in milliseconds for `type: 'call'` events (started by `authorName`).
   * Null when the export doesn't carry a usable end time or duration.
   */
  callDurationMs: number | null;
}

export interface ParsedMeta {
  guildName: string | null;
  channelId: string | null;
  channelName: string | null;
  channelType: ChannelType;
}

export interface ParseResult {
  format: ExportFormat;
  meta: ParsedMeta;
  messages: NormalizedMessage[];
  warnings: string[];
  stats: {
    rawMessages: number;
    skippedMessages: number;
  };
}

export interface ParserContext {
  fileName: string;
  /** Optional 0..1 progress callback, called sparingly. */
  onProgress?: (fraction: number) => void;
}

/**
 * Why a message is excluded from the text analytics. Calls are excluded too: they are not
 * typed messages, but their durations are read separately as voice-call events.
 */
export function isExcludedType(type: NormalizedMessageType): boolean {
  return type !== 'default' && type !== 'reply';
}

export function isCallType(type: NormalizedMessageType): boolean {
  return type === 'call';
}

/** Stable key for an author. Uses the Discord id when present, otherwise the folded display name. */
export function authorKeyOf(message: Pick<NormalizedMessage, 'authorId' | 'authorName'>): string {
  if (message.authorId) return `id:${message.authorId}`;
  return `name:${normalizeAuthorName(message.authorName)}`;
}

export function normalizeAuthorName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/* ------------------------------------------------------------------------- */
/*  Dataset (merged across files)                                            */
/* ------------------------------------------------------------------------- */

export interface SourceFileInfo {
  name: string;
  format: ExportFormat;
  sizeBytes: number;
  rawMessages: number;
  keptMessages: number;
}

export interface DatasetStats {
  /** User messages available for analysis after exclusions & duplicate removal. */
  userMessages: number;
  systemMessages: number;
  botMessages: number;
  otherMessages: number;
  callEvents: number;
  duplicatesRemoved: number;
  participants: number;
  firstTimestamp: number;
  lastTimestamp: number;
}

export interface ConversationMeta {
  title: string;
  /** e.g. "#general + #random" or "2 exports" */
  subtitle: string;
  guilds: string[];
  channels: string[];
  channelTypes: ChannelType[];
  formats: ExportFormat[];
}

export interface Dataset {
  meta: ConversationMeta;
  /** All normalised messages (including system), ascending by timestamp. */
  messages: NormalizedMessage[];
  files: SourceFileInfo[];
  warnings: string[];
  stats: DatasetStats;
  demo: boolean;
}

/* ------------------------------------------------------------------------- */
/*  Analytic scope                                                           */
/* ------------------------------------------------------------------------- */

export interface ScopeOptions {
  /** Author keys to include. Empty array = nobody (invalid). */
  participantKeys: string[];
  /** Inclusive local start date, YYYY-MM-DD, in `timezone`. Null = no lower bound. */
  dateFrom: string | null;
  /** Inclusive local end date, YYYY-MM-DD, in `timezone`. Null = no upper bound. */
  dateTo: string | null;
  /** IANA timezone name, e.g. "Asia/Kolkata". */
  timezone: string;
}

export const FILESIZE_LIMITS = {
  maxFileBytes: 100 * 1024 * 1024,
  maxTotalBytes: 200 * 1024 * 1024,
  maxFiles: 24,
  maxMessages: 200_000,
} as const;

export const SUPPORTED_EXTENSIONS: Record<string, ExportFormat> = {
  json: 'json',
  html: 'html',
  htm: 'html',
  txt: 'txt',
  csv: 'csv',
};
