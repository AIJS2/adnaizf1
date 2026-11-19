import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { getDriverColor, teamLogos } from '../../data/teamData';

/** The session-result fields a summary card reads to render its highlight. */
export interface SummaryCardData {
  full_name?: string;
  team_name?: string;
  time?: string;
  lap_time?: string;
  lap_number?: number | string;
}

interface SummaryCardProps {
  title: string;
  icon: ReactNode;
  data?: SummaryCardData | null;
  /** Copy shown when `data` is absent; defaults to the upcoming-race line. */
  fallbackText?: string;
}

const DARK_LOGOS = ['Audi', 'Audi F1 Team', 'Haas', 'Haas F1 Team', 'Mercedes'];

const SummaryCard = ({ title, icon, data, fallbackText }: SummaryCardProps) => {
  const accentColor = data?.full_name
    ? getDriverColor(data.full_name, data.team_name)
    : 'rgba(255,255,255,0.12)';
  const needsInvert = data?.team_name
    ? DARK_LOGOS.some((n) => data.team_name!.toLowerCase().includes(n.toLowerCase()))
    : false;
  const primaryReadout = data?.lap_time || data?.time;

  return (
    <div className="pit-panel rounded-xl p-4 sm:p-5 h-full hover:border-white/25 transition-colors group relative overflow-hidden flex flex-col justify-between">
      <div
        className="absolute top-0 left-0 right-0 h-0.5"
        style={{ backgroundColor: accentColor }}
        aria-hidden="true"
      />

      <div className="flex items-center justify-between gap-2 text-neutral-400">
        <span className="text-[10px] font-mono font-black uppercase tracking-[0.18em]">
          {title}
        </span>
        <span className="text-neutral-400 group-hover:text-red-400 transition-colors shrink-0">
          {icon}
        </span>
      </div>

      {data && data.full_name ? (
        <div className="mt-3.5 space-y-2.5">
          <div>
            <Link
              to={`/driver/${data.full_name.toLowerCase().replace(/\s+/g, '_')}`}
              className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-snug hover:text-red-400 transition-colors block"
            >
              {data.full_name}
            </Link>

            {data.team_name && (
              <Link
                to={`/team/${data.team_name.toLowerCase().replace(/\s+/g, '_')}`}
                className="mt-1 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400 hover:text-neutral-200 transition-colors"
              >
                {teamLogos[data.team_name] && (
                  <img
                    src={teamLogos[data.team_name]}
                    alt={data.team_name}
                    width={18}
                    height={14}
                    className={`h-3.5 w-auto object-contain shrink-0 ${needsInvert ? 'brightness-0 invert' : ''}`}
                  />
                )}
                <span>{data.team_name}</span>
              </Link>
            )}
          </div>

          {(primaryReadout || data.lap_number) && (
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
              {title === 'Fastest Lap' && data.lap_number ? (
                <>
                  <span className="font-mono text-[11px] font-black uppercase tracking-wider text-purple-300 bg-purple-500/15 border border-purple-500/35 px-2 py-0.5 rounded-sm telemetry-readout">
                    Lap {data.lap_number}
                  </span>
                  {primaryReadout && (
                    <span className="font-mono text-sm sm:text-base font-black text-white telemetry-readout">
                      {primaryReadout}
                    </span>
                  )}
                </>
              ) : (
                <span className="font-mono text-sm sm:text-base font-black text-neutral-200 telemetry-readout">
                  {primaryReadout}
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 text-neutral-400 text-xs font-mono">
          {fallbackText || 'Race not run yet.'}
        </p>
      )}
    </div>
  );
};

export { SummaryCard };
