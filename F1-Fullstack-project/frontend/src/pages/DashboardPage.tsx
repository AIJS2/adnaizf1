// src/DashboardPage - Next-Gen F1 Telemetry & Championship Dashboard

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAllRaces, fetchDashboardData } from '../services/api';
import type { Race } from '../types/f1';

import ErrorState from '../components/layout/ErrorState';
import { Link } from 'react-router-dom';
import { 
  Calendar, ChevronRight, Flag, Gauge, Zap, Activity, Calculator, Swords, Crown, Target, Shield, Flame,
  FlagTriangleRight
} from 'lucide-react';
import { teamLogos, getDriverColor } from '../data/teamData';
import { getTrackMap, getCountryCode } from '../data/trackData';
import { getCircuitSpec } from '../data/circuitSpecs';
import { CountryFlag } from '../components/ui/CountryFlag';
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
import ChampionshipClinchBanner from '../components/championship/ChampionshipClinchBanner';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

// =======================================================================
// --- MAIN DASHBOARD PAGE ---
// =======================================================================
function DashboardPage() {
  useDocumentTitle('Dashboard');
  const currentYear = new Date().getFullYear();
  const prevYear = currentYear - 1;
  const shouldReduceMotion = useReducedMotion();
  const [dashTrackMode, setDashTrackMode] = useState<CircuitVectorMode>('Turns');

  const sectionVariants: Variants = {
    hidden: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 16 },
    visible: (index: number) => ({
      opacity: 1,
      y: 0,
      transition: {
        delay: shouldReduceMotion ? 0 : index * 0.05,
        duration: shouldReduceMotion ? 0 : 0.35,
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
    }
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
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 md:py-8 space-y-6">
          <div className="space-y-6" role="status" aria-label="Loading dashboard telemetry">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 pit-panel pit-shimmer rounded-xl p-4 flex flex-col justify-between">
                  <div className="h-2.5 w-24 bg-white/10 rounded-xs" />
                  <div className="h-5 w-36 bg-white/15 rounded-xs" />
                </div>
              ))}
            </div>
            <div className="h-[420px] pit-panel pit-shimmer rounded-2xl w-full" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-[400px] pit-panel pit-shimmer rounded-xl w-full" />
              <div className="h-[400px] pit-panel pit-shimmer rounded-xl w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  // Derived Values
  const raceAnalytics = dashboardData?.race_analytics ?? [];
  const upcomingRace = raceAnalytics.find(r => r.status === 'Upcoming') || raceAnalytics[raceAnalytics.length - 1];
  const finishedRaces = raceAnalytics.filter(r => r.status === 'Finished');
  const lastRace = finishedRaces.length > 0 ? finishedRaces[finishedRaces.length - 1] : null;

  const driverStandings = dashboardData?.driver_standings ?? [];
  const p1Driver = driverStandings[0];
  const p2Driver = driverStandings[1];
  const p1Team = dashboardData?.team_standings?.[0];
  const p2Team = dashboardData?.team_standings?.[1];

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
    upcomingRace ?? (dashboardData?.next_race_event?.name ? { name: dashboardData.next_race_event.name } : null)
  );

  const countryCode = getCountryCode(
    upcomingRace ?? (nextEvent ? { ...nextEvent, location: nextEvent.location } : { name: heroRaceName })
  );

  const circuitLookup = {
    round: nextEvent?.round ?? (typeof upcomingRace?.round === 'number' ? upcomingRace.round : Number(upcomingRace?.round)),
    name: nextEvent?.name ?? upcomingRace?.name ?? heroRaceName,
    location: nextEvent?.location ?? upcomingRace?.location,
  };

  const hasVectorGeom = Boolean(getCircuitGeometry(circuitLookup));

  const circuitSpec = getCircuitSpec(
    nextEvent?.location || upcomingRace?.location || upcomingRace?.name || heroRaceName
  );

  const rawSessionName = dashboardData?.next_race_event?.name || '';
  const sessionParts = rawSessionName.split(' - ');
  const nextSessionLabel = sessionParts.length > 1 ? sessionParts.slice(1).join(' - ') : null;

  const teamStandings = dashboardData?.team_standings ?? [];
  const maxTeamPoints = safeMax(teamStandings.map(t => toNumber(t.points)), 1);

  // Points arrive as NumericString from the API, so coerce float-safely once at the boundary.
  const p1Points = roundPoints(p1Driver?.points);
  const p2Points = roundPoints(p2Driver?.points);

  // Title Fight gap calculation (half-point safe)
  const p1Name = p1Driver?.name ?? '';
  const p2Name = p2Driver?.name ?? '';
  const titleGap = (p1Driver && p2Driver) ? roundPoints(p1Points - p2Points) : 0;
  const totalDuelPoints = (p1Driver && p2Driver) ? (p1Points + p2Points) : 1;
  const p1DuelPct = (p1Driver && p2Driver && totalDuelPoints > 0)
    ? Math.round((p1Points / totalDuelPoints) * 100)
    : 50;
  const teamGap = (p1Team && p2Team) ? roundPoints(roundPoints(p1Team.points) - roundPoints(p2Team.points)) : null;

  // Mathematical championship clinching & elimination calculations using full season calendar when available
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

  const wdcEntries: ChampionshipEntry[] = driverStandings.map((d) => ({
    name: d.name,
    team: d.team,
    position: d.position,
    points: roundPoints(d.points),
    wins: typeof d.wins === 'number' ? d.wins : undefined,
    podiums: typeof d.podiums === 'number' ? d.podiums : undefined,
    countback: Array.isArray(d.countback) ? d.countback : undefined,
  }));

  const wccEntries: ChampionshipEntry[] = teamStandings.map((t) => ({
    name: t.name,
    position: t.position,
    points: roundPoints(t.points),
    wins: typeof t.wins === 'number' ? t.wins : undefined,
    podiums: typeof t.podiums === 'number' ? t.podiums : undefined,
    countback: Array.isArray(t.countback) ? t.countback : undefined,
  }));

  const wdcCalc = evaluateChampionship(wdcEntries, {
    races: fullSeasonRaces,
    totalRaces: dashboardData?.total_races || fullSeasonRaces.length || 24,
    isConstructor: false,
  });

  const wccCalc = evaluateChampionship(wccEntries, {
    races: fullSeasonRaces,
    totalRaces: dashboardData?.total_races || fullSeasonRaces.length || 24,
    isConstructor: true,
  });

  const eliminatedDriverNames = new Set(
    wdcCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name)
  );
  const eliminatedTeamNames = new Set(
    wccCalc.entries.filter((e) => e.isEliminated).map((e) => e.entry.name)
  );

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans selection:bg-red-600">
      <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 space-y-5 sm:space-y-6">

        {/* 1. UNIFIED PIT WALL COMMAND RIBBON & SEASON PULSE */}
        <motion.section
          aria-label="Season Quick Pulse"
          initial="hidden"
          animate="visible"
          custom={0}
          variants={sectionVariants}
          className="pit-panel rounded-2xl p-4 sm:p-5 relative overflow-hidden"
        >
          <span className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-red-600 via-amber-400/60 to-cyan-400" aria-hidden="true" />
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 mb-4 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-sm bg-red-600/15 border border-red-500/40 text-[10px] font-mono font-black uppercase tracking-[0.2em] text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 motion-safe:animate-pulse" />
                CH-01 // PIT WALL COMMAND DECK
              </span>
              <h2 className="text-lg sm:text-xl font-black italic uppercase tracking-tight text-white font-display">
                {dashboardData?.year ?? currentYear} FIA Formula 1 Telemetry Hub
              </h2>
            </div>

            {/* Integrated Quick Module Launchpad in Command Ribbon */}
            <nav aria-label="Quick Actions" className="flex flex-wrap items-center gap-2">
              <Link
                to="/live"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-[11px] font-mono font-black uppercase tracking-wider text-cyan-300 transition-colors"
              >
                <Activity size={13} className="text-cyan-400" /> Live Timing
              </Link>
              <Link
                to="/races"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/10 hover:bg-red-600/20 border border-red-500/30 text-[11px] font-mono font-black uppercase tracking-wider text-red-300 transition-colors"
              >
                <Gauge size={13} className="text-red-400" /> Telemetry
              </Link>
              <Link
                to="/compare"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-[11px] font-mono font-black uppercase tracking-wider text-purple-300 transition-colors"
              >
                <Swords size={13} className="text-purple-400" /> Driver Duel
              </Link>
              <Link
                to="/simulator"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[11px] font-mono font-black uppercase tracking-wider text-emerald-300 transition-colors"
              >
                <Calculator size={13} className="text-emerald-400" /> Simulator
              </Link>
              <Link
                to="/stats"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/30 text-[11px] font-mono font-black uppercase tracking-wider text-yellow-300 transition-colors"
              >
                <Crown size={13} className="text-yellow-400" /> Standings
              </Link>
            </nav>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Link
              to="/races"
              className="relative overflow-hidden bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-red-500/40 rounded-xl p-3.5 flex items-center gap-3.5 group transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <div className="w-10 h-10 rounded-lg bg-red-600/12 border border-red-500/25 flex items-center justify-center text-red-500 shrink-0">
                <Calendar size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-red-400 transition-colors">Season Calendar</span>
                <p className="text-sm sm:text-base font-black text-white truncate telemetry-readout mt-0.5">
                  {lastRace ? <>{lastRace.round} <span className="text-neutral-400 font-medium">/ {dashboardData?.total_races || 24}</span> Races</> : `${dashboardData?.year ?? currentYear} FIA F1 Season`}
                </p>
                {lastRace && <p className="text-[11px] text-neutral-400 mt-0.5 truncate">Next: {upcomingRace?.name || 'End of Season'}</p>}
              </div>
            </Link>

            <Link
              to="/stats"
              className="relative overflow-hidden bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-yellow-500/40 rounded-xl p-3.5 flex items-center gap-3.5 group transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-yellow-500"
            >
              <div className="w-10 h-10 rounded-lg bg-yellow-500/12 border border-yellow-500/25 flex items-center justify-center text-yellow-400 shrink-0">
                <Crown size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-yellow-400 transition-colors">
                  {wdcCalc.isClinched ? `${dashboardData?.year ?? currentYear} WDC Champion` : 'Drivers Leader'}
                </span>
                <p className="text-sm sm:text-base font-black text-white truncate telemetry-readout mt-0.5">
                  {p1Driver ? `${p1Name || 'Unknown Driver'} (${formatPoints(p1Driver.points)} PTS)` : '-'}
                </p>
                {p2Driver && p2Name && (
                  <p className="text-[11px] text-neutral-400 mt-0.5 truncate telemetry-readout">
                    {wdcCalc.isClinched
                      ? `Clinched (+${formatPoints(wdcCalc.gap)} PTS • ${formatPoints(wdcCalc.maxRemainingPoints)} pts left)`
                      : `+${formatPoints(titleGap)} PTS ahead of ${p2Name.split(' ').pop()}`}
                  </p>
                )}
              </div>
            </Link>

            <Link
              to="/stats"
              className="relative overflow-hidden bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-cyan-500/40 rounded-xl p-3.5 flex items-center gap-3.5 group transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-cyan-500"
            >
              <div className="w-10 h-10 rounded-lg bg-cyan-500/12 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
                <Shield size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-cyan-400 transition-colors">
                  {wccCalc.isClinched ? `${dashboardData?.year ?? currentYear} WCC Champion` : 'Constructors Leader'}
                </span>
                <p className="text-sm sm:text-base font-black text-white truncate telemetry-readout mt-0.5">
                  {p1Team ? `${p1Team.name} (${formatPoints(p1Team.points)} PTS)` : '-'}
                </p>
                {p2Team && (
                  <p className="text-[11px] text-neutral-400 mt-0.5 truncate telemetry-readout">
                    {wccCalc.isClinched
                      ? `Clinched (+${formatPoints(wccCalc.gap)} PTS • ${formatPoints(wccCalc.maxRemainingPoints)} pts left)`
                      : `+${formatPoints(teamGap ?? 0)} PTS ahead of ${p2Team.name}`}
                  </p>
                )}
              </div>
            </Link>

            <Link
              to="/races"
              className="relative overflow-hidden bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-orange-500/40 rounded-xl p-3.5 flex items-center gap-3.5 group transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              <div className="w-10 h-10 rounded-lg bg-orange-500/12 border border-orange-500/25 flex items-center justify-center text-orange-400 shrink-0">
                <Flame size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-orange-400 transition-colors">Last GP Winner</span>
                <p className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                  {lastRace?.winner ? `${lastRace.winner}` : (dashboardData?.last_race_name || '-')}
                </p>
                {lastRace && <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{lastRace.name}</p>}
              </div>
            </Link>
          </div>
        </motion.section>

        {/* 1b. MATHEMATICAL CHAMPIONSHIP CLINCH & ELIMINATION ANNOUNCEMENT */}
        {(wdcCalc.isClinched || wccCalc.isClinched) && (
          <motion.section
            aria-label="Championship Title Clinched"
            initial="hidden"
            animate="visible"
            custom={0.5}
            variants={sectionVariants}
          >
            <ChampionshipClinchBanner
              drivers={wdcEntries}
              teams={wccEntries}
              races={fullSeasonRaces}
              totalRaces={dashboardData?.total_races || fullSeasonRaces.length || 24}
              currentYear={dashboardData?.year ?? currentYear}
            />
          </motion.section>
        )}

        {/* 2. ASYMMETRIC COMMAND DECK: NEXT GP HERO (7 COLS) + WDC TITLE FIGHT TOWER (5 COLS) */}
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
            <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-red-600 via-red-500/70 to-cyan-400/50" aria-hidden="true" />
            <div className="pointer-events-none absolute -top-32 -left-32 w-80 h-80 rounded-full bg-red-600/12 blur-[100px]" aria-hidden="true" />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch relative z-10 flex-1">
              {/* Command & Countdown */}
              <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className="bg-red-600/20 text-red-400 border border-red-500/35 text-[11px] font-mono font-black uppercase tracking-wider px-2.5 py-1 rounded-sm flex items-center gap-1.5">
                      <Zap size={12} className="fill-red-500" />
                      Next Grand Prix Hub &bull; {nextEvent?.round ? `Round ${nextEvent.round}` : 'Upcoming'}
                    </span>

                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-sm bg-neutral-950/85 border border-white/10 text-neutral-200 text-xs font-bold">
                      {countryCode && <CountryFlag code={countryCode} alt="" className="w-4 h-auto rounded-xs" />}
                      <span>{nextEvent?.location || circuitSpec.circuitName}</span>
                    </div>

                    {heroPhase === 'race_day' && (
                      <span className="bg-amber-500/20 text-amber-300 border border-amber-500/50 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-sm flex items-center gap-1.5 motion-safe:animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> Race Day · Today
                      </span>
                    )}
                    {heroPhase === 'live' && (
                      <span className="bg-green-500/20 text-green-400 border border-green-500/50 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-sm flex items-center gap-1.5 motion-safe:animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-400" /> Live On Track
                      </span>
                    )}
                  </div>

                  <h1 className="text-3xl sm:text-4xl lg:text-4xl 2xl:text-5xl font-black italic uppercase tracking-tight text-white leading-[1.05]">
                    {heroRaceName}
                  </h1>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-300 font-medium">
                    <span className="font-bold text-white">{circuitSpec.circuitName}</span>
                    <span className="text-neutral-600 hidden sm:inline">&bull;</span>
                    <span className="text-neutral-400 font-mono">{circuitSpec.laps} Laps ({circuitSpec.raceDistance})</span>
                    {nextSessionLabel && (
                      <>
                        <span className="text-neutral-600 hidden sm:inline">&bull;</span>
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
                      <Activity size={12} className="text-red-500" />
                      <span>Countdown To Track Action</span>
                    </div>
                    <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    to={nextEvent?.round ? `/race/${dashboardData?.year}/${nextEvent.round}` : `/races`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-lg font-black uppercase tracking-wider text-xs transition-all shadow-lg shadow-red-600/30"
                  >
                    <Flag size={15} /> View Race Details
                  </Link>
                  <Link
                    to="/races"
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-900/90 hover:bg-neutral-850 text-neutral-200 hover:text-white border border-white/10 hover:border-red-500/40 rounded-lg font-bold text-xs uppercase tracking-wider transition-all"
                  >
                    <Gauge size={15} className="text-red-400" /> Open Telemetry
                  </Link>
                </div>
              </div>

              {/* Circuit Telemetry Pod */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-neutral-950/85 border border-white/10 rounded-xl p-4 relative overflow-hidden pit-grid-bg">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5 mb-2.5 relative z-10">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-black uppercase tracking-wider text-neutral-300">
                    <Activity size={13} className="text-red-500" />
                    <span>Circuit Telemetry</span>
                  </div>
                  {hasVectorGeom && (
                    <div
                      role="tablist"
                      aria-label="Dashboard Circuit View Modes"
                      className="inline-flex items-center p-0.5 rounded-lg bg-neutral-900/95 border border-white/10"
                    >
                      {(['Turns', 'Sectors', 'DRS'] as const).map((mode) => {
                        const isActive = dashTrackMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => setDashTrackMode(mode)}
                            className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-black uppercase tracking-wider transition-all cursor-pointer ${
                              isActive
                                ? 'bg-red-600 text-white'
                                : 'text-neutral-400 hover:text-white'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="relative flex items-center justify-center py-1 my-auto min-h-[155px] w-full">
                  <CircuitVectorView
                    circuitLookup={circuitLookup}
                    mode={dashTrackMode}
                    tone="red"
                    fallbackImg={trackMapImg}
                    showCornerFunFact={false}
                    interactiveCorners={false}
                    className="w-full h-full min-h-[155px]"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-2.5 border-t border-white/10 relative z-10">
                  <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 text-center">
                    <span className="block text-[8px] font-mono font-bold text-neutral-500 uppercase tracking-widest">LENGTH</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block telemetry-readout">{circuitSpec.length}</span>
                  </div>
                  <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 text-center">
                    <span className="block text-[8px] font-mono font-bold text-neutral-500 uppercase tracking-widest">TURNS</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block telemetry-readout">{circuitSpec.turns}</span>
                  </div>
                  <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 text-center">
                    <span className="block text-[8px] font-mono font-bold text-neutral-500 uppercase tracking-widest">LAPS</span>
                    <span className="font-mono font-black text-xs text-white mt-0.5 block telemetry-readout">{circuitSpec.laps}</span>
                  </div>
                  <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 text-center">
                    <span className="block text-[8px] font-mono font-bold text-neutral-500 uppercase tracking-widest">RECORD</span>
                    <span className="font-mono font-black text-xs text-red-400 mt-0.5 block truncate telemetry-readout" title={circuitSpec.lapRecord || 'Official'}>
                      {circuitSpec.lapRecord ? circuitSpec.lapRecord.split(' ')[0] : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Right 5 Columns: World Championship Title Fight Tower */}
          <div className="xl:col-span-5 flex flex-col">
            {p1Driver && p2Driver ? (() => {
              const p1TeamColor = getDriverColor(p1Name, p1Driver.team);
              let p2TeamColor = getDriverColor(p2Name, p2Driver.team);
              if (p1Driver.team && p2Driver.team && (p1Driver.team === p2Driver.team || p1TeamColor.toLowerCase() === p2TeamColor.toLowerCase())) {
                p2TeamColor = getDriverColor(p2Name, p2Driver.team, true);
                if (p1TeamColor.toLowerCase() === p2TeamColor.toLowerCase()) {
                  p2TeamColor = '#FACC15';
                }
              }

              return (
                <motion.section
                  aria-label="Title Fight Battle"
                  initial="hidden"
                  animate="visible"
                  custom={2}
                  variants={sectionVariants}
                  className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden flex-1 flex flex-col justify-between"
                >
                  <div
                    className="h-1 w-full absolute top-0 left-0 right-0 z-20"
                    style={{ background: `linear-gradient(90deg, ${p1TeamColor} 0%, ${p2TeamColor} 100%)` }}
                    aria-hidden="true"
                  />
                  <div className="absolute top-0 left-0 w-1/3 h-full opacity-15 pointer-events-none blur-3xl" style={{ backgroundColor: p1TeamColor }} />
                  <div className="absolute top-0 right-0 w-1/3 h-full opacity-15 pointer-events-none blur-3xl" style={{ backgroundColor: p2TeamColor }} />

                  <div className="flex items-center justify-between mb-4 relative z-10">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-500">
                        <Swords size={18} />
                      </div>
                      <div>
                        <span className="pit-kicker text-neutral-400">WDC Head-to-Head Duel</span>
                        <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white flex items-center gap-2 font-display">
                          {wdcCalc.isClinched ? (
                            <>Championship <span className="text-yellow-400">Clinched</span></>
                          ) : (
                            <>Title Fight <span className="text-red-500">Battle</span></>
                          )}
                        </h2>
                      </div>
                    </div>
                    <Link to="/simulator" className="text-[11px] uppercase font-bold font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 group bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/25 transition-colors">
                      <Calculator size={13} />
                      Predict <ChevronRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  </div>

                  {/* Stacked Vertical Head-to-Head Contender Pods */}
                  <div className="space-y-3 mb-4 relative z-10 my-auto">
                    <Link
                      to={`/driver/${p1Name ? p1Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                      className="group bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-white/25 rounded-xl p-4 transition-ui flex items-center justify-between relative overflow-hidden"
                    >
                      <div
                        className="absolute left-0 top-0 bottom-0 w-1.5"
                        style={{ backgroundColor: p1TeamColor, boxShadow: `0 0 12px ${p1TeamColor}80` }}
                      />
                      <div className="flex items-center gap-3.5 ml-2 min-w-0">
                        <div className="text-3xl font-black font-mono italic text-chalk telemetry-readout">P1</div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-extrabold text-white text-base sm:text-lg group-hover:text-red-400 transition-colors uppercase tracking-tight truncate">
                              {p1Name || 'Unknown Driver'}
                            </h3>
                            {wdcCalc.isClinched ? (
                              <span className="text-[9px] font-mono font-black bg-yellow-500/25 text-yellow-300 px-1.5 py-0.5 rounded-sm border border-yellow-400/50 flex items-center gap-1">
                                <Crown size={9} /> WORLD CHAMPION
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono font-bold bg-yellow-500/10 text-yellow-400 px-1.5 py-0.5 rounded-sm border border-yellow-500/30 flex items-center gap-1">
                                <Crown size={9} /> LEADER
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 mt-0.5 flex items-center gap-2">
                            {teamLogos[p1Driver.team ?? ''] && <img src={teamLogos[p1Driver.team ?? '']} alt={p1Driver.team ?? ''} width={18} height={14} className="h-3.5 w-auto" />}
                            <span className="font-semibold uppercase tracking-wider truncate">{p1Driver.team || 'Unknown Team'}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <AnimatedNumber value={p1Points} className="text-3xl font-black font-mono text-white tracking-tighter telemetry-readout" />
                        <span className="text-[9px] font-mono text-neutral-500 font-bold uppercase tracking-widest block">PTS</span>
                      </div>
                    </Link>

                    <Link
                      to={`/driver/${p2Name ? p2Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                      className="group bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 hover:border-white/25 rounded-xl p-4 transition-ui flex items-center justify-between relative overflow-hidden"
                    >
                      <div
                        className="absolute left-0 top-0 bottom-0 w-1.5"
                        style={{ backgroundColor: p2TeamColor, boxShadow: `0 0 12px ${p2TeamColor}80` }}
                      />
                      <div className="flex items-center gap-3.5 ml-2 min-w-0">
                        <div className="text-3xl font-black font-mono italic text-chalk telemetry-readout">P2</div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-extrabold text-white text-base sm:text-lg group-hover:text-red-400 transition-colors uppercase tracking-tight truncate">
                              {p2Name || 'Unknown Driver'}
                            </h3>
                            {eliminatedDriverNames.has(p2Name) ? (
                              <span className="text-[9px] font-mono font-bold bg-neutral-800/80 text-neutral-400 px-1.5 py-0.5 rounded-sm border border-neutral-700">
                                ELIMINATED
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono font-bold bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded-sm border border-red-500/30 flex items-center gap-1">
                                <Target size={9} /> HUNTING
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 mt-0.5 flex items-center gap-2">
                            {teamLogos[p2Driver.team ?? ''] && <img src={teamLogos[p2Driver.team ?? '']} alt={p2Driver.team ?? ''} width={18} height={14} className="h-3.5 w-auto" />}
                            <span className="font-semibold uppercase tracking-wider truncate">{p2Driver.team || 'Unknown Team'}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <AnimatedNumber value={p2Points} className="text-3xl font-black font-mono text-white tracking-tighter telemetry-readout" />
                        <span className="text-[9px] font-mono text-neutral-500 font-bold uppercase tracking-widest block">PTS</span>
                      </div>
                    </Link>
                  </div>

                  {/* Duel Gap Bar */}
                  <div className="bg-neutral-950/90 border border-white/10 rounded-xl p-3.5 relative z-10">
                    <div className="flex justify-between items-center text-xs font-mono text-neutral-300 mb-2.5 telemetry-readout">
                      <span className="font-black text-white text-xs tracking-tight truncate">{p1Name.split(' ').pop() || p1Name} <span className="text-neutral-500">({p1DuelPct}%)</span></span>
                      <span className={`px-2.5 py-0.5 rounded-sm font-black text-[10px] tracking-widest border ${
                        wdcCalc.isClinched
                          ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                          : 'bg-neutral-900 text-red-400 border-red-500/30'
                      }`}>
                        GAP: <AnimatedNumber value={titleGap} /> PTS
                      </span>
                      <span className="font-black text-white text-xs tracking-tight truncate"><span className="text-neutral-500">({100 - p1DuelPct}%)</span> {p2Name.split(' ').pop() || p2Name}</span>
                    </div>
                    <div className="w-full bg-neutral-900 rounded-full h-2.5 overflow-hidden flex border border-white/10">
                      <div
                        className="h-full transition-ui duration-1000"
                        style={{ width: `${p1DuelPct}%`, backgroundColor: p1TeamColor }}
                      />
                      <div className="w-1 h-full bg-neutral-950 shrink-0 z-10" />
                      <div
                        className="h-full transition-ui duration-1000"
                        style={{ width: `${100 - p1DuelPct}%`, backgroundColor: p2TeamColor }}
                      />
                    </div>
                  </div>
                </motion.section>
              );
            })() : (
              <div className="pit-panel rounded-2xl p-6 flex-1 flex flex-col justify-center items-center text-center">
                <Swords size={32} className="text-neutral-600 mb-3" />
                <h2 className="text-lg font-black uppercase tracking-tight text-white">Title Fight Standby</h2>
                <p className="text-xs text-neutral-400 mt-1 max-w-xs">Head-to-head championship telemetry activates once points are awarded.</p>
              </div>
            )}
          </div>
        </div>

        {/* 3. THREE-COLUMN CHAMPIONSHIP & CALENDAR MATRIX: WDC (4 COLS) + WCC CONSTRUCTORS (4 COLS) + RECENT RACES (4 COLS) */}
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
              drivers={driverStandings.slice(0, 7)}
              championName={wdcCalc.isClinched ? wdcCalc.champion?.name : undefined}
              eliminatedNames={eliminatedDriverNames}
            />
          </div>

          {/* Column 2: Constructors Championship Matrix (4 cols) */}
          <div aria-label="Top Constructors Championship" className="xl:col-span-4 pit-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between relative overflow-hidden">
            <div className="h-0.5 w-full bg-linear-to-r from-cyan-400 via-cyan-500/40 to-transparent absolute top-0 left-0 right-0" aria-hidden="true" />
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
                    <Shield size={20} />
                  </div>
                  <div>
                    <span className="pit-kicker text-neutral-400">WCC Classification</span>
                    <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white">
                      Top Constructors
                    </h2>
                  </div>
                </div>
                <Link to="/stats" className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-400 hover:text-cyan-300 transition-colors flex items-center group">
                  All <ChevronRight size={14} className="ml-0.5 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
                {(dashboardData?.team_standings?.slice(0, 4) || []).map((team: TeamStanding, index: number) => (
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
              year={dashboardData?.year ?? currentYear}
            />
          </div>
        </motion.section>

        {/* 4. EMPTY SEASON NOTICE */}
        {driverStandings.length === 0 && raceAnalytics.length === 0 && (
          <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-8 text-center backdrop-blur-xl">
            <FlagTriangleRight className="mx-auto mb-3 text-neutral-600" size={36} />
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
