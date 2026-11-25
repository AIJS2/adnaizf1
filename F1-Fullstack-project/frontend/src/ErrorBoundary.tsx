import React from 'react';

const STALE_MODULE_RELOAD_KEY = 'analyziz_stale_module_reload_at';
const STALE_MODULE_RELOAD_COOLDOWN_MS = 15_000;
const STALE_MODULE_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'does not provide an export named',
  'loading chunk',
  'error loading dynamically imported module',
] as const;

/** Identify Vite / browser ESM module cache mismatches and chunk load failures. */
export function isStaleModuleError(error: Error | null): boolean {
  if (!error) return false;
  const text = `${error.name ?? ''} ${error.message ?? ''}`.toLowerCase();
  return STALE_MODULE_PATTERNS.some((pattern) => text.includes(pattern));
}

export interface StaleModuleRecoveryOptions {
  now?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  reload?: () => void;
  forceInTest?: boolean;
}

/**
 * Trigger at most one hard reload within a 15-second cooldown window when a stale
 * module cache or missing dynamic chunk error occurs, preventing infinite loops.
 */
export function tryAutoRecoverStaleModule(
  error: Error | null,
  opts?: StaleModuleRecoveryOptions,
): boolean {
  if (!isStaleModuleError(error)) return false;
  if (typeof window === 'undefined') return false;
  if (import.meta.env.MODE === 'test' && !opts?.forceInTest) return false;

  const now = opts?.now ?? Date.now();
  const storage = opts?.storage ?? window.sessionStorage;

  try {
    const prevRaw = storage.getItem(STALE_MODULE_RELOAD_KEY);
    const prev = prevRaw !== null ? Number(prevRaw) : NaN;
    if (prevRaw && Number.isFinite(prev) && now - prev < STALE_MODULE_RELOAD_COOLDOWN_MS) {
      return false;
    }
    storage.setItem(STALE_MODULE_RELOAD_KEY, String(now));
  } catch {
    // Proceed even if sessionStorage is unavailable in private browsing mode
  }

  (opts?.reload ?? (() => window.location.reload()))();
  return true;
}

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
    tryAutoRecoverStaleModule(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-tarmac text-chalk flex items-center justify-center px-4 sm:px-6 py-12">
          <div
            className="w-full max-w-xl bg-[#0b0d10] border border-white/10 border-l-2 border-l-red-600 rounded-xs p-6 sm:p-8"
            role="alert"
          >
            <div className="flex items-center gap-2 text-xs font-mono font-black uppercase tracking-[0.18em] text-red-400 mb-3">
              <span className="h-3.5 w-1.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
              <span>Application Crash</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tight text-chalk pr-1.5">
              Red flag: the app stopped
            </h1>
            <p className="mt-3 text-sm text-neutral-300 leading-relaxed">
              Something on this page crashed. Reload to get back on track. If it keeps happening, the
              details below help pin down the cause.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-11 items-center px-5 rounded-xs bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                Reload Page
              </button>
              <a
                href="/dashboard"
                className="inline-flex h-11 items-center px-5 rounded-xs border border-white/15 bg-[#08090b] hover:bg-[#13161b] hover:border-white/30 active:bg-neutral-800 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                Open Dashboard
              </a>
            </div>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-6 rounded-xs border border-white/10 bg-[#08090b]">
                <summary className="flex min-h-11 items-center px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-chalk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red-500">
                  Error details (development only)
                </summary>
                <pre className="px-4 pb-4 text-xs text-red-300 whitespace-pre-wrap wrap-break-word overflow-auto max-h-80 border-t border-white/10 pt-3">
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
    tryAutoRecoverStaleModule(error);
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
        <section className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-16 text-chalk" role="alert">
          <div className="pit-panel rounded-xs border-l-2 border-l-amber-400 p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-mono font-black uppercase tracking-[0.18em] text-amber-300 mb-3">
              <span className="h-3.5 w-1.5 -skew-x-12 bg-amber-400 shrink-0" aria-hidden="true" />
              <span>View Error</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black italic uppercase tracking-tight text-chalk pr-1.5">
              Yellow flag: this view encountered an error
            </h2>
            <p className="mt-2.5 text-sm text-neutral-300 leading-relaxed">
              Sidebar navigation remains active. Retry loading this view or select another page from the menu.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex h-11 items-center px-4 rounded-xs bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                Retry View
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-11 items-center px-4 rounded-xs border border-white/15 bg-[#08090b] hover:bg-[#13161b] hover:border-white/30 active:bg-neutral-800 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                Reload App
              </button>
            </div>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-6 rounded-xs border border-white/10 bg-[#08090b]">
                <summary className="flex min-h-11 items-center px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-chalk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red-500">
                  Error details (development only)
                </summary>
                <pre className="px-4 pb-4 text-xs text-red-300 whitespace-pre-wrap wrap-break-word overflow-auto max-h-64 border-t border-white/10 pt-3">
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
