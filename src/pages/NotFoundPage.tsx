import { Link, useLocation } from 'react-router-dom';
import { YapMark } from '../components/brand';
import { ArrowRight, Upload } from '../components/icons';

export function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <section className="notfound">
      <div className="container notfound__inner">
        <div className="notfound__poster" aria-hidden="true">
          <span className="notfound__code">4</span>
          <span className="notfound__mark">
            <YapMark size={176} />
          </span>
          <span className="notfound__code">4</span>
          <p className="notfound__label">Message not found · error 404</p>
        </div>
        <div className="notfound__copy">
          <p className="notfound__kicker">Page not found</p>
          <h1 className="t-display">This page got left on read.</h1>
          <p className="lead">
            There’s nothing at <code className="notfound__path">{pathname}</code>. It may have been a typo or an
            old link.
          </p>
          <div className="notfound__actions">
            <Link to="/" className="btn btn--primary btn--lg">
              Back to the homepage <ArrowRight size={18} />
            </Link>
            <Link to="/import" className="btn btn--lg">
              <Upload size={18} /> Wrap my chat
            </Link>
            <Link to="/demo" className="btn btn--ghost btn--lg">
              Try the demo
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
