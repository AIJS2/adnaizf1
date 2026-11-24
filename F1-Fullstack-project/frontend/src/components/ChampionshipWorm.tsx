import React, { Suspense, lazy, useMemo, useState } from 'react';
import { getDriverColor, getTeamColor } from '../data/teamData';
import { DriverProfile, SessionResultEntry, TeamProfile } from '../types/f1';
import { TrendingUp, Users, Factory } from 'lucide-react';
import { roundPoints, safeMax, toNumber } from '../utils/data';
import type { ChampionshipLine, ChampionshipPoint } from './ChampionshipWormCanvas';

const ChampionshipWormCanvas = lazy(() => import('./ChampionshipWormCanvas'));

interface ChampionshipWormProps {
  sessionResults?: SessionResultEntry[];
  drivers?: DriverProfile[];
  teams?: TeamProfile[];
}

function canonicalTeamKey(name?: unknown): string {
  const clean = String(name ?? '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('red bull') || clean.includes('redbull')) return 'red bull racing';
  if (clean.includes('racing bulls') || clean.includes('vcarb') || /\brb\b/.test(clean)) return 'racing bulls';
  if (clean.includes('ferrari') && !clean.includes('haas')) return 'ferrari';
  if (clean.includes('mclaren')) return 'mclaren';
  if (clean.includes('mercedes')) return 'mercedes';
  if (clean.includes('aston')) return 'aston martin';
  if (clean.includes('alpine')) return 'alpine';
  if (clean.includes('williams')) return 'williams';
  if (clean.includes('audi') || clean.includes('sauber')) return 'audi';
  if (clean.includes('haas')) return 'haas';
  if (clean.includes('cadillac') || clean.includes('andretti')) return 'cadillac';
  return clean;
}

function normalizeDriverKey(name?: unknown): string {
  return String(name ?? '').trim().toLowerCase();
}

const ChampionshipWorm: React.FC<ChampionshipWormProps> = ({
  sessionResults = [],
  drivers = [],
  teams = [],
}) => {
  const [viewMode, setViewMode] = useState<'drivers' | 'constructors'>('drivers');

  const pointsSessions = useMemo(
    () =>
      sessionResults.filter((r) => {
        const sType = String(r.SessionType ?? '').trim();
        return !sType || sType === 'R' || sType === 'Sprint';
      }),
    [sessionResults],
  );

  const { chartData, lines, maxPoints } = useMemo<{
    chartData: ChampionshipPoint[];
    lines: ChampionshipLine[];
    maxPoints: number;
  }>(() => {
    if (!pointsSessions.length || (!drivers.length && !teams.length)) {
      return { chartData: [], lines: [], maxPoints: 0 };
    }

    const rounds = [...new Set(pointsSessions.map((r) => r.RoundNumber))].sort((a, b) => a - b);

    if (viewMode === 'drivers') {
      const top10Drivers = drivers.slice(0, 10);
      const top10Keys = top10Drivers.map((d) => d.name || d.abbreviation || d.driverId);

      const data: ChampionshipPoint[] = rounds.map((round) => {
        const point: ChampionshipPoint = { name: `Round ${round}`, round };
        top10Drivers.forEach((dObj, idx) => {
          const driverKey = top10Keys[idx];
          const normName = normalizeDriverKey(dObj.name || driverKey);
          const normAbbr = normalizeDriverKey(dObj.abbreviation);
          const pointsUpToRound = roundPoints(
            pointsSessions
              .filter((r) => {
                if (r.RoundNumber > round) return false;
                const rowName = normalizeDriverKey(r.FullName);
                const rowAbbr = normalizeDriverKey(r.Abbreviation);
                return (normName && rowName === normName) || (normAbbr && rowAbbr === normAbbr);
              })
              .reduce((sum, r) => sum + toNumber(r.Points), 0),
          );
          point[driverKey] = pointsUpToRound;
        });
        return point;
      });

      const driverLines: ChampionshipLine[] = top10Drivers.map((dObj, idx) => {
        const driverKey = top10Keys[idx];
        return {
          key: driverKey,
          name: dObj.abbreviation || driverKey,
          color: getDriverColor(dObj.abbreviation || dObj.name, dObj.team),
        };
      });

      const maxPts = safeMax(top10Keys.map((d) => toNumber(data[data.length - 1]?.[d])), 100);
      return { chartData: data, lines: driverLines, maxPoints: maxPts };
    }

    const allTeams = teams.map((t) => t.name || t.id);

    const data: ChampionshipPoint[] = rounds.map((round) => {
      const point: ChampionshipPoint = { name: `Round ${round}`, round };
      allTeams.forEach((team) => {
        const targetTeamKey = canonicalTeamKey(team);
        const pointsUpToRound = roundPoints(
          pointsSessions
            .filter(
              (r) => r.RoundNumber <= round && canonicalTeamKey(r.TeamName) === targetTeamKey,
            )
            .reduce((sum, r) => sum + toNumber(r.Points), 0),
        );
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
  }, [pointsSessions, drivers, teams, viewMode]);

  if (!pointsSessions.length) {
    return (
      <div className="flex flex-col items-center justify-center p-12 pit-panel rounded-xs">
        <TrendingUp className="text-neutral-600 mb-4" size={44} aria-hidden="true" />
        <h3 className="text-neutral-300 font-bold text-lg">No progression data available.</h3>
      </div>
    );
  }

  const yDomainMax = Math.ceil((maxPoints || 10) / 50) * 50;

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pit-panel rounded-xs border-l-2 border-l-red-600 p-4 sm:p-5">
        <div>
          <h2 className="text-xl md:text-2xl font-black flex items-center gap-3 tracking-tight uppercase font-display">
            <TrendingUp className="text-red-500" aria-hidden="true" /> Championship Progression
          </h2>
          <p className="text-neutral-400 text-xs sm:text-sm mt-1">
            Cumulative World Championship points evolution round by round.
          </p>
        </div>

        <div
          role="group"
          aria-label="Championship progression view"
          className="inline-flex h-9 shrink-0 items-center bg-[#08090b] p-0.5 rounded-xs border border-white/15"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'drivers'}
            onClick={() => setViewMode('drivers')}
            className={`inline-flex h-full items-center gap-2 px-3.5 rounded-xs text-xs font-mono font-black uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'drivers'
                ? 'bg-red-600 text-white'
                : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Users size={14} aria-hidden="true" /> Drivers (Top 10)
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'constructors'}
            onClick={() => setViewMode('constructors')}
            className={`inline-flex h-full items-center gap-2 px-3.5 rounded-xs text-xs font-mono font-black uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'constructors'
                ? 'bg-red-600 text-white'
                : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Factory size={14} aria-hidden="true" /> Constructors
          </button>
        </div>
      </div>

      <div className="pit-panel rounded-xs p-4 sm:p-6">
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
