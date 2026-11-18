import { Race } from '../types/f1';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import ErrorState from '../components/layout/ErrorState';
import { Calendar, Trophy, Clock, Info, MapPin, ChevronDown, Zap, ArrowDown, CheckCircle2, Timer } from 'lucide-react';
import { CountryFlag } from '../components/ui/CountryFlag';
import { Link } from 'react-router-dom';
import { API_URL } from '../config';
import { getTrackMap, getCountryCode } from '../data/trackData';
import { getTeamColor } from '../data/teamData';
import { parseRaceDate as parseRaceDateSafe, formatRaceDay } from '../utils/data';
import { resolveNextRace, countdownTarget } from '../utils/nextRace';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CURRENT_YEAR = new Date().getFullYear();

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

function parseRaceDate(dateStr?: string | null): Date {
  return parseRaceDateSafe(dateStr) ?? new Date();
}

function calcCountdownTime(targetDate: Date, now: Date = new Date()) {
  const diff = targetDate.getTime() - now.getTime();
  if (diff <= 0) return { days: 0, hours: 0, mins: 0 };
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  if (days === 0 && hours === 0 && mins === 0) {
    return { days: 0, hours: 0, mins: 1 };
  }
  return { days, hours, mins };
}

// --- MINI COUNTDOWN ---
// Shows a compact d/h/m timer for a future race. Three lifecycle states:
//  - 'future'   -> plain countdown.
//  - 'race_day' -> today but before start: countdown + a "TODAY" badge
//                  (never LIVE - the race has not started).
//  - 'live'     -> race underway: a LIVE badge instead of a meaningless 0h 0m.
const MiniCountdown = ({ targetDate, phase = 'future' }: { targetDate: Date; phase?: 'future' | 'race_day' | 'live' }) => {
  const targetMs = targetDate.getTime();
  const [timeLeft, setTimeLeft] = useState(() => calcCountdownTime(targetDate));

  useEffect(() => {
    const calcTime = () => calcCountdownTime(new Date(targetMs));
    setTimeLeft(calcTime());
    const interval = setInterval(() => setTimeLeft(calcTime()), 60000);
    return () => clearInterval(interval);
  }, [targetMs]);

  // Race underway or start time passed: a countdown to the start is meaningless - show LIVE.
  const isPastStart = targetDate.getTime() <= Date.now();
  if (phase === 'live' || isPastStart) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-red-500 motion-safe:animate-pulse" />
        <span className="bg-red-500/20 text-red-400 border border-red-500/40 px-2 py-0.5 rounded-sm text-[11px] font-black uppercase tracking-widest">
          LIVE NOW
        </span>
      </div>
    );
  }

  // Race day, start time still ahead: keep the timer and mark it as today.
  if (phase === 'race_day') {
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/50 px-2 py-0.5 rounded-sm text-[11px] font-black uppercase tracking-widest w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 motion-safe:animate-pulse" /> TODAY
        </span>
        <div className="flex items-center gap-1.5">
          <Timer size={12} className="text-amber-400" />
          <div className="flex gap-1 text-[11px] font-mono font-bold tracking-wider">
            {timeLeft.days > 0 && (
              <span className="bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-sm">{timeLeft.days}d</span>
            )}
            <span className="bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded-sm">{timeLeft.hours}h</span>
            <span className="bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded-sm">{timeLeft.mins}m</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Timer size={12} className="text-red-400" />
      <div className="flex gap-1 text-[11px] font-mono font-bold tracking-wider">
        {timeLeft.days > 0 && (
          <span className="bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded-sm">{timeLeft.days}d</span>
        )}
        <span className="bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded-sm">{timeLeft.hours}h</span>
        <span className="bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded-sm">{timeLeft.mins}m</span>
      </div>
    </div>
  );
};

// --- SEASON PROGRESS BAR ---
const SeasonProgress = ({ completed, total }: { completed: number; total: number }) => {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="flex items-center gap-4 w-full max-w-md">
      <div className="flex-1 h-2 bg-neutral-800 rounded-full overflow-hidden relative">
        <div
          className="h-full bg-linear-to-r from-red-600 via-red-500 to-orange-400 rounded-full transition-ui duration-1000 ease-out relative"
          style={{ width: `${pct}%` }}
        >
          <div className="absolute inset-0 bg-white/10 rounded-full" />
        </div>
      </div>
      <span className="text-xs font-mono font-bold text-neutral-400 whitespace-nowrap">
        {completed}/{total} <span className="text-neutral-600">RACES</span>
      </span>
    </div>
  );
};

// --- FILTER TABS ---
interface RaceFilterCounts {
  all: number;
  completed: number;
  upcoming: number;
  ongoing?: number;
}

const FilterTabs = ({ active, onChange, counts }: { active: string; onChange: (key: string) => void; counts: RaceFilterCounts }) => {
  const tabs = [
    { key: 'all', label: 'All Races', icon: Calendar, count: counts.all },
    { key: 'completed', label: 'Completed', icon: CheckCircle2, count: counts.completed },
    { key: 'upcoming', label: 'Upcoming', icon: Clock, count: counts.upcoming },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter races by status">
      {tabs.map(t => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          onClick={() => onChange(t.key)}
          className={`group flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-ui duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
            active === t.key
              ? 'bg-red-600/90 text-white shadow-[0_0_20px_rgba(220,38,38,0.3)] border border-red-500'
              : 'bg-neutral-900/60 text-neutral-400 hover:text-white hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-600'
          }`}
        >
          <t.icon size={14} aria-hidden="true" className={active === t.key ? 'text-white' : 'text-neutral-400 group-hover:text-neutral-300'} />
          {t.label}
          <span className={`ml-1 px-1.5 py-0.5 rounded-sm text-[11px] font-mono ${active === t.key ? 'bg-white/20 text-white' : 'bg-neutral-800 text-neutral-300'}`}>
            {t.count}
          </span>
        </button>
      ))}
    </div>
  );
};

// --- MONTH DIVIDER ---
const MonthDivider = ({ month, year, raceCount }: { month: string; year: number; raceCount: number }) => (
  <div className="col-span-full flex items-center gap-4 py-4">
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-md bg-linear-to-br from-red-600/20 to-red-900/20 border border-red-500/20 flex items-center justify-center">
        <Calendar size={18} className="text-red-500" />
      </div>
      <div>
        <h3 className="text-xl font-black text-white uppercase tracking-tight italic">{month}</h3>
        <span className="text-[11px] font-mono text-neutral-500 tracking-widest">{raceCount} RACE{raceCount > 1 ? 'S' : ''} · {year}</span>
      </div>
    </div>
    <div className="flex-1 h-px bg-linear-to-r from-neutral-800 via-neutral-800 to-transparent" />
  </div>
);

// --- RACE CARD ---
const RaceCard = ({ race, isNextRace, nextRacePhase = 'future', index }: { race: Race; isNextRace: boolean; nextRacePhase?: 'future' | 'race_day' | 'live'; index: number }) => {
  const shouldReduceMotion = useReducedMotion();
  const raceDate = parseRaceDate(countdownTarget(race.date) ?? race.date);
  const formattedDate = raceDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const trackImage = getTrackMap(race);
  const flagCode = getCountryCode(race);
  const winnerTeamColor = race.winner_team ? getTeamColor(race.winner_team) : '#333';

  // The next-race card reflects the resolved lifecycle phase, so on race day
  // before the start it reads TODAY (not LIVE). Only when the caller resolves
  // phase 'live' does the badge turn to LIVE.
  const effectiveStatus =
    isNextRace && nextRacePhase === 'race_day' ? 'Race Day'
    : isNextRace && nextRacePhase === 'live' ? 'Ongoing'
    : race.status;

  const getStatusConfig = (status: string) => {
    switch (status) {
      case 'Finished': return { classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30', label: 'COMPLETED', dot: 'bg-emerald-400' };
      case 'Race Day':  return { classes: 'bg-amber-500/20 text-amber-300 border-amber-500/50', label: 'TODAY', dot: 'bg-amber-400 motion-safe:animate-pulse' };
      case 'Ongoing':  return { classes: 'bg-red-500/20 text-red-400 border-red-500/50', label: 'LIVE', dot: 'bg-red-500 motion-safe:animate-pulse' };
      case 'Upcoming': return { classes: 'bg-neutral-800/60 text-neutral-500 border-neutral-700', label: 'UPCOMING', dot: 'bg-neutral-500' };
      default:         return { classes: 'bg-neutral-800/60 text-neutral-500 border-neutral-700', label: status, dot: 'bg-neutral-500' };
    }
  };

  const statusConfig = getStatusConfig(effectiveStatus);

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: shouldReduceMotion ? 0 : 0.35,
        delay: shouldReduceMotion ? 0 : Math.min(index * 0.05, 0.4),
        ease: [0.2, 0.8, 0.2, 1],
      }}
      className="h-full"
    >
      <Link
        to={`/race/${CURRENT_YEAR}/${race.round}`}
        viewTransition
        onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
        onFocus={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
        onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${race.round}`)}
        className="block h-full group"
        data-race-round={race.round}
      >
        <div className={`relative bg-neutral-900/40 backdrop-blur-md border rounded-3xl p-6 flex flex-col justify-between h-full transition-ui duration-300 transform group-hover:shadow-[0_15px_40px_rgba(220,38,38,0.15)] overflow-hidden
          ${isNextRace
            ? 'border-red-500/50 ring-1 ring-red-500/20 shadow-[0_0_30px_rgba(220,38,38,0.12)]'
            : race.status === 'Ongoing'
              ? 'border-red-500/30'
              : 'border-neutral-800/80 group-hover:border-neutral-600'
          }`}
        >
          {/* Next Race Badge */}
          {isNextRace && (
            <div className="absolute top-0 right-0">
              <div className="bg-red-600 text-white text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-bl-md rounded-tr-lg flex items-center gap-1.5 shadow-[0_2px_10px_rgba(220,38,38,0.5)]">
                <Zap size={10} className="" /> NEXT RACE
              </div>
            </div>
          )}
          
          {/* Track Outline Watermark */}
          {trackImage && (
            <img src={trackImage} alt={`${race.location} track layout`} width={240} height={160} loading="lazy" decoding="async"
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4/5 h-auto opacity-[0.03] group-hover:opacity-10 pointer-events-none transition-ui duration-500 invert" 
            />
          )}
          
          {/* Glow behind card if finished and has winner */}
          {race.status === 'Finished' && (
            <div className="absolute -right-10 -bottom-10 w-40 h-40 rounded-full blur-[80px] opacity-10 pointer-events-none transition-opacity group-hover:opacity-30" style={{ backgroundColor: winnerTeamColor }} />
          )}

          {/* Next race glow */}
          {isNextRace && (
            <div className="absolute -left-5 -top-5 w-32 h-32 rounded-full blur-[60px] opacity-20 pointer-events-none bg-red-500" />
          )}

          <div className="relative z-10 flex flex-col justify-between h-full">
            <div>
              {/* Header: Flag, Name, Round Badge */}
              <div className="flex justify-between items-start mb-5">
                <div className="max-w-[70%]">
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <div className=" rounded-xs overflow-hidden">
                      {flagCode ? (
                        <CountryFlag
                          code={flagCode}
                          alt={`${race.country || race.location || race.name} flag`}
                          className="w-8 h-auto"
                        />
                      ) : (
                        <div className="w-8 h-5 bg-neutral-800" />
                      )}
                    </div>
                    <h3 className="font-black text-white text-lg md:text-xl leading-tight md:leading-7 uppercase italic tracking-tight group-hover:text-red-400 transition-colors">
                      {race.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-bold tracking-normal">
                    <MapPin size={12} /> {race.location}
                  </div>
                </div>
                
                {/* Skewed Round Badge */}
                <div className="shrink-0 bg-red-600 transform -skew-x-12 px-3 py-1.5 border border-red-500">
                  <div className="transform skew-x-12 text-white font-black text-xs tracking-normal">
                    R{String(race.round).padStart(2, '0')}
                  </div>
                </div>
              </div>

              {/* Date & Status */}
              <div className="flex justify-between items-center border-y border-neutral-800/60 py-3 mb-5">
                <div className="flex items-center gap-2 text-white font-mono text-sm font-bold bg-neutral-950/50 px-3 py-1 rounded-lg">
                  <Calendar size={14} className="text-red-500" />
                  {formattedDate}
                </div>
                <div className={`px-3 py-1 text-[11px] font-black uppercase rounded-lg border flex items-center gap-1.5 tracking-widest ${statusConfig.classes}`}>
                  <div className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} />
                  <span>{statusConfig.label}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 relative">
              {/* Small track icon right side */}
              {trackImage && (
                <img src={trackImage} alt="" aria-hidden="true" width={64} height={44} loading="lazy" decoding="async" className="absolute -right-2 top-0 w-16 h-auto opacity-30 drop-shadow-md group-hover:opacity-50 transition-ui invert" />
              )}
               
              {race.status === 'Finished' ? (
                race.winner ? (
                  <>
                    <div className="text-[11px] text-neutral-500 font-bold uppercase tracking-widest mb-1">Race Winner</div>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-md bg-linear-to-br from-yellow-500/20 to-yellow-700/20 border border-yellow-500/30 flex items-center justify-center">
                        <Trophy size={16} className="text-yellow-500 " />
                      </div>
                      <div className="flex flex-col">
                        <span className="font-black text-white text-base md:text-lg uppercase italic leading-none md:leading-7">{race.winner}</span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <div className="w-2 h-2 rounded-full shadow-xs" style={{ backgroundColor: winnerTeamColor }} />
                          <span className="text-xs text-neutral-400 font-bold uppercase tracking-wider">{race.winner_team}</span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-neutral-500 text-sm font-bold uppercase italic mt-2">Results Pending…</div>
                )
              ) : isNextRace ? (
                <div className="mt-1">
                  <div className="text-[11px] text-neutral-500 font-bold uppercase tracking-widest mb-2">
                    {nextRacePhase === 'race_day'
                      ? 'Race Day · Starts Soon'
                      : nextRacePhase === 'live'
                        ? 'Race In Progress'
                        : 'Race Starts In'}
                  </div>
                  <MiniCountdown
                    targetDate={raceDate}
                    phase={nextRacePhase}
                  />
                </div>
              ) : (
                <div className="text-neutral-600 text-xs font-bold tracking-normal mt-2 flex items-center gap-2">
                  <Clock size={12} /> Awaiting Race Day
                </div>
              )}
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
};

// --- LOADING SKELETON ---
const LoadingSkeleton = () => (
  <div className="bg-neutral-950 min-h-screen text-white font-sans relative">
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10 relative z-10">
      <div className="motion-safe:animate-pulse space-y-8">
        <div className="flex flex-col gap-4">
          <div className="h-16 w-96 bg-neutral-900/60 border border-neutral-800 rounded-lg" />
          <div className="flex gap-3">
            <div className="h-10 w-28 bg-neutral-900/40 rounded-md" />
            <div className="h-10 w-28 bg-neutral-900/40 rounded-md" />
            <div className="h-10 w-28 bg-neutral-900/40 rounded-md" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-8">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="h-72 bg-neutral-900/40 border border-neutral-800/50 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  </div>
);

// =======================================================================
// --- KOMPONEN UTAMA RacesPage ---
// =======================================================================
const RacesPage = () => {
  useDocumentTitle('Race Calendar');
  const [filter, setFilter] = useState('all');
  const nextRaceRef = useRef(null);

  const { data: races = [], isLoading: loading, error, refetch: fetchAllRaces } = useQuery({
    queryKey: ['races', CURRENT_YEAR],
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const onParentAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', onParentAbort, { once: true });
      }
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(`${API_URL}/api/races/${CURRENT_YEAR}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Failed to fetch. Status: ${response.status}`);
        const data = await response.json();
        if (data.error) throw new Error(data.error);
        return data;
      } finally {
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onParentAbort);
      }
    }
  });

  // Find next upcoming race - single source of truth for the "Next Up" hero
  // banner, the NEXT RACE badge, the countdown, and the scroll target.
  //
  // Bug (pre-fix): the old logic compared `r.date + 'T00:00:00'` (local
  // midnight) against `now`. On race day that is already in the past by
  // midday, so today's "Ongoing" race was skipped and the hero jumped to next
  // weekend - showing "UNITED STATES GRAND PRIX" while the Singapore GP was
  // actually on track.
  //
  // Fix: shared day-level selector. A race happening today wins over one next
  // weekend, and the same object supplies the name, the badge and the timer.
  const nextRace = useMemo(() => resolveNextRace(races), [races]);

  const nextRaceTrackImg = getTrackMap(nextRace);

  // Filter races
  const filteredRaces = useMemo(() => {
    switch (filter) {
      case 'completed': return races.filter((r: Race) => r.status === 'Finished');
      case 'upcoming': return races.filter((r: Race) => r.status === 'Upcoming' || r.status === 'Ongoing');
      default: return races;
    }
  }, [races, filter]);

  // Group by month
  const groupedRaces = useMemo(() => {
    const groups: { key: string; month: string; year: number; races: Race[] }[] = [];
    let currentMonth: string | null = null;
    filteredRaces.forEach((race: Race) => {
      const d = parseRaceDate(race.date);
      const monthKey = `${d.getFullYear()}-${d.getMonth()}`;
      if (monthKey !== currentMonth) {
        currentMonth = monthKey;
        groups.push({
          key: monthKey,
          month: MONTH_NAMES[d.getMonth()],
          year: d.getFullYear(),
          races: [race]
        });
      } else {
        groups[groups.length - 1].races.push(race);
      }
    });
    return groups;
  }, [filteredRaces]);

  // Counts
  const counts = useMemo(() => ({
    all: races.length,
    completed: races.filter((r: Race) => r.status === 'Finished').length,
    upcoming: races.filter((r: Race) => r.status === 'Upcoming' || r.status === 'Ongoing').length,
  }), [races]);

  const scrollToNextRace = () => {
    if (nextRace) {
      const el = document.querySelector(`[data-race-round="${nextRace.round}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Flash animation
        (el.firstChild as HTMLElement)?.classList.add('ring-2', 'ring-red-500');
        setTimeout(() => (el.firstChild as HTMLElement)?.classList.remove('ring-2', 'ring-red-500'), 2000);
      }
    }
  };

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={fetchAllRaces} />;

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans relative">
      {/* Backgrounds */}
      <div className="fixed inset-0 bg-linear-to-b from-red-900/10 via-neutral-950/80 to-neutral-950 pointer-events-none" />

      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10 relative z-10">
        
        {/* Header Section */}
        <section className="mb-10 relative">
          <div className="absolute -left-10 -top-10 w-40 h-40 bg-red-500/20 blur-[70px] rounded-full pointer-events-none" />
          
          <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-6">
            <div>
              <h1 className="text-4xl sm:text-5xl md:text-7xl font-black tracking-tight flex items-center gap-4 italic text-white">
                <Calendar className="text-red-500 shrink-0" size={56} />
                <span>Race <span className=" text-chalk">Calendar</span></span>
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="bg-neutral-900 border border-neutral-700 text-white font-mono font-bold px-4 py-1.5 rounded-lg shadow-inner">
                  SEASON {CURRENT_YEAR}
                </span>
                <SeasonProgress completed={counts.completed} total={counts.all} />
              </div>
            </div>

            {/* Jump to Next Race button */}
            {nextRace && filter === 'all' && (
              <button type="button" onClick={scrollToNextRace}
                className="flex items-center gap-2 px-5 py-2.5 bg-red-600/90 hover:bg-red-500 text-white text-sm font-bold uppercase tracking-wider rounded-md border border-red-500 transition-ui duration-200 whitespace-nowrap self-start xl:self-auto shrink-0">
                <ArrowDown size={16} className="" />
                Jump to Next Race
              </button>
            )}
          </div>
        </section>

        {/* Filter Tabs */}
        <section className="mb-8">
          <FilterTabs active={filter} onChange={setFilter} counts={counts} />
        </section>

        {/* Next Race Hero Banner (only in "all" view) */}
        {nextRace && filter === 'all' && (
          <section className="mb-10" ref={nextRaceRef}>
            <div className="relative overflow-hidden rounded-lg bg-linear-to-r from-red-950/50 via-neutral-900/80 to-neutral-950/80 backdrop-blur-xl border border-red-500/20 p-6 md:p-8">
              {/* Track bg */}
              {nextRaceTrackImg && (
                <img src={nextRaceTrackImg} alt="" aria-hidden="true" width={256} height={180} className="absolute right-4 top-1/2 -translate-y-1/2 w-48 md:w-64 h-auto opacity-[0.07] invert pointer-events-none" />
              )}
              <div className="absolute inset-0 bg-linear-to-r from-red-600/5 to-transparent pointer-events-none" />
              
              <div className="relative z-10 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
                <div className="flex items-center gap-5 min-w-0">
                  <div className="w-14 h-14 rounded-lg bg-red-600/20 border border-red-500/30 flex items-center justify-center shrink-0">
                    <Zap size={24} className="text-red-500" />
                  </div>
                  <div className="min-w-0">
                    <div className={`text-[11px] font-bold uppercase tracking-[0.2em] mb-1 ${nextRace.phase === 'live' ? 'text-red-400' : nextRace.phase === 'race_day' ? 'text-amber-400' : 'text-red-400'}`}>
                      {nextRace.phase === 'live' ? 'Live Now' : nextRace.phase === 'race_day' ? 'Race Day · Today' : 'Next Up'} · Round {nextRace.round}
                    </div>
                    <h2 className="text-2xl md:text-3xl font-black text-white uppercase italic tracking-tight wrap-break-word pr-1">{nextRace.name}</h2>
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-neutral-400 text-sm">
                      <div className="flex items-center gap-1.5">
                        <MapPin size={13} /> {nextRace.location}
                      </div>
                      <span className="text-neutral-600" aria-hidden="true">|</span>
                      <div className="flex items-center gap-1.5">
                        <Calendar size={13} />
                        {formatRaceDay(nextRace.date, { weekday: 'long', month: 'long', day: 'numeric' })}
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <MiniCountdown
                    targetDate={parseRaceDate(countdownTarget(nextRace.date) ?? nextRace.date)}
                    phase={nextRace.phase}
                  />
                  <Link
                    to={`/race/${CURRENT_YEAR}/${nextRace.round}`}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${nextRace.round}`)}
                    onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${nextRace.round}`)}
                    className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-sm font-bold uppercase tracking-wider rounded-md border border-red-500 transition-ui whitespace-nowrap"
                  >
                    View Details
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Race Cards Grid: Grouped by Month */}
        {groupedRaces.length > 0 ? (
          <div className="space-y-2">
            {groupedRaces.map(group => (
              <div key={group.key}>
                <MonthDivider month={group.month} year={group.year} raceCount={group.races.length} />
                <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6 md:gap-8">
                  {group.races.map((race: Race, idx: number) => (
                    <RaceCard
                      key={race.round}
                      race={race}
                      isNextRace={nextRace?.round === race.round}
                      nextRacePhase={nextRace?.phase ?? 'future'}
                      index={idx}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-neutral-900/60 backdrop-blur-xl border border-neutral-800 rounded-lg p-16 text-center flex flex-col items-center mt-8 shadow-2xl">
            <Info size={48} className="text-blue-500 mb-6 " />
            <h3 className="text-3xl font-black text-white mb-3 tracking-tight italic uppercase">
              {filter === 'all' ? 'Schedule Not Available' : `No ${filter === 'completed' ? 'Completed' : 'Upcoming'} Races`}
            </h3>
            <p className="text-neutral-400 max-w-md text-lg">
              {filter === 'all'
                ? `The race calendar for the ${CURRENT_YEAR} season has not been released or could not be loaded.`
                : `No ${filter === 'completed' ? 'completed' : 'upcoming'} races found for the ${CURRENT_YEAR} season.`
              }
            </p>
            {filter !== 'all' && (
              <button type="button" onClick={() => setFilter('all')} className="mt-6 px-6 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-sm font-bold rounded-md transition-ui border border-neutral-700">
                Show All Races
              </button>
            )}
          </div>
        )}

        {/* Back to Top */}
        <div className="flex justify-center mt-16">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2 text-neutral-500 hover:text-neutral-300 text-xs font-bold tracking-normal transition-colors">
            <ChevronDown size={14} className="rotate-180" /> Back to Top
          </button>
        </div>
      </div>
    </div>
  );
};

export default RacesPage;
