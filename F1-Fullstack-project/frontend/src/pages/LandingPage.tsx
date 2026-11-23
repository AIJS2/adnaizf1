import { fetchDashboardData } from '../services/api';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import CountdownTimer from '../components/ui/CountdownTimer';
import {
  resolveNextRaceFromSources,
  countdownTarget,
  type ResolvedNextRace,
} from '../utils/nextRace';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  Activity,
  Users,
  Calculator,
  Trophy,
  Flag,
  BookOpen,
  Search,
  ChevronRight,
  LayoutDashboard,
  Radio,
  Grid3X3,
  Zap,
  RefreshCw,
} from 'lucide-react';

const LIGHT_FIRST = 0.35;
const LIGHT_STEP = 0.32;
const LIGHTS_OUT = LIGHT_FIRST + LIGHT_STEP * 4 + 0.7;

const tools = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    desc: 'Standings, the race calendar and how the season is unfolding.',
    icon: LayoutDashboard,
    link: '/dashboard',
  },
  {
    id: 'live',
    title: 'Live timing',
    desc: 'Follow every car live on track, with gaps, intervals, sectors and tyre age.',
    icon: Radio,
    link: '/live',
  },
  {
    id: 'telemetry',
    title: 'Telemetry',
    desc: 'Overlay speed, throttle, brake and gear traces, and see who gains where on the lap.',
    icon: Activity,
    link: '/races',
  },
  {
    id: 'compare',
    title: 'Head-to-head',
    desc: 'Put any two drivers side by side and export the comparison as an image.',
    icon: Users,
    link: '/compare',
  },
  {
    id: 'simulator',
    title: 'Championship simulator',
    desc: 'Set the podium for upcoming rounds and watch the title fight recalculate.',
    icon: Calculator,
    link: '/simulator',
  },
  {
    id: 'races',
    title: 'Race weekends',
    desc: 'Results, tyre strategy, speed traps and race control for every round.',
    icon: Flag,
    link: '/races',
  },
  {
    id: 'ghost',
    title: 'Ghost race',
    desc: 'Replay two cars head-to-head around the circuit lap trace in real time.',
    icon: Zap,
    link: '/ghost',
  },
  {
    id: 'bingo',
    title: 'Race bingo',
    desc: 'Track race-day flashpoints on a 5x5 card with your group.',
    icon: Grid3X3,
    link: '/bingo',
  },
  {
    id: 'stats',
    title: 'Season stats',
    desc: 'Wins, poles, podiums and points for every driver and constructor.',
    icon: Trophy,
    link: '/stats',
  },
  {
    id: 'guide',
    title: 'How to read the charts',
    desc: 'What lap charts, gap charts and sector deltas are telling you.',
    icon: BookOpen,
    link: '/guide',
  },
];

const topLinks = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/races', label: 'Races' },
  { to: '/stats', label: 'Stats' },
  { to: '/compare', label: 'Compare' },
  { to: '/live', label: 'Live Timing' },
];

const openSearch = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));

function StartLights() {
  return (
    <div
      className="inline-flex items-center border border-white/10 bg-[#0b0d10] divide-x divide-white/10 rounded-xs"
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const delay = LIGHT_FIRST + i * LIGHT_STEP;
        return (
          <div key={i} className="px-2 py-1.5 sm:px-2.5 sm:py-2 flex flex-col gap-1.5">
            {[0, 1].map((lamp) => (
              <span
                key={lamp}
                className="relative block h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-full bg-neutral-950 border border-white/10"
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
  nextRace: ResolvedNextRace | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

function NextRacePanel({ nextRace, isLoading, isError, onRetry }: NextRacePanelProps) {
  if (isLoading) {
    return (
      <div
        className="min-h-[168px] rounded-xs bg-[#0b0d10] border border-white/10 p-5 sm:p-6 flex flex-col justify-between"
        role="status"
        aria-label="Loading next race schedule"
      >
        <div className="h-4 w-44 rounded-xs pit-shimmer" />
        <div className="mt-4 grid grid-cols-4 border border-white/10 divide-x divide-white/10 bg-neutral-950">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="h-14 pit-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-[168px] rounded-xs bg-[#0b0d10] border border-white/10 p-5 sm:p-6 flex flex-col justify-between">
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
          <Link to="/races" className="text-xs font-bold uppercase tracking-wider text-red-400 hover:text-red-300">
            View calendar
          </Link>
        </div>
      </div>
    );
  }

  if (!nextRace) {
    return (
      <div className="min-h-[168px] rounded-xs bg-[#0b0d10] border border-white/10 p-5 sm:p-6 flex flex-col justify-between">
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

  return (
    <section
      aria-label="Next race"
      className={`hero-rise min-h-[168px] rounded-xs bg-[#0b0d10] border border-white/10 border-l-2 ${borderAccent} p-5 sm:p-6`}
      style={{ animationDelay: '0.35s' }}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-neutral-400 tabular-nums">
          {nextRace.round ? `Round ${String(nextRace.round).padStart(2, '0')}` : 'Upcoming Session'}
        </span>
      </div>

      <p className="text-base sm:text-lg font-black italic uppercase tracking-tight text-white">
        <span>
          {phaseLabel}: {raceName}
        </span>
      </p>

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

  const nextRace = data
    ? resolveNextRaceFromSources(data.race_analytics, data.next_race_event)
    : null;

  return (
    <div className="relative min-h-screen bg-tarmac text-chalk overflow-x-hidden">
      <header className="relative z-20 hidden lg:block border-b border-white/10 bg-[#0b0d10]">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xs"
            aria-label="Analyziz home"
            translate="no"
          >
            <span aria-hidden="true" className="h-6 w-2 -skew-x-12 bg-red-600" />
            <span className="text-xl font-black italic uppercase tracking-tight leading-none">
              Analyziz
            </span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            {topLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(l.to)}
                onFocus={() => preloadRouteChunk(l.to)}
                onClick={() => applyNavigationDirection('/', l.to)}
                className="inline-flex min-h-10 items-center rounded-xs px-3.5 py-2 text-sm font-semibold text-neutral-300 hover:text-chalk hover:bg-white/[0.05] transition-colors duration-150"
              >
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={openSearch}
              className="ml-3 inline-flex min-h-10 items-center gap-2 rounded-xs border border-white/10 bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-neutral-300 hover:text-chalk hover:border-white/25 transition-colors duration-150"
            >
              <Search size={15} className="text-red-500" aria-hidden="true" />
              Search
              <kbd className="ml-1 rounded-xs border border-white/10 bg-[#0b0d10] px-1.5 py-0.5 text-[10px] font-mono text-neutral-300">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </button>
          </nav>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-10 sm:px-8 sm:pt-14 sm:pb-14 border-b border-white/10 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-end xl:pt-18">
        <div className="min-w-0">
          <StartLights />

          <h1
            className="hero-rise mt-8 max-w-4xl text-5xl font-black italic uppercase leading-[0.94] tracking-tight sm:text-7xl xl:text-8xl"
            style={{ animationDelay: '0.1s' }}
          >
            Read the race like the <span className="text-red-500">pit wall</span> does.
          </h1>

          <p
            className="hero-rise mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-neutral-300"
            style={{ animationDelay: '0.2s' }}
          >
            Lap-by-lap telemetry traces, live timing tower, head-to-head driver comparisons, and a
            mathematical championship simulator for every Grand Prix of the season.
          </p>

          <div
            className="hero-rise mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
            style={{ animationDelay: '0.3s' }}
          >
            <Link
              to="/dashboard"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/dashboard')}
              onFocus={() => preloadRouteChunk('/dashboard')}
              onClick={() => applyNavigationDirection('/', '/dashboard')}
              className="inline-flex h-12 items-center justify-center gap-2.5 rounded-xs bg-red-600 px-6 text-sm font-black uppercase tracking-wider text-white hover:bg-red-500 active:bg-red-700 transition-colors duration-150"
            >
              <LayoutDashboard size={17} aria-hidden="true" />
              Open Dashboard
            </Link>
            <Link
              to="/live"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/live')}
              onFocus={() => preloadRouteChunk('/live')}
              onClick={() => applyNavigationDirection('/', '/live')}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xs border border-white/15 bg-[#0b0d10] px-5 text-sm font-bold text-chalk hover:border-white/30 hover:bg-[#13161b] transition-colors duration-150"
            >
              <Radio size={16} className="text-red-500" aria-hidden="true" />
              Live Timing Tower
            </Link>
            <button
              type="button"
              onClick={openSearch}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xs border border-white/10 bg-transparent px-5 text-sm font-bold text-neutral-300 hover:border-white/25 hover:bg-[#0b0d10] hover:text-white transition-colors duration-150"
            >
              <Search size={16} className="text-neutral-400" aria-hidden="true" />
              Search Drivers
              <kbd className="ml-1 rounded-xs border border-white/10 bg-[#0b0d10] px-1.5 py-0.5 text-xs font-mono font-semibold text-neutral-300">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </button>
          </div>
        </div>

        <NextRacePanel
          nextRace={nextRace}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => {
            void refetch();
          }}
        />
      </section>

      <section
        className="relative z-10 mx-auto max-w-7xl px-5 pt-12 pb-20 sm:px-8"
        aria-labelledby="tools-heading"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5">
          <div className="flex items-center gap-3">
            <span className="h-5 w-1.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
            <h2
              id="tools-heading"
              className="text-2xl font-black italic uppercase tracking-tight sm:text-3xl"
            >
              Where to start
            </h2>
          </div>
          <p className="max-w-md text-xs sm:text-sm text-neutral-400">
            Direct access to live timing, telemetry traces, standings, and strategy tools.
          </p>
        </div>

        <ul className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-px bg-white/10 border border-white/10 rounded-xs">
          {tools.map(({ id, title, desc, icon: Icon, link }) => (
            <li key={id} className="bg-[#0b0d10]">
              <Link
                to={link}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(link)}
                onFocus={() => preloadRouteChunk(link)}
                onClick={() => applyNavigationDirection('/', link)}
                className="group flex h-full items-start justify-between gap-4 bg-[#0b0d10] hover:bg-[#13161b] px-5 py-4 sm:px-6 sm:py-5 transition-colors duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-600"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Icon
                    size={18}
                    className="mt-0.5 shrink-0 text-neutral-400 group-hover:text-red-500 transition-colors"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <span className="block text-base font-black italic uppercase tracking-tight text-chalk group-hover:text-white transition-colors">
                      {title}
                    </span>
                    <span className="mt-1 block text-xs sm:text-sm leading-relaxed text-neutral-400">
                      {desc}
                    </span>
                  </div>
                </div>
                <ChevronRight
                  size={16}
                  className="mt-1 shrink-0 text-neutral-600 group-hover:text-red-500 transition-colors"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <footer className="relative z-10 border-t border-white/10 bg-[#0b0d10]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-5 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2.5" translate="no">
            <span aria-hidden="true" className="h-4 w-1.5 -skew-x-12 bg-red-600" />
            <span className="text-lg font-black italic uppercase tracking-tight">Analyziz</span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400">
            Data from FastF1 & OpenF1 · Unofficial fan project, not associated with Formula 1 companies.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
