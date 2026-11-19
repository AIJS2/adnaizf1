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
  <div className="pit-panel rounded-xl p-5 sm:p-6 h-full flex flex-col relative overflow-hidden">
    <div className="h-0.5 w-full bg-white/20 absolute top-0 left-0 right-0" aria-hidden="true" />
    <div className="flex justify-between items-center mb-4 border-b border-white/10 pb-3.5">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-neutral-900 border border-white/15 flex items-center justify-center text-red-400 shrink-0">
          <Calendar size={15} aria-hidden="true" />
        </div>
        <div>
          <span className="pit-kicker text-neutral-400">FIA Season Schedule</span>
          <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">Recent &amp; Upcoming</h3>
        </div>
      </div>
      <Link to="/races" className="text-xs font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors flex items-center group">
        Full Season <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
      </Link>
    </div>

    <div className="space-y-2.5 grow">
      {races.map((race, index) => {
        const isFinished = race.status === 'Finished';
        const isUpcoming = race.status === 'Upcoming';
        const isOngoing = race.status === 'Ongoing';

        return (
          <Link
            key={race.name + index}
            to={`/race/${year}/${race.round}`}
            className="group block bg-neutral-950/75 hover:bg-neutral-900/90 border border-white/10 hover:border-white/25 rounded-lg p-3.5 transition-colors relative overflow-hidden"
          >
            <div className="flex justify-between items-start gap-2 mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono font-black bg-neutral-900 text-neutral-300 border border-white/10 px-1.5 py-0.5 rounded-sm uppercase shrink-0 telemetry-readout">
                  R{String(race.round).padStart(2, '0')}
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
                <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-sm border border-amber-500/40 motion-safe:animate-pulse flex items-center gap-1 shrink-0">
                  <Clock size={10} aria-hidden="true" /> ONGOING
                </span>
              )}
              {isUpcoming && (
                <span className="text-[10px] font-mono font-bold text-red-300 bg-red-600/15 px-2 py-0.5 rounded-sm border border-red-500/35 shrink-0">
                  UPCOMING
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-neutral-400 mt-1.5">
              <span className="flex items-center gap-1 font-mono text-[11px] truncate">
                <MapPin size={11} className="text-neutral-500 shrink-0" aria-hidden="true" />
                {race.location} · {formatRaceDay(race.date, { month: 'short', day: 'numeric' })}
              </span>

              {isFinished && race.winner && (
                <div className="flex items-center gap-1 text-xs font-bold text-yellow-400 shrink-0">
                  <Trophy size={12} className="text-yellow-400" aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{race.winner}</span>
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
