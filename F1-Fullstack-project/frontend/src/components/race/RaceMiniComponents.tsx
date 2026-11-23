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
        <div className="mt-3 space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Link
                to={`/driver/${data.full_name.toLowerCase().replace(/\s+/g, '_')}`}
                className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-snug hover:text-red-400 transition-colors block truncate"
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

            <div
              className="relative w-16 h-20 sm:w-20 sm:h-24 shrink-0 overflow-hidden flex items-end justify-center rounded-lg"
              style={{
                backgroundImage: `radial-gradient(circle at 50% 45%, ${accentColor}33, transparent 72%)`,
              }}
            >
              <DriverPortrait
                codeOrName={data.full_name}
                name={data.full_name}
                teamColor={accentColor}
                variant="cutout"
                className="relative z-10 w-full h-full"
                imgClassName="w-full h-full object-contain object-top motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-5 z-20 bg-linear-to-t from-[#0b0d10]/90 to-transparent"
              />
            </div>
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
