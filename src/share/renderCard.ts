/**
 * Share-card entry point.
 *
 * Usage:
 *   await ensureCardFonts();
 *   const summary = renderCard(canvas, analysis, options);
 *   const blob = await canvasToBlob(canvas);
 */

import type { AnalysisResult } from '../analytics/types';
import { CARD_FORMATS, CARD_THEMES, displayNameFor, frameFor, resolveCardSubject } from './cardKit';
import type { CardOptions } from './cardKit';
import { drawChrome } from './cardFrame';
import type { RenderCtx } from './cardFrame';
import { drawAwardCard } from './awardCard';
import { drawParticipantCard } from './participantCard';
import { drawGroupCard } from './groupCard';
import { drawRecapCard } from './recapCard';
import { formatDateRange } from '../lib/format';

export * from './cardKit';

export interface RenderSummary {
  /** What was actually drawn (after privacy + fallback resolution). */
  type: 'award' | 'participant' | 'group' | 'recap';
  awardId: string | null;
  participantKey: string | null;
  width: number;
  height: number;
}

export function renderCard(canvas: HTMLCanvasElement, analysis: AnalysisResult, options: CardOptions): RenderSummary {
  const format = CARD_FORMATS[options.format] ?? CARD_FORMATS.square;
  if (canvas.width !== format.width) canvas.width = format.width;
  if (canvas.height !== format.height) canvas.height = format.height;

  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas 2D is not available in this browser.');

  const theme = CARD_THEMES[options.theme] ?? CARD_THEMES.paper;
  const frame = frameFor(options.format in CARD_FORMATS ? options.format : 'square');
  const subject = resolveCardSubject(analysis, options);

  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = theme.bg;
  c.fillRect(0, 0, frame.w, frame.h);

  const ctx: RenderCtx = { c, f: frame, th: theme, analysis, options };
  drawChrome(ctx);

  let drawn: RenderSummary['type'] = options.type;

  if (options.type === 'award' && subject.award) {
    drawAwardCard(ctx, subject.award);
  } else if (options.type === 'participant' && subject.participant) {
    drawParticipantCard(ctx, subject.participant);
  } else if (options.type === 'group') {
    drawGroupCard(ctx);
  } else {
    // Overall recap — also the graceful fallback when no award/participant can be shown.
    drawn = 'recap';
    drawRecapCard(ctx);
  }

  c.restore();

  return {
    type: drawn,
    awardId: drawn === 'award' && subject.award ? subject.award.id : null,
    participantKey: drawn === 'participant' && subject.participant ? subject.participant.key : null,
    width: frame.w,
    height: frame.h,
  };
}

/** Encode the canvas as a PNG blob (promise wrapper around `canvas.toBlob`). */
export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The browser could not encode this card as a PNG.'));
      }, type);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('The browser could not encode this card as a PNG.'));
    }
  });
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'card'
  );
}

/** Download filename, e.g. `yap-wrapped-award-certified-yapper.png`. */
export function cardFileName(
  analysis: AnalysisResult,
  options: CardOptions,
  summary?: Pick<RenderSummary, 'type' | 'awardId' | 'participantKey'>,
): string {
  const type = summary?.type ?? options.type;
  const prefix = analysis.meta.demo ? 'yap-wrapped-demo' : 'yap-wrapped';
  let subject: string;
  if (type === 'award') {
    const id = summary?.awardId ?? options.awardId ?? 'award';
    const awardName = analysis.awards.results.find((a) => a.id === id)?.name ?? id;
    subject = `-award-${slugify(awardName)}`;
  } else if (type === 'participant') {
    const key = summary?.participantKey ?? options.participantKey;
    const p = analysis.participants.find((x) => x.key === key) ?? analysis.participants[0];
    // Honour privacy options in the filename too: anonymised cards never leak the real name.
    const displayName = p
      ? displayNameFor(analysis, p.key, p.name, options)
      : 'member';
    subject = `-participant-${slugify(displayName)}`;
  } else if (type === 'group') {
    subject = '-group-summary';
  } else {
    subject = '-recap';
  }
  const fmt = options.format === 'square' ? '' : `-${options.format}`;
  return `${prefix}${subject}${fmt}.png`;
}

/** Plain-language card title used for aria labels, share sheets and UI summaries. */
export function cardHeadline(analysis: AnalysisResult, options: CardOptions, summary?: RenderSummary): string {
  const type = summary?.type ?? options.type;
  const span = formatDateRange(analysis.overview.firstDate, analysis.overview.lastDate);
  const title = analysis.meta.title || 'Conversation';
  if (type === 'award') {
    const id = summary?.awardId ?? options.awardId;
    const award = analysis.awards.results.find((a) => a.id === id);
    return award ? `${award.name} — award card` : 'Award card';
  }
  if (type === 'participant') {
    const key = summary?.participantKey ?? options.participantKey;
    const p = analysis.participants.find((x) => x.key === key) ?? analysis.participants[0];
    return p ? `${p.name} — participant card` : 'Participant card';
  }
  if (type === 'group') return `${title} — group summary${span ? ` (${span})` : ''}`;
  return `${title} — overall recap${span ? ` (${span})` : ''}`;
}
