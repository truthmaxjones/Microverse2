import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Microverse UI error recovered by boundary:', error);
  }

  private readonly handleRecover = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040813] p-6 text-center text-slate-100">
          <div className="max-w-md rounded-2xl border border-slate-700 bg-[#0b1526] p-6 shadow-2xl">
            <h1 className="font-display text-xl font-semibold text-white">
              Viewport Interrupted
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Your world save is safe on this device. Tap below to resume without losing progress.
            </p>
            {this.state.message && (
              <p className="mt-3 rounded-lg bg-[#050c18] px-3 py-2 font-mono-data text-xs text-amber-300 break-words">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleRecover}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-sky-300 px-5 py-2.5 text-sm font-semibold text-[#04101f] hover:bg-sky-200 cursor-pointer"
            >
              Resume World
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
