import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, Compass, Flag } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const NotFoundPage: React.FC = () => {
  useDocumentTitle('Page Not Found');

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 flex-1 flex flex-col justify-center">
      <div className="pit-panel rounded-2xl p-8 sm:p-12 relative overflow-hidden">
        <div
          className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-red-600 via-amber-500 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none select-none absolute -right-4 -bottom-8 text-[8rem] sm:text-[11rem] font-mono font-black italic text-white/[0.03] leading-none"
          aria-hidden="true"
        >
          404
        </div>

        <div className="inline-flex items-center gap-2 rounded-sm bg-red-600/15 border border-red-500/35 px-3 py-1 text-[11px] font-mono font-black uppercase tracking-[0.2em] text-red-400">
          <span className="h-3.5 w-1.5 -skew-x-12 bg-red-600" aria-hidden="true" />
          <span>404 · Track Limits Exceeded</span>
        </div>

        <h1 className="mt-5 text-3xl sm:text-5xl font-black italic uppercase tracking-tight text-chalk">
          Route not on the calendar
        </h1>

        <p className="mt-3 max-w-xl text-sm sm:text-base text-neutral-300 leading-relaxed">
          The telemetry channel or page you requested does not exist or has moved. Return to the Pit Wall dashboard or select a Grand Prix round from the season calendar.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3 relative z-10">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 transition-colors"
          >
            <Compass size={16} aria-hidden="true" />
            <span>Open Dashboard</span>
          </Link>
          <Link
            to="/races"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-lg bg-neutral-950/90 hover:bg-neutral-850 border border-white/10 text-chalk text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Flag size={16} className="text-red-400" aria-hidden="true" />
            <span>Race Calendar</span>
          </Link>
          <Link
            to="/live"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-lg bg-neutral-950/90 hover:bg-neutral-850 border border-white/10 text-chalk text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Activity size={16} className="text-cyan-400" aria-hidden="true" />
            <span>Live Timing</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 h-11 px-4 rounded-lg text-neutral-300 hover:text-chalk text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
