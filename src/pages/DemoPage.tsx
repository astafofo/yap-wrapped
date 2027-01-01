import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Play, Reset } from '../components/icons';
import { demoFilesForImport, DEMO_PEOPLE } from '../demo/generateDemo';
import { parseFiles } from '../import/client';
import { runAnalysis } from '../analytics/client';
import { defaultScopeFor } from '../state/AppState';
import { useApp } from '../state/AppState';

type Phase = 'idle' | 'building' | 'parsing' | 'analysing' | 'done';

const PHASE_LABEL: Record<Exclude<Phase, 'idle'>, string> = {
  building: 'Writing a fictional year of chat…',
  parsing: 'Reading it through the import worker…',
  analysing: 'Counting, ranking and judging…',
  done: 'Opening the Wrapped…',
};

const PLOT = [
  {
    n: '01',
    title: 'A very busy March 14',
    body: 'A Friday-night confession spiral, a group-trip proposal and a pile of reactions. It makes the busiest-day chart hard to miss.',
  },
  {
    n: '02',
    title: 'Sam’s seven-message spiral',
    body: 'Nobody asked, and yet: seven messages in a row about a TV finale. The double-text and streak awards were built for this.',
  },
  {
    n: '03',
    title: 'Theo disappears, then returns',
    body: 'Six weeks of silence, followed by “I HAVE RETURNED”. The Comeback award and the longest group silence are right there.',
  },
  {
    n: '04',
    title: 'A full year of voice calls',
    body: 'Twelve calls spread across the year, including a 3 hour 32 minute marathon started by Maya at 1 AM.',
  },
];

export function DemoPage() {
  const navigate = useNavigate();
  const { setDataset, updateScope, setAnalysis, analysis, isDemo, clearData } = useApp();
  const [phase, setPhase] = useState<Phase>('idle');
  const [fraction, setFraction] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  useEffect(
    () => () => {
      cancelledRef.current = true;
      abortRef.current?.abort();
    },
    [],
  );

  const busy = phase !== 'idle' && phase !== 'done';

  const runDemo = async () => {
    if (busy) return;
    setError(null);
    setFraction(0);
    cancelledRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setPhase('building');
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      if (cancelledRef.current) return;
      const files = demoFilesForImport();

      setPhase('parsing');
      const parsed = await parseFiles(files, {
        demo: true,
        signal: controller.signal,
        onProgress: (p) => setFraction(Math.min(0.35, p.overall * 0.35)),
      });
      if (cancelledRef.current) return;
      if (!parsed.dataset) {
        throw new Error(
          parsed.failures[0]?.message ?? 'The demo data could not be parsed. Please try again.',
        );
      }
      const dataset = parsed.dataset;
      const scope = defaultScopeFor(dataset.messages);

      setPhase('analysing');
      const result = await runAnalysis(
        {
          messages: dataset.messages,
          scope,
          title: dataset.meta.title,
          subtitle: dataset.meta.subtitle,
          demo: true,
          files: dataset.files,
          formats: dataset.meta.formats,
        },
        {
          signal: controller.signal,
          onProgress: (f) => setFraction(0.35 + f * 0.65),
        },
      );
      if (cancelledRef.current) return;

      setPhase('done');
      setFraction(1);
      setDataset(dataset);
      updateScope(scope);
      setAnalysis(result);
      navigate('/wrapped');
    } catch (err) {
      if ((err as Error).name === 'AbortError' || cancelledRef.current) return;
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'The demo could not be generated. Please try again.');
    } finally {
      abortRef.current = null;
    }
  };

  const demoReady = Boolean(analysis && isDemo);

  return (
    <div className="demo-page">
      <header className="demo-hero">
        <div className="container demo-hero__grid">
          <div className="demo-hero__copy">
            <p className="demo-hero__kicker">Demo chat · completely fictional</p>
            <h1 className="demo-hero__title">
              Meet The Group Chat<span className="demo-hero__dot">.</span>
            </h1>
            <p className="lead">
              Six made-up friends, two channels and one eventful year of messages and late-night calls. The demo
              builds two Discord exports and runs them through the same pipeline as your own files.
            </p>
            <div className="demo-hero__actions">
              <button type="button" className="btn btn--primary btn--lg" onClick={runDemo} disabled={busy}>
                {busy ? <Reset size={18} /> : <Play size={18} />}
                {busy ? 'Building the demo…' : demoReady ? 'Run the demo again' : 'Run the demo'}
              </button>
              {demoReady && (
                <Link to="/wrapped" className="btn btn--lg">
                  Open current demo <ArrowRight size={18} />
                </Link>
              )}
            </div>
            <p className="demo-hero__note">
              Running the demo replaces whatever is currently loaded. Everything resets when you refresh.
            </p>

            {busy && (
              <div className="demo-progress" role="status" aria-live="polite">
                <div className="demo-progress__head">
                  <span>{PHASE_LABEL[phase as Exclude<Phase, 'idle'>]}</span>
                  <span>{Math.round(fraction * 100)}%</span>
                </div>
                <div className="demo-progress__track" aria-hidden="true">
                  <span style={{ width: `${Math.max(4, fraction * 100)}%` }} />
                </div>
              </div>
            )}
            {error && (
              <div className="demo-error" role="alert">
                <strong>The demo could not finish.</strong>
                <p>{error}</p>
                <button type="button" className="btn btn--sm" onClick={runDemo}>
                  Try again
                </button>
              </div>
            )}
          </div>

          <aside className="demo-cast-card" aria-label="Demo cast">
            <div className="demo-cast-card__head">
              <span className="demo-cast-card__tag">The cast</span>
              <span className="demo-cast-card__year">2025</span>
            </div>
            <ul className="demo-cast">
              {DEMO_PEOPLE.map((p, i) => (
                <li key={p.key} style={{ ['--cast-color' as string]: p.color }}>
                  <span className="demo-cast__num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="demo-cast__name">{p.name}</span>
                  <span className="demo-cast__dot" aria-hidden="true" />
                </li>
              ))}
            </ul>
            <div className="demo-cast-card__foot">
              <span>The Group Chat</span>
              <span>#main-character-energy · #3am-thoughts</span>
            </div>
          </aside>
        </div>
      </header>

      <section className="section demo-plot">
        <div className="container">
          <div className="demo-plot__head">
            <h2 className="t-display">What happens in the fake year</h2>
            <p className="lead">
              The script is fixed, so the same story appears every run, with real patterns for the recap and
              awards to find.
            </p>
          </div>
          <div className="demo-plot__grid">
            {PLOT.map((item) => (
              <article key={item.n} className="plot-card">
                <span className="plot-card__num">{item.n}</span>
                <h3 className="plot-card__title">{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="demo-how">
        <div className="container demo-how__panel">
          <div className="demo-how__copy">
            <h2 className="t-title">How the demo works</h2>
            <p>
              Every name, message, reaction and timestamp is invented by a deterministic generator. No real
              Discord server or person is involved.
            </p>
          </div>
          <div className="demo-how__cols">
            <p>
              The generated files look like DiscordChatExporter JSON. They go through the JSON parser, import
              worker, deduplication, analytics worker, award engine and card renderer — the same code your own
              export uses.
            </p>
            <p>
              Demo results are labelled <strong>Demo · fictional chat</strong> throughout the app and on every
              share card, so they’re never mistaken for a real conversation.
            </p>
          </div>
        </div>
      </section>

      <section className="section demo-cta">
        <div className="container demo-cta__inner">
          <div>
            <h2 className="t-display">Ready to wrap your own chat?</h2>
            <p className="lead">
              Export a DM, group DM or channel with DiscordChatExporter, then drop the file into Import.
            </p>
          </div>
          <div className="demo-cta__actions">
            <Link to="/import" className="btn btn--primary btn--lg">
              Import my export <ArrowRight size={18} />
            </Link>
            <Link to="/help" className="btn btn--lg">
              How to export
            </Link>
            {demoReady && (
              <button
                type="button"
                className="demo-cta__clear link"
                onClick={() => {
                  clearData();
                }}
              >
                Clear the demo from memory
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
