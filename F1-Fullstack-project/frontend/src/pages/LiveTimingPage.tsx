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
  Search,
  Crown,
  SlidersHorizontal,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { API_URL } from '../config';
import { fetchAllRaces, fetchChampionship, fetchDashboardData } from '../services/api';
import { resolveNextRaceFromSources, countdownTarget } from '../utils/nextRace';
import { roundPoints } from '../utils/data';
import type { ChampionshipEntry, ChampionshipRace } from '../utils/championshipMath';
import HeroCountdown from '../components/ui/HeroCountdown';
import TyreStrategy from '../components/ui/TyreStrategy';
import EmptyState from '../components/ui/EmptyState';
import TeamRadioSection from '../components/dashboard/TeamRadioSection';
import LiveChampionshipImpact, {
  computeLiveChampionshipImpact,
} from '../components/live/LiveChampionshipImpact';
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
import { getDriverColor, getDriverPortraitUrl } from '../data/teamData';
import { getCircuitGeometry } from '../data/circuitPaths';
import { Track3D } from '../components/ui/Track3D';
import { LiveCircuitMap } from '../components/ui/LiveCircuitMap';
import { useLiveTimingFeed } from '../hooks/useLiveTimingFeed';
import { useLiveTimingSimulation } from '../hooks/useLiveTimingSimulation';
import { buildPreviewCircuit } from '../utils/liveCircuit';
import { getTyreVisualSpec } from '../utils/tyreCompound';
import {
  extractDriverStewardStatuses,
  formatPenaltyLabel,
  formatStewardTooltip,
  type DriverStewardStatus,
} from '../utils/stewardsStatus';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  computeExtrapolatedClock,
  resolveLiveSessionPauseState,
} from '../utils/liveSessionState';

type TowerFilter = 'all' | 'top10' | 'pit_out' | 'contenders';
type TowerDensity = 'full' | 'focus';

function formatRcTimestamp(raw?: string): string {
  if (!raw) return '--:--:--';
  const match = raw.match(/(\d{2}:\d{2}(?::\d{2})?)/);
  return match ? match[1] : raw;
}

function isLineOut(row: LiveTimingLine): boolean {
  const lastLapText = row.lastLap || row.last_lap || '-';
  return (
    row.retired === true ||
    row.status === 'OUT' ||
    ['OUT', 'RET', 'STOP', 'DNF', 'DNS'].includes((row.gap || '').toUpperCase()) ||
    ['OUT', 'RET', 'STOP', 'DNF', 'DNS'].includes(lastLapText.toUpperCase())
  );
}

const SessionClockDisplay: React.FC<{
  clock?: LiveTimingClock;
  isFinished: boolean;
  isPaused?: boolean;
}> = ({ clock, isFinished, isPaused = false }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const extrapolating = Boolean(clock?.extrapolating && !isFinished && !isPaused);

  useEffect(() => {
    if (!extrapolating) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [extrapolating, clock?.utc, clock?.remaining]);

  if (!clock?.remaining) {
    return <span className="text-neutral-400 tabular-nums">{isFinished ? '00:00:00' : '--:--:--'}</span>;
  }

  const display = computeExtrapolatedClock(clock, nowMs, isFinished || isPaused);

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

  const { data: championshipRaw } = useQuery({
    queryKey: ['championship', currentYear],
    queryFn: async ({ signal }) => {
      try {
        const res = await fetchChampionship(currentYear, signal);
        if (res && (Array.isArray(res.drivers) || Array.isArray(res.teams))) {
          return res;
        }
        return null;
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: seasonRacesRaw } = useQuery({
    queryKey: ['races', currentYear],
    queryFn: async ({ signal }) => {
      try {
        const res = await fetchAllRaces(currentYear, signal);
        const list = Array.isArray(res) ? res : res?.races;
        if (Array.isArray(list) && list.length > 0 && typeof list[0] === 'object' && list[0] !== null && 'round' in list[0]) {
          return list;
        }
        return [];
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const nextEvent = useMemo(() => {
    return resolveNextRaceFromSources(
      dashboardData?.race_analytics,
      dashboardData?.next_race_event,
    );
  }, [dashboardData]);

  // After the finale there is no next round: preview the last one instead.
  const lastFinishedRace = useMemo(() => {
    const finished = (dashboardData?.race_analytics ?? []).filter((r) =>
      ['finished', 'completed'].includes(String(r.status).trim().toLowerCase()),
    );
    return finished.length ? finished[finished.length - 1] : null;
  }, [dashboardData]);

  const heroRaceName = nextEvent
    ? (nextEvent.name || '').split(' - ')[0] || 'Grand Prix'
    : null;
  const previewLabel = nextEvent
    ? `Next · ${heroRaceName ?? 'Grand Prix'}`
    : lastFinishedRace
      ? `Season finale · ${lastFinishedRace.name}`
      : 'Next · Grand Prix';
  const heroSessionName = dashboardData?.next_race_event?.name
    ? dashboardData.next_race_event.name.split(' - ')[1] ?? null
    : null;
  const targetCountdownDate = countdownTarget(nextEvent?.date);
  const heroPhase = nextEvent?.phase ?? 'future';

  const { data, connectionStatus, gaveUp } = useLiveTimingFeed();

  const normalizeTrackStatusLabel = (status: string) => {
    const raw = (status || '').trim().toUpperCase();
    if (raw === '1' || raw === 'GREEN' || raw === 'ALLCLEAR') return 'GREEN';
    if (raw === '2' || raw === 'YELLOW') return 'YELLOW FLAG';
    if (raw === '4' || raw === 'SC') return 'SC · SAFETY CAR';
    if (raw === '5' || raw === 'RED') return 'RED FLAG';
    if (raw === '6' || raw === 'VSC') return 'VSC · VIRTUAL SAFETY CAR';
    if (raw === '7' || raw === 'VSC ENDING') return 'VSC ENDING';
    return status || 'GREEN';
  };

  const getStatusColor = (status: string) => {
    const upper = normalizeTrackStatusLabel(status).toUpperCase();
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
  const [towerSearch, setTowerSearch] = useState<string>('');
  const [towerFilter, setTowerFilter] = useState<TowerFilter>('all');
  const [towerDensity, setTowerDensity] = useState<TowerDensity>('full');
  const [selectedContenderCode, setSelectedContenderCode] = useState<string | null>(null);
  const [showTrackDeck, setShowTrackDeck] = useState<boolean>(true);

  const previewCircuit = useMemo<LiveTimingCircuit | null>(() => {
    if (data.circuit) return null;
    const geom =
      (nextEvent
        ? getCircuitGeometry({
            round: nextEvent.round,
            name: nextEvent.name,
            location: nextEvent.location,
          })
        : lastFinishedRace
          ? getCircuitGeometry({
              round: lastFinishedRace.round,
              name: lastFinishedRace.name,
              location: lastFinishedRace.location,
            })
          : null) ?? getCircuitGeometry({ round: 21 });
    return geom ? buildPreviewCircuit(geom) : null;
  }, [data.circuit, nextEvent, lastFinishedRace]);

  // The simulator models a São Paulo race (71 laps, ~1:12 laps), so it draws
  // its own Interlagos layout instead of whatever round happens to be next.
  const simControls = useLiveTimingSimulation({
    enabled: sessionView === 'simulation',
    circuit: null,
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
    enabled: (sessionView === 'previous' || !data.isLiveSession) && !hasEmbeddedPreviousLines,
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

  const stewardStatuses = useMemo(
    () => extractDriverStewardStatuses(activeData.messages),
    [activeData.messages],
  );

  // Baseline World Championship standings for Live Championship Impact
  const baselineDrivers = useMemo<ChampionshipEntry[]>(() => {
    if (Array.isArray(championshipRaw?.drivers) && championshipRaw.drivers.length > 0) {
      return championshipRaw.drivers.map((d) => ({
        id: d.id || d.driverId || d.name,
        name: d.name || `${d.firstName || ''} ${d.lastName || ''}`.trim() || d.code || '',
        team: d.team,
        points: roundPoints(d.points),
        wins: typeof d.wins === 'number' ? d.wins : undefined,
        podiums: typeof d.podiums === 'number' ? d.podiums : undefined,
        countback: Array.isArray(d.countback) ? d.countback : undefined,
        ...(d.abbreviation || d.code ? { abbreviation: d.abbreviation || d.code } : {}),
      })) as ChampionshipEntry[];
    }
    if (Array.isArray(dashboardData?.driver_standings) && dashboardData.driver_standings.length > 0) {
      return dashboardData.driver_standings.map((d) => ({
        id: d.name,
        name: d.name,
        team: d.team,
        points: roundPoints(d.points),
        wins: typeof d.wins === 'number' ? d.wins : undefined,
        podiums: typeof d.podiums === 'number' ? d.podiums : undefined,
        countback: Array.isArray(d.countback) ? d.countback : undefined,
      }));
    }
    return [];
  }, [championshipRaw, dashboardData]);

  const baselineTeams = useMemo<ChampionshipEntry[]>(() => {
    if (Array.isArray(championshipRaw?.teams) && championshipRaw.teams.length > 0) {
      return championshipRaw.teams.map((t) => ({
        id: t.id || t.name,
        name: t.name,
        points: roundPoints(t.points),
        wins: typeof t.wins === 'number' ? t.wins : undefined,
        podiums: typeof t.podiums === 'number' ? t.podiums : undefined,
        countback: Array.isArray(t.countback) ? t.countback : undefined,
      }));
    }
    if (Array.isArray(dashboardData?.team_standings) && dashboardData.team_standings.length > 0) {
      return dashboardData.team_standings.map((t) => ({
        id: t.name,
        name: t.name,
        points: roundPoints(t.points),
        wins: typeof t.wins === 'number' ? t.wins : undefined,
        podiums: typeof t.podiums === 'number' ? t.podiums : undefined,
        countback: Array.isArray(t.countback) ? t.countback : undefined,
      }));
    }
    return [];
  }, [championshipRaw, dashboardData]);

  const championshipRaces = useMemo<ChampionshipRace[]>(() => {
    if (Array.isArray(seasonRacesRaw) && seasonRacesRaw.length > 0) {
      return seasonRacesRaw.map((r) => ({
        round: Number(r.round),
        name: r.name,
        date: r.date,
        status: r.status,
        is_sprint: Boolean(r.is_sprint),
      }));
    }
    if (Array.isArray(dashboardData?.race_analytics)) {
      return dashboardData.race_analytics.map((r) => ({
        round: Number(r.round),
        name: r.name,
        date: r.date,
        status: r.status,
      }));
    }
    return [];
  }, [seasonRacesRaw, dashboardData]);

  const activeModeForImpact: 'live' | 'previous' | 'simulation' = isViewingSimulation
    ? 'simulation'
    : isViewingPrevious
      ? 'previous'
      : 'live';

  const isFinished = activeData.session_state === 'finished';

  const liveImpact = useMemo(
    () =>
      computeLiveChampionshipImpact({
        lines: sortedLines,
        baselineDrivers,
        baselineTeams,
        races: championshipRaces,
        sessionTitle: activeData.session_title,
        mode: activeModeForImpact,
        isSessionFinished: isFinished,
      }),
    [
      sortedLines,
      baselineDrivers,
      baselineTeams,
      championshipRaces,
      activeData.session_title,
      activeModeForImpact,
      isFinished,
    ],
  );

  // Filtered timing rows (Search + Quick Filter pills + Contender Focus)
  const filteredLines = useMemo(() => {
    const q = towerSearch.trim().toLowerCase();
    return sortedLines.filter((row) => {
      if (selectedContenderCode) {
        const code = (row.driver || '').trim().toUpperCase();
        if (code !== selectedContenderCode) return false;
      }

      if (q) {
        const matchDriver = (row.driver || '').toLowerCase().includes(q);
        const matchName = (row.full_name || row.driver_name || '').toLowerCase().includes(q);
        const matchTeam = (row.team || '').toLowerCase().includes(q);
        const matchNum = (row.racing_number || '').toLowerCase().includes(q);
        if (!matchDriver && !matchName && !matchTeam && !matchNum) return false;
      }

      if (towerFilter === 'top10') {
        const pos = parseInt(String(row.position), 10);
        return !Number.isNaN(pos) && pos >= 1 && pos <= 10;
      }
      if (towerFilter === 'pit_out') {
        return row.status === 'PIT' || row.status === 'PIT OUT' || isLineOut(row);
      }
      if (towerFilter === 'contenders') {
        const code = (row.driver || '').toUpperCase();
        if (liveImpact.contenderCodes.size > 0) {
          return liveImpact.contenderCodes.has(code);
        }
        const pos = parseInt(String(row.position), 10);
        return !Number.isNaN(pos) && pos <= 5;
      }
      return true;
    });
  }, [sortedLines, towerSearch, towerFilter, liveImpact.contenderCodes, selectedContenderCode]);

  const pitOutCount = useMemo(
    () =>
      sortedLines.filter(
        (r) => r.status === 'PIT' || r.status === 'PIT OUT' || isLineOut(r),
      ).length,
    [sortedLines],
  );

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
  const isNoSession = activeData.session_state === 'no_session' && !isViewingSimulation;
  const pauseState = useMemo(
    () =>
      isViewingSimulation || isViewingPrevious || isFinished || isNoSession
        ? {
            isPaused: false,
            badgeLabel: null,
            detailLabel: null,
            allCarsInPit: false,
            onTrackCount: sortedLines.length,
          }
        : resolveLiveSessionPauseState(activeData),
    [isViewingSimulation, isViewingPrevious, isFinished, isNoSession, activeData, sortedLines.length],
  );
  const isSessionPaused = pauseState.isPaused;
  const hideTrackMarkers = Boolean(
    !isViewingSimulation &&
      !isViewingPrevious &&
      activeData.circuit &&
      (isSessionPaused || pauseState.allCarsInPit) &&
      pauseState.onTrackCount === 0,
  );
  const sessionTitleText = activeData.session_title || '';
  const isQualifyingSession =
    /qualifying|shootout/i.test(sessionTitleText) ||
    (activeData.qualifying_part != null && activeData.qualifying_part > 0);
  const isPracticeSession = /practice/i.test(sessionTitleText);
  const isTimedSession = isQualifyingSession || isPracticeSession;
  const qualiPartNum =
    activeData.qualifying_part && [1, 2, 3].includes(activeData.qualifying_part)
      ? activeData.qualifying_part
      : null;
  const qualiPartLabel = qualiPartNum
    ? `${/sprint/i.test(sessionTitleText) ? 'SQ' : 'Q'}${qualiPartNum}`
    : null;
  const koDriverCount = sortedLines.filter(
    (r) => r.knocked_out === true || r.status === 'KO',
  ).length;
  const activeDriverCount = Math.max(0, sortedLines.length - koDriverCount);
  const qualiProgressPct = qualiPartNum ? Math.round((qualiPartNum / 3) * 100) : 0;
  const sessionSubBadge = sessionTitleText
    ? sessionTitleText.replace(/\s+(?:\u2014|-)\s+/g, ' • ')
    : '';
  const trackStatusClass = isFinished
    ? 'bg-neutral-100 text-neutral-950 border-amber-400/70 text-sm'
    : isNoSession
      ? 'bg-neutral-900 text-neutral-300 border-white/15 text-sm'
      : isSessionPaused
        ? (activeData.trackStatus || '').toUpperCase().includes('RED')
          ? 'bg-red-600 text-white border-red-400 text-sm motion-safe:animate-pulse'
          : 'bg-amber-500/20 text-amber-200 border-amber-400/50 text-sm'
        : `text-base ${getStatusColor(activeData.trackStatus)}`;

  const trackCircuit = activeData.circuit ?? previewCircuit;
  const lapProgressPct =
    activeData.lap && activeData.total_laps && activeData.total_laps > 0
      ? Math.min(100, Math.round((activeData.lap / activeData.total_laps) * 100))
      : 0;

  const isFocusDensity = towerDensity === 'focus';
  const visibleColCount = isFocusDensity ? 8 : 12;

  const overlayHref = useMemo(() => {
    const params = new URLSearchParams({ preview: '1' });
    if (satelliteView) params.set('sat', '1');
    return `/overlay/live?${params.toString()}`;
  }, [satelliteView]);

  return (
    <div
      className="dash-backdrop min-h-screen text-chalk font-sans selection:bg-red-600 w-full overflow-x-clip"
      style={{ overflowAnchor: 'none' }}
    >
      <div className="relative w-full max-w-[1920px] mx-auto px-4 sm:px-6 xl:px-10 py-5 md:py-6 space-y-5">
        {/* DECK 1: STREAMLINED PIT WALL BROADCAST CONTROL RIBBON */}
        <div className="bc-card p-4 sm:p-5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-4xl 2xl:text-5xl font-black italic tracking-tight flex flex-wrap items-center gap-x-3 gap-y-1 font-display uppercase leading-none">
                <span className="h-9 sm:h-11 w-2 sm:w-2.5 -skew-x-12 bg-red-600" aria-hidden="true" />
                <span>Pit Wall</span>
                <span className="text-neutral-400">Telemetry</span>
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div
                  className={`bc-chip inline-flex items-center gap-2 border text-[11px] font-bold italic uppercase tracking-wider px-4 py-1.5 ${
                    isViewingSimulation
                      ? 'bg-[#08090b] border-white/15 text-neutral-200'
                      : connectionStatus === 'connected'
                        ? isViewingPrevious || isFinished
                          ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
                          : isUnavailable
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            : isSessionPaused
                              ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                              : activeData.isLiveSession
                                ? 'bg-red-600/15 border-red-500/40 text-red-300'
                                : 'bg-[#08090b] border-white/10 text-neutral-300'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {isViewingSimulation ? (
                    <Zap size={12} aria-hidden="true" />
                  ) : isViewingPrevious || isFinished ? (
                    <Flag size={12} aria-hidden="true" />
                  ) : isSessionPaused ? (
                    <Pause size={12} aria-hidden="true" />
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
                              : isSessionPaused
                                ? pauseState.badgeLabel || 'SESSION PAUSED'
                                : activeData.isLiveSession
                                  ? 'LIVE SIGNAL DETECTED'
                                  : 'NO LIVE SESSION'}
                </div>

                {sessionSubBadge && (
                  <div className="bc-chip inline-flex items-center gap-2 border border-white/10 bg-neutral-850 text-[11px] font-bold italic uppercase tracking-wider text-neutral-200 px-4 py-1.5">
                    {sessionSubBadge}
                  </div>
                )}

                {qualiPartLabel && (
                  <div className="bc-chip inline-flex items-center gap-1.5 border border-red-500/45 bg-red-600 text-[11px] font-black italic uppercase tracking-wider text-white px-4 py-1.5">
                    {qualiPartLabel}
                  </div>
                )}

                <div
                  aria-label="Sector time color legend"
                  className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold px-2.5 py-1 text-neutral-300 bg-[#08090b]/80 border border-white/10 rounded-xs"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0" aria-hidden="true" />
                    Overall Best
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-green-400 shrink-0" aria-hidden="true" />
                    Personal Best
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-yellow-400 shrink-0" aria-hidden="true" />
                    Completed
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Session feed mode"
                className="inline-flex flex-wrap items-center gap-1"
              >
                <button
                  type="button"
                  aria-pressed={sessionView === 'latest'}
                  onClick={() => setSessionView('latest')}
                  className={`bc-button min-h-11 sm:min-h-9 px-3.5 sm:px-4 text-[11px] font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    sessionView === 'latest'
                      ? 'bg-red-600 text-white active:bg-red-700'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white hover:bg-neutral-800 active:bg-neutral-700'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      data.isLiveSession
                        ? 'bg-emerald-300 motion-safe:animate-pulse'
                        : sessionView === 'latest'
                          ? 'bg-white/85'
                          : 'bg-neutral-500'
                    }`}
                    aria-hidden="true"
                  />
                  {isQualifyingSession
                    ? 'Live Quali'
                    : isPracticeSession
                      ? 'Live Practice'
                      : 'Live Race'}
                </button>
                <button
                  type="button"
                  aria-pressed={sessionView === 'previous'}
                  onClick={() => setSessionView('previous')}
                  className={`bc-button min-h-11 sm:min-h-9 px-3.5 sm:px-4 text-[11px] font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    sessionView === 'previous'
                      ? 'bg-red-600 text-white active:bg-red-700'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white hover:bg-neutral-800 active:bg-neutral-700'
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
                  className={`bc-button min-h-11 sm:min-h-9 px-3.5 sm:px-4 text-[11px] font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    sessionView === 'simulation'
                      ? 'bg-red-600 text-white active:bg-red-700'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white hover:bg-neutral-800 active:bg-neutral-700'
                  }`}
                >
                  <Zap size={12} aria-hidden="true" />
                  Live Sim
                </button>
              </div>

              <button
                type="button"
                aria-expanded={showTrackDeck}
                onClick={() => setShowTrackDeck((prev) => !prev)}
                data-testid="toggle-track-deck"
                className="bc-button inline-flex min-h-11 sm:min-h-9 shrink-0 whitespace-nowrap items-center gap-2 bg-neutral-850 px-3.5 sm:px-4 text-[11px] font-bold text-neutral-200 transition-colors hover:bg-neutral-800 active:bg-neutral-700 hover:text-white cursor-pointer"
              >
                <Compass size={14} className="text-neutral-300" aria-hidden="true" />
                {showTrackDeck ? 'Hide Track & Weather' : 'Show Track & Weather'}
              </button>

              <Link
                to={overlayHref}
                viewTransition
                onMouseEnter={() => preloadRouteChunk('/overlay/live')}
                onClick={() => applyNavigationDirection(location.pathname, '/overlay/live')}
                className="bc-button inline-flex min-h-11 sm:min-h-9 shrink-0 whitespace-nowrap items-center gap-2 bg-neutral-850 px-3.5 sm:px-4 text-[11px] font-bold text-neutral-200 transition-colors hover:bg-neutral-800 active:bg-neutral-700 hover:text-white cursor-pointer"
                title="Open the transparent stream overlay"
              >
                <MonitorPlay size={14} className="text-red-400" aria-hidden="true" /> Stream Overlay
              </Link>
            </div>
          </div>

          {!hasNoSessionData && (
            <div className="mt-5 grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="lt-stat lt-stat--red px-4 py-3 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold text-neutral-400">Session Clock</div>
                  <div className="mt-1 text-xl sm:text-2xl font-black tabular-nums telemetry-readout">
                    <SessionClockDisplay
                      clock={activeData.clock}
                      isFinished={isFinished}
                      isPaused={isSessionPaused}
                    />
                  </div>
                </div>
                <Clock size={16} className="text-red-500 shrink-0" aria-hidden="true" />
              </div>

              <div className="lt-stat lt-stat--neutral px-4 py-3 flex flex-col justify-between min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className="text-[11px] font-semibold text-neutral-400 whitespace-nowrap">
                    {isQualifyingSession ? 'Session Segment' : 'Race Distance'}
                  </span>
                  <span className="text-chalk font-black italic text-xs sm:text-sm tabular-nums telemetry-readout whitespace-nowrap">
                    {isQualifyingSession
                      ? `${qualiPartLabel || 'Qualifying'} · ${activeDriverCount} Active${koDriverCount > 0 ? ` · ${koDriverCount} KO` : ''}`
                      : `Lap ${activeData.lap ?? '-'} / ${activeData.total_laps ?? '-'}`}
                  </span>
                </div>
                <div className="lt-lapbar mt-2.5 h-2 w-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-none bg-red-600 transition-[width] duration-300"
                    style={{
                      width: `${isQualifyingSession ? qualiProgressPct : lapProgressPct}%`,
                    }}
                  />
                </div>
              </div>

              <div className="lt-stat lt-stat--purple px-4 py-3 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold text-neutral-400">Fastest Lap</div>
                  <div className="mt-1 text-sm sm:text-lg font-black italic tabular-nums text-purple-300 telemetry-readout whitespace-nowrap">
                    {fastestLapEntry ? `${fastestLapEntry.driver} · ${fastestLapEntry.lap}` : 'Awaiting lap'}
                  </div>
                </div>
                <Gauge size={16} className="text-purple-400 shrink-0" aria-hidden="true" />
              </div>

              <div
                data-testid="live-title-pulse"
                className="lt-stat lt-stat--amber px-4 py-3 flex items-center justify-between"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-neutral-400">Title Pulse</div>
                  <div className="mt-1 text-sm sm:text-lg font-black italic text-chalk telemetry-readout truncate">
                    {liveImpact.drivers[0]
                      ? `${liveImpact.drivers[0].code || liveImpact.drivers[0].name} · ${liveImpact.drivers[0].provisionalPoints} PTS${liveImpact.drivers[0].livePointsDelta > 0 ? ` (+${liveImpact.drivers[0].livePointsDelta})` : ''}`
                      : 'Standings synced'}
                  </div>
                </div>
                <Crown size={16} className="text-amber-400 shrink-0" aria-hidden="true" />
              </div>
            </div>
          )}
        </div>

        {/* DECK 2: COLLAPSIBLE TRACK RADAR, WEATHER STATION & RACE CONTROL COCKPIT */}
        {showTrackDeck && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-5 bc-card p-4 sm:p-5 relative overflow-hidden flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 w-full">
              <h3 className="lt-heading flex items-center gap-2">
                <Activity size={14} className="text-red-500" aria-hidden="true" />
                {(!previewCircuit || isViewingSimulation) && trackCircuit
                  ? `${trackCircuit.name.toUpperCase()} · TRACK MAP`
                  : 'TRACK MAP'}
              </h3>
              <div role="group" aria-label="Track map view options" className="flex flex-wrap items-center gap-1.5 ml-auto">
                {previewCircuit && !isViewingSimulation && (
                  <span className="bc-chip shrink-0 bg-neutral-800 px-3 py-1 text-[10px] font-bold italic tracking-wider text-neutral-200">
                    {nextEvent ? 'NEXT ROUND' : 'LAST ROUND'}
                  </span>
                )}
                <button
                  type="button"
                  aria-pressed={topDownView}
                  onClick={() => setTopDownView((prev) => !prev)}
                  className={`bc-button min-h-11 sm:min-h-8 px-3.5 text-[10px] font-bold transition cursor-pointer ${
                    topDownView
                      ? 'bg-emerald-500/25 text-emerald-200 active:bg-emerald-500/35'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white active:bg-neutral-700'
                  }`}
                  title="Toggle flat top-down view vs 3D perspective"
                >
                  {topDownView ? 'Top-Down' : '3D Tilt'}
                </button>
                <button
                  type="button"
                  aria-pressed={satelliteView}
                  onClick={() => setSatelliteView((prev) => !prev)}
                  className={`bc-button min-h-11 sm:min-h-8 px-3.5 text-[10px] font-bold transition cursor-pointer ${
                    satelliteView
                      ? 'bg-cyan-500/25 text-cyan-200 active:bg-cyan-500/35'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white active:bg-neutral-700'
                  }`}
                  title="Toggle aerial satellite imagery backdrop"
                >
                  Sat
                </button>
                <button
                  type="button"
                  aria-pressed={showMapCorners}
                  data-testid="toggle-map-corners"
                  onClick={() => setShowMapCorners((prev) => !prev)}
                  className={`bc-button min-h-11 sm:min-h-8 inline-flex items-center gap-1.5 px-3.5 text-[10px] font-bold transition cursor-pointer ${
                    showMapCorners
                      ? 'bg-red-600 text-white active:bg-red-700'
                      : 'bg-neutral-850 text-neutral-300 hover:text-white active:bg-neutral-700'
                  }`}
                  title={showMapCorners ? 'Hide corner numbers' : 'Show corner numbers'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      showMapCorners ? 'bg-red-400' : 'bg-neutral-500'
                    }`}
                    aria-hidden="true"
                  />
                  {showMapCorners ? 'Turns: ON' : 'Turns: OFF'}
                </button>
              </div>
            </div>

            <div className="lt-map relative w-full h-[260px] sm:h-[300px] border border-white/[0.07] flex items-center justify-center overflow-hidden">
              {trackCircuit ? (
                <Track3D
                  className="w-full h-full p-1"
                  tone={previewCircuit ? 'cyan' : 'red'}
                  flat={topDownView}
                  tilt={topDownView ? 0 : 12}
                >
                  <LiveCircuitMap
                    circuit={trackCircuit}
                    lines={
                      hideTrackMarkers
                        ? []
                        : activeData.circuit || isViewingSimulation
                          ? sortedLines
                          : []
                    }
                    preview={Boolean(previewCircuit) && !isViewingSimulation}
                    showCorners={showMapCorners}
                    satellite={satelliteView}
                    liveMotion={Boolean(
                      !isViewingSimulation &&
                        !isViewingPrevious &&
                        activeData.isLiveSession &&
                        activeData.session_state === 'live' &&
                        !isSessionPaused &&
                        !pauseState.allCarsInPit,
                    )}
                    trackStatus={activeData.trackStatus}
                    lap={activeData.lap}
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
                  <p className="truncate text-center text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-neutral-200">
                    {previewLabel}
                  </p>
                </div>
              )}
              {!previewCircuit && hideTrackMarkers && (
                <div
                  data-testid="pitwall-track-status-banner"
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/50 to-transparent px-3 pb-2.5 pt-7 text-center"
                >
                  <p
                    className={`truncate text-[10px] font-mono font-black uppercase tracking-[0.18em] ${
                      isSessionPaused ? 'text-amber-300' : 'text-neutral-200'
                    }`}
                  >
                    {isSessionPaused
                      ? pauseState.badgeLabel || 'SESSION PAUSED'
                      : 'ALL CARS IN PIT LANE · NO CARS ON TRACK'}
                  </p>
                  {isSessionPaused && pauseState.detailLabel && (
                    <p className="mt-0.5 truncate text-[9px] font-mono font-bold uppercase tracking-[0.14em] text-neutral-300">
                      {pauseState.detailLabel}
                    </p>
                  )}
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
              <div className="mt-2.5 flex w-full items-center justify-between text-[10px] font-mono font-semibold uppercase tracking-widest text-neutral-400">
                <span>{trackCircuit.location}</span>
                <span>{trackCircuit.country}</span>
              </div>
            )}
          </div>

          <div className="xl:col-span-4 flex flex-col gap-4">
            <div className="bc-card p-4 relative overflow-hidden">
              <div className="flex items-center justify-between gap-3">
                <h3 className="lt-heading flex items-center gap-2 shrink-0">
                  <Flag size={14} className="text-red-500" aria-hidden="true" /> Track Status
                </h3>
                <div
                  className={`lt-flag flex-1 py-3 px-5 font-black italic text-center tracking-wider border ${trackStatusClass}`}
                >
                  {isFinished
                    ? 'CHEQUERED FLAG (SESSION ENDED)'
                    : isNoSession
                      ? 'NO SESSION'
                      : isSessionPaused
                        ? pauseState.badgeLabel || 'SESSION PAUSED'
                        : normalizeTrackStatusLabel(activeData.trackStatus)}
                </div>
              </div>
            </div>

            <div className="bc-card p-4 sm:p-5 relative overflow-hidden flex-1 flex flex-col justify-between">
              <h3 className="lt-heading flex items-center gap-2 mb-3">
                <CloudRain size={14} className="text-neutral-300" aria-hidden="true" /> Weather &amp; Surface
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-white/[0.07] border border-white/[0.07] overflow-hidden my-auto">
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Air Temp</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-sm tabular-nums text-chalk telemetry-readout">
                    <Thermometer size={13} className="text-red-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.air}
                  </div>
                </div>
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Track Temp</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-sm tabular-nums text-chalk telemetry-readout">
                    <Thermometer size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.track}
                  </div>
                </div>
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Humidity</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-sm tabular-nums text-chalk telemetry-readout">
                    <Wind size={13} className="text-sky-400 shrink-0" aria-hidden="true" />
                    {activeData.weather.humidity}
                  </div>
                </div>
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Rainfall</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-sm tabular-nums telemetry-readout">
                    <CloudRain size={13} className="text-cyan-400 shrink-0" aria-hidden="true" />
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
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Wind</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-xs tabular-nums text-chalk telemetry-readout">
                    <Compass size={13} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {activeData.weather.wind_speed && activeData.weather.wind_speed !== '--'
                        ? `${activeData.weather.wind_speed}${
                            activeData.weather.wind_direction && activeData.weather.wind_direction !== '--'
                              ? ` · ${activeData.weather.wind_direction}`
                              : ''
                          }`
                        : '--'}
                    </span>
                  </div>
                </div>
                <div className="bg-[#0d1014] p-3">
                  <div className="text-[11px] text-neutral-500 mb-1 font-semibold">Pressure</div>
                  <div className="font-mono font-black flex items-center gap-1.5 text-xs tabular-nums text-chalk telemetry-readout">
                    <Gauge size={13} className="text-purple-400 shrink-0" aria-hidden="true" />
                    <span>{activeData.weather.pressure ?? '--'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="xl:col-span-3 bc-card p-4 sm:p-5 flex flex-col min-h-[260px] relative overflow-hidden">
            <h3 className="lt-heading flex items-center gap-2 mb-3">
              <Radio size={14} className="text-red-500" aria-hidden="true" /> Race Control Log
            </h3>
            <div className="flex-1 overflow-y-auto pr-1 text-xs max-h-[300px] border-t border-white/10 pt-1">
              {isUnavailable ? (
                <div className="text-neutral-400 font-semibold flex items-center justify-center h-full text-center px-4 leading-relaxed">
                  Live race control is unavailable: real-time messages require a paid data feed
                  that is not connected yet.
                </div>
              ) : activeData.messages.length > 0 ? (
                <div className="divide-y divide-white/[0.07]">
                  {activeData.messages.map((m, idx) => (
                    <div
                      key={`${m.time}-${idx}`}
                      className={`flex items-start gap-2.5 py-2 pl-2.5 pr-1.5 border-l-2 hover:bg-white/[0.02] transition-colors ${
                        m.type === 'pit' ? 'border-l-sky-400' : m.type === 'flag' ? 'border-l-amber-400' : 'border-l-white/15'
                      }`}
                    >
                      <span className="text-[10px] font-mono text-neutral-400 font-bold tabular-nums shrink-0 mt-0.5 telemetry-readout">
                        {formatRcTimestamp(m.time)}
                      </span>
                      <span
                        className={`font-bold leading-snug text-[11px] ${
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
                  ))}
                </div>
              ) : (
                <div className="text-neutral-400 font-semibold flex items-center justify-center h-full">
                  Monitoring race control channels...
                </div>
              )}
            </div>
          </div>
        </div>
        )}

        {/* DECK 3: FIA TIMING TOWER (8 COLS) + CHAMPIONSHIP LIVE IMPACT, STINT STRATEGY & TEAM RADIO (4 COLS) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Main Timing Table (Left 8 cols) */}
          <div className="xl:col-span-8 bc-card overflow-hidden flex flex-col relative min-w-0">
            {isViewingPrevious && (
              <div className="bg-[#0e1115] border-b border-white/10 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-300 flex flex-wrap items-center justify-between gap-3 z-20">
                <div className="flex items-center gap-2">
                  <Flag size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
                  <span>
                    VIEWING PREVIOUS RACE TELEMETRY:{' '}
                    <span className="text-white">{activeData.session_title}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSessionView('latest')}
                  className="bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 px-3.5 bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 border border-white/15 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors cursor-pointer"
                >
                  Return to Live feed
                </button>
              </div>
            )}

            {isViewingSimulation && (
              <div className="bg-[#0e1115] border-b border-white/10 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-300 flex flex-wrap items-center justify-between gap-3 z-20">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-white">
                    <span
                      className={`w-2 h-2 rounded-full bg-red-500 ${
                        simControls.isRunning ? 'motion-safe:animate-pulse' : ''
                      }`}
                      aria-hidden="true"
                    />
                    LIVE SIMULATION ENGINE
                  </span>
                  <span className="text-neutral-600 hidden sm:inline">|</span>
                  <span className="text-neutral-400 text-[11px] hidden md:inline tabular-nums">
                    Lap {activeData.lap}/{activeData.total_laps} · Interlagos
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={simControls.togglePlayPause}
                    className="bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-3.5 bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 text-[11px] font-bold uppercase border border-white/10 text-neutral-200 transition-colors cursor-pointer"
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
                    className={`bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-3.5 text-[11px] font-mono font-bold uppercase border transition-colors cursor-pointer ${
                      simControls.isSafetyCar
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200 active:bg-amber-500/35'
                        : 'bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 border-white/15 text-neutral-300'
                    }`}
                  >
                    <AlertTriangle size={11} aria-hidden="true" />
                    SC {simControls.isSafetyCar ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    aria-pressed={simControls.isRain}
                    onClick={simControls.toggleRain}
                    className={`bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-3.5 text-[11px] font-mono font-bold uppercase border transition-colors cursor-pointer ${
                      simControls.isRain
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 active:bg-cyan-500/35'
                        : 'bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 border-white/15 text-neutral-300'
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
                    className="bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-3.5 bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 text-[11px] font-bold uppercase border border-white/10 text-neutral-300 transition-colors tabular-nums cursor-pointer"
                  >
                    <Zap size={11} aria-hidden="true" />
                    {simControls.speed}x
                  </button>

                  <button
                    type="button"
                    onClick={simControls.reset}
                    className="bc-button inline-flex min-h-11 sm:min-h-8 items-center gap-1 px-3.5 bg-neutral-900 hover:bg-neutral-800 active:bg-neutral-700 text-[11px] font-bold uppercase border border-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                    title="Reset simulation"
                  >
                    <RotateCcw size={11} aria-hidden="true" />
                    Reset
                  </button>
                </div>
              </div>
            )}

            {/* TIMING TOWER SEARCH, QUICK FILTERS & DENSITY TOOLBAR */}
            {!hasNoSessionData && (
              <div className="bg-[#0e1115] border-b border-white/10 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-0 w-full sm:min-w-[200px] sm:flex-1 sm:max-w-xs">
                    <Search
                      size={13}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Filter drivers or teams"
                      placeholder="Search driver, code, or team..."
                      value={towerSearch}
                      onChange={(e) => setTowerSearch(e.target.value)}
                      className="w-full min-h-11 sm:min-h-9 bg-[#08090b] border border-white/10 py-2 pl-8 pr-16 text-xs text-white placeholder-neutral-500 focus:outline-hidden focus:border-red-500"
                    />
                    {towerSearch && (
                      <button
                        type="button"
                        onClick={() => setTowerSearch('')}
                        aria-label="Clear driver search"
                        className="absolute right-0 top-0 bottom-0 min-w-11 px-2.5 text-[10px] font-mono font-bold text-neutral-300 hover:text-white active:bg-white/[0.06] cursor-pointer"
                      >
                        CLEAR
                      </button>
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Timing tower quick filters"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {(
                      [
                        { id: 'all', label: `All (${sortedLines.length})` },
                        { id: 'top10', label: 'Top 10' },
                        { id: 'pit_out', label: `Pit / Out${pitOutCount > 0 ? ` (${pitOutCount})` : ''}` },
                        { id: 'contenders', label: 'Contenders' },
                      ] as const
                    ).map((f) => {
                      const active = towerFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setTowerFilter(f.id)}
                          className={`bc-button inline-flex min-h-11 sm:min-h-9 items-center px-3.5 sm:px-4 py-1.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-red-600 text-white border-red-500 active:bg-red-700'
                              : 'bg-neutral-850 text-neutral-300 border-transparent hover:text-white hover:bg-neutral-800 active:bg-neutral-700'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                    {selectedContenderCode && (
                      <button
                        type="button"
                        onClick={() => setSelectedContenderCode(null)}
                        className="bc-button inline-flex min-h-11 sm:min-h-9 items-center px-3.5 sm:px-4 py-1.5 text-[11px] font-bold border border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 active:bg-amber-500/35 transition-colors cursor-pointer"
                      >
                        Clear focus ({selectedContenderCode})
                      </button>
                    )}
                  </div>
                </div>

                {/* Density Switcher: Full Sectors (default) vs Focus */}
                <div className="flex items-center gap-2 shrink-0">
                  <SlidersHorizontal size={12} className="text-neutral-400" aria-hidden="true" />
                  <div
                    role="group"
                    aria-label="Timing table density"
                    className="inline-flex bg-neutral-900 border border-white/10 p-0.5 rounded-xs"
                  >
                    <button
                      type="button"
                      aria-pressed={towerDensity === 'focus'}
                      onClick={() => setTowerDensity('focus')}
                      className={`min-h-11 sm:min-h-8 px-3 sm:px-2.5 py-1 rounded-xs text-[10px] font-mono font-black uppercase tracking-wider transition-colors cursor-pointer ${
                        towerDensity === 'focus'
                          ? 'bg-neutral-100 text-neutral-950'
                          : 'text-neutral-400 hover:text-white active:bg-white/[0.06]'
                      }`}
                    >
                      Focus
                    </button>
                    <button
                      type="button"
                      aria-pressed={towerDensity === 'full'}
                      onClick={() => setTowerDensity('full')}
                      className={`min-h-11 sm:min-h-8 px-3 sm:px-2.5 py-1 rounded-xs text-[10px] font-mono font-black uppercase tracking-wider transition-colors cursor-pointer ${
                        towerDensity === 'full'
                          ? 'bg-neutral-100 text-neutral-950'
                          : 'text-neutral-400 hover:text-white active:bg-white/[0.06]'
                      }`}
                    >
                      Full Sectors
                    </button>
                  </div>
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
                    <div className="w-14 h-14 rounded-xs bg-neutral-900 border border-white/10 flex items-center justify-center mb-5">
                      <Radio size={24} className="text-amber-400" aria-hidden="true" />
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tight text-amber-300">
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
                  /* SIMPLIFIED OFFLINE / IDLE CENTERPIECE */
                  <div className="flex flex-col items-center justify-center text-center py-10 px-6">
                    <div className="w-12 h-12 rounded-xs bg-neutral-900 border border-white/10 flex items-center justify-center mb-4">
                      <Radio size={20} className="text-red-500" aria-hidden="true" />
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tight text-chalk">
                      No Live Session Data
                    </h2>
                    <p className="text-xs text-neutral-400 mt-2 max-w-md leading-relaxed">
                      Timing appears here only while an F1 session is running. This feed reports
                      real data only and never simulates telemetry.
                    </p>

                    {targetCountdownDate && (
                      <div className="mt-6 flex flex-col items-center w-full max-w-lg">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xs bg-neutral-900 border border-white/10 text-[11px] font-mono uppercase font-bold tracking-widest text-neutral-300 mb-3.5">
                          <span
                            className={`w-2 h-2 rounded-full bg-red-500 ${
                              heroPhase === 'live' ? 'motion-safe:animate-pulse' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span>
                            NEXT UP: <span className="text-white font-black">{heroRaceName}</span>
                          </span>
                          {heroSessionName && (
                            <span className="text-neutral-400 border-l border-white/15 pl-2">
                              {heroSessionName}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col items-center w-full sm:w-auto">
                          <HeroCountdown targetDate={targetCountdownDate} phase={heroPhase} />
                        </div>

                        <div className="mt-3 flex items-center gap-1.5 text-[11px] font-mono text-neutral-400 font-bold tracking-widest uppercase">
                          <Clock size={12} aria-hidden="true" />
                          <span>Lights Out Countdown</span>
                        </div>
                      </div>
                    )}

                    {activePreviousSession && activePreviousSession.session_title && (
                      <button
                        type="button"
                        onClick={() => setSessionView('previous')}
                        className="bc-card mt-5 w-full max-w-lg border-l-2 border-amber-400 p-4 text-left cursor-pointer hover:border-amber-400/60 hover:bg-neutral-900 transition-colors group"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400 font-black">
                            Last Completed Session
                          </span>
                          <span className="text-[10px] font-mono uppercase font-bold text-amber-300 group-hover:text-amber-200">
                            Open Replay &rarr;
                          </span>
                        </div>
                        <div className="text-sm font-black text-chalk uppercase tracking-tight">
                          {activePreviousSession.session_title}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400 mt-1">
                          {activePreviousSession.circuit?.name}
                          {activePreviousSession.lap && activePreviousSession.total_laps
                            ? ` · ${activePreviousSession.lap}/${activePreviousSession.total_laps} laps`
                            : ''}
                          {activePreviousSession.leader
                            ? ` · Winner: ${activePreviousSession.leader}`
                            : ''}
                        </div>
                      </button>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSessionView('simulation')}
                        className="bc-button inline-flex min-h-11 items-center gap-2 border border-red-500/45 bg-red-600/15 px-4 py-2 text-[11px] font-mono font-black uppercase tracking-wider text-red-200 hover:bg-red-600/25 active:bg-red-600/35 hover:text-white transition-colors cursor-pointer"
                      >
                        <Zap size={13} className="text-red-400" aria-hidden="true" />
                        Start Live Sim Demo
                      </button>
                      <Link
                        to="/races"
                        viewTransition
                        onMouseEnter={() => preloadRouteChunk('/races')}
                        onClick={() => applyNavigationDirection(location.pathname, '/races')}
                        className="bc-button inline-flex min-h-11 items-center gap-2 border border-white/10 bg-neutral-900 px-4 py-2 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:border-white/25 active:bg-neutral-800 hover:text-white transition-colors"
                      >
                        <Flag size={13} className="text-neutral-400" aria-hidden="true" />
                        View Race Archive
                      </Link>
                      <Link
                        to="/simulator"
                        viewTransition
                        onMouseEnter={() => preloadRouteChunk('/simulator')}
                        onClick={() => applyNavigationDirection(location.pathname, '/simulator')}
                        className="bc-button inline-flex min-h-11 items-center gap-2 border border-white/10 bg-neutral-900 px-4 py-2 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:border-white/25 active:bg-neutral-800 hover:text-white transition-colors"
                      >
                        <Activity size={13} className="text-neutral-400" aria-hidden="true" />
                        Open Simulator
                      </Link>
                    </div>
                  </div>
                )
              ) : (
                <table
                  className={`w-full text-[13px] tracking-tight whitespace-nowrap ${
                    isFocusDensity ? 'min-w-[620px]' : 'min-w-[880px]'
                  }`}
                >
                  <thead className="lt-thead bg-[#0e1115] text-neutral-400 text-[11px] uppercase tracking-wider font-black italic text-left sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 w-14 text-center border-r border-white/5 sticky left-0 bg-[#0e1115] z-20">
                        POS
                      </th>
                      <th className="p-2.5 min-w-[156px] sm:min-w-[215px] border-r border-white/5 md:sticky md:left-14 bg-[#0e1115] md:z-20">
                        DRIVER
                      </th>
                      <th className="p-2.5 w-24 border-r border-white/5">TYRE</th>
                      <th className="p-2.5 w-20 text-right border-r border-white/5">GAP</th>
                      <th className="p-2.5 w-20 text-right border-r border-white/5">INT</th>
                      <th className="p-2.5 w-24 text-right border-r border-white/5">BEST LAP</th>
                      <th className="p-2.5 w-24 text-right border-r border-white/5">LAST LAP</th>
                      {!isFocusDensity && (
                        <>
                          <th className="p-2.5 w-20 text-center border-r border-white/5">S1</th>
                          <th className="p-2.5 w-20 text-center border-r border-white/5">S2</th>
                          <th className="p-2.5 w-20 text-center border-r border-white/5">S3</th>
                          <th className="p-2.5 w-16 text-right border-r border-white/5" title="Speed Trap (km/h)">
                            ST
                          </th>
                        </>
                      )}
                      <th className="p-2.5 w-12 text-center">PITS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {connectionStatus === 'connecting' && !isViewingSimulation && !isViewingPrevious ? (
                      Array.from({ length: 20 }).map((_, i) => (
                        <tr key={`skel-${i}`} className="motion-safe:animate-pulse h-[38px]">
                          {Array.from({ length: visibleColCount }).map((__, colIdx) => (
                            <td key={colIdx} className="p-2 border-r border-white/5 last:border-r-0">
                              <div className="h-3.5 bg-neutral-850 rounded-xs w-12 mx-auto" />
                            </td>
                          ))}
                        </tr>
                      ))
                    ) : filteredLines.length > 0 ? (
                      filteredLines.map((row) => {
                        const code = (row.driver || '').toUpperCase();
                        return (
                          <TimingRow
                            key={row.driver}
                            row={row}
                            density={towerDensity}
                            isContender={liveImpact.contenderCodes.has(code)}
                            livePointsDelta={liveImpact.livePointsByDriverCode.get(code) ?? 0}
                            isTimedSession={isTimedSession}
                            stewardStatus={stewardStatuses.get(code)}
                          />
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={visibleColCount} className="p-0">
                          <EmptyState
                            icon={Search}
                            title="No matching cars in timing tower"
                            description="Clear the search filter or switch quick filters to view the full grid."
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

            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-neutral-950 px-4 py-2.5 text-[10px] font-mono font-bold uppercase tracking-widest text-neutral-400">
              <span className="flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeData.isLiveSession
                      ? 'bg-emerald-400 motion-safe:animate-pulse'
                      : 'bg-neutral-600'
                  }`}
                  aria-hidden="true"
                />
                {activeData.session_title || (isNoSession ? 'No session' : 'Session feed')}
              </span>
              <span className="tabular-nums">
                {activeData.lap == null && qualiPartLabel
                  ? qualiPartLabel
                  : `Lap ${activeData.lap ?? '-'}/${activeData.total_laps ?? '-'}`}
              </span>
              <span className="tabular-nums">
                {sortedLines.length > 0
                  ? `${filteredLines.length} / ${sortedLines.length} cars shown`
                  : 'Awaiting cars'}
              </span>
            </div>
          </div>

          {/* Right 4 Columns: Live World Championship Impact + Pirelli Stint Strategy + Team Radio */}
          <div className="xl:col-span-4 flex flex-col gap-5">
            {!hasNoSessionData && (
              <LiveChampionshipImpact
                impact={liveImpact}
                hasBaselineStandings={baselineDrivers.length > 0}
                mode={activeModeForImpact}
                selectedDriverCode={selectedContenderCode}
                onSelectDriver={(driverCode) =>
                  setSelectedContenderCode((prev) =>
                    prev === driverCode ? null : driverCode,
                  )
                }
              />
            )}

            <TyreStrategy timingData={sortedLines} />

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
    </div>
  );
};

interface TimingRowProps {
  row: LiveTimingLine;
  density: TowerDensity;
  isContender: boolean;
  livePointsDelta: number;
  isTimedSession?: boolean;
  stewardStatus?: DriverStewardStatus;
}

const areStewardStatusesEqual = (
  a?: DriverStewardStatus,
  b?: DriverStewardStatus,
): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.penaltySeconds === b.penaltySeconds &&
    a.underInvestigation === b.underInvestigation &&
    a.noted === b.noted &&
    a.blackWhiteFlag === b.blackWhiteFlag &&
    a.details.length === b.details.length &&
    a.otherPenalties.join(',') === b.otherPenalties.join(',')
  );
};

const areTimingRowsEqual = (prevProps: TimingRowProps, nextProps: TimingRowProps): boolean => {
  if (
    prevProps.density !== nextProps.density ||
    prevProps.isContender !== nextProps.isContender ||
    prevProps.livePointsDelta !== nextProps.livePointsDelta ||
    prevProps.isTimedSession !== nextProps.isTimedSession ||
    !areStewardStatusesEqual(prevProps.stewardStatus, nextProps.stewardStatus)
  ) {
    return false;
  }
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
    p.retired === n.retired &&
    p.knocked_out === n.knocked_out &&
    p.cutoff === n.cutoff
  );
};

const TimingRow = memo<TimingRowProps>(({ row, density, isContender, livePointsDelta, isTimedSession = false, stewardStatus }) => {
  const teamColor = row.team_color || getDriverColor(row.driver, row.team);
  const lastLapText = row.lastLap || row.last_lap || '-';
  const bestLapText = row.best_lap || '-';
  const s1Text = row.sector1 || row.s1 || '-';
  const s2Text = row.sector2 || row.s2 || '-';
  const s3Text = row.sector3 || row.s3 || '-';
  const tyreCode = row.tyre || row.tyre_compound || '?';
  const posDelta = typeof row.pos_change === 'number' ? row.pos_change : null;
  const posNum = parseInt(String(row.position), 10);
  const penaltyLabel = formatPenaltyLabel(stewardStatus);
  const stewardTooltip = formatStewardTooltip(stewardStatus);

  const parsedInt = row.interval ? parseFloat(row.interval.replace('+', '')) : NaN;
  const isInOvertakeRange = Boolean(!Number.isNaN(parsedInt) && parsedInt > 0 && parsedInt < 1.0);
  const isOut = isLineOut(row);
  const isKnockedOut = Boolean(row.knocked_out || row.status === 'KO');
  const isPitOut = row.status === 'PIT OUT';
  const isInCutoff = Boolean(row.cutoff && !isKnockedOut && !isOut);

  const posBadgeClass = isInCutoff
    ? 'bg-red-600 text-white'
    : posNum === 1
      ? 'bg-[#f2c94c] text-neutral-950'
      : posNum === 2
        ? 'bg-[#d7dce2] text-neutral-950'
        : posNum === 3
          ? 'bg-[#c98a4b] text-neutral-950'
          : 'bg-neutral-850 text-chalk';

  return (
    <tr
      className={`hover:bg-neutral-900 transition-colors group relative ${
        isOut ? 'opacity-55' : isKnockedOut ? 'opacity-60' : ''
      }`}
    >
      <td className="p-2.5 text-center font-mono font-black text-chalk border-r border-white/5 sticky left-0 bg-neutral-950 group-hover:bg-neutral-900 z-10 tabular-nums telemetry-readout">
        <div className="inline-flex items-center justify-center gap-1">
          <span
            className={`lt-pos inline-flex items-center justify-center min-w-8 h-6 px-2 text-xs font-black italic ${posBadgeClass}`}
            title={isInCutoff ? 'In Elimination Zone' : undefined}
          >
            {row.position}
          </span>
          {posDelta !== null && posDelta !== 0 && (
            <span
              className={`inline-flex items-center text-[10px] font-mono font-bold ${
                posDelta > 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
              title={posDelta > 0 ? `Gained ${posDelta}` : `Lost ${Math.abs(posDelta)}`}
            >
              {posDelta > 0 ? <ArrowUp size={9} aria-hidden="true" /> : <ArrowDown size={9} aria-hidden="true" />}
              {Math.abs(posDelta)}
            </span>
          )}
        </div>
      </td>

      <td className="p-2.5 font-black text-chalk text-[13px] border-r border-white/5 md:sticky md:left-14 bg-neutral-950 group-hover:bg-neutral-900 md:z-10">
        <div className="flex items-center gap-2">
          <span
            className="w-1.5 h-7 -skew-x-12 shrink-0"
            style={{ backgroundColor: teamColor }}
            aria-hidden="true"
          />
          <DriverHead code={row.driver} color={teamColor} />
          {row.racing_number && (
            <span className="text-[11px] font-mono font-bold text-neutral-400 tabular-nums w-5 shrink-0">
              #{row.racing_number}
            </span>
          )}
          <div className="min-w-0 flex flex-col leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-black italic text-[15px] tracking-tight text-white">{row.driver}</span>
              {isContender && (
                <span
                  title="Championship Title Contender"
                  className="inline-flex items-center text-amber-400"
                >
                  <Crown size={10} aria-hidden="true" />
                </span>
              )}
              {row.team && row.team !== 'Unknown' && (
                <span className="hidden sm:inline text-[10px] font-mono font-semibold text-neutral-400 uppercase truncate max-w-[96px]">
                  {row.team}
                </span>
              )}
            </div>
          </div>

          <div className="ml-auto flex items-center gap-1 shrink-0">
            {penaltyLabel && (
              <span
                data-testid={`steward-penalty-${row.driver}`}
                title={stewardTooltip}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-600/25 text-red-200 border border-red-500/60 text-[9.5px] font-mono font-black rounded-xs tabular-nums uppercase tracking-wider"
              >
                <AlertTriangle size={9} aria-hidden="true" />
                {penaltyLabel}
              </span>
            )}
            {stewardStatus?.underInvestigation && (
              <span
                data-testid={`steward-inv-${row.driver}`}
                title={stewardTooltip}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/20 text-amber-200 border border-amber-400/55 text-[9.5px] font-mono font-black rounded-xs uppercase tracking-wider"
              >
                <AlertTriangle size={9} aria-hidden="true" />
                INV
              </span>
            )}
            {!stewardStatus?.underInvestigation && stewardStatus?.noted && (
              <span
                data-testid={`steward-noted-${row.driver}`}
                title={stewardTooltip}
                className="px-1.5 py-0.5 bg-amber-500/10 text-amber-200/90 border border-amber-400/35 text-[9.5px] font-mono font-bold rounded-xs uppercase tracking-wider"
              >
                NOTED
              </span>
            )}
            {!stewardStatus?.underInvestigation &&
              !stewardStatus?.noted &&
              stewardStatus?.blackWhiteFlag &&
              !penaltyLabel && (
                <span
                  title={stewardTooltip}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white/10 text-white/90 border border-white/35 text-[9.5px] font-mono font-bold rounded-xs uppercase tracking-wider"
                >
                  <Flag size={9} aria-hidden="true" />
                  B/W
                </span>
              )}
            {livePointsDelta > 0 && !isOut && (
              <span
                title={`Live session points: +${livePointsDelta}`}
                className="px-1.5 py-0.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-mono font-black rounded-xs tabular-nums"
              >
                +{livePointsDelta}
              </span>
            )}
            {row.status === 'PIT' && !isOut && !isKnockedOut && (
              <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9.5px] font-mono rounded-xs uppercase tracking-wider">
                IN PIT
              </span>
            )}
            {isPitOut && !isOut && !isKnockedOut && (
              <span className="px-1.5 py-0.5 bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[9.5px] font-mono rounded-xs uppercase tracking-wider">
                OUT LAP
              </span>
            )}
            {isKnockedOut && !isOut && (
              <span className="px-1.5 py-0.5 bg-neutral-800 text-neutral-300 border border-white/15 text-[9.5px] font-mono rounded-xs uppercase tracking-wider">
                KO
              </span>
            )}
            {isOut && (
              <span className="px-1.5 py-0.5 bg-red-600/20 text-red-300 border border-red-500/30 text-[9.5px] font-mono rounded-xs uppercase tracking-wider">
                OUT
              </span>
            )}
            {!isTimedSession &&
              row.status !== 'PIT' &&
              !isPitOut &&
              !isOut &&
              !isKnockedOut &&
              (isInOvertakeRange || row.telemetry?.drs) && (
                <span
                  className="px-1.5 py-0.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9.5px] font-mono rounded-xs uppercase tracking-wider"
                  title="Within 1.0s Overtake Mode Window"
                >
                  OT
                </span>
              )}
          </div>
        </div>
      </td>

      <td className="p-2.5 border-r border-white/5">
        {tyreCode === '-' ? (
          <span className="text-neutral-500 font-mono text-xs">-</span>
        ) : (
          <TyreIcon compound={tyreCode} age={row.tyre_age} isNew={row.tyre_new} />
        )}
      </td>

      <td className="p-2.5 text-right text-neutral-200 font-mono font-bold border-r border-white/5 tabular-nums telemetry-readout">
        {row.gap === 'LEADER' ? (
          <span className="bc-chip bg-red-600 px-3 py-0.5 text-[10px] font-black italic tracking-wider text-white">
            LEADER
          </span>
        ) : row.gap === 'DNF' || row.gap === 'DNS' || row.gap === 'OUT' ? (
          <span className="rounded-xs bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-neutral-400">
            {row.gap}
          </span>
        ) : (
          row.gap
        )}
      </td>

      <td
        className={`p-2.5 text-right font-mono font-bold border-r border-white/5 tabular-nums telemetry-readout ${
          row.catching || isInOvertakeRange ? 'text-emerald-300' : 'text-neutral-300'
        }`}
      >
        {row.interval}
      </td>

      <td className="p-2.5 text-right border-r border-white/5 tabular-nums font-mono telemetry-readout">
        <SectorTime time={bestLapText} color={row.best_lap_color || 'neutral'} />
      </td>

      <td className="p-2.5 text-right border-r border-white/5 tabular-nums font-mono telemetry-readout">
        <SectorTime time={lastLapText} color={row.lap_color || 'neutral'} />
      </td>

      {density === 'full' && (
        <>
          <td className="p-2 text-center border-r border-white/5 font-mono telemetry-readout">
            <SectorCell time={s1Text} color={row.s1_color || 'neutral'} segments={s1Text === '-' ? [] : row.s1_segments} />
          </td>
          <td className="p-2 text-center border-r border-white/5 font-mono telemetry-readout">
            <SectorCell time={s2Text} color={row.s2_color || 'neutral'} segments={s2Text === '-' ? [] : row.s2_segments} />
          </td>
          <td className="p-2 text-center border-r border-white/5 font-mono telemetry-readout">
            <SectorCell time={s3Text} color={row.s3_color || 'neutral'} segments={s3Text === '-' ? [] : row.s3_segments} />
          </td>

          <td className="p-2.5 text-right text-neutral-200 font-mono font-bold border-r border-white/5 tabular-nums telemetry-readout">
            {row.speed_trap ?? row.telemetry?.speed ?? '-'}
          </td>
        </>
      )}

      <td className="p-2.5 text-center text-neutral-300 font-mono font-bold tabular-nums telemetry-readout">
        {row.pits}
      </td>
    </tr>
  );
}, areTimingRowsEqual);
TimingRow.displayName = 'TimingRow';

/** Small driver headshot on a team-colour wash; hides itself if the asset is missing. */
const DriverHead: React.FC<{ code: string; color: string }> = ({ code, color }) => {
  const [failed, setFailed] = useState(false);
  const src = getDriverPortraitUrl(code, 'headshot');
  if (!src || failed) return null;
  return (
    <span
      className="block h-6 w-6 sm:h-7 sm:w-7 shrink-0 overflow-hidden"
      style={{ background: `linear-gradient(180deg, ${color}66, ${color}1a)` }}
      aria-hidden="true"
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        width={28}
        height={28}
        className="h-full w-full object-cover object-top"
        onError={() => setFailed(true)}
      />
    </span>
  );
};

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
