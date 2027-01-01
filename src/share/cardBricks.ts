/** Reusable rounded data bricks: stat tiles, 24-hour bar strips and ranked lists. */

import { FONT, drawTracked, ellipsize, fillRoundRect, fitBlock, setType, trackedWidth } from './cardKit';
import { drawFitted } from './cardFrame';
import type { RenderCtx } from './cardFrame';

/* ------------------------------------------------------------------------- */
/*  Stat tile: label + big value + optional sub-line inside a rounded tile   */
/* ------------------------------------------------------------------------- */

export interface StatTileOpts {
  label: string;
  value: string;
  sub?: string;
  valueSize?: number;
  valueMin?: number;
  valueWeight?: number;
  valueFont?: 'display' | 'body';
  valueLines?: number;
  labelSize?: number;
  subSize?: number;
  padX?: number;
  padY?: number;
  bg?: string;
  ink?: string;
  muted?: string;
  valueColor?: string;
  radius?: number;
  align?: 'left' | 'center';
  /** Fixed tile height; content is vertically centred when given. */
  height?: number;
}

function tileFit(c: CanvasRenderingContext2D, width: number, opts: StatTileOpts) {
  const padX = opts.padX ?? 28;
  const fontFn =
    opts.valueFont === 'body'
      ? (s: number) => FONT.body(s, opts.valueWeight ?? 700)
      : (s: number) => FONT.display(s, opts.valueWeight ?? 800);
  const maxSize = opts.valueSize ?? 46;
  const fit = fitBlock(c, opts.value, {
    font: fontFn,
    maxWidth: Math.max(40, width - padX * 2),
    maxLines: opts.valueLines ?? 1,
    maxSize,
    minSize: opts.valueMin ?? Math.round(maxSize * 0.55),
    lineHeight: opts.valueLines && opts.valueLines > 1 ? 1.1 : 1.06,
  });
  return { fit, fontFn, padX };
}

/** Height `drawStatTile` needs when drawn without a fixed height. */
export function statTileHeight(c: CanvasRenderingContext2D, width: number, opts: StatTileOpts): number {
  const { fit } = tileFit(c, width, opts);
  const labelSize = opts.labelSize ?? 22;
  const subSize = opts.subSize ?? 20;
  const padY = opts.padY ?? 26;
  const contentH = labelSize + 11 + fit.height + (opts.sub ? 9 + subSize : 0);
  return contentH + padY * 2;
}

/** Draw a rounded stat tile at (x, top). Returns the tile's bottom edge. */
export function drawStatTile(
  ctx: RenderCtx,
  x: number,
  top: number,
  width: number,
  opts: StatTileOpts,
): number {
  const { c, th } = ctx;
  const { fit, fontFn, padX } = tileFit(c, width, opts);
  const labelSize = opts.labelSize ?? 22;
  const subSize = opts.subSize ?? 20;
  const padY = opts.padY ?? 26;
  const contentH = labelSize + 11 + fit.height + (opts.sub ? 9 + subSize : 0);
  const h = opts.height ?? contentH + padY * 2;
  const tileTop = top;
  const muted = opts.muted ?? th.muted;
  const ink = opts.ink ?? th.ink;

  fillRoundRect(c, x, tileTop, width, h, opts.radius ?? 30, opts.bg ?? th.tile);

  const contentTop = tileTop + (h - contentH) / 2;
  const left = opts.align === 'center' ? x + width / 2 : x + padX;

  setType(c, FONT.body(labelSize, 600), muted);
  if (opts.align === 'center') {
    c.textAlign = 'center';
    c.fillText(ellipsize(c, opts.label, width - padX * 2), left, contentTop + labelSize * 0.82);
    c.textAlign = 'left';
  } else {
    c.fillText(ellipsize(c, opts.label, width - padX * 2), left, contentTop + labelSize * 0.82);
  }

  const vTop = contentTop + labelSize + 11;
  const align = opts.align === 'center' ? 'center' : 'left';
  const after = drawFitted(c, fit, left, vTop, fontFn, opts.valueColor ?? ink, align);

  if (opts.sub) {
    setType(c, FONT.body(subSize, 500), muted);
    c.textAlign = align;
    c.fillText(ellipsize(c, opts.sub, width - padX * 2), left, after + 9 + subSize * 0.82);
    c.textAlign = 'left';
  }
  return tileTop + h;
}

/* ------------------------------------------------------------------------- */
/*  24-hour activity strip                                                   */
/* ------------------------------------------------------------------------- */

export function drawHourBars(
  ctx: RenderCtx,
  counts: number[],
  opts: {
    x: number;
    y: number;
    width: number;
    barHeight: number;
    activeHour: number | null;
    idleColor: string;
    activeColor: string;
    ruleColor: string;
    labelColor: string;
    labelSize?: number;
  },
): number {
  const { c } = ctx;
  const { x, y, width, barHeight } = opts;
  const labelSize = opts.labelSize ?? 18;
  const gap = Math.max(5, Math.round(width / 150));
  const count = 24;
  const barW = (width - gap * (count - 1)) / count;
  let max = 1;
  for (const v of counts) if (v > max) max = v;

  // Soft track under the bars.
  fillRoundRect(c, x, y + barHeight + 4, width, 3, 1.5, opts.ruleColor);

  for (let h = 0; h < count; h += 1) {
    const v = counts[h] ?? 0;
    const active = opts.activeHour === h && v > 0;
    const hgt = v > 0 ? Math.max(barW * 0.6, (v / max) * barHeight) : Math.max(3, barW * 0.22);
    const bx = x + h * (barW + gap);
    fillRoundRect(c, bx, y + barHeight - hgt, barW, hgt, barW / 2, active ? opts.activeColor : opts.idleColor);
  }

  const labelY = y + barHeight + 16 + labelSize * 0.82;
  setType(c, FONT.body(labelSize, 600), opts.labelColor);
  const marks: [number, string, CanvasTextAlign][] = [
    [0, '12am', 'left'],
    [6, '6am', 'center'],
    [12, '12pm', 'center'],
    [18, '6pm', 'center'],
    [23, '11pm', 'right'],
  ];
  for (const [hourIdx, text, align] of marks) {
    const cx = x + hourIdx * (barW + gap) + (align === 'left' ? 0 : align === 'right' ? barW : barW / 2);
    c.textAlign = align;
    c.fillText(text, cx, labelY);
  }
  c.textAlign = 'left';
  return labelY + 2;
}

/* ------------------------------------------------------------------------- */
/*  Ranked bar list (top yappers)                                            */
/* ------------------------------------------------------------------------- */

export interface RankItem {
  name: string;
  detail: string;
  value: number;
}

export function drawRankingList(
  ctx: RenderCtx,
  items: RankItem[],
  opts: {
    x: number;
    y: number;
    width: number;
    rowHeight: number;
    nameSize: number;
    detailSize?: number;
    barHeight?: number;
    ink: string;
    muted: string;
    accent: string;
    ruleColor: string;
  },
): number {
  const { c } = ctx;
  const barH = opts.barHeight ?? 10;
  const detailSize = opts.detailSize ?? 20;
  const rankCol = Math.round(opts.nameSize * 1.2);

  setType(c, FONT.body(detailSize, 600), opts.muted);
  let detailW = 0;
  for (const it of items) detailW = Math.max(detailW, c.measureText(it.detail).width);
  const nameW = Math.max(80, opts.width - rankCol - detailW - 16);

  let max = 1;
  for (const it of items) if (it.value > max) max = it.value;

  let y = opts.y;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!;
    const baseline = y + opts.nameSize * 0.84;

    setType(c, FONT.display(Math.round(opts.nameSize * 0.78), 800), i === 0 ? opts.ink : opts.muted);
    c.fillText(String(i + 1), opts.x, baseline);

    const nameFit = fitBlock(c, it.name, {
      font: (s) => FONT.display(s, 700),
      maxWidth: nameW,
      maxLines: 1,
      maxSize: opts.nameSize,
      minSize: Math.round(opts.nameSize * 0.6),
      lineHeight: 1.0,
    });
    drawFitted(c, nameFit, opts.x + rankCol, baseline - nameFit.size * 0.84, (s) => FONT.display(s, 700), opts.ink);

    setType(c, FONT.body(detailSize, 600), opts.ink);
    c.textAlign = 'right';
    c.fillText(it.detail, opts.x + opts.width, baseline);
    c.textAlign = 'left';

    const trackY = y + opts.nameSize + 13;
    const trackW = opts.width - rankCol;
    fillRoundRect(c, opts.x + rankCol, trackY, trackW, barH, barH / 2, opts.ruleColor);
    const fillW = Math.max(barH, (it.value / max) * trackW);
    fillRoundRect(c, opts.x + rankCol, trackY, fillW, barH, barH / 2, i === 0 ? opts.accent : opts.ink);

    y += opts.rowHeight;
  }
  return y;
}

/* ------------------------------------------------------------------------- */
/*  Kept for callers that only need the small label helper                   */
/* ------------------------------------------------------------------------- */

export function drawLabel(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  color: string,
  size: number,
  weight = 600,
  align: CanvasTextAlign = 'left',
): void {
  setType(c, FONT.body(size, weight), color);
  c.textAlign = align;
  c.fillText(text, x, baseline);
  c.textAlign = 'left';
}

/** Draw tracked text; re-exported so bricks can share the kit without extra imports. */
export function labelWidth(c: CanvasRenderingContext2D, text: string, size: number, weight = 600): number {
  c.save();
  c.font = FONT.body(size, weight);
  const w = c.measureText(text).width;
  c.restore();
  return w;
}

// Keep unused imports referenced for tooling that tree-shakes aggressively.
void drawTracked;
void trackedWidth;
