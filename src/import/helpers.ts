import type { AttachmentKind, ChannelType, ReactionMeta } from './types';
import { hashString } from '../lib/text';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'heic', 'heif', 'svg', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus']);

export function guessAttachmentKind(fileName: string | null | undefined): AttachmentKind {
  if (!fileName) return 'unknown';
  const clean = fileName.split(/[?#]/)[0] ?? '';
  const dot = clean.lastIndexOf('.');
  if (dot === -1) return 'file';
  const ext = clean.slice(dot + 1).toLowerCase();
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  return 'file';
}

export function fileNameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const path = url.split(/[?#]/)[0] ?? '';
    const last = path.split('/').filter(Boolean).pop();
    if (!last) return null;
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  } catch {
    return null;
  }
}

export function resolveChannelType(rawType: unknown): ChannelType {
  if (typeof rawType !== 'string') return 'unknown';
  const t = rawType.trim();
  if (!t) return 'unknown';
  if (/^DirectGroup/i.test(t) || /GroupDM/i.test(t)) return 'group-dm';
  if (/^Direct/i.test(t) || /^DM$/i.test(t)) return 'dm';
  if (/^Guild/i.test(t) || /^PublicThread/i.test(t) || /^PrivateThread/i.test(t) || /^Server/i.test(t)) {
    return 'server';
  }
  const lower = t.toLowerCase();
  if (lower.includes('group') && lower.includes('dm')) return 'group-dm';
  if (lower.includes('dm') || lower.includes('direct')) return 'dm';
  if (lower.includes('guild') || lower.includes('server') || lower.includes('channel')) return 'server';
  return 'unknown';
}

export function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function toNonNegativeInt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value);
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return 0;
}

export function normalizeReactionEmoji(emoji: unknown): { emoji: string; isCustom: boolean } | null {
  if (typeof emoji === 'string') {
    const trimmed = emoji.trim();
    if (!trimmed) return null;
    return { emoji: trimmed, isCustom: /^:[A-Za-z0-9_~]+:$/.test(trimmed) };
  }
  if (emoji && typeof emoji === 'object') {
    const obj = emoji as Record<string, unknown>;
    const id = obj.id === null || obj.id === undefined ? '' : String(obj.id);
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (id && id !== '0') {
      if (!name) return { emoji: `:custom:${id}:`, isCustom: true };
      return { emoji: `:${name}:`, isCustom: true };
    }
    if (name) return { emoji: name, isCustom: false };
  }
  return null;
}

export function parseReactionList(raw: unknown): ReactionMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: ReactionMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const em = normalizeReactionEmoji(rec.emoji);
    const count = toNonNegativeInt(rec.count);
    if (em && count > 0) out.push({ emoji: em.emoji, count, isCustom: em.isCustom });
  }
  return out;
}

/** Deterministic synthetic message key for exports without message ids. */
export function syntheticDedupeKey(parts: {
  channel: string | null;
  authorId: string | null;
  authorName: string;
  timestamp: number;
  content: string;
  attachmentNames: string[];
}): string {
  const payload = [
    parts.channel ?? '',
    parts.authorId ?? '',
    parts.authorName.trim().toLowerCase(),
    String(parts.timestamp),
    parts.content,
    parts.attachmentNames.join(','),
  ].join('\u241f');
  return `syn:${hashString(payload)}`;
}

/** Read a human-written call length such as "1 hour 12 minutes" or "less than a minute". */
export function callDurationFromText(text: string): number | null {
  const t = text.toLowerCase();
  if (!/\bcall\b/.test(t)) return null;
  const hours = /(\d+)\s*h(?:ou)?rs?/.exec(t);
  const minutes = /(\d+)\s*m(?:in(?:ute)?s?)?\b/.exec(t);
  const seconds = /(\d+)\s*s(?:ec(?:ond)?s?)?\b/.exec(t);
  let ms = 0;
  if (hours) ms += Number(hours[1]) * 3_600_000;
  if (minutes) ms += Number(minutes[1]) * 60_000;
  if (seconds) ms += Number(seconds[1]) * 1000;
  if (ms > 0) return Math.min(ms, 24 * 3_600_000);
  if (/less than a minute|a few seconds/.test(t)) return 30_000;
  return null;
}

export function titleCaseChannelName(name: string | null): string | null {
  if (!name) return null;
  return name;
}
