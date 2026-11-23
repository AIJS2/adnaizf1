// src/pages/RaceDetailPage.tsx - Pit Wall Grand Prix Weekend Telemetry & Sessions

import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import ErrorState from '../components/layout/ErrorState';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Trophy,
  Calendar,
  Activity,
  TrendingUp,
  Wrench,
  Route,
  Gauge,
  Sun,
  List,
  LayoutGrid,
  Timer,
  Flag,
  Clock,
  ChevronDown,
  Zap,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { API_URL } from '../config';
import { TrackMap } from '../components/ui/TrackMap';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatRaceDay } from '../utils/data';

const TelemetryTab = lazy(() => import('../components/ui/TelemetryTab'));
const LapChartComponent = lazy(() => import('../components/race/LapChart'));
const GapChartComponent = lazy(() => import('../components/race/GapChart'));
const LapTimesChartComponent = lazy(() => import('../components/race/LapTimesChart'));
const RaceControlMessages = lazy(() => import('../components/race/RaceControlMessages'));
const WeatherChart = lazy(() => import('../components/race/WeatherChart'));

import {
  PracticeResultTable,
  QualifyingResultTable,
  SprintQualifyingResultTable,
  SprintResultTable,
  RaceResultTable,
  GridTable,
  TyreStrategyTable,
  SpeedSectorsTable,
} from '../components/race/RaceTables';
import { SummaryCard, type SummaryCardData } from '../components/race/RaceMiniComponents';
import type { Race, SessionResultRow, SectorMatrixEntry } from '../types/f1';

const getTabIcon = (tab: string, isActive: boolean, isTelemetry: boolean) => {
  const colorClass = isActive
    ? isTelemetry
      ? 'text-neutral-950'
      : 'text-white'
    : 'text-neutral-400 group-hover:text-white transition-colors';
  const props = { size: 14, className: colorClass, 'aria-hidden': true as const };

  switch (tab) {
    case 'Race': return <Trophy {...props} />;
    case 'Lap Telemetry': return <Timer {...props} />;
    case 'Race Progression': return <TrendingUp {...props} />;
    case 'Tyre Strategy': return <Wrench {...props} />;
    case 'Speed & Sectors': return <Gauge {...props} />;
    case 'Weather Data': return <Sun {...props} />;
    case 'Live Feed': return <Activity {...props} />;
    case 'Practice 1':
    case 'Practice 2':
    case 'Practice 3': return <Activity {...props} />;
    case 'Qualifying':
    case 'Sprint Qualifying': return <Timer {...props} />;
    case 'Starting Grid':
    case 'Sprint Grid': return <LayoutGrid {...props} />;
    case 'Sprint': return <Zap {...props} />;
    case 'Lap Chart': return <Route {...props} />;
    case 'Lap Times': return <Timer {...props} />;
    default: return <List {...props} />;
  }
};

const ALL_POSSIBLE_TABS = [
  'Practice 1',
  'Practice 2',
  'Practice 3',
  'Sprint Qualifying',
  'Sprint Grid',
  'Sprint',
  'Qualifying',
  'Starting Grid',
  'Race',
  'Lap Chart',
  'Race Progression',
  'Lap Times',
  'Tyre Strategy',
  'Speed & Sectors',
  'Weather Data',
  'Live Feed',
  'Lap Telemetry',
];

const SESSION_TAB_NAMES = [
  'Practice 1',
  'Practice 2',
  'Practice 3',
  'Sprint Qualifying',
  'Sprint Grid',
  'Sprint',
  'Qualifying',
  'Starting Grid',
  'Race',
];

interface ResultWithFastestLap extends SessionResultRow {
  fastest_lap?: { lap_time?: string; lap_number?: number };
  fastest_lap_time?: string;
}

function RaceDetailPage() {
  const { year, round } = useParams();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('Race');

  const { data, isLoading: loading, isFetching, error, refetch: fetchPageData } = useQuery({
    queryKey: ['raceDetail', year, round],
    queryFn: async ({ signal }) => {
      const [detailsResponse, scheduleResponse] = await Promise.all([
        fetch(`${API_URL}/api/race/${year}/${round}`, { signal }),
        fetch(`${API_URL}/api/races/${year}`, { signal }),
      ]);
      if (!detailsResponse.ok) throw new Error('Failed to fetch race details.');
      if (!scheduleResponse.ok) throw new Error('Failed to fetch race schedule.');

      const detailsData = await detailsResponse.json();
      const scheduleData = await scheduleResponse.json();
      if (detailsData.error) throw new Error(detailsData.message || detailsData.error);

      return { raceData: detailsData, schedule: scheduleData };
    },
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      const race = query.state.data?.raceData;
      if (race?._cache_state === 'revalidating') {
        return race?.status === 'Upcoming' ? 3000 : 8000;
      }
      if (race?.status === 'Ongoing') {
        return 30000;
      }
      return false;
    },
  });

  const raceData = data?.raceData || null;
  const schedule: Race[] = useMemo(() => {
    const raw = data?.schedule;
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.races)) return raw.races;
    return [];
  }, [data?.schedule]);

  const numericRound = Number(round);
  const scheduleRace = useMemo(
    () => schedule.find((r) => Number(r.round) === numericRound) ?? null,
    [schedule, numericRound],
  );
  const raceDateMs = useMemo(() => {
    const raw = raceData?.race_info?.date || raceData?.date || scheduleRace?.date;
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = Date.parse(`${trimmed}T23:59:59Z`);
      return Number.isNaN(parsed) ? null : parsed;
    }
    const isoReady = trimmed.replace(' ', 'T');
    const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoReady)
      ? isoReady
      : `${isoReady}Z`;
    const parsed = Date.parse(normalized);
    return Number.isNaN(parsed) ? null : parsed;
  }, [raceData?.race_info?.date, raceData?.date, scheduleRace?.date]);

  useDocumentTitle(raceData?.race_info?.name ? `${raceData.race_info.name} · Race Telemetry` : 'Race Telemetry');

  const baseAvailableTabs = useMemo(
    () => ALL_POSSIBLE_TABS.filter((tab) => raceData?.available_tabs?.includes(tab)),
    [raceData?.available_tabs],
  );

  const availableTabs = useMemo(() => {
    const tabs = [...baseAvailableTabs];
    if (raceData?.lap_chart && !tabs.includes('Lap Chart')) tabs.push('Lap Chart');
    if (raceData?.gap_chart && !tabs.includes('Race Progression')) tabs.push('Race Progression');
    if (raceData?.lap_times_chart && !tabs.includes('Lap Times')) tabs.push('Lap Times');
    if (raceData?.tyre_strategy && !tabs.includes('Tyre Strategy')) tabs.push('Tyre Strategy');
    if ((raceData?.speed_traps || raceData?.sector_matrix) && !tabs.includes('Speed & Sectors')) tabs.push('Speed & Sectors');
    if (raceData?.weather_info && raceData.weather_info.length > 0 && !tabs.includes('Weather Data')) tabs.push('Weather Data');
    if (raceData?.race_control_messages && raceData.race_control_messages.length > 0 && !tabs.includes('Live Feed')) tabs.push('Live Feed');
    if (raceData?.status !== 'Upcoming' && !tabs.includes('Lap Telemetry')) tabs.push('Lap Telemetry');
    return tabs;
  }, [baseAvailableTabs, raceData]);

  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!raceData) return;
    const raceKey = `${year ?? ''}-${round ?? ''}`;
    if (lastInitKeyRef.current === raceKey && availableTabs.includes(activeTab)) {
      return;
    }
    const available = raceData.available_tabs || [];
    if (available.includes('Race')) {
      setActiveTab('Race');
      lastInitKeyRef.current = raceKey;
    } else {
      const availableSessionTabs = SESSION_TAB_NAMES.filter((t) => available.includes(t));
      if (availableSessionTabs.length > 0) {
        setActiveTab(availableSessionTabs[availableSessionTabs.length - 1]);
        lastInitKeyRef.current = raceKey;
      } else if (available.length > 0) {
        setActiveTab(available[0]);
        lastInitKeyRef.current = raceKey;
      } else if (lastInitKeyRef.current !== raceKey) {
        lastInitKeyRef.current = raceKey;
      }
    }
  }, [raceData, availableTabs, year, round, activeTab]);

  const handleRaceChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    navigate(`/race/${year}/${event.target.value}`);
  };

  useEffect(() => {
    const handler = (e: globalThis.KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if (document.querySelector('[data-testid="corner-detail-card"]')) return;

      const target = e.target as HTMLElement | null;
      if (target && typeof target.matches === 'function') {
        if (target.matches('input, textarea, select, audio, video, [contenteditable="true"]')) {
          return;
        }
        if (typeof target.closest === 'function' && target.closest('#race-active-panel, [role="dialog"]')) {
          return;
        }
      }
      if (!availableTabs || availableTabs.length === 0) return;
      const currentIndex = availableTabs.indexOf(activeTab);
      const safeIndex = currentIndex >= 0 ? currentIndex : 0;
      const nextIndex =
        e.key === 'ArrowRight'
          ? (safeIndex + 1) % availableTabs.length
          : (safeIndex - 1 + availableTabs.length) % availableTabs.length;
      const nextTab = availableTabs[nextIndex];
      e.preventDefault();
      setActiveTab(nextTab);

      if (target && typeof target.closest === 'function' && target.closest('[data-race-tabs="true"]')) {
        requestAnimationFrame(() => {
          const nextBtn = document.querySelector<HTMLButtonElement>(
            `[data-race-tab="${CSS.escape(nextTab)}"]`,
          );
          nextBtn?.focus();
        });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTab, availableTabs]);

  const sessionTabs = useMemo(
    () => availableTabs.filter((t) => SESSION_TAB_NAMES.includes(t)),
    [availableTabs],
  );
  const telemetryTabs = useMemo(
    () => availableTabs.filter((t) => !SESSION_TAB_NAMES.includes(t)),
    [availableTabs],
  );

  const isSprintWeekend = useMemo(
    () =>
      sessionTabs.some((t) => t === 'Sprint' || t === 'Sprint Qualifying' || t === 'Sprint Grid') ||
      Boolean(raceData?.sprint_results?.length),
    [sessionTabs, raceData?.sprint_results],
  );

  const SkeletonLoader = () => (
    <div className="bg-neutral-950 min-h-screen text-white font-sans motion-safe:animate-pulse">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        <div className="h-28 pit-panel rounded-2xl" />
        <div className="h-[380px] pit-panel rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 pit-panel rounded-xl" />
          ))}
        </div>
        <div className="h-24 pit-panel rounded-2xl" />
        <div className="h-64 pit-panel rounded-2xl" />
        <div className="text-center text-neutral-400 font-mono text-xs">
          Fetching comprehensive F1 session telemetry...
        </div>
      </div>
    </div>
  );

  if (loading && !data) return <SkeletonLoader />;
  if (error) return <ErrorState message={error.message} onRetry={fetchPageData} />;

  const raceWinnerRow = raceData?.results?.[0];
  const raceWinnerData: SummaryCardData | null = raceData?.race_winner
    ? {
        ...raceData.race_winner,
        team_name: raceData.race_winner.team_name || raceWinnerRow?.team_name,
        time: raceData.race_winner.time || raceWinnerRow?.time,
      }
    : raceWinnerRow?.full_name
      ? {
          full_name: raceWinnerRow.full_name,
          team_name: raceWinnerRow.team_name,
          time: raceWinnerRow.time,
        }
      : null;

  const poleRow = raceData?.qualifying_results?.find(
    (d: SessionResultRow) => d.full_name === raceData?.pole_position?.full_name,
  ) || raceData?.qualifying_results?.[0];

  const poleSitterData: SummaryCardData | null = raceData?.pole_position
    ? {
        ...raceData.pole_position,
        team_name: raceData.pole_position.team_name || poleRow?.team_name,
        time: raceData.pole_position.time || poleRow?.q3 || poleRow?.time,
      }
    : poleRow?.full_name
      ? {
          full_name: poleRow.full_name,
          team_name: poleRow.team_name,
          time: poleRow.q3 || poleRow.time,
        }
      : null;

  const sprintWinnerRow = raceData?.sprint_results?.[0];
  const sprintWinnerData: SummaryCardData | null = sprintWinnerRow?.full_name
    ? {
        full_name: sprintWinnerRow.full_name,
        team_name: sprintWinnerRow.team_name,
        time: sprintWinnerRow.time || (sprintWinnerRow.points ? `${sprintWinnerRow.points} PTS` : undefined),
      }
    : null;

  const fastestLapData: SummaryCardData | null = (() => {
    if (raceData?.fastest_lap?.full_name) {
      const rawTime = raceData.fastest_lap.lap_time || raceData.fastest_lap.time;
      const driverRow = raceData?.results?.find(
        (r: SessionResultRow) => r.full_name === raceData.fastest_lap.full_name,
      );
      return {
        ...raceData.fastest_lap,
        team_name: raceData.fastest_lap.team_name || driverRow?.team_name,
        time: rawTime,
        lap_time: rawTime,
      };
    }

    if (Array.isArray(raceData?.sector_matrix) && raceData.sector_matrix.length > 0) {
      const validEntries = raceData.sector_matrix.filter(
        (entry: SectorMatrixEntry) => entry.actual_lap && entry.actual_lap !== '-' && entry.actual_lap !== 'N/A',
      );
      if (validEntries.length > 0) {
        const toSeconds = (t: string) => {
          const parts = t.trim().split(':');
          if (parts.length === 2) {
            return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
          }
          return parseFloat(t) || Infinity;
        };

        const bestEntry = validEntries.reduce((best: SectorMatrixEntry, curr: SectorMatrixEntry) =>
          toSeconds(curr.actual_lap!) < toSeconds(best.actual_lap!) ? curr : best,
        );

        if (bestEntry && bestEntry.actual_lap) {
          const driverLookup = raceData?.results?.find(
            (r: SessionResultRow) =>
              r.abbreviation === bestEntry.driver ||
              r.full_name === bestEntry.driver ||
              r.full_name === bestEntry.full_name,
          );
          return {
            full_name: bestEntry.full_name || driverLookup?.full_name || bestEntry.driver,
            team_name: bestEntry.team_name || driverLookup?.team_name,
            time: bestEntry.actual_lap,
            lap_time: bestEntry.actual_lap,
          };
        }
      }
    }

    if (Array.isArray(raceData?.results)) {
      const driverWithFastest = (raceData.results as ResultWithFastestLap[]).find(
        (r) => r.fastest_lap?.lap_time || r.fastest_lap_time,
      );
      if (driverWithFastest) {
        const rawTime = driverWithFastest.fastest_lap?.lap_time || driverWithFastest.fastest_lap_time;
        return {
          full_name: driverWithFastest.full_name,
          team_name: driverWithFastest.team_name,
          time: rawTime,
          lap_time: rawTime,
          lap_number: driverWithFastest.fastest_lap?.lap_number,
        };
      }
    }

    return null;
  })();

  const scheduleStatus = String(scheduleRace?.status ?? '').toLowerCase();
  const scheduleWinner =
    scheduleRace?.winner && scheduleRace.winner !== 'Data not available'
      ? scheduleRace.winner
      : null;
  const scheduleMarksCompleted =
    scheduleStatus === 'finished' ||
    scheduleStatus === 'completed' ||
    Boolean(scheduleWinner);
  const scheduleMarksOngoing = scheduleStatus === 'ongoing';
  const isRaceDatePast = raceDateMs !== null && raceDateMs < Date.now();

  const isStaleUpcoming =
    raceData?.status === 'Upcoming' &&
    (scheduleMarksCompleted || scheduleMarksOngoing || isRaceDatePast);
  const isGenuinelyUpcoming = raceData?.status === 'Upcoming' && !isStaleUpcoming;
  const hideSessionChrome = isGenuinelyUpcoming || isStaleUpcoming;
  const isCompletedStatus =
    !isStaleUpcoming &&
    (raceData?.status === 'Finished' || raceData?.status === 'Completed');
  const displayStatus = isStaleUpcoming
    ? scheduleMarksCompleted || isRaceDatePast
      ? 'SYNCING'
      : 'ONGOING'
    : (raceData?.status?.toUpperCase() ?? 'SCHEDULED');

  const latestWeather =
    Array.isArray(raceData?.weather_info) && raceData.weather_info.length > 0
      ? raceData.weather_info[raceData.weather_info.length - 1]
      : null;

  const renderActiveContent = () => {
    if (isStaleUpcoming) {
      return (
        <div className="p-10 sm:p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-xl bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
            <RefreshCw size={22} className="motion-safe:animate-spin" aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight mb-2">
            Syncing Session Telemetry
          </h3>
          <p className="text-neutral-400 max-w-md text-sm leading-relaxed mb-4">
            {scheduleMarksCompleted || isRaceDatePast
              ? 'This Grand Prix has concluded. Official classification, lap charts, and tyre strategy are syncing from FastF1 and OpenF1.'
              : 'Sessions for this race weekend are underway. Syncing live session results and telemetry.'}
          </p>
          {scheduleWinner && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-neutral-900 border border-white/10 text-xs font-mono text-neutral-200 mb-4">
              <Trophy size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                Race Winner: <strong className="text-white">{scheduleWinner}</strong>
                {scheduleRace?.winner_team ? ` · ${scheduleRace.winner_team}` : ''}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => fetchPageData()}
            className="inline-flex min-h-9 items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      );
    }

    if (isGenuinelyUpcoming) {
      return (
        <div className="p-10 sm:p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4">
            <Calendar size={24} aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight mb-2">
            Upcoming Race Weekend
          </h3>
          <p className="text-neutral-400 max-w-md text-sm leading-relaxed">
            {raceData?.message ||
              'Session results and telemetry data for this Grand Prix will become available once the race weekend begins and sessions conclude.'}
          </p>
        </div>
      );
    }

    if (availableTabs.length === 0) {
      return (
        <div className="p-10 sm:p-12 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-xl bg-neutral-900 border border-white/15 flex items-center justify-center text-neutral-300 mb-4">
            <Clock size={22} aria-hidden="true" />
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight mb-2">
            {raceData?.status === 'Ongoing' ? 'Session Telemetry Pending' : 'Session Telemetry Unavailable'}
          </h3>
          <p className="text-neutral-400 max-w-md text-sm leading-relaxed mb-4">
            {raceData?.message || 'Session timing data is not currently available from the upstream archive.'}
          </p>
          <button
            type="button"
            onClick={() => fetchPageData()}
            className="inline-flex min-h-9 items-center gap-2 px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/15 text-white text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      );
    }

    const noData = (session: string) => (
      <div className="p-8 text-center text-neutral-400 font-mono text-xs">
        Data for {session} is not yet available.
      </div>
    );

    const sprintGridRows = raceData?.sprint_grid_results || raceData?.sprint_grid;

    switch (activeTab) {
      case 'Practice 1': return raceData?.practice1_results ? <PracticeResultTable data={raceData.practice1_results} /> : noData('Practice 1');
      case 'Practice 2': return raceData?.practice2_results ? <PracticeResultTable data={raceData.practice2_results} /> : noData('Practice 2');
      case 'Practice 3': return raceData?.practice3_results ? <PracticeResultTable data={raceData.practice3_results} /> : noData('Practice 3');
      case 'Sprint Qualifying': return raceData?.sprint_qualifying_results ? <SprintQualifyingResultTable data={raceData.sprint_qualifying_results} /> : noData('Sprint Qualifying');
      case 'Sprint Grid': return sprintGridRows ? <GridTable data={sprintGridRows} /> : noData('Sprint Grid');
      case 'Sprint': return raceData?.sprint_results ? <SprintResultTable data={raceData.sprint_results} /> : noData('Sprint');
      case 'Qualifying': return raceData?.qualifying_results ? <QualifyingResultTable data={raceData.qualifying_results} /> : noData('Qualifying');
      case 'Starting Grid': return raceData?.starting_grid ? <GridTable data={raceData.starting_grid} /> : noData('Starting Grid');
      case 'Race': return raceData?.results ? <RaceResultTable data={raceData.results} /> : noData('Race');
      case 'Lap Telemetry': return <TelemetryTab year={year || ''} round={round || ''} raceInfo={raceData?.race_info} />;
      case 'Lap Chart': return raceData?.lap_chart ? <LapChartComponent lapChart={raceData.lap_chart} results={raceData.results} /> : noData('Lap Chart');
      case 'Race Progression': return raceData?.gap_chart ? <GapChartComponent gapChart={raceData.gap_chart} results={raceData.results} /> : noData('Race Progression');
      case 'Lap Times': return raceData?.lap_times_chart ? <LapTimesChartComponent lapTimesChart={raceData.lap_times_chart} results={raceData.results} /> : noData('Lap Times');
      case 'Tyre Strategy': return raceData?.tyre_strategy ? <TyreStrategyTable tyreData={raceData.tyre_strategy} /> : noData('Tyre Strategy');
      case 'Speed & Sectors': return (raceData?.speed_traps || raceData?.sector_matrix) ? <SpeedSectorsTable speedTraps={raceData?.speed_traps} sectorMatrix={raceData?.sector_matrix} /> : noData('Speed & Sectors');
      case 'Weather Data': return raceData?.weather_info ? <WeatherChart weatherData={raceData.weather_info} /> : noData('Weather Data');
      case 'Live Feed': return raceData?.race_control_messages ? <RaceControlMessages messages={raceData.race_control_messages} status={raceData.status} /> : noData('Live Feed');
      default: return <div className="p-8 text-center text-neutral-400">Please select a session or telemetry view.</div>;
    }
  };

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans relative">
      {/* DECK 1: GP HERO COMMAND HEADER */}
      <header className="relative border-b border-white/10 bg-neutral-950">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-5">
          {/* Breadcrumb + Round Switcher */}
          <div className="flex flex-wrap items-center gap-2.5 mb-3.5">
            <Link
              to="/races"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/races')}
              onClick={() => applyNavigationDirection(`/race/${year}/${round}`, '/races')}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-400 hover:text-red-400 transition-colors"
            >
              &larr; Calendar
            </Link>
            <span className="text-neutral-700" aria-hidden="true">/</span>
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-400">
              {year} Season
            </span>
            <span className="text-neutral-700" aria-hidden="true">/</span>
            <span className="text-[11px] font-mono font-bold text-neutral-200 truncate max-w-[240px]">
              R{String(round ?? '-').padStart(2, '0')} · {raceData?.race_info?.name ?? 'Grand Prix'}
            </span>

            <div className="ml-auto flex items-center gap-2.5">
              {((isFetching && Boolean(data)) || raceData?._cache_state === 'revalidating') && (
                <div className="flex items-center gap-1.5 py-1 px-2.5 bg-red-600/15 border border-red-500/35 rounded-md text-[10px] font-mono font-bold text-red-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 motion-safe:animate-ping" aria-hidden="true" />
                  Syncing...
                </div>
              )}

              <div className="relative inline-flex items-center">
                <select
                  onChange={handleRaceChange}
                  value={round}
                  aria-label="Select Race Round"
                  className="bg-neutral-900 border border-white/15 hover:border-white/30 py-1.5 pl-3 pr-8 rounded-lg text-xs font-mono font-bold appearance-none cursor-pointer focus:border-red-500 focus:outline-hidden text-white"
                >
                  {schedule.map((race: Race) => (
                    <option key={race.round} value={race.round}>
                      R{String(race.round).padStart(2, '0')} · {race.location || race.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={12} className="absolute right-2.5 text-neutral-400 pointer-events-none" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Title & Weekend Metadata Row */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
                  Grand Prix Telemetry
                </span>
                {isSprintWeekend && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono font-black uppercase tracking-wider text-amber-300">
                    <Zap size={10} aria-hidden="true" />
                    Sprint Weekend
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl xl:text-4xl font-black tracking-tight text-white uppercase italic font-display leading-tight">
                {raceData?.race_info?.name ?? 'Grand Prix'}
              </h1>

              {(raceData?.race_info?.circuit || raceData?.race_info?.location || raceData?.race_info?.date) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-400">
                  {(raceData?.race_info?.circuit || raceData?.race_info?.location) && (
                    <span className="inline-flex items-center gap-1.5 text-neutral-300">
                      <MapPin size={12} className="text-red-400" aria-hidden="true" />
                      {raceData.race_info.circuit || raceData.race_info.location}
                      {raceData.race_info.country ? `, ${raceData.race_info.country}` : ''}
                    </span>
                  )}
                  {raceData?.race_info?.date && (
                    <>
                      <span className="text-neutral-600" aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5 telemetry-readout">
                        <Calendar size={12} className="text-neutral-400" aria-hidden="true" />
                        {(() => {
                          const formatted = formatRaceDay(raceData.race_info.date, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          });
                          return formatted !== '-' ? formatted : raceData.race_info.date;
                        })()}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-neutral-900 border border-white/10">
                <Calendar size={13} className="text-neutral-400 shrink-0" aria-hidden="true" />
                <span
                  className={`text-xs font-black font-mono uppercase tracking-wider telemetry-readout ${
                    isCompletedStatus
                      ? 'text-emerald-400'
                      : isGenuinelyUpcoming
                        ? 'text-amber-300'
                        : 'text-red-400'
                  }`}
                >
                  R{String(round ?? '-').padStart(2, '0')} · {displayStatus}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT STAGE */}
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 space-y-6 relative z-10">
        {/* DECK 2: CIRCUIT TRACK MAP */}
        <TrackMap
          raceInfo={raceData?.race_info || null}
          laps={raceData?.results?.[0]?.laps ?? null}
          weatherInfo={raceData?.weather_info || null}
          className="mb-0!"
        />

        {/* DECK 3: RACE DATA & WEEKEND TELEMETRY HUB (BELOW CIRCUIT & ABOVE OFFICIAL SESSIONS) */}
        {!hideSessionChrome && (raceWinnerData || poleSitterData || fastestLapData || sprintWinnerData) && (
          <section
            aria-label="Race Weekend Telemetry Summary"
            data-testid="race-summary-hub"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                <h2 className="text-xs font-mono font-black uppercase tracking-[0.2em] text-neutral-200">
                  Race Data &amp; Weekend Telemetry Summary
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-neutral-400 telemetry-readout">
                {raceWinnerRow?.laps && (
                  <span>
                    Distance: <strong className="text-neutral-200">{raceWinnerRow.laps} Laps</strong>
                  </span>
                )}
                {latestWeather && (latestWeather.track_temp != null || latestWeather.air_temp != null) && (
                  <>
                    <span className="text-neutral-600" aria-hidden="true">·</span>
                    <span>
                      Track {Math.round(latestWeather.track_temp ?? 0)}°C / Air {Math.round(latestWeather.air_temp ?? 0)}°C
                    </span>
                  </>
                )}
              </div>
            </div>

            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${
                sprintWinnerData ? 'lg:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'
              } gap-4`}
            >
              <SummaryCard
                title="Race Winner"
                icon={<Trophy size={16} aria-hidden="true" />}
                data={raceWinnerData}
                fallbackText="Race classification pending."
              />
              <SummaryCard
                title="Pole Position"
                icon={<Flag size={16} aria-hidden="true" />}
                data={poleSitterData}
                fallbackText="Qualifying data pending."
              />
              <SummaryCard
                title="Fastest Lap"
                icon={<Clock size={16} aria-hidden="true" />}
                data={fastestLapData}
                fallbackText="Fastest lap data unavailable."
              />
              {sprintWinnerData && (
                <SummaryCard
                  title="Sprint Winner"
                  icon={<Zap size={16} aria-hidden="true" />}
                  data={sprintWinnerData}
                  fallbackText="Sprint data pending."
                />
              )}
            </div>
          </section>
        )}

        {/* DECK 4: NON-SCROLLING TWO-GROUP NAVIGATION CONSOLE (OFFICIAL SESSIONS vs ANALYSIS & TELEMETRY) */}
        {availableTabs.length > 0 && !hideSessionChrome && (
          <nav
            aria-label="Race Sessions and Telemetry Views"
            data-race-tabs="true"
            className="pit-panel rounded-2xl p-4 sm:p-5 space-y-4 relative overflow-hidden"
          >
            <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />

            {/* Group 1: Official Sessions */}
            {sessionTabs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
                    Official Sessions
                  </span>
                  {availableTabs.length > 1 && (
                    <div className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-neutral-400">
                      <kbd className="px-1.5 py-0.5 bg-neutral-900 border border-white/10 rounded-xs text-neutral-300">
                        &larr;
                      </kbd>
                      <kbd className="px-1.5 py-0.5 bg-neutral-900 border border-white/10 rounded-xs text-neutral-300">
                        &rarr;
                      </kbd>
                      <span className="ml-1">Navigate</span>
                    </div>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Official Sessions"
                  className="flex flex-wrap items-center gap-2"
                >
                  {sessionTabs.map((tab) => {
                    const isActive = activeTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        data-race-tab={tab}
                        aria-pressed={isActive}
                        aria-controls="race-active-panel"
                        onClick={() => setActiveTab(tab)}
                        className={`group inline-flex min-h-9 items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider whitespace-nowrap border transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                          isActive
                            ? 'bg-red-600 text-white border-red-500'
                            : 'bg-neutral-900 text-neutral-300 border-white/10 hover:text-white hover:border-white/25 hover:bg-neutral-800'
                        }`}
                      >
                        {getTabIcon(tab, isActive, false)}
                        <span>{tab}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Group 2: Analysis & Telemetry */}
            {telemetryTabs.length > 0 && (
              <div className={`${sessionTabs.length > 0 ? 'pt-3.5 border-t border-white/10' : ''} space-y-2`}>
                <span className="block text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
                  Analysis &amp; Telemetry
                </span>

                <div
                  role="group"
                  aria-label="Analysis and Telemetry"
                  className="flex flex-wrap items-center gap-2"
                >
                  {telemetryTabs.map((tab) => {
                    const isActive = activeTab === tab;
                    const displayLabel =
                      tab === 'Live Feed' && raceData?.status !== 'Ongoing' ? 'Race Control Log' : tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        data-race-tab={tab}
                        aria-pressed={isActive}
                        aria-controls="race-active-panel"
                        onClick={() => setActiveTab(tab)}
                        className={`group inline-flex min-h-9 items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider whitespace-nowrap border transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                          isActive
                            ? 'bg-neutral-100 text-neutral-950 border-white font-black'
                            : 'bg-neutral-900 text-neutral-300 border-white/10 hover:text-white hover:border-white/25 hover:bg-neutral-800'
                        }`}
                      >
                        {getTabIcon(tab, isActive, true)}
                        <span>{displayLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </nav>
        )}

        {/* DECK 5: ACTIVE SESSION / TELEMETRY PANEL */}
        <section
          id="race-active-panel"
          role="region"
          aria-label={activeTab ? `${activeTab} session details` : 'Session details'}
          className="mb-10"
        >
          <div className="relative rounded-2xl pit-panel overflow-hidden">
            {!hideSessionChrome && availableTabs.length > 0 && (
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-neutral-900/70">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                  <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
                    {SESSION_TAB_NAMES.includes(activeTab) ? 'Official Session' : 'Analysis & Telemetry'}
                  </span>
                  <span className="text-neutral-600" aria-hidden="true">/</span>
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-white">
                    {activeTab === 'Live Feed' && raceData?.status !== 'Ongoing'
                      ? 'Race Control Log'
                      : activeTab}
                  </span>
                </div>
              </div>
            )}

            <Suspense
              fallback={
                <div className="p-12 text-center text-neutral-400 font-mono text-xs motion-safe:animate-pulse">
                  Loading {activeTab} data...
                </div>
              }
            >
              {renderActiveContent()}
            </Suspense>
          </div>
        </section>
      </div>
    </div>
  );
}

export default RaceDetailPage;
