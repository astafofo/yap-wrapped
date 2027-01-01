import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Wordmark } from './brand';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Catches rendering failures so a bad scene never leaves a blank page.
 * The fallback deliberately shows no stack trace and no conversation content.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally empty: we do not log or transmit anything.
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  private handleReload = (): void => {
    window.location.assign('/');
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <div className="crash-screen__card">
          <Wordmark size={26} />
          <p className="crash-screen__kicker">Something went wrong</p>
          <h1 className="crash-screen__title">That wasn’t supposed to happen.</h1>
          <p>
            Part of the page hit an unexpected error. Try this page again, or go back to the start. If this tab
            was reloaded, you’ll need to import your export again.
          </p>
          <div className="crash-screen__actions">
            <button type="button" className="btn btn--primary" onClick={this.handleReset}>
              Try again
            </button>
            <button type="button" className="btn" onClick={this.handleReload}>
              Back to the start
            </button>
          </div>
        </div>
      </div>
    );
  }
}
