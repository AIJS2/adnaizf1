import React from 'react';
import { Link } from 'react-router-dom';
import { Trophy, ChevronRight, Crown } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { teamLogos, getDriverColor } from '../../data/teamData';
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
    <div className="pit-panel rounded-xl p-6 h-full flex flex-col relative overflow-hidden">
      <div className="h-0.5 w-full bg-gradient-to-r from-red-600 via-red-500/40 to-transparent absolute top-0 left-0 right-0" aria-hidden="true" />
      <div className="flex justify-between items-center mb-5 border-b border-white/10 pb-4 relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-red-600/10 border border-red-500/25 flex items-center justify-center text-red-500">
            <Trophy size={16} />
          </div>
          <div>
            <span className="pit-kicker text-neutral-400">WDC Classification</span>
            <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white">Driver Standings</h3>
          </div>
        </div>
        <Link to="/stats" className="text-xs font-mono font-bold uppercase tracking-wider text-red-500 hover:text-red-400 transition-colors flex items-center group">
          View All <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" />
        </Link>
      </div>

      <div className="space-y-1.5 grow relative z-10">
        {drivers.map((driver, index) => {
          const logo = teamLogos[driver.team];
          const teamColor = getDriverColor(driver.name, driver.team);
          const driverId = driver.id || driver.name.toLowerCase().replace(/\s+/g, '_');
          const isLeader = index === 0;
          const driverPts = roundPoints(driver.points);
          const gapToLeader = roundPoints(Math.max(0, leaderPoints - driverPts));

          const isChampion = Boolean(championName && championName === driver.name);

          // Custom background for top 3 & World Champion
          const bgClass = isChampion
            ? 'bg-gradient-to-r from-yellow-500/15 via-amber-500/5 to-transparent border-yellow-400/50 hover:from-yellow-500/20 hover:border-yellow-400 shadow-[0_0_24px_-8px_rgba(250,204,21,0.35)]'
            : index === 0
            ? 'bg-yellow-500/5 border-yellow-500/20 hover:bg-yellow-500/10 hover:border-yellow-500/40'
            : index === 1
            ? 'bg-slate-400/5 border-slate-400/20 hover:bg-slate-400/10 hover:border-slate-400/40'
            : index === 2
            ? 'bg-amber-600/5 border-amber-600/20 hover:bg-amber-600/10 hover:border-amber-600/40'
            : 'border-white/5 bg-neutral-950/40 hover:border-white/15 hover:bg-neutral-900/70';

          return (
            <motion.div
              key={driver.name}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.28,
                delay: shouldReduceMotion ? 0 : index * 0.035,
                ease: [0.2, 0.8, 0.2, 1],
              }}
            >
              <Link
                to={`/driver/${driverId}`}
                className={`flex items-center justify-between text-sm py-2.5 px-3 rounded-lg border transition-ui group cursor-pointer ${bgClass}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`font-mono font-black text-xs w-5 text-center telemetry-readout ${
                    index === 0 ? 'text-yellow-400 drop-shadow-[0_0_5px_rgba(250,204,21,0.5)]' : index === 1 ? 'text-slate-300' : index === 2 ? 'text-amber-600' : 'text-neutral-500'
                  }`}>
                    {index + 1}
                  </span>
                  <span className="w-1.5 h-5 rounded-full shrink-0" style={{ backgroundColor: teamColor, boxShadow: `0 0 8px ${teamColor}80` }} />
                  {logo ? (
                    <img
                      src={logo}
                      alt={driver.team}
                      width={18}
                      height={14}
                      className={`h-3.5 w-auto object-contain shrink-0 opacity-90 group-hover:opacity-100 ${/audi/i.test(driver.team || '') ? 'brightness-0 invert' : ''}`}
                    />
                  ) : <div className="w-3.5" />}
                  <span className="font-bold text-white group-hover:text-red-400 uppercase tracking-tight transition-colors truncate">
                    {driver.name}
                  </span>
                  {championName && championName === driver.name ? (
                    <span className="hidden sm:inline-flex items-center gap-1 bg-yellow-500/25 text-yellow-300 text-[10px] font-mono font-black px-1.5 py-0.5 rounded-sm border border-yellow-400/50 uppercase tracking-wider shadow-xs">
                      <Crown size={10} /> WDC CHAMPION
                    </span>
                  ) : isLeader ? (
                    <span className="hidden sm:inline-block bg-yellow-500/20 text-yellow-400 text-[10px] font-mono font-black px-1.5 py-0.5 rounded-sm border border-yellow-500/40 uppercase">
                      <Crown size={10} className="inline-block mr-1 -mt-0.5" />P1
                    </span>
                  ) : eliminatedNames?.has(driver.name) ? (
                    <span className="hidden sm:inline-block bg-neutral-900 text-neutral-500 text-[9px] font-mono font-bold px-1 py-0.5 rounded-sm border border-neutral-800 uppercase">
                      OUT
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0 font-mono telemetry-readout">
                  {!isLeader && gapToLeader > 0 && (
                    <span className="hidden md:inline-block text-[10px] font-bold text-neutral-500 bg-neutral-950/90 border border-white/5 px-1.5 py-0.5 rounded-sm">
                      -{formatPoints(gapToLeader)}
                    </span>
                  )}
                  <span className="font-extrabold text-white text-base">{formatPoints(driverPts)}</span>
                  <span className="text-[10px] text-neutral-500 uppercase font-mono font-bold">PTS</span>
                  <ChevronRight size={14} className="text-neutral-600 group-hover:text-white transition-colors ml-0.5" />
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
