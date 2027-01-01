/** Participant share card: one person's year in the chat, drawn on a rounded sheet. */

import type { ParticipantSummary } from '../analytics/types';
import {
  formatDateShort,
  formatDecimal,
  formatDuration,
  formatHour,
  formatInt,
  formatPercent,
} from '../lib/format';
import { FONT, displayNameFor, fillRoundRect, setType, withAlpha } from './cardKit';
import {
  drawFitted,
  drawQuoteBlock,
  drawTagRow,
  fitDisplay,
  panelAccent,
  quoteBlockHeight,
  usableQuote,
} from './cardFrame';
import type { RenderCtx } from './cardFrame';
import { drawHourBars, drawStatTile, statTileHeight } from './cardBricks';
import type { StatTileOpts } from './cardBricks';

/* ------------------------------------------------------------------------- */
/*  Shared data helpers                                                      */
/* ------------------------------------------------------------------------- */

function peakLabel(hour: number | null): string | null {
  return hour == null ? null : `Peak · ${formatHour(hour)}`;
}

function callTile(p: ParticipantSummary): StatTileOpts {
  if (p.callsStarted > 0 && p.callMs > 0) {
    return {
      label: 'Call time',
      value: formatDuration(p.callMs),
      sub: `${formatInt(p.callsStarted)} ${p.callsStarted === 1 ? 'call started' : 'calls started'}`,
    };
  }
  const top = p.emoji.top[0];
  return {
    label: 'Top emoji',
    value: top ? top.emoji : '—',
    sub: top ? `${formatInt(top.count)} times` : 'No emoji sent',
    valueSize: top?.custom ? 26 : 40,
  };
}

function streakTile(p: ParticipantSummary): StatTileOpts {
  return {
    label: 'Longest streak',
    value: String(p.longestMessageStreak),
    sub: 'messages in a row',
  };
}

/** Emoji tile when they use emoji, otherwise reactions received. */
function emojiTile(p: ParticipantSummary): StatTileOpts {
  if (p.emoji.total > 0) return { label: 'Emoji sent', value: formatInt(p.emoji.total) };
  return {
    label: 'Reactions received',
    value: formatInt(p.reactionsReceived),
    sub: 'on their messages',
  };
}

/** First tile of the signature row: top emoji, else favourite word, else reactions. */
function signatureTile(p: ParticipantSummary): StatTileOpts {
  const emojiTop = p.emoji.top[0];
  if (emojiTop) {
    return {
      label: 'Top emoji',
      value: emojiTop.emoji,
      sub: `${formatInt(emojiTop.count)} times`,
      valueSize: emojiTop.custom ? 26 : 42,
    };
  }
  const word = p.topWords[0];
  if (word) {
    return {
      label: 'Favourite word',
      value: word.word,
      sub: `${formatInt(word.count)} times`,
      valueSize: 34,
      valueFont: 'body',
      valueWeight: 700,
    };
  }
  return {
    label: 'Reactions received',
    value: formatInt(p.reactionsReceived),
    sub: 'on their messages',
  };
}

/** Height of the rounded tile wrapping the 24-hour chart. */
function hourTileHeight(opts: { pad: number; headerSize: number; barHeight: number; labelSize: number }): number {
  return opts.pad + opts.headerSize + 18 + opts.barHeight + 20 + opts.labelSize + 2 + opts.pad;
}

/** Rounded tile wrapping the 24-hour chart. Returns the tile bottom. */
function drawHourTile(
  ctx: RenderCtx,
  p: ParticipantSummary,
  x: number,
  top: number,
  width: number,
  opts: { pad: number; headerSize: number; barHeight: number; labelSize: number },
): number {
  const { c, th } = ctx;
  const innerX = x + opts.pad;
  const innerW = width - opts.pad * 2;
  const tileH = hourTileHeight(opts);

  fillRoundRect(c, x, top, width, tileH, 32, th.tile);

  setType(c, FONT.body(opts.headerSize, 600), th.muted);
  c.fillText('When they yap', innerX, top + opts.pad + opts.headerSize * 0.82);
  const peak = peakLabel(p.mostActiveHour);
  if (peak) {
    setType(c, FONT.body(opts.headerSize, 700), th.ink);
    c.textAlign = 'right';
    c.fillText(peak, innerX + innerW, top + opts.pad + opts.headerSize * 0.82);
    c.textAlign = 'left';
  }

  drawHourBars(ctx, p.hourCounts, {
    x: innerX,
    y: top + opts.pad + opts.headerSize + 18,
    width: innerW,
    barHeight: opts.barHeight,
    activeHour: p.mostActiveHour,
    idleColor: withAlpha(th.ink, 0.18),
    activeColor: th.secondary,
    ruleColor: th.rule,
    labelColor: th.muted,
    labelSize: opts.labelSize,
  });
  return top + tileH;
}

function drawShareStat(ctx: RenderCtx, p: ParticipantSummary, rightEdge: number, bottomY: number, size: number): void {
  const { c, th } = ctx;
  const shareFit = fitDisplay(c, formatPercent(p.sharePercent, 1), 280, 1, size, 34, 700);
  const shareTop = bottomY - size * 0.95 - 40;
  drawFitted(c, shareFit, rightEdge, shareTop, (s) => FONT.display(s, 700), th.ink, 'right');
  setType(c, FONT.body(20, 600), th.muted);
  c.textAlign = 'right';
  c.fillText('of all messages', rightEdge, bottomY - 4);
  c.textAlign = 'left';
}

/* ------------------------------------------------------------------------- */
/*  Square                                                                   */
/* ------------------------------------------------------------------------- */

function drawParticipantSquare(ctx: RenderCtx, p: ParticipantSummary): void {
  const { c, f, th, analysis, options } = ctx;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  const name = displayNameFor(analysis, p.key, p.name, options);
  let y = drawTagRow(ctx, 'Participant', `Rank #${p.rank + 1} of ${analysis.participants.length}`);
  y += 28;

  const nameFit = fitDisplay(c, name, W, 2, 92, 48);
  y = drawFitted(c, nameFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 22;

  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 32;
  const numFit = fitDisplay(c, formatInt(p.messages), W * 0.55, 1, 116, 64);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawShareStat(ctx, p, f.right, numBottom, 58);
  y = numBottom;

  // Hour tile centred in the space between the hero and the bottom stat row.
  const tileH = 140;
  const tileTop = bottom - tileH;
  const hourOpts = { pad: 24, headerSize: 20, barHeight: 64, labelSize: 17 };
  const natural = hourTileHeight(hourOpts);
  const slack = Math.max(0, tileTop - y - natural - 32);
  const grow = Math.min(36, Math.floor(slack * 0.5));
  hourOpts.barHeight += grow;
  const extra = slack - grow;
  const gapBefore = 24 + Math.floor(extra * 0.4);
  drawHourTile(ctx, p, x, y + gapBefore, W, hourOpts);

  const gap = 16;
  const tileW = (W - gap * 2) / 3;
  const tiles: StatTileOpts[] = [
    { label: 'Words', value: formatInt(p.totalWords) },
    { label: 'Active days', value: formatInt(p.activeDays) },
    callTile(p),
  ];
  tiles.forEach((tile, i) => {
    drawStatTile(ctx, x + i * (tileW + gap), tileTop, tileW, {
      valueSize: 40,
      valueMin: 22,
      labelSize: 19,
      subSize: 18,
      padX: 22,
      ...tile,
      height: tileH,
    });
  });
}

/* ------------------------------------------------------------------------- */
/*  Story (tall)                                                             */
/* ------------------------------------------------------------------------- */

function drawParticipantTall(ctx: RenderCtx, p: ParticipantSummary): void {
  const { c, f, th, analysis, options } = ctx;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  const name = displayNameFor(analysis, p.key, p.name, options);
  let y = drawTagRow(ctx, 'Participant', `Rank #${p.rank + 1} of ${analysis.participants.length}`);
  y += 34;

  const nameFit = fitDisplay(c, name, W, 2, 138, 64);
  y = drawFitted(c, nameFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 26;

  setType(c, FONT.body(24, 600), th.muted);
  c.fillText('Messages sent', x, y + 20);
  y += 34;
  const numFit = fitDisplay(c, formatInt(p.messages), W * 0.55, 1, 176, 88);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawShareStat(ctx, p, f.right, numBottom, 96);
  y = numBottom + 32;

  // Plan the vertical layout and spread any spare room so the story fills its sheet.
  const gap = 18;
  const colW = (W - gap) / 2;
  const tiles: StatTileOpts[] = [
    { label: 'Words', value: formatInt(p.totalWords) },
    { label: 'Active days', value: formatInt(p.activeDays) },
    { label: 'Avg words / message', value: formatDecimal(p.avgWordsPerMessage, 1) },
    streakTile(p),
    emojiTile(p),
    p.callsStarted > 0
      ? callTile(p)
      : { label: 'Reactions received', value: formatInt(p.reactionsReceived) },
  ];
  const base: Partial<StatTileOpts> = {
    valueSize: 46,
    valueMin: 24,
    labelSize: 20,
    subSize: 18,
    padX: 24,
    padY: 20,
  };
  const rowNatural: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    const rowTiles = tiles.slice(row * 2, row * 2 + 2);
    rowNatural.push(
      Math.max(...rowTiles.map((t) => statTileHeight(c, colW, { ...base, ...t } as StatTileOpts))),
    );
  }
  const gridNatural = rowNatural.reduce((a, b) => a + b, 0) + gap * 2;

  const phraseTop = p.topPhrases[0];
  const sColW = (W - 32) / 3;
  const sigTiles: StatTileOpts[] = [
    signatureTile(p),
    {
      label: 'Top phrase',
      value: phraseTop ? `“${phraseTop.phrase}”` : '—',
      sub: phraseTop ? `${formatInt(phraseTop.count)} times` : undefined,
      valueSize: 32,
      valueFont: 'body',
      valueWeight: 700,
    },
    {
      label: 'Busiest day',
      value: p.busiestDay ? formatDateShort(p.busiestDay.date) : '—',
      sub: p.busiestDay ? `${formatInt(p.busiestDay.count)} messages` : undefined,
      valueSize: 40,
    },
  ];
  const sigBase: Partial<StatTileOpts> = {
    valueMin: 18,
    labelSize: 19,
    subSize: 17,
    padX: 22,
    padY: 20,
  };
  const sigNatural = Math.max(...sigTiles.map((t) => statTileHeight(c, sColW, { ...sigBase, ...t } as StatTileOpts)));
  const quote = usableQuote(options);
  const quoteSize = 38;
  const quoteH = quote ? quoteBlockHeight(ctx, quote, { width: W, size: quoteSize, maxLines: 3 }) : 0;
  const quoteTop = quote ? bottom - quoteH : bottom;

  const hourOpts = { pad: 28, headerSize: 22, barHeight: 108, labelSize: 18 };
  const g1 = 28;
  const g3 = 30;
  const fixedGaps = g1 + g3 + (quote ? 28 : 0);
  const natural = hourTileHeight(hourOpts) + gridNatural + sigNatural + fixedGaps;
  const slack = Math.max(0, quoteTop - y - natural);

  const hourGrow = Math.min(80, Math.floor(slack * 0.32));
  hourOpts.barHeight += hourGrow;
  const afterHour = slack - hourGrow;
  const rowExtra = Math.min(34, Math.floor((afterHour * 0.42) / 3));
  const afterRows = afterHour - rowExtra * 3;
  const sigExtra = Math.min(18, Math.floor(afterRows * 0.25));
  const afterSig = afterRows - sigExtra;
  const gapExtra = Math.min(22, Math.floor(afterSig * 0.3));
  const gapBeforeHour = Math.max(0, afterSig - gapExtra);
  const rowH = rowNatural.map((h) => h + rowExtra);

  let cursor = drawHourTile(ctx, p, x, y + gapBeforeHour, W, hourOpts);
  cursor += g1 + gapExtra;

  for (let row = 0; row < 3; row += 1) {
    const rowTiles = tiles.slice(row * 2, row * 2 + 2);
    rowTiles.forEach((t, col) => {
      drawStatTile(ctx, x + col * (colW + gap), cursor, colW, {
        ...base,
        ...t,
        height: rowH[row]!,
      } as StatTileOpts);
    });
    cursor += rowH[row]! + gap;
  }
  const gridBottom = cursor - gap;

  const sigH = sigNatural + sigExtra;
  const sigTop = Math.max(gridBottom + g3, quoteTop - (quote ? 28 : 0) - sigH);
  sigTiles.forEach((t, i) => {
    drawStatTile(ctx, x + i * (sColW + 16), sigTop, sColW, {
      ...sigBase,
      ...t,
      height: sigH,
    } as StatTileOpts);
  });

  if (quote) drawQuoteBlock(ctx, quote, { x, top: quoteTop, width: W, size: quoteSize, maxLines: 3 });
}

/* ------------------------------------------------------------------------- */
/*  Landscape                                                                */
/* ------------------------------------------------------------------------- */

function drawParticipantWide(ctx: RenderCtx, p: ParticipantSummary): void {
  const { c, f, th, analysis, options } = ctx;
  const x = f.left;
  const top = f.contentTop;
  const bottom = f.contentBottom;
  const right = f.right;
  const name = displayNameFor(analysis, p.key, p.name, options);

  // ---- Right panel (inverted ink tile) ------------------------------------
  const panelW = 628;
  const panelX = right - panelW;
  const panelInk = th.sheet;
  const panelMuted = withAlpha(panelInk, 0.66);
  const active = panelAccent(th);
  const pIn = 36;

  fillRoundRect(c, panelX, top, panelW, bottom - top, 38, th.ink);
  const px = panelX + pIn;
  const pw = panelW - pIn * 2;
  let py = top + pIn;

  setType(c, FONT.body(21, 700), panelMuted);
  c.fillText('When they yap', px, py + 18);
  const peak = peakLabel(p.mostActiveHour);
  if (peak) {
    setType(c, FONT.body(21, 700), panelInk);
    c.textAlign = 'right';
    c.fillText(peak, px + pw, py + 18);
    c.textAlign = 'left';
  }
  py += 40;

  py = drawHourBars(ctx, p.hourCounts, {
    x: px,
    y: py,
    width: pw,
    barHeight: 112,
    activeHour: p.mostActiveHour,
    idleColor: withAlpha(panelInk, 0.18),
    activeColor: active,
    ruleColor: withAlpha(panelInk, 0.18),
    labelColor: panelMuted,
    labelSize: 17,
  });
  py += 32;

  const quote = usableQuote(options);
  if (quote) {
    drawQuoteBlock(ctx, quote, {
      x: px,
      top: py,
      width: pw,
      size: 26,
      maxLines: 3,
      bg: withAlpha(panelInk, 0.08),
      color: panelInk,
      barColor: active,
      mutedColor: panelMuted,
    });
  } else {
    // Favourite words
    setType(c, FONT.body(19, 600), panelMuted);
    c.fillText('Favourite words', px, py + 16);
    py += 28;
    const words = p.topWords.slice(0, 3);
    if (words.length === 0) {
      setType(c, FONT.body(22, 500), panelMuted);
      c.fillText('Not enough words to rank yet.', px, py + 24);
      py += 46;
    } else {
      for (const w of words) {
        const fit = fitDisplay(c, w.word, pw - 110, 1, 32, 20, 700);
        drawFitted(c, fit, px, py, (s) => FONT.display(s, 700), panelInk);
        setType(c, FONT.body(19, 600), panelMuted);
        c.textAlign = 'right';
        c.fillText(`× ${formatInt(w.count)}`, px + pw, py + 26);
        c.textAlign = 'left';
        py += 46;
      }
    }
    py += 24;

    // Top emoji — or reactions + average when they never send emoji.
    const emojis = p.emoji.top.slice(0, 3);
    if (emojis.length === 0) {
      const colW = pw / 2;
      setType(c, FONT.body(19, 600), panelMuted);
      c.fillText('Reactions received', px, py + 16);
      c.fillText('Avg words / message', px + colW, py + 16);
      const recFit = fitDisplay(c, formatInt(p.reactionsReceived), colW - 20, 1, 46, 26, 800);
      drawFitted(c, recFit, px, py + 26, (s) => FONT.display(s, 800), panelInk);
      const avgFit = fitDisplay(c, formatDecimal(p.avgWordsPerMessage, 1), colW - 20, 1, 46, 26, 800);
      drawFitted(c, avgFit, px + colW, py + 26, (s) => FONT.display(s, 800), panelInk);
    } else {
      setType(c, FONT.body(19, 600), panelMuted);
      c.fillText('Top emoji', px, py + 16);
      py += 32;
      const colW = 150;
      emojis.forEach((e, i) => {
        const ex = px + i * colW;
        const fit = fitDisplay(c, e.emoji, colW - 20, 1, e.custom ? 22 : 40, 13, 700);
        drawFitted(c, fit, ex, py, (s) => FONT.display(s, 700), panelInk);
        setType(c, FONT.body(17, 600), panelMuted);
        c.fillText(`${formatInt(e.count)} times`, ex, py + 64);
      });
    }
  }

  // ---- Left column --------------------------------------------------------
  const leftW = panelX - 44 - x;
  const leftRight = x + leftW;
  let y = drawTagRow(ctx, 'Participant', `Rank #${p.rank + 1} of ${analysis.participants.length}`, {
    rightEdge: leftRight,
  });
  y += 28;

  const nameFit = fitDisplay(c, name, leftW, 2, 96, 50);
  y = drawFitted(c, nameFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += 22;

  setType(c, FONT.body(22, 600), th.muted);
  c.fillText('Messages sent', x, y + 18);
  y += 32;
  const numFit = fitDisplay(c, formatInt(p.messages), leftW * 0.55, 1, 136, 72);
  const numBottom = drawFitted(c, numFit, x, y, (s) => FONT.display(s, 800), th.ink);
  drawShareStat(ctx, p, leftRight, numBottom, 72);

  if (quote) {
    const size = 28;
    const h = quoteBlockHeight(ctx, quote, { width: leftW, size, maxLines: 2 });
    const qTop = bottom - h;
    if (qTop > numBottom + 14) drawQuoteBlock(ctx, quote, { x, top: qTop, width: leftW, size, maxLines: 2 });
  } else {
    const tileH = 120;
    const tileTop = bottom - tileH;
    const tGap = 16;
    const tW = (leftW - tGap * 2) / 3;
    const tiles: StatTileOpts[] = [
      { label: 'Words', value: formatInt(p.totalWords) },
      { label: 'Active days', value: formatInt(p.activeDays) },
      callTile(p),
    ];
    tiles.forEach((tile, i) => {
      drawStatTile(ctx, x + i * (tW + tGap), tileTop, tW, {
        valueSize: 38,
        valueMin: 22,
        labelSize: 19,
        subSize: 17,
        padX: 22,
        ...tile,
        height: tileH,
      });
    });
  }
}

/* ------------------------------------------------------------------------- */
/*  Entry                                                                    */
/* ------------------------------------------------------------------------- */

export function drawParticipantCard(ctx: RenderCtx, p: ParticipantSummary): void {
  if (ctx.f.isWide) {
    drawParticipantWide(ctx, p);
  } else if (ctx.f.isTall) {
    drawParticipantTall(ctx, p);
  } else {
    drawParticipantSquare(ctx, p);
  }
}
