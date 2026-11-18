// src/DashboardPage - Next-Gen F1 Telemetry & Championship Dashboard

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchDashboardData } from '../services/api';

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
import { safeMax, toNumber } from '../utils/data';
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

  // Points arrive as NumericString from the API, so coerce once at the boundary.
  const p1Points = Number(p1Driver?.points) || 0;
  const p2Points = Number(p2Driver?.points) || 0;

  // Title Fight gap calculation
  const p1Name = p1Driver?.name ?? '';
  const p2Name = p2Driver?.name ?? '';
  const titleGap = (p1Driver && p2Driver) ? Math.round(p1Points - p2Points) : 0;
  const totalDuelPoints = (p1Driver && p2Driver) ? (p1Points + p2Points) : 1;
  const p1DuelPct = (p1Driver && p2Driver && totalDuelPoints > 0)
    ? Math.round((p1Points / totalDuelPoints) * 100)
    : 50;
  const teamGap = (p1Team && p2Team) ? Math.round(Number(p1Team.points) - Number(p2Team.points)) : null;

  // Mathematical championship clinching & elimination calculations
  const raceEntries: ChampionshipRace[] = raceAnalytics.map((r) => ({
    round: typeof r.round === 'number' ? r.round : Number(r.round),
    name: r.name,
    date: r.date,
    status: r.status,
  }));

  const wdcEntries: ChampionshipEntry[] = driverStandings.map((d) => ({
    name: d.name,
    team: d.team,
    points: toNumber(d.points),
  }));

  const wccEntries: ChampionshipEntry[] = teamStandings.map((t) => ({
    name: t.name,
    points: toNumber(t.points),
  }));

  const wdcCalc = evaluateChampionship(wdcEntries, {
    races: raceEntries,
    totalRaces: dashboardData?.total_races || raceEntries.length || 24,
    isConstructor: false,
  });

  const wccCalc = evaluateChampionship(wccEntries, {
    races: raceEntries,
    totalRaces: dashboardData?.total_races || raceEntries.length || 24,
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
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 md:py-8 space-y-6 sm:space-y-8">

        {/* 1. SEASON PULSE BAR */}
        <motion.section
          aria-label="Season Quick Pulse"
          initial="hidden"
          animate="visible"
          custom={0}
          variants={sectionVariants}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4"
        >
          <Link
            to="/races"
            className="relative overflow-hidden pit-panel pit-panel-interactive rounded-xl p-4 flex items-center gap-3.5 group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <span className="absolute inset-x-0 top-0 h-[2px] bg-linear-to-r from-red-600 via-red-500/60 to-transparent" aria-hidden="true" />
            <div className="w-11 h-11 rounded-lg bg-red-600/12 border border-red-500/25 flex items-center justify-center text-red-500 shrink-0 group-hover:scale-105 transition-transform">
              <Calendar size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0 relative z-10 flex-1">
              <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-red-400 transition-colors">Season Calendar</span>
              <p className="text-base font-black text-white truncate drop-shadow-sm telemetry-readout mt-0.5">
                {lastRace ? <>{lastRace.round} <span className="text-neutral-400 font-medium">/ {dashboardData?.total_races || 24}</span> Races</> : `${dashboardData?.year ?? currentYear} FIA F1 Season`}
              </p>
              {lastRace && <p className="text-xs text-neutral-400 mt-0.5 truncate group-hover:text-neutral-300 transition-colors">Next: {upcomingRace?.name || 'End of Season'}</p>}
            </div>
          </Link>

          <Link
            to="/stats"
            className="relative overflow-hidden pit-panel pit-panel-interactive rounded-xl p-4 flex items-center gap-3.5 group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-yellow-500"
          >
            <span className="absolute inset-x-0 top-0 h-[2px] bg-linear-to-r from-yellow-400 via-amber-500/60 to-transparent" aria-hidden="true" />
            <div className="w-11 h-11 rounded-lg bg-yellow-500/12 border border-yellow-500/25 flex items-center justify-center text-yellow-400 shrink-0 group-hover:scale-105 transition-transform">
              <Crown size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0 relative z-10 flex-1">
              <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-yellow-400 transition-colors">
                {wdcCalc.isClinched ? `${dashboardData?.year ?? currentYear} WDC Champion` : 'Drivers Leader'}
              </span>
              <p className="text-base font-black text-white truncate drop-shadow-sm telemetry-readout mt-0.5">
                {p1Driver ? `${p1Name || 'Unknown Driver'} (${parseInt(String(p1Driver.points), 10)} PTS)` : '-'}
              </p>
              {p2Driver && p2Name && (
                <p className="text-xs text-neutral-400 mt-0.5 truncate group-hover:text-neutral-300 transition-colors telemetry-readout">
                  {wdcCalc.isClinched
                    ? `Clinched (+${wdcCalc.gap} PTS • ${wdcCalc.maxRemainingPoints} pts left)`
                    : `+${Math.round(p1Points - p2Points)} PTS ahead of ${p2Name.split(' ').pop()}`}
                </p>
              )}
            </div>
          </Link>

          <Link
            to="/stats"
            className="relative overflow-hidden pit-panel pit-panel-interactive rounded-xl p-4 flex items-center gap-3.5 group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <span className="absolute inset-x-0 top-0 h-[2px] bg-linear-to-r from-cyan-400 via-cyan-500/60 to-transparent" aria-hidden="true" />
            <div className="w-11 h-11 rounded-lg bg-cyan-500/12 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0 group-hover:scale-105 transition-transform">
              <Shield size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0 relative z-10 flex-1">
              <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-cyan-400 transition-colors">
                {wccCalc.isClinched ? `${dashboardData?.year ?? currentYear} WCC Champion` : 'Constructors Leader'}
              </span>
              <p className="text-base font-black text-white truncate drop-shadow-sm telemetry-readout mt-0.5">
                {p1Team ? `${p1Team.name} (${parseInt(String(p1Team.points), 10)} PTS)` : '-'}
              </p>
              {p2Team && (
                <p className="text-xs text-neutral-400 mt-0.5 truncate group-hover:text-neutral-300 transition-colors telemetry-readout">
                  {wccCalc.isClinched
                    ? `Clinched (+${wccCalc.gap} PTS • ${wccCalc.maxRemainingPoints} pts left)`
                    : `+${teamGap} PTS ahead of ${p2Team.name}`}
                </p>
              )}
            </div>
          </Link>

          <Link
            to="/races"
            className="relative overflow-hidden pit-panel pit-panel-interactive rounded-xl p-4 flex items-center gap-3.5 group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <span className="absolute inset-x-0 top-0 h-[2px] bg-linear-to-r from-orange-500 via-amber-500/60 to-transparent" aria-hidden="true" />
            <div className="w-11 h-11 rounded-lg bg-orange-500/12 border border-orange-500/25 flex items-center justify-center text-orange-400 shrink-0 group-hover:scale-105 transition-transform">
              <Flame size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0 relative z-10 flex-1">
              <span className="text-[10px] font-mono uppercase font-black tracking-[0.18em] text-neutral-400 block group-hover:text-orange-400 transition-colors">Last GP Winner</span>
              <p className="text-base font-black text-white truncate drop-shadow-sm mt-0.5">
                {lastRace?.winner ? `${lastRace.winner}` : (dashboardData?.last_race_name || '-')}
              </p>
              {lastRace && <p className="text-xs text-neutral-400 mt-0.5 truncate group-hover:text-neutral-300 transition-colors">{lastRace.name}</p>}
            </div>
          </Link>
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
              races={raceEntries}
              totalRaces={dashboardData?.total_races || raceEntries.length || 24}
              currentYear={dashboardData?.year ?? currentYear}
            />
          </motion.section>
        )}

        {/* 2. NEXT GRAND PRIX COMMAND CENTER HERO */}
        <motion.section
          aria-label="Next Grand Prix Command Center"
          initial="hidden"
          animate="visible"
          custom={1}
          variants={sectionVariants}
          className="relative rounded-2xl pit-panel p-5 sm:p-7 md:p-8 xl:p-9 overflow-hidden group"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-red-600 via-red-500/70 to-cyan-400/50" aria-hidden="true" />
          {/* Subtle Ambient Red Glow */}
          <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-red-600/12 blur-[100px]" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-cyan-500/6 blur-[120px]" aria-hidden="true" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch relative z-10">
            {/* Left Column: Command & Countdown (7 cols on lg/xl) */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div>
                {/* Top Meta Bar */}
                <div className="flex flex-wrap items-center gap-2 mb-3.5">
                  <span className="bg-red-600/20 text-red-400 border border-red-500/35 text-[11px] font-mono font-black uppercase tracking-wider px-3 py-1 rounded-sm flex items-center gap-1.5 shadow-xs">
                    <Zap size={12} className="fill-red-500" />
                    Next Grand Prix Hub &bull; {nextEvent?.round ? `Round ${nextEvent.round}` : 'Upcoming'}
                  </span>

                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-neutral-950/85 border border-white/10 text-neutral-200 text-xs font-bold">
                    {countryCode && <CountryFlag code={countryCode} alt="" className="w-4 h-auto rounded-xs shadow-xs" />}
                    <span>{nextEvent?.location || circuitSpec.circuitName}</span>
                  </div>

                  {heroPhase === 'race_day' && (
                    <span className="bg-amber-500/20 text-amber-300 border border-amber-500/50 text-xs font-black uppercase tracking-wider px-3 py-1 rounded-sm flex items-center gap-1.5 motion-safe:animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> Race Day · Today
                    </span>
                  )}
                  {heroPhase === 'live' && (
                    <span className="bg-green-500/20 text-green-400 border border-green-500/50 text-xs font-black uppercase tracking-wider px-3 py-1 rounded-sm flex items-center gap-1.5 motion-safe:animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-400" /> Live On Track
                    </span>
                  )}
                </div>

                {/* Grand Prix Title */}
                <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-5xl xl:text-6xl font-black italic uppercase tracking-tight text-white leading-[1.05] drop-shadow-md">
                  {heroRaceName}
                </h1>

                {/* Dynamic Circuit & Session Subtitle */}
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm sm:text-base text-neutral-300 font-medium">
                  <span className="font-bold text-white">{circuitSpec.circuitName}</span>
                  <span className="text-neutral-600 hidden sm:inline">&bull;</span>
                  <span className="text-neutral-400 text-xs sm:text-sm font-mono">{circuitSpec.laps} Laps ({circuitSpec.raceDistance})</span>
                  {nextSessionLabel && (
                    <>
                      <span className="text-neutral-600 hidden sm:inline">&bull;</span>
                      <span className="text-neutral-400 text-xs sm:text-sm">
                        Session: <strong className="text-neutral-200 font-semibold">{nextSessionLabel}</strong>
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Countdown Timer */}
              {targetCountdownDate && (
                <div className="pt-1">
                  <div className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400 mb-2 flex items-center gap-1.5">
                    <Activity size={12} className="text-red-500" />
                    <span>Countdown To Track Action</span>
                  </div>
                  <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                </div>
              )}

              {/* Quick CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link 
                  to={nextEvent?.round ? `/race/${dashboardData?.year}/${nextEvent.round}` : `/races`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 sm:px-6 sm:py-3 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white rounded-lg font-black uppercase tracking-wider text-xs sm:text-sm transition-all duration-200 shadow-lg shadow-red-600/30 hover:shadow-red-600/50"
                >
                  <Flag size={16} /> View Race Details
                </Link>
                <Link 
                  to="/races"
                  className="inline-flex items-center gap-2 px-5 py-2.5 sm:px-6 sm:py-3 bg-neutral-900/90 hover:bg-neutral-850 active:bg-neutral-900 text-neutral-200 hover:text-white border border-white/10 hover:border-red-500/40 rounded-lg font-bold text-xs sm:text-sm uppercase tracking-wider transition-all duration-200"
                >
                  <Gauge size={16} className="text-red-400" /> Open Telemetry
                </Link>
                <Link
                  to="/simulator"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors ml-auto sm:ml-0"
                >
                  <Calculator size={14} /> Simulate Outcome <ChevronRight size={14} />
                </Link>
              </div>
            </div>

            {/* Right Column: Circuit Telemetry Pod (5 cols on lg/xl) */}
            <div className="lg:col-span-5 flex flex-col justify-between bg-neutral-950/80 border border-white/10 rounded-xl p-4 sm:p-5 md:p-6 backdrop-blur-xl relative overflow-hidden shadow-inner pit-grid-bg">
              {/* Circuit Pod Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3 relative z-10">
                <div className="flex items-center gap-2 text-xs font-mono font-black uppercase tracking-wider text-neutral-300">
                  <Activity size={14} className="text-red-500" />
                  <span>Circuit Telemetry</span>
                </div>
                {/* Segmented Mode Selector for Dashboard */}
                {hasVectorGeom && (
                  <div
                    role="tablist"
                    aria-label="Dashboard Circuit View Modes"
                    className="inline-flex items-center p-0.5 rounded-lg bg-neutral-900/95 border border-white/10 shadow-inner"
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
                          className={`px-2.5 py-1 rounded-md text-[10px] font-mono font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                            isActive
                              ? 'bg-red-600 text-white shadow-xs'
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

              {/* Circuit Map with Ambient Glow */}
              <div className="relative flex items-center justify-center py-2 my-auto min-h-[165px] sm:min-h-[195px] w-full">
                <CircuitVectorView
                  circuitLookup={circuitLookup}
                  mode={dashTrackMode}
                  tone="red"
                  fallbackImg={trackMapImg}
                  showCornerFunFact={false}
                  interactiveCorners={false}
                  className="w-full h-full min-h-[165px] sm:min-h-[195px]"
                />
              </div>

              {/* Circuit Telemetry Metric Badges */}
              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-white/10 relative z-10">
                <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 sm:p-2.5 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-500 uppercase tracking-widest">LENGTH</span>
                  <span className="font-mono font-black text-xs sm:text-sm text-white mt-0.5 block telemetry-readout">{circuitSpec.length}</span>
                </div>
                <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 sm:p-2.5 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-500 uppercase tracking-widest">TURNS</span>
                  <span className="font-mono font-black text-xs sm:text-sm text-white mt-0.5 block telemetry-readout">{circuitSpec.turns}</span>
                </div>
                <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 sm:p-2.5 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-500 uppercase tracking-widest">LAPS</span>
                  <span className="font-mono font-black text-xs sm:text-sm text-white mt-0.5 block telemetry-readout">{circuitSpec.laps}</span>
                </div>
                <div className="bg-neutral-900/90 border border-white/10 rounded-lg p-2 sm:p-2.5 text-center">
                  <span className="block text-[9px] font-mono font-bold text-neutral-500 uppercase tracking-widest">RECORD</span>
                  <span className="font-mono font-black text-xs sm:text-xs text-red-400 mt-0.5 block truncate telemetry-readout" title={circuitSpec.lapRecord || 'Official'}>
                    {circuitSpec.lapRecord ? circuitSpec.lapRecord.split(' ')[0] : 'N/A'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {/* 3. WORLD CHAMPIONSHIP TITLE FIGHT (P1 vs P2) */}
        {p1Driver && p2Driver && (() => {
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
              className="pit-panel rounded-2xl p-5 sm:p-6 md:p-8 relative overflow-hidden"
            >
              {/* Top dual-constructor laser bar */}
              <div
                className="h-1 w-full absolute top-0 left-0 right-0 z-20"
                style={{ background: `linear-gradient(90deg, ${p1TeamColor} 0%, ${p2TeamColor} 100%)` }}
                aria-hidden="true"
              />
              {/* Title Fight dramatic background gradients */}
              <div className="absolute top-0 left-0 w-1/3 h-full opacity-20 pointer-events-none blur-3xl transition-colors duration-1000" style={{ backgroundColor: p1TeamColor }} />
              <div className="absolute top-0 right-0 w-1/3 h-full opacity-20 pointer-events-none blur-3xl transition-colors duration-1000" style={{ backgroundColor: p2TeamColor }} />

              <div className="flex items-center justify-between mb-6 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-500">
                    <Swords size={20} />
                  </div>
                  <div>
                    <span className="pit-kicker text-neutral-400 mb-0.5">WDC Head-to-Head Telemetry</span>
                    <h2 className="text-xl md:text-2xl font-black uppercase tracking-tight text-white flex items-center gap-2 font-display">
                      {wdcCalc.isClinched ? (
                        <>Championship <span className="text-yellow-400">Clinched</span></>
                      ) : (
                        <>Title Fight <span className="text-red-500">Battle</span></>
                      )}
                    </h2>
                    <p className="text-xs text-neutral-400 font-medium">
                      {wdcCalc.isClinched
                        ? `${p1Name} is mathematically the ${dashboardData?.year ?? currentYear} World Champion`
                        : 'Head-to-head championship showdown'}
                    </p>
                  </div>
                </div>
                <Link to="/simulator" className="text-xs uppercase font-bold font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 group bg-emerald-500/10 px-3.5 py-2 rounded-lg border border-emerald-500/25 transition-colors">
                  <Calculator size={14} />
                  Predict <ChevronRight size={14} className="group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5 relative z-10">
                {/* P1 Driver Card */}
                <Link
                  to={`/driver/${p1Name ? p1Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                  className="group bg-neutral-950/80 hover:bg-neutral-900/95 border border-white/10 hover:border-white/25 rounded-xl p-5 transition-ui duration-300 flex items-center justify-between relative overflow-hidden shadow-lg"
                >
                  <div 
                    className="absolute left-0 top-0 bottom-0 w-2 group-hover:w-3 transition-ui duration-300" 
                    style={{ backgroundColor: p1TeamColor, boxShadow: `0 0 15px ${p1TeamColor}80` }} 
                  />
                  <div className="flex items-center gap-4 ml-2">
                    <div className="text-4xl font-black font-mono drop-shadow-md italic pr-1 text-chalk telemetry-readout">P1</div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-extrabold text-white text-xl group-hover:text-red-400 transition-colors uppercase tracking-tight">
                          {p1Name || 'Unknown Driver'}
                        </h3>
                        {wdcCalc.isClinched ? (
                          <span className="text-[10px] font-mono font-black bg-yellow-500/25 text-yellow-300 px-2 py-0.5 rounded-sm border border-yellow-400/50 flex items-center gap-1">
                            <Crown size={10} /> WORLD CHAMPION
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono font-bold bg-yellow-500/10 text-yellow-400 px-2 py-0.5 rounded-sm border border-yellow-500/30 flex items-center gap-1">
                            <Crown size={10} /> LEADER
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1 flex items-center gap-2">
                        {teamLogos[p1Driver.team ?? ''] && <img src={teamLogos[p1Driver.team ?? '']} alt={p1Driver.team ?? ''} width={20} height={16} className="h-4 w-auto drop-shadow-md" />}
                        <span className="font-semibold uppercase tracking-wider">{p1Driver.team || 'Unknown Team'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <AnimatedNumber value={Math.round(p1Points)} className="text-4xl font-black font-mono text-white tracking-tighter telemetry-readout" />
                    <span className="text-[10px] font-mono text-neutral-500 font-bold uppercase tracking-widest block">PTS</span>
                  </div>
                </Link>

                {/* P2 Driver Card */}
                <Link
                  to={`/driver/${p2Name ? p2Name.toLowerCase().replace(/\s+/g, '_') : 'unknown'}`}
                  className="group bg-neutral-950/80 hover:bg-neutral-900/95 border border-white/10 hover:border-white/25 rounded-xl p-5 transition-ui duration-300 flex items-center justify-between relative overflow-hidden shadow-lg"
                >
                  <div 
                    className="absolute left-0 top-0 bottom-0 w-2 group-hover:w-3 transition-ui duration-300" 
                    style={{ backgroundColor: p2TeamColor, boxShadow: `0 0 15px ${p2TeamColor}80` }} 
                  />
                  <div className="flex items-center gap-4 ml-2">
                    <div className="text-4xl font-black font-mono drop-shadow-md italic pr-1 text-chalk telemetry-readout">P2</div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-extrabold text-white text-xl group-hover:text-red-400 transition-colors uppercase tracking-tight">
                          {p2Name || 'Unknown Driver'}
                        </h3>
                        {eliminatedDriverNames.has(p2Name) ? (
                          <span className="text-[10px] font-mono font-bold bg-neutral-800/80 text-neutral-400 px-2 py-0.5 rounded-sm border border-neutral-700 flex items-center gap-1">
                            ELIMINATED
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono font-bold bg-red-500/10 text-red-400 px-2 py-0.5 rounded-sm border border-red-500/30 flex items-center gap-1">
                            <Target size={10} /> HUNTING
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-400 mt-1 flex items-center gap-2">
                        {teamLogos[p2Driver.team ?? ''] && <img src={teamLogos[p2Driver.team ?? '']} alt={p2Driver.team ?? ''} width={20} height={16} className="h-4 w-auto drop-shadow-md" />}
                        <span className="font-semibold uppercase tracking-wider">{p2Driver.team || 'Unknown Team'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <AnimatedNumber value={Math.round(p2Points)} className="text-4xl font-black font-mono text-white tracking-tighter telemetry-readout" />
                    <span className="text-[10px] font-mono text-neutral-500 font-bold uppercase tracking-widest block">PTS</span>
                  </div>
                </Link>
              </div>

              {/* Duel Gap Bar */}
              <div className="bg-neutral-950/90 border border-white/10 rounded-xl p-4 md:p-5 relative z-10 shadow-inner">
                <div className="flex justify-between items-center text-xs font-mono text-neutral-300 mb-3 telemetry-readout">
                  <span className="font-black text-white text-sm tracking-tight">{p1Name || 'Unknown Driver'} <span className="text-neutral-500 ml-1">({p1DuelPct}%)</span></span>
                  <span className={`px-3 py-1 rounded-sm font-black text-[11px] tracking-widest border ${
                    wdcCalc.isClinched
                      ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                      : 'bg-neutral-900 text-red-500 border-red-500/30'
                  }`}>
                    GAP: <AnimatedNumber value={titleGap} /> PTS {wdcCalc.isClinched ? `• MAX LEFT: ${wdcCalc.maxRemainingPoints}` : ''}
                  </span>
                  <span className="font-black text-white text-sm tracking-tight"><span className="text-neutral-500 mr-1">({100 - p1DuelPct}%)</span> {p2Name || 'Unknown Driver'}</span>
                </div>
                <div className="w-full bg-neutral-900 rounded-full h-3 overflow-hidden flex border border-white/10">
                  <div 
                    className="h-full transition-ui duration-1000 relative" 
                    style={{ width: `${p1DuelPct}%`, backgroundColor: p1TeamColor }} 
                  />
                  <div className="w-1 h-full bg-neutral-950 shrink-0 z-10" />
                  <div 
                    className="h-full transition-ui duration-1000 relative" 
                    style={{ width: `${100 - p1DuelPct}%`, backgroundColor: p2TeamColor }} 
                  />
                </div>
              </div>
            </motion.section>
          );
        })()}

        {/* 4. TOP CONSTRUCTORS SHOWCASE */}
        <motion.section
          aria-label="Top Constructors Championship"
          initial="hidden"
          animate="visible"
          custom={3}
          variants={sectionVariants}
          className="space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                <Shield size={20} />
              </div>
              <div>
                <h2 className="text-xl md:text-2xl font-black uppercase tracking-tight text-white">
                  Top Constructors Championship
                </h2>
                <p className="text-xs text-neutral-400 font-medium">Leading teams fighting for the constructor crown</p>
              </div>
            </div>
            <Link to="/stats" className="text-xs md:text-sm font-bold uppercase tracking-wider text-red-500 hover:text-red-400 transition-colors flex items-center group">
              Full Standings <ChevronRight size={16} className="ml-1 group-hover:translate-x-1.5 transition-transform" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
        </motion.section>

        {/* 5. TWO-COLUMN MAIN HUB: DRIVER STANDINGS + RECENT RACES */}
        <motion.section
          initial="hidden"
          animate="visible"
          custom={4}
          variants={sectionVariants}
          className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8"
        >
          <DriverStandingsList
            drivers={driverStandings.slice(0, 7)}
            championName={wdcCalc.isClinched ? wdcCalc.champion?.name : undefined}
            eliminatedNames={eliminatedDriverNames}
          />

          <RaceAnalyticsCard
            races={raceAnalytics}
            year={dashboardData?.year ?? currentYear}
          />
        </motion.section>

        {/* 5b. EMPTY SEASON NOTICE */}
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

        {/* 6. QUICK ACTION FEATURE TILES */}
        <motion.section
          aria-label="Quick Actions"
          initial="hidden"
          animate="visible"
          custom={5}
          variants={sectionVariants}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4"
        >
          <Link
            to="/races"
            className="group relative pit-panel pit-panel-interactive rounded-xl p-5 flex flex-col justify-between overflow-hidden"
          >
            <div className="h-0.5 w-full bg-red-600/80 absolute top-0 left-0 right-0" aria-hidden="true" />
            <Gauge size={80} className="absolute -right-6 -bottom-6 text-red-500/5 group-hover:text-red-500/10 transition-colors pointer-events-none" />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 rounded-lg bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-500 group-hover:scale-105 transition-transform">
                  <Gauge size={22} />
                </div>
                <span className="text-[10px] font-mono font-bold text-neutral-500 uppercase tracking-widest telemetry-readout">MOD-01</span>
              </div>
              <h3 className="text-base font-black text-white group-hover:text-red-400 transition-colors uppercase tracking-tight">
                Telemetry
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-medium">
                Compare speed traces, throttle maps, brake zones & active aero / MOM deployment lap by lap.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] font-mono font-black text-red-500 uppercase tracking-widest relative z-10">
              Launch <ChevronRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
            </div>
          </Link>

          <Link
            to="/compare"
            className="group relative pit-panel pit-panel-interactive rounded-xl p-5 flex flex-col justify-between overflow-hidden"
          >
            <div className="h-0.5 w-full bg-purple-500/80 absolute top-0 left-0 right-0" aria-hidden="true" />
            <Swords size={80} aria-hidden="true" className="absolute -right-6 -bottom-6 text-purple-500/5 group-hover:text-purple-500/10 transition-colors pointer-events-none" />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform">
                  <Swords size={22} aria-hidden="true" />
                </div>
                <span className="text-[10px] font-mono font-bold text-neutral-500 uppercase tracking-widest telemetry-readout">MOD-02</span>
              </div>
              <h3 className="text-base font-black text-white group-hover:text-purple-400 transition-colors uppercase tracking-tight">
                Driver Duel
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-medium">
                Pit two drivers head-to-head! Compare career stats, win rates and race-by-race results.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] font-mono font-black text-purple-400 uppercase tracking-widest relative z-10">
              Compare <ChevronRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
            </div>
          </Link>

          <Link
            to="/simulator"
            className="group relative pit-panel pit-panel-interactive rounded-xl p-5 flex flex-col justify-between overflow-hidden"
          >
            <div className="h-0.5 w-full bg-emerald-500/80 absolute top-0 left-0 right-0" aria-hidden="true" />
            <Calculator size={80} aria-hidden="true" className="absolute -right-6 -bottom-6 text-emerald-500/5 group-hover:text-emerald-500/10 transition-colors pointer-events-none" />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform">
                  <Calculator size={22} aria-hidden="true" />
                </div>
                <span className="text-[10px] font-mono font-bold text-neutral-500 uppercase tracking-widest telemetry-readout">MOD-03</span>
              </div>
              <h3 className="text-base font-black text-white group-hover:text-emerald-400 transition-colors uppercase tracking-tight">
                Simulator
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-medium">
                Run championship outcomes, podium scenarios and see mathematical points implications.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] font-mono font-black text-emerald-400 uppercase tracking-widest relative z-10">
              Simulate <ChevronRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
            </div>
          </Link>

          <Link
            to="/stats"
            className="group relative pit-panel pit-panel-interactive rounded-xl p-5 flex flex-col justify-between overflow-hidden"
          >
            <div className="h-0.5 w-full bg-yellow-500/80 absolute top-0 left-0 right-0" aria-hidden="true" />
            <Crown size={80} aria-hidden="true" className="absolute -right-6 -bottom-6 text-yellow-500/5 group-hover:text-yellow-500/10 transition-colors pointer-events-none" />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 rounded-lg bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center text-yellow-400 group-hover:scale-105 transition-transform">
                  <Crown size={22} />
                </div>
                <span className="text-[10px] font-mono font-bold text-neutral-500 uppercase tracking-widest telemetry-readout">MOD-04</span>
              </div>
              <h3 className="text-base font-black text-white group-hover:text-yellow-400 transition-colors uppercase tracking-tight">
                Standings
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-medium">
                Complete Driver and Constructor World Championship tables, points histories and margins.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] font-mono font-black text-yellow-400 uppercase tracking-widest relative z-10">
              View Standings <ChevronRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
            </div>
          </Link>

          <Link
            to="/live"
            className="group relative pit-panel pit-panel-interactive rounded-xl p-5 flex flex-col justify-between overflow-hidden"
          >
            <div className="h-0.5 w-full bg-cyan-400/80 absolute top-0 left-0 right-0" aria-hidden="true" />
            <Activity size={80} aria-hidden="true" className="absolute -right-6 -bottom-6 text-cyan-500/5 group-hover:text-cyan-500/10 transition-colors pointer-events-none" />
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 group-hover:scale-105 transition-transform">
                  <Activity size={22} />
                </div>
                <span className="text-[10px] font-mono font-bold text-neutral-500 uppercase tracking-widest telemetry-readout">MOD-05</span>
              </div>
              <h3 className="text-base font-black text-white group-hover:text-cyan-400 transition-colors uppercase tracking-tight">
                Live Timing
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed font-medium">
                Real-time pit-wall feed with driver gaps, sector splits and track status during active sessions.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] font-mono font-black text-cyan-400 uppercase tracking-widest relative z-10">
              Launch Feed <ChevronRight size={14} className="group-hover:translate-x-1.5 transition-transform" />
            </div>
          </Link>
        </motion.section>

      </div>
    </div>
  );
}

export default DashboardPage;
