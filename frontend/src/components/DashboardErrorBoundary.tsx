import { Component, type ErrorInfo, type MouseEvent, type ReactNode } from 'react';

function openDefaultView(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  // Hash-only navigation does not remount a failed React root, so force a reload
  // even when the requested default view is already the current URL.
  history.replaceState(null, '', event.currentTarget.getAttribute('href'));
  location.reload();
}

export default class DashboardErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Dashboard rendering failed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main>
        <section className="panel" role="alert">
          <h1>The dashboard could not finish rendering</h1>
          <p>Your stored data has not been changed. Try reloading, or open a default view without saved filters.</p>
          <p>
            <button className="btn" onClick={() => location.reload()}>Reload dashboard</button>
            {' · '}<a href="/#prcost" onClick={openDefaultView}>Open default PR cost report</a>
            {' · '}<a href="/" onClick={openDefaultView}>Open default trends</a>
          </p>
          <details>
            <summary>Error details — include these when reporting a problem</summary>
            <p className="mono">{this.state.error.name}: {this.state.error.message}</p>
            <p className="mono">View: {location.pathname}{location.search}{location.hash}</p>
          </details>
        </section>
      </main>
    );
  }
}
