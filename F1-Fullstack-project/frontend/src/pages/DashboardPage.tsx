// src/pages/DashboardPage.tsx - Pit Wall Telemetry & World Championship Hub

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAllRaces, fetchDashboardData } from '../services/api';
import type { Race } from '../types/f1';

import ErrorState from '../components/layout/ErrorState';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronRight,
  Flag,
  Gauge,
  Activity,
  Calculator,
  Crown,
  FlagTriangleRight,
} from 'lucide-react';
import { getCountryCode, getTrackMap } from '../data/trackData';
import { getCircuitSpec } from '../data/circuitSpecs';
import { CountryFlag } from '../components/ui/CountryFlag';
import HeroCountdown from '../components/ui/HeroCountdown';
import TeamCard, { TeamStanding } from '../components/dashboard/TeamCard';
import DriverStandingsList from '../components/dashboard/DriverStandingsList';
import RaceAnalyticsCard, { RaceSummary } from '../components/dashboard/RaceAnalyticsCard';
import { CircuitVectorView, CircuitVectorMode } from '../components/ui/CircuitVectorView';
import { getCircuitGeometry } from '../data/circuitPaths';
import { roundPoints, safeMax, toNumber } from '../utils/data';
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
            <div className="h-14 pit-panel pit-shimmer rounded-xs w-full" />
            <div className="h-[360px] pit-panel pit-shimmer rounded-xs w-full" />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="h-[380px] pit-panel pit-shimmer rounded-xs w-full" />
              <div className="h-[380px] pit-panel pit-shimmer rounded-xs w-full" />
              <div className="h-[380px] pit-panel pit-shimmer rounded-xs w-full" />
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

  const maxTeamPoints = safeMax(sortedTeamStandings.map((t) => toNumber(t.points)), 1);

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

  const SCHEDULE_WINDOW_SIZE = 8;
  const scheduleWindowRaces: RaceSummary[] = (() => {
    if (!seasonRacesRaw || seasonRacesRaw.length === 0) {
      return raceAnalytics;
    }
    const byRound = new Map<number, RaceSummary>();
    for (const item of raceAnalytics) {
      const rnd = Number(item.round);
      if (Number.isFinite(rnd)) byRound.set(rnd, item);
    }
    const merged: RaceSummary[] = seasonRacesRaw
      .map((r) => {
        const rnd = Number(r.round);
        const existing = Number.isFinite(rnd) ? byRound.get(rnd) : undefined;
        if (existing) {
          return {
            ...existing,
            location: existing.location || r.location || r.country || r.circuit || '',
            winner:
              existing.winner && existing.winner !== 'Data not available'
                ? existing.winner
                : r.winner && r.winner !== 'Data not available'
                  ? r.winner
                  : null,
          };
        }
        const normalizedStatus = isFinishedRaceStatus(r.status)
          ? 'Finished'
          : r.status?.trim().toLowerCase() === 'ongoing'
            ? 'Ongoing'
            : 'Upcoming';
        return {
          round: r.round,
          name: r.name,
          date: r.date,
          location: r.location || r.country || r.circuit || '',
          status: normalizedStatus,
          winner: r.winner && r.winner !== 'Data not available' ? r.winner : null,
        };
      })
      .sort((a, b) => Number(a.round) - Number(b.round));

    if (merged.length <= SCHEDULE_WINDOW_SIZE) return merged;
    const anchorIdx = merged.findIndex(
      (r) => r.status === 'Ongoing' || r.status === 'Upcoming',
    );
    const resolvedAnchor = anchorIdx >= 0 ? anchorIdx : merged.length - 1;
    const maxStart = merged.length - SCHEDULE_WINDOW_SIZE;
    const start = Math.max(0, Math.min(maxStart, resolvedAnchor - 4));
    return merged.slice(start, start + SCHEDULE_WINDOW_SIZE);
  })();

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
          className="pit-panel rounded-xs px-4 sm:px-5 py-3 relative overflow-hidden"
        >
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12" aria-hidden="true" />
                <span className="text-sm sm:text-base font-black uppercase tracking-tight text-white font-display whitespace-nowrap">
                  {activeSeasonYear} FIA F1 Season
                </span>
              </div>

              <span className="hidden xl:inline-block h-4 w-px bg-white/10" aria-hidden="true" />

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-300 telemetry-readout">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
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
                      className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
                    >
                      <span className="text-neutral-400 uppercase text-[10px] tracking-wider">Last GP:</span>
                      <span className="font-bold text-white">{lastRace.winner || lastRace.name}</span>
                      {lastRace.winner && (
                        <span className="text-neutral-400 hidden 2xl:inline">({lastRace.name})</span>
                      )}
                    </Link>
                  </>
                )}
              </div>
            </div>

            <nav aria-label="Quick Actions" className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
              <Link
                to="/live"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 whitespace-nowrap shrink-0 rounded-xs bg-red-600/15 hover:bg-red-600/25 border border-red-500/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-200 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Activity size={13} className="text-red-400 shrink-0" aria-hidden="true" />
                Live Timing
              </Link>
              <Link
                to="/stats"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 whitespace-nowrap shrink-0 rounded-xs bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Crown size={13} className="text-neutral-400 shrink-0" aria-hidden="true" />
                Standings
              </Link>
              <Link
                to="/simulator"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 whitespace-nowrap shrink-0 rounded-xs bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Calculator size={13} className="text-neutral-400 shrink-0" aria-hidden="true" />
                Simulator
              </Link>
              <Link
                to="/races"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 whitespace-nowrap shrink-0 rounded-xs bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Gauge size={13} className="text-neutral-400 shrink-0" aria-hidden="true" />
                Calendar
              </Link>
            </nav>
          </div>
        </motion.section>

        {/* 2. FULL-WIDTH NEXT GRAND PRIX HERO & CIRCUIT HUB */}
        <motion.section
          aria-label="Next Grand Prix Command Center"
          initial="hidden"
          animate="visible"
          custom={1}
          variants={sectionVariants}
          className="relative rounded-xs pit-panel border-l-2 border-l-red-600 p-5 sm:p-6 md:p-7 overflow-hidden"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-stretch relative z-10">
            {/* Left 6 Columns: Event Identity & Countdown */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className="bg-red-600/15 text-red-400 border border-red-500/35 text-[11px] font-mono font-black uppercase tracking-wider px-2.5 py-1 rounded-xs inline-flex items-center gap-1.5">
                    <Flag size={11} aria-hidden="true" />
                    {nextEvent?.round ? `Round ${nextEvent.round} · Next Grand Prix` : 'Next Grand Prix'}
                  </span>

                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xs bg-[#08090b] border border-white/10 text-neutral-200 text-xs font-bold">
                    {countryCode && <CountryFlag code={countryCode} alt="" className="w-4 h-auto rounded-xs" />}
                    <span>{nextEvent?.location || circuitSpec.circuitName}</span>
                  </div>

                  {heroPhase === 'race_day' && (
                    <span className="bg-amber-500/15 text-amber-300 border border-amber-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-xs inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                      Race Day · Today
                    </span>
                  )}
                  {heroPhase === 'live' && (
                    <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-xs inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      Live On Track
                    </span>
                  )}
                </div>

                <h1 className="text-3xl sm:text-5xl xl:text-[54px] font-black italic uppercase tracking-tight text-white leading-[0.98]">
                  {heroRaceName}
                </h1>

                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-300 font-medium">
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
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xs font-black uppercase tracking-wider text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  <Flag size={14} aria-hidden="true" />
                  View Race Details
                </Link>
                <Link
                  to="/races"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-white/10 hover:border-white/25 rounded-xs font-bold text-xs uppercase tracking-wider transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  <Gauge size={14} className="text-neutral-400" aria-hidden="true" />
                  Open Telemetry
                </Link>
              </div>
            </div>

            {/* Right 6 Columns: Expanded Circuit Telemetry Hub */}
            <div className="lg:col-span-6 flex flex-col justify-between bg-[#08090b] border border-white/10 rounded-xs p-4 sm:p-5 relative overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3">
                <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-300">
                  <Activity size={13} className="text-red-500 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">Circuit Map</span>
                  <span className="hidden sm:inline text-neutral-500 truncate max-w-[200px]">
                    · {circuitSpec.circuitName}
                  </span>
                </div>
                {hasVectorGeom && (
                  <div
                    role="tablist"
                    aria-label="Dashboard Circuit View Modes"
                    className="inline-grid grid-cols-3 p-0.5 rounded-xs bg-neutral-900 border border-white/10 shrink-0"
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
                          className={`min-h-7 px-3 py-1 rounded-xs text-[10px] font-mono font-bold uppercase tracking-wider text-center whitespace-nowrap transition-colors cursor-pointer ${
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

              <div className="relative flex items-center justify-center py-2 my-auto min-h-[210px] sm:min-h-[250px] w-full">
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode={dashTrackMode}
                  tone="red"
                  fallbackImg={trackMapImg}
                  showCornerFunFact={false}
                  interactiveCorners={false}
                  className="w-full h-full min-h-[210px] sm:min-h-[250px] max-h-[280px]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden mt-2">
                <div className="bg-[#0b0d10] px-2.5 py-2 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">LEN</span>
                  <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.length}</span>
                </div>
                <div className="bg-[#0b0d10] px-2.5 py-2 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">TURNS</span>
                  <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.turns}</span>
                </div>
                <div className="bg-[#0b0d10] px-2.5 py-2 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-400 uppercase tracking-wider">LAPS</span>
                  <span className="font-mono font-black text-xs text-white mt-0.5 block whitespace-nowrap telemetry-readout">{circuitSpec.laps}</span>
                </div>
                <div className="bg-[#0b0d10] px-2.5 py-2 text-center">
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

        {/* 3. THREE-COLUMN CLASSIFICATION & SCHEDULE MATRIX */}
        <motion.section
          initial="hidden"
          animate="visible"
          custom={3}
          variants={sectionVariants}
          className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-12 gap-5 sm:gap-6 items-stretch"
        >
          {/* Column 1: Driver Standings Tower (4 cols) */}
          <div className={`2xl:col-span-4 ${sortedDriverStandings.length >= 8 ? 'flex flex-col' : 'self-start'}`}>
            <DriverStandingsList
              drivers={sortedDriverStandings.slice(0, 10)}
              championName={wdcCalc.isClinched ? wdcCalc.champion?.name : undefined}
              eliminatedNames={eliminatedDriverNames}
            />
          </div>

          {/* Column 2: Constructors Championship Matrix (4 cols) */}
          <div
            aria-label="Top Constructors Championship"
            className={`2xl:col-span-4 pit-panel rounded-xs p-5 sm:p-6 flex flex-col relative overflow-hidden ${sortedTeamStandings.length >= 4 ? '' : 'self-start'}`}
          >
            <div className="flex items-center justify-between gap-3 mb-3 pb-3.5 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="inline-block w-1 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                <div>
                  <span className="pit-kicker text-neutral-400 block">
                    WCC Classification
                  </span>
                  <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">
                    Constructors
                  </h2>
                </div>
              </div>
              <Link
                to="/stats"
                className="text-xs font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors inline-flex items-center group"
              >
                Full Table <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </Link>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 ${sortedTeamStandings.length >= 4 ? 'flex-1 content-between' : ''}`}>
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

          {/* Column 3: Recent Races Podium Feed (4 cols) */}
          <div
            className={`lg:col-span-2 2xl:col-span-4 ${
              scheduleWindowRaces.length >= 7 ? 'flex flex-col' : 'self-start'
            }`}
          >
            <RaceAnalyticsCard
              races={scheduleWindowRaces}
              year={activeSeasonYear}
            />
          </div>
        </motion.section>

        {/* 4. EMPTY SEASON NOTICE */}
        {driverStandings.length === 0 && raceAnalytics.length === 0 && (
          <section className="rounded-xs border border-white/10 bg-[#0b0d10] p-8 text-center">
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
