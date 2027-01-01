/** Overall recap share card: the whole chat's year on one rounded sheet. */

import {
  formatCompact,
  formatDateLong,
  formatDateShort,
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
  headlineAward,
  joinNames,
  panelAccent,
  quoteBlockHeight,
  spanLabel,
  topParticipant,
  usableQuote,
} from './cardFrame';
import type { HeadlineAward, RenderCtx } from './cardFrame';
import { drawStatTile, statTileHeight } from './cardBricks';
import type { StatTileOpts } from './cardBricks';

/* ------------------------------------------------------------------------- */
/*  Facts                                                                    */
/* ------------------------------------------------------------------------- */

interface RecapFacts {
  title: string;
  topName: string | null;
  topShare: number;
  topMessages: number;
  award: HeadlineAward | null;
  topWords: { word: string; count: number }[];
  topEmoji: { emoji: string; count: number; custom: boolean } | null;
  topPhrase: { phrase: string; count: number } | null;
  awardLine: string;
  quickLines: string[];
}

function quickLines(ctx: RenderCtx): string[] {
  const o = ctx.analysis.overview;
  const lines = [
    `${formatInt(o.participants)} ${o.participants === 1 ? 'person' : 'people'}`,
    `${formatCompact(o.totalWords)} words`,
  ];
  if (o.callCount > 0) lines.push(`${formatDuration(o.totalCallMs)} on calls`);
  return lines;
}

function recapFacts(ctx: RenderCtx): RecapFacts {
  const { analysis, options } = ctx;
  const d = analysis.dynamics;
  const top = topParticipant(analysis);
  const topName = top ? displayNameFor(analysis, top.key, top.name, options) : null;
  const emoji = d.topEmoji[0] ?? null;
  const phrase = d.topPhrases[0] ?? null;
  const award = headlineAward(analysis, options);

  return {
    title: analysis.meta.title || 'Conversation',
    topName,
    topShare: top?.sharePercent ?? 0,
    topMessages: top?.messages ?? 0,
    award,
    topWords: d.topWords.slice(0, 3),
    topEmoji: emoji,
    topPhrase: phrase,
    awardLine: award ? award.award.name : 'No awards yet',
    quickLines: quickLines(ctx),
  };
}

function streakRange(ctx: RenderCtx): string {
  const s = ctx.analysis.overview.longestActiveStreak;
  if (s.days <= 1) return formatDateShort(s.startDate, { year: true });
  return `${formatDateShort(s.startDate)} – ${formatDateShort(s.endDate)}`;
}

function peopleWord(count: number): string {
  return count === 1 ? 'person' : 'people';
}

/* ------------------------------------------------------------------------- */
/*  Shared pieces                                                            */
/* ------------------------------------------------------------------------- */

/** Draw stacked quick facts right-aligned, bottom-aligned to `bottomY`. */
function drawQuickLines(
  ctx: RenderCtx,
  lines: string[],
  rightEdge: number,
  bottomY: number,
  size: number,
  color: string,
): void {
  const { c } = ctx;
  const lineH = Math.round(size * 1.55);
  let top = bottomY - lines.length * lineH + (lineH - size) * 0.3;
  setType(c, FONT.display(size, 700), color);
  c.textAlign = 'right';
  for (const line of lines) {
    c.fillText(ellipsize(c, line, ctx.f.contentW * 0.5), rightEdge, top + size * 0.82);
    top += lineH;
  }
  c.textAlign = 'left';
}

function drawAwardBanner(
  ctx: RenderCtx,
  facts: RecapFacts,
  x: number,
  top: number,
  width: number,
  height: number,
): void {
  const { c, th } = ctx;
  fillRoundRect(c, x, top, width, height, Math.min(36, height / 2.6), th.accent);
  const ink = th.accentInk;
  const tall = height >= 116;
  const padX = tall ? 32 : 28;
  const labelSize = tall ? 21 : 19;
  const nameSize = tall ? 46 : 38;

  setType(c, FONT.body(labelSize, 700), withAlpha(ink, 0.72));
  c.fillText('Headline award', x + padX, top + (tall ? 40 : 35));

  const rightW = Math.round(width * 0.32);
  const leftW = width - rightW - padX * 2 - 24;
  if (facts.award) {
    const nameFit = fitDisplay(c, facts.award.award.name, leftW, 1, nameSize, 24);
    drawFitted(c, nameFit, x + padX, top + (tall ? 55 : 51), (s) => FONT.display(s, 800), ink);
    const winFit = fitDisplay(c, joinNames(facts.award.winners), rightW, 2, tall ? 28 : 25, 16, 700, 1.05);
    const winTop = top + (height - winFit.height) / 2;
    drawFitted(c, winFit, x + width - padX, winTop, (s) => FONT.display(s, 700), ink, 'right');
  } else {
    const fit = fitDisplay(c, facts.awardLine, leftW, 1, nameSize - 4, 24, 700);
    drawFitted(c, fit, x + padX, top + (tall ? 54 : 46), (s) => FONT.display(s, 700), ink);
  }
}

/* ------------------------------------------------------------------------- */
/*  Square                                                                   */
/* ------------------------------------------------------------------------- */

function drawRecapSquare(ctx: RenderCtx, facts: RecapFacts): void {
  const { c, f, th, analysis } = ctx;
  const o = analysis.overview;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  let y = drawTagRow(ctx, 'Overall recap', spanLabel(analysis));
  y += 28;

  const titleFit = fitDisplay(c, facts.title, W, 2, 78, 48);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 26;

  // Hero number + quick facts
  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 30;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), W * 0.56, 1, 124, 68);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawQuickLines(ctx, facts.quickLines, f.right, numBottom, 29, th.ink);
  y = numBottom + 28;

  // 2 × 2 tiles, sized to the space above the award banner.
  const bannerH = 112;
  const bannerTop = bottom - bannerH;
  const gap = 18;
  const gridAvail = bannerTop - 20 - y;
  const tileH = Math.max(104, Math.min(176, Math.floor((gridAvail - gap) / 2)));
  const colW = (W - gap) / 2;

  const bd = o.busiestDay;
  const emoji = facts.topEmoji;
  const cells: Array<{ opts: StatTileOpts }> = [
    {
      opts: {
        label: 'Top yapper',
        value: facts.topName ?? '—',
        sub: facts.topName ? `${formatPercent(facts.topShare, 1)} · ${formatInt(facts.topMessages)} messages` : undefined,
        valueSize: 36,
      },
    },
    {
      opts: {
        label: 'Busiest day',
        value: bd ? formatDateLong(bd.date, { year: false }) : '—',
        sub: bd ? `${formatInt(bd.count)} messages` : undefined,
        valueSize: 36,
      },
    },
    {
      opts: {
        label: 'Longest streak',
        value: `${formatInt(o.longestActiveStreak.days)} days`,
        sub: streakRange(ctx),
        valueSize: 36,
      },
    },
    {
      opts: {
        label: 'Top emoji',
        value: emoji ? emoji.emoji : '—',
        sub: emoji ? `${formatInt(emoji.count)} times` : undefined,
        valueSize: emoji?.custom ? 28 : 38,
      },
    },
  ];

  cells.forEach((cell, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawStatTile(ctx, x + col * (colW + gap), y + row * (tileH + gap), colW, {
      ...cell.opts,
      valueMin: 20,
      valueFont: 'display',
      labelSize: 20,
      subSize: 19,
      padX: 24,
      height: tileH,
    });
  });

  drawAwardBanner(ctx, facts, x, bannerTop, W, bannerH);
}

/* ------------------------------------------------------------------------- */
/*  Story (tall)                                                             */
/* ------------------------------------------------------------------------- */

function drawRecapTall(ctx: RenderCtx, facts: RecapFacts): void {
  const { c, f, th, analysis, options } = ctx;
  const o = analysis.overview;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  let y = drawTagRow(ctx, 'Overall recap', spanLabel(analysis));
  y += 34;

  const titleFit = fitDisplay(c, facts.title, W, 2, 116, 60);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 30;

  // Hero
  setType(c, FONT.body(24, 600), th.muted);
  c.fillText('Messages sent', x, y + 20);
  y += 34;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), W * 0.58, 1, 184, 96);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);

  // People count on the right, bottom-aligned to the hero number.
  const peopleFit = fitDisplay(c, formatInt(o.participants), 250, 1, 92, 48, 800);
  const peopleTop = numBottom - 92 * 0.95 - 34;
  drawFitted(c, peopleFit, f.right, peopleTop, (s) => FONT.display(s, 800), th.ink, 'right');
  setType(c, FONT.body(22, 600), th.muted);
  c.textAlign = 'right';
  c.fillText(peopleWord(o.participants), f.right, numBottom - 4);
  c.textAlign = 'left';
  y = numBottom + 32;

  // ---- Bottom-zone anchors: banner, optional quote above it -----------------
  const bannerH = 132;
  const bannerTop = bottom - bannerH;
  const quote = usableQuote(options);
  const quoteSize = 38;
  const quoteH = quote ? quoteBlockHeight(ctx, quote, { width: W, size: quoteSize, maxLines: 3 }) : 0;
  const quoteTop = quote ? bannerTop - 28 - quoteH : bannerTop;
  const lowerLimit = quoteTop - 28;

  // ---- Stat grid: 2 columns × 3 generous tiles ------------------------------
  const gap = 18;
  const colW = (W - gap) / 2;
  const d = analysis.dynamics;
  const cells: StatTileOpts[] = [
    { label: 'Words', value: formatInt(o.totalWords) },
    { label: 'Active days', value: formatInt(o.activeDays) },
    { label: 'Avg / day', value: formatDecimal(o.avgMessagesPerActiveDay, 1) },
    { label: 'Emoji sent', value: formatInt(o.totalEmoji) },
    { label: 'Longest streak', value: `${formatInt(o.longestActiveStreak.days)} days` },
  ];
  if (o.callCount > 0) {
    cells.push({
      label: 'Call time',
      value: formatDuration(o.totalCallMs),
      sub: `${formatInt(o.callCount)} ${o.callCount === 1 ? 'call' : 'calls'}`,
    });
  } else {
    cells.push({
      label: 'Busiest hour',
      value: formatHour(d.busiestHour),
      sub: `${formatInt(d.hourCounts[d.busiestHour] ?? 0)} messages at peak`,
    });
  }
  const tileBase: Partial<StatTileOpts> = {
    valueSize: 56,
    valueMin: 28,
    labelSize: 22,
    subSize: 19,
    padX: 28,
    padY: 22,
  };
  const gridNat: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    const rowCells = cells.slice(row * 2, row * 2 + 2);
    gridNat.push(
      Math.max(...rowCells.map((copt) => statTileHeight(c, colW, { ...tileBase, ...copt } as StatTileOpts))),
    );
  }

  // ---- Headlines: 2 × 2 tiles ------------------------------------------------
  const hColW = (W - gap) / 2;
  const bd = o.busiestDay;
  const emoji = facts.topEmoji;
  const phrase = facts.topPhrase;
  const headlines: StatTileOpts[] = [
    {
      label: 'Top yapper',
      value: facts.topName ?? '—',
      sub: facts.topName ? `${formatPercent(facts.topShare, 1)} of all messages` : undefined,
      valueSize: 40,
    },
    {
      label: 'Busiest day',
      value: bd ? formatDateLong(bd.date, { year: false }) : '—',
      sub: bd ? `${formatInt(bd.count)} messages` : undefined,
      valueSize: 40,
    },
    {
      label: 'Top phrase',
      value: phrase ? `“${phrase.phrase}”` : '—',
      sub: phrase ? `${formatInt(phrase.count)} times` : undefined,
      valueSize: 34,
      valueFont: 'body' as const,
      valueWeight: 700,
    },
    {
      label: 'Top emoji',
      value: emoji ? emoji.emoji : '—',
      sub: emoji ? `${formatInt(emoji.count)} times` : undefined,
      valueSize: emoji?.custom ? 30 : 42,
    },
  ];
  const hBase: Partial<StatTileOpts> = {
    valueMin: 20,
    labelSize: 20,
    subSize: 18,
    padX: 24,
    padY: 22,
  };
  const hRowNat = Math.max(
    ...headlines.map((h) => statTileHeight(c, hColW, { ...hBase, ...h } as StatTileOpts)),
  );

  // ---- Spread spare vertical room across the six rows and the gaps ---------
  let g1 = 30;
  let g2 = 28;
  const naturalTotal = gridNat.reduce((a, b) => a + b, 0) + gap * 2 + g2 + hRowNat * 2 + gap;
  const room = lowerLimit - y;
  let rowBonus = 0;
  if (naturalTotal + 6 <= room) {
    const slack = room - naturalTotal;
    rowBonus = Math.min(76, Math.floor(slack / 6));
    const rem = slack - rowBonus * 6;
    g1 += Math.min(16, Math.floor(rem * 0.3));
    g2 += Math.min(24, Math.floor(rem * 0.45));
  }

  let cursor = y + g1;
  for (let row = 0; row < 3; row += 1) {
    const rowCells = cells.slice(row * 2, row * 2 + 2);
    const rowH = gridNat[row]! + rowBonus;
    rowCells.forEach((copt, col) => {
      drawStatTile(ctx, x + col * (colW + gap), cursor, colW, { ...tileBase, ...copt, height: rowH } as StatTileOpts);
    });
    cursor += rowH + gap;
  }
  const gridBottom = cursor - gap;

  if (gridBottom + g2 + (hRowNat + rowBonus) * 2 + gap <= lowerLimit + 1) {
    const hRowH = hRowNat + rowBonus;
    const hTop = gridBottom + g2;
    headlines.forEach((h, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      drawStatTile(ctx, x + col * (hColW + gap), hTop + row * (hRowH + gap), hColW, {
        ...hBase,
        ...h,
        height: hRowH,
      } as StatTileOpts);
    });
  }

  if (quote) drawQuoteBlock(ctx, quote, { x, top: quoteTop, width: W, size: quoteSize, maxLines: 3 });
  drawAwardBanner(ctx, facts, x, bannerTop, W, bannerH);
}

/* ------------------------------------------------------------------------- */
/*  Landscape                                                                */
/* ------------------------------------------------------------------------- */

function drawRecapWide(ctx: RenderCtx, facts: RecapFacts): void {
  const { c, f, th, analysis, options } = ctx;
  const o = analysis.overview;
  const x = f.left;
  const top = f.contentTop;
  const bottom = f.contentBottom;
  const right = f.right;

  // ---- Right panel (inverted ink tile) ------------------------------------
  const panelW = 628;
  const panelX = right - panelW;
  const panelH = bottom - top;
  const panelInk = th.sheet;
  const panelMuted = withAlpha(panelInk, 0.66);
  const accent = panelAccent(th);
  const pIn = 36;

  fillRoundRect(c, panelX, top, panelW, panelH, 38, th.ink);

  const px = panelX + pIn;
  const pw = panelW - pIn * 2;
  let py = top + pIn;

  setType(c, FONT.body(21, 700), panelMuted);
  c.fillText('At a glance', px, py + 18);
  py += 38;

  const quote = usableQuote(options);
  const bd = o.busiestDay;
  const emoji = facts.topEmoji;
  const phrase = facts.topPhrase;
  const rows: Array<{ label: string; value: string; sub: string; body?: boolean }> = [
    {
      label: 'Top yapper',
      value: facts.topName ?? '—',
      sub: facts.topName ? `${formatPercent(facts.topShare, 1)} · ${formatInt(facts.topMessages)} messages` : 'No messages',
    },
    {
      label: 'Busiest day',
      value: bd ? formatDateLong(bd.date, { year: false }) : '—',
      sub: bd ? `${formatInt(bd.count)} messages` : 'No active days',
    },
    {
      label: 'Top phrase',
      value: phrase ? `“${phrase.phrase}”` : '—',
      sub: phrase ? `${formatInt(phrase.count)} times` : 'Nothing repeated enough',
      body: true,
    },
    {
      label: 'Top emoji',
      value: emoji ? emoji.emoji : '—',
      sub: emoji ? `${formatInt(emoji.count)} times` : 'No emoji sent',
    },
  ];
  const visibleRows = quote ? rows.slice(0, 2) : rows;
  const labelCol = 148;
  const rowH = 84;
  for (const row of visibleRows) {
    setType(c, FONT.body(18, 600), panelMuted);
    c.fillText(row.label, px, py + 28);
    const valueW = pw - labelCol;
    const valueWeight = row.body ? 700 : 800;
    const fit = fitDisplay(c, row.value, valueW, 1, row.body ? 29 : 30, 17, valueWeight);
    drawFitted(c, fit, px + labelCol, py + 4, (s) => FONT.display(s, valueWeight), panelInk);
    setType(c, FONT.body(17, 500), panelMuted);
    c.fillText(ellipsize(c, row.sub, valueW), px + labelCol, py + 64);
    py += rowH;
  }

  // Award block, anchored to the bottom of the panel.
  const awardH = 134;
  const awardTop = bottom - pIn - awardH;
  const award = facts.award;
  setType(c, FONT.body(18, 700), accent);
  c.fillText('Headline award', px, awardTop + 18);
  if (award) {
    const nameFit = fitDisplay(c, award.award.name, pw, 1, 34, 22);
    const after = drawFitted(c, nameFit, px, awardTop + 26, (s) => FONT.display(s, 800), panelInk);
    const winFit = fitDisplay(c, joinNames(award.winners), pw, 1, 23, 15, 700);
    drawFitted(c, winFit, px, after + 8, (s) => FONT.display(s, 700), accent);
  } else {
    const fit = fitDisplay(c, facts.awardLine, pw, 1, 30, 20, 700);
    drawFitted(c, fit, px, awardTop + 30, (s) => FONT.display(s, 700), panelInk);
  }

  if (quote) {
    const qOpts = {
      x: px,
      top: py + 12,
      width: pw,
      size: 26,
      maxLines: 2,
      bg: withAlpha(panelInk, 0.08),
      color: panelInk,
      barColor: accent,
      mutedColor: panelMuted,
    };
    const qh = quoteBlockHeight(ctx, quote, { width: pw, size: 26, maxLines: 2 });
    if (py + 12 + qh <= awardTop - 12) {
      drawQuoteBlock(ctx, quote, qOpts);
    }
  }

  // ---- Left column --------------------------------------------------------
  const leftW = panelX - 44 - x;
  const leftRight = x + leftW;
  let y = drawTagRow(ctx, 'Overall recap', spanLabel(analysis), { rightEdge: leftRight });
  y += 28;

  const titleFit = fitDisplay(c, facts.title, leftW, 2, 96, 50);
  y = drawFitted(c, titleFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 22;

  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 32;
  const numFit = fitDisplay(c, formatInt(o.totalMessages), leftW * 0.55, 1, 138, 72);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawQuickLines(ctx, facts.quickLines, leftRight, numBottom, 29, th.ink);

  // Bottom stat row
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
      ...tile,
      valueSize: 38,
      valueMin: 22,
      labelSize: 19,
      padX: 22,
      height: tileH,
    });
  });
}

/* ------------------------------------------------------------------------- */
/*  Entry                                                                    */
/* ------------------------------------------------------------------------- */

export function drawRecapCard(ctx: RenderCtx): void {
  const facts = recapFacts(ctx);
  if (ctx.f.isWide) {
    drawRecapWide(ctx, facts);
  } else if (ctx.f.isTall) {
    drawRecapTall(ctx, facts);
  } else {
    drawRecapSquare(ctx, facts);
  }
}
