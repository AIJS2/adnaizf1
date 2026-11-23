// src/pages/DashboardPage.tsx - Pit Wall Telemetry & World Championship Hub

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAllRaces, fetchDashboardData } from '../services/api';
import type { Race } from '../types/f1';

import ErrorState from '../components/layout/ErrorState';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flag,
  Gauge,
  Activity,
  Calculator,
  Crown,
  Target,
  Shield,
  FlagTriangleRight,
  CheckCircle2,
  Trophy,
} from 'lucide-react';
import { teamLogos, getDriverColor, getTeamLogoToneClass } from '../data/teamData';
import { getTrackMap, getCountryCode } from '../data/trackData';
import { getCircuitSpec } from '../data/circuitSpecs';
import { CountryFlag } from '../components/ui/CountryFlag';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import HeroCountdown from '../components/ui/HeroCountdown';
import TeamCard, { TeamStanding } from '../components/dashboard/TeamCard';
import DriverStandingsList from '../components/dashboard/DriverStandingsList';
import RaceAnalyticsCard from '../components/dashboard/RaceAnalyticsCard';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import { CircuitVectorView, CircuitVectorMode } from '../components/ui/CircuitVectorView';
import { getCircuitGeometry } from '../data/circuitPaths';
import { formatPoints, roundPoints, safeMax, toNumber } from '../utils/data';
import { resolveNextRaceFromSources, countdownTarget } from '../utils/nextRace';
import { evaluateChampionship, ChampionshipEntry, ChampionshipRace } from '../utils/championshipMath';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

function DashboardPage() {
  useDocumentTitle('Dashboard');
  const currentYear = new Date().getFullYear();
  const prevYear = currentYear - 1;
  const shouldReduceMotion = useReducedMotion();
  const [dashTrackMode, setDashTrackMode] = useState<CircuitVectorMode>('Turns');
  const [showMathProof, setShowMathProof] = useState(false);

  const sectionVariants: Variants = {
    hidden: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 12 },
    visible: (index: number) => ({
      opacity: 1,
      y: 0,
      transition: {
        delay: shouldReduceMotion ? 0 : index * 0.04,
        duration: shouldReduceMotion ? 0 : 0.3,
        ease: [0.22, 1, 0.36, 1],
      },
    }),
  };

  const { data, error, isLoading: loading, refetch } = useQuery({
    queryKey: ['dashboard', currentYear],
    queryFn: async ({ signal }) => {
      const dataCurrent = await fetchDashboardData(currentYear, signal);
      const hasStandings = Array.isArray(dataCurrent.driver_standings) && dataCurrent.driver_standings.length > 0;
      if (dataCurrent.status === 'pre_season' || !hasStandings) {
        const prevController = new AbortController();
        const onParentAbort = () => prevController.abort();
        if (signal) {
          if (signal.aborted) prevController.abort();
          else signal.addEventListener('abort', onParentAbort, { once: true });
        }
        const timeoutId = setTimeout(() => prevController.abort(), 4000);
        try {
          const dataPrev = await fetchDashboardData(prevYear, prevController.signal);
          return { ...dataPrev, year: prevYear, next_race_event: dataCurrent.next_race_event ?? null };
        } catch {
          return dataCurrent;
        } finally {
          clearTimeout(timeoutId);
          signal?.removeEventListener('abort', onParentAbort);
        }
      }
      return dataCurrent;
    },
  });

  const dashboardData = data;
  const activeSeasonYear = dashboardData?.year ?? currentYear;

  const { data: seasonRacesRaw } = useQuery({
    queryKey: ['races', activeSeasonYear],
    enabled: Boolean(dashboardData && (dashboardData.driver_standings?.length ?? 0) > 0),
    queryFn: async ({ signal }): Promise<Race[]> => {
      try {
        const res = await fetchAllRaces(activeSeasonYear, signal);
        const list = Array.isArray(res) ? res : res?.races;
        if (Array.isArray(list) && list.length > 0 && typeof list[0] === 'object' && list[0] !== null && 'round' in list[0]) {
          return list as Race[];
        }
        return [];
      } catch {
        return [];
      }
    },
  });

  if (loading) {
    return (
      <div className="bg-neutral-950 min-h-screen text-white font-sans">
        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 space-y-5">
          <div className="space-y-5" role="status" aria-label="Loading dashboard telemetry">
            <div className="h-14 pit-panel pit-shimmer rounded-xl w-full" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-7 h-[430px] pit-panel pit-shimmer rounded-2xl w-full" />
              <div className="xl:col-span-5 h-[430px] pit-panel pit-shimmer rounded-2xl w-full" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="h-[380px] pit-panel pit-shimmer rounded-2xl w-full" />
              <div className="h-[380px] pit-panel pit-shimmer rounded-2xl w-full" />
              <div className="h-[380px] pit-panel pit-shimmer rounded-2xl w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  // Derived Values
  const isFinishedRaceStatus = (status?: string) => {
    const normalized = status?.trim().toLowerCase();
    return normalized === 'finished' || normalized === 'completed';
  };
  const isUpcomingOrOngoingStatus = (status?: string) => {
    const normalized = status?.trim().toLowerCase();
    return normalized === 'ongoing' || normalized === 'upcoming' || normalized === 'scheduled';
  };

  const raceAnalytics = dashboardData?.race_analytics ?? [];
  const upcomingRace =
    raceAnalytics.find((r) => r.status?.trim().toLowerCase() === 'ongoing') ||
    raceAnalytics.find((r) => isUpcomingOrOngoingStatus(r.status)) ||
    raceAnalytics[raceAnalytics.length - 1];
  const finishedRaces = raceAnalytics.filter((r) => isFinishedRaceStatus(r.status));
  const lastRace = finishedRaces.length > 0 ? finishedRaces[finishedRaces.length - 1] : null;

  const driverStandings = dashboardData?.driver_standings ?? [];
  const teamStandings = dashboardData?.team_standings ?? [];

  const nextEvent = resolveNextRaceFromSources(
    dashboardData?.race_analytics,
    dashboardData?.next_race_event,
  );

  const heroRaceName = nextEvent
    ? (nextEvent.name || '').split(' - ')[0] || 'Grand Prix'
    : 'Grand Prix';
  const targetCountdownDate = countdownTarget(nextEvent?.date);
  const heroPhase = nextEvent?.phase ?? 'future';
  const trackMapImg = getTrackMap(
    upcomingRace ?? (dashboardData?.next_race_event?.name ? { name: dashboardData.next_race_event.name } : null),
  );

  const countryCode = getCountryCode(
    upcomingRace ?? (nextEvent ? { ...nextEvent, location: nextEvent.location } : { name: heroRaceName }),
  );

  const circuitLookup = {
    round: nextEvent?.round ?? (typeof upcomingRace?.round === 'number' ? upcomingRace.round : Number(upcomingRace?.round)),
    name: nextEvent?.name ?? upcomingRace?.name ?? heroRaceName,
    location: nextEvent?.location ?? upcomingRace?.location,
  };

  const hasVectorGeom = Boolean(getCircuitGeometry(circuitLookup));

  const circuitSpec = getCircuitSpec(
    nextEvent?.location || upcomingRace?.location || upcomingRace?.name || heroRaceName,
  );

  const rawSessionName = dashboardData?.next_race_event?.name || '';
  const sessionParts = rawSessionName.split(' - ');
  const nextSessionLabel = sessionParts.length > 1 ? sessionParts.slice(1).join(' - ') : null;

  // Mathematical championship calculations using full season calendar when available
  const fullSeasonRaces: ChampionshipRace[] =
    seasonRacesRaw && seasonRacesRaw.length > 0
      ? seasonRacesRaw.map((r) => ({
          round: Number(r.round),
          name: r.name,
          date: r.date,
          status: r.status,
          is_sprint: Boolean(r.is_sprint),
        }))
      : raceAnalytics.map((r) => ({
          round: typeof r.round === 'number' ? r.round : Number(r.round),
          name: r.name,
          date: r.date,
          status: r.status,
        }));

  const wdcEntries: Array<(typeof driverStandings)[number] & ChampionshipEntry> = driverStandings.map((d) => ({
    ...d,
    name: d.name,
    team: d.team,
    position: d.position,
    points: roundPoints(d.points),
    wins: typeof d.wins === 'number' ? d.wins : undefined,
    podiums: typeof d.podiums === 'number' ? d.podiums : undefined,
    countback: Array.isArray(d.countback) ? d.countback : undefined,
  }));

  const wccEntries: (TeamStanding & ChampionshipEntry)[] = teamStandings.map((t) => ({
    ...t,
    name: t.name,
    position: t.position,
    points: roundPoints(t.points),
    wins: typeof t.wins === 'number' ? t.wins : undefined,
    podiums: typeof t.podiums === 'number' ? t.podiums : undefined,
    countback: Array.isArray(t.countback) ? t.countback : undefined,
  }));

  const totalSeasonRaces = dashboardData?.total_races || fullSeasonRaces.length || 24;

  const wdcCalc = evaluateChampionship(wdcEntries, {
    races: fullSeasonRaces,
    totalRaces: totalSeasonRaces,
    isConstructor: false,
  });

  const wccCalc = evaluateChampionship(wccEntries, {
    races: fullSeasonRaces,
    totalRaces: totalSeasonRaces,
    isConstructor: true,
  });

  const sortedDriverStandings = wdcCalc.entries.map((row, idx) => ({
    ...row.entry,
    position: idx + 1,
  }));
  const sortedTeamStandings = wccCalc.entries.map((row, idx) => ({
    ...row.entry,
    position: idx + 1,
  }));

  const p1Driver = sortedDriverStandings[0] ?? driverStandings[0];
  const p2Driver = sortedDriverStandings[1] ?? driverStandings[1];
  const p1Team = sortedTeamStandings[0] ?? teamStandings[0];
  const p2Team = sortedTeamStandings[1] ?? teamStandings[1];

  const maxTeamPoints = safeMax(sortedTeamStandings.map((t) => toNumber(t.points)), 1);

  const p1Points = roundPoints(p1Driver?.points);
  const p2Points = roundPoints(p2Driver?.points);
  const p1Name = p1Driver?.name ?? '';
  const p2Name = p2Driver?.name ?? '';
  const titleGap = p1Driver && p2Driver ? roundPoints(p1Points - p2Points) : 0;
  const totalDuelPoints = p1Driver && p2Driver ? p1Points + p2Points : 1;
  const p1DuelPct =
    p1Driver && p2Driver && totalDuelPoints > 0
      ? Math.round((p1Points / totalDuelPoints) * 100)
      : 100;

  const p1TeamPoints = roundPoints(p1Team?.points);
  const p2TeamPoints = roundPoints(p2Team?.points);
  const teamGap = p1Team && p2Team ? roundPoints(p1TeamPoints - p2TeamPoints) : null;

  const eliminatedDriverNames = new Set(
    wdcCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name),
  );
  const eliminatedTeamNames = new Set(
    wccCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name),
  );

  const completedRoundsCount =
    wdcCalc.completedRaces > 0
      ? wdcCalc.completedRaces
      : lastRace
        ? Number(lastRace.round) || finishedRaces.length
        : 0;

  const p1TeamColor = p1Driver ? getDriverColor(p1Name, p1Driver.team) : '#e10600';
  let p2TeamColor = p2Driver ? getDriverColor(p2Name, p2Driver.team) : '#a7adb6';
  if (
    p1Driver?.team &&
    p2Driver?.team &&
    (p1Driver.team === p2Driver.team || p1TeamColor.toLowerCase() === p2TeamColor.toLowerCase())
  ) {
    p2TeamColor = getDriverColor(p2Name, p2Driver.team, true);
    if (p1TeamColor.toLowerCase() === p2TeamColor.toLowerCase()) {
      p2TeamColor = '#FACC15';
    }
  }

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans selection:bg-red-600">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {/* 1. COMPACT PIT WALL STATUS BAR */}
        <motion.section
          aria-label="Season Status Bar"
          initial="hidden"
          animate="visible"
          custom={0}
          variants={sectionVariants}
          className="pit-panel rounded-xl px-4 sm:px-5 py-3.5 relative overflow-hidden"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                <span className="text-sm sm:text-base font-black uppercase tracking-tight text-white font-display">
                  {activeSeasonYear} FIA F1 Season
                </span>
              </div>

              <span className="hidden sm:inline-block h-4 w-px bg-white/10" aria-hidden="true" />

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-300 telemetry-readout">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={13} className="text-neutral-400" aria-hidden="true" />
                  {completedRoundsCount > 0 ? (
                    <>
                      <strong className="text-white font-black">{completedRoundsCount}</strong>
                      <span className="text-neutral-400">/ {totalSeasonRaces} Rounds Completed</span>
                    </>
                  ) : (
                    <span className="text-neutral-400">Season Standby</span>
                  )}
                </span>

                {lastRace && (
                  <>
                    <span className="text-neutral-600" aria-hidden="true">·</span>
                    <Link
                      to={`/race/${activeSeasonYear}/${lastRace.round}`}
                      className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-white transition-colors"
                    >
                      <span className="text-neutral-400 uppercase text-[10px] tracking-wider">Last GP:</span>
                      <span className="font-bold text-white">{lastRace.winner || lastRace.name}</span>
                      {lastRace.winner && (
                        <span className="text-neutral-400 hidden md:inline">({lastRace.name})</span>
                      )}
                    </Link>
                  </>
                )}
              </div>
            </div>

            <nav aria-label="Quick Actions" className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <Link
                to="/live"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600/25 border border-red-500/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-200 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Activity size={13} className="text-red-400" aria-hidden="true" />
                Live Timing
              </Link>
              <Link
                to="/stats"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Crown size={13} className="text-neutral-400" aria-hidden="true" />
                Standings
              </Link>
              <Link
                to="/simulator"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Calculator size={13} className="text-neutral-400" aria-hidden="true" />
                Simulator
              </Link>
              <Link
                to="/races"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Gauge size={13} className="text-neutral-400" aria-hidden="true" />
                Calendar
              </Link>
            </nav>
          </div>
        </motion.section>

        {/* 2. ABOVE-THE-FOLD ASYMMETRIC HERO DECK: NEXT GP HUB (7 COLS) + WORLD CHAMPIONSHIP COMMAND TOWER (5 COLS) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          {/* Left 7 Columns: Next Grand Prix Command Center */}
          <motion.section
            aria-label="Next Grand Prix Command Center"
            initial="hidden"
            animate="visible"
            custom={1}
            variants={sectionVariants}
            className="xl:col-span-7 relative rounded-2xl pit-panel p-5 sm:p-6 md:p-7 overflow-hidden flex flex-col justify-between"
          >
            <div className="absolute inset-x-0 top-0 h-0.5 bg-red-600" aria-hidden="true" />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch relative z-10 flex-1">
              {/* Event Identity & Countdown */}
              <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="bg-red-600/15 text-red-400 border border-red-500/35 text-[11px] font-mono font-black uppercase tracking-wider px-2.5 py-1 rounded-sm inline-flex items-center gap-1.5">
                      <Flag size={11} aria-hidden="true" />
                      {nextEvent?.round ? `Round ${nextEvent.round} · Next Grand Prix` : 'Next Grand Prix'}
                    </span>

                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-sm bg-neutral-950/90 border border-white/10 text-neutral-200 text-xs font-bold">
                      {countryCode && <CountryFlag code={countryCode} alt="" className="w-4 h-auto rounded-xs" />}
                      <span>{nextEvent?.location || circuitSpec.circuitName}</span>
                    </div>

                    {heroPhase === 'race_day' && (
                      <span className="bg-amber-500/15 text-amber-300 border border-amber-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-sm inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                        Race Day · Today
                      </span>
                    )}
                    {heroPhase === 'live' && (
                      <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-sm inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 motion-safe:animate-pulse" aria-hidden="true" />
                        Live On Track
                      </span>
                    )}
                  </div>

                  <h1 className="text-3xl sm:text-4xl 2xl:text-[44px] font-black italic uppercase tracking-tight text-white leading-[1.04]">
                    {heroRaceName}
                  </h1>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-300 font-medium">
                    <span className="font-bold text-white">{circuitSpec.circuitName}</span>
                    <span className="text-neutral-600 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="text-neutral-400 font-mono">{circuitSpec.laps} Laps ({circuitSpec.raceDistance})</span>
                    {nextSessionLabel && (
                      <>
                        <span className="text-neutral-600 hidden sm:inline" aria-hidden="true">·</span>
                        <span className="text-neutral-400">
                          Session: <strong className="text-neutral-200 font-semibold">{nextSessionLabel}</strong>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {targetCountdownDate && (
                  <div>
                    <div className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400 mb-2 flex items-center gap-1.5">
                      <Activity size={12} className="text-red-500" aria-hidden="true" />
                      <span>Countdown To Lights Out</span>
                    </div>
                    <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    to={nextEvent?.round ? `/race/${activeSeasonYear}/${nextEvent.round}` : '/races'}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-lg font-black uppercase tracking-wider text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    <Flag size={14} aria-hidden="true" />
                    View Race Details
                  </Link>
                  <Link
                    to="/races"
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-white/10 hover:border-white/25 rounded-lg font-bold text-xs uppercase tracking-wider transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    <Gauge size={14} className="text-neutral-400" aria-hidden="true" />
                    Open Telemetry
                  </Link>
                </div>
              </div>

              {/* Circuit Telemetry Pod */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-neutral-950/90 border border-white/10 rounded-xl p-4 relative overflow-hidden">
                <div className="flex flex-col gap-2 border-b border-white/10 pb-2.5 mb-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300">
                    <Activity size={13} className="text-red-500 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">Circuit Map</span>
                  </div>
                  {hasVectorGeom && (
                    <div
                      role="tablist"
                      aria-label="Dashboard Circuit View Modes"
                      className="grid grid-cols-3 w-full p-0.5 rounded-lg bg-neutral-900 border border-white/10"
                    >
                      {(['Turns', 'Sectors', 'Aero'] as const).map((mode) => {
                        const isActive = dashTrackMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            title={mode === 'Aero' ? '2026 Active Aero: FIA-designated Straight Mode (low-drag) zones' : undefined}
                            onClick={() => setDashTrackMode(mode)}
                            className={`min-h-8 px-2 py-1 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider text-center whitespace-nowrap transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-red-600 text-white'
                                : 'text-neutral-300 hover:text-white'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="relative flex items-center justify-center py-1 my-auto min-h-[160px] w-full">
                  <CircuitVectorView
                    circuitLookup={circuitLookup}
                    mode={dashTrackMode}
                    tone="red"
                    fallbackImg={trackMapImg}
                    showCornerFunFact={false}
                    interactiveCorners={false}
                    className="w-full h-full min-h-[160px]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-white/10">
                  <div className="bg-neutral-900 border border-white/10 rounded-lg px-2.5 py-2 text-center">
                    <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">LEN</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.length}</span>
                  </div>
                  <div className="bg-neutral-900 border border-white/10 rounded-lg px-2.5 py-2 text-center">
                    <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">TURNS</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.turns}</span>
                  </div>
                  <div className="bg-neutral-900 border border-white/10 rounded-lg px-2.5 py-2 text-center">
                    <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">LAPS</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.laps}</span>
                  </div>
                  <div className="bg-neutral-900 border border-white/10 rounded-lg px-2.5 py-2 text-center">
                    <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">LAP REC</span>
                    <span
                      className="font-mono font-black text-xs text-red-400 mt-0.5 block whitespace-nowrap telemetry-readout"
                      title={circuitSpec.lapRecord || 'Official'}
                    >
                      {circuitSpec.lapRecord ? circuitSpec.lapRecord.split(' ')[0] : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Right 5 Columns: Unified World Championship Command Tower */}
          <div className="xl:col-span-5 flex flex-col">
            {p1Driver ? (
              <motion.section
                aria-label="World Championship Command Tower"
                initial="hidden"
                animate="visible"
                custom={2}
                variants={sectionVariants}
                className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden flex-1 flex flex-col justify-between gap-4"
              >
                <div
                  className="h-0.5 w-full absolute top-0 left-0 right-0"
                  style={{
                    background: p2Driver
                      ? `linear-gradient(90deg, ${p1TeamColor} 0%, ${p2TeamColor} 100%)`
                      : p1TeamColor,
                  }}
                  aria-hidden="true"
                />

                {/* Tower Header */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-neutral-400">
                        World Championship
                      </span>
                      {(wdcCalc.isClinched || wccCalc.isClinched) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
                          <CheckCircle2 size={10} aria-hidden="true" />
                          Title Clinched
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-red-600/15 border border-red-500/35 text-[10px] font-mono font-black uppercase tracking-wider text-red-400">
                          <Target size={10} aria-hidden="true" />
                          Active Title Fight
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white font-display">
                      {wdcCalc.isClinched ? `${activeSeasonYear} Title Standings` : 'Drivers & Constructors'}
                    </h2>
                  </div>

                  <Link
                    to="/stats"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors shrink-0"
                  >
                    Full Table <ChevronRight size={13} aria-hidden="true" />
                  </Link>
                </div>

                {/* WDC P1 & P2 Unclipped Contender Pods */}
                <div className="space-y-2.5">
                  <Link
                    to={`/driver/${p1Name ? p1Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                    className="group bg-neutral-950/90 hover:bg-neutral-900 border border-white/10 hover:border-white/25 rounded-xl p-3.5 sm:p-4 transition-colors flex items-center justify-between gap-3 relative overflow-hidden"
                  >
                    <div
                      className="absolute left-0 top-0 bottom-0 w-1"
                      style={{ backgroundColor: p1TeamColor }}
                      aria-hidden="true"
                    />
                    <div className="flex items-start sm:items-center gap-3 pl-2 min-w-0">
                      <span className="text-xl sm:text-2xl font-black font-mono italic text-white telemetry-readout shrink-0">
                        P1
                      </span>
                      <DriverPortrait
                        codeOrName={p1Name}
                        name={p1Name}
                        teamColor={p1TeamColor}
                        variant="avatar"
                        decorative
                        className="w-10 h-10 shrink-0 ring-1 ring-white/15"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-extrabold text-white text-base sm:text-lg leading-snug group-hover:text-red-400 transition-colors uppercase tracking-tight">
                            {p1Name || 'Unknown Driver'}
                          </h3>
                          <span
                            className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded-sm border inline-flex items-center gap-1 whitespace-nowrap ${
                              wdcCalc.isClinched
                                ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                                : 'bg-white/10 text-neutral-200 border-white/15'
                            }`}
                          >
                            <Crown size={9} aria-hidden="true" />
                            {wdcCalc.isClinched ? 'WORLD CHAMPION' : 'WDC LEADER'}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {teamLogos[p1Driver.team ?? ''] && (
                            <img
                              src={teamLogos[p1Driver.team ?? '']}
                              alt={p1Driver.team ?? ''}
                              width={16}
                              height={12}
                              className={`h-3 w-auto object-contain ${getTeamLogoToneClass(p1Driver.team)}`}
                            />
                          )}
                          <span className="font-semibold uppercase tracking-wider">{p1Driver.team || 'Unknown Team'}</span>
                          {typeof p1Driver.wins === 'number' && p1Driver.wins > 0 && (
                            <span className="font-mono text-neutral-300 telemetry-readout">· {p1Driver.wins}W</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-2">
                      <AnimatedNumber
                        value={p1Points}
                        className="text-2xl sm:text-3xl font-black font-mono text-white tracking-tight telemetry-readout block leading-none"
                      />
                      <span className="text-[10px] font-mono text-neutral-400 font-bold uppercase tracking-widest mt-1 block">
                        PTS
                      </span>
                    </div>
                  </Link>

                  {p2Driver && (
                    <Link
                      to={`/driver/${p2Name ? p2Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                      className="group bg-neutral-950/75 hover:bg-neutral-900 border border-white/10 hover:border-white/20 rounded-xl p-3 sm:p-3.5 transition-colors flex items-center justify-between gap-3 relative overflow-hidden"
                    >
                      <div
                        className="absolute left-0 top-0 bottom-0 w-1"
                        style={{ backgroundColor: p2TeamColor }}
                        aria-hidden="true"
                      />
                      <div className="flex items-start sm:items-center gap-3 pl-2 min-w-0">
                        <span className="text-lg sm:text-xl font-black font-mono italic text-neutral-300 telemetry-readout shrink-0">
                          P2
                        </span>
                        <DriverPortrait
                          codeOrName={p2Name}
                          name={p2Name}
                          teamColor={p2TeamColor}
                          variant="avatar"
                          decorative
                          className="w-9 h-9 shrink-0 ring-1 ring-white/15"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-neutral-100 text-sm sm:text-base leading-snug group-hover:text-red-400 transition-colors uppercase tracking-tight">
                              {p2Name || 'Unknown Driver'}
                            </h3>
                            {eliminatedDriverNames.has(p2Name) ? (
                              <span className="text-[9px] font-mono font-bold bg-neutral-800 text-neutral-400 px-1.5 py-0.5 rounded-sm border border-neutral-700 whitespace-nowrap">
                                ELIMINATED
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono font-bold bg-red-600/15 text-red-300 px-1.5 py-0.5 rounded-sm border border-red-500/30 inline-flex items-center gap-1 whitespace-nowrap">
                                <Target size={9} aria-hidden="true" />
                                HUNTING
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                            {teamLogos[p2Driver.team ?? ''] && (
                              <img
                                src={teamLogos[p2Driver.team ?? '']}
                                alt={p2Driver.team ?? ''}
                                width={14}
                                height={11}
                                className={`h-3 w-auto object-contain ${getTeamLogoToneClass(p2Driver.team)}`}
                              />
                            )}
                            <span className="font-semibold uppercase tracking-wider">{p2Driver.team || 'Unknown Team'}</span>
                            {typeof p2Driver.wins === 'number' && p2Driver.wins > 0 && (
                              <span className="font-mono text-neutral-300 telemetry-readout">· {p2Driver.wins}W</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 pl-2">
                        <AnimatedNumber
                          value={p2Points}
                          className="text-xl sm:text-2xl font-black font-mono text-neutral-200 tracking-tight telemetry-readout block leading-none"
                        />
                        <span className="text-[10px] font-mono text-neutral-400 font-bold uppercase tracking-wider mt-0.5 block telemetry-readout">
                          -{formatPoints(titleGap)} PTS
                        </span>
                      </div>
                    </Link>
                  )}

                  {/* WDC Lead & Remaining Ceiling Meter */}
                  {p2Driver && (
                    <div className="bg-neutral-950/90 border border-white/10 rounded-xl px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-300 mb-2 telemetry-readout">
                        <span className="font-bold text-white">
                          Lead: <span className={wdcCalc.isClinched ? 'text-amber-300' : 'text-red-400'}>+{formatPoints(titleGap)} PTS</span>
                        </span>
                        <span className="text-neutral-400">
                          {wdcCalc.remainingRaces > 0
                            ? `${formatPoints(wdcCalc.maxRemainingPoints)} PTS left (${wdcCalc.remainingRaces}R${wdcCalc.remainingSprints > 0 ? ` + ${wdcCalc.remainingSprints}S` : ''})`
                            : 'Season Finalized'}
                        </span>
                      </div>
                      <div className="w-full bg-neutral-900 rounded-full h-2 overflow-hidden flex border border-white/10">
                        <div
                          className="h-full transition-all duration-700"
                          style={{ width: `${p1DuelPct}%`, backgroundColor: p1TeamColor }}
                        />
                        <div className="w-0.5 h-full bg-neutral-950 shrink-0" />
                        <div
                          className="h-full transition-all duration-700"
                          style={{ width: `${100 - p1DuelPct}%`, backgroundColor: p2TeamColor }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Unified WCC Constructors Strip */}
                {p1Team && (
                  <div className="bg-neutral-950/85 border border-white/10 rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 overflow-hidden">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-neutral-900 border border-white/10 flex items-center justify-center shrink-0">
                        {teamLogos[p1Team.name] ? (
                          <img src={teamLogos[p1Team.name]} alt={p1Team.name} width={20} height={20} className={`w-5 h-5 object-contain ${getTeamLogoToneClass(p1Team.name)}`} />
                        ) : (
                          <Shield size={15} className="text-neutral-300" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                            {wccCalc.isClinched ? "Constructors' Champion" : "Constructors' Leader"}
                          </span>
                          {wccCalc.isClinched && (
                            <span className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded-xs bg-amber-500/15 text-amber-300 border border-amber-400/40">
                              CLINCHED
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-black uppercase tracking-tight text-white leading-tight mt-0.5 truncate">
                          {p1Team.name}
                          {p2Team && teamGap !== null && (
                            <span className="text-neutral-400 font-mono font-semibold text-xs ml-2 telemetry-readout">
                              +{formatPoints(teamGap)} vs {p2Team.name}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <TeamCarImage
                        teamName={p1Team.name}
                        className="hidden sm:flex w-24 h-8 shrink-0 overflow-hidden"
                        imgClassName="max-h-full max-w-full w-auto object-contain"
                      />
                      <div className="text-right">
                        <span className="text-lg font-black font-mono text-white telemetry-readout block leading-none">
                          {formatPoints(p1Team.points)}
                        </span>
                        <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-widest">
                          PTS{typeof p1Team.wins === 'number' && p1Team.wins > 0 ? ` · ${p1Team.wins}W` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Mathematical Proof Footer */}
                {(wdcCalc.isClinched || wccCalc.isClinched || wdcCalc.remainingRaces > 0) && (
                  <div className="border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-expanded={showMathProof}
                        onClick={() => setShowMathProof((v) => !v)}
                        className="min-h-8 px-2.5 py-1 rounded-lg bg-neutral-900/90 hover:bg-neutral-800 border border-white/10 inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        <Trophy size={12} className={wdcCalc.isClinched ? 'text-amber-400' : 'text-red-400'} aria-hidden="true" />
                        <span>{showMathProof ? 'Hide Mathematical Proof' : 'Mathematical Proof'}</span>
                        {showMathProof ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                      </button>

                      <Link
                        to="/simulator"
                        className="min-h-8 px-2.5 py-1 rounded-lg hover:bg-white/5 inline-flex items-center gap-1 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300 hover:text-red-400 transition-colors"
                      >
                        <Calculator size={12} aria-hidden="true" />
                        Simulate
                      </Link>
                    </div>

                    {showMathProof && (
                      <div className="mt-3 rounded-xl bg-neutral-950 border border-white/10 p-3 text-xs font-mono text-neutral-300 space-y-2 telemetry-readout">
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-400">Remaining Schedule:</span>
                          <span className="text-white font-bold">
                            {wdcCalc.remainingRaces} GP{wdcCalc.remainingRaces === 1 ? '' : 's'}
                            {wdcCalc.remainingSprints > 0 ? ` + ${wdcCalc.remainingSprints} Sprint${wdcCalc.remainingSprints === 1 ? '' : 's'}` : ' (0 Sprints)'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-400">WDC Max Available:</span>
                          <span className="text-white font-bold">{formatPoints(wdcCalc.maxRemainingPoints)} PTS</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-neutral-400">WDC Verdict:</span>
                          <span className={wdcCalc.isClinched ? 'text-amber-300 font-bold' : 'text-red-300 font-bold'}>
                            {wdcCalc.isClinched
                              ? `Clinched (+${formatPoints(wdcCalc.gap)} > ${formatPoints(wdcCalc.maxRemainingPoints)})`
                              : `Magic Number: ${formatPoints(wdcCalc.magicNumber)} PTS`}
                          </span>
                        </div>
                        {p1Team && p2Team && (
                          <div className="flex justify-between gap-2 pt-1.5 border-t border-white/10">
                            <span className="text-neutral-400">WCC Verdict ({formatPoints(wccCalc.maxRemainingPoints)} max):</span>
                            <span className={wccCalc.isClinched ? 'text-amber-300 font-bold' : 'text-neutral-200 font-bold'}>
                              {wccCalc.isClinched
                                ? `Clinched (+${formatPoints(wccCalc.gap)})`
                                : `Magic Number: ${formatPoints(wccCalc.magicNumber)} PTS`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </motion.section>
            ) : (
              <div className="pit-panel rounded-2xl p-6 flex-1 flex flex-col justify-center items-center text-center">
                <Trophy size={30} className="text-neutral-600 mb-3" aria-hidden="true" />
                <h2 className="text-lg font-black uppercase tracking-tight text-white">Championship Standby</h2>
                <p className="text-xs text-neutral-400 mt-1 max-w-xs">
                  World Championship standings and title math activate once points are awarded.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 3. THREE-COLUMN CLASSIFICATION & SCHEDULE MATRIX */}
        <motion.section
          initial="hidden"
          animate="visible"
          custom={3}
          variants={sectionVariants}
          className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch"
        >
          {/* Column 1: Driver Standings Tower (4 cols) */}
          <div className="xl:col-span-4 flex flex-col">
            <DriverStandingsList
              drivers={sortedDriverStandings.slice(0, 7)}
              championName={wdcCalc.isClinched ? wdcCalc.champion?.name : undefined}
              eliminatedNames={eliminatedDriverNames}
            />
          </div>

          {/* Column 2: Constructors Championship Matrix (4 cols) */}
          <div
            aria-label="Top Constructors Championship"
            className="xl:col-span-4 pit-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between relative overflow-hidden"
          >
            <div className="h-0.5 w-full bg-white/15 absolute top-0 left-0 right-0" aria-hidden="true" />
            <div>
              <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-1 h-5 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-neutral-400 block">
                      WCC Classification
                    </span>
                    <h2 className="text-lg font-black uppercase tracking-tight text-white font-display leading-tight">
                      Constructors
                    </h2>
                  </div>
                </div>
                <Link
                  to="/stats"
                  className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300 hover:text-white transition-colors inline-flex items-center group"
                >
                  All <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
                {(sortedTeamStandings.slice(0, 4) || []).map((team: TeamStanding, index: number) => (
                  <TeamCard
                    key={team.name}
                    team={team}
                    index={index}
                    maxPoints={maxTeamPoints}
                    isChampion={wccCalc.isClinched && wccCalc.champion?.name === team.name}
                    isEliminated={eliminatedTeamNames.has(team.name)}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Column 3: Recent Races Podium Feed (4 cols) */}
          <div className="lg:col-span-2 xl:col-span-4 flex flex-col">
            <RaceAnalyticsCard
              races={raceAnalytics}
              year={activeSeasonYear}
            />
          </div>
        </motion.section>

        {/* 4. EMPTY SEASON NOTICE */}
        {driverStandings.length === 0 && raceAnalytics.length === 0 && (
          <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-8 text-center">
            <FlagTriangleRight className="mx-auto mb-3 text-neutral-600" size={34} aria-hidden="true" />
            <h3 className="text-lg font-black uppercase tracking-tight text-white">
              No live data available
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-400">
              {dashboardData?.status === 'pre_season'
                ? (dashboardData.message || 'The season has not started yet. Standings will appear once the first race weekend is completed.')
                : 'The backend returned no standings and no calendar for this season. Try another season or check back later.'}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

export default DashboardPage;
