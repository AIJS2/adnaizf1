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
        className="w-full max-w-lg bg-[#0b0d10] border border-white/10 border-l-2 border-l-red-600 rounded-xs p-6 sm:p-8 text-left"
        role="alert"
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-400">
            <AlertTriangle size={15} className="text-red-500 shrink-0" aria-hidden="true" />
            <span>Request Error</span>
          </div>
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
              className="inline-flex h-10 items-center gap-2 px-4 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xs transition-colors"
            >
              <RotateCw size={14} aria-hidden="true" />
              Try Again
            </button>
          )}
          <Link
            to="/dashboard"
            className="inline-flex h-10 items-center gap-2 px-4 rounded-xs border border-white/10 bg-neutral-900 hover:bg-neutral-800 text-xs font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors"
          >
            <Compass size={14} className="text-neutral-400" aria-hidden="true" />
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ErrorState;
