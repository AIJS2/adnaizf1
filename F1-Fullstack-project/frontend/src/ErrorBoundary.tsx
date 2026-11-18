import React from 'react';

interface ErrorBoundaryProps {
  children?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class GlobalErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-tarmac text-chalk flex items-center justify-center px-6">
          <div className="w-full max-w-xl" role="alert">
            <div className="h-1 w-16 bg-red-600 mb-6" aria-hidden="true" />
            <h1 className="text-3xl font-black tracking-tight">Red flag: the app stopped</h1>
            <p className="mt-3 text-neutral-400 leading-relaxed">
              Something on this page crashed. Reload to get back on track. If it keeps happening, the
              details below help pin down the cause.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold transition-colors"
              >
                Reload Page
              </button>
              <a
                href="/dashboard"
                className="px-5 py-2.5 rounded-md border border-neutral-700 bg-neutral-900 hover:border-neutral-500 text-chalk font-bold transition-colors"
              >
                Return to Pit Wall
              </a>
            </div>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-8 rounded-md border border-neutral-800 bg-neutral-950">
                <summary className="cursor-pointer px-4 py-3 text-sm text-neutral-400 hover:text-chalk">
                  Error details (development only)
                </summary>
                <pre className="px-4 pb-4 text-xs text-red-300 whitespace-pre-wrap wrap-break-word overflow-auto max-h-80">
                  {this.state.error.toString()}
                  {this.state.errorInfo?.componentStack}
                </pre>
              </details>
            )}
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

interface RouteErrorBoundaryProps {
  resetKey?: string;
  children?: React.ReactNode;
}

export class RouteErrorBoundary extends React.Component<RouteErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: RouteErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('RouteErrorBoundary caught an error', error, errorInfo);
    this.setState({ errorInfo });
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, errorInfo: null });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <section className="w-full max-w-2xl mx-auto px-6 py-16 text-chalk" role="alert">
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-8 shadow-2xl">
            <div className="h-1 w-14 bg-red-600 mb-5" aria-hidden="true" />
            <h2 className="text-2xl font-black tracking-tight text-white">
              Yellow flag: this view encountered an error
            </h2>
            <p className="mt-2.5 text-sm text-neutral-300 leading-relaxed">
              Pit Wall navigation remains active. Retry loading this view or select another page from the sidebar.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="px-4 py-2 rounded-md bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors"
              >
                Retry View
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-md border border-neutral-700 bg-neutral-950 hover:border-neutral-500 text-chalk text-sm font-bold transition-colors"
              >
                Reload App
              </button>
            </div>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-6 rounded-md border border-neutral-800 bg-neutral-950">
                <summary className="cursor-pointer px-4 py-2.5 text-xs text-neutral-400 hover:text-chalk">
                  Error details (development only)
                </summary>
                <pre className="px-4 pb-4 text-xs text-red-300 whitespace-pre-wrap wrap-break-word overflow-auto max-h-64">
                  {this.state.error.toString()}
                  {this.state.errorInfo?.componentStack}
                </pre>
              </details>
            )}
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
