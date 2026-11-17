import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, Flag } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const NotFoundPage: React.FC = () => {
  useDocumentTitle('Page Not Found');

  return (
    <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 flex-1 flex flex-col justify-center">
      <div className="bg-neutral-900/70 border border-neutral-800 rounded-xl p-8 sm:p-12">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-red-400">
          <span className="h-4 w-1.5 -skew-x-12 bg-red-600" aria-hidden="true" />
          <span>404 · Off Track</span>
        </div>

        <h1 className="mt-4 text-3xl sm:text-4xl font-black italic tracking-tight text-chalk">
          Route not on the calendar
        </h1>

        <p className="mt-3 max-w-xl text-sm sm:text-base text-neutral-300 leading-relaxed">
          The page you requested does not exist or has moved. Return to the timing dashboard or pick a round from the season calendar.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-md bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors"
          >
            <Compass size={16} aria-hidden="true" />
            <span>Open Dashboard</span>
          </Link>
          <Link
            to="/races"
            className="inline-flex items-center gap-2 h-11 px-5 rounded-md bg-neutral-950 hover:bg-neutral-800 border border-neutral-700 text-chalk text-sm font-semibold transition-colors"
          >
            <Flag size={16} aria-hidden="true" />
            <span>Race Calendar</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 h-11 px-4 rounded-md text-neutral-300 hover:text-chalk text-sm font-semibold transition-colors"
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
