import React, { useState, useEffect, useMemo, memo } from 'react';
import {
  Activity,
  AlertTriangle,
  CloudRain,
  Wind,
  Thermometer,
  Radio,
  Flag,
  Clock,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  Zap,
  Gauge,
  Compass,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { API_URL } from '../config';
import { fetchDashboardData } from '../services/api';
import { resolveNextRaceFromSources, countdownTarget } from '../utils/nextRace';
import HeroCountdown from '../components/ui/HeroCountdown';
import TyreStrategy from '../components/ui/TyreStrategy';
import EmptyState from '../components/ui/EmptyState';
import TeamRadioSection from '../components/dashboard/TeamRadioSection';
import {
  LiveTimingCircuit,
  LiveTimingClock,
  LiveTimingData,
  LiveTimingLine,
} from '../types/f1';
import {
  LIVE_TIMING_UNAVAILABLE_TITLE,
  LIVE_TIMING_UNAVAILABLE_MESSAGE,
  REAL_DATA_ONLY_NOTE,
} from '../utils/liveTimingCopy';
import { getDriverColor } from '../data/teamData';
import { getCircuitGeometry } from '../data/circuitPaths';
import { Track3D } from '../components/ui/Track3D';
import { LiveCircuitMap } from '../components/ui/LiveCircuitMap';
import { useLiveTimingFeed } from '../hooks/useLiveTimingFeed';
import { useLiveTimingSimulation } from '../hooks/useLiveTimingSimulation';
import { buildPreviewCircuit } from '../utils/liveCircuit';
import { getTyreVisualSpec } from '../utils/tyreCompound';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

function parseDurationSeconds(hms?: string): number | null {
  if (!hms) return null;
  const parts = hms.trim().split(':').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function formatDurationSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatRcTimestamp(raw?: string): string {
  if (!raw) return '--:--:--';
  const match = raw.match(/(\d{2}:\d{2}(?::\d{2})?)/);
  return match ? match[1] : raw;
}

const SessionClockDisplay: React.FC<{ clock?: LiveTimingClock; isFinished: boolean }> = ({
  clock,
  isFinished,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const extrapolating = Boolean(clock?.extrapolating && !isFinished);

  useEffect(() => {
    if (!extrapolating) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [extrapolating]);

  if (!clock?.remaining) {
    return <span className="text-neutral-400 tabular-nums">{isFinished ? '00:00:00' : '--:--:--'}</span>;
  }

  let display = clock.remaining;
  if (extrapolating && clock.utc) {
    const baseSec = parseDurationSeconds(clock.remaining);
    const refMs = Date.parse(clock.utc);
    if (baseSec !== null && !Number.isNaN(refMs)) {
      const elapsedSec = Math.max(0, (nowMs - refMs) / 1000);
      display = formatDurationSeconds(baseSec - elapsedSec);
    }
  }

  return <span className="text-chalk font-black tabular-nums tracking-wider">{display}</span>;
};

const LiveTimingPage: React.FC = () => {
  useDocumentTitle('Live Timing & Pit Wall');
  const currentYear = useMemo(() => new Date().getFullYear(), []);

  const { data: dashboardData } = useQuery({
    queryKey: ['dashboard', currentYear],
    queryFn: ({ signal }) => fetchDashboardData(currentYear, signal),
    staleTime: 5 * 60 * 1000,
  });

  const nextEvent = useMemo(() => {
    return resolveNextRaceFromSources(
      dashboardData?.race_analytics,
      dashboardData?.next_race_event,
    );
  }, [dashboardData]);

  const heroRaceName = nextEvent
    ? (nextEvent.name || '').split(' - ')[0] || 'Grand Prix'
    : null;
  const heroSessionName = dashboardData?.next_race_event?.name
    ? dashboardData.next_race_event.name.split(' - ')[1] ?? null
    : null;
  const targetCountdownDate = countdownTarget(nextEvent?.date);
  const heroPhase = nextEvent?.phase ?? 'future';

  const { data, connectionStatus, gaveUp } = useLiveTimingFeed();

  const getStatusColor = (status: string) => {
    const upper = (status || '').toUpperCase();
    if (upper.includes('YELLOW')) return 'bg-yellow-400 text-neutral-950 border-yellow-300';
    if (upper.includes('RED')) return 'bg-red-600 text-white border-red-400 motion-safe:animate-pulse';
    if (upper.includes('SC') || upper.includes('VSC')) return 'bg-amber-500 text-neutral-950 border-amber-300';
    return 'bg-emerald-500 text-neutral-950 border-emerald-400';
  };

  const location = useLocation();
  const initialMode = useMemo<'latest' | 'previous' | 'simulation'>(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('sim') === '1' || params.get('demo') === '1') {
      return 'simulation';
    }
    return 'latest';
  }, [location.search]);

  const [sessionView, setSessionView] = useState<'latest' | 'previous' | 'simulation'>(initialMode);
  const [topDownView, setTopDownView] = useState<boolean>(true);
  const [satelliteView, setSatelliteView] = useState<boolean>(false);
  const [showMapCorners, setShowMapCorners] = useState<boolean>(true);

  const previewCircuit = useMemo<LiveTimingCircuit | null>(() => {
    if (data.circuit) return null;
    const geom = (nextEvent
      ? getCircuitGeometry({
          round: nextEvent.round,
          name: nextEvent.name,
          location: nextEvent.location,
        })
      : null) ?? getCircuitGeometry({ round: 21 });
    return geom ? buildPreviewCircuit(geom) : null;
  }, [data.circuit, nextEvent]);

  const simControls = useLiveTimingSimulation({
    enabled: sessionView === 'simulation',
    circuit: previewCircuit,
  });

  const hasEmbeddedPreviousLines = Boolean(
    data.last_session?.lines && data.last_session.lines.length > 0,
  );

  const { data: remotePrevious } = useQuery({
    queryKey: ['livetiming', 'previous'],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_URL}/api/livetiming/previous`, { signal });
      if (!res.ok) throw new Error('Failed to fetch previous session telemetry');
      return res.json();
    },
    enabled: sessionView === 'previous' && !hasEmbeddedPreviousLines,
    staleTime: 60 * 1000,
  });

  const activePreviousSession = useMemo(() => {
    if (data.last_session && data.last_session.lines && data.last_session.lines.length > 0) {
      return data.last_session;
    }
    if (remotePrevious && (remotePrevious.lines || remotePrevious.session_title)) {
      return remotePrevious;
    }
    return data.last_session ?? null;
  }, [data.last_session, remotePrevious]);

  const isViewingPrevious = sessionView === 'previous' && Boolean(activePreviousSession);
  const isViewingSimulation = sessionView === 'simulation';

  const activeData = useMemo<LiveTimingData>(() => {
    if (isViewingSimulation) {
      return simControls.simulationData;
    }
    if (isViewingPrevious && activePreviousSession) {
      const prevLines = activePreviousSession.lines ?? [];
      return {
        ...data,
        session_title: activePreviousSession.session_title || data.session_title,
        session_state: 'finished',
        isLiveSession: false,
        status: 'live',
        circuit: activePreviousSession.circuit ?? data.circuit ?? null,
        lap: activePreviousSession.lap ?? null,
        total_laps: activePreviousSession.total_laps ?? null,
        clock: activePreviousSession.clock ?? data.clock,
        lines: prevLines,
        weather: activePreviousSession.weather ?? {
          air: '--',
          track: '--',
          humidity: '--',
          rain: '--',
        },
        trackStatus:
          activePreviousSession.trackStatus ??
          activePreviousSession.track_status ??
          'FINISH',
        messages: activePreviousSession.messages ?? [],
        radio:
          activePreviousSession.radio && activePreviousSession.radio.length > 0
            ? activePreviousSession.radio
            : data.radio,
        last_session: activePreviousSession,
      };
    }
    return data;
  }, [isViewingSimulation, simControls.simulationData, isViewingPrevious, activePreviousSession, data]);

  const sortedLines = useMemo(() => {
    return [...activeData.lines].sort((a, b) => {
      const posA = parseInt(String(a.position), 10);
      const posB = parseInt(String(b.position), 10);
      if (Number.isNaN(posA) && Number.isNaN(posB)) return 0;
      if (Number.isNaN(posA)) return 1;
      if (Number.isNaN(posB)) return -1;
      return posA - posB;
    });
  }, [activeData.lines]);

  const fastestLapEntry = useMemo(() => {
    const purple = sortedLines.find((r) => r.best_lap_color === 'purple' && r.best_lap && r.best_lap !== '-');
    if (purple) return { driver: purple.driver, lap: purple.best_lap };
    const lapPurple = sortedLines.find((r) => r.lap_color === 'purple' && (r.lastLap || r.last_lap));
    if (lapPurple) return { driver: lapPurple.driver, lap: lapPurple.lastLap || lapPurple.last_lap };
    return null;
  }, [sortedLines]);

  const hasNoSessionData = sortedLines.length === 0;
  const isUnavailable =
    !isViewingPrevious &&
    !isViewingSimulation &&
    activeData.status === 'unavailable_subscription';
  const isFinished = activeData.session_state === 'finished';
  const isNoSession = activeData.session_state === 'no_session' && !isViewingSimulation;
  const sessionSubBadge = activeData.session_title
    ? activeData.session_title.replace(/\s+(?:\u2014|-)\s+/g, ' • ')
    : '';
  const trackStatusClass = isFinished
    ? 'bg-linear-to-r from-neutral-100 via-amber-200 to-neutral-100 text-neutral-950 border-amber-400/70 text-sm'
    : isNoSession
      ? 'bg-neutral-900 text-neutral-300 border-neutral-700 text-sm'
      : `text-base ${getStatusColor(activeData.trackStatus)}`;

  const trackCircuit = activeData.circuit ?? previewCircuit;
  const lapProgressPct =
    activeData.lap && activeData.total_laps && activeData.total_laps > 0
      ? Math.min(100, Math.round((activeData.lap / activeData.total_laps) * 100))
      : 0;

  return (
    <div
      className="bg-tarmac min-h-screen text-chalk font-sans selection:bg-red-600 w-full overflow-hidden"
      style={{ overflowAnchor: 'none' }}
    >
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
        {/* Header Bar */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between mb-6 gap-4 border-b border-neutral-800/80 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <div
                className={`inline-flex items-center gap-2 border text-[11px] font-bold uppercase tracking-widest px-3 py-1 rounded-sm ${
                  isViewingSimulation
                    ? 'bg-purple-600/15 border-purple-500/40 text-purple-200'
                    : connectionStatus === 'connected'
                      ? isViewingPrevious || isFinished
                        ? 'bg-amber-400/10 border-amber-400/40 text-amber-300'
                        : isUnavailable
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                          : activeData.isLiveSession
                            ? 'bg-red-600/15 border-red-500/40 text-red-400'
                            : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                      : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-300'
                }`}
              >
                {isViewingSimulation ? (
                  <Zap size={12} aria-hidden="true" />
                ) : isViewingPrevious || isFinished ? (
                  <Flag size={12} aria-hidden="true" />
                ) : (
                  <Activity size={12} aria-hidden="true" />
                )}
                {isViewingSimulation
                  ? 'PIT WALL LIVE SIMULATOR'
                  : connectionStatus === 'connecting'
                    ? 'AWAITING CONNECTION...'
                    : connectionStatus === 'lost'
                      ? gaveUp
                        ? 'LIVE TIMING UNAVAILABLE'
                        : 'CONNECTION LOST · RECONNECTING...'
                      : isViewingPrevious
                        ? 'PREVIOUS SESSION · FINAL CLASSIFICATION'
                        : isFinished
                          ? 'SESSION FINISHED · FINAL CLASSIFICATION'
                          : isUnavailable
                            ? 'LIVE TIMING UNAVAILABLE'
                            : activeData.isLiveSession
                              ? 'LIVE SIGNAL DETECTED'
                              : 'NO LIVE SESSION'}
              </div>
              {sessionSubBadge && (
                <div className="inline-flex items-center gap-2 border border-neutral-700 bg-neutral-900/80 text-[11px] font-bold uppercase tracking-wider text-neutral-200 px-3 py-1 rounded-sm">
                  {sessionSubBadge}
                </div>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black italic tracking-tight flex items-center gap-2.5">
              <span className="h-6 w-2 -skew-x-12 bg-red-600" aria-hidden="true" />
              <span>Pit Wall</span>
              <span className="text-neutral-300">Telemetry</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Session feed mode"
              className="flex bg-neutral-950 border border-neutral-800 rounded-md p-1"
            >
              <button
                type="button"
                aria-pressed={sessionView === 'latest'}
                onClick={() => setSessionView('latest')}
                className={`px-3 py-1.5 text-xs font-bold rounded-sm transition-colors flex items-center gap-1.5 ${
                  sessionView === 'latest'
                    ? 'bg-red-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    data.isLiveSession
                      ? 'bg-emerald-400 motion-safe:animate-pulse'
                      : 'bg-neutral-500'
                  }`}
                />
                Live Race
              </button>
              <button
                type="button"
                aria-pressed={sessionView === 'previous'}
                onClick={() => setSessionView('previous')}
                className={`px-3 py-1.5 text-xs font-bold rounded-sm transition-colors flex items-center gap-1.5 ${
                  sessionView === 'previous'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Flag size={12} aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                aria-pressed={sessionView === 'simulation'}
                onClick={() => setSessionView('simulation')}
                data-testid="toggle-simulation"
                className={`px-3 py-1.5 text-xs font-bold rounded-sm transition-colors flex items-center gap-1.5 ${
                  sessionView === 'simulation'
                    ? 'bg-purple-600 text-white'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                <Zap size={12} aria-hidden="true" />
                Live Sim
              </button>
            </div>

            <Link
              to="/overlay/live?preview=1"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/overlay/live')}
              onClick={() => applyNavigationDirection(location.pathname, '/overlay/live')}
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-red-500/40 bg-red-600/10 px-3 py-2 text-[11px] font-black uppercase tracking-widest text-red-300 transition-colors hover:border-red-400 hover:bg-red-600/20 hover:text-white"
              title="Open the transparent stream overlay"
            >
              <MonitorPlay size={14} aria-hidden="true" /> Stream Overlay
            </Link>

            <div className="flex flex-wrap items-center gap-3.5 text-[11px] font-bold bg-neutral-950 border border-neutral-800 rounded-md px-3.5 py-2 uppercase tracking-wider text-neutral-300 w-full md:w-auto">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-purple-400" aria-hidden="true" />
                Overall Best
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-green-400" aria-hidden="true" />
                Personal Best
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-yellow-400" aria-hidden="true" />
                Completed
              </span>
            </div>
          </div>
        </div>

        {/* Live Session Telemetry Strip when cars are on the board */}
        {!hasNoSessionData && (
          <div className="mb-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/90 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                  Session Clock
                </div>
                <div className="mt-0.5 text-lg">
                  <SessionClockDisplay clock={activeData.clock} isFinished={isFinished} />
                </div>
              </div>
              <Clock size={18} className="text-red-500 shrink-0" aria-hidden="true" />
            </div>

            <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/90 px-4 py-3 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                <span>Race Distance</span>
                <span className="text-chalk font-black text-sm tabular-nums">
                  Lap {activeData.lap ?? '-'} / {activeData.total_laps ?? '-'}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-neutral-900 overflow-hidden">
                <div
                  className="h-full rounded-full bg-red-600 transition-[width] duration-300"
                  style={{ width: `${lapProgressPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/90 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                  Fastest Lap
                </div>
                <div className="mt-0.5 text-base font-black tabular-nums text-purple-300">
                  {fastestLapEntry ? `${fastestLapEntry.driver} · ${fastestLapEntry.lap}` : 'Awaiting lap'}
                </div>
              </div>
              <Gauge size={18} className="text-purple-400 shrink-0" aria-hidden="true" />
            </div>

            <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/90 px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                  Track Surface
                </div>
                <div className="mt-0.5 text-base font-black text-chalk">
                  {activeData.weather.air} Air · {activeData.weather.track} Track
                </div>
              </div>
              <Thermometer size={18} className="text-amber-400 shrink-0" aria-hidden="true" />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Main Timing Table (Left 3 cols) */}
          <div className="lg:col-span-3 bg-neutral-950/90 border border-neutral-800/80 rounded-lg overflow-hidden shadow-2xl flex flex-col relative min-w-0">
            <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-red-500/35 to-transparent" />

            {isViewingPrevious && (
              <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2.5 text-xs font-bold text-amber-200 flex items-center justify-between z-20">
                <div className="flex items-center gap-2">
                  <Flag size={14} aria-hidden="true" />
                  <span>
                    VIEWING PREVIOUS RACE TELEMETRY:{' '}
                    <span className="text-white">{activeData.session_title}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSessionView('latest')}
                  className="text-[11px] text-amber-300 hover:text-white underline font-bold"
                >
                  Return to Live feed
                </button>
              </div>
            )}

            {isViewingSimulation && (
              <div className="bg-purple-950/40 border-b border-purple-500/30 px-4 py-2.5 text-xs font-bold text-purple-200 flex flex-wrap items-center justify-between gap-3 z-20">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-purple-300">
                    <span
                      className={`w-2 h-2 rounded-full bg-purple-400 ${
                        simControls.isRunning ? 'motion-safe:animate-pulse' : ''
                      }`}
                    />
                    LIVE SIMULATION ENGINE
                  </span>
                  <span className="text-neutral-500 hidden sm:inline">|</span>
                  <span className="text-neutral-300 text-[11px] hidden md:inline tabular-nums">
                    Lap {activeData.lap}/{activeData.total_laps} • Interlagos
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={simControls.togglePlayPause}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-neutral-900 hover:bg-neutral-800 text-[11px] border border-neutral-700 transition-colors"
                  >
                    {simControls.isRunning ? (
                      <Pause size={11} aria-hidden="true" />
                    ) : (
                      <Play size={11} aria-hidden="true" />
                    )}
                    {simControls.isRunning ? 'Pause' : 'Resume'}
                  </button>

                  <button
                    type="button"
                    aria-pressed={simControls.isSafetyCar}
                    onClick={simControls.toggleSafetyCar}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] border transition-colors ${
                      simControls.isSafetyCar
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <AlertTriangle size={11} aria-hidden="true" />
                    SC {simControls.isSafetyCar ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    aria-pressed={simControls.isRain}
                    onClick={simControls.toggleRain}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] border transition-colors ${
                      simControls.isRain
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                        : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <CloudRain size={11} aria-hidden="true" />
                    Rain {simControls.isRain ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextSpeed =
                        simControls.speed === 1 ? 2 : simControls.speed === 2 ? 4 : 1;
                      simControls.setSpeed(nextSpeed);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-neutral-900 hover:bg-neutral-800 text-[11px] border border-neutral-700 text-neutral-300 transition-colors tabular-nums"
                  >
                    <Zap size={11} aria-hidden="true" />
                    {simControls.speed}x
                  </button>

                  <button
                    type="button"
                    onClick={simControls.reset}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-neutral-900 hover:bg-neutral-800 text-[11px] border border-neutral-700 text-neutral-300 hover:text-white transition-colors"
                    title="Reset simulation"
                  >
                    <RotateCcw size={11} aria-hidden="true" />
                    Reset
                  </button>
                </div>
              </div>
            )}

            <div
              data-testid="timing-table-scroll"
              className={`flex-1 overflow-x-auto ${
                hasNoSessionData ? 'flex flex-col justify-center' : ''
              }`}
              style={{ overflowAnchor: 'none' }}
            >
              {hasNoSessionData ? (
                isUnavailable ? (
                  <div className="flex flex-col items-center justify-center text-center py-16 px-6">
                    <div className="relative mb-5 flex items-center justify-center">
                      <div className="w-14 h-14 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-300">
                        <Radio size={24} className="text-amber-400" aria-hidden="true" />
                      </div>
                    </div>

                    <h2 className="text-base font-black uppercase tracking-[0.22em] text-amber-300">
                      {LIVE_TIMING_UNAVAILABLE_TITLE}
                    </h2>
                    <p className="text-xs text-neutral-300 mt-3 max-w-md leading-relaxed">
                      {LIVE_TIMING_UNAVAILABLE_MESSAGE}
                    </p>
                    <p className="text-[11px] text-neutral-400 mt-2 max-w-md leading-relaxed">
                      {REAL_DATA_ONLY_NOTE}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-center py-16 px-6">
                    <div className="relative mb-5 flex items-center justify-center">
                      <div className="w-14 h-14 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-300">
                        <Radio size={24} className="text-red-500" aria-hidden="true" />
                      </div>
                    </div>

                    <h2 className="text-base font-black uppercase tracking-[0.22em] text-chalk">
                      No Live Session Data
                    </h2>
                    <p className="text-xs text-neutral-400 mt-2 max-w-md leading-relaxed">
                      Timing appears here only while an F1 session is running. This feed reports
                      real data only and never simulates telemetry.
                    </p>

                    {targetCountdownDate && (
                      <div className="mt-8 flex flex-col items-center w-full max-w-lg">
                        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-neutral-900 border border-neutral-800 text-[11px] uppercase font-bold tracking-widest text-neutral-300 mb-5">
                          <span
                            className={`w-2 h-2 rounded-full bg-red-500 ${
                              heroPhase === 'live' ? 'motion-safe:animate-ping' : ''
                            }`}
                          />
                          <span>
                            NEXT UP: <span className="text-white font-black">{heroRaceName}</span>
                          </span>
                          {heroSessionName && (
                            <span className="text-neutral-400 border-l border-neutral-700 pl-2">
                              {heroSessionName}
                            </span>
                          )}
                        </div>

                        <div className="relative p-5 sm:p-6 rounded-lg bg-tarmac border border-neutral-800 flex flex-col items-center w-full sm:w-auto">
                          <div className="absolute top-0 left-1/4 right-1/4 h-px bg-linear-to-r from-transparent via-red-500/40 to-transparent" />
                          <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                        </div>

                        <div className="mt-4 flex items-center gap-2 text-[11px] text-neutral-400 font-bold tracking-widest uppercase">
                          <Clock size={12} className="text-neutral-400" aria-hidden="true" />
                          <span>Lights Out Countdown</span>
                        </div>
                      </div>
                    )}

                    {data.last_session && (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSessionView('previous')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSessionView('previous');
                          }
                        }}
                        className="mt-6 w-full max-w-lg rounded-lg border border-neutral-800 bg-neutral-900/50 p-4 text-left cursor-pointer hover:border-amber-400/50 hover:bg-neutral-900/80 transition-colors group"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="text-[10px] uppercase tracking-[0.22em] text-neutral-400 font-black">
                            Last Completed Session
                          </div>
                          <span className="text-[10px] uppercase font-bold text-amber-300 group-hover:text-amber-200">
                            View Session Telemetry
                          </span>
                        </div>
                        <div className="text-sm font-bold text-chalk">
                          {data.last_session.session_title}
                        </div>
                        <div className="text-[11px] text-neutral-400 mt-1">
                          {data.last_session.circuit?.name}
                          {data.last_session.lap && data.last_session.total_laps
                            ? ` • ${data.last_session.lap}/${data.last_session.total_laps} laps`
                            : ''}
                          {data.last_session.leader
                            ? ` • Winner: ${data.last_session.leader}`
                            : ''}
                        </div>
                      </div>
                    )}

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSessionView('simulation')}
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-purple-500/50 bg-purple-600/20 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-purple-200 hover:bg-purple-600/30 hover:border-purple-400 transition-colors"
                      >
                        <Activity size={13} className="text-purple-300" aria-hidden="true" /> Start
                        Live Sim Demo
                      </button>
                      <button
                        type="button"
                        onClick={() => setSessionView('previous')}
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-amber-200 hover:bg-amber-500/20 hover:border-amber-400 transition-colors"
                      >
                        <Flag size={13} className="text-amber-300" aria-hidden="true" /> View
                        Previous Race Telemetry
                      </button>
                      <Link
                        to="/races"
                        viewTransition
                        onMouseEnter={() => preloadRouteChunk('/races')}
                        onClick={() => applyNavigationDirection(location.pathname, '/races')}
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-neutral-700 bg-neutral-900 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-neutral-200 hover:border-red-500/60 hover:text-white transition-colors"
                      >
                        <Flag size={13} className="text-red-500" aria-hidden="true" /> View Race
                        Archive
                      </Link>
                      <Link
                        to="/simulator"
                        viewTransition
                        onMouseEnter={() => preloadRouteChunk('/simulator')}
                        onClick={() => applyNavigationDirection(location.pathname, '/simulator')}
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-neutral-700 bg-neutral-900 px-4 py-2 text-[11px] font-black uppercase tracking-widest text-neutral-200 hover:border-red-500/60 hover:text-white transition-colors"
                      >
                        <Activity size={13} className="text-red-500" aria-hidden="true" /> Open
                        Simulator
                      </Link>
                    </div>
                  </div>
                )
              ) : (
                <table className="w-full text-[13px] tracking-tight whitespace-nowrap min-w-[880px]">
                  <thead className="bg-neutral-950 text-neutral-400 text-[11px] uppercase tracking-wider font-black text-left border-b border-neutral-800 sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 w-14 text-center border-r border-neutral-900 sticky left-0 bg-neutral-950 z-20">
                        POS
                      </th>
                      <th className="p-2.5 min-w-[165px] border-r border-neutral-900 sticky left-14 bg-neutral-950 z-20">
                        DRIVER
                      </th>
                      <th className="p-2.5 w-24 border-r border-neutral-900">TYRE</th>
                      <th className="p-2.5 w-20 text-right border-r border-neutral-900">GAP</th>
                      <th className="p-2.5 w-20 text-right border-r border-neutral-900">INT</th>
                      <th className="p-2.5 w-24 text-right border-r border-neutral-900">
                        BEST LAP
                      </th>
                      <th className="p-2.5 w-24 text-right border-r border-neutral-900">
                        LAST LAP
                      </th>
                      <th className="p-2.5 w-20 text-center border-r border-neutral-900">S1</th>
                      <th className="p-2.5 w-20 text-center border-r border-neutral-900">S2</th>
                      <th className="p-2.5 w-20 text-center border-r border-neutral-900">S3</th>
                      <th className="p-2.5 w-16 text-right border-r border-neutral-900" title="Speed Trap (km/h)">
                        ST
                      </th>
                      <th className="p-2.5 w-12 text-center">PITS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-900/90">
                    {connectionStatus === 'connecting' && !isViewingSimulation && !isViewingPrevious ? (
                      Array.from({ length: 20 }).map((_, i) => (
                        <tr key={`skel-${i}`} className="motion-safe:animate-pulse h-[38px]">
                          {Array.from({ length: 12 }).map((__, colIdx) => (
                            <td key={colIdx} className="p-2 border-r border-neutral-900 last:border-r-0">
                              <div className="h-3.5 bg-neutral-850 rounded-sm w-12 mx-auto" />
                            </td>
                          ))}
                        </tr>
                      ))
                    ) : sortedLines.length > 0 ? (
                      sortedLines.map((row) => <TimingRow key={row.driver} row={row} />)
                    ) : (
                      <tr>
                        <td colSpan={12} className="p-0">
                          <EmptyState
                            icon={Radio}
                            title={
                              activeData.isLiveSession
                                ? 'Waiting for timing data'
                                : 'No live session right now'
                            }
                            description={
                              activeData.isLiveSession
                                ? 'The session is live but no timing rows have arrived yet. This updates automatically.'
                                : 'Live timing is only available while a Formula 1 session is in progress. The feed will populate automatically when a session starts.'
                            }
                            compact
                            className="border-y-0"
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800/80 bg-neutral-950 px-4 py-2.5 text-[10px] font-bold uppercase tracking-widest text-neutral-400">
              <span className="flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeData.isLiveSession
                      ? 'bg-emerald-400 motion-safe:animate-pulse'
                      : 'bg-neutral-600'
                  }`}
                />
                {activeData.session_title || (isNoSession ? 'No session' : 'Session feed')}
              </span>
              <span className="tabular-nums">
                Lap {activeData.lap ?? '-'}/{activeData.total_laps ?? '-'}
              </span>
              <span className="tabular-nums">
                {sortedLines.length > 0 ? `${sortedLines.length} cars classified` : 'Awaiting cars'}
              </span>
            </div>
          </div>

          {/* Right Sidebar */}
          <div className="lg:col-span-1 flex flex-col gap-6">
            {/* Track Map */}
            <div className="bg-neutral-950/90 border border-neutral-800/80 rounded-lg p-5 shadow-xl relative overflow-hidden flex flex-col items-center">
              <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-red-500/30 to-transparent" />
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 w-full">
                <h3 className="text-[11px] text-neutral-300 uppercase font-black tracking-widest flex items-center gap-2">
                  <Activity size={14} className="text-red-500" aria-hidden="true" />
                  {!previewCircuit && trackCircuit
                    ? `${trackCircuit.name.toUpperCase()} · TRACK MAP`
                    : 'TRACK MAP'}
                </h3>
                <div role="group" aria-label="Track map view options" className="flex items-center gap-1 ml-auto">
                  {previewCircuit && (
                    <span className="shrink-0 rounded-xs border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-bold tracking-widest text-cyan-300">
                      NEXT ROUND
                    </span>
                  )}
                  <button
                    type="button"
                    aria-pressed={topDownView}
                    onClick={() => setTopDownView((prev) => !prev)}
                    className={`rounded-xs border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest transition ${
                      topDownView
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 bg-white/5 text-neutral-300 hover:text-white'
                    }`}
                    title="Toggle flat top-down view vs 3D perspective"
                  >
                    {topDownView ? 'Top-Down' : '3D Tilt'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={satelliteView}
                    onClick={() => setSatelliteView((prev) => !prev)}
                    className={`rounded-xs border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest transition ${
                      satelliteView
                        ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                        : 'border-white/10 bg-white/5 text-neutral-300 hover:text-white'
                    }`}
                    title="Toggle aerial satellite imagery backdrop"
                  >
                    Sat
                  </button>
                  <button
                    type="button"
                    aria-pressed={showMapCorners}
                    onClick={() => setShowMapCorners((prev) => !prev)}
                    className={`rounded-xs border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest transition ${
                      showMapCorners
                        ? 'border-red-500/40 bg-red-500/15 text-red-300'
                        : 'border-white/10 bg-white/5 text-neutral-300 hover:text-white'
                    }`}
                    title="Toggle corner numbers"
                  >
                    Turns
                  </button>
                </div>
              </div>
              <div className="relative w-full aspect-square bg-tarmac rounded-lg border border-neutral-900 flex items-center justify-center overflow-hidden">
                {trackCircuit ? (
                  <Track3D
                    className="w-full h-full p-1"
                    tone={previewCircuit ? 'cyan' : 'red'}
                    flat={topDownView}
                    tilt={topDownView ? 0 : 12}
                  >
                    <LiveCircuitMap
                      circuit={trackCircuit}
                      lines={activeData.circuit || isViewingSimulation ? sortedLines : []}
                      preview={Boolean(previewCircuit) && !isViewingSimulation}
                      showCorners={showMapCorners}
                      satellite={satelliteView}
                    />
                  </Track3D>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full px-6 text-center">
                    <Activity size={28} className="text-neutral-400 mb-2" aria-hidden="true" />
                    <p className="text-[11px] text-neutral-400 font-bold uppercase tracking-wider leading-relaxed">
                      {isNoSession
                        ? 'No active session: track map unavailable.'
                        : isUnavailable
                          ? 'Live track map unavailable: requires the paid data feed.'
                          : 'Track map unavailable for this circuit.'}
                    </p>
                  </div>
                )}
                {previewCircuit && !isViewingSimulation && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-3 pb-2 pt-6">
                    <p className="truncate text-center text-[9px] font-bold uppercase tracking-[0.2em] text-cyan-200">
                      Next · {heroRaceName ?? 'Grand Prix'}
                    </p>
                  </div>
                )}
                {isUnavailable && activeData.circuit && (
                  <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4">
                    <p className="text-[11px] text-neutral-200 font-bold uppercase tracking-wider text-center leading-relaxed">
                      Live track map unavailable: requires the paid data feed.
                    </p>
                  </div>
                )}
              </div>
              {trackCircuit && (
                <div className="mt-2 flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-neutral-400">
                  <span>{trackCircuit.location}</span>
                  <span>{trackCircuit.country}</span>
                </div>
              )}
            </div>

            {/* Track Status */}
            <div className="bg-neutral-950/90 border border-neutral-800/80 rounded-lg p-5 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-red-500/30 to-transparent" />
              <h3 className="text-[11px] text-neutral-300 uppercase font-black tracking-widest flex items-center gap-2 mb-3.5">
                <Flag size={14} className="text-red-500" aria-hidden="true" /> Track Status
              </h3>
              <div
                className={`w-full py-3 rounded-md font-black text-center tracking-widest border ${trackStatusClass}`}
              >
                {isFinished
                  ? 'CHEQUERED FLAG (SESSION ENDED)'
                  : isNoSession
                    ? 'NO SESSION'
                    : activeData.trackStatus}
              </div>
            </div>

            {/* Official FIA Weather & Track Conditions (6 Metrics) */}
            <div className="bg-neutral-950/90 border border-neutral-800/80 rounded-lg p-5 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-red-500/30 to-transparent" />
              <h3 className="text-[11px] text-neutral-300 uppercase font-black tracking-widest flex items-center gap-2 mb-4">
                <CloudRain size={14} className="text-cyan-400" aria-hidden="true" /> Weather &
                Surface
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Air Temp
                  </div>
                  <div className="font-black flex items-center gap-2 text-sm tabular-nums text-chalk">
                    <Thermometer size={14} className="text-red-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.air}
                  </div>
                </div>
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Track Temp
                  </div>
                  <div className="font-black flex items-center gap-2 text-sm tabular-nums text-chalk">
                    <Thermometer size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.track}
                  </div>
                </div>
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Humidity
                  </div>
                  <div className="font-black flex items-center gap-2 text-sm tabular-nums text-chalk">
                    <Wind size={14} className="text-sky-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.humidity}
                  </div>
                </div>
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Rainfall
                  </div>
                  <div className="font-black flex items-center gap-2 text-sm tabular-nums">
                    <CloudRain size={14} className="text-cyan-400 shrink-0" aria-hidden="true" />
                    <span
                      className={
                        activeData.weather.rain === 'WET'
                          ? 'text-cyan-300'
                          : activeData.weather.rain === 'DRY'
                            ? 'text-emerald-300'
                            : 'text-chalk'
                      }
                    >
                      {activeData.weather.rain}
                    </span>
                  </div>
                </div>
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Wind
                  </div>
                  <div className="font-black flex items-center gap-1.5 text-xs tabular-nums text-chalk">
                    <Compass size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {activeData.weather.wind_speed && activeData.weather.wind_speed !== '--'
                        ? `${activeData.weather.wind_speed}${
                            activeData.weather.wind_direction &&
                            activeData.weather.wind_direction !== '--'
                              ? ` · ${activeData.weather.wind_direction}`
                              : ''
                          }`
                        : '--'}
                    </span>
                  </div>
                </div>
                <div className="bg-tarmac/90 p-3 rounded-md border border-neutral-900">
                  <div className="text-[10px] text-neutral-400 mb-1 font-bold tracking-wider uppercase">
                    Pressure
                  </div>
                  <div className="font-black flex items-center gap-1.5 text-xs tabular-nums text-chalk">
                    <Gauge size={14} className="text-purple-400 shrink-0" aria-hidden="true" />
                    <span>{activeData.weather.pressure ?? '--'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Real Stint History Matrix */}
            <TyreStrategy timingData={sortedLines} />
          </div>
        </div>

        {/* Bottom Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          <div className="bg-neutral-950/90 border border-neutral-800/80 rounded-lg p-5 flex flex-col shadow-xl min-h-[300px] relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-px bg-linear-to-r from-transparent via-red-500/30 to-transparent" />
            <h3 className="text-[11px] text-neutral-300 uppercase font-black tracking-widest flex items-center gap-2 mb-3">
              <Radio size={14} className="text-red-500" aria-hidden="true" /> Race Control Log
            </h3>
            <div className="flex-1 overflow-y-auto pr-2 space-y-2 text-xs max-h-[340px]">
              {isUnavailable ? (
                <div className="text-neutral-400 font-semibold flex items-center justify-center h-full text-center px-6 leading-relaxed">
                  Live race control is unavailable: real-time messages require a paid data feed
                  that is not connected yet.
                </div>
              ) : activeData.messages.length > 0 ? (
                activeData.messages.map((m, idx) => (
                  <div
                    key={`${m.time}-${idx}`}
                    className="flex items-start gap-3 py-2 px-2.5 rounded-md border border-neutral-900 bg-tarmac/70"
                  >
                    <span className="text-[11px] text-neutral-400 font-bold tabular-nums shrink-0 mt-0.5">
                      {formatRcTimestamp(m.time)}
                    </span>
                    <span
                      className={`font-bold leading-snug ${
                        m.type === 'pit'
                          ? 'text-sky-300'
                          : m.type === 'flag'
                            ? 'text-amber-300'
                            : 'text-neutral-200'
                      }`}
                    >
                      {m.msg}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-neutral-400 font-semibold flex items-center justify-center h-full">
                  Monitoring race control channels...
                </div>
              )}
            </div>
          </div>

          <TeamRadioSection
            liveRadio={activeData.radio}
            liveStatus={activeData.status}
            connectionStatus={connectionStatus}
            sessionMode={sessionView === 'simulation' ? 'latest' : sessionView}
            onSessionModeChange={setSessionView}
          />
        </div>
      </div>
    </div>
  );
};

interface TimingRowProps {
  row: LiveTimingLine;
}

const areTimingRowsEqual = (prevProps: TimingRowProps, nextProps: TimingRowProps): boolean => {
  const p = prevProps.row;
  const n = nextProps.row;
  return (
    p.position === n.position &&
    p.pos_change === n.pos_change &&
    p.driver === n.driver &&
    p.team === n.team &&
    p.team_color === n.team_color &&
    p.status === n.status &&
    p.gap === n.gap &&
    p.interval === n.interval &&
    p.catching === n.catching &&
    p.best_lap === n.best_lap &&
    p.best_lap_color === n.best_lap_color &&
    p.lastLap === n.lastLap &&
    p.last_lap === n.last_lap &&
    p.lap_color === n.lap_color &&
    p.speed_trap === n.speed_trap &&
    p.sector1 === n.sector1 &&
    p.s1 === n.s1 &&
    p.s1_color === n.s1_color &&
    p.sector2 === n.sector2 &&
    p.s2 === n.s2 &&
    p.s2_color === n.s2_color &&
    p.sector3 === n.sector3 &&
    p.s3 === n.s3 &&
    p.s3_color === n.s3_color &&
    p.pits === n.pits &&
    p.tyre === n.tyre &&
    p.tyre_compound === n.tyre_compound &&
    p.tyre_age === n.tyre_age &&
    p.tyre_new === n.tyre_new &&
    p.retired === n.retired
  );
};

const TimingRow = memo<TimingRowProps>(({ row }) => {
  const teamColor = row.team_color || getDriverColor(row.driver, row.team);
  const lastLapText = row.lastLap || row.last_lap || '-';
  const bestLapText = row.best_lap || '-';
  const s1Text = row.sector1 || row.s1 || '-';
  const s2Text = row.sector2 || row.s2 || '-';
  const s3Text = row.sector3 || row.s3 || '-';
  const tyreCode = row.tyre || row.tyre_compound || '?';
  const posDelta = typeof row.pos_change === 'number' ? row.pos_change : null;

  const parsedInt = row.interval ? parseFloat(row.interval.replace('+', '')) : NaN;
  const isInDrsRange = Boolean(!Number.isNaN(parsedInt) && parsedInt > 0 && parsedInt < 1.0);
  const isOut =
    row.retired === true ||
    row.status === 'OUT' ||
    ['OUT', 'RET', 'STOP', 'DNF'].includes((row.gap || '').toUpperCase()) ||
    ['OUT', 'RET', 'STOP', 'DNF'].includes(lastLapText.toUpperCase());

  return (
    <tr
      className={`hover:bg-neutral-900/70 transition-colors group relative ${
        isOut ? 'opacity-60' : ''
      }`}
    >
      <td className="p-2.5 text-center font-black text-chalk border-r border-neutral-900 sticky left-0 bg-neutral-950 group-hover:bg-neutral-900 z-10 tabular-nums">
        <div className="inline-flex items-center justify-center gap-1">
          <span>{row.position}</span>
          {posDelta !== null && posDelta !== 0 && (
            <span
              className={`inline-flex items-center text-[10px] font-bold ${
                posDelta > 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
              title={posDelta > 0 ? `Gained ${posDelta}` : `Lost ${Math.abs(posDelta)}`}
            >
              {posDelta > 0 ? <ArrowUp size={9} /> : <ArrowDown size={9} />}
              {Math.abs(posDelta)}
            </span>
          )}
        </div>
      </td>

      <td className="p-2.5 font-black text-chalk text-[13px] border-r border-neutral-900 sticky left-14 bg-neutral-950 group-hover:bg-neutral-900 z-10">
        <div className="flex items-center gap-2">
          <span
            className="w-1 h-5 rounded-xs shrink-0"
            style={{ backgroundColor: teamColor }}
            aria-hidden="true"
          />
          {row.racing_number && (
            <span className="text-[11px] font-bold text-neutral-400 tabular-nums w-4">
              {row.racing_number}
            </span>
          )}
          <span className="tracking-wide">{row.driver}</span>
          {row.status === 'PIT' && !isOut && (
            <span className="ml-1 px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] rounded-xs motion-safe:animate-pulse uppercase tracking-wider">
              IN PIT
            </span>
          )}
          {isOut && (
            <span className="ml-1 px-1.5 py-0.5 bg-red-600/20 text-red-300 border border-red-500/30 text-[10px] rounded-xs uppercase tracking-wider">
              OUT
            </span>
          )}
          {row.status !== 'PIT' && !isOut && (isInDrsRange || row.telemetry?.drs) && (
            <span
              className="ml-1 px-1 py-0.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] rounded-xs uppercase tracking-wider"
              title="Within 1.0s DRS / Overtake Window"
            >
              DRS
            </span>
          )}
        </div>
      </td>

      <td className="p-2.5 border-r border-neutral-900">
        <TyreIcon compound={tyreCode} age={row.tyre_age} isNew={row.tyre_new} />
      </td>

      <td className="p-2.5 text-right text-neutral-200 font-bold border-r border-neutral-900 tabular-nums">
        {row.gap === 'LEADER' ? (
          <span className="rounded-xs bg-red-600/20 border border-red-500/30 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-red-300">
            LEADER
          </span>
        ) : (
          row.gap
        )}
      </td>

      <td
        className={`p-2.5 text-right font-bold border-r border-neutral-900 tabular-nums ${
          row.catching || isInDrsRange ? 'text-emerald-300' : 'text-neutral-300'
        }`}
      >
        {row.interval}
      </td>

      <td className="p-2.5 text-right border-r border-neutral-900 tabular-nums">
        <SectorTime time={bestLapText} color={row.best_lap_color || 'neutral'} />
      </td>

      <td className="p-2.5 text-right border-r border-neutral-900 tabular-nums">
        <SectorTime time={lastLapText} color={row.lap_color || 'neutral'} />
      </td>

      <td className="p-2 text-center border-r border-neutral-900">
        <SectorCell time={s1Text} color={row.s1_color || 'neutral'} segments={row.s1_segments} />
      </td>
      <td className="p-2 text-center border-r border-neutral-900">
        <SectorCell time={s2Text} color={row.s2_color || 'neutral'} segments={row.s2_segments} />
      </td>
      <td className="p-2 text-center border-r border-neutral-900">
        <SectorCell time={s3Text} color={row.s3_color || 'neutral'} segments={row.s3_segments} />
      </td>

      <td className="p-2.5 text-right text-neutral-300 font-bold border-r border-neutral-900 tabular-nums">
        {row.speed_trap ?? row.telemetry?.speed ?? '-'}
      </td>

      <td className="p-2.5 text-center text-neutral-300 font-bold tabular-nums">{row.pits}</td>
    </tr>
  );
}, areTimingRowsEqual);
TimingRow.displayName = 'TimingRow';

interface TyreIconProps {
  compound: string;
  age: number | string;
  isNew?: boolean | null;
}

const TyreIcon: React.FC<TyreIconProps> = ({ compound, age, isNew }) => {
  const spec = getTyreVisualSpec(compound);

  return (
    <div className="flex items-center gap-1.5">
      <div
        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${spec.bgClass} ${spec.textClass}`}
        title={spec.label}
      >
        {spec.code}
      </div>
      <span className="text-[11px] font-bold text-neutral-300 tabular-nums">{age}L</span>
      {isNew === true && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
          title="New tyre set"
          aria-label="New tyre set"
        />
      )}
    </div>
  );
};

const SectorTime: React.FC<{ time: string; color: string }> = ({ time, color }) => {
  let colorClass = 'text-neutral-300';
  if (color === 'purple') {
    colorClass = 'text-purple-300';
  } else if (color === 'green') {
    colorClass = 'text-green-400';
  } else if (color === 'yellow') {
    colorClass = 'text-yellow-300';
  } else if (time === '-') {
    colorClass = 'text-neutral-500';
  }

  return <span className={`font-bold tabular-nums ${colorClass}`}>{time}</span>;
};

const MINI_SEG_COLOR: Record<string, string> = {
  purple: 'bg-purple-400',
  green: 'bg-green-400',
  yellow: 'bg-yellow-400',
  pit: 'bg-sky-400',
  none: 'bg-neutral-800',
};

const SectorCell: React.FC<{ time: string; color: string; segments?: string[] }> = ({
  time,
  color,
  segments,
}) => (
  <div className="flex flex-col items-center gap-1">
    <SectorTime time={time} color={color} />
    {segments && segments.length > 0 && (
      <div data-testid="mini-sector-bar" className="flex items-center gap-0.5">
        {segments.slice(0, 8).map((seg, i) => (
          <span
            key={i}
            className={`h-1 w-2 rounded-xs ${MINI_SEG_COLOR[seg] ?? 'bg-neutral-800'}`}
          />
        ))}
      </div>
    )}
  </div>
);

export default LiveTimingPage;
