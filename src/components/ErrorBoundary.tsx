import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let displayText = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          displayText = `${parsed.error}${parsed.path ? ` (${parsed.operationType} on ${parsed.path})` : ''}`;
        }
      } catch {
        // plain string message
      }

      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-line rounded-xl p-8 space-y-4">
            <div className="flex items-center gap-3 text-ochre-deep">
              <AlertTriangle className="size-6 text-saffron shrink-0" />
              <h1 className="font-display text-xl font-bold">Portal Notice</h1>
            </div>
            <p className="text-sm text-ink-muted leading-relaxed">
              The portal encountered a permission or data error while loading this screen. If you recently changed accounts or permissions, reload to refresh your session.
            </p>
            <div className="p-3 bg-surface border border-line rounded-lg text-xs font-mono text-ink break-words">
              {displayText}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover transition-colors"
            >
              <RefreshCw className="size-4" />
              Reload Portal
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
