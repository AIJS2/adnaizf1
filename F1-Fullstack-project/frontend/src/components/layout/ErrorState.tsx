import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Compass, RotateCw } from 'lucide-react';

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

const ErrorState: React.FC<ErrorStateProps> = ({ message, onRetry }) => {
  return (
    <div className="min-h-[70vh] bg-tarmac flex items-center justify-center px-4 sm:px-6 py-12">
      <div
        className="w-full max-w-lg pit-panel rounded-2xl p-6 sm:p-8 text-left relative overflow-hidden"
        role="alert"
      >
        <div
          className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-red-600 via-red-500 to-amber-500"
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-3 mb-4">
          <span className="inline-flex items-center gap-2 rounded-sm bg-red-600/15 border border-red-500/35 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-[0.2em] text-red-400">
            <span className="h-2 w-1 -skew-x-12 bg-red-500" aria-hidden="true" />
            Telemetry Link Interrupted
          </span>
          <AlertTriangle size={18} className="text-red-500 shrink-0" aria-hidden="true" />
        </div>

        <p className="text-xl sm:text-2xl font-black italic uppercase tracking-tight text-chalk">
          {message || 'Failed to Load Data'}
        </p>
        <p className="mt-2 text-sm text-neutral-300 leading-relaxed">
          Please check your connection to the data server and try again.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-11 items-center gap-2 px-5 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-lg shadow-lg shadow-red-600/25 transition-colors"
            >
              <RotateCw size={15} aria-hidden="true" />
              Try Again
            </button>
          )}
          <Link
            to="/dashboard"
            className="inline-flex h-11 items-center gap-2 px-4 rounded-lg border border-white/10 bg-neutral-900/80 hover:bg-neutral-850 text-xs font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors"
          >
            <Compass size={15} className="text-neutral-400" aria-hidden="true" />
            Pit Wall Home
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ErrorState;
