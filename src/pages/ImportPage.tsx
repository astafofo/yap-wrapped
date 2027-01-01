import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, countIncludedMessages } from '../state/AppState';
import { parseFiles } from '../import/client';
import { listParticipants } from '../import/pipeline';
import type { ParseProgress } from '../import/protocol';
import type { SerializedError } from '../import/protocol';
import type { RejectedFile } from '../import/pipeline';
import { FILESIZE_LIMITS, SUPPORTED_EXTENSIONS, authorKeyOf, isExcludedType } from '../import/types';
import type { Dataset, NormalizedMessage } from '../import/types';
import { runAnalysis } from '../analytics/client';
import { AnalysisError } from '../analytics/client';
import { availableTimeZones, browserTimeZone, localDateOf, offsetLabel } from '../analytics/time';
import { formatDateRange, formatInt, formatPercent, pluralise } from '../lib/format';
import { ArrowLeft, ArrowRight, Check, Close, Info, Lock, Reset, Spark, Upload } from '../components/icons';
import { YapMark } from '../components/brand';

type Step = 'drop' | 'review';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function scopeCount(
  datasetMessages: Parameters<typeof countIncludedMessages>[0],
  keys: Set<string>,
  dateFrom: string | null,
  dateTo: string | null,
  timezone: string,
): number {
  let n = 0;
  for (const m of datasetMessages) {
    if (isExcludedType(m.type)) continue;
    if (!keys.has(authorKeyOf(m))) continue;
    if (dateFrom || dateTo) {
      const d = localDateOf(m.timestamp, timezone);
      if (dateFrom && d < dateFrom) continue;
      if (dateTo && d > dateTo) continue;
    }
    n += 1;
  }
  return n;
}

/** Earliest and latest in-scope local dates for a dataset, or empty strings when there is nothing to analyse. */
function dateBounds(messages: NormalizedMessage[], tz: string): { min: string; max: string } {
  let min = '9999-12-31';
  let max = '0000-01-01';
  for (const m of messages) {
    if (isExcludedType(m.type)) continue;
    const d = localDateOf(m.timestamp, tz);
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return min <= max ? { min, max } : { min: '', max: '' };
}

export function ImportPage() {
  const { dataset, setDataset, setAnalysis, updateScope } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>(dataset ? 'review' : 'drop');
  const [staged, setStaged] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [failures, setFailures] = useState<SerializedError[]>([]);
  const [rejected, setRejected] = useState<RejectedFile[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisFraction, setAnalysisFraction] = useState(0);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const parseAbort = useRef<AbortController | null>(null);
  const analysisAbort = useRef<AbortController | null>(null);

  // Selection form state. Initialised lazily from whatever dataset is already in memory,
  // and reset explicitly whenever a new dataset is adopted in an event handler.
  const datasetId = dataset;
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    () => new Set(dataset ? listParticipants(dataset.messages).map((p) => p.key) : []),
  );
  const [dateFrom, setDateFrom] = useState(() =>
    dataset ? dateBounds(dataset.messages, browserTimeZone()).min : '',
  );
  const [dateTo, setDateTo] = useState(() => (dataset ? dateBounds(dataset.messages, browserTimeZone()).max : ''));
  const [timezone, setTimezone] = useState(() => browserTimeZone());

  const participants = useMemo(() => (datasetId ? listParticipants(datasetId.messages) : []), [datasetId]);
  const bounds = useMemo(() => {
    if (!datasetId) return { min: '', max: '' };
    return dateBounds(datasetId.messages, timezone);
  }, [datasetId, timezone]);

  const resetFormFromDataset = (ds: Dataset) => {
    setSelectedKeys(new Set(listParticipants(ds.messages).map((p) => p.key)));
    const tz = browserTimeZone();
    const range = dateBounds(ds.messages, tz);
    setDateFrom(range.min);
    setDateTo(range.max);
    setTimezone(tz);
    setAnalysisError(null);
    setFormError(null);
  };

  useEffect(
    () => () => {
      parseAbort.current?.abort();
      analysisAbort.current?.abort();
    },
    [],
  );

  const zones = useMemo(() => {
    const list = availableTimeZones();
    const own = browserTimeZone();
    return list.includes(own) ? list : [own, ...list];
  }, []);

  const addFiles = (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const incoming = Array.from(fileList);
    setStaged((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}:${f.lastModified}`));
      const next = [...prev];
      for (const f of incoming) {
        const k = `${f.name}:${f.size}:${f.lastModified}`;
        if (!seen.has(k)) {
          seen.add(k);
          next.push(f);
        }
      }
      return next;
    });
    setParseError(null);
  };

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(event.target.files);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    addFiles(event.dataTransfer.files);
  };

  const startParsing = async () => {
    if (staged.length === 0 || parsing) return;
    setParsing(true);
    setParseError(null);
    setFailures([]);
    setRejected([]);
    setProgress(null);
    const controller = new AbortController();
    parseAbort.current = controller;
    try {
      const outcome = await parseFiles(staged, {
        onProgress: setProgress,
        signal: controller.signal,
      });
      setFailures(outcome.failures);
      setRejected(outcome.rejected);
      if (outcome.dataset) {
        setDataset(outcome.dataset);
        resetFormFromDataset(outcome.dataset);
        setStaged([]);
        setStep('review');
      } else if (outcome.failures.length === 0 && outcome.rejected.length > 0) {
        setParseError('None of those files could be accepted. Check the notes below and try again.');
      } else {
        setParseError('None of those files could be read as a Discord chat export.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        setParseError(error instanceof Error ? error.message : 'Something went wrong while reading the files.');
      }
    } finally {
      setParsing(false);
      setProgress(null);
      parseAbort.current = null;
    }
  };

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setFormError(null);
  };

  const selectAll = () => {
    setSelectedKeys(new Set(participants.map((p) => p.key)));
    setFormError(null);
  };

  const includedCount = useMemo(() => {
    if (!datasetId) return 0;
    return scopeCount(datasetId.messages, selectedKeys, dateFrom || null, dateTo || null, timezone);
  }, [datasetId, selectedKeys, dateFrom, dateTo, timezone]);

  const startAnalysis = async () => {
    if (!datasetId || analyzing) return;
    if (selectedKeys.size === 0) {
      setFormError('Pick at least one participant to include in the recap.');
      return;
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setFormError('The start date is after the end date. Flip them or clear one of the bounds.');
      return;
    }
    const scope = {
      participantKeys: Array.from(selectedKeys),
      dateFrom: dateFrom || null,
      dateTo: dateTo || null,
      timezone,
    };
    const count = scopeCount(datasetId.messages, selectedKeys, scope.dateFrom, scope.dateTo, timezone);
    if (count === 0) {
      setFormError('That selection contains no messages. Widen the dates or add a participant.');
      return;
    }
    setFormError(null);
    setAnalysisError(null);
    setAnalyzing(true);
    setAnalysisFraction(0);
    const controller = new AbortController();
    analysisAbort.current = controller;
    try {
      const result = await runAnalysis(
        {
          messages: datasetId.messages,
          scope,
          title: datasetId.meta.title,
          subtitle: datasetId.meta.subtitle,
          demo: datasetId.demo,
          files: datasetId.files,
          formats: datasetId.meta.formats,
        },
        { onProgress: setAnalysisFraction, signal: controller.signal },
      );
      updateScope(scope);
      setAnalysis(result);
      navigate('/wrapped');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        setAnalysisError(
          error instanceof AnalysisError ? error.message : 'Analysis failed unexpectedly. Try a narrower selection.',
        );
      }
    } finally {
      setAnalyzing(false);
      analysisAbort.current = null;
    }
  };

  const cancelAnalysis = () => {
    analysisAbort.current?.abort();
    analysisAbort.current = null;
    setAnalyzing(false);
  };

  const replaceFiles = () => {
    setStep('drop');
    setStaged([]);
    setFailures([]);
    setRejected([]);
    setParseError(null);
    setFormError(null);
    setAnalysisError(null);
  };

  const maxFileMb = Math.round(FILESIZE_LIMITS.maxFileBytes / 1024 / 1024);

  /* ---------------------------------------------------------------------- */

  return (
    <div className="import-page">
      <header className="import-head">
        <div className="container">
          <p className="import-head__kicker">Import</p>
          <h1 className="import-head__title">
            {step === 'drop' ? (
              <>
                Drop the yap<span className="import-head__dot">.</span>
              </>
            ) : (
              <>
                Pick who’s in<span className="import-head__dot">.</span>
              </>
            )}
          </h1>
          <p className="import-head__lede">
            {step === 'drop'
              ? 'Add a DiscordChatExporter file and Yap Wrapped will read it. JSON, HTML, TXT and CSV all work — JSON carries the most detail, including voice calls.'
              : 'Choose who and when to include, and which timezone to judge their sleep schedule in. You can change any of this before the recap is built.'}
          </p>
          <ol className="import-steps" aria-label="Progress">
            <li className={step === 'drop' ? 'is-current' : 'is-done'}>
              <span className="import-steps__n" aria-hidden="true">
                {step === 'drop' ? '1' : <Check size={15} />}
              </span>
              Read files
            </li>
            <li className={step === 'review' ? 'is-current' : ''}>
              <span className="import-steps__n" aria-hidden="true">
                2
              </span>
              Pick the scope
            </li>
            <li>
              <span className="import-steps__n" aria-hidden="true">
                3
              </span>
              Get wrapped
            </li>
          </ol>
        </div>
      </header>

      <section className="import-body">
        <div className="container">
          {step === 'drop' && (
            <div className="import-drop-grid">
              <div className="import-drop-main">
                <div
                  className={`dropzone${dragOver ? ' is-over' : ''}${parsing ? ' is-busy' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                >
                  <span className="dropzone__icon" aria-hidden="true">
                    <Upload size={30} />
                  </span>
                  <p className="dropzone__kicker">JSON, HTML, TXT or CSV</p>
                  <h2 className="dropzone__title">
                    Drag your export here<span>.</span>
                  </h2>
                  <p className="dropzone__hint">
                    Or choose the files yourself. JSON gives the most detail, including voice calls. Up to{' '}
                    {FILESIZE_LIMITS.maxFiles} files, {maxFileMb} MB each.
                  </p>
                  <input
                    ref={inputRef}
                    id="file-input"
                    className="sr-only"
                    type="file"
                    multiple
                    accept={Object.keys(SUPPORTED_EXTENSIONS).map((e) => `.${e}`).join(',')}
                    onChange={handleInput}
                    disabled={parsing}
                  />
                  <button
                    type="button"
                    className="btn btn--primary btn--lg"
                    onClick={() => inputRef.current?.click()}
                    disabled={parsing}
                  >
                    <Upload size={18} /> Choose files
                  </button>
                  <p className="dropzone__note">
                    <Lock size={14} /> Nothing is uploaded. Files stay in this tab.
                  </p>
                </div>

                {staged.length > 0 && (
                  <div className="file-queue">
                    <div className="file-queue__head">
                      <h3 className="file-queue__title">{pluralise(staged.length, 'file')} ready to read</h3>
                      <button type="button" className="link-btn" onClick={() => setStaged([])} disabled={parsing}>
                        Clear all
                      </button>
                    </div>
                    <ul className="file-queue__list">
                      {staged.map((f) => {
                        const ext = fileExt(f.name);
                        const ok = Boolean(SUPPORTED_EXTENSIONS[ext]);
                        return (
                          <li key={`${f.name}:${f.size}:${f.lastModified}`} className={ok ? '' : 'is-bad'}>
                            <span className="file-queue__ext">{ext || '???'}</span>
                            <span className="file-queue__name">
                              {f.name}
                              <small>{formatBytes(f.size)}</small>
                            </span>
                            <button
                              type="button"
                              className="icon-btn file-queue__remove"
                              aria-label={`Remove ${f.name}`}
                              onClick={() => setStaged((prev) => prev.filter((x) => x !== f))}
                              disabled={parsing}
                            >
                              <Close size={16} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {!parsing ? (
                      <div className="file-queue__actions">
                        <button type="button" className="btn btn--primary btn--lg" onClick={startParsing}>
                          <Spark size={18} /> Read {pluralise(staged.length, 'file')}
                        </button>
                        <p className="file-queue__note">Large exports can take a few seconds.</p>
                      </div>
                    ) : (
                      <div className="parse-progress" role="status" aria-live="polite">
                        <div className="parse-progress__bar">
                          <span style={{ width: `${Math.round((progress?.overall ?? 0.02) * 100)}%` }} />
                        </div>
                        <div className="parse-progress__meta">
                          <span>{progress?.label ?? 'Starting the parser…'}</span>
                          <span>{Math.round((progress?.overall ?? 0) * 100)}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(parseError || failures.length > 0 || rejected.length > 0) && (
                  <div className="import-issues" role="alert">
                    {parseError && (
                      <p className="import-issues__lead">
                        <Info size={17} /> {parseError}
                      </p>
                    )}
                    {rejected.length > 0 && (
                      <div className="import-issues__group">
                        <h3 className="import-issues__title">Not accepted</h3>
                        <ul>
                          {rejected.map((r, i) => (
                            <li key={`${r.name}:${i}`}>
                              <strong>{r.name}</strong> — {r.message}
                              {r.hint && <span className="import-issues__hint">{r.hint}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {failures.length > 0 && (
                      <div className="import-issues__group">
                        <h3 className="import-issues__title">Couldn’t read</h3>
                        <ul>
                          {failures.map((f, i) => (
                            <li key={`${f.fileName ?? 'file'}:${i}`}>
                              <strong>{f.fileName ?? 'File'}</strong> — {f.message}
                              {f.hint && <span className="import-issues__hint">{f.hint}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <aside className="import-aside">
                <div className="note-card">
                  <h2 className="note-card__title">How do I export?</h2>
                  <ol>
                    <li>
                      <span className="note-card__n" aria-hidden="true">
                        1
                      </span>
                      <p>Open DiscordChatExporter (free and open source) and connect your Discord account.</p>
                    </li>
                    <li>
                      <span className="note-card__n" aria-hidden="true">
                        2
                      </span>
                      <p>Pick a DM, group chat or channel, choose JSON, and export it.</p>
                    </li>
                    <li>
                      <span className="note-card__n" aria-hidden="true">
                        3
                      </span>
                      <p>Drop the file here. Several files are merged and duplicates are removed automatically.</p>
                    </li>
                  </ol>
                  <Link to="/help#export" className="note-card__link">
                    Full export guide <ArrowRight size={15} />
                  </Link>
                </div>
                {dataset && (
                  <div className="note-card note-card--ink">
                    <p className="note-card__label">Already in memory</p>
                    <p className="note-card__text">
                      {dataset.meta.title} · {pluralise(dataset.stats.userMessages, 'message')} from{' '}
                      {pluralise(dataset.stats.participants, 'person', 'people')}.
                    </p>
                    <div className="note-card__actions">
                      <button
                        type="button"
                        className="btn btn--lime btn--sm"
                        onClick={() => {
                          resetFormFromDataset(dataset);
                          setStaged([]);
                          setStep('review');
                        }}
                      >
                        Keep this dataset
                      </button>
                    </div>
                  </div>
                )}
                <div className="note-card note-card--help">
                  <h2 className="note-card__title">If a file won’t load</h2>
                  <p className="note-card__text">
                    Make sure it came from DiscordChatExporter and ends in .json, .html, .txt or .csv. Zipped exports
                    need to be unzipped first. Error messages never include your message text.
                  </p>
                </div>
              </aside>
            </div>
          )}

          {step === 'review' && dataset && (
            <div className="import-review">
              {failures.length > 0 || rejected.length > 0 ? (
                <div className="import-issues import-issues--soft">
                  <p className="import-issues__lead">
                    <Info size={17} /> Some files were skipped, but the rest imported fine.
                  </p>
                  <ul className="import-issues__inline">
                    {rejected.map((r, i) => (
                      <li key={`rj:${r.name}:${i}`}>
                        <strong>{r.name}</strong>: {r.message}
                      </li>
                    ))}
                    {failures.map((f, i) => (
                      <li key={`fl:${f.fileName ?? i}`}>
                        <strong>{f.fileName ?? 'File'}</strong>: {f.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="dataset-bar">
                <div className="dataset-bar__title">
                  <span className="dataset-bar__mark" aria-hidden="true">
                    <YapMark size={38} ticks={false} />
                  </span>
                  <div>
                    <p className="dataset-bar__kicker">{dataset.demo ? 'Demo dataset' : 'Loaded from your files'}</p>
                    <h2 className="t-title">{dataset.meta.title}</h2>
                    <p className="dataset-bar__sub">{dataset.meta.subtitle}</p>
                  </div>
                </div>
                <dl className="dataset-bar__stats">
                  <div>
                    <dt>Messages</dt>
                    <dd className="tnum">{formatInt(dataset.stats.userMessages)}</dd>
                  </div>
                  <div>
                    <dt>People</dt>
                    <dd className="tnum">{formatInt(dataset.stats.participants)}</dd>
                  </div>
                  <div>
                    <dt>Duplicates merged</dt>
                    <dd className="tnum">{formatInt(dataset.stats.duplicatesRemoved)}</dd>
                  </div>
                  <div>
                    <dt>Files</dt>
                    <dd className="tnum">{formatInt(dataset.files.length)}</dd>
                  </div>
                </dl>
              </div>

              {dataset.warnings.length > 0 && (
                <details className="warn-details">
                  <summary>
                    <Info size={16} />
                    <span>{pluralise(dataset.warnings.length, 'note')} about this import</span>
                  </summary>
                  <ul>
                    {dataset.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="review-grid">
                <section className="review-panel" aria-labelledby="participants-title">
                  <div className="review-panel__head">
                    <div>
                      <p className="review-panel__kicker">Who’s in</p>
                      <h2 id="participants-title" className="t-sub">
                        Participants
                      </h2>
                    </div>
                    <div className="review-panel__tools">
                      <button type="button" className="link-btn" onClick={selectAll}>
                        Select all
                      </button>
                      <button type="button" className="link-btn" onClick={() => setSelectedKeys(new Set())}>
                        None
                      </button>
                    </div>
                  </div>
                  <ul className="people-list">
                    {participants.map((p) => {
                      const checked = selectedKeys.has(p.key);
                      return (
                        <li key={p.key}>
                          <label className={`person-row${checked ? ' is-checked' : ''}`}>
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={checked}
                              onChange={() => toggleKey(p.key)}
                            />
                            <span className="person-row__box" aria-hidden="true">
                              {checked && <Check size={14} />}
                            </span>
                            <span className="person-row__name">{p.name}</span>
                            <span className="person-row__meta">
                              {formatInt(p.messageCount)} {p.messageCount === 1 ? 'msg' : 'msgs'}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="review-panel__foot">
                    System messages, bots and other non-user events are always left out of the numbers. Names can be
                    anonymised later on the share cards.
                  </p>
                </section>

                <section className="review-panel" aria-labelledby="window-title">
                  <div className="review-panel__head">
                    <div>
                      <p className="review-panel__kicker">When &amp; where</p>
                      <h2 id="window-title" className="t-sub">
                        Date window and timezone
                      </h2>
                    </div>
                  </div>

                  <div className="date-grid">
                    <div>
                      <label className="field-label" htmlFor="date-from">
                        From
                      </label>
                      <input
                        id="date-from"
                        className="input"
                        type="date"
                        value={dateFrom}
                        min={bounds.min || undefined}
                        max={dateTo || bounds.max || undefined}
                        onChange={(e) => {
                          setDateFrom(e.target.value);
                          setFormError(null);
                        }}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="date-to">
                        To
                      </label>
                      <input
                        id="date-to"
                        className="input"
                        type="date"
                        value={dateTo}
                        min={dateFrom || bounds.min || undefined}
                        max={bounds.max || undefined}
                        onChange={(e) => {
                          setDateTo(e.target.value);
                          setFormError(null);
                        }}
                      />
                    </div>
                  </div>
                  {bounds.min && (
                    <p className="date-hint">
                      This dataset spans {formatDateRange(bounds.min, bounds.max)}. Leave either side open for no
                      bound.
                    </p>
                  )}
                  <div className="date-quick">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        setDateFrom(bounds.min);
                        setDateTo(bounds.max);
                      }}
                    >
                      Full span
                    </button>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        setDateFrom('');
                        setDateTo('');
                      }}
                    >
                      Clear bounds
                    </button>
                  </div>

                  <div className="tz-field">
                    <label className="field-label" htmlFor="timezone">
                      Timezone
                    </label>
                    <select
                      id="timezone"
                      className="select"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    >
                      {zones.map((z) => (
                        <option key={z} value={z}>
                          {z.replace(/_/g, ' ')} ({offsetLabel(z)})
                        </option>
                      ))}
                    </select>
                    <p className="date-hint">
                      Used for hours, weekdays, days and streaks. Defaults to this browser’s timezone (
                      {browserTimeZone().replace(/_/g, ' ')}).
                    </p>
                  </div>
                </section>
              </div>

              <div className="generate-bar">
                <div className="generate-bar__summary">
                  <p className="generate-bar__label">Ready when you are</p>
                  <p className="generate-bar__count tnum">
                    {formatInt(includedCount)}{' '}
                    <span>
                      {includedCount === 1 ? 'message' : 'messages'} in scope
                      {dateFrom && dateTo && dateFrom <= dateTo ? ` · ${formatDateRange(dateFrom, dateTo)}` : ''}
                    </span>
                  </p>
                  {includedCount > 0 && dataset.stats.userMessages > 0 && (
                    <p className="generate-bar__note">
                      {formatPercent((includedCount / dataset.stats.userMessages) * 100)} of all readable messages ·{' '}
                      {pluralise(selectedKeys.size, 'participant')}
                    </p>
                  )}
                </div>
                <div className="generate-bar__actions">
                  <button type="button" className="btn btn--lg generate-bar__replace" onClick={replaceFiles} disabled={analyzing}>
                    <Reset size={16} /> Replace files
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary btn--lg generate-bar__go"
                    onClick={startAnalysis}
                    disabled={analyzing || includedCount === 0}
                  >
                    <Spark size={18} /> Generate Wrapped
                  </button>
                </div>
              </div>

              {formError && (
                <p className="form-error" role="alert">
                  <Info size={16} /> {formError}
                </p>
              )}
              {analysisError && (
                <p className="form-error" role="alert">
                  <Info size={16} /> {analysisError}
                </p>
              )}

              <details className="file-details">
                <summary>Files in this dataset ({dataset.files.length})</summary>
                <ul>
                  {dataset.files.map((f, i) => (
                    <li key={`${f.name}:${i}`}>
                      <span className="file-details__format">{f.format.toUpperCase()}</span>
                      <span className="file-details__name">{f.name}</span>
                      <span className="file-details__meta">
                        {formatInt(f.keptMessages)} kept · {formatBytes(f.sizeBytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>

              <p className="review-foot">
                <Lock size={14} /> Refreshing clears the dataset, or use Clear in the header.{' '}
                <Link to="/privacy">Read the privacy page</Link>.
              </p>
            </div>
          )}
        </div>
      </section>

      {step === 'drop' && (
        <div className="container import-back">
          <Link to="/" className="import-back__link">
            <ArrowLeft size={15} /> Back to home
          </Link>
          <Link to="/demo" className="import-back__link">
            No export handy? Try the demo <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {analyzing && (
        <div className="analysis-overlay" role="dialog" aria-modal="true" aria-labelledby="analysis-title">
          <div className="analysis-overlay__card">
            <span className="analysis-overlay__mark">
              <YapMark size={64} />
            </span>
            <p className="analysis-overlay__label">Analysing</p>
            <h2 id="analysis-title" className="t-title">
              Counting the yaps…
            </h2>
            <div className="parse-progress__bar parse-progress__bar--dark">
              <span style={{ width: `${Math.max(4, Math.round(analysisFraction * 100))}%` }} />
            </div>
            <p className="analysis-overlay__pct">{Math.round(analysisFraction * 100)}%</p>
            <p className="analysis-overlay__note">
              Scoring the awards, charting the timeline and checking everyone’s sleep schedule.
            </p>
            <button type="button" className="btn btn--sm" onClick={cancelAnalysis}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
