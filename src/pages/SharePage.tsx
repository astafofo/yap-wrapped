import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnalysisGate } from '../components/AnalysisGate';
import { ArrowLeft, ArrowRight, Check, Download, Reset, Share } from '../components/icons';
import { useApp } from '../state/AppState';
import type { AnalysisResult } from '../analytics/types';
import type { Dataset } from '../import/types';
import { anonymisedLabel, formatInt, formatTimestamp, ordinal } from '../lib/format';
import {
  CARD_FORMATS,
  CARD_FORMAT_ORDER,
  CARD_THEMES,
  CARD_THEME_ORDER,
  CARD_TYPES,
  CARD_TYPE_ORDER,
  awardWinnerNames,
  defaultCardOptions,
  displayNameFor,
  isAwardShareable,
  resolveCardSubject,
} from '../share/cardKit';
import type { CardOptions, CardType } from '../share/cardKit';
import { cardFileName, cardHeadline, canvasToBlob, ensureCardFonts, renderCard } from '../share/renderCard';
import type { RenderSummary } from '../share/renderCard';
import { quoteCandidates, quoteSnippet, toCardQuote } from '../share/quotes';

interface Status {
  tone: 'ok' | 'info' | 'error';
  text: string;
}

const TYPE_META = Object.fromEntries(CARD_TYPES.map((t) => [t.id, t])) as Record<
  CardType,
  (typeof CARD_TYPES)[number]
>;

/* ------------------------------------------------------------------------- */
/*  Entry                                                                    */
/* ------------------------------------------------------------------------- */

export function SharePage() {
  const { analysis, dataset } = useApp();
  if (!analysis) return <AnalysisGate feature="Share cards" />;
  return <ShareStudio analysis={analysis} dataset={dataset} />;
}

/* ------------------------------------------------------------------------- */
/*  Studio                                                                   */
/* ------------------------------------------------------------------------- */

function ShareStudio({ analysis, dataset }: { analysis: AnalysisResult; dataset: Dataset | null }) {
  const [options, setOptions] = useState<CardOptions>(() => defaultCardOptions(analysis));
  const [fontsReady, setFontsReady] = useState(false);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [quoteKey, setQuoteKey] = useState('');
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Load the self-hosted faces the cards draw with, then redraw once they are ready.
  useEffect(() => {
    let alive = true;
    ensureCardFonts().then(() => {
      if (alive) setFontsReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Repaint the preview whenever the card recipe changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fontsReady) return;
    renderCard(canvas, analysis, options);
  }, [analysis, options, fontsReady]);

  const resolved = useMemo(() => resolveCardSubject(analysis, options), [analysis, options]);

  const shareableAwards = useMemo(
    () => analysis.awards.results.filter((a) => isAwardShareable(a, options.hideSensitive)),
    [analysis, options.hideSensitive],
  );
  const awardedCount = useMemo(
    () => analysis.awards.results.filter((a) => a.status === 'awarded').length,
    [analysis],
  );
  const hiddenSensitiveCount = useMemo(
    () => analysis.awards.results.filter((a) => a.status === 'awarded' && a.sensitive).length,
    [analysis],
  );

  const candidates = useMemo(
    () => quoteCandidates(dataset?.messages ?? [], analysis, 80),
    [dataset, analysis],
  );

  const participants = analysis.participants;
  const format = CARD_FORMATS[options.format];
  const theme = CARD_THEMES[options.theme];

  const effectiveType: CardType =
    options.type === 'award'
      ? resolved.award
        ? 'award'
        : 'recap'
      : options.type === 'participant'
        ? resolved.participant
          ? 'participant'
          : 'recap'
        : options.type;

  const summaryForUi: RenderSummary = {
    type: effectiveType,
    awardId: effectiveType === 'award' ? (resolved.award?.id ?? null) : null,
    participantKey: effectiveType === 'participant' ? (resolved.participant?.key ?? null) : null,
    width: format.width,
    height: format.height,
  };
  const headline = cardHeadline(analysis, { ...options, type: effectiveType }, summaryForUi);
  const typeLabel = TYPE_META[effectiveType].label;

  const customCount = Object.keys(options.customNames).length;

  function patch(partial: Partial<CardOptions>) {
    setOptions((prev) => ({ ...prev, ...partial }));
    setStatus(null);
  }

  function handleHideSensitive(next: boolean) {
    setOptions((prev) => {
      const stillShareable = analysis.awards.results.filter((a) => isAwardShareable(a, next));
      let awardId = prev.awardId;
      let type = prev.type;
      if (awardId && !stillShareable.some((a) => a.id === awardId)) {
        awardId = stillShareable[0]?.id ?? null;
      }
      if (type === 'award' && stillShareable.length === 0) type = 'recap';
      return { ...prev, hideSensitive: next, awardId, type };
    });
    setStatus(null);
  }

  function setCustomName(key: string, value: string) {
    setOptions((prev) => {
      const next = { ...prev.customNames };
      if (value.trim() === '') delete next[key];
      else next[key] = value.slice(0, 28);
      return { ...prev, customNames: next };
    });
    setStatus(null);
  }

  function toggleQuote(on: boolean) {
    setStatus(null);
    if (!on) {
      setQuoteKey('');
      patch({ quote: null });
      return;
    }
    const first = candidates[0];
    if (!first) {
      setStatus({
        tone: 'info',
        text: 'No message in this selection fits the quote rules (12–180 characters, at least three words, not a bare link).',
      });
      return;
    }
    setQuoteKey(first.key);
    patch({ quote: toCardQuote(first) });
  }

  function pickQuote(key: string) {
    setQuoteKey(key);
    const candidate = candidates.find((c) => c.key === key);
    patch({ quote: candidate ? toCardQuote(candidate) : null });
  }

  async function buildExport(): Promise<{ blob: Blob; filename: string; summary: RenderSummary }> {
    await ensureCardFonts();
    const canvas = document.createElement('canvas');
    const summary = renderCard(canvas, analysis, options);
    const blob = await canvasToBlob(canvas);
    const filename = cardFileName(analysis, options, summary);
    return { blob, filename, summary };
  }

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function handleDownload() {
    if (busy) return;
    setBusy('download');
    setStatus(null);
    try {
      const { blob, filename, summary } = await buildExport();
      triggerDownload(blob, filename);
      setStatus({
        tone: 'ok',
        text: `Saved ${filename} (${summary.width} × ${summary.height} PNG) to your downloads.`,
      });
    } catch (err) {
      setStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not create the PNG. Please try again.',
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleShare() {
    if (busy) return;
    setBusy('share');
    setStatus(null);
    try {
      const { blob, filename, summary } = await buildExport();
      const file = new File([blob], filename, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: cardHeadline(analysis, options, summary),
          text: 'A recap from Yap Wrapped.',
        });
        setStatus({ tone: 'ok', text: 'Handed the PNG to your device’s share sheet.' });
      } else {
        triggerDownload(blob, filename);
        setStatus({
          tone: 'info',
          text: 'This browser can’t share files natively, so the PNG was downloaded instead.',
        });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setStatus({ tone: 'info', text: 'Share cancelled.' });
      } else {
        setStatus({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Sharing failed. Try downloading the PNG instead.',
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const quote = options.quote;
  const quoteInList = candidates.some((c) => c.key === quoteKey);
  const selectedAward = resolved.award;
  const selectedParticipant = resolved.participant;

  return (
    <div className="share-page">
      <header className="page-header share-head">
        <div className="container">
          <p className="page-header__kicker">Share cards</p>
          <h1 className="page-header__title">Make a card worth posting.</h1>
          <p className="page-header__lede">
            Pick a card, decide who stays anonymous, and save a crisp PNG in square, story or landscape format.
          </p>
          <div className="share-head__actions">
            <Link to="/results" className="btn btn--sm">
              <ArrowLeft size={16} /> Results explorer
            </Link>
            <Link to="/wrapped" className="btn btn--sm">
              <ArrowRight size={16} /> Replay the Wrapped
            </Link>
          </div>
        </div>
      </header>

      <div className="container share-body">
        {analysis.meta.demo && (
          <div className="share-demo-note" role="note">
            <span className="tag tag--lime">Demo</span>
            <p>
              <strong>Demo · fictional chat.</strong> Exported cards are labelled as a demo.{' '}
              <Link to="/import" className="link">Import your own export</Link> to make one from your chat.
            </p>
          </div>
        )}

        <div className="share-layout">
          {/* ------------------------------------------------------------ */}
          {/* Preview + export                                             */}
          {/* ------------------------------------------------------------ */}
          <aside className="share-preview" aria-label="Card preview and export">
            <div className="share-preview__inner">
              <div className="share-preview__bar">
                <span className="share-preview__label">Preview</span>
                <span className="share-preview__dims">
                  {format.width} × {format.height}
                </span>
              </div>

              <div className="share-preview__stage" data-format={options.format}>
                <div
                  className="card-canvas-wrap"
                  tabIndex={0}
                  role="group"
                  aria-label={`${headline}. ${format.ratio} preview.`}
                  style={{ aspectRatio: `${format.width} / ${format.height}` }}
                >
                  <canvas
                    ref={canvasRef}
                    width={format.width}
                    height={format.height}
                    role="img"
                    aria-label={headline}
                  />
                  {!fontsReady && <span className="share-preview__loading">Loading fonts…</span>}
                </div>
              </div>

              <figcaption className="share-preview__caption">
                <span className="share-preview__title">{headline}</span>
                <span className="share-preview__meta">
                  {typeLabel} · {theme.label} · {format.width} × {format.height}
                </span>
              </figcaption>

              <div className="share-actions">
                <button
                  type="button"
                  className="btn btn--primary btn--lg share-actions__download"
                  onClick={handleDownload}
                  disabled={busy !== null}
                >
                  {busy === 'download' ? <Reset size={18} /> : <Download size={18} />}
                  {busy === 'download' ? 'Rendering PNG…' : 'Download PNG'}
                </button>
                {canNativeShare && (
                  <button type="button" className="btn btn--lg" onClick={handleShare} disabled={busy !== null}>
                    {busy === 'share' ? <Reset size={18} /> : <Share size={18} />}
                    {busy === 'share' ? 'Opening share sheet…' : 'Share…'}
                  </button>
                )}
              </div>

              {status && (
                <p
                  className={`share-status share-status--${status.tone}`}
                  role={status.tone === 'error' ? 'alert' : 'status'}
                >
                  {status.text}
                </p>
              )}

            </div>
          </aside>

          {/* ------------------------------------------------------------ */}
          {/* Controls                                                     */}
          {/* ------------------------------------------------------------ */}
          <div className="share-controls">
            {/* 01 · Type ------------------------------------------------- */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Card type</legend>
              <div className="share-types">
                {CARD_TYPE_ORDER.map((id) => {
                  const meta = TYPE_META[id];
                  const unavailable =
                    (id === 'award' && shareableAwards.length === 0) ||
                    (id === 'participant' && participants.length === 0);
                  const active = options.type === id;
                  return (
                    <label
                      key={id}
                      className={`share-type${active ? ' is-active' : ''}${unavailable ? ' is-disabled' : ''}`}
                    >
                      <input
                        type="radio"
                        name="card-type"
                        value={id}
                        checked={active}
                        disabled={unavailable}
                        onChange={() => patch({ type: id })}
                      />
                      <span className="share-type__body">
                        <span className="share-type__label display">{meta.label}</span>
                        <span className="share-type__blurb">{meta.blurb}</span>
                      </span>
                      <span className="share-type__mark" aria-hidden="true">
                        <Check size={15} />
                      </span>
                    </label>
                  );
                })}
              </div>
              {shareableAwards.length === 0 && (
                <p className="share-note small muted">
                  {awardedCount === 0
                    ? 'No awards were handed out for this selection, so award cards are switched off. Skipped awards are never shown.'
                    : 'Every awarded trophy is marked sensitive and hidden by “Hide sensitive stats”. Show sensitive stats below to feature one on a card.'}
                </p>
              )}
            </fieldset>

            {/* 02 · Format ----------------------------------------------- */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Format</legend>
              <div className="share-seg">
                {CARD_FORMAT_ORDER.map((id) => {
                  const spec = CARD_FORMATS[id];
                  const active = options.format === id;
                  return (
                    <label key={id} className={`share-seg__opt${active ? ' is-active' : ''}`}>
                      <input
                        type="radio"
                        name="card-format"
                        value={id}
                        checked={active}
                        onChange={() => patch({ format: id })}
                      />
                      <span className="share-seg__label">{spec.label}</span>
                      <span className="share-seg__meta">{spec.ratio}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* 03 · Theme ------------------------------------------------ */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Theme</legend>
              <div className="share-themes">
                {CARD_THEME_ORDER.map((id) => {
                  const t = CARD_THEMES[id];
                  const active = options.theme === id;
                  return (
                    <label key={id} className={`share-theme${active ? ' is-active' : ''}`}>
                      <input
                        type="radio"
                        name="card-theme"
                        value={id}
                        checked={active}
                        onChange={() => patch({ theme: id })}
                      />
                      <span
                        className="share-theme__swatch"
                        style={{ background: t.bg, color: t.ink, borderColor: t.rule }}
                        aria-hidden="true"
                      >
                        <span
                          className="share-theme__swatch-a display"
                          style={{ background: t.accent, color: t.accentInk }}
                        >
                          Aa
                        </span>
                        <span className="share-theme__swatch-bar" style={{ background: t.ink }} />
                        <span
                          className="share-theme__swatch-bar share-theme__swatch-bar--short"
                          style={{ background: t.secondary }}
                        />
                      </span>
                      <span className="share-theme__body">
                        <span className="share-theme__label display">{t.label}</span>
                        <span className="share-theme__blurb">{t.blurb}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* 04 · Subject ---------------------------------------------- */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Featured</legend>

              {options.type === 'award' && (
                <>
                  <label className="field-label" htmlFor="share-award">
                    Trophy
                  </label>
                  <select
                    id="share-award"
                    className="select"
                    value={selectedAward?.id ?? ''}
                    disabled={shareableAwards.length === 0}
                    onChange={(e) => patch({ awardId: e.target.value || null })}
                  >
                    {shareableAwards.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} — {awardWinnerNames(analysis, a, options).join(', ')}
                      </option>
                    ))}
                  </select>
                  <p className="share-note small muted">
                    {shareableAwards.length} of {awardedCount} awarded {awardedCount === 1 ? 'trophy' : 'trophies'} can
                    appear on cards.
                    {options.hideSensitive && hiddenSensitiveCount > 0
                      ? ` ${hiddenSensitiveCount} sensitive ${hiddenSensitiveCount === 1 ? 'award is' : 'awards are'} hidden by “Hide sensitive stats”.`
                      : ''}{' '}
                    Skipped awards are never offered.
                  </p>
                </>
              )}

              {options.type === 'participant' && (
                <>
                  <label className="field-label" htmlFor="share-participant">
                    Person
                  </label>
                  <select
                    id="share-participant"
                    className="select"
                    value={selectedParticipant?.key ?? ''}
                    onChange={(e) => patch({ participantKey: e.target.value || null })}
                  >
                    {participants.map((p) => (
                      <option key={p.key} value={p.key}>
                        {displayNameFor(analysis, p.key, p.name, options)} · {formatInt(p.messages)} messages ·{' '}
                        {ordinal(p.rank + 1)}
                      </option>
                    ))}
                  </select>
                  <p className="share-note small muted">
                    One person’s rap sheet: message share, busiest hour, favourite words, top emoji and signature
                    stats.
                  </p>
                </>
              )}

              {(options.type === 'recap' || options.type === 'group') && (
                <p className="share-note small muted">
                  {options.type === 'recap'
                    ? 'The overall recap covers everyone and everything in your current selection. Switch to Award or Participant to put one trophy or one person on the poster.'
                    : 'The group summary covers the whole chat in your current selection: top yappers, busiest day, emoji and hour. Switch to Award or Participant to narrow the focus.'}
                </p>
              )}
            </fieldset>

            {/* 05 · Privacy & names -------------------------------------- */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Privacy &amp; names</legend>

              <div className="share-checks">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={options.hideSensitive}
                    onChange={(e) => handleHideSensitive(e.target.checked)}
                  />
                  <span>
                    <strong>Hide sensitive stats</strong>{' '}
                    <span className="muted">— keeps reply-speed and inactivity awards off cards.</span>
                  </span>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={options.anonymise}
                    onChange={(e) => patch({ anonymise: e.target.checked })}
                  />
                  <span>
                    <strong>Anonymise people</strong>{' '}
                    <span className="muted">— swap names for Member A, Member B… on the card.</span>
                  </span>
                </label>
              </div>

              <details className="share-names">
                <summary>
                  <span className="share-names__summary">Custom display names</span>
                  <span className="share-names__count">
                    {customCount}/{participants.length} set
                  </span>
                </summary>
                <p className="small muted share-names__intro">
                  Replace how someone appears on this card — nicknames, initials, or code names. Custom names win
                  over anonymising.
                </p>
                <div className="share-names__grid">
                  {participants.map((p, i) => {
                    const inputId = `share-name-${i}`;
                    const shown = displayNameFor(analysis, p.key, p.name, options);
                    const fallback = options.anonymise ? anonymisedLabel(i) : p.name;
                    return (
                      <div key={p.key} className="share-name">
                        <label className="share-name__real small muted" htmlFor={inputId}>
                          {p.name} · #{p.rank + 1}
                        </label>
                        <input
                          id={inputId}
                          className="input"
                          type="text"
                          maxLength={28}
                          autoComplete="off"
                          spellCheck={false}
                          value={options.customNames[p.key] ?? ''}
                          placeholder={fallback}
                          onChange={(e) => setCustomName(p.key, e.target.value)}
                        />
                        <span className="share-name__preview small muted">
                          Shows as <strong>{shown}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>
                {customCount > 0 && (
                  <button type="button" className="btn btn--sm share-names__reset" onClick={() => patch({ customNames: {} })}>
                    <Reset size={15} /> Clear custom names
                  </button>
                )}
              </details>
            </fieldset>

            {/* 06 · Quote ------------------------------------------------ */}
            <fieldset className="share-panel">
              <legend className="share-panel__legend">Optional quote</legend>

              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(quote)}
                  disabled={candidates.length === 0 && !quote}
                  onChange={(e) => toggleQuote(e.target.checked)}
                />
                <span>
                  <strong>Quote a message</strong>{' '}
                  <span className="muted">— off by default. Plain text only; mentions, links and markdown are cleaned.</span>
                </span>
              </label>

              {candidates.length === 0 && !quote && (
                <p className="share-note small muted">
                  No message in this selection fits the quote rules (12–180 characters, at least three words, not a bare
                  link).
                </p>
              )}

              {quote && (
                <div className="share-quote">
                  <label className="field-label" htmlFor="share-quote-pick">
                    Pick a message — {formatInt(candidates.length)} candidates, shortest and punchiest first
                  </label>
                  <select
                    id="share-quote-pick"
                    className="select"
                    value={quoteInList ? quoteKey : ''}
                    onChange={(e) => pickQuote(e.target.value)}
                  >
                    {!quoteInList && <option value="">Current quote</option>}
                    {candidates.map((c) => (
                      <option key={c.key} value={c.key}>
                        {displayNameFor(analysis, c.authorKey, c.authorName, options)}: “{quoteSnippet(c.text, 56)}”
                      </option>
                    ))}
                  </select>
                  <blockquote className="share-quote__preview">
                    <p>“{quote.text}”</p>
                    <footer>
                      — {displayNameFor(analysis, quote.authorKey, quote.authorName, options)}
                      {quote.timestamp != null
                        ? ` · ${formatTimestamp(quote.timestamp, analysis.meta.timezone)}`
                        : ''}
                    </footer>
                  </blockquote>
                  <p className="small muted">
                    Quoted messages come only from the people and dates in your current selection. The author follows
                    your anonymise and custom-name settings.
                  </p>
                </div>
              )}
            </fieldset>

          </div>
        </div>
      </div>
    </div>
  );
}
