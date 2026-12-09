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
    channel: 'CH-01',
    category: 'Mission Control',
    title: 'Dashboard',
    desc: 'Standings, the race calendar and how the season is unfolding.',
    icon: LayoutDashboard,
    link: '/dashboard',
  },
  {
    id: 'live',
    channel: 'CH-02',
    category: 'Real-Time Feed',
    title: 'Live timing',
    desc: 'Follow every car live on track, with gaps, intervals, sectors and tyre age.',
    icon: Radio,
    link: '/live',
  },
  {
    id: 'telemetry',
    channel: 'CH-03',
    category: 'Lap Engineering',
    title: 'Telemetry',
    desc: 'Overlay speed, throttle, brake and gear traces, and see who gains where on the lap.',
    icon: Activity,
    link: '/races',
  },
  {
    id: 'compare',
    channel: 'CH-04',
    category: 'Driver Duel',
    title: 'Head-to-head',
    desc: 'Put any two drivers side by side and export the comparison as an image.',
    icon: Users,
    link: '/compare',
  },
  {
    id: 'simulator',
    channel: 'CH-05',
    category: 'Title Math',
    title: 'Championship simulator',
    desc: 'Set the podium for upcoming rounds and watch the title fight recalculate.',
    icon: Calculator,
    link: '/simulator',
  },
  {
    id: 'races',
    channel: 'CH-06',
    category: 'Weekend Archive',
    title: 'Race weekends',
    desc: 'Results, tyre strategy, speed traps and race control for every round.',
    icon: Flag,
    link: '/races',
  },
  {
    id: 'ghost',
    channel: 'CH-07',
    category: '60FPS Replay',
    title: 'Ghost race',
    desc: 'Replay two cars head-to-head around the circuit lap trace in real time.',
    icon: Zap,
    link: '/ghost',
  },
  {
    id: 'bingo',
    channel: 'CH-08',
    category: 'Watch Party',
    title: 'Race bingo',
    desc: 'Track race-day flashpoints on a 5x5 pit-wall card with your group.',
    icon: Grid3X3,
    link: '/bingo',
  },
  {
    id: 'stats',
    channel: 'CH-09',
    category: 'Standings & Worm',
    title: 'Season stats',
    desc: 'Wins, poles, podiums and points for every driver and constructor.',
    icon: Trophy,
    link: '/stats',
  },
  {
    id: 'guide',
    channel: 'CH-10',
    category: 'Telemetry Manual',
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

function StartLights({ year }: { year: number }) {
  return (
    <div className="inline-flex flex-col" aria-hidden="true">
      {/* Overhead FIA Start Gantry Truss */}
      <div className="flex items-center justify-between px-2 pb-1.5">
        <span className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-neutral-400 flex items-center gap-1.5">
          <span className="h-2.5 w-1 -skew-x-12 bg-red-600" />
          FIA Start Gantry · Telemetry Online
        </span>
        <span className="text-[10px] font-mono font-bold text-neutral-500">{year} SPEC</span>
      </div>
      <div className="relative flex gap-2 sm:gap-3 rounded-xl bg-neutral-950/90 border border-white/10 p-2 sm:p-2.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)]">
        <div className="absolute inset-x-3 top-0 h-[2px] bg-linear-to-r from-transparent via-red-600/70 to-transparent" />
        {[0, 1, 2, 3, 4].map((i) => {
          const delay = LIGHT_FIRST + i * LIGHT_STEP;
          return (
            <div
              key={i}
              className="flex flex-col gap-1.5 rounded-lg bg-neutral-900/95 border border-neutral-800 p-1.5 sm:p-2 shadow-inner"
            >
              {[0, 1].map((lamp) => (
                <span
                  key={lamp}
                  className="relative block h-4 w-4 sm:h-6 sm:w-6 rounded-full bg-neutral-950 border border-white/[0.06]"
                >
                  <span
                    className="start-light absolute inset-0 rounded-full bg-red-600 shadow-[0_0_18px_4px_rgba(225,6,0,0.65)]"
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
        className="min-h-[168px] rounded-2xl pit-panel p-5 sm:p-6 flex flex-col justify-between"
        role="status"
        aria-label="Loading next race schedule"
      >
        <div className="h-4 w-44 rounded-sm pit-shimmer" />
        <div className="grid grid-cols-4 gap-2 mt-4">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="h-16 rounded-lg pit-shimmer border border-white/10" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-[168px] rounded-2xl pit-panel p-5 sm:p-6 flex flex-col justify-between">
        <div>
          <p className="pit-kicker">Next Session</p>
          <p className="mt-1.5 text-sm text-neutral-300">Schedule unavailable right now.</p>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-chalk hover:bg-neutral-800 transition-colors"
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
      <div className="min-h-[168px] rounded-2xl pit-panel p-5 sm:p-6 flex flex-col justify-between">
        <div>
          <p className="pit-kicker">Season Complete</p>
          <p className="mt-1.5 text-sm text-neutral-300">
            Explore full race results and telemetry in the season archive.
          </p>
        </div>
        <Link
          to="/races"
          className="mt-4 inline-flex min-h-9 w-fit items-center gap-1.5 rounded-lg border border-white/10 bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-chalk hover:bg-neutral-800 transition-colors"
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
  const accent = isLive ? 'bg-emerald-400' : isRaceDay ? 'bg-amber-400' : 'bg-red-600';

  return (
    <section
      aria-label="Next race"
      className="hero-rise relative min-h-[168px] rounded-2xl pit-panel p-5 sm:p-6 overflow-hidden"
      style={{ animationDelay: '0.35s' }}
      aria-live="polite"
    >
      <span className={`absolute left-0 top-5 bottom-5 w-1 rounded-r ${accent}`} aria-hidden="true" />
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-neutral-400">
          Pit Wall Chronometer
        </span>
        {nextRace.round && (
          <span className="rounded-sm bg-white/[0.05] border border-white/10 px-2 py-0.5 text-[10px] font-mono font-bold text-neutral-300">
            R{String(nextRace.round).padStart(2, '0')}
          </span>
        )}
      </div>

      <p className="text-base font-black italic uppercase tracking-tight text-white">
        <span>
          {phaseLabel}: {raceName}
        </span>
      </p>

      <div className="mt-4">
        {isLive ? (
          <span className="inline-flex items-center gap-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/35 px-3.5 py-2 text-xl font-black italic text-emerald-400">
            <span className="relative flex h-3 w-3" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
            </span>
            Race is live
          </span>
        ) : (
          <>
            {isRaceDay && (
              <span className="mb-3 inline-flex items-center gap-1.5 rounded-sm bg-amber-400/12 border border-amber-400/35 px-2.5 py-1 text-xs font-bold text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 motion-safe:animate-pulse" aria-hidden="true" />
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
      <header className="relative z-20 hidden lg:block border-b border-white/[0.06] bg-neutral-950/60 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xs"
            aria-label="Analyziz home"
            translate="no"
          >
            <span
              aria-hidden="true"
              className="h-6 w-2 -skew-x-12 bg-red-600 shadow-[0_0_12px_rgba(225,6,0,0.6)]"
            />
            <span className="flex flex-col leading-none">
              <span className="text-xl font-black italic uppercase tracking-tight">Analyziz</span>
              <span className="text-[9px] font-mono font-bold uppercase tracking-[0.24em] text-neutral-400 mt-0.5">
                Pit Wall Telemetry
              </span>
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
                className="inline-flex min-h-10 items-center rounded-lg px-3.5 py-2 text-sm font-semibold text-neutral-300 hover:text-chalk hover:bg-white/[0.05] transition-colors duration-150"
              >
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={openSearch}
              className="ml-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 bg-neutral-900/90 px-3.5 py-2 text-xs font-semibold text-neutral-300 hover:text-chalk hover:border-red-500/40 transition-colors duration-150"
            >
              <Search size={15} className="text-red-500" aria-hidden="true" />
              Search
              <kbd className="ml-1 rounded-sm border border-neutral-800 bg-neutral-950 px-1.5 py-0.5 text-[10px] font-mono text-neutral-300">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            </button>
          </nav>
        </div>
      </header>

      <svg
        className="pointer-events-none absolute -right-40 top-0 h-[780px] w-[1100px] text-neutral-900/90"
        viewBox="0 0 1100 780"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M40 720 C 320 700, 420 420, 640 380 S 980 300, 1060 40"
          stroke="currentColor"
          strokeWidth="90"
          strokeLinecap="round"
        />
        <path
          d="M40 720 C 320 700, 420 420, 640 380 S 980 300, 1060 40"
          stroke="#e10600"
          strokeOpacity="0.4"
          strokeWidth="2"
          strokeDasharray="14 18"
        />
      </svg>

      <section className="relative z-10 mx-auto grid max-w-7xl gap-10 px-5 pb-16 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-end xl:pt-18">
        <div className="min-w-0">
          <StartLights year={currentYear} />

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
              className="inline-flex h-12 items-center justify-center gap-2.5 rounded-lg bg-red-600 px-6 text-sm font-black uppercase tracking-wider text-white shadow-lg shadow-red-600/30 hover:bg-red-500 active:bg-red-700 transition-colors duration-150"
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
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/15 bg-neutral-900/90 px-5 text-sm font-bold text-chalk hover:border-red-500/40 hover:bg-neutral-850 transition-colors duration-150"
            >
              <Radio size={16} className="text-red-500" aria-hidden="true" />
              Live Timing Tower
            </Link>
            <button
              type="button"
              onClick={openSearch}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/10 bg-neutral-950/90 px-5 text-sm font-bold text-neutral-200 hover:border-white/25 hover:bg-neutral-900 hover:text-chalk transition-colors duration-150"
            >
              <Search size={16} className="text-neutral-400" aria-hidden="true" />
              Search Drivers
              <kbd className="ml-1 rounded-sm border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-xs font-mono font-semibold text-neutral-300">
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
        className="relative z-10 mx-auto max-w-7xl px-5 pb-24 sm:px-8"
        aria-labelledby="tools-heading"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/10">
          <div>
            <div className="pit-kicker flex items-center gap-2 mb-2">
              <span className="h-3 w-1 -skew-x-12 bg-red-600" aria-hidden="true" />
              <span>Telemetry & Strategy Modules</span>
            </div>
            <h2
              id="tools-heading"
              className="text-2xl font-black italic uppercase tracking-tight sm:text-3xl"
            >
              Where to start
            </h2>
          </div>
          <p className="max-w-md text-xs sm:text-sm text-neutral-400">
            From first practice to the chequered flag, each Pit Wall channel covers one aspect of
            the Grand Prix weekend.
          </p>
        </div>

        <ul className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map(({ id, channel, category, title, desc, icon: Icon, link }, idx) => (
            <li
              key={id}
              className={idx === 0 || idx === 1 ? 'sm:col-span-1 lg:col-span-1' : ''}
            >
              <Link
                to={link}
                viewTransition
                onMouseEnter={() => preloadRouteChunk(link)}
                onFocus={() => preloadRouteChunk(link)}
                onClick={() => applyNavigationDirection('/', link)}
                className="group relative flex h-full flex-col justify-between rounded-xl pit-panel pit-panel-interactive p-5 sm:p-6 overflow-hidden"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 h-full w-[3px] origin-top scale-y-0 bg-red-600 transition-transform duration-200 ease-pit group-hover:scale-y-100 group-focus-visible:scale-y-100"
                />
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-neutral-900 border border-white/10 text-red-400 group-hover:bg-red-600 group-hover:text-white group-hover:border-red-500 transition-colors duration-150">
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                        {category}
                      </span>
                      <span className="rounded-sm bg-neutral-950 border border-white/10 px-1.5 py-0.5 text-[10px] font-mono font-black text-neutral-300">
                        {channel}
                      </span>
                    </div>
                  </div>
                  <span className="block text-lg font-black italic uppercase tracking-tight text-chalk group-hover:text-red-400 transition-colors">
                    {title}
                  </span>
                  <span className="mt-1.5 block text-xs sm:text-sm leading-relaxed text-neutral-400">
                    {desc}
                  </span>
                </div>
                <div className="mt-5 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-400 group-hover:text-chalk transition-colors">
                  <span>Open Channel</span>
                  <ChevronRight
                    size={15}
                    className="shrink-0 text-red-500 transition-transform duration-150 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <footer className="relative z-10 border-t border-white/10 bg-neutral-950/80">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2.5" translate="no">
            <span aria-hidden="true" className="h-4 w-1.5 -skew-x-12 bg-red-600" />
            <span className="text-lg font-black italic uppercase tracking-tight">Analyziz</span>
            <span className="ml-2 rounded-sm border border-white/10 bg-neutral-900 px-2 py-0.5 text-[10px] font-mono font-bold text-neutral-400">
              FASTF1 · OPENF1
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400">
            Unofficial fan project. Not associated with Formula 1 companies.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
