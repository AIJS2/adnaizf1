import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, Trophy } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { teamLogos, getTeamColor, getTeamLogoToneClass } from '../../data/teamData';
import { TeamCarImage } from '../ui/F1Media';
import { formatPoints, roundPoints } from '../../utils/data';

export interface TeamStanding {
  id?: string;
  name: string;
  points: number | string;
  wins?: number | string;
  points_last_race?: number | string;
}

interface TeamCardProps {
  team: TeamStanding;
  index: number;
  maxPoints: number;
  isChampion?: boolean;
  isEliminated?: boolean;
}

const TeamCard: React.FC<TeamCardProps> = ({ team, index, maxPoints, isChampion, isEliminated }) => {
  const shouldReduceMotion = useReducedMotion();
  const logo = teamLogos[team.name];
  const color = getTeamColor(team.name);
  const teamId = team.id || team.name.toLowerCase().replace(/\s+/g, '_');
  const pointsNum = roundPoints(team.points);
  const lastRacePoints = roundPoints(team.points_last_race);
  const pct = maxPoints > 0 ? Math.max(8, (pointsNum / maxPoints) * 100) : 50;

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: shouldReduceMotion ? 0 : 0.35,
        delay: shouldReduceMotion ? 0 : index * 0.05,
        ease: [0.2, 0.8, 0.2, 1],
      }}
      className="h-full"
    >
      <Link
        to={`/team/${teamId}`}
        className={`block group rounded-xl border p-4 relative overflow-hidden cursor-pointer h-full transition-colors ${
          isChampion
            ? 'border-yellow-400/50 bg-yellow-500/8 hover:border-yellow-400/80'
            : 'border-white/10 bg-neutral-950/75 hover:border-white/25 hover:bg-neutral-900/80'
        }`}
      >
        <div
          className="absolute top-0 left-0 bottom-0 w-1"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />

        <div className="flex justify-between items-center gap-2 mb-2.5 pl-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`font-mono text-[11px] font-black px-1.5 py-0.5 rounded-sm border shrink-0 telemetry-readout ${
              isChampion
                ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                : 'text-neutral-300 bg-neutral-900 border-white/10'
            }`}>
              P{index + 1}
            </span>
            <span className="font-extrabold text-white group-hover:text-red-400 transition-colors uppercase tracking-wide text-sm truncate">
              {team.name}
            </span>
            {isChampion ? (
              <span className="inline-flex items-center gap-1 bg-yellow-500/20 text-yellow-300 border border-yellow-400/50 text-[9px] font-mono font-black px-1.5 py-0.5 rounded-sm uppercase tracking-wider shrink-0">
                <Trophy size={9} aria-hidden="true" /> WCC
              </span>
            ) : isEliminated ? (
              <span className="bg-neutral-900 text-neutral-400 border border-neutral-800 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-sm uppercase shrink-0">
                OUT
              </span>
            ) : null}
          </div>
          {logo && (
            <img
              src={logo}
              alt={team.name}
              width={25}
              height={20}
              className={`h-4 w-auto object-contain opacity-90 shrink-0 ${getTeamLogoToneClass(team.name)}`}
            />
          )}
        </div>

        <div className="my-2.5 ml-1.5 rounded-lg bg-[#08090b]/80 border border-white/10 px-2.5 py-1.5 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{ backgroundImage: `radial-gradient(circle at 50% 60%, ${color}33, transparent 72%)` }}
          />
          <TeamCarImage
            teamName={team.name}
            className="relative z-10"
            imgClassName="max-h-11 mx-auto motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
          />
        </div>

        <div className="flex items-baseline justify-between gap-2 pl-1.5">
          <div className="flex items-baseline gap-2">
            <p className="text-2xl sm:text-3xl font-black italic text-white tracking-tight font-mono telemetry-readout leading-none">
              {formatPoints(pointsNum)} <span className="text-[11px] font-bold text-neutral-400 not-italic">PTS</span>
            </p>
            <span className="text-[11px] font-bold text-neutral-400 font-mono telemetry-readout">
              · {team.wins !== undefined ? `${team.wins}W` : '0W'}
            </span>
          </div>

          {lastRacePoints > 0 && (
            <div className="flex items-center gap-0.5 text-emerald-400 font-bold text-[11px] bg-emerald-500/10 px-1.5 py-0.5 rounded-sm border border-emerald-500/25 font-mono telemetry-readout shrink-0">
              <ArrowUp size={11} strokeWidth={3} aria-hidden="true" />
              <span>+{formatPoints(lastRacePoints)}</span>
            </div>
          )}
        </div>

        <div className="mt-2.5 ml-1.5 bg-neutral-900 rounded-full h-1.5 overflow-hidden border border-white/5">
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${pct}%`, backgroundColor: color }}
          />
        </div>
      </Link>
    </motion.div>
  );
};
export default TeamCard;
