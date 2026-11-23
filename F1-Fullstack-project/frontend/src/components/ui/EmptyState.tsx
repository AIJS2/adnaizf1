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
        className={`flex items-center gap-3 px-4 py-3 text-sm text-neutral-400 bg-[#0b0d10] rounded-xs border border-white/10 ${className}`}
        role="status"
      >
        {Icon && <Icon className="w-4 h-4 shrink-0 text-neutral-400" aria-hidden="true" />}
        <span>{title}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center w-full px-6 py-10 sm:py-12 text-center rounded-xs border border-white/10 bg-[#0b0d10] ${className}`}
      role="status"
    >
      {Icon && (
        <div className="mb-3 flex items-center justify-center w-10 h-10 rounded-xs bg-neutral-900 border border-white/10">
          <Icon className="w-5 h-5 text-red-500" aria-hidden="true" />
        </div>
      )}
      <h3 className="text-base sm:text-lg font-black uppercase italic tracking-tight text-chalk">
        {title}
      </h3>
      {description && (
        <p className="mt-1.5 max-w-md text-xs sm:text-sm text-neutral-400 leading-relaxed">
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
