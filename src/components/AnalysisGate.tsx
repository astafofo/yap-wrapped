import { Link } from 'react-router-dom';
import { YapMark } from './brand';
import { ArrowRight, Upload } from './icons';
import { useApp } from '../state/AppState';

/**
 * Friendly dead-end for /wrapped, /results and /share when there is nothing to show yet
 * (direct visit, reload, or after clearing data).
 */
export function AnalysisGate({ feature }: { feature: string }) {
  const { dataset } = useApp();
  const hasDataset = Boolean(dataset);

  return (
    <section className="section gate">
      <div className="container gate__inner">
        <div className="gate__poster" aria-hidden="true">
          <YapMark size={140} />
        </div>
        <div className="gate__copy">
          <p className="gate__kicker">Nothing in memory</p>
          <h1 className="t-display">
            No recap to show just yet.
          </h1>
          <p className="lead">
            {hasDataset
              ? `Your files are loaded, but the recap hasn't been generated yet. Head back to Import and choose Generate Wrapped.`
              : `${feature} needs a conversation first. Drop in a Discord export, or try the demo chat to see how it looks.`}
          </p>
          <div className="gate__actions">
            <Link to="/import" className="btn btn--primary btn--lg">
              <Upload size={18} /> {hasDataset ? 'Back to import' : 'Import an export'}
            </Link>
            <Link to="/demo" className="btn btn--lg">
              Try the demo <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
