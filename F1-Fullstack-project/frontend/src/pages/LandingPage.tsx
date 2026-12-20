import { fetchDashboardData } from '../services/api';
import { useState, useEffect, useMemo } from 'react';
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
import { getTeamColor, getDriverPortraitUrl } from '../data/teamData';
import type { CircuitGeometry, CircuitLookup } from '../data/circuitPaths';
import type { DashboardDriverStanding, RaceSummary } from '../types/f1';
import { Search, ChevronRight, RefreshCw } from 'lucide-react';
import { BroadcastTab, BroadcastPanel } from '../components/ui/Broadcast';

const LIGHT_FIRST = 0.35;
const LIGHT_STEP = 0.32;
const LIGHTS_OUT = LIGHT_FIRST + LIGHT_STEP * 4 + 0.7;

interface Tool {
  id: string;
  title: string;
  desc: string;
  link: string;
}

interface ToolGroup {
  id: string;
  label: string;
  tools: Tool[];
}

// Grouped by when a fan actually reaches for each tool, so the grouping itself
// tells you where to go instead of ten identical cards.
const toolGroups: ToolGroup[] = [
  {
    id: 'weekend',
    label: 'Race weekend',
    tools: [
      {
        id: 'live',
        title: 'Live timing',
        desc: 'Every car on track with gaps, intervals, sectors and tyre age.',
        link: '/live',
      },
      {
        id: 'races',
        title: 'Race weekends',
        desc: 'Results, tyre strategy, speed traps and race control for every round.',
        link: '/races',
      },
      {
        id: 'telemetry',
        title: 'Telemetry',
        desc: 'Overlay speed, throttle, brake and gear, and see who gains where on the lap.',
        link: '/races',
      },
    ],
  },
  {
    id: 'season',
    label: 'Between races',
    tools: [
      {
        id: 'dashboard',
        title: 'Dashboard',
        desc: 'Standings, the race calendar and how the season is unfolding.',
        link: '/dashboard',
      },
      {
        id: 'stats',
        title: 'Season stats',
        desc: 'Wins, poles, podiums and points for every driver and constructor.',
        link: '/stats',
      },
      {
        id: 'compare',
        title: 'Head-to-head',
        desc: 'Put two drivers side by side and export the comparison as an image.',
        link: '/compare',
      },
      {
        id: 'simulator',
        title: 'Championship simulator',
        desc: 'Set the podium for the rounds left and watch the title fight recalculate.',
        link: '/simulator',
      },
    ],
  },
  {
    id: 'fun',
    label: 'Just for fun',
    tools: [
      {
        id: 'ghost',
        title: 'Ghost race',
        desc: 'Replay two cars against each other around the circuit in real time.',
        link: '/ghost',
      },
      {
        id: 'bingo',
        title: 'Race bingo',
        desc: 'Mark off race-day moments on a 5x5 card with your group.',
        link: '/bingo',
      },
      {
        id: 'guide',
        title: 'How to read the charts',
        desc: 'What lap charts, gap charts and sector deltas are telling you.',
        link: '/guide',
      },
    ],
  },
];

const topLinks = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/races', label: 'Races' },
  { to: '/stats', label: 'Stats' },
  { to: '/compare', label: 'Compare' },
  { to: '/live', label: 'Live timing' },
];

const openSearch = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));

const navProps = (to: string) => ({
  to,
  viewTransition: true,
  onMouseEnter: () => preloadRouteChunk(to),
  onFocus: () => preloadRouteChunk(to),
  onClick: () => applyNavigationDirection('/', to),
});

/* ------------------------------------------------------------------------ */
/* Broadcast primitives                                                      */
/* ------------------------------------------------------------------------ */

/** The five start-gantry pods: they light one by one and go out together. */
function StartLights() {
  return (
    <div className="flex gap-1.5 sm:gap-2" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => {
        const delay = LIGHT_FIRST + i * LIGHT_STEP;
        return (
          <div
            key={i}
            className="flex flex-col gap-1 rounded-xs border border-white/10 bg-neutral-950 p-1 sm:p-1.5"
          >
            {[0, 1].map((lamp) => (
              <span
                key={lamp}
                className="relative block h-3.5 w-3.5 sm:h-5 sm:w-5 rounded-full bg-neutral-900"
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

/* ------------------------------------------------------------------------ */
/* Circuit outline                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Circuit geometry lives in a ~700 KB data module, so it is loaded on demand
 * instead of being pulled into the landing bundle.
 */
function useCircuitGeometry(lookup: CircuitLookup | null): CircuitGeometry | null {
  const [geom, setGeom] = useState<CircuitGeometry | null>(null);
  const key = lookup ? `${lookup.round ?? ''}|${lookup.name ?? ''}|${lookup.location ?? ''}` : '';

  useEffect(() => {
    if (!lookup) {
      setGeom(null);
      return;
    }
    let cancelled = false;
    import('../data/circuitPaths')
      .then((mod) => {
        if (!cancelled) setGeom(mod.getCircuitGeometry(lookup));
      })
      .catch(() => {
        if (!cancelled) setGeom(null);
      });
    return () => {
      cancelled = true;
    };
    // `key` captures every lookup field that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return geom;
}

function CircuitOutline({
  geom,
  variant = 'panel',
}: {
  geom: CircuitGeometry | null;
  variant?: 'panel' | 'watermark';
}) {
  const shape = useMemo(() => {
    if (!geom || geom.points.length < 3) return null;
    const xs = geom.points.map((p) => p.x);
    const ys = geom.points.map((p) => -p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY);
    const pad = span * 0.08;
    const d =
      geom.points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${(-p.y).toFixed(1)}`)
        .join(' ') + ' Z';
    const start = geom.points[0];
    return {
      d,
      viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`,
      stroke: span / 70,
      start: { x: start.x, y: -start.y, r: span / 55 },
    };
  }, [geom]);

  if (!shape) {
    return <div className="h-full w-full" aria-hidden="true" />;
  }

  if (variant === 'watermark') {
    return (
      <svg viewBox={shape.viewBox} className="h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path
          d={shape.d}
          fill="none"
          stroke="rgba(255,255,255,0.045)"
          strokeWidth={shape.stroke * 3.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox={shape.viewBox}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`${geom?.name ?? 'Circuit'} layout`}
    >
      <path
        d={shape.d}
        fill="none"
        stroke="#22272f"
        strokeWidth={shape.stroke * 2.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d={shape.d}
        fill="none"
        stroke="#e10600"
        strokeWidth={shape.stroke}
        strokeLinejoin="round"
        strokeLinecap="round"
        pathLength={1}
        className="track-draw"
        style={{ animationDelay: `${LIGHTS_OUT}s` }}
      />
      <circle cx={shape.start.x} cy={shape.start.y} r={shape.start.r} fill="#eef0f2" />
    </svg>
  );
}

/* ------------------------------------------------------------------------ */
/* Hero panels                                                               */
/* ------------------------------------------------------------------------ */

function CalendarLink({ label = 'Full calendar' }: { label?: string }) {
  return (
    <Link
      {...navProps('/races')}
      className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-neutral-300 hover:text-chalk transition-colors duration-150"
    >
      {label}
      <ChevronRight size={15} className="text-red-500" aria-hidden="true" />
    </Link>
  );
}

const formatDay = (value?: string | null): string | undefined => {
  const target = countdownTarget(value);
  if (!target) return undefined;
  const d = new Date(target);
  return Number.isNaN(d.getTime())
    ? undefined
    : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};

const baseRaceName = (name?: string | null) => (name || '').split(' - ')[0].trim();

interface FeaturedRace {
  name: string;
  round?: number | string;
  location?: string;
  date?: string | null;
}

/** The race to feature: the next one, or the season finale once every round is run. */
function useFeaturedRace(
  nextRace: ResolvedNextRace | null,
  lastRace: RaceSummary | null,
  analytics: RaceSummary[],
): FeaturedRace | null {
  return useMemo(() => {
    if (nextRace) {
      const name = baseRaceName(nextRace.name);
      const match = analytics.find((r) => baseRaceName(r.name) === name);
      return {
        name,
        round: nextRace.round ?? match?.round,
        location: nextRace.location ?? match?.location,
        date: match?.date ?? nextRace.date,
      };
    }
    if (lastRace) {
      return {
        name: baseRaceName(lastRace.name),
        round: lastRace.round,
        location: lastRace.location,
        date: lastRace.date,
      };
    }
    return null;
  }, [nextRace, lastRace, analytics]);
}

interface RacePanelProps {
  nextRace: ResolvedNextRace | null;
  lastRace: RaceSummary | null;
  champion: DashboardDriverStanding | null;
  featured: FeaturedRace | null;
  geom: CircuitGeometry | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

function RacePanel({
  nextRace,
  lastRace,
  champion,
  featured,
  geom,
  isLoading,
  isError,
  onRetry,
}: RacePanelProps) {
  if (isLoading) {
    return (
      <BroadcastPanel tab={<BroadcastTab>Next race</BroadcastTab>} label="Loading next race">
        <div className="space-y-4 p-5" role="status" aria-label="Loading next race schedule">
          <div className="h-7 w-52 rounded-xs pit-shimmer" />
          <div className="h-40 rounded-xs pit-shimmer" />
          <div className="grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="h-14 rounded-xs pit-shimmer" />
            ))}
          </div>
        </div>
      </BroadcastPanel>
    );
  }

  if (isError) {
    return (
      <BroadcastPanel tab={<BroadcastTab>Next race</BroadcastTab>} label="Next race">
        <div className="p-5">
          <p className="text-base font-semibold text-chalk">Couldn't load the race schedule.</p>
          <p className="mt-1 text-sm leading-relaxed text-neutral-400">
            The data server may still be starting up. Try again in a minute.
          </p>
          <div className="mt-4 flex items-center gap-4">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xs border border-white/15 bg-neutral-900 px-3.5 text-sm font-semibold text-chalk hover:border-white/30 transition-colors duration-150 cursor-pointer"
            >
              <RefreshCw size={14} aria-hidden="true" />
              Try again
            </button>
            <CalendarLink />
          </div>
        </div>
      </BroadcastPanel>
    );
  }

  if (!featured) {
    return (
      <BroadcastPanel tab={<BroadcastTab tone="dark">Calendar</BroadcastTab>} label="Race calendar">
        <div className="p-5">
          <p className="text-sm leading-relaxed text-neutral-300">
            The calendar for this season hasn't been published yet.
          </p>
          <CalendarLink label="Browse past seasons" />
        </div>
      </BroadcastPanel>
    );
  }

  const roundMeta = [featured.round ? `Round ${featured.round}` : null, formatDay(featured.date)]
    .filter(Boolean)
    .join('  /  ');

  const circuit = (
    <div className="relative mt-4 h-44 sm:h-52">
      <CircuitOutline geom={geom} />
      {featured.location && (
        <span className="absolute bottom-0 left-0 text-xs font-semibold text-neutral-400">
          {featured.location}
        </span>
      )}
    </div>
  );

  if (!nextRace) {
    return (
      <BroadcastPanel
        tab={<BroadcastTab tone="dark">Season finale</BroadcastTab>}
        meta={roundMeta}
        label="Season finale"
      >
        <div className="px-4 sm:px-5 pb-5 pt-4">
          <p className="text-2xl font-black italic uppercase leading-none tracking-tight text-chalk">
            {featured.name}
          </p>
          {circuit}
          <dl className="mt-4 divide-y divide-white/[0.07] border-y border-white/[0.07] text-sm">
            {lastRace?.winner && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-neutral-400">Race winner</dt>
                <dd className="font-bold text-chalk">{lastRace.winner}</dd>
              </div>
            )}
            {champion && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-neutral-400">World champion</dt>
                <dd className="flex items-center gap-2 font-bold text-chalk">
                  <span
                    aria-hidden="true"
                    className="h-3 w-1 -skew-x-12"
                    style={{ backgroundColor: getTeamColor(champion.team) }}
                  />
                  {champion.name}
                </dd>
              </div>
            )}
          </dl>
          <div className="mt-2">
            <CalendarLink label="Season results" />
          </div>
        </div>
      </BroadcastPanel>
    );
  }

  const isLive = nextRace.phase === 'live';
  const isRaceDay = nextRace.phase === 'race_day';
  const phaseLabel = isLive ? 'Live Now' : isRaceDay ? 'Race Day' : 'Next Race';
  const tabLabel = isLive ? 'Live now' : isRaceDay ? 'Race day' : 'Next race';
  const target = countdownTarget(nextRace.date);

  return (
    <BroadcastPanel
      tab={<BroadcastTab tone={isLive ? 'red' : isRaceDay ? 'dark' : 'red'}>{tabLabel}</BroadcastTab>}
      meta={roundMeta}
      label="Next race"
    >
      <div className="px-4 sm:px-5 pb-5 pt-4" aria-live="polite">
        <p className="sr-only">
          {phaseLabel}: {featured.name}
        </p>
        <p
          aria-hidden="true"
          className="text-2xl font-black italic uppercase leading-none tracking-tight text-chalk"
        >
          {featured.name}
        </p>
        {circuit}
        <div className="mt-4">
          {isLive ? (
            <span className="inline-flex items-center gap-2.5 rounded-xs border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-lg font-black italic text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Race is live
            </span>
          ) : (
            <>
              {isRaceDay && (
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                  Today: race starts soon
                </p>
              )}
              <CountdownTimer targetDate={target ?? ''} />
            </>
          )}
        </div>
        <div className="mt-3">
          <CalendarLink />
        </div>
      </div>
    </BroadcastPanel>
  );
}

const splitName = (full: string) => {
  const parts = full.trim().split(/\s+/);
  const last = parts.pop() ?? full;
  return { first: parts.join(' '), last };
};

/**
 * Driver cut-out from the project's local portrait set, framed on a wash of
 * the team colour. Headshot on mobile rows, upper body on the desktop strip.
 */
function DriverPortrait({ name, color }: { name: string; color: string }) {
  const [failed, setFailed] = useState(false);
  const body = getDriverPortraitUrl(name, 'front');
  const head = getDriverPortraitUrl(name, 'headshot');
  const wash = { background: `linear-gradient(180deg, ${color}59 0%, ${color}14 60%, transparent 100%)` };

  if (!body || !head || failed) {
    return <span aria-hidden="true" className="h-12 w-12 lg:hidden" style={wash} />;
  }

  return (
    <>
      <span aria-hidden="true" className="relative h-12 w-12 overflow-hidden lg:hidden" style={wash}>
        <img src={head} alt="" width={48} height={48} loading="lazy" className="h-full w-full object-cover object-top" onError={() => setFailed(true)} />
      </span>
      <span aria-hidden="true" className="portrait-fade relative hidden h-48 overflow-hidden lg:block" style={wash}>
        <img
          src={body}
          alt=""
          width={190}
          height={240}
          loading="lazy"
          className="absolute left-1/2 top-3 w-[78%] max-w-[190px] -translate-x-1/2"
          onError={() => setFailed(true)}
        />
      </span>
    </>
  );
}

function StandingsStrip({
  standings,
  seasonComplete,
}: {
  standings: DashboardDriverStanding[];
  seasonComplete: boolean;
}) {
  const top = standings.slice(0, 5);
  if (top.length === 0) return null;
  const leaderPts = Number(top[0].points) || 1;

  return (
    <section aria-labelledby="standings-heading" className="mx-auto max-w-7xl px-5 sm:px-8">
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 id="standings-heading">
          <BroadcastTab>{seasonComplete ? 'Final standings' : 'Championship'}</BroadcastTab>
        </h2>
        <Link
          {...navProps('/stats')}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-neutral-300 hover:text-chalk transition-colors duration-150"
        >
          All standings
          <ChevronRight size={15} className="text-red-500" aria-hidden="true" />
        </Link>
      </div>
      <div className="bc-shadow">
        <div className="bc-frame">
          <ol className="bc-panel grid divide-y divide-white/[0.07] lg:grid-cols-5 lg:divide-x lg:divide-y-0">
            {top.map((d, i) => {
              const pts = Number(d.points) || 0;
              const color = getTeamColor(d.team);
              const { first, last } = splitName(d.name);
              const gap = i === 0 ? 'Leader' : `-${leaderPts - pts} pts`;
              return (
                <li key={d.name} className="relative grid grid-cols-[2rem_3rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 sm:px-5 py-3.5 lg:block lg:px-0 lg:pt-0 lg:pb-5">
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-3 bottom-3 z-10 w-1 lg:left-0 lg:right-0 lg:top-0 lg:bottom-auto lg:h-1 lg:w-auto"
                    style={{ backgroundColor: color }}
                  />
                  <span className="text-xl font-black italic tabular-nums text-neutral-500 lg:absolute lg:left-5 lg:top-4 lg:z-10 lg:text-4xl lg:text-chalk/90">
                    {d.position ?? i + 1}
                  </span>
                  <DriverPortrait name={d.name} color={color} />
                  <div className="min-w-0 lg:mt-3 lg:px-5">
                    <p className="truncate text-xs text-neutral-400">{first}</p>
                    <p className="truncate text-base font-black uppercase italic leading-tight text-chalk lg:text-lg">
                      {last}
                    </p>
                    <p className="truncate text-xs text-neutral-500">{d.team}</p>
                  </div>
                  <div className="text-right lg:mt-4 lg:flex lg:items-baseline lg:justify-between lg:px-5 lg:text-left">
                    <p className="text-lg font-black tabular-nums leading-tight text-chalk lg:text-2xl">
                      {pts}
                    </p>
                    <p className="text-[11px] font-semibold tabular-nums text-neutral-500 lg:text-xs">{gap}</p>
                  </div>
                  <div className="col-span-4 mt-2 h-1 bg-white/[0.06] lg:mx-5 lg:mt-2" aria-hidden="true">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.max(4, (pts / leaderPts) * 100)}%`,
                        background: `linear-gradient(90deg, ${color}, ${color}66)`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

function LandingPage() {
  useDocumentTitle();
  const [isMac, setIsMac] = useState(false);
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    setIsMac(typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform));
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard', currentYear],
    queryFn: ({ signal }) => fetchDashboardData(currentYear, signal),
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const analytics = useMemo(() => data?.race_analytics ?? [], [data]);
  const nextRace = data
    ? resolveNextRaceFromSources(data.race_analytics, data.next_race_event)
    : null;
  const lastRace = useMemo(() => {
    const finished = analytics.filter((r) =>
      ['finished', 'completed'].includes(String(r.status).toLowerCase()),
    );
    return finished.length ? finished[finished.length - 1] : null;
  }, [analytics]);
  const standings = data?.driver_standings ?? [];
  const seasonComplete = Boolean(data) && !nextRace && Boolean(lastRace);
  const featured = useFeaturedRace(nextRace, lastRace, analytics);
  const geom = useCircuitGeometry(
    featured ? { name: featured.name, location: featured.location, round: featured.round } : null,
  );

  const shortcut = isMac ? '⌘K' : 'Ctrl K';

  return (
    <div className="relative min-h-screen bg-tarmac text-chalk overflow-x-hidden">
      <header className="relative z-20 hidden lg:block border-b border-white/10 bg-tarmac">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xs"
            aria-label="Analyziz home"
            translate="no"
          >
            <span aria-hidden="true" className="h-5 w-1.5 -skew-x-12 bg-red-600" />
            <span className="text-xl font-black italic uppercase tracking-tight">Analyziz</span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            {topLinks.map((l) => (
              <Link
                key={l.to}
                {...navProps(l.to)}
                className="inline-flex min-h-10 items-center rounded-xs px-3 text-sm font-semibold text-neutral-300 hover:text-chalk transition-colors duration-150"
              >
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={openSearch}
              className="ml-3 inline-flex min-h-10 items-center gap-2 rounded-xs border border-white/10 bg-neutral-950 px-3 text-sm font-semibold text-neutral-300 hover:text-chalk hover:border-white/25 transition-colors duration-150"
            >
              <Search size={15} aria-hidden="true" />
              Search
              <kbd className="ml-1 rounded-xs border border-white/10 px-1.5 py-0.5 text-xs font-semibold text-neutral-400">
                {shortcut}
              </kbd>
            </button>
          </nav>
        </div>
      </header>

      <div className="hero-band">
        <div className="hero-watermark" aria-hidden="true">
          <CircuitOutline geom={geom} variant="watermark" />
        </div>
        <div className="hero-speed" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      <section className="relative z-10 mx-auto grid max-w-7xl gap-10 px-5 pb-14 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-16 lg:pb-16">
        <div className="min-w-0">
          <StartLights />

          <div className="mt-8 flex items-stretch gap-3.5 sm:gap-5">
            <span aria-hidden="true" className="ml-1 sm:ml-2 w-1.5 shrink-0 -skew-x-12 bg-red-600 sm:w-2" />
            <h1 className="max-w-3xl text-4xl min-[400px]:text-5xl font-black italic uppercase leading-[0.94] tracking-tight sm:text-7xl xl:text-[5.5rem]">
              Read the race like the pit wall does.
            </h1>
          </div>

          <p className="mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-neutral-300">
            Lap-by-lap telemetry, a live timing tower, head-to-head driver comparisons and a
            championship simulator for every Grand Prix of the season.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              {...navProps('/dashboard')}
              className="bc-button inline-flex h-12 items-center justify-center bg-red-600 px-7 text-sm font-bold text-white hover:bg-red-500 active:bg-red-700 transition-colors duration-150"
            >
              Open dashboard
            </Link>
            <Link
              {...navProps('/live')}
              className="bc-button inline-flex h-12 items-center justify-center bg-neutral-800 px-7 text-sm font-bold text-chalk hover:bg-neutral-700 transition-colors duration-150"
            >
              Live timing
            </Link>
          </div>

        </div>

        <div>
          <RacePanel
            nextRace={nextRace}
            lastRace={lastRace}
            champion={seasonComplete ? standings[0] ?? null : null}
            featured={featured}
            geom={geom}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => {
              void refetch();
            }}
          />
        </div>
      </section>
      </div>

      {standings.length > 0 && (
        <div className="relative z-10 pt-12">
          <StandingsStrip standings={standings} seasonComplete={seasonComplete} />
        </div>
      )}

      <section
        className="relative z-10 mx-auto max-w-7xl px-5 pb-24 pt-16 sm:px-8"
        aria-labelledby="tools-heading"
      >
        <h2
          id="tools-heading"
          className="border-b border-white/10 pb-4 text-2xl font-black italic uppercase tracking-tight sm:text-3xl"
        >
          Where to start
        </h2>

        <div className="divide-y divide-white/10">
          {toolGroups.map((group) => (
            <div
              key={group.id}
              className="grid gap-3 py-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10"
            >
              <h3 id={`tools-${group.id}`} className="lg:pt-2.5">
                <BroadcastTab tone="dark">{group.label}</BroadcastTab>
              </h3>
              <ul aria-labelledby={`tools-${group.id}`} className="divide-y divide-white/[0.07]">
                {group.tools.map((tool) => (
                  <li key={tool.id}>
                    <Link
                      {...navProps(tool.link)}
                      className="group relative grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3.5 pl-4 pr-2 transition-colors duration-150 hover:bg-neutral-950 focus-visible:bg-neutral-950 sm:grid-cols-[220px_minmax(0,1fr)_auto]"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 w-1 -skew-x-12 bg-red-600 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                      />
                      <span className="text-base font-black italic uppercase tracking-tight text-chalk">
                        {tool.title}
                      </span>
                      <span className="col-span-2 row-start-2 text-sm leading-relaxed text-neutral-400 sm:col-span-1 sm:row-start-auto">
                        {tool.desc}
                      </span>
                      <ChevronRight
                        size={16}
                        className="col-start-2 row-start-1 shrink-0 text-neutral-600 transition-colors duration-150 group-hover:text-red-500 sm:col-start-auto sm:row-start-auto"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-5 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2.5" translate="no">
            <span aria-hidden="true" className="h-4 w-1.5 -skew-x-12 bg-red-600" />
            <span className="text-lg font-black italic uppercase tracking-tight">Analyziz</span>
          </div>
          <p className="text-sm text-neutral-400">
            Data from FastF1 and OpenF1. Unofficial fan project, not associated with Formula 1
            companies.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
