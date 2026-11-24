import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Clock, MapPin, Trophy } from 'lucide-react';
import type { RaceSummary } from '../../types/f1';
import { formatRaceDay } from '../../utils/data';
import { CountryFlag } from '../ui/CountryFlag';
import { getCountryCode } from '../../data/trackData';

export type { RaceSummary };

interface RaceAnalyticsCardProps {
  races: RaceSummary[];
  year: number | string;
}

const RaceAnalyticsCard: React.FC<RaceAnalyticsCardProps> = ({ races, year }) => {
  const fillTowerHeight = races.length >= 7;

  return (
    <div className={`pit-panel rounded-xs p-4 sm:p-5 flex flex-col ${fillTowerHeight ? 'h-full' : ''}`}>
      <div className="flex justify-between items-center mb-3 border-b border-white/10 pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-block w-1 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
          <div>
            <span className="pit-kicker text-neutral-400 block">FIA Season Schedule</span>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">Recent &amp; Upcoming</h3>
          </div>
        </div>
        <Link to="/races" className="text-xs font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors inline-flex items-center group">
          Full Season <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
        </Link>
      </div>

      <div className={`divide-y divide-white/[0.07] ${fillTowerHeight ? 'flex-1 flex flex-col justify-between' : ''}`}>
        {races.map((race, index) => {
          const isFinished = race.status === 'Finished';
          const isUpcoming = race.status === 'Upcoming';
          const isOngoing = race.status === 'Ongoing';
          const countryCode = getCountryCode(race);
          const hasWinner = isFinished && Boolean(race.winner && race.winner !== 'Data not available');

          return (
            <Link
              key={race.name + index}
              to={`/race/${year}/${race.round}`}
              className={`group flex flex-col justify-center py-2 px-2 hover:bg-white/[0.04] transition-colors ${fillTowerHeight ? 'flex-1' : ''}`}
            >
              <div className="flex justify-between items-center gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-mono font-black bg-neutral-900 text-neutral-300 border border-white/10 px-1.5 py-0.5 rounded-xs uppercase shrink-0 telemetry-readout">
                    R{String(race.round).padStart(2, '0')}
                  </span>
                  <p className="font-extrabold text-white text-[13px] uppercase tracking-tight leading-snug group-hover:text-red-400 transition-colors">
                    {race.name}
                  </p>
                </div>

                {isFinished && (
                  <span className="text-[10px] font-mono font-bold text-neutral-400 bg-neutral-900 px-2 py-0.5 rounded-xs border border-white/10 shrink-0">
                    FINISHED
                  </span>
                )}
                {isOngoing && (
                  <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-xs border border-amber-500/40 flex items-center gap-1 shrink-0">
                    <Clock size={10} aria-hidden="true" /> ONGOING
                  </span>
                )}
                {isUpcoming && (
                  <span className="text-[10px] font-mono font-bold text-red-300 bg-red-600/15 px-2 py-0.5 rounded-xs border border-red-500/35 shrink-0">
                    UPCOMING
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-neutral-400 mt-1">
                <span className="flex items-center gap-1.5 font-mono text-[11px] truncate">
                  {countryCode ? (
                    <CountryFlag
                      code={countryCode}
                      className="w-3.5 h-2.5 rounded-xs object-cover ring-1 ring-white/15 shrink-0"
                    />
                  ) : (
                    <MapPin size={11} className="text-neutral-500 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {race.location ? `${race.location} · ` : ''}
                    {formatRaceDay(race.date, { month: 'short', day: 'numeric' })}
                  </span>
                </span>

                {hasWinner && (
                  <div className="flex items-center gap-1 text-xs font-bold text-yellow-400 shrink-0">
                    <Trophy size={12} className="text-yellow-400" aria-hidden="true" />
                    <span className="truncate max-w-[180px]">{race.winner}</span>
                  </div>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
export default RaceAnalyticsCard;
