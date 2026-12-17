import React, { Suspense, lazy, useMemo, useState } from 'react';
import { getDriverColor, getTeamColor } from '../data/teamData';
import { DriverProfile, SessionResultEntry, TeamProfile } from '../types/f1';
import { TrendingUp, Users, Factory } from 'lucide-react';
import { formatPoints, roundPoints, safeMax, toNumber } from '../utils/data';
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

      const seenColors = new Set<string>();
      const driverLines: ChampionshipLine[] = top10Drivers.map((dObj, idx) => {
        const driverKey = top10Keys[idx];
        const color = getDriverColor(dObj.abbreviation || dObj.name, dObj.team);
        // Team-mates share a livery colour; the second one is drawn dashed.
        const dashed = seenColors.has(color.toLowerCase());
        seenColors.add(color.toLowerCase());
        return {
          key: driverKey,
          name: dObj.abbreviation || driverKey,
          color,
          dashed,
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
      <div className="flex flex-col items-center justify-center text-center px-6 py-12 bc-card">
        <TrendingUp className="text-neutral-500 mb-3" size={40} aria-hidden="true" />
        <h3 className="text-neutral-200 font-bold text-base sm:text-lg">No progression data available.</h3>
        <p className="text-neutral-400 text-xs sm:text-sm mt-1.5 max-w-md">
          Round-by-round points appear here once Grand Prix race results are classified for this season.
        </p>
      </div>
    );
  }

  const yDomainMax = Math.ceil((maxPoints || 10) / 50) * 50;
  const latestPoint = chartData[chartData.length - 1];

  return (
    <div className="bc-card overflow-hidden">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 p-4 sm:p-5 border-b border-white/10">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-black italic flex items-center gap-2.5 sm:gap-3 tracking-tight uppercase font-display leading-none">
            <span className="h-6 sm:h-7 w-1.5 sm:w-2 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
            <span>Championship Progression</span>
          </h2>
          <p className="text-neutral-400 text-xs sm:text-sm mt-2">
            Cumulative points after each round. Teammates share a team colour, with the second driver dashed.
          </p>
        </div>

        <div
          role="group"
          aria-label="Championship progression view"
          className="grid grid-cols-2 sm:inline-flex w-full md:w-auto shrink-0 items-center gap-1 border border-white/10 bg-[#08090b] p-1"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'drivers'}
            onClick={() => setViewMode('drivers')}
            className={`bc-button inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 px-2.5 sm:px-5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'drivers'
                ? 'bg-red-600 text-white'
                : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Users size={14} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Drivers (Top 10)</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'constructors'}
            onClick={() => setViewMode('constructors')}
            className={`bc-button inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 px-2.5 sm:px-5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'constructors'
                ? 'bg-red-600 text-white'
                : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Factory size={14} className="shrink-0" aria-hidden="true" />
            <span className="truncate">Constructors</span>
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-5">
        <div className="h-[300px] sm:h-[420px] lg:h-[500px] w-full min-w-0 overflow-hidden">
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

        <ol
          className="mt-4 pt-4 border-t border-white/10 grid grid-cols-2 sm:flex sm:flex-wrap gap-x-4 gap-y-2.5"
          aria-label="Lines on the chart, in championship order"
        >
          {lines.map((line) => {
            const latestTotal = latestPoint ? toNumber(latestPoint[line.key]) : null;
            return (
              <li
                key={line.key}
                className="flex min-w-0 items-center justify-between sm:justify-start gap-2 text-xs font-bold text-neutral-200"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <svg width="20" height="6" aria-hidden="true" className="shrink-0">
                    <line
                      x1="1"
                      y1="3"
                      x2="19"
                      y2="3"
                      stroke={line.color}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={line.dashed ? '5 4' : undefined}
                    />
                  </svg>
                  <span className="truncate">{line.name}</span>
                </div>
                {latestTotal !== null && (
                  <span className="text-[11px] font-semibold text-neutral-400 tabular-nums shrink-0 telemetry-readout">
                    {formatPoints(latestTotal)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

export default ChampionshipWorm;
