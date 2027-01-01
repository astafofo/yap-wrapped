/**
 * Shared vocabulary for Canvas share cards: types, themes, canvas-safe text helpers
 * and the handful of editorial primitives (Yap mark, burst, barcode, crop marks).
 *
 * Everything is plain Canvas 2D + locally hosted fonts. No images, no network.
 */

import { anonymisedLabel } from '../lib/format';
import type { AnalysisResult, ParticipantSummary } from '../analytics/types';
import type { AwardResult } from '../awards/types';

/* ------------------------------------------------------------------------- */
/*  Public types                                                             */
/* ------------------------------------------------------------------------- */

export type CardType = 'award' | 'participant' | 'group' | 'recap';
export type CardFormat = 'square' | 'story' | 'landscape';
export type CardTheme = 'paper' | 'ink' | 'cobalt' | 'lavender';
export type AwardAccent = 'lime' | 'lavender' | 'coral' | 'cobalt';

export interface CardQuote {
  /** Plain-text message body as parsed from the export. */
  text: string;
  /** Author key when known — used for anonymisation and custom names. */
  authorKey: string | null;
  authorName: string;
  timestamp: number | null;
}

export interface CardOptions {
  type: CardType;
  format: CardFormat;
  theme: CardTheme;
  awardId: string | null;
  participantKey: string | null;
  anonymise: boolean;
  /** Raw custom display names keyed by participant key. Applied even when anonymising. */
  customNames: Record<string, string>;
  hideSensitive: boolean;
  quote: CardQuote | null;
}

export const CARD_FORMATS: Record<CardFormat, { width: number; height: number; label: string; ratio: string }> = {
  square: { width: 1080, height: 1080, label: 'Square', ratio: '1:1 · 1080 × 1080' },
  story: { width: 1080, height: 1920, label: 'Story', ratio: '9:16 · 1080 × 1920' },
  landscape: { width: 1600, height: 900, label: 'Landscape', ratio: '16:9 · 1600 × 900' },
};

export const CARD_FORMAT_ORDER: CardFormat[] = ['square', 'story', 'landscape'];

export const CARD_TYPES: { id: CardType; label: string; blurb: string }[] = [
  { id: 'recap', label: 'Overall recap', blurb: 'The whole chat at a glance.' },
  { id: 'award', label: 'Award', blurb: 'One award, one winner, one reason.' },
  { id: 'participant', label: 'Participant', blurb: 'One person’s year in the chat.' },
  { id: 'group', label: 'Group summary', blurb: 'The chat by the numbers.' },
];

export const CARD_TYPE_ORDER: CardType[] = ['recap', 'award', 'participant', 'group'];

export interface CardThemeSpec {
  id: CardTheme;
  label: string;
  blurb: string;
  /** Outer frame colour (the rounded border around the card sheet). */
  bg: string;
  /** Inner sheet colour — every piece of content is drawn on this. */
  sheet: string;
  /** Soft fill used by stat tiles and quote blocks. */
  tile: string;
  ink: string;
  accent: string;
  accentInk: string;
  secondary: string;
  muted: string;
  rule: string;
  chart: [string, string, string, string, string, string];
}

export const CARD_THEMES: Record<CardTheme, CardThemeSpec> = {
  paper: {
    id: 'paper',
    label: 'Newsprint',
    blurb: 'Warm paper with a highlighter accent.',
    bg: '#f0e9d8',
    sheet: '#fffdf8',
    tile: '#f4eedf',
    ink: '#141414',
    accent: '#d4f54a',
    accentInk: '#141414',
    secondary: '#ff6259',
    muted: '#6b6558',
    rule: 'rgba(20, 20, 20, 0.10)',
    chart: ['#141414', '#ff6259', '#4055ed', '#35c4ad', '#bba5f4', '#d4f54a'],
  },
  ink: {
    id: 'ink',
    label: 'After Hours',
    blurb: 'Midnight card with lime highlights.',
    bg: '#0e0e11',
    sheet: '#1d1d22',
    tile: '#2a2a31',
    ink: '#f6f3eb',
    accent: '#d4f54a',
    accentInk: '#141414',
    secondary: '#bba5f4',
    muted: '#b8b3a6',
    rule: 'rgba(246, 243, 235, 0.12)',
    chart: ['#f6f3eb', '#d4f54a', '#bba5f4', '#ff6259', '#8cc8ff', '#35c4ad'],
  },
  cobalt: {
    id: 'cobalt',
    label: 'Electric',
    blurb: 'Cobalt frame around a cream sheet.',
    bg: '#4055ed',
    sheet: '#fffdf8',
    tile: '#ece8ff',
    ink: '#141414',
    accent: '#d4f54a',
    accentInk: '#141414',
    secondary: '#ff6259',
    muted: '#57536b',
    rule: 'rgba(20, 20, 20, 0.10)',
    chart: ['#141414', '#ff6259', '#4055ed', '#35c4ad', '#bba5f4', '#d4f54a'],
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender Hour',
    blurb: 'Soft lavender frame around a cream sheet.',
    bg: '#bba5f4',
    sheet: '#fffdf8',
    tile: '#f1e7ff',
    ink: '#141414',
    accent: '#d4f54a',
    accentInk: '#141414',
    secondary: '#ff6259',
    muted: '#625a72',
    rule: 'rgba(20, 20, 20, 0.10)',
    chart: ['#141414', '#bba5f4', '#d4f54a', '#ff6259', '#4055ed', '#35c4ad'],
  },
};

export const CARD_THEME_ORDER: CardTheme[] = ['paper', 'ink', 'cobalt', 'lavender'];

export const DEFAULT_CARD_OPTIONS: CardOptions = {
  type: 'recap',
  format: 'square',
  theme: 'paper',
  awardId: null,
  participantKey: null,
  anonymise: false,
  customNames: {},
  hideSensitive: true,
  quote: null,
};

export function defaultCardOptions(analysis?: AnalysisResult): CardOptions {
  if (!analysis) return { ...DEFAULT_CARD_OPTIONS };
  return {
    ...DEFAULT_CARD_OPTIONS,
    awardId:
      analysis.awards.results.find((a) => a.status === 'awarded' && !a.sensitive)?.id ??
      analysis.awards.results.find((a) => a.status === 'awarded')?.id ??
      null,
    participantKey: analysis.participants[0]?.key ?? null,
  };
}

/* ------------------------------------------------------------------------- */
/*  Subject + privacy resolution (pure, unit-testable)                       */
/* ------------------------------------------------------------------------- */

export interface ResolvedCard {
  award: AwardResult | null;
  participant: ParticipantSummary | null;
}

export function isAwardShareable(award: AwardResult, hideSensitive: boolean): boolean {
  return award.status === 'awarded' && (!hideSensitive || !award.sensitive);
}

export function findAward(analysis: AnalysisResult, awardId: string | null): AwardResult | null {
  if (!awardId) return null;
  return analysis.awards.results.find((a) => a.id === awardId) ?? null;
}

/**
 * Decide what an "award" or "participant" card actually shows. Never returns a skipped
 * award; never returns a sensitive award while sensitive stats are hidden.
 */
export function resolveCardSubject(analysis: AnalysisResult, options: CardOptions): ResolvedCard {
  let award: AwardResult | null = null;
  if (options.type === 'award') {
    const shareable = analysis.awards.results.filter((a) => isAwardShareable(a, options.hideSensitive));
    award = shareable.find((a) => a.id === options.awardId) ?? shareable[0] ?? null;
  }
  let participant: ParticipantSummary | null = null;
  if (options.type === 'participant') {
    participant = analysis.participants.find((p) => p.key === options.participantKey) ?? analysis.participants[0] ?? null;
  }
  return { award, participant };
}

/** Display name for a participant key, honouring custom names first and then anonymisation. */
export function displayNameFor(
  analysis: Pick<AnalysisResult, 'participants'>,
  key: string | null,
  fallback: string,
  options: Pick<CardOptions, 'anonymise' | 'customNames'>,
): string {
  const custom = key ? options.customNames[key]?.trim() : '';
  if (custom) return custom;
  if (options.anonymise) {
    if (!key) return fallback;
    const index = analysis.participants.findIndex((p) => p.key === key);
    return anonymisedLabel(index >= 0 ? index : 0);
  }
  return fallback;
}

/** Winner names for an award, resolved for privacy. Tied winners are joined naturally. */
export function awardWinnerNames(analysis: AnalysisResult, award: AwardResult, options: CardOptions): string[] {
  return award.winners.map((w) => displayNameFor(analysis, w.participantKey, w.name, options));
}

/* ------------------------------------------------------------------------- */
/*  Geometry                                                                 */
/* ------------------------------------------------------------------------- */

export interface Frame {
  w: number;
  h: number;
  /** Content margin: outer frame inset + sheet padding. */
  m: number;
  /** Inset of the rounded sheet from the canvas edge. */
  sheetInset: number;
  sheetRadius: number;
  isWide: boolean;
  isTall: boolean;
  contentTop: number;
  contentBottom: number;
  left: number;
  right: number;
  contentW: number;
  headerTop: number;
  headerRule: number;
  footerRule: number;
  footerBase: number;
}

/**
 * Geometry for each format. The card is an outer frame (`bg`) with an inset rounded sheet
 * (`sheet`). `left/right/contentTop/contentBottom` describe the safe text area inside the
 * sheet; `headerTop` sits inside the sheet too.
 */
export function frameFor(format: CardFormat): Frame {
  const { width: w, height: h } = CARD_FORMATS[format];
  if (format === 'landscape') {
    const sheetInset = 32;
    const m = sheetInset + 56;
    return {
      w,
      h,
      m,
      sheetInset,
      sheetRadius: 52,
      isWide: true,
      isTall: false,
      contentTop: 144,
      contentBottom: 800,
      left: m,
      right: w - m,
      contentW: w - m * 2,
      headerTop: 72,
      headerRule: 128,
      footerRule: 834,
      footerBase: 860,
    };
  }
  if (format === 'story') {
    const sheetInset = 40;
    const m = sheetInset + 64;
    return {
      w,
      h,
      m,
      sheetInset,
      sheetRadius: 68,
      isWide: false,
      isTall: true,
      contentTop: 190,
      contentBottom: 1814,
      left: m,
      right: w - m,
      contentW: w - m * 2,
      headerTop: 100,
      headerRule: 162,
      footerRule: 1850,
      footerBase: 1880,
    };
  }
  const sheetInset = 40;
  const m = sheetInset + 60;
  return {
    w,
    h,
    m,
    sheetInset,
    sheetRadius: 64,
    isWide: false,
    isTall: false,
    contentTop: 174,
    contentBottom: 978,
    left: m,
    right: w - m,
    contentW: w - m * 2,
    headerTop: 98,
    headerRule: 156,
    footerRule: 1000,
    footerBase: 1030,
  };
}

/* ------------------------------------------------------------------------- */
/*  Colours                                                                  */
/* ------------------------------------------------------------------------- */

/** Spot colour for the four award accents, adjusted to stay readable on each theme. */
export function spotFor(theme: CardThemeSpec, accent: AwardAccent): { bg: string; ink: string } {
  const dark = '#141414';
  const light = '#fffdf7';
  if (accent === 'coral') return { bg: '#ff6259', ink: dark };
  if (accent === 'lime') return { bg: '#d4f54a', ink: dark };
  if (accent === 'lavender') return { bg: '#bba5f4', ink: dark };
  // cobalt: keep contrast when the card stock is already blue or purple.
  if (theme.id === 'cobalt') return { bg: '#d4f54a', ink: dark };
  if (theme.id === 'lavender') return { bg: dark, ink: light };
  return { bg: '#4055ed', ink: light };
}

export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const r = Number.parseInt(h.slice(0, 2), 16);
  const g = Number.parseInt(h.slice(2, 4), 16);
  const b = Number.parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ------------------------------------------------------------------------- */
/*  Fonts                                                                    */
/* ------------------------------------------------------------------------- */

export const FONT = {
  /** Syne carries the wordmark. */
  brand: (size: number, weight = 800): string => `${weight} ${size}px 'Syne Variable', 'Arial Black', sans-serif`,
  /** Bricolage Grotesque: headlines, big numbers and accent copy. */
  display: (size: number, weight = 800): string =>
    `${weight} ${size}px 'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Segoe UI', sans-serif`,
  body: (size: number, weight = 500): string => `${weight} ${size}px 'Space Grotesk Variable', 'Segoe UI', sans-serif`,
  mono: (size: number, weight = 500): string =>
    `${weight} ${size}px 'JetBrains Mono Variable', Consolas, 'Courier New', monospace`,
};

const FONT_PROBES: string[] = [
  "800 48px 'Syne Variable'",
  "800 48px 'Bricolage Grotesque Variable'",
  "700 48px 'Bricolage Grotesque Variable'",
  "600 48px 'Bricolage Grotesque Variable'",
  "500 48px 'Bricolage Grotesque Variable'",
  "700 48px 'Space Grotesk Variable'",
  "600 48px 'Space Grotesk Variable'",
  "500 48px 'Space Grotesk Variable'",
  "400 48px 'Space Grotesk Variable'",
  "700 48px 'JetBrains Mono Variable'",
  "500 48px 'JetBrains Mono Variable'",
];

/** Ask the browser to load every face the cards use before the first draw. */
export async function ensureCardFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all(FONT_PROBES.map((spec) => document.fonts.load(spec, 'AaBb09@#¶')));
    await document.fonts.ready;
  } catch {
    // Font loading API unavailable or blocked: Canvas falls back to the declared stacks.
  }
}

/* ------------------------------------------------------------------------- */
/*  Text helpers                                                             */
/* ------------------------------------------------------------------------- */

export function setType(
  ctx: CanvasRenderingContext2D,
  font: string,
  color: string,
  baseline: CanvasTextBaseline = 'alphabetic',
): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = baseline;
  ctx.textAlign = 'left';
}

/** Draw text with manual letter-spacing. Returns the drawn width. */
export function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right' = 'left',
): number {
  const chars = Array.from(text);
  let total = 0;
  const widths: number[] = [];
  for (const ch of chars) {
    const w = ctx.measureText(ch).width;
    widths.push(w);
    total += w + tracking;
  }
  total -= tracking;
  let cursor = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  const previousAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i]!, cursor, y);
    cursor += widths[i]! + tracking;
  }
  ctx.textAlign = previousAlign;
  return total;
}

export function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  const chars = Array.from(text);
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width + tracking;
  return Math.max(0, total - tracking);
}

/** Fit a single line by trimming characters and appending an ellipsis. */
export function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1) {
    chars.pop();
    const candidate = `${chars.join('').trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) return candidate;
  }
  return '…';
}

/** Word-wrap `text` to `maxWidth`. Long words are broken by character. Never returns []. */
export function wrapText(ctx: CanvasRenderingContext2D, raw: string, maxWidth: number): string[] {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current) {
      lines.push(current);
      current = '';
    }
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    pushCurrent();
    if (ctx.measureText(word).width <= maxWidth) {
      current = word;
      continue;
    }
    // A word wider than the line: hard-break it by character.
    let chunk = '';
    for (const ch of Array.from(word)) {
      if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
  }
  pushCurrent();
  return lines.length ? lines : [''];
}

/** Wrap and clamp to `maxLines`; the last line gets an ellipsis when text is dropped. */
export function wrapClamped(ctx: CanvasRenderingContext2D, raw: string, maxWidth: number, maxLines: number): string[] {
  const lines = wrapText(ctx, raw, maxWidth);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(ctx, kept[maxLines - 1]!, maxWidth);
  return kept;
}

export interface FitBlock {
  size: number;
  lines: string[];
  lineHeight: number;
  height: number;
}

/**
 * Find the largest font size in [minSize, maxSize] at which `text` wraps into at most
 * `maxLines` lines of `maxWidth`. Lines are ellipsised only if even `minSize` overflows.
 */
export function fitBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: {
    font: (size: number) => string;
    maxWidth: number;
    maxLines: number;
    maxSize: number;
    minSize: number;
    lineHeight: number;
  },
): FitBlock {
  const { font, maxWidth, maxLines, maxSize, minSize, lineHeight } = opts;
  let lo = Math.min(minSize, maxSize);
  let hi = maxSize;
  let best: FitBlock | null = null;
  let bestSize = lo;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    ctx.font = font(mid);
    const lines = wrapText(ctx, text, maxWidth);
    if (lines.length <= maxLines) {
      best = { size: mid, lines, lineHeight: mid * lineHeight, height: 0 };
      bestSize = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best) {
    const lh = bestSize * lineHeight;
    return { size: bestSize, lines: best.lines, lineHeight: lh, height: best.lines.length * lh };
  }
  ctx.font = font(minSize);
  const lines = wrapClamped(ctx, text, maxWidth, maxLines);
  const lh = minSize * lineHeight;
  return { size: minSize, lines, lineHeight: lh, height: lines.length * lh };
}

/** Draw the lines of an already-fitted block. Returns the y just below the block. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  firstBaseline: number,
  lineHeight: number,
  align: CanvasTextAlign = 'left',
): number {
  const previous = ctx.textAlign;
  ctx.textAlign = align;
  let y = firstBaseline;
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  ctx.textAlign = previous;
  return firstBaseline + lines.length * lineHeight;
}

/* ------------------------------------------------------------------------- */
/*  Rounded shapes and pills                                                 */
/* ------------------------------------------------------------------------- */

/** Trace a rounded-rectangle path (manual arcs so older canvas engines behave). */
export function roundRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r);
  c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h);
  c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r);
  c.arcTo(x, y, x + r, y, r);
  c.closePath();
}

/** Fill (and optionally stroke) a rounded rectangle. */
export function fillRoundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  stroke?: string,
  lineWidth = 2,
): void {
  c.save();
  roundRectPath(c, x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lineWidth;
    c.stroke();
  }
  c.restore();
}

export interface PillOpts {
  bg: string;
  ink: string;
  fontSize?: number;
  weight?: number;
  padX?: number;
  padY?: number;
  align?: 'left' | 'right' | 'center';
  maxWidth?: number;
  font?: 'body' | 'display';
}

/** Width a pill will occupy for `text`. */
export function pillWidth(c: CanvasRenderingContext2D, text: string, opts: PillOpts): number {
  const fontSize = opts.fontSize ?? 24;
  const padX = opts.padX ?? Math.round(fontSize * 0.95);
  c.save();
  c.font = opts.font === 'display' ? FONT.display(fontSize, opts.weight ?? 800) : FONT.body(fontSize, opts.weight ?? 700);
  let label = text;
  if (opts.maxWidth !== undefined) {
    label = ellipsize(c, text, Math.max(20, opts.maxWidth - padX * 2));
  }
  const w = c.measureText(label).width + padX * 2;
  c.restore();
  return w;
}

/**
 * Draw a soft rounded label. `(x, y)` is the top-left for `align: 'left'`, the top-right corner
 * for `'right'`, and the top-centre for `'center'`. Returns the full pill size.
 */
export function drawPill(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: PillOpts,
): { w: number; h: number } {
  const fontSize = opts.fontSize ?? 24;
  const padX = opts.padX ?? Math.round(fontSize * 0.95);
  const padY = opts.padY ?? Math.round(fontSize * 0.52);
  c.save();
  c.font = opts.font === 'display' ? FONT.display(fontSize, opts.weight ?? 800) : FONT.body(fontSize, opts.weight ?? 700);
  let label = text;
  if (opts.maxWidth !== undefined) label = ellipsize(c, text, Math.max(20, opts.maxWidth - padX * 2));
  const textW = c.measureText(label).width;
  const w = textW + padX * 2;
  const h = fontSize + padY * 2;
  const left = opts.align === 'right' ? x - w : opts.align === 'center' ? x - w / 2 : x;
  fillRoundRect(c, left, y, w, h, h / 2, opts.bg);
  c.fillStyle = opts.ink;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillText(label, left + padX, y + h / 2 + fontSize * 0.05);
  c.restore();
  return { w, h };
}

/* ------------------------------------------------------------------------- */
/*  Editorial primitives                                                     */
/* ------------------------------------------------------------------------- */

/** The Yap Mark drawn as a filled circle with a wedge mouth and three sound ticks. */
export function drawYapMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  color: string,
  ticks = true,
  tickColor: string = color,
): void {
  const s = width / 72;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(30, 32);
  ctx.lineTo(50.35, 44.72);
  ctx.arc(30, 32, 24, 0.5586, Math.PI * 2 - 0.5586, false);
  ctx.closePath();
  ctx.fill();
  if (ticks) {
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(62, 21);
    ctx.lineTo(69, 21);
    ctx.moveTo(63, 32);
    ctx.lineTo(72, 32);
    ctx.moveTo(62, 43);
    ctx.lineTo(69, 43);
    ctx.stroke();
  }
  ctx.restore();
}

/** Eight-point editorial asterisk. */
export function drawBurst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  points = 8,
): void {
  const scale = size / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < points; i += 1) {
    const angle = (Math.PI * 2 * i) / points;
    const half = (Math.PI / points) * 0.42;
    ctx.moveTo(Math.cos(angle - half) * 14 * scale, Math.sin(angle - half) * 14 * scale);
    ctx.lineTo(Math.cos(angle) * 48 * scale, Math.sin(angle) * 48 * scale);
    ctx.lineTo(Math.cos(angle + half) * 14 * scale, Math.sin(angle + half) * 14 * scale);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

const BARCODE_BARS = [
  2, 1, 3, 1, 2, 2, 1, 4, 1, 2, 1, 1, 3, 2, 1, 2, 4, 1, 1, 3, 1, 2, 2, 1, 3, 1, 4, 1, 2, 1, 2, 3, 1, 1, 2, 4, 1, 2,
  1, 3,
];

export function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  const total = BARCODE_BARS.reduce((sum, n) => sum + n, 0);
  const unit = width / total;
  ctx.save();
  ctx.fillStyle = color;
  let cursor = x;
  for (let i = 0; i < BARCODE_BARS.length; i += 1) {
    const w = BARCODE_BARS[i]! * unit;
    if (i % 2 === 0) ctx.fillRect(cursor, y, w, height);
    cursor += w;
  }
  ctx.restore();
}

export function drawRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  width = 2,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export function drawCropMarks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  inset: number,
  len: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // top-left
  ctx.moveTo(inset, inset + len);
  ctx.lineTo(inset, inset);
  ctx.lineTo(inset + len, inset);
  // top-right
  ctx.moveTo(w - inset - len, inset);
  ctx.lineTo(w - inset, inset);
  ctx.lineTo(w - inset, inset + len);
  // bottom-right
  ctx.moveTo(w - inset, h - inset - len);
  ctx.lineTo(w - inset, h - inset);
  ctx.lineTo(w - inset - len, h - inset);
  // bottom-left
  ctx.moveTo(inset + len, h - inset);
  ctx.lineTo(inset, h - inset);
  ctx.lineTo(inset, h - inset - len);
  ctx.stroke();
  ctx.restore();
}

/** Deterministic halftone dot field. Dots are omitted pseudo-randomly for a printed texture. */
export function drawDotGrid(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  gap: number,
  radius: number,
  color: string,
  alpha: number,
  seed = 7,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  let state = (seed * 2654435761) >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let py = y; py <= y + h; py += gap) {
    for (let px = x; px <= x + w; px += gap) {
      const r = next();
      if (r < 0.82) {
        ctx.beginPath();
        ctx.arc(px, py, radius * (0.75 + (r % 1) * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** A solid label block with tracked mono text. Returns its width. */
export function drawStamp(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { bg: string; ink: string; fontSize?: number; tracking?: number; padX?: number; padY?: number; align?: 'left' | 'right' },
): number {
  const fontSize = opts.fontSize ?? 18;
  const tracking = opts.tracking ?? 1.6;
  const padX = opts.padX ?? 14;
  const padY = opts.padY ?? 10;
  ctx.save();
  ctx.font = FONT.mono(fontSize, 700);
  const textW = trackedWidth(ctx, text, tracking);
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const left = opts.align === 'right' ? x - boxW : x;
  ctx.fillStyle = opts.bg;
  ctx.fillRect(left, y, boxW, boxH);
  ctx.fillStyle = opts.ink;
  ctx.textBaseline = 'middle';
  drawTracked(ctx, text, left + padX, y + boxH / 2 + 1, tracking);
  ctx.restore();
  return boxW;
}

/** Draw a line of mono eyebrow text, clamped with an ellipsis. */
export function drawEyebrow(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { color: string; fontSize?: number; tracking?: number; maxWidth?: number; align?: 'left' | 'right' },
): void {
  const fontSize = opts.fontSize ?? 17;
  const tracking = opts.tracking ?? 1.8;
  ctx.save();
  ctx.font = FONT.mono(fontSize, 700);
  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'alphabetic';
  const label = opts.maxWidth ? ellipsizeSpaced(ctx, text, opts.maxWidth, tracking) : text;
  drawTracked(ctx, label, x, y, tracking, opts.align ?? 'left');
  ctx.restore();
}

function ellipsizeSpaced(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, tracking: number): string {
  if (trackedWidth(ctx, text, tracking) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1) {
    chars.pop();
    const candidate = `${chars.join('').trimEnd()}…`;
    if (trackedWidth(ctx, candidate, tracking) <= maxWidth) return candidate;
  }
  return '…';
}
