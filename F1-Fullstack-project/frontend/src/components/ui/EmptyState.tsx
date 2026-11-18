import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  className?: string;
  /** Compact renders a single line, for inline table cells. */
  compact?: boolean;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  className = '',
  compact = false,
}) => {
  if (compact) {
    return (
      <div
        className={`flex items-center gap-3 px-4 py-3.5 text-sm text-neutral-400 italic bg-neutral-950/40 rounded-lg border border-white/[0.05] ${className}`}
        role="status"
      >
        <span className="h-3.5 w-1 -skew-x-12 bg-red-600/70 shrink-0" aria-hidden="true" />
        {Icon && <Icon className="w-4 h-4 shrink-0 text-neutral-400" aria-hidden="true" />}
        <span>{title}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center w-full px-6 py-12 sm:py-14 text-center rounded-xl border border-white/[0.06] bg-neutral-950/45 ${className}`}
      role="status"
    >
      <div className="mb-3 inline-flex items-center gap-2 rounded-sm bg-white/[0.04] border border-white/10 px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-neutral-400">
        <span className="h-2 w-1 -skew-x-12 bg-red-600" aria-hidden="true" />
        <span>Pit Wall Telemetry Standby</span>
      </div>
      {Icon && (
        <div className="mb-4 flex items-center justify-center w-14 h-14 rounded-xl bg-neutral-900/90 border border-white/10 shadow-inner">
          <Icon className="w-6 h-6 text-red-400" aria-hidden="true" />
        </div>
      )}
      <h3 className="text-base sm:text-lg font-black uppercase italic tracking-tight text-chalk">
        {title}
      </h3>
      {description && (
        <p className="mt-2 max-w-md text-xs sm:text-sm text-neutral-400 leading-relaxed">
          {description}
        </p>
      )}
    </div>
  );
};

export default EmptyState;

/** The copy used when a table has no rows to show. */
export const EMPTY_TABLE_MESSAGES = {
  raceResults: {
    title: 'No results available for this session',
    description:
      'This session has not been classified yet, or its data has not been published. Check back after the session completes.',
  },
  telemetry: {
    title: 'No telemetry data available for this session',
    description:
      'Telemetry is published after a session finishes. If the session only recently ended, it may take a few minutes to appear.',
  },
  charts: {
    title: 'Not enough data to plot yet',
    description:
      'This chart needs lap-by-lap data, which becomes available once the session has run.',
  },
} as const;
