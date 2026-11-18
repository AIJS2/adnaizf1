import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ChevronRight, Clock, MapPin, Trophy } from 'lucide-react';
import type { RaceSummary } from '../../types/f1';
import { formatRaceDay } from '../../utils/data';

export type { RaceSummary };

interface RaceAnalyticsCardProps {
  races: RaceSummary[];
  year: number | string;
}

const RaceAnalyticsCard: React.FC<RaceAnalyticsCardProps> = ({ races, year }) => (
  <div className="pit-panel rounded-xl p-6 h-full flex flex-col relative overflow-hidden">
    <div className="h-0.5 w-full bg-gradient-to-r from-cyan-400 via-cyan-500/40 to-transparent absolute top-0 left-0 right-0" aria-hidden="true" />
    <div className="flex justify-between items-center mb-5 border-b border-white/10 pb-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400">
          <Calendar size={16} />
        </div>
        <div>
          <span className="pit-kicker text-neutral-400">FIA Season Schedule</span>
          <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white">Race Calendar & Results</h3>
        </div>
      </div>
      <Link to="/races" className="text-xs font-mono font-bold uppercase tracking-wider text-red-500 hover:text-red-400 transition-colors flex items-center group">
        Full Season <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" />
      </Link>
    </div>

    <div className="space-y-3 grow">
      {races.map((race, index) => {
        const isFinished = race.status === 'Finished';
        const isUpcoming = race.status === 'Upcoming';
        const isOngoing = race.status === 'Ongoing';

        return (
          <Link
            key={race.name + index}
            to={`/race/${year}/${race.round}`}
            className="group block bg-neutral-950/60 hover:bg-neutral-900/90 border border-white/10 hover:border-white/25 rounded-lg p-4 transition-ui duration-200 relative overflow-hidden"
          >
            <div className="flex justify-between items-start mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono font-bold bg-neutral-900 text-neutral-300 border border-white/10 px-2 py-0.5 rounded-sm uppercase shrink-0 telemetry-readout">
                  Rnd {race.round}
                </span>
                <p className="font-extrabold text-white text-sm uppercase tracking-tight group-hover:text-red-400 transition-colors truncate">
                  {race.name}
                </p>
              </div>

              {isFinished && (
                <span className="text-[10px] font-mono font-bold text-neutral-400 bg-neutral-900 px-2 py-0.5 rounded-sm border border-white/10 shrink-0">
                  FINISHED
                </span>
              )}
              {isOngoing && (
                <span className="text-[10px] font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-sm border border-amber-500/30 motion-safe:animate-pulse flex items-center gap-1 shrink-0">
                  <Clock size={10} /> ONGOING
                </span>
              )}
              {isUpcoming && (
                <span className="text-[10px] font-mono font-bold text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded-sm border border-cyan-500/30 shrink-0">
                  UPCOMING
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-neutral-400 mt-2">
              <span className="flex items-center gap-1 font-mono text-[11px]">
                <MapPin size={12} className="text-neutral-500" /> {race.location} &bull; {formatRaceDay(race.date, { month: 'short', day: 'numeric' })}
              </span>

              {isFinished && race.winner && (
                <div className="flex items-center gap-1.5 text-xs font-bold text-yellow-400">
                  <Trophy size={13} className="text-yellow-500" />
                  <span>{race.winner}</span>
                </div>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  </div>
);
export default RaceAnalyticsCard;
