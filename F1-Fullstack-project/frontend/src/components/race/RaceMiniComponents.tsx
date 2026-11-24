import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { getDriverColor, getTeamLogoToneClass, teamLogos } from '../../data/teamData';
import { getDriverBio } from '../../data/driverBio';
import { DriverPortrait } from '../ui/F1Media';
import { CountryFlag } from '../ui/CountryFlag';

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

const SummaryCard = ({ title, icon, data, fallbackText }: SummaryCardProps) => {
  const accentColor = data?.full_name
    ? getDriverColor(data.full_name, data.team_name)
    : 'rgba(255,255,255,0.12)';
  const logoToneClass = getTeamLogoToneClass(data?.team_name);
  const primaryReadout = data?.lap_time || data?.time;
  const bio = data?.full_name ? getDriverBio(data.full_name) : null;

  return (
    <div
      className="pit-panel rounded-xs border-l-2 px-4 py-3.5 sm:px-5 sm:py-4 h-full hover:border-white/25 transition-colors group relative overflow-hidden"
      style={{ borderLeftColor: accentColor }}
    >
      {data && data.full_name ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute right-1.5 sm:right-2.5 bottom-0 w-[106px] h-[106px] sm:w-[118px] sm:h-[118px] flex items-end justify-end"
          >
            <DriverPortrait
              codeOrName={data.full_name}
              name={data.full_name}
              teamColor={accentColor}
              variant="cutout"
              pose="headshot"
              decorative
              className="w-full h-full"
              imgClassName="w-full h-full object-contain object-bottom"
            />
          </div>

          <div className="relative z-10 pr-24 sm:pr-28 flex flex-col justify-between h-full min-h-[108px] gap-2">
            <div className="flex items-center gap-1.5 text-neutral-400">
              <span className="shrink-0" style={{ color: accentColor }}>
                {icon}
              </span>
              <span className="text-[10px] font-mono font-black uppercase tracking-[0.18em]">
                {title}
              </span>
            </div>

            <div className="min-w-0">
              <Link
                to={`/driver/${data.full_name.toLowerCase().replace(/\s+/g, '_')}`}
                className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-tight hover:text-red-400 transition-colors block truncate pr-1.5 font-display"
              >
                {data.full_name}
              </Link>

              {(data.team_name || bio?.countryCode) && (
                <div className="mt-1 flex items-center gap-1.5 min-w-0">
                  {bio?.countryCode && (
                    <CountryFlag
                      code={bio.countryCode}
                      className="w-3.5 h-2.5 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                    />
                  )}
                  {data.team_name && (
                    <Link
                      to={`/team/${data.team_name.toLowerCase().replace(/\s+/g, '_')}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400 hover:text-neutral-200 transition-colors min-w-0"
                    >
                      {teamLogos[data.team_name] && (
                        <img
                          src={teamLogos[data.team_name]}
                          alt={data.team_name}
                          width={18}
                          height={14}
                          className={`h-3.5 w-auto object-contain shrink-0 ${logoToneClass}`}
                        />
                      )}
                      <span className="truncate">{data.team_name}</span>
                    </Link>
                  )}
                </div>
              )}
            </div>

            {(primaryReadout || data.lap_number) && (
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
                {primaryReadout && (
                  <span
                    className={`font-mono text-sm sm:text-base font-black tabular-nums telemetry-readout ${
                      title === 'Fastest Lap' ? 'text-purple-300' : 'text-white'
                    }`}
                  >
                    {primaryReadout}
                  </span>
                )}
                {title === 'Fastest Lap' && data.lap_number && (
                  <span className="font-mono text-[10px] font-black uppercase tracking-wider text-purple-300 bg-purple-500/15 border border-purple-500/35 px-1.5 py-0.5 rounded-xs telemetry-readout">
                    Lap {data.lap_number}
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-col justify-between h-full">
          <div className="flex items-center gap-1.5 text-neutral-400">
            <span className="shrink-0" style={{ color: accentColor }}>
              {icon}
            </span>
            <span className="text-[10px] font-mono font-black uppercase tracking-[0.18em]">
              {title}
            </span>
          </div>
          <p className="mt-3 text-neutral-400 text-xs font-mono">
            {fallbackText || 'Race not run yet.'}
          </p>
        </div>
      )}
    </div>
  );
};

export { SummaryCard };
