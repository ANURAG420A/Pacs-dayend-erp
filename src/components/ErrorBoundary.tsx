import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { errorMessage: null };

  static getDerivedStateFromError(error: Error): State {
    return { errorMessage: error.message || 'An unexpected application error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught ErrorBoundary error:', error, info);
  }

  render() {
    if (this.state.errorMessage) {
      let friendly = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string; path?: string };
        if (parsed?.error) {
          friendly = parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
        }
      } catch {
        // plain error message
      }

      return (
        <div className="min-h-screen bg-[#101827] text-[#F8FAFC] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#F87171]/50 bg-[#1E293B] p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#F87171]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold">Application Error</h1>
            </div>
            <p className="text-sm text-[#94A3B8] break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => this.setState({ errorMessage: null })}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
