import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, Compass, Flag } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const NotFoundPage: React.FC = () => {
  useDocumentTitle('Page Not Found');

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 md:py-24 flex-1 flex flex-col justify-center">
      <div className="pit-panel rounded-xs border-l-2 border-l-red-600 p-6 sm:p-10 relative overflow-hidden">
        <div
          className="pointer-events-none select-none absolute right-4 bottom-2 text-[6rem] sm:text-[9rem] font-mono font-black italic text-white/[0.04] leading-none tabular-nums pr-3"
          aria-hidden="true"
        >
          404
        </div>

        <div className="flex items-center gap-2 text-xs font-mono font-black uppercase tracking-[0.18em] text-red-400 tabular-nums">
          <span className="h-3.5 w-1.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
          <span>404 · Route Not Found</span>
        </div>

        <h1 className="mt-4 text-3xl sm:text-5xl font-black italic uppercase tracking-tight text-chalk pr-1.5">
          Route not on the calendar
        </h1>

        <p className="mt-3 max-w-xl text-sm sm:text-base text-neutral-300 leading-relaxed">
          The page or Grand Prix round you requested does not exist or has moved. Open the dashboard, browse the season calendar, or check live session timing.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3 relative z-10">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xs bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            <Compass size={15} aria-hidden="true" />
            <span>Open Dashboard</span>
          </Link>
          <Link
            to="/races"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xs bg-[#08090b] hover:bg-[#13161b] active:bg-neutral-800 border border-white/15 hover:border-white/30 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            <Flag size={15} className="text-red-400" aria-hidden="true" />
            <span>Race Calendar</span>
          </Link>
          <Link
            to="/live"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xs bg-[#08090b] hover:bg-[#13161b] active:bg-neutral-800 border border-white/15 hover:border-white/30 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            <Activity size={15} className="text-neutral-300" aria-hidden="true" />
            <span>Live Timing</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 h-11 px-4 rounded-xs text-neutral-300 hover:text-chalk hover:bg-white/[0.04] active:bg-white/[0.08] text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
