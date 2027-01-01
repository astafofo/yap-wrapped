import type { NormalizedMessage, ScopeOptions } from '../src/import/types';

export type MessageSeed = Partial<NormalizedMessage> &
  Pick<NormalizedMessage, 'authorName' | 'timestamp'> & { content?: string };

let seq = 0;

/** Build a complete NormalizedMessage with sensible defaults for tests. */
export function makeMessage(seed: MessageSeed): NormalizedMessage {
  seq += 1;
  const content = seed.content ?? '';
  const id = seed.id === undefined ? `m${seq}` : seed.id;
  return {
    id,
    authorId: seed.authorId === undefined ? `u-${seed.authorName.toLowerCase()}` : seed.authorId,
    authorName: seed.authorName,
    timestamp: seed.timestamp,
    content,
    attachments: seed.attachments ?? [],
    stickers: seed.stickers ?? [],
    reactions: seed.reactions ?? [],
    replyToId: seed.replyToId ?? null,
    edited: seed.edited ?? false,
    type: seed.type ?? 'default',
    channelId: seed.channelId === undefined ? 'c1' : seed.channelId,
    channelName: seed.channelName === undefined ? 'general' : seed.channelName,
    channelType: seed.channelType ?? 'server',
    mentionCount: seed.mentionCount ?? 0,
    embedsCount: seed.embedsCount ?? 0,
    sourceFile: seed.sourceFile ?? 'test.json',
    sourceFormat: seed.sourceFormat ?? 'json',
    dedupeKey: seed.dedupeKey ?? (id ? `id:${id}` : `syn:${seq}`),
    syntheticId: seed.syntheticId ?? !id,
    callDurationMs: seed.callDurationMs ?? null,
  };
}

/** UTC timestamp from calendar parts (month is 1-based). */
export function utc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export function makeScope(
  participantKeys: string[],
  overrides: Partial<ScopeOptions> = {},
): ScopeOptions {
  return {
    participantKeys,
    dateFrom: null,
    dateTo: null,
    timezone: 'UTC',
    ...overrides,
  };
}

export const BASE_ANALYZE_OPTIONS = {
  title: 'Test Chat',
  subtitle: 'test.json',
  demo: false,
  files: [{ name: 'test.json', format: 'json' as const, sizeBytes: 1234, rawMessages: 0, keptMessages: 0 }],
  formats: ['json' as const],
  now: utc(2026, 1, 1),
};
