import { Race } from '../types/f1';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import ErrorState from '../components/layout/ErrorState';
import {
  Calendar,
  Trophy,
  Clock,
  Info,
  MapPin,
  ChevronDown,
  Zap,
  ArrowDown,
  CheckCircle2,
  Timer,
  ChevronRight,
} from 'lucide-react';
import { CountryFlag } from '../components/ui/CountryFlag';
import { CircuitVectorView } from '../components/ui/CircuitVectorView';
import { DriverPortrait } from '../components/ui/F1Media';
import { Link } from 'react-router-dom';
import { API_URL } from '../config';
import { getTrackMap, getCountryCode } from '../data/trackData';
import { getCircuitSpec } from '../data/circuitSpecs';
import { getCircuitGeometry } from '../data/circuitPaths';
import { getTeamColor } from '../data/teamData';
import { parseRaceDate as parseRaceDateSafe, formatRaceDay } from '../utils/data';
import { resolveNextRace, countdownTarget } from '../utils/nextRace';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CURRENT_YEAR = new Date().getFullYear();

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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
const MiniCountdown = ({
  targetDate,
  phase = 'future',
}: {
  targetDate: Date;
  phase?: 'future' | 'race_day' | 'live';
}) => {
  const targetMs = targetDate.getTime();
  const [timeLeft, setTimeLeft] = useState(() => calcCountdownTime(targetDate));

  useEffect(() => {
    const calcTime = () => calcCountdownTime(new Date(targetMs));
    setTimeLeft(calcTime());
    const interval = setInterval(() => setTimeLeft(calcTime()), 60000);
    return () => clearInterval(interval);
  }, [targetMs]);

  const isPastStart = targetDate.getTime() <= Date.now();
  if (phase === 'live' || isPastStart) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-red-500 motion-safe:animate-pulse" aria-hidden="true" />
        <span className="bg-red-600/20 text-red-300 border border-red-500/40 px-2 py-0.5 rounded-sm text-[11px] font-mono font-black uppercase tracking-widest">
          LIVE NOW
        </span>
      </div>
    );
  }

  if (phase === 'race_day') {
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/50 px-2 py-0.5 rounded-sm text-[11px] font-mono font-black uppercase tracking-widest w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 motion-safe:animate-pulse" aria-hidden="true" />
          TODAY
        </span>
        <div className="flex items-center gap-1.5">
          <Timer size={12} className="text-amber-400" aria-hidden="true" />
          <div className="flex gap-1 text-[11px] font-mono font-bold tracking-wider telemetry-readout">
            {timeLeft.days > 0 && (
              <span className="bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-sm">{timeLeft.days}d</span>
            )}
            <span className="bg-neutral-800 text-neutral-200 px-1.5 py-0.5 rounded-sm">{timeLeft.hours}h</span>
            <span className="bg-neutral-800 text-neutral-200 px-1.5 py-0.5 rounded-sm">{timeLeft.mins}m</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Timer size={12} className="text-red-400" aria-hidden="true" />
      <div className="flex gap-1 text-[11px] font-mono font-bold tracking-wider telemetry-readout">
        {timeLeft.days > 0 && (
          <span className="bg-red-600/20 text-red-300 px-1.5 py-0.5 rounded-sm">{timeLeft.days}d</span>
        )}
        <span className="bg-neutral-800 text-neutral-200 px-1.5 py-0.5 rounded-sm">{timeLeft.hours}h</span>
        <span className="bg-neutral-800 text-neutral-200 px-1.5 py-0.5 rounded-sm">{timeLeft.mins}m</span>
      </div>
    </div>
  );
};

// --- SEASON PROGRESS BAR ---
const SeasonProgress = ({ completed, total }: { completed: number; total: number }) => {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3.5 w-full max-w-md">
      <div className="flex-1 h-2 bg-neutral-900 border border-white/10 rounded-full overflow-hidden">
        <div
          className="h-full bg-red-600 rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs font-mono font-bold text-neutral-300 whitespace-nowrap telemetry-readout">
        {completed}/{total} <span className="text-neutral-400">RACES</span>
      </span>
    </div>
  );
};

// --- FILTER TABS ---
interface RaceFilterCounts {
  all: number;
  completed: number;
  upcoming: number;
  sprints: number;
}

const FilterTabs = ({
  active,
  onChange,
  counts,
}: {
  active: string;
  onChange: (key: string) => void;
  counts: RaceFilterCounts;
}) => {
  const tabs = [
    { key: 'all', label: 'All Races', icon: Calendar, count: counts.all },
    { key: 'completed', label: 'Completed', icon: CheckCircle2, count: counts.completed },
    { key: 'upcoming', label: 'Upcoming', icon: Clock, count: counts.upcoming },
    ...(counts.sprints > 0 ? [{ key: 'sprint', label: 'Sprint', icon: Zap, count: counts.sprints }] : []),
  ];
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter races by status">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          onClick={() => onChange(t.key)}
          className={`group flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
            active === t.key
              ? 'bg-red-600 text-white border border-red-500'
              : 'bg-neutral-900 text-neutral-300 hover:text-white hover:bg-neutral-800 border border-white/10 hover:border-white/25'
          }`}
        >
          <t.icon
            size={13}
            aria-hidden="true"
            className={active === t.key ? 'text-white' : 'text-neutral-400 group-hover:text-neutral-200'}
          />
          <span>{t.label}</span>
          <span
            className={`px-1.5 py-0.5 rounded-xs text-[11px] font-mono telemetry-readout ${
              active === t.key ? 'bg-white/20 text-white' : 'bg-neutral-950 text-neutral-300'
            }`}
          >
            {t.count}
          </span>
        </button>
      ))}
    </div>
  );
};

// --- MONTH DIVIDER ---
const MonthDivider = ({
  month,
  year,
  raceCount,
  hasSprint,
}: {
  month: string;
  year: number;
  raceCount: number;
  hasSprint: boolean;
}) => (
  <div className="col-span-full flex items-center gap-3.5 py-3">
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-red-600/15 border border-red-500/30 flex items-center justify-center shrink-0">
        <Calendar size={16} className="text-red-400" aria-hidden="true" />
      </div>
      <div>
        <div className="flex items-center gap-2">
          <h3 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight italic font-display">
            {month}
          </h3>
          {hasSprint && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs bg-amber-500/15 border border-amber-400/35 text-[9px] font-mono font-black uppercase tracking-wider text-amber-300">
              <Zap size={9} aria-hidden="true" />
              Sprint
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono text-neutral-400 tracking-widest telemetry-readout">
          {raceCount} RACE{raceCount > 1 ? 'S' : ''} · {year}
        </span>
      </div>
    </div>
    <div className="flex-1 h-px bg-white/10" aria-hidden="true" />
  </div>
);

function isRaceFinishedStatus(status?: string): boolean {
  const normalized = String(status ?? '').trim().toLowerCase();
  return normalized === 'finished' || normalized === 'completed';
}

function getStatusConfig(status: string) {
  switch (String(status ?? '').trim().toLowerCase()) {
    case 'finished':
    case 'completed':
      return { classes: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30', label: 'COMPLETED', dot: 'bg-emerald-400' };
    case 'race day':
      return { classes: 'bg-amber-500/20 text-amber-300 border-amber-500/45', label: 'TODAY', dot: 'bg-amber-400 motion-safe:animate-pulse' };
    case 'ongoing':
      return { classes: 'bg-red-600/20 text-red-300 border-red-500/45', label: 'LIVE', dot: 'bg-red-500 motion-safe:animate-pulse' };
    case 'upcoming':
    case 'scheduled':
      return { classes: 'bg-neutral-900 text-neutral-300 border-white/15', label: 'UPCOMING', dot: 'bg-neutral-400' };
    default:
      return { classes: 'bg-neutral-900 text-neutral-300 border-white/15', label: status, dot: 'bg-neutral-400' };
  }
}

// --- WIDE FEATURE CARD FOR SINGLE-RACE MONTHS (e.g. August · Dutch GP R12) ---
const SingleRaceFeatureCard = ({
  race,
  isNextRace,
  nextRacePhase = 'future',
}: {
  race: Race;
  isNextRace: boolean;
  nextRacePhase?: 'future' | 'race_day' | 'live';
}) => {
  const raceDate = parseRaceDate(countdownTarget(race.date) ?? race.date);
  const formattedDate = raceDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const trackImage = getTrackMap(race);
  const flagCode = getCountryCode(race);
  const winnerTeamColor = race.winner_team ? getTeamColor(race.winner_team) : '#e10600';
  const circuitSpec = getCircuitSpec(race.location || race.name);
  const circuitLookup = {
    round: race.round,
    name: race.name,
    location: race.location,
    country: race.country,
  };
  const hasVectorGeom = Boolean(getCircuitGeometry(circuitLookup));

  const effectiveStatus =
    isNextRace && nextRacePhase === 'race_day'
      ? 'Race Day'
      : isNextRace && nextRacePhase === 'live'
        ? 'Ongoing'
        : race.status;
  const statusConfig = getStatusConfig(effectiveStatus);

  return (
    <Link
      to={`/race/${CURRENT_YEAR}/${race.round}`}
      viewTransition
      onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
      onFocus={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
      onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${race.round}`)}
      className="block group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 rounded-2xl"
      data-race-round={race.round}
      data-layout="single-race-feature"
    >
      <div
        className={`relative pit-panel pit-panel-interactive rounded-2xl p-5 sm:p-6 overflow-hidden ${
          isNextRace ? 'border-red-500/60 ring-1 ring-red-500/25' : ''
        }`}
      >
        <div
          className="h-0.5 w-full absolute top-0 left-0 right-0"
          style={{
            backgroundColor: isNextRace
              ? '#e10600'
              : isRaceFinishedStatus(race.status) && race.winner_team
                ? winnerTeamColor
                : 'rgba(255,255,255,0.14)',
          }}
          aria-hidden="true"
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left 7 Columns: Identity, Sprint/Status Badges, Winner/Countdown */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="bg-red-600 -skew-x-12 px-2.5 py-1 border border-red-500">
                  <span className="skew-x-12 block text-white font-mono font-black text-xs telemetry-readout">
                    R{String(race.round).padStart(2, '0')}
                  </span>
                </div>

                <div className={`px-2.5 py-1 text-[10px] font-mono font-black uppercase rounded-sm border inline-flex items-center gap-1.5 tracking-widest ${statusConfig.classes}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} aria-hidden="true" />
                  <span>{statusConfig.label}</span>
                </div>

                {race.is_sprint && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-amber-500/15 border border-amber-400/45 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
                    <Zap size={10} aria-hidden="true" />
                    Sprint Weekend
                  </span>
                )}

                {isNextRace && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-red-600 text-white text-[10px] font-mono font-black uppercase tracking-wider">
                    <Zap size={10} aria-hidden="true" />
                    Next Race
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {flagCode ? (
                  <CountryFlag
                    code={flagCode}
                    alt={`${race.country || race.location || race.name} flag`}
                    className="w-9 h-auto rounded-xs shrink-0"
                  />
                ) : (
                  <div className="w-9 h-6 bg-neutral-800 rounded-xs shrink-0" />
                )}
                <h3 className="font-black text-white text-2xl sm:text-3xl leading-tight uppercase italic tracking-tight group-hover:text-red-400 transition-colors font-display">
                  {race.name}
                </h3>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-300">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={12} className="text-red-400" aria-hidden="true" />
                  {race.circuit || circuitSpec.circuitName} ({race.location})
                </span>
                <span className="text-neutral-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-neutral-400 telemetry-readout">
                  <Calendar size={12} aria-hidden="true" />
                  {formattedDate}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              {isRaceFinishedStatus(race.status) ? (
                race.winner ? (
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      <DriverPortrait
                        codeOrName={race.winner}
                        name={race.winner}
                        teamColor={winnerTeamColor}
                        variant="avatar"
                        decorative
                        className="w-10 h-10 ring-1 ring-amber-400/50"
                      />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-neutral-950 border border-amber-400/60 flex items-center justify-center"
                        aria-hidden="true"
                      >
                        <Trophy size={9} className="text-amber-400" />
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-neutral-400 block">
                        Race Winner
                      </span>
                      <span className="font-black text-white text-lg uppercase italic leading-tight block">
                        {race.winner}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: winnerTeamColor }} aria-hidden="true" />
                        <span className="text-xs text-neutral-400 font-bold uppercase tracking-wider">
                          {race.winner_team}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <span className="text-neutral-400 text-xs font-mono font-bold uppercase">
                    Results Pending...
                  </span>
                )
              ) : isNextRace ? (
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-neutral-400 block mb-1.5">
                    {nextRacePhase === 'race_day'
                      ? 'Race Day · Starts Soon'
                      : nextRacePhase === 'live'
                        ? 'Race In Progress'
                        : 'Race Starts In'}
                  </span>
                  <MiniCountdown targetDate={raceDate} phase={nextRacePhase} />
                </div>
              ) : (
                <div className="text-neutral-400 text-xs font-mono font-bold flex items-center gap-2">
                  <Clock size={13} aria-hidden="true" /> Awaiting Race Weekend
                </div>
              )}

              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-neutral-200 group-hover:text-red-400 transition-colors">
                Open Weekend Telemetry
                <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Right 5 Columns: Dedicated Circuit Outline & Specs Stage */}
          <div className="lg:col-span-5 rounded-xl bg-neutral-950 border border-white/10 p-4 flex flex-col justify-between gap-3">
            <div className="relative flex items-center justify-center min-h-[130px] w-full">
              {hasVectorGeom ? (
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode="Tracking"
                  tone="red"
                  fallbackImg={trackImage}
                  showCornerFunFact={false}
                  interactiveCorners={false}
                  className="w-full h-[135px]"
                />
              ) : race.circuit_svg?.path ? (
                <svg
                  viewBox={race.circuit_svg.viewBox || '0 0 500 500'}
                  className="w-full h-[130px] max-w-[260px]"
                  role="img"
                  aria-label={`${race.location || race.name} circuit outline`}
                >
                  <path
                    d={race.circuit_svg.path}
                    fill="none"
                    stroke="#eef0f2"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : trackImage ? (
                <img
                  src={trackImage}
                  alt={`${race.location || race.name} track layout`}
                  width={240}
                  height={130}
                  loading="lazy"
                  decoding="async"
                  className="max-h-[125px] w-auto object-contain opacity-80 invert"
                />
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/10 text-center">
              <div>
                <span className="block text-[9px] font-mono uppercase tracking-wider text-neutral-400">Length</span>
                <span className="font-mono text-xs font-black text-white telemetry-readout">{circuitSpec.length}</span>
              </div>
              <div>
                <span className="block text-[9px] font-mono uppercase tracking-wider text-neutral-400">Turns</span>
                <span className="font-mono text-xs font-black text-white telemetry-readout">{circuitSpec.turns}</span>
              </div>
              <div>
                <span className="block text-[9px] font-mono uppercase tracking-wider text-neutral-400">Laps</span>
                <span className="font-mono text-xs font-black text-white telemetry-readout">{circuitSpec.laps}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
};

// --- STANDARD RACE CARD ---
const RaceCard = ({
  race,
  isNextRace,
  nextRacePhase = 'future',
  index,
}: {
  race: Race;
  isNextRace: boolean;
  nextRacePhase?: 'future' | 'race_day' | 'live';
  index: number;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const raceDate = parseRaceDate(countdownTarget(race.date) ?? race.date);
  const formattedDate = raceDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const trackImage = getTrackMap(race);
  const flagCode = getCountryCode(race);
  const winnerTeamColor = race.winner_team ? getTeamColor(race.winner_team) : '#333';

  const effectiveStatus =
    isNextRace && nextRacePhase === 'race_day'
      ? 'Race Day'
      : isNextRace && nextRacePhase === 'live'
        ? 'Ongoing'
        : race.status;
  const statusConfig = getStatusConfig(effectiveStatus);

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: shouldReduceMotion ? 0 : 0.28,
        delay: shouldReduceMotion ? 0 : Math.min(index * 0.04, 0.3),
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
        className="block h-full group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 rounded-2xl"
        data-race-round={race.round}
      >
        <div
          className={`relative pit-panel pit-panel-interactive rounded-2xl p-5 flex flex-col justify-between h-full overflow-hidden ${
            isNextRace
              ? 'border-red-500/60 ring-1 ring-red-500/25'
              : race.status === 'Ongoing'
                ? 'border-red-500/40'
                : ''
          }`}
        >
          <div
            className="h-0.5 w-full absolute top-0 left-0 right-0"
            style={{
              backgroundColor: isNextRace
                ? '#e10600'
                : isRaceFinishedStatus(race.status) && race.winner_team
                  ? winnerTeamColor
                  : 'rgba(255,255,255,0.12)',
            }}
            aria-hidden="true"
          />

          {isNextRace && (
            <div className="absolute top-0 right-0">
              <div className="bg-red-600 text-white text-[10px] font-mono font-black uppercase tracking-widest px-2.5 py-1 rounded-bl-md flex items-center gap-1">
                <Zap size={10} aria-hidden="true" /> NEXT RACE
              </div>
            </div>
          )}

          {/* Subtle Track Watermark (backend SVG preferred for new circuits like Madrid) */}
          {race.circuit_svg?.path ? (
            <svg
              viewBox={race.circuit_svg.viewBox || '0 0 500 500'}
              aria-hidden="true"
              className="absolute right-3 bottom-3 w-20 h-14 opacity-20 group-hover:opacity-40 pointer-events-none transition-opacity"
            >
              <path
                d={race.circuit_svg.path}
                fill="none"
                stroke="#eef0f2"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : trackImage ? (
            <img
              src={trackImage}
              alt=""
              aria-hidden="true"
              width={64}
              height={44}
              loading="lazy"
              decoding="async"
              className="absolute right-3 bottom-3 w-16 h-auto opacity-25 group-hover:opacity-45 pointer-events-none transition-opacity invert"
            />
          ) : null}

          <div className="relative z-10 flex flex-col justify-between h-full gap-4">
            <div>
              {/* Header: Flag, Name, Round Badge */}
              <div className="flex justify-between items-start gap-2 mb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 mb-1.5">
                    {flagCode ? (
                      <CountryFlag
                        code={flagCode}
                        alt={`${race.country || race.location || race.name} flag`}
                        className="w-7 h-auto rounded-xs shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-4 bg-neutral-800 rounded-xs shrink-0" />
                    )}
                    {race.is_sprint && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs bg-amber-500/15 border border-amber-400/40 text-[9px] font-mono font-black uppercase tracking-wider text-amber-300">
                        <Zap size={9} aria-hidden="true" /> SPRINT
                      </span>
                    )}
                  </div>
                  <h3 className="font-black text-white text-lg leading-snug uppercase italic tracking-tight group-hover:text-red-400 transition-colors">
                    {race.name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-medium mt-1">
                    <MapPin size={12} aria-hidden="true" /> {race.location}
                  </div>
                </div>

                <div className="shrink-0 bg-red-600 -skew-x-12 px-2.5 py-1 border border-red-500">
                  <div className="skew-x-12 text-white font-mono font-black text-xs telemetry-readout">
                    R{String(race.round).padStart(2, '0')}
                  </div>
                </div>
              </div>

              {/* Date & Status */}
              <div className="flex justify-between items-center gap-2 border-y border-white/10 py-2.5">
                <div className="flex items-center gap-1.5 text-neutral-200 font-mono text-xs font-bold telemetry-readout">
                  <Calendar size={13} className="text-red-400" aria-hidden="true" />
                  {formattedDate}
                </div>
                <div
                  className={`px-2 py-0.5 text-[10px] font-mono font-black uppercase rounded-sm border inline-flex items-center gap-1.5 tracking-wider ${statusConfig.classes}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} aria-hidden="true" />
                  <span>{statusConfig.label}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pr-16">
              {isRaceFinishedStatus(race.status) ? (
                race.winner ? (
                  <>
                    <div className="text-[10px] text-neutral-400 font-mono font-bold uppercase tracking-widest">
                      Race Winner
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="relative shrink-0">
                        <DriverPortrait
                          codeOrName={race.winner}
                          name={race.winner}
                          teamColor={winnerTeamColor}
                          variant="avatar"
                          decorative
                          className="w-9 h-9 ring-1 ring-amber-400/45"
                        />
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-neutral-950 border border-amber-400/60 flex items-center justify-center"
                          aria-hidden="true"
                        >
                          <Trophy size={9} className="text-amber-400" />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="font-black text-white text-sm sm:text-base uppercase italic leading-tight block truncate">
                          {race.winner}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: winnerTeamColor }} aria-hidden="true" />
                          <span className="text-[11px] text-neutral-400 font-bold uppercase tracking-wider truncate">
                            {race.winner_team}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-neutral-400 text-xs font-mono font-bold uppercase">
                    Results Pending...
                  </div>
                )
              ) : isNextRace ? (
                <div>
                  <div className="text-[10px] text-neutral-400 font-mono font-bold uppercase tracking-widest mb-1.5">
                    {nextRacePhase === 'race_day'
                      ? 'Race Day · Starts Soon'
                      : nextRacePhase === 'live'
                        ? 'Race In Progress'
                        : 'Race Starts In'}
                  </div>
                  <MiniCountdown targetDate={raceDate} phase={nextRacePhase} />
                </div>
              ) : (
                <div className="text-neutral-400 text-xs font-mono font-medium flex items-center gap-1.5">
                  <Clock size={12} aria-hidden="true" /> Awaiting Race Day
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
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 relative z-10">
      <div className="motion-safe:animate-pulse space-y-6">
        <div className="h-44 pit-panel rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 pit-panel rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  </div>
);

// =======================================================================
// --- MAIN RacesPage ---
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
        return Array.isArray(data) ? data : data?.races ?? [];
      } finally {
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onParentAbort);
      }
    },
  });

  const nextRace = useMemo(() => resolveNextRace(races), [races]);
  const nextRaceRecord = useMemo(
    () => (nextRace ? races.find((r: Race) => r.round === nextRace.round) : undefined),
    [races, nextRace],
  );
  const nextRaceTrackImg = getTrackMap(nextRace);

  const filteredRaces = useMemo(() => {
    switch (filter) {
      case 'completed':
        return races.filter((r: Race) => isRaceFinishedStatus(r.status));
      case 'upcoming':
        return races.filter((r: Race) => !isRaceFinishedStatus(r.status));
      case 'sprint':
        return races.filter((r: Race) => Boolean(r.is_sprint));
      default:
        return races;
    }
  }, [races, filter]);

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
          races: [race],
        });
      } else {
        groups[groups.length - 1].races.push(race);
      }
    });
    return groups;
  }, [filteredRaces]);

  const counts = useMemo<RaceFilterCounts>(
    () => ({
      all: races.length,
      completed: races.filter((r: Race) => isRaceFinishedStatus(r.status)).length,
      upcoming: races.filter((r: Race) => !isRaceFinishedStatus(r.status)).length,
      sprints: races.filter((r: Race) => Boolean(r.is_sprint)).length,
    }),
    [races],
  );

  const scrollToNextRace = () => {
    if (nextRace) {
      const el = document.querySelector(`[data-race-round="${nextRace.round}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        (el.firstChild as HTMLElement)?.classList.add('ring-2', 'ring-red-500');
        setTimeout(() => (el.firstChild as HTMLElement)?.classList.remove('ring-2', 'ring-red-500'), 2000);
      }
    }
  };

  if (loading) return <LoadingSkeleton />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={fetchAllRaces} />;

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans relative">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-7 relative z-10 space-y-6">
        {/* TOP SPLIT COMMAND DECK: CALENDAR CONTROLS + NEXT GP SPOTLIGHT */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <section
            className={`${
              nextRace && filter === 'all' ? 'xl:col-span-5' : 'xl:col-span-12'
            } pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden flex flex-col justify-between`}
          >
            <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />

            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                  <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
                    FIA World Championship Schedule
                  </span>
                </div>
                <span className="bg-neutral-900 border border-white/15 text-white font-mono text-[11px] font-bold px-2.5 py-1 rounded-md telemetry-readout">
                  SEASON {CURRENT_YEAR}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-black tracking-tight flex items-center gap-3 italic text-white font-display uppercase">
                <span>
                  Race <span className="text-neutral-300">Calendar</span>
                </span>
              </h1>

              <div className="mt-4">
                <SeasonProgress completed={counts.completed} total={counts.all} />
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <FilterTabs active={filter} onChange={setFilter} counts={counts} />

              {nextRace && filter === 'all' && (
                <button
                  type="button"
                  onClick={scrollToNextRace}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white text-xs font-mono font-bold uppercase tracking-wider rounded-lg border border-white/15 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ArrowDown size={13} className="text-red-400" aria-hidden="true" />
                  Jump to Next
                </button>
              )}
            </div>
          </section>

          {nextRace && filter === 'all' && (
            <section className="xl:col-span-7 flex flex-col" ref={nextRaceRef}>
              <div className="relative overflow-hidden rounded-2xl pit-panel border-red-500/35 p-5 sm:p-6 flex-1 flex flex-col justify-between">
                <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
                {nextRaceTrackImg && (
                  <img
                    src={nextRaceTrackImg}
                    alt=""
                    aria-hidden="true"
                    width={220}
                    height={150}
                    className="absolute right-4 top-1/2 -translate-y-1/2 w-40 md:w-52 h-auto opacity-[0.09] invert pointer-events-none"
                  />
                )}

                <div className="relative z-10 flex flex-col justify-between h-full gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span
                          className={`text-[11px] font-mono font-black uppercase tracking-[0.2em] ${
                            nextRace.phase === 'race_day' ? 'text-amber-300' : 'text-red-400'
                          }`}
                        >
                          {nextRace.phase === 'live'
                            ? 'Live Now'
                            : nextRace.phase === 'race_day'
                              ? 'Race Day · Today'
                              : 'Next Up'}{' '}
                          · Round {nextRace.round}
                        </span>
                        {nextRaceRecord?.is_sprint && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
                            <Zap size={10} aria-hidden="true" /> Sprint Weekend
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl sm:text-3xl font-black text-white uppercase italic tracking-tight wrap-break-word pr-1 font-display">
                        {nextRace.name}
                      </h2>

                      <div className="flex flex-wrap items-center gap-3 mt-1.5 text-neutral-300 text-xs sm:text-sm font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin size={13} className="text-red-400" aria-hidden="true" />
                          {nextRace.location}
                        </span>
                        <span className="text-neutral-600" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                          <Calendar size={13} className="text-neutral-400" aria-hidden="true" />
                          {formatRaceDay(nextRace.date, { weekday: 'long', month: 'long', day: 'numeric' })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                    <MiniCountdown
                      targetDate={parseRaceDate(countdownTarget(nextRace.date) ?? nextRace.date)}
                      phase={nextRace.phase}
                    />
                    <Link
                      to={`/race/${CURRENT_YEAR}/${nextRace.round}`}
                      viewTransition
                      onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${nextRace.round}`)}
                      onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${nextRace.round}`)}
                      className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-black uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* ADAPTIVE PIT-WALL MONTH MATRIX (Balanced Feature Cards for Single-Race Months) */}
        {groupedRaces.length > 0 ? (
          <div className="space-y-5">
            {groupedRaces.map((group) => {
              const hasSprint = group.races.some((r) => Boolean(r.is_sprint));
              const isSingleRaceMonth = group.races.length === 1;
              const gridColsClass =
                group.races.length === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : group.races.length === 3
                    ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                    : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4';

              return (
                <div key={group.key}>
                  <MonthDivider
                    month={group.month}
                    year={group.year}
                    raceCount={group.races.length}
                    hasSprint={hasSprint}
                  />

                  {isSingleRaceMonth ? (
                    <SingleRaceFeatureCard
                      race={group.races[0]}
                      isNextRace={nextRace?.round === group.races[0].round}
                      nextRacePhase={nextRace?.phase ?? 'future'}
                    />
                  ) : (
                    <div className={`grid ${gridColsClass} gap-5`}>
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
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="pit-panel rounded-2xl p-12 text-center flex flex-col items-center mt-6">
            <Info size={40} className="text-neutral-500 mb-4" aria-hidden="true" />
            <h3 className="text-2xl font-black text-white mb-2 tracking-tight italic uppercase">
              {filter === 'all' ? 'Schedule Not Available' : `No ${filter} Races`}
            </h3>
            <p className="text-neutral-400 max-w-md text-sm">
              {filter === 'all'
                ? `The race calendar for the ${CURRENT_YEAR} season has not been released or could not be loaded.`
                : `No matching ${filter} races found for the ${CURRENT_YEAR} season.`}
            </p>
            {filter !== 'all' && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="mt-5 px-5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded-lg transition-colors border border-white/10 cursor-pointer"
              >
                Show All Races
              </button>
            )}
          </div>
        )}

        {/* Back to Top */}
        <div className="flex justify-center pt-6">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="min-h-9 px-4 py-2 rounded-lg bg-neutral-900/90 hover:bg-neutral-800 border border-white/10 hover:border-white/20 inline-flex items-center gap-2 text-neutral-300 hover:text-white text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <ChevronDown size={14} className="rotate-180" aria-hidden="true" /> Back to Top
          </button>
        </div>
      </div>
    </div>
  );
};

export default RacesPage;
