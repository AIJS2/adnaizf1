import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BookOpen,
  Calculator,
  ChevronRight,
  Flag,
  Grid3X3,
  LayoutDashboard,
  Radio,
  RefreshCw,
  Search,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { fetchDashboardData } from '../services/api';
import type {
  DashboardDriverStanding,
  DashboardTeamStanding,
  RaceSummary,
} from '../types/f1';
import CountdownTimer from '../components/ui/CountdownTimer';
import type { CircuitVectorMode } from '../components/ui/CircuitVectorView';
import { resolveCircuitSpec } from '../data/circuitSpecs';
import {
  getDriverColor,
  getTeamColor,
  getTeamLogo,
  getTeamLogoToneClass,
  resolveDriverCode,
} from '../data/teamData';
import { driverSlug, formatPoints, teamSlug, toNumber } from '../utils/data';
import {
  countdownTarget,
  resolveNextRaceFromSources,
  type ResolvedNextRace,
} from '../utils/nextRace';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CircuitVectorView = lazy(() =>
  import('../components/ui/CircuitVectorView').then((m) => ({
    default: m.CircuitVectorView,
  })),
);

const LIGHT_FIRST = 0.35;
const LIGHT_STEP = 0.32;
const LIGHTS_OUT = LIGHT_FIRST + LIGHT_STEP * 4 + 0.7;

const tools = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    desc: 'Season standings & round calendar.',
    icon: LayoutDashboard,
    link: '/dashboard',
  },
  {
    id: 'live',
    title: 'Live timing',
    desc: 'Real-time gaps, sectors & tyres.',
    icon: Radio,
    link: '/live',
  },
  {
    id: 'telemetry',
    title: 'Telemetry',
    desc: 'Speed, throttle, brake & gear traces.',
    icon: Activity,
    link: '/races',
  },
  {
    id: 'compare',
    title: 'Head-to-head',
    desc: 'Two-driver duel & PNG export.',
    icon: Users,
    link: '/compare',
  },
  {
    id: 'simulator',
    title: 'Simulator',
    desc: 'What-if championship title math.',
    icon: Calculator,
    link: '/simulator',
  },
  {
    id: 'races',
    title: 'Race weekends',
    desc: 'Results, stints & speed traps.',
    icon: Flag,
    link: '/races',
  },
  {
    id: 'ghost',
    title: 'Ghost race',
    desc: '60fps synchronized circuit replay.',
    icon: Zap,
    link: '/ghost',
  },
  {
    id: 'bingo',
    title: 'Race bingo',
    desc: '5x5 watch-party race card.',
    icon: Grid3X3,
    link: '/bingo',
  },
  {
    id: 'stats',
    title: 'Season stats',
    desc: 'Wins, poles, podiums & points worm.',
    icon: Trophy,
    link: '/stats',
  },
  {
    id: 'guide',
    title: 'Field guide',
    desc: 'How to read F1 telemetry & charts.',
    icon: BookOpen,
    link: '/guide',
  },
];

const topLinks = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/live', label: 'Live Timing' },
  { to: '/races', label: 'Races' },
  { to: '/stats', label: 'Stats' },
  { to: '/compare', label: 'Compare' },
];

const openSearch = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));

function formatShortRaceName(name?: string | null): string {
  return (name || '')
    .split(' - ')[0]
    .replace(/ Grand Prix/i, ' GP')
    .trim();
}

function getDriverInitials(name: string): string {
  const known = resolveDriverCode(name);
  if (known) return known;
  const last = name.trim().split(/\s+/).pop() || name;
  return last.slice(0, 3).toUpperCase();
}

function StartLights() {
  return (
    <div
      className="inline-flex items-center border border-white/10 bg-[#0b0d10] divide-x divide-white/10 rounded-xs shrink-0"
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const delay = LIGHT_FIRST + i * LIGHT_STEP;
        return (
          <div key={i} className="px-1.5 py-1 sm:px-2 sm:py-1.5 flex flex-col gap-1">
            {[0, 1].map((lamp) => (
              <span
                key={lamp}
                className="relative block h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full bg-neutral-950 border border-white/10"
              >
                <span
                  className="start-light absolute inset-0 rounded-full bg-red-600"
                  style={{
                    animationDelay: `${delay}s`,
                    animationDuration: `${LIGHTS_OUT - delay}s`,
                  }}
                />
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

interface NextRacePanelProps {
  seasonYear: number;
  nextRace: ResolvedNextRace | null;
  fallbackCircuitRace: RaceSummary | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

function NextRacePanel({
  seasonYear,
  nextRace,
  fallbackCircuitRace,
  isLoading,
  isError,
  onRetry,
}: NextRacePanelProps) {
  const [circuitMode, setCircuitMode] = useState<CircuitVectorMode>('Turns');

  const circuitSource = nextRace || fallbackCircuitRace;
  const circuitLookup = useMemo(
    () =>
      circuitSource
        ? {
            round: circuitSource.round,
            name: circuitSource.name,
            location: circuitSource.location,
          }
        : null,
    [circuitSource],
  );
  const circuitSpec = useMemo(() => resolveCircuitSpec(circuitLookup), [circuitLookup]);

  if (isLoading) {
    return (
      <div
        className="rounded-xs bg-[#0b0d10] border border-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] xl:grid-cols-[minmax(0,1fr)_265px]"
        role="status"
        aria-label="Loading next race schedule"
      >
        <div className="p-5 flex flex-col justify-between gap-4 min-h-[200px]">
          <div className="space-y-2.5">
            <div className="h-3.5 w-32 rounded-xs pit-shimmer" />
            <div className="h-6 w-56 rounded-xs pit-shimmer" />
          </div>
          <div className="grid grid-cols-4 border border-white/10 divide-x divide-white/10 bg-neutral-950">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="h-14 pit-shimmer" />
            ))}
          </div>
        </div>
        <div className="bg-[#08090b] border-t md:border-t-0 md:border-l border-white/10 p-4 flex items-center justify-center min-h-[180px]">
          <div className="h-36 w-full pit-shimmer rounded-xs" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xs bg-[#0b0d10] border border-white/10 border-l-2 border-l-red-600 p-5 flex flex-col justify-between min-h-[168px]">
        <div>
          <p className="pit-kicker">Next Session</p>
          <p className="mt-1.5 text-sm text-neutral-300">Schedule unavailable right now.</p>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xs border border-white/10 bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-chalk hover:bg-neutral-800 transition-colors"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
          <Link
            to="/races"
            className="text-xs font-bold uppercase tracking-wider text-red-400 hover:text-red-300"
          >
            View calendar
          </Link>
        </div>
      </div>
    );
  }

  if (!nextRace) {
    return (
      <div className="rounded-xs bg-[#0b0d10] border border-white/10 overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="p-5 flex flex-col justify-between min-h-[168px]">
          <div>
            <p className="pit-kicker">Season Complete</p>
            <p className="mt-1.5 text-sm text-neutral-300">
              Explore full race results and telemetry in the season archive.
            </p>
          </div>
          <Link
            to="/races"
            className="mt-4 inline-flex min-h-9 w-fit items-center gap-1.5 rounded-xs border border-white/10 bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-chalk hover:bg-neutral-800 transition-colors"
          >
            Browse Season Calendar
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        </div>
        {circuitLookup && (
          <div className="bg-[#08090b] border-t md:border-t-0 md:border-l border-white/10 p-3 flex items-center justify-center min-h-[168px]">
            <Suspense fallback={<div className="h-32 w-full pit-shimmer rounded-xs" />}>
              <CircuitVectorView
                circuitLookup={circuitLookup}
                mode="Tracking"
                interactiveCorners={false}
                showCornerFunFact={false}
                className="max-h-[150px]"
              />
            </Suspense>
          </div>
        )}
      </div>
    );
  }

  const raceName = (nextRace.name || '').split(' - ')[0];
  const isLive = nextRace.phase === 'live';
  const isRaceDay = nextRace.phase === 'race_day';
  const phaseLabel = isLive ? 'Live Now' : isRaceDay ? 'Race Day' : 'Next Race';
  const borderAccent = isLive
    ? 'border-l-emerald-500'
    : isRaceDay
      ? 'border-l-amber-400'
      : 'border-l-red-600';
  const weekendHref = nextRace.round ? `/race/${seasonYear}/${nextRace.round}` : '/races';

  return (
    <section
      aria-label="Next race"
      className={`hero-rise rounded-xs bg-[#0b0d10] border border-white/10 border-l-2 ${borderAccent} overflow-hidden`}
      style={{ animationDelay: '0.25s' }}
      aria-live="polite"
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] xl:grid-cols-[minmax(0,1fr)_265px]">
        <div className="p-5 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-400 tabular-nums truncate">
                {nextRace.round ? `Round ${String(nextRace.round).padStart(2, '0')}` : 'Upcoming Session'}
                {nextRace.location ? ` · ${nextRace.location}` : ''}
              </span>
              <Link
                to={weekendHref}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(weekendHref)}
                onClick={() => applyNavigationDirection('/', weekendHref)}
                className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300 hover:text-red-400 transition-colors"
              >
                Weekend Hub
                <ChevronRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <p className="text-lg sm:text-xl font-black italic uppercase tracking-tight text-white">
              <span>
                {phaseLabel}: {raceName}
              </span>
            </p>
          </div>

          <div className="mt-4">
            {isLive ? (
              <span className="inline-flex items-center gap-2 rounded-xs bg-emerald-950/60 border border-emerald-500/40 px-3.5 py-2 text-lg font-black italic text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                Race is live
              </span>
            ) : (
              <>
                {isRaceDay && (
                  <span className="mb-3 inline-flex items-center gap-1.5 rounded-xs bg-amber-950/50 border border-amber-400/35 px-2.5 py-1 text-xs font-bold text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
                    Today: race starts soon
                  </span>
                )}
                <CountdownTimer targetDate={countdownTarget(nextRace.date) ?? new Date()} />
              </>
            )}
          </div>

          {circuitSpec.turns > 0 && (
            <dl className="mt-4 pt-3 border-t border-white/10 grid grid-cols-3 gap-3 text-xs">
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                  Length
                </dt>
                <dd className="font-mono font-bold text-neutral-200 tabular-nums mt-0.5">
                  {circuitSpec.length}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                  Laps
                </dt>
                <dd className="font-mono font-bold text-neutral-200 tabular-nums mt-0.5">
                  {circuitSpec.laps}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                  Turns
                </dt>
                <dd className="font-mono font-bold text-neutral-200 tabular-nums mt-0.5">
                  {circuitSpec.turns}
                </dd>
              </div>
            </dl>
          )}
        </div>

        <div className="bg-[#08090b] border-t md:border-t-0 md:border-l border-white/10 flex flex-col min-h-[195px] md:min-h-[225px]">
          <div className="px-3 py-2 border-b border-white/[0.07] flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-neutral-400 truncate">
              {circuitSpec.circuitName}
            </span>
            <div className="inline-flex border border-white/10 rounded-xs overflow-hidden shrink-0">
              {(['Turns', 'Sectors'] as const).map((modeOption) => (
                <button
                  key={modeOption}
                  type="button"
                  onClick={() => setCircuitMode(modeOption)}
                  aria-pressed={circuitMode === modeOption}
                  className={`px-1.5 py-0.5 text-[9px] font-mono font-black uppercase tracking-wider transition-colors ${
                    circuitMode === modeOption
                      ? 'bg-white text-black'
                      : 'bg-neutral-950 text-neutral-400 hover:text-white'
                  }`}
                >
                  {modeOption}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 p-2 flex items-center justify-center">
            {circuitLookup ? (
              <Suspense fallback={<div className="h-36 w-full pit-shimmer rounded-xs" />}>
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode={circuitMode}
                  interactiveCorners={false}
                  showCornerFunFact={false}
                  badgeRadiusScale={0.85}
                  className="max-h-[175px]"
                />
              </Suspense>
            ) : (
              <span className="text-xs font-mono text-neutral-500">Circuit preview unavailable</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

interface ChampionshipTowerProps {
  seasonYear: number;
  drivers: DashboardDriverStanding[];
  teams: DashboardTeamStanding[];
  races: RaceSummary[];
  latestCompleted: RaceSummary | null;
  isLoading: boolean;
}

function ChampionshipTower({
  seasonYear,
  drivers,
  teams,
  races,
  latestCompleted,
  isLoading,
}: ChampionshipTowerProps) {
  const [tab, setTab] = useState<'drivers' | 'teams'>('drivers');

  const topDrivers = drivers.slice(0, 8);
  const topTeams = teams.slice(0, 8);
  const showCalendarFallback = !isLoading && topDrivers.length === 0 && topTeams.length === 0;
  const driverLeaderPts = topDrivers.length > 0 ? toNumber(topDrivers[0].points, 0) : 0;
  const teamLeaderPts = topTeams.length > 0 ? toNumber(topTeams[0].points, 0) : 0;

  return (
    <section
      aria-label="Championship standings"
      className="bg-[#0b0d10] border border-white/10 rounded-xs flex flex-col h-full overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-white/10 bg-[#101318] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy size={14} className="text-red-500 shrink-0" aria-hidden="true" />
          <h2 className="text-[11px] font-mono font-black uppercase tracking-[0.18em] text-white truncate">
            {showCalendarFallback ? `${seasonYear} Schedule` : `${seasonYear} Standings`}
          </h2>
        </div>

        {!showCalendarFallback && (
          <div className="inline-flex border border-white/10 bg-[#08090b] rounded-xs overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setTab('drivers')}
              aria-pressed={tab === 'drivers'}
              className={`px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider transition-colors ${
                tab === 'drivers'
                  ? 'bg-red-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Drivers
            </button>
            <button
              type="button"
              onClick={() => setTab('teams')}
              aria-pressed={tab === 'teams'}
              className={`px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider transition-colors ${
                tab === 'teams'
                  ? 'bg-red-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Constructors
            </button>
          </div>
        )}
      </div>

      <div className="px-4 py-1.5 border-b border-white/[0.08] bg-[#08090b] grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-500">
        <span className="text-center">{showCalendarFallback ? 'RND' : 'POS'}</span>
        <span>{showCalendarFallback ? 'GRAND PRIX' : tab === 'drivers' ? 'DRIVER' : 'CONSTRUCTOR'}</span>
        <span>{showCalendarFallback ? 'STATUS' : 'PTS / GAP'}</span>
      </div>

      <div className="flex-1 divide-y divide-white/[0.06]">
        {isLoading ? (
          Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="grid grid-cols-[26px_minmax(0,1fr)_84px] items-center gap-3 px-4 py-3"
            >
              <div className="h-3.5 w-4 mx-auto pit-shimmer rounded-xs" />
              <div className="h-3.5 w-40 pit-shimmer rounded-xs" />
              <div className="h-3.5 w-16 ml-auto pit-shimmer rounded-xs" />
            </div>
          ))
        ) : showCalendarFallback ? (
          races.slice(0, 6).map((race) => {
            const href = `/race/${seasonYear}/${race.round}`;
            const hasWinner = Boolean(race.winner && race.winner !== 'Data not available');
            return (
              <Link
                key={`${race.round}-${race.name}`}
                to={href}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(href)}
                onClick={() => applyNavigationDirection('/', href)}
                className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-white/[0.04] transition-colors"
              >
                <span className="text-center text-xs font-mono font-black tabular-nums text-neutral-400">
                  R{String(race.round).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {formatShortRaceName(race.name)}
                  </div>
                  <div className="text-[10px] font-mono text-neutral-500 truncate">
                    {race.location || race.date}
                  </div>
                </div>
                <span className="text-[11px] font-mono font-bold text-neutral-300 tabular-nums">
                  {hasWinner ? race.winner : race.status || 'Scheduled'}
                </span>
              </Link>
            );
          })
        ) : tab === 'drivers' ? (
          topDrivers.map((d, idx) => {
            const pos = d.position ?? idx + 1;
            const slug = driverSlug(d.name);
            const href = slug ? `/driver/${slug}` : null;
            const teamColor = getDriverColor(d.name, d.team);
            const code = getDriverInitials(d.name);
            const pts = toNumber(d.points, 0);
            const gap = Math.max(0, driverLeaderPts - pts);
            const rowClass = `grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors ${
              pos === 1
                ? 'bg-white/[0.05]'
                : pos <= 3
                  ? 'bg-white/[0.02]'
                  : ''
            } ${href ? 'hover:bg-white/[0.06]' : ''}`;

            const content = (
              <>
                <span
                  className={`text-center text-xs font-mono font-black tabular-nums ${
                    pos === 1 ? 'text-red-400' : 'text-neutral-400'
                  }`}
                >
                  {pos}
                </span>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-5 w-[3px] shrink-0"
                    style={{ backgroundColor: teamColor }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-mono font-black tracking-wide text-white shrink-0">
                    {code}
                  </span>
                  <span className="text-xs font-semibold text-neutral-200 truncate">
                    {d.name}
                  </span>
                  <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-[0.08em] text-neutral-500 truncate">
                    {d.team}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums font-mono">
                  <span className="text-xs font-black text-white">
                    {formatPoints(d.points)}
                  </span>
                  <span
                    className={`w-14 text-right text-[11px] font-bold ${
                      pos === 1 ? 'text-red-400' : 'text-neutral-400'
                    }`}
                  >
                    {pos === 1 ? 'LEADER' : `-${formatPoints(gap)}`}
                  </span>
                </div>
              </>
            );

            return href ? (
              <Link
                key={d.name}
                to={href}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(href)}
                onClick={() => applyNavigationDirection('/', href)}
                className={rowClass}
              >
                {content}
              </Link>
            ) : (
              <div key={d.name} className={rowClass}>
                {content}
              </div>
            );
          })
        ) : (
          topTeams.map((t, idx) => {
            const pos = t.position ?? idx + 1;
            const slug = teamSlug(t.name);
            const href = slug ? `/team/${slug}` : null;
            const teamColor = getTeamColor(t.name);
            const logo = getTeamLogo(t.name);
            const logoTone = getTeamLogoToneClass(t.name);
            const pts = toNumber(t.points, 0);
            const gap = Math.max(0, teamLeaderPts - pts);
            const rowClass = `grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors ${
              pos === 1
                ? 'bg-white/[0.05]'
                : pos <= 3
                  ? 'bg-white/[0.02]'
                  : ''
            } ${href ? 'hover:bg-white/[0.06]' : ''}`;

            const content = (
              <>
                <span
                  className={`text-center text-xs font-mono font-black tabular-nums ${
                    pos === 1 ? 'text-red-400' : 'text-neutral-400'
                  }`}
                >
                  {pos}
                </span>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-5 w-[3px] shrink-0"
                    style={{ backgroundColor: teamColor }}
                    aria-hidden="true"
                  />
                  {logo && (
                    <img
                      src={logo}
                      alt=""
                      width={16}
                      height={16}
                      className={`h-4 w-4 object-contain shrink-0 ${logoTone}`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-xs font-bold text-white truncate">{t.name}</span>
                  {typeof t.wins === 'number' && t.wins > 0 && (
                    <span className="text-[10px] font-mono font-bold text-neutral-400 tabular-nums shrink-0">
                      {t.wins}W
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums font-mono">
                  <span className="text-xs font-black text-white">
                    {formatPoints(t.points)}
                  </span>
                  <span
                    className={`w-14 text-right text-[11px] font-bold ${
                      pos === 1 ? 'text-red-400' : 'text-neutral-400'
                    }`}
                  >
                    {pos === 1 ? 'LEADER' : `-${formatPoints(gap)}`}
                  </span>
                </div>
              </>
            );

            return href ? (
              <Link
                key={t.name}
                to={href}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(href)}
                onClick={() => applyNavigationDirection('/', href)}
                className={rowClass}
              >
                {content}
              </Link>
            ) : (
              <div key={t.name} className={rowClass}>
                {content}
              </div>
            );
          })
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-white/10 bg-[#08090b] flex items-center justify-between gap-3 text-[11px]">
        {latestCompleted ? (
          <Link
            to={`/race/${seasonYear}/${latestCompleted.round}`}
            viewTransition
            onMouseEnter={() => preloadRouteChunk(`/race/${seasonYear}/${latestCompleted.round}`)}
            onClick={() => applyNavigationDirection('/', `/race/${seasonYear}/${latestCompleted.round}`)}
            className="font-mono text-neutral-400 hover:text-white truncate transition-colors"
          >
            LAST: {formatShortRaceName(latestCompleted.name)}
            {latestCompleted.winner ? ` · ${latestCompleted.winner}` : ''}
          </Link>
        ) : (
          <span className="font-mono text-neutral-500 uppercase tracking-wider">
            {seasonYear} Championship
          </span>
        )}
        <Link
          to="/stats"
          viewTransition
          onMouseEnter={() => preloadRouteChunk('/stats')}
          onClick={() => applyNavigationDirection('/', '/stats')}
          className="shrink-0 inline-flex items-center gap-0.5 font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors"
        >
          Full Standings
          <ChevronRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

interface SeasonSnapshotStripProps {
  seasonYear: number;
  latestCompleted: RaceSummary | null;
  driverLeader: DashboardDriverStanding | null;
  teamLeader: DashboardTeamStanding | null;
  completedCount: number;
  totalRaces: number;
}

function SeasonSnapshotStrip({
  seasonYear,
  latestCompleted,
  driverLeader,
  teamLeader,
  completedCount,
  totalRaces,
}: SeasonSnapshotStripProps) {
  const progressPct = totalRaces > 0 ? Math.min(100, Math.round((completedCount / totalRaces) * 100)) : 0;
  const driverHref = driverLeader && driverSlug(driverLeader.name) ? `/driver/${driverSlug(driverLeader.name)}` : '/stats';
  const teamHref = teamLeader && teamSlug(teamLeader.name) ? `/team/${teamSlug(teamLeader.name)}` : '/stats';
  const lastRaceHref = latestCompleted ? `/race/${seasonYear}/${latestCompleted.round}` : '/races';

  return (
    <section aria-label="Season snapshot" className="mx-auto max-w-[1480px] px-5 sm:px-8 pb-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-white/10 bg-[#0b0d10] divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-xs">
        <Link
          to={lastRaceHref}
          viewTransition
          onMouseEnter={() => preloadRouteChunk(lastRaceHref)}
          onClick={() => applyNavigationDirection('/', lastRaceHref)}
          className="px-4 py-3.5 hover:bg-[#101318] transition-colors flex flex-col justify-between gap-1 min-w-0"
        >
          <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-500">
            Last Race Winner
          </span>
          <span className="text-sm font-black italic uppercase tracking-tight text-white truncate">
            {latestCompleted?.winner || (latestCompleted ? formatShortRaceName(latestCompleted.name) : `${totalRaces} Rounds Scheduled`)}
          </span>
          <span className="text-[11px] font-mono text-neutral-400 truncate tabular-nums">
            {latestCompleted
              ? `R${String(latestCompleted.round).padStart(2, '0')} · ${formatShortRaceName(latestCompleted.name)}`
              : `${seasonYear} FIA Calendar`}
          </span>
        </Link>

        <Link
          to={driverHref}
          viewTransition
          onMouseEnter={() => preloadRouteChunk(driverHref)}
          onClick={() => applyNavigationDirection('/', driverHref)}
          className="px-4 py-3.5 hover:bg-[#101318] transition-colors flex flex-col justify-between gap-1 min-w-0"
        >
          <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-500">
            Drivers Leader
          </span>
          {driverLeader ? (
            <>
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="h-3.5 w-[3px] shrink-0"
                  style={{ backgroundColor: getDriverColor(driverLeader.name, driverLeader.team) }}
                  aria-hidden="true"
                />
                <span className="text-sm font-black italic uppercase tracking-tight text-white truncate">
                  {driverLeader.name}
                </span>
              </span>
              <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
                {formatPoints(driverLeader.points)} PTS
                {typeof driverLeader.wins === 'number' ? ` · ${driverLeader.wins}W` : ''}
              </span>
            </>
          ) : (
            <span className="text-sm font-bold text-neutral-400">Awaiting classification</span>
          )}
        </Link>

        <Link
          to={teamHref}
          viewTransition
          onMouseEnter={() => preloadRouteChunk(teamHref)}
          onClick={() => applyNavigationDirection('/', teamHref)}
          className="px-4 py-3.5 hover:bg-[#101318] transition-colors flex flex-col justify-between gap-1 min-w-0"
        >
          <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-500">
            Constructors Leader
          </span>
          {teamLeader ? (
            <>
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="h-3.5 w-[3px] shrink-0"
                  style={{ backgroundColor: getTeamColor(teamLeader.name) }}
                  aria-hidden="true"
                />
                <span className="text-sm font-black italic uppercase tracking-tight text-white truncate">
                  {teamLeader.name}
                </span>
              </span>
              <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
                {formatPoints(teamLeader.points)} PTS
                {typeof teamLeader.wins === 'number' ? ` · ${teamLeader.wins}W` : ''}
              </span>
            </>
          ) : (
            <span className="text-sm font-bold text-neutral-400">Awaiting classification</span>
          )}
        </Link>

        <div className="px-4 py-3.5 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-500">
              Season Progress
            </span>
            <span className="text-[10px] font-mono font-bold text-neutral-400 tabular-nums">
              {progressPct}%
            </span>
          </div>
          <span className="text-sm font-black italic uppercase tracking-tight text-white tabular-nums">
            {completedCount} / {totalRaces} Rounds
          </span>
          <div className="h-1.5 w-full bg-white/10 rounded-none overflow-hidden">
            <div
              className="h-full bg-red-600 transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function LandingPage() {
  useDocumentTitle();
  const [isMac, setIsMac] = useState(false);
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    setIsMac(typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform));
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['landing-dashboard', currentYear],
    queryFn: ({ signal }) => fetchDashboardData(currentYear, signal),
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const seasonYear = data?.year || currentYear;
  const races = useMemo(() => data?.race_analytics ?? [], [data?.race_analytics]);
  const driverStandings = data?.driver_standings ?? [];
  const teamStandings = data?.team_standings ?? [];

  const nextRace = data
    ? resolveNextRaceFromSources(data.race_analytics, data.next_race_event)
    : null;

  const { completedCount, latestCompleted } = useMemo(() => {
    const finished = races
      .filter((r) => {
        const hasWinner = Boolean(r.winner && r.winner !== 'Data not available');
        const isDoneStatus = /completed|finished/i.test(r.status || '');
        const isActiveStatus = /upcoming|ongoing/i.test(r.status || '');
        return isDoneStatus || (hasWinner && !isActiveStatus);
      })
      .sort((a, b) => toNumber(b.round, 0) - toNumber(a.round, 0));

    return {
      completedCount: finished.length,
      latestCompleted: finished[0] ?? null,
    };
  }, [races]);

  const totalRaces = toNumber(data?.total_races, 0) || races.length;
  const hasSnapshotData =
    !isLoading &&
    (Boolean(latestCompleted) ||
      driverStandings.length > 0 ||
      teamStandings.length > 0 ||
      races.length > 0);

  return (
    <div className="min-h-screen bg-tarmac text-chalk overflow-x-hidden">
      <header className="hidden lg:block border-b border-white/10 bg-[#0b0d10]">
        <div className="mx-auto flex h-14 max-w-[1480px] items-center justify-between px-8">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/"
              className="flex items-center gap-2 rounded-xs shrink-0"
              aria-label="Analyziz home"
              translate="no"
            >
              <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-red-600" />
              <span className="text-lg font-black italic uppercase tracking-tight leading-none">
                Analyziz
              </span>
            </Link>
            <span className="h-4 w-px bg-white/15 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-400 tabular-nums truncate">
              {seasonYear} F1
              {totalRaces > 0
                ? ` · R${String(completedCount).padStart(2, '0')}/${String(totalRaces).padStart(2, '0')}`
                : ''}
            </span>
          </div>

          <nav aria-label="Main" className="flex items-center gap-1">
            {topLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(l.to)}
                onFocus={() => preloadRouteChunk(l.to)}
                onClick={() => applyNavigationDirection('/', l.to)}
                className="inline-flex h-8 items-center rounded-xs px-3 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-white hover:bg-white/[0.06] transition-colors duration-150"
              >
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={openSearch}
              className="ml-2 inline-flex h-8 items-center gap-2 rounded-xs border border-white/10 bg-neutral-950 px-2.5 text-xs font-semibold text-neutral-300 hover:text-white hover:border-white/25 transition-colors duration-150"
            >
              <Search size={13} className="text-red-500" aria-hidden="true" />
              Search
              <kbd className="rounded-xs border border-white/10 bg-[#0b0d10] px-1 py-0.5 text-[10px] font-mono text-neutral-300">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1480px] px-5 sm:px-8 pt-6 pb-8 lg:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between gap-5 min-w-0">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <StartLights />
                <span className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-400 tabular-nums">
                  {latestCompleted
                    ? `AFTER R${String(latestCompleted.round).padStart(2, '0')} · ${formatShortRaceName(latestCompleted.name).toUpperCase()}`
                    : `${seasonYear} FORMULA 1 SEASON`}
                </span>
              </div>

              <h1
                className="hero-rise mt-4 max-w-3xl text-4xl font-black italic uppercase leading-[0.94] tracking-tight text-white sm:text-5xl xl:text-[60px]"
                style={{ animationDelay: '0.08s' }}
              >
                Read the race like the <span className="text-red-600">pit wall</span> does.
              </h1>

              <p
                className="hero-rise mt-3 max-w-xl text-sm sm:text-[15px] leading-relaxed text-neutral-300"
                style={{ animationDelay: '0.16s' }}
              >
                Live timing tower, lap-by-lap telemetry traces, tyre strategy, and championship math
                for every Grand Prix weekend.
              </p>

              <div
                className="hero-rise mt-5 flex flex-wrap items-center gap-2.5"
                style={{ animationDelay: '0.22s' }}
              >
                <Link
                  to="/dashboard"
                  viewTransition
                  onMouseEnter={() => preloadRouteChunk('/dashboard')}
                  onFocus={() => preloadRouteChunk('/dashboard')}
                  onClick={() => applyNavigationDirection('/', '/dashboard')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xs bg-red-600 px-5 text-xs sm:text-sm font-black uppercase tracking-wider text-white hover:bg-red-500 active:bg-red-700 transition-colors duration-150"
                >
                  <LayoutDashboard size={16} aria-hidden="true" />
                  Open Dashboard
                </Link>
                <Link
                  to="/live"
                  viewTransition
                  onMouseEnter={() => preloadRouteChunk('/live')}
                  onFocus={() => preloadRouteChunk('/live')}
                  onClick={() => applyNavigationDirection('/', '/live')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xs border border-white/15 bg-[#0b0d10] px-4 text-xs sm:text-sm font-bold uppercase tracking-wider text-white hover:border-white/30 hover:bg-[#13161b] transition-colors duration-150"
                >
                  <Radio size={15} className="text-red-500" aria-hidden="true" />
                  Live Timing
                </Link>
                <button
                  type="button"
                  onClick={openSearch}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xs border border-white/10 bg-transparent px-4 text-xs sm:text-sm font-bold text-neutral-300 hover:border-white/25 hover:bg-[#0b0d10] hover:text-white transition-colors duration-150"
                >
                  <Search size={15} className="text-neutral-400" aria-hidden="true" />
                  Search
                  <kbd className="ml-0.5 rounded-xs border border-white/10 bg-[#0b0d10] px-1.5 py-0.5 text-[11px] font-mono font-semibold text-neutral-300">
                    {isMac ? '⌘K' : 'Ctrl K'}
                  </kbd>
                </button>
              </div>
            </div>

            <NextRacePanel
              seasonYear={seasonYear}
              nextRace={nextRace}
              fallbackCircuitRace={latestCompleted}
              isLoading={isLoading}
              isError={isError}
              onRetry={() => {
                void refetch();
              }}
            />
          </div>

          <div className="lg:col-span-5 flex flex-col min-w-0">
            <ChampionshipTower
              seasonYear={seasonYear}
              drivers={driverStandings}
              teams={teamStandings}
              races={races}
              latestCompleted={latestCompleted}
              isLoading={isLoading}
            />
          </div>
        </div>
      </main>

      {hasSnapshotData && (
        <SeasonSnapshotStrip
          seasonYear={seasonYear}
          latestCompleted={latestCompleted}
          driverLeader={driverStandings[0] ?? null}
          teamLeader={teamStandings[0] ?? null}
          completedCount={completedCount}
          totalRaces={totalRaces}
        />
      )}

      <section
        className="mx-auto max-w-[1480px] px-5 sm:px-8 pb-14"
        aria-labelledby="tools-heading"
      >
        <div className="flex items-center justify-between gap-4 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="h-4 w-1.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
            <h2
              id="tools-heading"
              className="text-lg sm:text-xl font-black italic uppercase tracking-tight text-white"
            >
              Explore Analyziz
            </h2>
          </div>
          <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-neutral-500 tabular-nums">
            {tools.length} modules
          </span>
        </div>

        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-white/10 border border-white/10 rounded-xs">
          {tools.map(({ id, title, desc, icon: Icon, link }) => (
            <li key={id} className="bg-[#0b0d10]">
              <Link
                to={link}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(link)}
                onFocus={() => preloadRouteChunk(link)}
                onClick={() => applyNavigationDirection('/', link)}
                className="group flex h-full flex-col justify-between gap-3 bg-[#0b0d10] hover:bg-[#13161b] px-4 py-3.5 transition-colors duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-600"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Icon
                      size={16}
                      className="text-neutral-400 group-hover:text-red-500 transition-colors shrink-0"
                      aria-hidden="true"
                    />
                    <ChevronRight
                      size={14}
                      className="text-neutral-600 group-hover:text-red-500 transition-colors shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <span className="mt-2.5 block text-sm font-black italic uppercase tracking-tight text-chalk group-hover:text-white transition-colors">
                    {title}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-neutral-400">
                    {desc}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <footer className="border-t border-white/10 bg-[#0b0d10]">
        <div className="mx-auto flex max-w-[1480px] flex-col items-start justify-between gap-4 px-5 py-6 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2" translate="no">
            <span aria-hidden="true" className="h-4 w-1.5 -skew-x-12 bg-red-600" />
            <span className="text-base font-black italic uppercase tracking-tight">Analyziz</span>
          </div>
          <p className="text-xs text-neutral-400">
            Data from FastF1 &amp; OpenF1 · Unofficial fan project, not associated with Formula 1 companies.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
