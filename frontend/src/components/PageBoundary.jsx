import { Component } from 'react';

/**
 * Shown instead of a page that could not be loaded (for example without a connection, or after a new version
 * was installed) or that has a programming error. The menu around it keeps working.
 * React offers this only for classes.
 */
export default class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="panel">
        <div className="empty-state" role="alert">
          <i className="bi bi-plug" aria-hidden="true" />
          <h1 className="empty-title">This page could not be opened</h1>
          <p>Check your connection and load the page again.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            <i className="bi bi-arrow-clockwise" aria-hidden="true" />Load again
          </button>
        </div>
      </div>
    );
  }
}
