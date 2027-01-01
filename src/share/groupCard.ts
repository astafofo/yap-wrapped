/** Group summary share card: the chat by the numbers, led by its loudest people. */

import {
  formatDateLong,
  formatDecimal,
  formatDuration,
  formatHour,
  formatInt,
  formatPercent,
} from '../lib/format';
import { FONT, displayNameFor, ellipsize, fillRoundRect, setType, withAlpha } from './cardKit';
import {
  drawFitted,
  drawQuoteBlock,
  drawTagRow,
  fitDisplay,
  panelAccent,
  quoteBlockHeight,
  spanLabel,
  usableQuote,
} from './cardFrame';
import type { RenderCtx } from './cardFrame';
import { drawRankingList, drawStatTile, statTileHeight } from './cardBricks';
import type { RankItem, StatTileOpts } from './cardBricks';

/* ------------------------------------------------------------------------- */
/*  Shared data prep                                                         */
/* ------------------------------------------------------------------------- */

function rankItems(ctx: RenderCtx, limit: number): RankItem[] {
  const { analysis, options } = ctx;
  return [...analysis.participants]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((p) => ({
      name: displayNameFor(analysis, p.key, p.name, options),
      detail: `${formatInt(p.messages)} · ${formatPercent(p.sharePercent, 1)}`,
      value: p.messages,
    }));
}

function peopleWord(count: number): string {
  return count === 1 ? 'person' : 'people';
}

function callOrBusiestTile(ctx: RenderCtx): StatTileOpts {
  const { analysis } = ctx;
  const o = analysis.overview;
  const d = analysis.dynamics;
  if (o.callCount > 0) {
    return {
      label: 'Call time',
      value: formatDuration(o.totalCallMs),
      sub: `${formatInt(o.callCount)} ${o.callCount === 1 ? 'call' : 'calls'}`,
    };
  }
  return {
    label: 'Busiest hour',
    value: formatHour(d.busiestHour),
    sub: `${formatInt(d.hourCounts[d.busiestHour] ?? 0)} messages at peak`,
  };
}

/** Big people count + label, right-aligned and bottom-aligned to `bottomY`. */
function drawPeopleStat(
  ctx: RenderCtx,
  count: number,
  rightEdge: number,
  bottomY: number,
  size: number,
  color: string,
  muted: string,
): void {
  const { c } = ctx;
  const fit = fitDisplay(c, formatInt(count), 260, 1, size, 40, 800);
  drawFitted(c, fit, rightEdge, bottomY - size * 0.95 - 40, (s) => FONT.display(s, 800), color, 'right');
  setType(c, FONT.body(21, 600), muted);
  c.textAlign = 'right';
  c.fillText(peopleWord(count), rightEdge, bottomY - 4);
  c.textAlign = 'left';
}

function drawBusiestBanner(ctx: RenderCtx, x: number, top: number, width: number, height: number): void {
  const { c, th, analysis } = ctx;
  const bd = analysis.overview.busiestDay;
  fillRoundRect(c, x, top, width, height, 34, th.accent);
  const ink = th.accentInk;
  const padX = 32;
  setType(c, FONT.body(21, 700), withAlpha(ink, 0.72));
  c.fillText('Busiest day', x + padX, top + 38);
  if (bd) {
    const dateFit = fitDisplay(c, formatDateLong(bd.date), width - 320, 1, 44, 26);
    drawFitted(c, dateFit, x + padX, top + 53, (s) => FONT.display(s, 800), ink);
    const countFit = fitDisplay(c, formatInt(bd.count), 240, 1, 44, 26, 800);
    drawFitted(c, countFit, x + width - padX, top + 53, (s) => FONT.display(s, 800), ink, 'right');
    setType(c, FONT.body(19, 600), withAlpha(ink, 0.72));
    c.textAlign = 'right';
    c.fillText('messages', x + width - padX, top + 122);
    c.textAlign = 'left';
  } else {
    const fit = fitDisplay(c, 'No busy days yet', width - padX * 2, 1, 38, 24, 700);
    drawFitted(c, fit, x + padX, top + 60, (s) => FONT.display(s, 700), ink);
  }
}

/* ------------------------------------------------------------------------- */
/*  Square                                                                   */
/* ------------------------------------------------------------------------- */

function drawGroupSquare(ctx: RenderCtx): void {
  const { c, f, th, analysis } = ctx;
  const o = analysis.overview;
  const d = analysis.dynamics;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  const title = analysis.meta.title || 'The group chat';
  let y = drawTagRow(ctx, 'Group summary', spanLabel(analysis));
  y += 28;

  const titleFit = fitDisplay(c, title, W, 2, 82, 46);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 22;

  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 32;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), W * 0.56, 1, 120, 66);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawPeopleStat(ctx, o.participants, f.right, numBottom, 62, th.ink, th.muted);
  y = numBottom + 28;

  // Left: ranking (up to 6). Right: two stacked tiles.
  const rankW = Math.round(W * 0.56);
  const rx = x + rankW + 38;
  const rw = f.right - rx;

  setType(c, FONT.body(21, 600), th.muted);
  c.fillText('Top yappers', x, y + 18);
  setType(c, FONT.body(18, 500), th.muted);
  c.textAlign = 'right';
  c.fillText('messages · share', f.right, y + 18);
  c.textAlign = 'left';
  const rowsTop = y + 38;
  const items = rankItems(ctx, 6);
  const available = bottom - rowsTop;
  const rowH = Math.max(48, Math.min(66, Math.floor(available / Math.max(1, items.length))));
  drawRankingList(ctx, items, {
    x,
    y: rowsTop,
    width: rankW,
    rowHeight: rowH,
    nameSize: 25,
    detailSize: 18,
    barHeight: 8,
    ink: th.ink,
    muted: th.muted,
    accent: th.secondary,
    ruleColor: withAlpha(th.ink, 0.12),
  });

  const tGap = 16;
  const tileH = Math.max(112, Math.min(200, Math.floor((available - tGap) / 2)));
  const bd = o.busiestDay;
  const te = d.topEmoji[0];
  const rightTiles: StatTileOpts[] = [
    {
      label: 'Busiest day',
      value: bd ? formatDateLong(bd.date, { year: false }) : '—',
      sub: bd ? `${formatInt(bd.count)} messages` : 'No active days yet',
      valueSize: 34,
    },
    o.callCount > 0
      ? {
          label: 'Call time',
          value: formatDuration(o.totalCallMs),
          sub: `${formatInt(o.callCount)} ${o.callCount === 1 ? 'call' : 'calls'}`,
          valueSize: 34,
        }
      : {
          label: 'Top emoji',
          value: te ? te.emoji : '—',
          sub: te ? `${formatInt(te.count)} times` : 'No emoji sent',
          valueSize: te?.custom ? 24 : 36,
        },
  ];
  rightTiles.forEach((tile, i) => {
    drawStatTile(ctx, rx, rowsTop + i * (tileH + tGap), rw, {
      valueMin: 20,
      labelSize: 20,
      subSize: 18,
      padX: 24,
      ...tile,
      height: tileH,
    });
  });
}

/* ------------------------------------------------------------------------- */
/*  Story (tall)                                                             */
/* ------------------------------------------------------------------------- */

function drawGroupTall(ctx: RenderCtx): void {
  const { c, f, th, analysis, options } = ctx;
  const o = analysis.overview;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  const title = analysis.meta.title || 'The group chat';
  let y = drawTagRow(ctx, 'Group summary', spanLabel(analysis));
  y += 34;

  const titleFit = fitDisplay(c, title, W, 2, 126, 60);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 26;

  setType(c, FONT.body(24, 600), th.muted);
  c.fillText('Messages sent', x, y + 20);
  y += 34;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), W * 0.58, 1, 184, 96);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawPeopleStat(ctx, o.participants, f.right, numBottom, 92, th.ink, th.muted);
  y = numBottom + 32;

  // ---- Bottom anchors -------------------------------------------------------
  const bannerH = 140;
  const bannerTop = bottom - bannerH;
  const quote = usableQuote(options);
  const quoteSize = 38;
  const quoteH = quote ? quoteBlockHeight(ctx, quote, { width: W, size: quoteSize, maxLines: 3 }) : 0;
  const quoteTop = quote ? bannerTop - 28 - quoteH : bannerTop;
  const lowerLimit = quoteTop - 28;

  // ---- Stat grid 3 × 2 ------------------------------------------------------
  const gap = 18;
  const colW = (W - gap * 2) / 3;
  const cells: StatTileOpts[] = [
    { label: 'Words', value: formatInt(o.totalWords) },
    { label: 'Active days', value: formatInt(o.activeDays) },
    { label: 'Avg / day', value: formatDecimal(o.avgMessagesPerActiveDay, 1) },
    { label: 'Emoji sent', value: formatInt(o.totalEmoji) },
    { label: 'Longest streak', value: `${formatInt(o.longestActiveStreak.days)} days` },
    callOrBusiestTile(ctx),
  ];
  const base: Partial<StatTileOpts> = {
    valueSize: 46,
    valueMin: 24,
    labelSize: 20,
    subSize: 18,
    padX: 22,
    padY: 22,
  };
  const gridNat: number[] = [];
  for (let row = 0; row < 2; row += 1) {
    const rowCells = cells.slice(row * 3, row * 3 + 3);
    gridNat.push(
      Math.max(...rowCells.map((t) => statTileHeight(c, colW, { ...base, ...t } as StatTileOpts))),
    );
  }

  // ---- Ranking + spare-room distribution -----------------------------------
  const items = rankItems(ctx, 6);
  const n = Math.max(1, items.length);
  const rankHeader = 38;
  const rankRowNat = 56;
  const naturalTotal = gridNat.reduce((a, b) => a + b, 0) + gap + 30 + rankHeader + n * rankRowNat;
  const room = lowerLimit - y;
  const slack = Math.max(0, room - naturalTotal);
  const rowBonus = Math.min(70, Math.floor((slack * 0.35) / 2));
  const rankBonus = Math.min(30, Math.floor((slack * 0.45) / n));
  const gapExtra = Math.min(30, Math.max(0, slack - rowBonus * 2 - rankBonus * n));

  let cursor = y;
  for (let row = 0; row < 2; row += 1) {
    const rowCells = cells.slice(row * 3, row * 3 + 3);
    const rowH = gridNat[row]! + rowBonus;
    rowCells.forEach((t, col) => {
      drawStatTile(ctx, x + col * (colW + gap), cursor, colW, { ...base, ...t, height: rowH } as StatTileOpts);
    });
    cursor += rowH + gap;
  }
  const gridBottom = cursor - gap;

  const rankTop = gridBottom + 30 + gapExtra;
  setType(c, FONT.body(21, 600), th.muted);
  c.fillText('Top yappers', x, rankTop + 20);
  setType(c, FONT.body(18, 500), th.muted);
  c.textAlign = 'right';
  c.fillText('messages · share', f.right, rankTop + 20);
  c.textAlign = 'left';
  drawRankingList(ctx, items, {
    x,
    y: rankTop + 38,
    width: W,
    rowHeight: rankRowNat + rankBonus,
    nameSize: 27,
    detailSize: 19,
    barHeight: 9,
    ink: th.ink,
    muted: th.muted,
    accent: th.secondary,
    ruleColor: withAlpha(th.ink, 0.12),
  });

  if (quote) drawQuoteBlock(ctx, quote, { x, top: quoteTop, width: W, size: quoteSize, maxLines: 3 });
  drawBusiestBanner(ctx, x, bannerTop, W, bannerH);
}

/* ------------------------------------------------------------------------- */
/*  Landscape                                                                */
/* ------------------------------------------------------------------------- */

function drawGroupWide(ctx: RenderCtx): void {
  const { c, f, th, analysis, options } = ctx;
  const o = analysis.overview;
  const d = analysis.dynamics;
  const x = f.left;
  const top = f.contentTop;
  const bottom = f.contentBottom;
  const right = f.right;
  const title = analysis.meta.title || 'The group chat';

  // ---- Right panel (inverted ink tile) ------------------------------------
  const panelW = 628;
  const panelX = right - panelW;
  const panelInk = th.sheet;
  const panelMuted = withAlpha(panelInk, 0.66);
  const accent = panelAccent(th);
  const pIn = 36;

  fillRoundRect(c, panelX, top, panelW, bottom - top, 38, th.ink);
  const px = panelX + pIn;
  const pw = panelW - pIn * 2;
  let py = top + pIn;

  setType(c, FONT.body(21, 700), panelMuted);
  c.fillText('Top yappers', px, py + 18);
  setType(c, FONT.body(17, 500), panelMuted);
  c.textAlign = 'right';
  c.fillText('messages · share', px + pw, py + 18);
  c.textAlign = 'left';
  py += 40;

  const items = rankItems(ctx, 5);
  py = drawRankingList(ctx, items, {
    x: px,
    y: py,
    width: pw,
    rowHeight: 64,
    nameSize: 27,
    detailSize: 18,
    barHeight: 9,
    ink: panelInk,
    muted: panelMuted,
    accent,
    ruleColor: withAlpha(panelInk, 0.16),
  });
  py += 20;

  const quote = usableQuote(options);
  if (quote) {
    drawQuoteBlock(ctx, quote, {
      x: px,
      top: py,
      width: pw,
      size: 26,
      maxLines: 2,
      bg: withAlpha(panelInk, 0.08),
      color: panelInk,
      barColor: accent,
      mutedColor: panelMuted,
    });
  } else {
    const te = d.topEmoji[0];
    const colW = pw / 2;
    const tinyTile = (cx: number, label: string, value: string, sub: string) => {
      setType(c, FONT.body(18, 600), panelMuted);
      c.fillText(label, cx, py + 16);
      const fit = fitDisplay(c, value, colW - 20, 1, 38, 22, 800);
      const after = drawFitted(c, fit, cx, py + 24, (s) => FONT.display(s, 800), panelInk);
      setType(c, FONT.body(17, 500), panelMuted);
      c.fillText(ellipsize(c, sub, colW - 20), cx, after + 22);
    };
    tinyTile(px, 'Top emoji', te ? te.emoji : '—', te ? `${formatInt(te.count)} times` : 'No emoji sent');
    tinyTile(
      px + colW,
      'Busiest hour',
      formatHour(d.busiestHour),
      `${formatInt(d.hourCounts[d.busiestHour] ?? 0)} messages at peak`,
    );
  }

  // ---- Left column --------------------------------------------------------
  const leftW = panelX - 44 - x;
  const leftRight = x + leftW;
  let y = drawTagRow(ctx, 'Group summary', spanLabel(analysis), { rightEdge: leftRight });
  y += 28;

  const titleFit = fitDisplay(c, title, leftW, 2, 96, 50);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 22;

  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 32;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), leftW * 0.55, 1, 136, 72);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawPeopleStat(ctx, o.participants, leftRight, numBottom, 68, th.ink, th.muted);

  const tileH = 120;
  const tileTop = bottom - tileH;
  const tGap = 16;
  const tW = (leftW - tGap * 2) / 3;
  const tiles: StatTileOpts[] = [
    { label: 'Words', value: formatInt(o.totalWords) },
    { label: 'Active days', value: formatInt(o.activeDays) },
    { label: 'Longest streak', value: `${formatInt(o.longestActiveStreak.days)} days` },
  ];
  tiles.forEach((tile, i) => {
    drawStatTile(ctx, x + i * (tW + tGap), tileTop, tW, {
      valueSize: 38,
      valueMin: 22,
      labelSize: 19,
      padX: 22,
      ...tile,
      height: tileH,
    });
  });
}

/* ------------------------------------------------------------------------- */
/*  Entry                                                                    */
/* ------------------------------------------------------------------------- */

export function drawGroupCard(ctx: RenderCtx): void {
  if (ctx.f.isWide) {
    drawGroupWide(ctx);
  } else if (ctx.f.isTall) {
    drawGroupTall(ctx);
  } else {
    drawGroupSquare(ctx);
  }
}
