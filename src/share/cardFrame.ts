/** Shared card chrome (rounded sheet + header), text fitting and quote tiles. */

import type { AnalysisResult, ParticipantSummary } from '../analytics/types';
import type { AwardResult } from '../awards/types';
import { formatDateRange, formatTimestamp } from '../lib/format';
import {
  FONT,
  displayNameFor,
  drawPill,
  drawYapMark,
  ellipsize,
  fillRoundRect,
  fitBlock,
  pillWidth,
  setType,
} from './cardKit';
import type { CardOptions, CardQuote, CardThemeSpec, FitBlock, Frame } from './cardKit';

export interface RenderCtx {
  c: CanvasRenderingContext2D;
  f: Frame;
  th: CardThemeSpec;
  analysis: AnalysisResult;
  options: CardOptions;
}

/* ------------------------------------------------------------------------- */
/*  Small value helpers                                                      */
/* ------------------------------------------------------------------------- */

export function joinNames(names: string[]): string {
  if (names.length === 0) return 'Nobody';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/** Make raw Discord markdown / mention syntax presentable on a card. */
export function cleanQuoteText(raw: string): string {
  return raw
    .replace(/<a?:([a-zA-Z0-9_~]+):\d+>/g, ':$1:')
    .replace(/<@!?\d+>/g, '@user')
    .replace(/<@&\d+>/g, '@role')
    .replace(/<#\d+>/g, '#channel')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/\*\*|__|~~|`{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function usableQuote(options: CardOptions): CardQuote | null {
  const q = options.quote;
  if (!q) return null;
  return cleanQuoteText(q.text).length > 0 ? q : null;
}

export function spanLabel(analysis: AnalysisResult): string {
  const o = analysis.overview;
  if (!o.firstDate || !o.lastDate) return 'All dates';
  return formatDateRange(o.firstDate, o.lastDate) || 'All dates';
}

/** Turn an UPPERCASE category label into sentence case ("VOLUME AWARD" → "Volume award"). */
export function sentenceCase(text: string): string {
  const lower = text.toLocaleLowerCase('en');
  return lower.length > 0 ? lower[0]!.toLocaleUpperCase('en') + lower.slice(1) : lower;
}

/* ------------------------------------------------------------------------- */
/*  Fit + draw helpers                                                       */
/* ------------------------------------------------------------------------- */

/** Draw a fitted block whose top edge is `top`. Returns the y just below the block. */
export function drawFitted(
  c: CanvasRenderingContext2D,
  fit: FitBlock,
  x: number,
  top: number,
  fontFn: (size: number) => string,
  color: string,
  align: CanvasTextAlign = 'left',
): number {
  setType(c, fontFn(fit.size), color);
  const previous = c.textAlign;
  c.textAlign = align;
  let y = top + fit.size * 0.8;
  for (const line of fit.lines) {
    c.fillText(line, x, y);
    y += fit.lineHeight;
  }
  c.textAlign = previous;
  return top + fit.height;
}

export function fittedWidth(c: CanvasRenderingContext2D, fit: FitBlock, fontFn: (size: number) => string): number {
  c.font = fontFn(fit.size);
  let max = 0;
  for (const line of fit.lines) max = Math.max(max, c.measureText(line).width);
  return max;
}

export function fitDisplay(
  c: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize = 34,
  weight = 800,
  lineHeight = 0.95,
): FitBlock {
  return fitBlock(c, text, {
    font: (s) => FONT.display(s, weight),
    maxWidth,
    maxLines,
    maxSize,
    minSize,
    lineHeight,
  });
}

/** Softer Bricolage weight for taglines, commentary and quotes. */
export function fitAccent(
  c: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize = 24,
  weight = 600,
): FitBlock {
  return fitBlock(c, text, {
    font: (s) => FONT.display(s, weight),
    maxWidth,
    maxLines,
    maxSize,
    minSize,
    lineHeight: 1.28,
  });
}

export function fitBody(
  c: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize = 18,
  weight = 500,
): FitBlock {
  return fitBlock(c, text, {
    font: (s) => FONT.body(s, weight),
    maxWidth,
    maxLines,
    maxSize,
    minSize,
    lineHeight: 1.38,
  });
}

/* ------------------------------------------------------------------------- */
/*  Chrome: rounded sheet + compact header                                   */
/* ------------------------------------------------------------------------- */

export function drawChrome(ctx: RenderCtx): void {
  const { c, f, th, analysis } = ctx;

  // Rounded sheet inset from the colourful frame.
  fillRoundRect(
    c,
    f.sheetInset,
    f.sheetInset,
    f.w - f.sheetInset * 2,
    f.h - f.sheetInset * 2,
    f.sheetRadius,
    th.sheet,
  );

  // Header: mark + wordmark on the left, chat title (and demo pill) on the right.
  const markSize = f.isWide ? 32 : f.isTall ? 40 : 36;
  drawYapMark(c, f.left, f.headerTop, markSize, th.ink, true, th.secondary);
  const base = f.headerTop + markSize * 0.72;
  const wordX = f.left + markSize * 1.24;
  const yapSize = Math.round(markSize * 0.98);
  setType(c, FONT.brand(yapSize, 800), th.ink);
  c.fillText('yap', wordX, base);
  const yapW = c.measureText('yap').width;
  setType(c, FONT.brand(Math.round(yapSize * 0.9), 800), th.ink);
  c.fillText('wrapped', wordX + yapW + yapSize * 0.13, base);

  // Right side: optional demo pill, then the chat title.
  const titleSize = f.isWide ? 19 : f.isTall ? 23 : 21;
  let titleRight = f.right;
  if (analysis.meta.demo) {
    const pOpts = { bg: th.accent, ink: th.accentInk, fontSize: f.isWide ? 16 : 19 };
    const pw = pillWidth(c, 'Demo chat', pOpts);
    const pillH = pOpts.fontSize + Math.round(pOpts.fontSize * 0.52) * 2;
    drawPill(c, 'Demo chat', f.right, base - pillH * 0.62, { ...pOpts, align: 'right' });
    titleRight = f.right - pw - 16;
  }

  const title = (analysis.meta.title || 'Conversation').replace(/\s+/g, ' ').trim();
  const maxTitleW = f.contentW * 0.44;
  setType(c, FONT.body(titleSize, 600), th.muted);
  const label = ellipsize(c, title, maxTitleW);
  c.textAlign = 'right';
  c.fillText(label, titleRight, base);
  c.textAlign = 'left';
}

/* ------------------------------------------------------------------------- */
/*  Tag row: coloured pill on the left + quiet meta line on the right        */
/* ------------------------------------------------------------------------- */

export function drawTagRow(
  ctx: RenderCtx,
  label: string,
  rightText: string | null,
  opts: { bg?: string; ink?: string; rightEdge?: number } = {},
): number {
  const { c, f, th } = ctx;
  const fontSize = f.isWide ? 18 : f.isTall ? 23 : 21;
  const padX = Math.round(fontSize * 0.95);
  const padY = Math.round(fontSize * 0.5);
  const pill = drawPill(c, label, f.left, f.contentTop, {
    bg: opts.bg ?? th.accent,
    ink: opts.ink ?? th.accentInk,
    fontSize,
    padX,
    padY,
    maxWidth: f.contentW * 0.62,
  });
  const edge = opts.rightEdge ?? f.right;
  if (rightText) {
    setType(c, FONT.body(fontSize - 1, 500), th.muted);
    c.textAlign = 'right';
    c.fillText(ellipsize(c, rightText, Math.max(40, edge - f.left - pill.w - 24)), edge, f.contentTop + pill.h * 0.5 + fontSize * 0.34);
    c.textAlign = 'left';
  }
  return f.contentTop + pill.h;
}

/* ------------------------------------------------------------------------- */
/*  Quote tile                                                               */
/* ------------------------------------------------------------------------- */

interface QuoteLayoutOpts {
  width: number;
  size: number;
  maxLines: number;
}

const QUOTE_BAR = 8;
const QUOTE_BAR_GAP = 22;

function quotePad(size: number): { padX: number; padY: number; attrSize: number } {
  return {
    padX: Math.max(28, Math.round(size * 0.78)),
    padY: Math.max(28, Math.round(size * 0.74)),
    attrSize: Math.max(18, Math.min(26, Math.round(size * 0.46))),
  };
}

function quoteTextWidth(width: number, size: number): number {
  const { padX } = quotePad(size);
  return width - padX * 2 - QUOTE_BAR - QUOTE_BAR_GAP;
}

function fitQuote(quote: CardQuote, c: CanvasRenderingContext2D, opts: QuoteLayoutOpts): FitBlock | null {
  const text = cleanQuoteText(quote.text);
  if (!text) return null;
  return fitBlock(c, `“${text}”`, {
    font: (s) => FONT.display(s, 600),
    maxWidth: quoteTextWidth(opts.width, opts.size),
    maxLines: opts.maxLines,
    maxSize: opts.size,
    minSize: Math.max(22, Math.round(opts.size * 0.72)),
    lineHeight: 1.3,
  });
}

/** Exact height that `drawQuoteBlock` will occupy (0 when there is no text). */
export function quoteBlockHeight(ctx: RenderCtx, quote: CardQuote, opts: QuoteLayoutOpts): number {
  const fit = fitQuote(quote, ctx.c, opts);
  if (!fit) return 0;
  const { padY, attrSize } = quotePad(opts.size);
  return padY + fit.height + 18 + attrSize + padY;
}

export function drawQuoteBlock(
  ctx: RenderCtx,
  quote: CardQuote,
  opts: QuoteLayoutOpts & {
    x: number;
    top: number;
    bg?: string;
    color?: string;
    barColor?: string;
    mutedColor?: string;
  },
): number {
  const { c, th, analysis, options } = ctx;
  const fit = fitQuote(quote, c, opts);
  if (!fit) return opts.top;
  const { padX, padY, attrSize } = quotePad(opts.size);
  const h = padY + fit.height + 18 + attrSize + padY;

  fillRoundRect(c, opts.x, opts.top, opts.width, h, 30, opts.bg ?? th.tile);

  const barX = opts.x + padX;
  const textX = barX + QUOTE_BAR + QUOTE_BAR_GAP;
  c.save();
  c.fillStyle = opts.barColor ?? th.secondary;
  const barH = Math.max(24, fit.height - 2);
  fillRoundRect(c, barX, opts.top + padY + 4, QUOTE_BAR, barH, QUOTE_BAR / 2, opts.barColor ?? th.secondary);
  c.restore();

  const after = drawFitted(c, fit, textX, opts.top + padY, (s) => FONT.display(s, 600), opts.color ?? th.ink);

  const who = displayNameFor(analysis, quote.authorKey, quote.authorName, options);
  const when =
    quote.timestamp != null
      ? ` · ${formatTimestamp(quote.timestamp, analysis.meta.timezone, { year: false })}`
      : '';
  setType(c, FONT.body(attrSize, 600), opts.mutedColor ?? th.muted);
  c.fillText(ellipsize(c, `— ${who}${when}`, quoteTextWidth(opts.width, opts.size)), textX, after + 18 + attrSize * 0.8);
  return opts.top + h;
}

/** Accent that stays legible on the inverted "ink panel" used by landscape cards. */
export function panelAccent(th: CardThemeSpec): string {
  switch (th.id) {
    case 'paper':
      return '#d4f54a';
    case 'ink':
      return '#bba5f4';
    case 'cobalt':
      return '#ff6259';
    default:
      return '#d4f54a';
  }
}

/* ------------------------------------------------------------------------- */
/*  Convenience getters over an analysis                                     */
/* ------------------------------------------------------------------------- */

export interface HeadlineAward {
  award: AwardResult;
  winners: string[];
}

/** First awarded, currently shareable award (skips sensitive ones when asked). */
export function headlineAward(analysis: AnalysisResult, options: CardOptions): HeadlineAward | null {
  const award = analysis.awards.results.find((a) => a.status === 'awarded' && (!options.hideSensitive || !a.sensitive));
  if (!award) return null;
  const winners = award.winners.map((w) => displayNameFor(analysis, w.participantKey, w.name, options));
  return { award, winners };
}

export function topParticipant(analysis: AnalysisResult): ParticipantSummary | null {
  return analysis.participants[0] ?? null;
}
