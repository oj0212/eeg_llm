import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Changing this (e.g. the URL) clears a shown error, so navigating away recovers. */
  resetKey?: string;
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface State {
  error: Error | null;
}

/**
 * Keeps one broken screen from blanking the whole app. Students' drafts are saved
 * continuously, so reloading is always safe; the message says so.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  override componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-12 max-w-lg rounded-lg border border-brick-600/30 bg-surface p-6 text-sm">
        <h2 className="mb-2 font-semibold text-navy-900">Something went wrong on this page</h2>
        <p className="mb-4 text-slate-600">Your work is saved automatically. Reload to continue; if it happens again, tell your instructor what you were doing.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-ink hover:bg-ink/85 px-4 py-2 font-semibold text-canvas">Reload</button>
          <button type="button" onClick={() => this.setState({ error: null })} className="rounded-md border border-slate-300 px-4 py-2">Try again</button>
        </div>
      </div>
    );
  }
}
