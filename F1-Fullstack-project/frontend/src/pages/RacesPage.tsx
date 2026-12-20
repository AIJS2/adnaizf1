import { Race } from '../types/f1';
import { useState, useEffect, useRef, useMemo, type CSSProperties } from 'react';
import ErrorState from '../components/layout/ErrorState';
import { useQuery } from '@tanstack/react-query';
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
import { getTeamColor, getDriverPortraitUrl } from '../data/teamData';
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
        <span className="bg-red-600/20 text-red-300 border border-red-500/40 px-2 py-0.5 rounded-xs text-[11px] font-mono font-black uppercase tracking-widest">
          LIVE NOW
        </span>
      </div>
    );
  }

  if (phase === 'race_day') {
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/50 px-2 py-0.5 rounded-xs text-[11px] font-mono font-black uppercase tracking-widest w-fit">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
          TODAY
        </span>
        <div className="flex items-center gap-1.5">
          <Timer size={12} className="text-amber-400" aria-hidden="true" />
          <div className="flex gap-1 text-[11px] font-mono font-bold tracking-wider telemetry-readout">
            {timeLeft.days > 0 && (
              <span className="bg-amber-500/15 border border-amber-500/35 text-amber-300 px-1.5 py-0.5 rounded-xs">{timeLeft.days}d</span>
            )}
            <span className="bg-[#08090b] border border-white/10 text-neutral-200 px-1.5 py-0.5 rounded-xs">{timeLeft.hours}h</span>
            <span className="bg-[#08090b] border border-white/10 text-neutral-200 px-1.5 py-0.5 rounded-xs">{timeLeft.mins}m</span>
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
          <span className="bg-red-600/15 border border-red-500/35 text-red-300 px-1.5 py-0.5 rounded-xs">{timeLeft.days}d</span>
        )}
        <span className="bg-[#08090b] border border-white/10 text-neutral-200 px-1.5 py-0.5 rounded-xs">{timeLeft.hours}h</span>
        <span className="bg-[#08090b] border border-white/10 text-neutral-200 px-1.5 py-0.5 rounded-xs">{timeLeft.mins}m</span>
      </div>
    </div>
  );
};

// --- SEASON PROGRESS BAR ---
const SeasonProgress = ({ races, nextRound }: { races: Race[]; nextRound?: number | string | null }) => {
  const completed = races.filter((r) => isRaceFinishedStatus(r.status)).length;
  const total = races.length;
  const hasSprints = races.some((r) => Boolean(r.is_sprint));
  return (
    <div className="w-full max-w-2xl">
      <div className="mb-2 flex items-baseline justify-between gap-3 text-xs text-neutral-400">
        <span>
          <strong className="font-black tabular-nums text-chalk">{completed}</strong>
          <span className="tabular-nums"> of {total} rounds run</span>
        </span>
        {hasSprints && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-[3px] w-[3px] bg-chalk" aria-hidden="true" />
            Sprint weekend
          </span>
        )}
      </div>
      <div className="season-progress" aria-hidden="true">
        {races.map((r, idx) => {
          const done = isRaceFinishedStatus(r.status);
          const isNext = nextRound != null && String(r.round) === String(nextRound);
          return (
            <span
              key={`${r.round}-${r.name}`}
              title={`R${r.round} ${r.name}${r.winner ? `: won by ${r.winner}` : ''}`}
              data-state={done ? 'done' : isNext ? 'next' : 'todo'}
              data-latest={done && idx === completed - 1 ? true : undefined}
              data-final={idx === total - 1 ? true : undefined}
              data-sprint={r.is_sprint ? true : undefined}
            />
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] font-semibold tabular-nums text-neutral-500" aria-hidden="true">
        <span>R1</span>
        <span>R{total}</span>
      </div>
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
  const hasOddTabCount = tabs.length % 2 === 1;
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-1.5" role="tablist" aria-label="Filter races by status">
      {tabs.map((t, idx) => (
        <button
          key={t.key}
          id={`races-filter-tab-${t.key}`}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          aria-controls="races-calendar-tabpanel"
          onClick={() => onChange(t.key)}
          className={`bc-button group inline-flex min-h-11 sm:min-h-9 items-center justify-center sm:justify-start gap-1.5 px-3.5 sm:px-4 text-[11px] font-bold border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
            hasOddTabCount && idx === tabs.length - 1 ? 'col-span-2 sm:col-span-1' : ''
          } ${
            active === t.key
              ? 'bg-red-600 text-white border-red-500'
              : 'bg-neutral-850 text-neutral-300 hover:text-white border-transparent hover:bg-neutral-800'
          }`}
        >
          <t.icon
            size={13}
            aria-hidden="true"
            className={`shrink-0 ${active === t.key ? 'text-white' : 'text-neutral-400 group-hover:text-neutral-200'}`}
          />
          <span>{t.label}</span>
          <span
            className={`px-1.5 py-0.5 text-[10px] font-black tabular-nums telemetry-readout shrink-0 ${
              active === t.key ? 'bg-black/25 text-white' : 'bg-white/[0.06] text-neutral-300'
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
  <div className="col-span-full flex items-center gap-4 pb-4 pt-6">
    <span className="h-8 w-2 shrink-0 -skew-x-12 bg-red-600" aria-hidden="true" />
    <div className="shrink-0">
      <h3 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tight italic font-display leading-none">
        {month}
      </h3>
      <span className="mt-1 block text-xs text-neutral-400 tabular-nums">
        {raceCount} race{raceCount > 1 ? 's' : ''} in {year}
        {hasSprint ? ', with a sprint weekend' : ''}
      </span>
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
      return { classes: 'bg-amber-500/20 text-amber-300 border-amber-500/45', label: 'TODAY', dot: 'bg-amber-400' };
    case 'ongoing':
      return { classes: 'bg-red-600/20 text-red-300 border-red-500/45', label: 'LIVE', dot: 'bg-red-500 motion-safe:animate-pulse' };
    case 'upcoming':
    case 'scheduled':
      return { classes: 'bg-[#08090b] text-neutral-300 border-white/15', label: 'UPCOMING', dot: 'bg-neutral-400' };
    default:
      return { classes: 'bg-[#08090b] text-neutral-300 border-white/15', label: status, dot: 'bg-neutral-400' };
  }
}

// --- WEEKEND TIMETABLE (sessions in the viewer's local time) ---
type RaceWithSessions = Race & {
  fp1_date?: string | null;
  fp2_date?: string | null;
  fp3_date?: string | null;
  sprint_quali_date?: string | null;
  sprint_date?: string | null;
  quali_date?: string | null;
};

const WeekendTimetable = ({ race }: { race: Race }) => {
  const r = race as RaceWithSessions;
  const raw: { label: string; date?: string | null; isRace?: boolean }[] = [
    { label: 'Practice 1', date: r.fp1_date },
    { label: r.is_sprint ? 'Sprint Quali' : 'Practice 2', date: r.is_sprint ? r.sprint_quali_date ?? r.fp2_date : r.fp2_date },
    { label: r.is_sprint ? 'Sprint' : 'Practice 3', date: r.is_sprint ? r.sprint_date ?? r.fp3_date : r.fp3_date },
    { label: 'Qualifying', date: r.quali_date },
    { label: 'Race', date: r.date, isRace: true },
  ];
  const now = Date.now();
  const sessions = raw
    .map((s) => {
      if (!s.date) return null;
      const hasTime = /T\d{2}:/.test(s.date);
      const d = hasTime ? new Date(s.date) : parseRaceDate(s.date);
      if (Number.isNaN(d.getTime())) return null;
      return {
        ...s,
        day: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }),
        time: hasTime ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null,
        past: hasTime ? d.getTime() < now : isRaceFinishedStatus(r.status),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  if (sessions.length < 2) return null;

  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-neutral-400">Weekend schedule, your local time</p>
      <ol
        className="wk-grid grid gap-px bg-white/[0.07] border border-white/[0.07]"
        style={{ '--wk-cols': sessions.length } as CSSProperties}
      >
        {sessions.map((s) => (
          <li
            key={s.label}
            className={`relative bg-[#0d1014] px-3 py-2.5 ${s.isRace && sessions.length % 2 === 1 ? 'col-span-2 sm:col-span-1' : ''}`}
          >
            {s.isRace && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-red-600" />}
            <span className={`block text-[11px] font-black italic uppercase tracking-wide ${s.isRace ? 'text-chalk' : s.past ? 'text-neutral-500' : 'text-neutral-300'}`}>
              {s.label}
            </span>
            <span className={`mt-0.5 block text-sm font-black tabular-nums ${s.past && !s.isRace ? 'text-neutral-400' : 'text-chalk'}`}>
              {s.day}
            </span>
            <span className="block text-xs tabular-nums text-neutral-500">{s.time ?? 'Race day'}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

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
      className="block group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 rounded-xs"
      data-race-round={race.round}
      data-layout="single-race-feature"
    >
      <div
        className="relative bc-card p-4 sm:p-6 overflow-hidden"
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: isNextRace
              ? '#e10600'
              : isRaceFinishedStatus(race.status) && race.winner_team
                ? winnerTeamColor
                : 'rgba(255,255,255,0.14)',
          }}
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left 7 Columns: Identity, Sprint/Status Badges, Winner/Countdown */}
          <div className="lg:col-span-8 flex flex-col justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="bg-red-600 -skew-x-12 px-2.5 py-1 border border-red-500">
                  <span className="skew-x-12 block text-white font-mono font-black text-xs telemetry-readout">
                    R{String(race.round).padStart(2, '0')}
                  </span>
                </div>

                <div className={`px-2.5 py-1 text-[10px] font-mono font-black uppercase rounded-xs border inline-flex items-center gap-1.5 tracking-widest ${statusConfig.classes}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} aria-hidden="true" />
                  <span>{statusConfig.label}</span>
                </div>

                {race.is_sprint && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs bg-amber-500/15 border border-amber-400/45 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
                    <Zap size={10} aria-hidden="true" />
                    Sprint Weekend
                  </span>
                )}

                {isNextRace && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs bg-red-600 text-white text-[10px] font-mono font-black uppercase tracking-wider">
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

            <WeekendTimetable race={race} />

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              {isRaceFinishedStatus(race.status) ? (
                race.winner ? (
                  <div className="flex items-center gap-3">
                    {getDriverPortraitUrl(race.winner, 'front') ? (
                      <span
                        aria-hidden="true"
                        className="portrait-fade relative h-20 w-16 shrink-0 overflow-hidden"
                        style={{ background: `linear-gradient(180deg, ${winnerTeamColor}66, ${winnerTeamColor}10)` }}
                      >
                        <img
                          src={getDriverPortraitUrl(race.winner, 'front') ?? undefined}
                          alt=""
                          width={60}
                          height={75}
                          loading="lazy"
                          className="absolute left-1/2 top-1 w-[60px] -translate-x-1/2"
                        />
                      </span>
                    ) : (
                      <DriverPortrait
                        codeOrName={race.winner}
                        name={race.winner}
                        teamColor={winnerTeamColor}
                        variant="avatar"
                        decorative
                        className="w-10 h-10 ring-1 ring-amber-400/50"
                      />
                    )}
                    <div>
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-400">
                        <Trophy size={11} className="text-amber-400" aria-hidden="true" />
                        Race winner
                      </span>
                      <span className="font-black text-white text-xl uppercase italic leading-tight block">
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
          <div className="lg:col-span-4 lt-map border border-white/[0.07] flex flex-col justify-between overflow-hidden">
            <div className="relative flex h-[210px] items-center justify-center w-full overflow-hidden p-3">
              {hasVectorGeom ? (
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode="Tracking"
                  tone="red"
                  fallbackImg={trackImage}
                  showCornerFunFact={false}
                  interactiveCorners={false}
                  className="w-full h-full max-h-[190px]"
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

            <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 bg-[#0b0d10] text-center">
              <div className="py-2 px-2">
                <span className="block text-[9px] font-mono uppercase tracking-wider text-neutral-400">Length</span>
                <span className="font-mono text-xs font-black text-white telemetry-readout">{circuitSpec.length}</span>
              </div>
              <div className="py-2 px-2">
                <span className="block text-[9px] font-mono uppercase tracking-wider text-neutral-400">Turns</span>
                <span className="font-mono text-xs font-black text-white telemetry-readout">{circuitSpec.turns}</span>
              </div>
              <div className="py-2 px-2">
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
}: {
  race: Race;
  isNextRace: boolean;
  nextRacePhase?: 'future' | 'race_day' | 'live';
  index?: number;
}) => {
  const raceDate = parseRaceDate(countdownTarget(race.date) ?? race.date);
  const formattedDate = raceDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const trackImage = getTrackMap(race);
  const flagCode = getCountryCode(race);
  const isFinished = isRaceFinishedStatus(race.status);
  const winnerTeamColor = race.winner_team ? getTeamColor(race.winner_team) : '#8b939f';
  const winnerPortrait = isFinished && race.winner ? getDriverPortraitUrl(race.winner, 'front') : null;
  const accentColor = isNextRace ? '#e10600' : isFinished && race.winner_team ? winnerTeamColor : 'rgba(255,255,255,0.14)';

  const effectiveStatus =
    isNextRace && nextRacePhase === 'race_day'
      ? 'Race Day'
      : isNextRace && nextRacePhase === 'live'
        ? 'Ongoing'
        : race.status;
  const statusConfig = getStatusConfig(effectiveStatus);

  return (
    <div className="h-full">
      <Link
        to={`/race/${CURRENT_YEAR}/${race.round}`}
        viewTransition
        onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
        onFocus={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
        onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${race.round}`)}
        className="block h-full group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
        data-race-round={race.round}
      >
        <div className="race-card bc-card relative flex h-full flex-col overflow-hidden">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 z-20 h-1" style={{ background: accentColor }} />

          {/* Circuit outline, large and quiet in the top-right corner */}
          {race.circuit_svg?.path ? (
            <svg
              viewBox={race.circuit_svg.viewBox || '0 0 500 500'}
              aria-hidden="true"
              className="absolute right-3 sm:right-4 top-5 sm:top-6 h-18 w-24 sm:h-20 sm:w-28 opacity-[0.16] group-hover:opacity-30 pointer-events-none transition-opacity"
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
              width={112}
              height={80}
              loading="lazy"
              decoding="async"
              className="absolute right-3 sm:right-4 top-5 sm:top-6 w-24 sm:w-28 h-auto opacity-[0.18] group-hover:opacity-30 pointer-events-none transition-opacity invert"
            />
          ) : null}

          <div className="relative z-10 flex flex-col gap-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2 pr-24 sm:pr-28">
              <span className="bc-chip bg-red-600 px-3 py-0.5 text-xs font-black italic tabular-nums text-white">
                R{String(race.round).padStart(2, '0')}
              </span>
              {flagCode ? (
                <CountryFlag
                  code={flagCode}
                  alt={`${race.country || race.location || race.name} flag`}
                  className="w-6 h-auto rounded-xs shrink-0"
                />
              ) : null}
              {isNextRace && (
                <span className="bc-chip inline-flex items-center gap-1 bg-chalk px-3 py-0.5 text-[10px] font-black italic uppercase tracking-wider text-neutral-950">
                  <Zap size={9} aria-hidden="true" /> NEXT RACE
                </span>
              )}
              {race.is_sprint && (
                <span className="bc-chip inline-flex items-center gap-1 bg-amber-400 px-3 py-0.5 text-[10px] font-black italic uppercase tracking-wider text-neutral-950">
                  <Zap size={9} aria-hidden="true" /> SPRINT
                </span>
              )}
            </div>

            <div className="pr-24">
              <h3 className="font-black text-white text-xl leading-tight uppercase italic tracking-tight group-hover:text-red-400 transition-colors">
                {race.name}
              </h3>
              <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-medium mt-1">
                <MapPin size={12} aria-hidden="true" /> {race.location}
              </div>
            </div>

            <div className="flex justify-between items-center gap-2 border-t border-white/[0.07] pt-3">
              <div className="flex items-center gap-1.5 text-neutral-200 text-xs font-bold tabular-nums">
                <Calendar size={13} className="text-red-400" aria-hidden="true" />
                {formattedDate}
              </div>
              <div
                className={`bc-chip px-3 py-0.5 text-[10px] font-black italic uppercase border inline-flex items-center gap-1.5 tracking-wider ${statusConfig.classes}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} aria-hidden="true" />
                <span>{statusConfig.label}</span>
              </div>
            </div>
          </div>

          <div className="relative mt-auto min-h-[112px] border-t border-white/[0.07]">
            {isFinished ? (
              race.winner ? (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute inset-0"
                    style={{ background: `linear-gradient(115deg, transparent 35%, ${winnerTeamColor}40 100%)` }}
                  />
                  {winnerPortrait && (
                    <span aria-hidden="true" className="portrait-fade absolute bottom-0 right-3 h-[112px] w-[96px] overflow-hidden">
                      <img
                        src={winnerPortrait}
                        alt=""
                        width={92}
                        height={115}
                        loading="lazy"
                        className="absolute left-1/2 top-1 w-[92px] -translate-x-1/2"
                      />
                    </span>
                  )}
                  <div className="relative z-10 flex h-full min-h-[112px] flex-col justify-center gap-0.5 py-3 pl-4 sm:pl-5 pr-28">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-400">
                      <Trophy size={11} className="text-amber-400 shrink-0" aria-hidden="true" />
                      Race winner
                    </span>
                    <span className="font-black text-white text-lg uppercase italic leading-tight wrap-break-word">
                      {race.winner}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-neutral-400">
                      <span className="h-3 w-1 -skew-x-12 shrink-0" style={{ backgroundColor: winnerTeamColor }} aria-hidden="true" />
                      <span className="truncate">{race.winner_team}</span>
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex min-h-[112px] items-center px-5 text-neutral-400 text-xs font-bold uppercase">
                  Results Pending...
                </div>
              )
            ) : isNextRace ? (
              <div className="flex min-h-[112px] flex-col justify-center px-5 py-3">
                <div className="text-[11px] font-semibold text-neutral-400 mb-1.5">
                  {nextRacePhase === 'race_day'
                    ? 'Race Day · Starts Soon'
                    : nextRacePhase === 'live'
                      ? 'Race In Progress'
                      : 'Race Starts In'}
                </div>
                <MiniCountdown targetDate={raceDate} phase={nextRacePhase} />
              </div>
            ) : (
              <div className="flex min-h-[112px] items-center gap-1.5 px-5 text-neutral-400 text-xs font-medium">
                <Clock size={12} aria-hidden="true" /> Awaiting Race Day
              </div>
            )}
          </div>
        </div>
      </Link>
    </div>
  );
};

// --- SEASON FINALE SPOTLIGHT (shown once every round has been run) ---
const FinaleSpotlight = ({ race }: { race: Race }) => {
  const teamColor = race.winner_team ? getTeamColor(race.winner_team) : '#e10600';
  const portrait = race.winner ? getDriverPortraitUrl(race.winner, 'front') : null;
  const flagCode = getCountryCode(race);
  const circuitLookup = { round: race.round, name: race.name, location: race.location, country: race.country };
  const hasVectorGeom = Boolean(getCircuitGeometry(circuitLookup));
  return (
    <section className="xl:col-span-6 flex flex-col" aria-label="Season finale">
      <Link
        to={`/race/${CURRENT_YEAR}/${race.round}`}
        viewTransition
        onMouseEnter={() => preloadRouteChunk(`/race/${CURRENT_YEAR}/${race.round}`)}
        onClick={() => applyNavigationDirection('/races', `/race/${CURRENT_YEAR}/${race.round}`)}
        className="group relative flex-1 overflow-hidden bc-card focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
      >
        <span
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background: `linear-gradient(110deg, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 42%, ${teamColor}42 100%)`,
          }}
        />
        <div
          className={`relative z-10 grid h-full ${
            portrait ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-1'
          } gap-x-3 gap-y-4 sm:gap-4 p-4 sm:p-6`}
        >
          {/* Identity header: full-width on mobile so 360px copy never collides with portrait */}
          <div className={`${portrait ? 'col-span-2 sm:col-span-1' : ''} min-w-0`}>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="bc-chip bg-neutral-800 px-3 py-0.5 text-[11px] font-black italic uppercase tracking-wider text-chalk">
                Season finale · Round {race.round}
              </span>
              {flagCode && <CountryFlag code={flagCode} alt="" className="w-6 h-auto rounded-xs shrink-0" />}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white uppercase italic tracking-tight font-display leading-tight">
              {race.name}
            </h2>
            <p className="mt-1 text-sm text-neutral-300">
              {race.location}, {formatRaceDay(race.date, { month: 'long', day: 'numeric' })}
            </p>
          </div>

          {/* Yas Marina track outline + race winner block */}
          <div className="col-start-1 flex min-w-0 flex-col justify-between gap-3.5 sm:gap-5">
            {hasVectorGeom && (
              <div className="h-20 sm:h-24 w-full max-w-[200px] sm:max-w-[260px] opacity-85">
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode="Tracking"
                  tone="red"
                  showCornerFunFact={false}
                  interactiveCorners={false}
                  className="h-20 sm:h-24 w-full"
                />
              </div>
            )}
            {race.winner && (
              <div className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                  <Trophy size={12} className="text-amber-400 shrink-0" aria-hidden="true" /> Race winner
                </span>
                <span className="block text-lg min-[400px]:text-xl sm:text-2xl font-black italic uppercase leading-tight text-chalk group-hover:text-red-400 transition-colors wrap-break-word">
                  {race.winner}
                </span>
                <span className="flex items-center gap-1.5 text-xs sm:text-sm text-neutral-300 mt-0.5">
                  <span className="h-3 w-1 shrink-0 -skew-x-12" style={{ backgroundColor: teamColor }} aria-hidden="true" />
                  <span className="truncate">{race.winner_team}</span>
                </span>
              </div>
            )}
          </div>

          {/* Winner cutout portrait: cleanly aligned in dedicated right column on mobile & desktop */}
          {portrait && (
            <span
              aria-hidden="true"
              className="portrait-fade relative col-start-2 row-start-2 -mb-4 w-24 h-36 min-[400px]:w-28 min-[400px]:h-40 self-end overflow-hidden sm:row-start-1 sm:row-span-2 sm:-mb-6 sm:h-auto sm:min-h-[210px] sm:self-stretch sm:w-36 lg:w-44"
            >
              <img
                src={portrait}
                alt=""
                width={176}
                height={220}
                className="absolute left-1/2 top-1 sm:top-0 w-[96%] sm:w-full -translate-x-1/2"
              />
            </span>
          )}
        </div>
      </Link>
    </section>
  );
};

// --- LOADING SKELETON ---
const LoadingSkeleton = () => (
  <div className="dash-backdrop min-h-screen text-white font-sans relative">
    <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 relative z-10">
      <div
        className="motion-safe:animate-pulse space-y-6"
        role="status"
        aria-label="Loading race calendar"
      >
        <span className="sr-only">Loading race calendar...</span>
        <div className="h-44 bc-card" />
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 bc-card" />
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
  // Once every round is run, the spotlight shows the season finale instead.
  const finaleRace = useMemo(() => {
    if (nextRace) return null;
    const finished = races.filter((r: Race) => isRaceFinishedStatus(r.status));
    return finished.length ? finished[finished.length - 1] : null;
  }, [races, nextRace]);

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
    <div className="dash-backdrop min-h-screen text-white font-sans relative">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-7 relative z-10 space-y-6">
        {/* TOP SPLIT COMMAND DECK: CALENDAR CONTROLS + NEXT GP SPOTLIGHT */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <section
            className={`${
              (nextRace || finaleRace) && filter === 'all' ? 'xl:col-span-6' : 'xl:col-span-12'
            } bc-card p-4 sm:p-6 relative overflow-hidden flex flex-col justify-between`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-neutral-400">
                    FIA World Championship Schedule
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="bc-chip inline-flex h-8 items-center bg-red-600 text-white text-[11px] font-black italic px-4 telemetry-readout">
                    SEASON {CURRENT_YEAR}
                  </span>
                  {nextRace && filter === 'all' && (
                    <button
                      type="button"
                      onClick={scrollToNextRace}
                      className="bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 px-4 bg-neutral-850 hover:bg-neutral-800 text-neutral-200 hover:text-white text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ArrowDown size={12} className="text-red-400" aria-hidden="true" />
                      Jump to Next
                    </button>
                  )}
                </div>
              </div>

              <h1 className="mt-2 text-3xl min-[400px]:text-4xl sm:text-5xl font-black tracking-tight flex items-center gap-3 italic text-white font-display uppercase leading-none">
                <span className="h-10 sm:h-12 w-2 sm:w-2.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
                <span>
                  Race <span className="text-neutral-400">Calendar</span>
                </span>
              </h1>

              <div className="mt-6">
                <SeasonProgress races={races} nextRound={nextRace?.round} />
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/10">
              <FilterTabs active={filter} onChange={setFilter} counts={counts} />
            </div>
          </section>

          {finaleRace && filter === 'all' && <FinaleSpotlight race={finaleRace} />}

          {nextRace && filter === 'all' && (
            <section className="xl:col-span-6 flex flex-col" ref={nextRaceRef}>
              <div className="relative overflow-hidden bc-card p-5 sm:p-6 flex-1 flex flex-col justify-between">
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
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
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
                      className="bc-button inline-flex min-h-11 sm:min-h-9 items-center px-5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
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
        <div
          id="races-calendar-tabpanel"
          role="tabpanel"
          aria-labelledby={`races-filter-tab-${filter}`}
        >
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
                      {group.races.map((race: Race) => (
                        <RaceCard
                          key={race.round}
                          race={race}
                          isNextRace={nextRace?.round === race.round}
                          nextRacePhase={nextRace?.phase ?? 'future'}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bc-card p-12 text-center flex flex-col items-center mt-6">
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
                className="bc-button mt-5 min-h-11 px-6 py-2 bg-neutral-850 hover:bg-neutral-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Show All Races
              </button>
            )}
          </div>
        )}
        </div>

        {/* Back to Top */}
        <div className="flex justify-center pt-6">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="bc-button min-h-11 sm:min-h-9 px-5 bg-neutral-850 hover:bg-neutral-800 inline-flex items-center gap-2 text-neutral-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <ChevronDown size={14} className="rotate-180" aria-hidden="true" /> Back to Top
          </button>
        </div>
      </div>
    </div>
  );
};

export default RacesPage;
