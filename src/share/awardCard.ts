/** Award share card: one award, its winner(s), the number behind it and a short verdict. */

import type { AnalysisResult } from '../analytics/types';
import type { AwardResult } from '../awards/types';
import { awardCategoryLabel } from '../awards/definitions';
import {
  FONT,
  awardWinnerNames,
  displayNameFor,
  ellipsize,
  fillRoundRect,
  setType,
  spotFor,
  withAlpha,
} from './cardKit';
import {
  drawFitted,
  drawTagRow,
  fitAccent,
  fitBody,
  fitDisplay,
  joinNames,
  sentenceCase,
} from './cardFrame';
import type { RenderCtx } from './cardFrame';

/* ------------------------------------------------------------------------- */
/*  Text localisation                                                        */
/* ------------------------------------------------------------------------- */

/** Replace winners' raw names inside the generated commentary with their card display names. */
export function localiseAwardText(
  text: string,
  award: AwardResult,
  analysis: AnalysisResult,
  options: RenderCtx['options'],
): string {
  let out = text;
  const pairs = award.winners
    .map((w) => ({
      from: w.name,
      to: displayNameFor(analysis, w.participantKey, w.name, options),
    }))
    .filter((p) => p.from.length > 0 && p.from !== p.to)
    .sort((a, b) => b.from.length - a.from.length);
  for (const { from, to } of pairs) {
    // Whole-name replacement only, so a short winner name never edits the middle of another word.
    const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'), () => to);
  }
  return out;
}

export function awardCategoryHeadline(award: AwardResult): string {
  if (award.scope === 'group') return 'GROUP HONOUR';
  return `${awardCategoryLabel(award.category).toUpperCase()} AWARD`;
}

/* ------------------------------------------------------------------------- */
/*  Pieces                                                                   */
/* ------------------------------------------------------------------------- */

interface CommentaryOpts {
  size: number;
  maxSize: number;
  minSize: number;
  maxLines: number;
  pad: number;
}

function commentaryHeight(ctx: RenderCtx, text: string, width: number, opts: CommentaryOpts): number {
  const fit = fitAccent(ctx.c, text, width - opts.pad * 2, opts.maxLines, opts.maxSize, opts.minSize);
  return opts.pad * 2 + fit.height;
}

/** Rounded verdict tile. Returns the tile bottom. */
function drawCommentary(
  ctx: RenderCtx,
  text: string,
  x: number,
  top: number,
  width: number,
  opts: CommentaryOpts & { bg?: string; color?: string; barColor?: string },
): number {
  const { c, th } = ctx;
  const pad = opts.pad;
  const fit = fitAccent(c, text, width - pad * 2, opts.maxLines, opts.maxSize, opts.minSize);
  const h = pad * 2 + fit.height;

  fillRoundRect(c, x, top, width, h, 32, opts.bg ?? th.tile);
  drawFitted(c, fit, x + pad, top + pad, (s) => FONT.display(s, 600), opts.color ?? th.ink);
  return top + h;
}

function drawGlyphMedallion(
  ctx: RenderCtx,
  glyph: string,
  x: number,
  y: number,
  size: number,
  spot: { bg: string; ink: string },
  radius?: number,
): void {
  const { c } = ctx;
  fillRoundRect(c, x, y, size, size, radius ?? Math.round(size * 0.28), spot.bg);
  setType(c, FONT.body(90, 700), spot.ink);
  const fit = fitDisplay(c, glyph, size - 36, 1, Math.round(size * 0.56), 34, 700);
  const fontFn = (s: number) => FONT.body(s, 700);
  drawFitted(c, fit, x + size / 2, y + (size - fit.size) / 2 - 2, fontFn, spot.ink, 'center');
}

/** Winner tile: "Goes to" + names on a spot-colour tile. Returns tile bottom. */
function drawWinnerTile(
  ctx: RenderCtx,
  winners: string[],
  x: number,
  y: number,
  width: number,
  spot: { bg: string; ink: string },
  opts: { label: string; maxSize: number; minSize: number; labelSize: number; padX: number; padY: number; radius?: number },
): number {
  const { c } = ctx;
  const namesFit = fitDisplay(c, joinNames(winners), width - opts.padX * 2, 2, opts.maxSize, opts.minSize, 800, 1.08);
  const h = opts.padY + opts.labelSize + 12 + namesFit.height + opts.padY;
  fillRoundRect(c, x, y, width, h, opts.radius ?? 34, spot.bg);
  setType(c, FONT.body(opts.labelSize, 700), withAlpha(spot.ink, 0.7));
  c.fillText(opts.label, x + opts.padX, y + opts.padY + opts.labelSize * 0.82);
  drawFitted(c, namesFit, x + opts.padX, y + opts.padY + opts.labelSize + 12, (s) => FONT.display(s, 800), spot.ink);
  return y + h;
}

/* ------------------------------------------------------------------------- */
/*  Portrait (square + story)                                                */
/* ------------------------------------------------------------------------- */

function drawAwardPortrait(
  ctx: RenderCtx,
  award: AwardResult,
  winners: string[],
  commentary: string,
  spot: { bg: string; ink: string },
  cat: string,
): void {
  const { c, f, th, analysis, options } = ctx;
  const tall = f.isTall;
  const x = f.left;
  const W = f.contentW;
  const bottom = f.contentBottom;
  let y = drawTagRow(ctx, sentenceCase(cat), 'Yap Awards', { bg: spot.bg, ink: spot.ink });
  y += tall ? 38 : 26;

  // Award name
  const nameFit = fitDisplay(c, award.name, W, 2, tall ? 144 : 84, tall ? 64 : 46);
  y = drawFitted(c, nameFit, x, y, (s) => FONT.display(s, 800), th.ink);
  y += tall ? 22 : 16;

  // Tagline in the softer accent weight
  const tagFit = fitAccent(c, award.tagline, W, 2, tall ? 44 : 30, tall ? 28 : 21);
  y = drawFitted(c, tagFit, x, y, (s) => FONT.display(s, 600), th.muted);
  y += tall ? 32 : 22;

  const winnerLabel = award.tied ? 'Joint winners' : 'Goes to';

  if (tall) {
    // Glyph medallion on the left, winner tile on the right.
    const med = 172;
    const rightX = x + med + 20;
    const rightW = W - med - 20;
    const namesFit = fitDisplay(c, joinNames(winners), rightW - 56, 2, 58, 34, 800, 1.08);
    const tileH = Math.max(med, 28 + 24 + 12 + namesFit.height + 28);

    drawGlyphMedallion(ctx, award.glyph, x, y, med, spot, 48);
    fillRoundRect(c, rightX, y, rightW, tileH, 36, spot.bg);
    setType(c, FONT.body(22, 700), withAlpha(spot.ink, 0.7));
    c.fillText(winnerLabel, rightX + 28, y + 28 + 22 * 0.82);
    drawFitted(c, namesFit, rightX + 28, y + 28 + 22 + 12, (s) => FONT.display(s, 800), spot.ink);
    y += tileH + 32;
  } else {
    y = drawWinnerTile(ctx, winners, x, y, W, spot, {
      label: winnerLabel,
      maxSize: 54,
      minSize: 32,
      labelSize: 20,
      padX: 28,
      padY: 28,
    });
    y += 20;
  }

  // Metric block, vertically centred in the space between the winner tile and the footer.
  const labelSize = tall ? 22 : 19;
  const secSize = tall ? 21 : 18;
  const metricDisplay = award.winners[0]?.metricDisplay ?? '';
  const metFit = fitBody(c, metricDisplay, W, tall ? 2 : 1, tall ? 42 : 32, tall ? 26 : 20, 700);
  const secondary = !award.tied ? award.winners[0]?.secondary : null;
  const labelGap = 12;
  const secGap = tall ? 16 : 12;
  const blockH = labelSize + labelGap + metFit.height + (secondary ? secGap + secSize : 0);

  // Commentary tile anchored to the bottom; runner-up sits just above it.
  const runner = !award.tied && award.runnerUp ? award.runnerUp : null;
  const runnerSize = tall ? 21 : 18;
  const comPad = tall ? 34 : 28;
  const comSize = tall ? 38 : 28;
  const comMin = tall ? 26 : 21;
  const maxLines = tall ? 4 : 3;
  const comH = commentaryHeight(ctx, commentary, W, {
    size: comSize,
    maxSize: comSize,
    minSize: comMin,
    maxLines,
    pad: comPad,
  });
  const comTop = bottom - comH;
  const runnerBaseline = comTop - 24;
  const zoneEnd = runner ? runnerBaseline - runnerSize - 14 : comTop - 18;
  const zoneStart = y + 14;
  const metricTop = zoneEnd - blockH > zoneStart ? zoneStart + (zoneEnd - zoneStart - blockH) / 2 : zoneStart;

  if (metricTop + blockH <= comTop - 12) {
    setType(c, FONT.body(labelSize, 600), th.muted);
    c.fillText(award.metricLabel, x, metricTop + labelSize * 0.82);
    const after = drawFitted(c, metFit, x, metricTop + labelSize + labelGap, (s) => FONT.body(s, 700), th.ink);
    if (secondary) {
      setType(c, FONT.body(secSize, 500), th.muted);
      c.fillText(ellipsize(c, secondary, W), x, after + secGap + secSize * 0.82);
    }
  }

  if (runner) {
    const runnerName = displayNameFor(analysis, runner.participantKey, runner.name, options);
    setType(c, FONT.body(runnerSize, 600), th.muted);
    c.fillText(
      ellipsize(c, `Runner-up · ${runnerName} — ${runner.metricDisplay}`, W),
      x,
      runnerBaseline,
    );
  }
  drawCommentary(ctx, commentary, x, comTop, W, {
    size: comSize,
    maxSize: comSize,
    minSize: comMin,
    maxLines,
    pad: comPad,
    barColor: spot.bg,
  });
}

/* ------------------------------------------------------------------------- */
/*  Landscape                                                                */
/* ------------------------------------------------------------------------- */

function drawAwardWide(
  ctx: RenderCtx,
  award: AwardResult,
  winners: string[],
  commentary: string,
  spot: { bg: string; ink: string },
  cat: string,
): void {
  const { c, f, th, analysis, options } = ctx;
  const top = f.contentTop;
  const bottom = f.contentBottom;

  // ---- Right panel: spot-colour trophy tile --------------------------------
  const panelW = 610;
  const panelX = f.right - panelW;
  const panelH = bottom - top;
  const pIn = 38;
  fillRoundRect(c, panelX, top, panelW, panelH, 38, spot.bg);

  setType(c, FONT.body(18, 700), withAlpha(spot.ink, 0.7));
  c.fillText('Yap Awards', panelX + pIn, top + pIn + 16);
  c.textAlign = 'right';
  c.fillText(sentenceCase(cat), panelX + panelW - pIn, top + pIn + 16);
  c.textAlign = 'left';

  // Big glyph, centred in the upper area
  const winnersFit = fitDisplay(c, joinNames(winners), panelW - pIn * 2, 2, 60, 32, 800, 1.02);
  const winnerTop = bottom - pIn - 22 - 10 - winnersFit.height;
  const glyphAreaTop = top + pIn + 40;
  const glyphAreaH = winnerTop - 28 - glyphAreaTop;
  const glyphFit = fitDisplay(c, award.glyph, panelW - pIn * 2 - 40, 1, Math.min(250, glyphAreaH), 96, 700);
  const glyphTop = glyphAreaTop + (glyphAreaH - glyphFit.height) / 2;
  drawFitted(c, glyphFit, panelX + panelW / 2, glyphTop, (s) => FONT.body(s, 700), spot.ink, 'center');

  setType(c, FONT.body(22, 700), withAlpha(spot.ink, 0.7));
  c.fillText(award.tied ? 'Joint winners' : 'Goes to', panelX + pIn, winnerTop - 12);
  drawFitted(c, winnersFit, panelX + pIn, winnerTop, (s) => FONT.display(s, 800), spot.ink);

  // ---- Left column ---------------------------------------------------------
  const leftX = f.left;
  const leftW = panelX - 44 - leftX;

  let y = drawTagRow(ctx, sentenceCase(cat), 'Yap Awards', {
    bg: spot.bg,
    ink: spot.ink,
    rightEdge: leftX + leftW,
  });
  y += 26;

  const nameFit = fitDisplay(c, award.name, leftW, 2, 100, 48);
  y = drawFitted(c, nameFit, leftX, y, (s) => FONT.display(s, 800), th.ink);
  y += 16;

  const tagFit = fitAccent(c, award.tagline, leftW, 2, 34, 23);
  y = drawFitted(c, tagFit, leftX, y, (s) => FONT.display(s, 600), th.muted);

  // Bottom-anchored commentary tile, runner-up line, then the metric above.
  const comPad = 28;
  const comSize = 29;
  const comH = commentaryHeight(ctx, commentary, leftW, {
    size: comSize,
    maxSize: comSize,
    minSize: 21,
    maxLines: 3,
    pad: comPad,
  });
  const comTop = bottom - comH;

  const runner = !award.tied && award.runnerUp ? award.runnerUp : null;
  let above = comTop - 26;
  if (runner) {
    const runnerName = displayNameFor(analysis, runner.participantKey, runner.name, options);
    setType(c, FONT.body(18, 600), th.muted);
    c.fillText(ellipsize(c, `Runner-up · ${runnerName} — ${runner.metricDisplay}`, leftW), leftX, comTop - 22);
    above -= 34;
  }

  const secondary = !award.tied ? award.winners[0]?.secondary : null;
  const metricDisplay = award.winners[0]?.metricDisplay ?? '';
  const metFit = fitBody(c, metricDisplay, leftW, 1, 34, 22, 700);
  const secSize = 18;
  const metricBlockH = 19 + 12 + metFit.height + (secondary ? 12 + secSize : 0);
  const metricTop = above - metricBlockH;

  if (metricTop > y + 8) {
    setType(c, FONT.body(19, 600), th.muted);
    c.fillText(award.metricLabel, leftX, metricTop + 19 * 0.82);
    const after = drawFitted(c, metFit, leftX, metricTop + 19 + 12, (s) => FONT.body(s, 700), th.ink);
    if (secondary) {
      setType(c, FONT.body(secSize, 500), th.muted);
      c.fillText(ellipsize(c, secondary, leftW), leftX, after + 12 + secSize * 0.82);
    }
  }

  drawCommentary(ctx, commentary, leftX, comTop, leftW, {
    size: comSize,
    maxSize: comSize,
    minSize: 21,
    maxLines: 3,
    pad: comPad,
    barColor: spot.bg,
  });
}

/* ------------------------------------------------------------------------- */
/*  Entry                                                                    */
/* ------------------------------------------------------------------------- */

export function drawAwardCard(ctx: RenderCtx, award: AwardResult): void {
  const { f, th, analysis, options } = ctx;
  const spot = spotFor(th, award.accent);
  const winners = awardWinnerNames(analysis, award, options);
  const commentary = localiseAwardText(award.commentary, award, analysis, options);
  const cat = awardCategoryHeadline(award);

  if (f.isWide) {
    drawAwardWide(ctx, award, winners, commentary, spot, cat);
  } else {
    drawAwardPortrait(ctx, award, winners, commentary, spot, cat);
  }
}
