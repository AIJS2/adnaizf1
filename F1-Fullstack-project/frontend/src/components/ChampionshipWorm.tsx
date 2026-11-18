import React, { Suspense, lazy, useMemo, useState } from 'react';
import { getDriverColor, getTeamColor } from '../data/teamData';
import { DriverProfile, SessionResultEntry, TeamProfile } from '../types/f1';
import { TrendingUp, Users, Factory } from 'lucide-react';
import { safeMax, toNumber } from '../utils/data';
import type { ChampionshipLine, ChampionshipPoint } from './ChampionshipWormCanvas';

const ChampionshipWormCanvas = lazy(() => import('./ChampionshipWormCanvas'));

interface ChampionshipWormProps {
  sessionResults?: SessionResultEntry[];
  drivers?: DriverProfile[];
  teams?: TeamProfile[];
}

const ChampionshipWorm: React.FC<ChampionshipWormProps> = ({
  sessionResults = [],
  drivers = [],
  teams = [],
}) => {
  const [viewMode, setViewMode] = useState<'drivers' | 'constructors'>('drivers');

  const { chartData, lines, maxPoints } = useMemo<{
    chartData: ChampionshipPoint[];
    lines: ChampionshipLine[];
    maxPoints: number;
  }>(() => {
    if (!sessionResults.length || (!drivers.length && !teams.length)) {
      return { chartData: [], lines: [], maxPoints: 0 };
    }

    const rounds = [...new Set(sessionResults.map((r) => r.RoundNumber))].sort((a, b) => a - b);

    if (viewMode === 'drivers') {
      const top10 = drivers.slice(0, 10).map((d) => d.name || d.abbreviation || d.driverId);

      const data: ChampionshipPoint[] = rounds.map((round) => {
        const point: ChampionshipPoint = { name: `Round ${round}`, round };
        top10.forEach((driver) => {
          const pointsUpToRound = sessionResults
            .filter((r) => r.FullName === driver && r.RoundNumber <= round)
            .reduce((sum, r) => sum + toNumber(r.Points), 0);
          point[driver] = pointsUpToRound;
        });
        return point;
      });

      const driverLines: ChampionshipLine[] = top10.map((driver) => {
        const dObj = drivers.find((d) => d.name === driver);
        return {
          key: driver,
          name: dObj?.abbreviation || driver,
          color: dObj ? getDriverColor(dObj.abbreviation || dObj.name, dObj.team) : '#ffffff',
        };
      });

      const maxPts = safeMax(top10.map((d) => toNumber(data[data.length - 1]?.[d])), 100);
      return { chartData: data, lines: driverLines, maxPoints: maxPts };
    }

    const allTeams = teams.map((t) => t.name || t.id);

    const data: ChampionshipPoint[] = rounds.map((round) => {
      const point: ChampionshipPoint = { name: `Round ${round}`, round };
      allTeams.forEach((team) => {
        const pointsUpToRound = sessionResults
          .filter((r) => r.TeamName === team && r.RoundNumber <= round)
          .reduce((sum, r) => sum + toNumber(r.Points), 0);
        point[team] = pointsUpToRound;
      });
      return point;
    });

    const constructorLines: ChampionshipLine[] = allTeams.map((team) => ({
      key: team,
      name: team,
      color: getTeamColor(team),
    }));

    const maxPts = safeMax(allTeams.map((t) => toNumber(data[data.length - 1]?.[t])), 100);
    return { chartData: data, lines: constructorLines, maxPoints: maxPts };
  }, [sessionResults, drivers, teams, viewMode]);

  if (!sessionResults.length) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-neutral-900/40 rounded-lg border border-neutral-800">
        <TrendingUp className="text-neutral-600 mb-4" size={48} />
        <h3 className="text-neutral-400 font-bold text-lg">No progression data available.</h3>
      </div>
    );
  }

  const yDomainMax = Math.ceil((maxPoints || 10) / 50) * 50;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-neutral-900/60 backdrop-blur-xl border border-neutral-800 rounded-lg p-6 shadow-2xl">
        <div>
          <h2 className="text-xl md:text-2xl font-black flex items-center gap-3 tracking-tight">
            <TrendingUp className="text-red-500" /> Championship Progression
          </h2>
          <p className="text-neutral-400 text-sm mt-1">Track the points evolution race by race.</p>
        </div>

        {/* Toggle Mode */}
        <div
          role="group"
          aria-label="Championship progression view"
          className="flex bg-neutral-950 p-1.5 rounded-md border border-neutral-800/80"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'drivers'}
            onClick={() => setViewMode('drivers')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-ui ${
              viewMode === 'drivers'
                ? 'bg-neutral-800 text-white shadow-md'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            <Users size={14} /> Drivers (Top 10)
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'constructors'}
            onClick={() => setViewMode('constructors')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-ui ${
              viewMode === 'constructors'
                ? 'bg-neutral-800 text-white shadow-md'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            <Factory size={14} /> Constructors
          </button>
        </div>
      </div>

      <div className="bg-neutral-900/60 backdrop-blur-xl border border-neutral-800 rounded-lg p-6 md:p-8 shadow-2xl">
        <div className="h-[500px] w-full">
          <Suspense
            fallback={
              <div className="h-full w-full flex items-center justify-center text-neutral-400 font-mono text-sm motion-safe:animate-pulse">
                Loading progression chart...
              </div>
            }
          >
            <ChampionshipWormCanvas
              chartData={chartData}
              lines={lines}
              yDomainMax={yDomainMax}
              viewMode={viewMode}
            />
          </Suspense>
        </div>
      </div>
    </div>
  );
};

export default ChampionshipWorm;
