import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Crown } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { teamLogos, getDriverColor, getTeamLogoToneClass } from '../../data/teamData';
import { getDriverBio } from '../../data/driverBio';
import { DriverPortrait } from '../ui/F1Media';
import { CountryFlag } from '../ui/CountryFlag';
import { formatPoints, roundPoints } from '../../utils/data';

export interface DriverStanding {
  id?: string;
  name: string;
  team: string;
  points: string | number;
  wins?: number;
  podiums?: number;
}

interface DriverStandingsListProps {
  drivers: DriverStanding[];
  championName?: string;
  eliminatedNames?: Set<string>;
}

const DriverStandingsList: React.FC<DriverStandingsListProps> = ({
  drivers,
  championName,
  eliminatedNames,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const leaderPoints = drivers.length > 0 ? roundPoints(drivers[0].points) : 0;

  return (
    <div className="pit-panel rounded-xs p-5 sm:p-6 h-full flex flex-col">
      <div className="flex justify-between items-center mb-3 border-b border-white/10 pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-block w-1 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
          <div>
            <span className="pit-kicker text-neutral-400">WDC Top 7</span>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">Driver Standings</h3>
          </div>
        </div>
        <Link to="/stats" className="text-xs font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors flex items-center group">
          Full Table <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
        </Link>
      </div>

      <div className="divide-y divide-white/[0.07] grow">
        {drivers.map((driver, index) => {
          const logo = teamLogos[driver.team];
          const teamColor = getDriverColor(driver.name, driver.team);
          const bio = getDriverBio(driver.name);
          const driverId = driver.id || driver.name.toLowerCase().replace(/\s+/g, '_');
          const isLeader = index === 0;
          const driverPts = roundPoints(driver.points);
          const gapToLeader = roundPoints(Math.max(0, leaderPoints - driverPts));
          const wins = typeof driver.wins === 'number' ? driver.wins : 0;

          const isChampion = Boolean(championName && championName === driver.name);

          const rowBg = isChampion
            ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.12]'
            : index === 0
              ? 'bg-white/[0.04] hover:bg-white/[0.07]'
              : 'hover:bg-white/[0.04]';

          return (
            <motion.div
              key={driver.name}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.25,
                delay: shouldReduceMotion ? 0 : index * 0.03,
                ease: [0.2, 0.8, 0.2, 1],
              }}
            >
              <Link
                to={`/driver/${driverId}`}
                className={`flex items-center justify-between gap-2 text-sm py-2.5 px-2 transition-colors group cursor-pointer ${rowBg}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`font-mono font-black text-xs w-5 text-center telemetry-readout shrink-0 ${
                    index === 0 ? 'text-yellow-400' : index === 1 ? 'text-slate-300' : index === 2 ? 'text-amber-500' : 'text-neutral-400'
                  }`}>
                    {index + 1}
                  </span>
                  <span className="w-[3px] h-5 shrink-0" style={{ backgroundColor: teamColor }} aria-hidden="true" />
                  <DriverPortrait
                    codeOrName={driver.name}
                    name={driver.name}
                    teamColor={teamColor}
                    variant="avatar"
                    className="w-8 h-8 shrink-0 ring-1 ring-white/15"
                  />
                  <div className="min-w-0">
                    <span className="font-bold text-white group-hover:text-red-400 uppercase tracking-tight transition-colors truncate block leading-tight">
                      {driver.name}
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400 truncate flex items-center gap-1.5 leading-tight mt-0.5">
                      {bio?.countryCode && (
                        <CountryFlag
                          code={bio.countryCode}
                          className="w-3.5 h-2.5 rounded-xs object-cover ring-1 ring-white/15 shrink-0"
                        />
                      )}
                      {logo && (
                        <img
                          src={logo}
                          alt={driver.team}
                          width={16}
                          height={12}
                          className={`h-3 w-auto object-contain shrink-0 opacity-90 ${getTeamLogoToneClass(driver.team)}`}
                        />
                      )}
                      <span className="truncate">
                        {driver.team}{wins > 0 ? ` · ${wins}W` : ''}
                      </span>
                    </span>
                  </div>
                  {isChampion ? (
                    <span className="hidden sm:inline-flex items-center gap-1 bg-yellow-500/20 text-yellow-300 text-[9px] font-mono font-black px-1.5 py-0.5 rounded-xs border border-yellow-400/45 uppercase tracking-wider shrink-0">
                      <Crown size={9} aria-hidden="true" /> WDC
                    </span>
                  ) : isLeader ? (
                    <span className="hidden sm:inline-block bg-yellow-500/15 text-yellow-300 text-[9px] font-mono font-black px-1.5 py-0.5 rounded-xs border border-yellow-500/35 uppercase shrink-0">
                      P1
                    </span>
                  ) : eliminatedNames?.has(driver.name) ? (
                    <span className="hidden sm:inline-block bg-neutral-900 text-neutral-400 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-xs border border-neutral-800 uppercase shrink-0">
                      OUT
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0 font-mono telemetry-readout">
                  {!isLeader && gapToLeader > 0 && (
                    <span className="hidden md:inline-block text-[11px] font-bold text-neutral-400 tabular-nums">
                      -{formatPoints(gapToLeader)}
                    </span>
                  )}
                  <span className="font-black text-white text-base">{formatPoints(driverPts)}</span>
                  <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold">PTS</span>
                  <ChevronRight size={14} className="text-neutral-500 group-hover:text-white transition-colors" aria-hidden="true" />
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
export default DriverStandingsList;
