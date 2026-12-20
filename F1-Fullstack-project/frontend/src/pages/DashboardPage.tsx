// src/pages/DashboardPage.tsx - Pit Wall Telemetry & World Championship Hub

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAllRaces, fetchDashboardData } from '../services/api';
import type { Race } from '../types/f1';

import ErrorState from '../components/layout/ErrorState';
import { Link } from 'react-router-dom';
import { ChevronRight, FlagTriangleRight } from 'lucide-react';
import { BroadcastTab } from '../components/ui/Broadcast';
import { getDriverPortraitUrl, getTeamColor } from '../data/teamData';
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
            <span className="sr-only">Loading dashboard telemetry...</span>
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

  // Once every round is run there is no "next" race: feature the finale.
  const seasonComplete = !nextEvent && Boolean(lastRace);
  const heroRaceName = nextEvent
    ? (nextEvent.name || '').split(' - ')[0] || 'Grand Prix'
    : lastRace?.name || 'Grand Prix';
  const targetCountdownDate = countdownTarget(nextEvent?.date);
  const heroPhase = nextEvent?.phase ?? 'future';
  const trackMapImg = getTrackMap(
    upcomingRace ?? (dashboardData?.next_race_event?.name ? { name: dashboardData.next_race_event.name } : null),
  );

  const countryCode = getCountryCode(
    upcomingRace ?? (nextEvent ? { ...nextEvent, location: nextEvent.location } : { name: heroRaceName }),
  );

  const circuitLookup = seasonComplete && lastRace
    ? { round: Number(lastRace.round), name: lastRace.name, location: lastRace.location }
    : {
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

  // After the finale everyone but the champion is "out"; the badge is noise then.
  const eliminatedDriverNames = new Set(
    seasonComplete ? [] : wdcCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name),
  );
  const eliminatedTeamNames = new Set(
    seasonComplete ? [] : wccCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name),
  );

  const spotlight = sortedDriverStandings[0] ?? null;
  const spotlightIsChampion = Boolean(spotlight) && (seasonComplete || wdcCalc.isClinched);
  const spotlightColor = spotlight ? getTeamColor(spotlight.team) : '#e10600';
  const spotlightPortrait = spotlight ? getDriverPortraitUrl(spotlight.name, 'front') : null;
  const secondPoints = sortedDriverStandings[1] ? roundPoints(sortedDriverStandings[1].points) : null;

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

  // One segment per round: finished / next / still to run, with the round's
  // name and winner for the tooltip and sprint weekends flagged.
  const winnerByRound = new Map(
    raceAnalytics.map((r) => [Number(r.round), r.winner && r.winner !== 'Data not available' ? r.winner : null]),
  );
  const segmentCount = Math.max(totalSeasonRaces, completedRoundsCount, fullSeasonRaces.length);
  const progressSegments = Array.from({ length: segmentCount }, (_, idx) => {
    const round = idx + 1;
    const race = fullSeasonRaces.find((r) => r.round === round);
    const state = idx < completedRoundsCount ? 'done' : idx === completedRoundsCount ? 'next' : 'todo';
    const winner = winnerByRound.get(round);
    return {
      round,
      state,
      latest: idx === completedRoundsCount - 1,
      final: round === segmentCount,
      sprint: Boolean(race?.is_sprint),
      title: `R${round}${race?.name ? ` ${race.name}` : ''}${winner ? `: won by ${winner}` : ''}`,
    };
  });

  const quickLinks = [
    { to: '/live', label: 'Live timing' },
    { to: '/stats', label: 'Standings' },
    { to: '/simulator', label: 'Simulator' },
    { to: '/races', label: 'Calendar' },
  ];

  return (
    <div className="dash-backdrop min-h-screen text-white font-sans selection:bg-red-600">
      <div className="relative w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {/* 1. SEASON HEADER: title, per-round progress and quick links */}
        <motion.section
          aria-label="Season Status Bar"
          initial="hidden"
          animate="visible"
          custom={0}
          variants={sectionVariants}
          className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-5">
            <div className="shrink-0">
              <BroadcastTab>{activeSeasonYear} FIA F1 Season</BroadcastTab>
            </div>
            <div className="min-w-0 flex-1 max-w-xl">
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-neutral-400">
                  {completedRoundsCount > 0 ? (
                    <>
                      <strong className="font-black tabular-nums text-chalk">{completedRoundsCount}</strong>
                      <span className="tabular-nums"> of {totalSeasonRaces} rounds run</span>
                    </>
                  ) : (
                    'Season not started'
                  )}
                </span>
                {lastRace && (
                  <Link
                    to={`/race/${activeSeasonYear}/${lastRace.round}`}
                    className="truncate text-neutral-400 hover:text-chalk transition-colors"
                  >
                    Last GP: <span className="font-bold text-chalk">{lastRace.winner || lastRace.name}</span>
                  </Link>
                )}
              </div>
              <div className="season-progress mt-2" aria-hidden="true">
                {progressSegments.map((seg) => (
                  <span
                    key={seg.round}
                    title={seg.title}
                    data-state={seg.state}
                    data-latest={seg.latest || undefined}
                    data-final={seg.final || undefined}
                    data-sprint={seg.sprint || undefined}
                  />
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[10px] font-semibold tabular-nums text-neutral-500" aria-hidden="true">
                <span>R1</span>
                <span>R{segmentCount}</span>
              </div>
            </div>
          </div>

          <nav aria-label="Quick Actions" className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-1.5 w-full xl:w-auto shrink-0">
            {quickLinks.map((l, idx) => (
              <Link
                key={l.to}
                to={l.to}
                className={`bc-button inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center px-4 text-xs font-bold transition-colors focus-visible:outline-hidden ${
                  idx === 0
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700 hover:text-white'
                }`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </motion.section>

        {/* 2. HERO: featured Grand Prix, championship spotlight and circuit */}
        <motion.section
          aria-label={seasonComplete ? 'Season finale' : 'Next Grand Prix Command Center'}
          initial="hidden"
          animate="visible"
          custom={1}
          variants={sectionVariants}
          className="bc-shadow"
        >
          <div className="bc-frame">
            <div className="bc-panel p-4 sm:p-6 md:p-7">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-stretch">
                {/* Left: event identity, countdown and championship spotlight */}
                <div className="lg:col-span-7 flex flex-col gap-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5 mb-4">
                      <BroadcastTab tone={seasonComplete ? 'dark' : 'red'}>
                        {seasonComplete
                          ? `Round ${lastRace?.round} · Season finale`
                          : nextEvent?.round
                            ? `Round ${nextEvent.round} · Next Grand Prix`
                            : 'Next Grand Prix'}
                      </BroadcastTab>

                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-300">
                        {countryCode && <CountryFlag code={countryCode} alt="" className="w-5 h-auto rounded-xs" />}
                        <span>{(seasonComplete ? lastRace?.location : nextEvent?.location) || circuitSpec.circuitName}</span>
                      </span>

                      {!seasonComplete && heroPhase === 'race_day' && (
                        <span className="bg-amber-500/15 text-amber-300 border border-amber-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-xs inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                          Race Day · Today
                        </span>
                      )}
                      {!seasonComplete && heroPhase === 'live' && (
                        <span className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/45 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-xs inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                          Live On Track
                        </span>
                      )}
                    </div>

                    <div className="flex items-stretch gap-4">
                      <span aria-hidden="true" className="ml-1 w-1.5 shrink-0 -skew-x-12 bg-red-600" />
                      <h1 className="text-3xl sm:text-5xl xl:text-[56px] font-black italic uppercase tracking-tight text-white leading-[0.96]">
                        {heroRaceName}
                      </h1>
                    </div>

                    <p className="mt-3 text-sm text-neutral-400">
                      <span className="font-bold text-chalk">{circuitSpec.circuitName}</span>
                      <span className="tabular-nums">, {circuitSpec.laps} laps ({circuitSpec.raceDistance})</span>
                      {!seasonComplete && nextSessionLabel && (
                        <span>
                          . Next session: <strong className="font-semibold text-neutral-200">{nextSessionLabel}</strong>
                        </span>
                      )}
                      {seasonComplete && lastRace?.winner && (
                        <span>
                          . Won by <strong className="font-semibold text-neutral-200">{lastRace.winner}</strong>
                        </span>
                      )}
                    </p>
                  </div>

                  {!seasonComplete && targetCountdownDate && (
                    <div>
                      <p className="text-xs font-semibold text-neutral-400 mb-2">Countdown to lights out</p>
                      <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                    </div>
                  )}

                  {spotlight && (
                    <Link
                      to={`/driver/${spotlight.name.toLowerCase().replace(/\s+/g, '_')}`}
                      className="group relative grid grid-cols-[88px_minmax(0,1fr)] min-[420px]:grid-cols-[112px_minmax(0,1fr)] sm:grid-cols-[136px_minmax(0,1fr)] overflow-hidden border-t border-white/10 pt-5"
                    >
                      <span
                        aria-hidden="true"
                        className="portrait-fade relative h-32 min-[420px]:h-36 sm:h-40 overflow-hidden"
                        style={{
                          background: `linear-gradient(180deg, ${spotlightColor}66 0%, ${spotlightColor}14 70%, transparent 100%)`,
                        }}
                      >
                        {spotlightPortrait && (
                          <img
                            src={spotlightPortrait}
                            alt=""
                            width={120}
                            height={150}
                            loading="lazy"
                            className="absolute left-1/2 top-2 w-[82%] -translate-x-1/2"
                          />
                        )}
                      </span>
                      <div className="min-w-0 pl-3 sm:pl-5 flex flex-col justify-center">
                        <span className="text-xs font-semibold text-neutral-400">
                          {spotlightIsChampion ? `${activeSeasonYear} World Champion` : 'Championship leader'}
                        </span>
                        <span className="mt-0.5 text-lg min-[400px]:text-xl leading-tight sm:text-3xl font-black italic uppercase tracking-tight text-chalk group-hover:text-red-400 transition-colors wrap-break-word">
                          {spotlight.name}
                        </span>
                        <span className="flex items-center gap-2 text-xs sm:text-sm text-neutral-400">
                          <span aria-hidden="true" className="h-3 w-1 shrink-0 -skew-x-12" style={{ backgroundColor: spotlightColor }} />
                          <span className="truncate">{spotlight.team}</span>
                        </span>
                        <dl className="mt-3 grid max-w-sm grid-cols-3 divide-x divide-white/10 border-y border-white/10">
                          <div className="px-2 sm:px-3 py-2 first:pl-0">
                            <dt className="text-[11px] text-neutral-500">Points</dt>
                            <dd className="text-base sm:text-lg font-black tabular-nums text-chalk">{roundPoints(spotlight.points)}</dd>
                          </div>
                          <div className="px-2 sm:px-3 py-2">
                            <dt className="text-[11px] text-neutral-500">Wins</dt>
                            <dd className="text-base sm:text-lg font-black tabular-nums text-chalk">{spotlight.wins ?? 0}</dd>
                          </div>
                          <div className="px-2 sm:px-3 py-2">
                            <dt className="text-[11px] text-neutral-500">Margin</dt>
                            <dd className="text-base sm:text-lg font-black tabular-nums text-chalk">
                              {secondPoints !== null ? `+${roundPoints(roundPoints(spotlight.points) - secondPoints)}` : '-'}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </Link>
                  )}

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
                    <Link
                      to={
                        seasonComplete && lastRace
                          ? `/race/${activeSeasonYear}/${lastRace.round}`
                          : nextEvent?.round
                            ? `/race/${activeSeasonYear}/${nextEvent.round}`
                            : '/races'
                      }
                      className="bc-button inline-flex h-11 items-center justify-center px-4 sm:px-6 bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      {seasonComplete ? 'Finale results' : 'View race details'}
                    </Link>
                    <Link
                      to="/races"
                      className="bc-button inline-flex h-11 items-center justify-center px-4 sm:px-6 bg-neutral-800 hover:bg-neutral-700 text-chalk text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      Open telemetry
                    </Link>
                  </div>
                </div>

                {/* Right: circuit map */}
                <div className="lg:col-span-5 flex flex-col justify-between border border-white/10 bg-[#08090b]/80 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 mb-3">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-semibold text-neutral-300">
                      <span className="whitespace-nowrap">Circuit Map</span>
                      <span className="truncate max-w-[190px] sm:max-w-[200px] text-xs sm:text-sm text-neutral-400">{circuitSpec.circuitName}</span>
                    </div>
                    {hasVectorGeom && (
                      <div
                        role="tablist"
                        aria-label="Dashboard Circuit View Modes"
                        className="grid sm:inline-grid w-full sm:w-auto grid-cols-3 gap-1 sm:gap-0.5 shrink-0"
                      >
                        {(['Turns', 'Sectors', 'Aero'] as const).map((mode) => {
                          const isActive = dashTrackMode === mode;
                          return (
                            <button
                              key={mode}
                              id={`dash-circuit-tab-${mode.toLowerCase()}`}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              aria-controls="dash-circuit-tabpanel"
                              title={mode === 'Aero' ? 'Active Aero: FIA-designated Straight Mode (low-drag) zones' : undefined}
                              onClick={() => setDashTrackMode(mode)}
                              className={`bc-button min-h-11 sm:min-h-8 px-3 sm:px-3.5 text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                                isActive ? 'bg-red-600 text-white' : 'bg-neutral-850 text-neutral-300 hover:text-white'
                              }`}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div
                    id="dash-circuit-tabpanel"
                    role="tabpanel"
                    aria-labelledby={hasVectorGeom ? `dash-circuit-tab-${dashTrackMode.toLowerCase()}` : undefined}
                    className="relative flex items-center justify-center py-2 my-auto min-h-[230px] sm:min-h-[280px] w-full"
                  >
                    <CircuitVectorView
                      circuitLookup={circuitLookup}
                      mode={dashTrackMode}
                      tone="red"
                      fallbackImg={trackMapImg}
                      showCornerFunFact={false}
                      interactiveCorners={false}
                      className="w-full h-full min-h-[230px] sm:min-h-[280px] max-h-[320px]"
                    />
                  </div>

                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/10 border border-white/10 mt-2">
                    {[
                      { label: 'Length', value: circuitSpec.length },
                      { label: 'Turns', value: circuitSpec.turns },
                      { label: 'Laps', value: circuitSpec.laps },
                      {
                        label: 'Lap record',
                        value: circuitSpec.lapRecord ? circuitSpec.lapRecord.split(' ')[0] : 'N/A',
                        accent: true,
                      },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-[#08090b] px-3 py-2.5 text-center">
                        <dt className="text-[11px] text-neutral-500">{stat.label}</dt>
                        <dd className={`text-sm font-black tabular-nums whitespace-nowrap ${stat.accent ? 'text-red-400' : 'text-chalk'}`}>
                          {stat.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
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
            className={`2xl:col-span-4 bc-card p-4 sm:p-6 flex flex-col ${sortedTeamStandings.length >= 4 ? '' : 'self-start'}`}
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
                className="min-h-11 sm:min-h-0 text-xs font-mono font-bold uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors inline-flex items-center group"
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
          <section className="bc-card p-8 text-center">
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
