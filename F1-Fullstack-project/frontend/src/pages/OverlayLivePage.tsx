import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  CloudRain,
  Copy,
  Flag,
  MonitorPlay,
  Radio,
  Thermometer,
  Wind,
} from 'lucide-react';
import { useLiveTimingFeed } from '../hooks/useLiveTimingFeed';
import { fetchDashboardData } from '../services/api';
import { resolveNextRaceFromSources } from '../utils/nextRace';
import { getCircuitGeometry } from '../data/circuitPaths';
import { buildPreviewCircuit } from '../utils/liveCircuit';
import { getDriverColor } from '../data/teamData';
import { getTyreVisualSpec } from '../utils/tyreCompound';
import {
  extractDriverStewardStatuses,
  formatPenaltyLabel,
  formatStewardTooltip,
  type DriverStewardStatus,
} from '../utils/stewardsStatus';
import { LiveCircuitMap } from '../components/ui/LiveCircuitMap';
import { Track3D } from '../components/ui/Track3D';
import type { LiveTimingLine } from '../types/f1';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  computeExtrapolatedClock,
  resolveLiveSessionPauseState,
} from '../utils/liveSessionState';
import {
  classifyRaceControlBadge,
  parseTrackFlagPreviewParam,
  resolveTrackFlagState,
  trackFlagKindToStatusString,
  type TrackFlagKind,
} from '../utils/trackFlagStatus';

interface PreviewFlagOption {
  id: 'live' | 'yellow' | 'double_yellow' | 'vsc' | 'sc' | 'red';
  label: string;
  value: TrackFlagKind | null;
  activeClass: string;
  title: string;
}

const PREVIEW_FLAG_OPTIONS: readonly PreviewFlagOption[] = [
  {
    id: 'live',
    label: 'Live',
    value: null,
    activeClass: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
    title: 'Use live track flag status from feed',
  },
  {
    id: 'yellow',
    label: 'YEL',
    value: 'yellow',
    activeClass: 'border-yellow-300 bg-yellow-400 text-neutral-950',
    title: 'Preview Yellow Flag broadcast graphics',
  },
  {
    id: 'double_yellow',
    label: 'DBL',
    value: 'double_yellow',
    activeClass: 'border-yellow-200 bg-yellow-400 text-neutral-950',
    title: 'Preview Double Yellow broadcast graphics',
  },
  {
    id: 'vsc',
    label: 'VSC',
    value: 'vsc',
    activeClass: 'border-amber-300 bg-amber-400 text-neutral-950',
    title: 'Preview Virtual Safety Car broadcast graphics',
  },
  {
    id: 'sc',
    label: 'SC',
    value: 'sc',
    activeClass: 'border-orange-300 bg-amber-500 text-neutral-950',
    title: 'Preview Safety Car broadcast graphics',
  },
  {
    id: 'red',
    label: 'RED',
    value: 'red',
    activeClass: 'border-red-400 bg-red-600 text-white',
    title: 'Preview Red Flag broadcast graphics',
  },
];

function sortLines(lines: LiveTimingLine[]): LiveTimingLine[] {
  return [...lines].sort((a, b) => {
    const posA = parseInt(String(a.position), 10);
    const posB = parseInt(String(b.position), 10);
    if (Number.isNaN(posA) && Number.isNaN(posB)) return 0;
    if (Number.isNaN(posA)) return 1;
    if (Number.isNaN(posB)) return -1;
    return posA - posB;
  });
}

function WeatherCell({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-[0.55vh] px-[1vh] py-[0.5vh]">
      <span className="text-neutral-400" aria-hidden="true">
        {icon}
      </span>
      <span className="text-[0.85vh] font-bold uppercase tracking-[0.14em] text-neutral-400">
        {label}
      </span>
      <span className="text-[1.15vh] font-bold tabular-nums text-neutral-200">{value}</span>
    </div>
  );
}

function DriverRow({
  row,
  leader,
  stewardStatus,
}: {
  row: LiveTimingLine;
  leader: boolean;
  stewardStatus?: DriverStewardStatus;
}) {
  const teamColor = row.team_color || getDriverColor(row.driver, row.team);
  const spec = getTyreVisualSpec(row.tyre || row.tyre_compound);
  const lastLapVal = row.lastLap || row.last_lap || '';
  const statusUpper = String(row.status || '').trim().toUpperCase();
  const isPit = statusUpper === 'PIT';
  const isOutLap = statusUpper === 'PIT OUT';
  const isKnockedOut = row.knocked_out === true;
  const isOut =
    row.retired === true ||
    statusUpper === 'OUT' ||
    ['OUT', 'RET', 'STOP', 'DNF'].includes((row.gap || '').toUpperCase()) ||
    ['OUT', 'RET', 'STOP', 'DNF'].includes(lastLapVal.toUpperCase());
  const position = parseInt(String(row.position), 10);
  const isPodium = !leader && !Number.isNaN(position) && position <= 3;
  const penaltyLabel = formatPenaltyLabel(stewardStatus);
  const stewardTooltip = formatStewardTooltip(stewardStatus);

  return (
    <div
      className={`grid min-h-0 flex-1 max-h-[3.6vh] grid-cols-[2.7vh_minmax(0,1fr)_auto] items-center gap-[0.85vh] px-[1.1vh] ${
        row.cutoff ? 'border-b-2 border-b-red-500/80' : 'border-b border-white/[0.07]'
      } ${
        leader
          ? 'bg-white/[0.065]'
          : isPodium
            ? 'bg-white/[0.025]'
            : ''
      } ${isOut || isKnockedOut ? 'opacity-60' : ''}`}
      style={{ minHeight: '2.9vh' }}
    >
      <span
        className={`flex h-[2.1vh] w-[2.45vh] items-center justify-center rounded-xs text-[1.28vh] font-black tabular-nums ${
          leader
            ? 'bg-red-600 text-white'
            : isPodium
              ? 'bg-white/[0.08] text-[#eef0f2]'
              : 'text-neutral-400'
        }`}
      >
        {row.position}
      </span>

      <div className="flex min-w-0 items-center gap-[0.75vh]">
        <span
          className="h-[1.95vh] w-[0.32vh] shrink-0 rounded-[1px]"
          style={{ background: teamColor }}
          aria-hidden="true"
        />
        <span
          className={`shrink-0 text-[1.48vh] font-black tracking-[0.04em] ${
            leader || isPodium ? 'text-white' : 'text-[#eef0f2]'
          }`}
        >
          {row.driver}
        </span>
        <span className="truncate text-[0.92vh] font-semibold uppercase tracking-[0.08em] text-neutral-400">
          {row.team}
        </span>
        {penaltyLabel && (
          <span
            data-testid={`steward-penalty-${row.driver}`}
            title={stewardTooltip}
            className="inline-flex shrink-0 items-center gap-[0.3vh] rounded-xs border border-red-500/60 bg-red-600/25 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.1em] text-red-200 tabular-nums"
          >
            <AlertTriangle size={10} aria-hidden="true" />
            {penaltyLabel}
          </span>
        )}
        {stewardStatus?.underInvestigation && (
          <span
            data-testid={`steward-inv-${row.driver}`}
            title={stewardTooltip}
            className="inline-flex shrink-0 items-center gap-[0.3vh] rounded-xs border border-amber-400/55 bg-amber-500/20 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.12em] text-amber-200"
          >
            <AlertTriangle size={10} aria-hidden="true" />
            INV
          </span>
        )}
        {!stewardStatus?.underInvestigation && stewardStatus?.noted && (
          <span
            data-testid={`steward-noted-${row.driver}`}
            title={stewardTooltip}
            className="shrink-0 rounded-xs border border-amber-400/35 bg-amber-500/10 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.12em] text-amber-200/90"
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
              className="inline-flex shrink-0 items-center gap-[0.25vh] rounded-xs border border-white/35 bg-white/10 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.1em] text-white/90"
            >
              <Flag size={9} aria-hidden="true" />
              B/W
            </span>
          )}
        {isPit && (
          <span className="shrink-0 rounded-xs border border-red-400/45 bg-red-600/20 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.14em] text-red-300">
            Pit
          </span>
        )}
        {isOutLap && (
          <span className="shrink-0 rounded-xs border border-amber-400/45 bg-amber-500/20 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.14em] text-amber-200">
            OUT LAP
          </span>
        )}
        {isKnockedOut && (
          <span className="shrink-0 rounded-xs border border-rose-400/45 bg-rose-600/25 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.14em] text-rose-200">
            KO
          </span>
        )}
        {isOut && (
          <span className="shrink-0 rounded-xs border border-white/20 bg-white/10 px-[0.45vh] py-[0.08vh] text-[0.82vh] font-black uppercase tracking-[0.14em] text-neutral-300">
            Out
          </span>
        )}
      </div>

      <div className="flex items-center justify-end gap-[0.95vh]">
        <span
          className="flex h-[1.95vh] w-[1.95vh] shrink-0 items-center justify-center rounded-full text-[1vh] font-black"
          style={{ background: spec.hexBg, color: spec.hexText }}
          title={`${spec.label} · ${row.tyre_age ?? 0} laps`}
        >
          {spec.code}
        </span>
        <span
          className={`w-[6.4vh] text-right text-[1.32vh] font-black tabular-nums ${
            leader
              ? 'text-white'
              : isPodium
                ? 'text-[#eef0f2]'
                : 'text-neutral-200'
          }`}
        >
          {row.gap || '-'}
        </span>
      </div>
    </div>
  );
}

function parseBoolParam(value: string | null, fallback: boolean): boolean {
  if (value === null) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === '0' || normalized === 'false' || normalized === 'off') return false;
  if (normalized === '1' || normalized === 'true' || normalized === 'on') return true;
  return fallback;
}

const OverlayLivePage: React.FC = () => {
  useDocumentTitle('Stream Overlay · Live Timing');
  const [searchParams, setSearchParams] = useSearchParams();
  const previewBackground = searchParams.get('preview') === '1';
  const { data, connectionStatus, gaveUp } = useLiveTimingFeed();
  const [controlsVisible, setControlsVisible] = useState(previewBackground);
  const [copied, setCopied] = useState(false);
  const [satelliteView, setSatelliteView] = useState(() => parseBoolParam(searchParams.get('sat'), false));

  const urlPreviewFlag: TrackFlagKind | null = previewBackground
    ? parseTrackFlagPreviewParam(searchParams.get('flag'))
    : null;
  const [previewFlagState, setPreviewFlagState] = useState<TrackFlagKind | null>(
    () => urlPreviewFlag,
  );
  const pendingPreviewFlagRef = useRef<TrackFlagKind | null | undefined>(undefined);
  const lastUrlPreviewFlagRef = useRef<TrackFlagKind | null>(urlPreviewFlag);

  useEffect(() => {
    if (!previewBackground) {
      pendingPreviewFlagRef.current = undefined;
      lastUrlPreviewFlagRef.current = null;
      setPreviewFlagState(null);
      return;
    }
    if (urlPreviewFlag === lastUrlPreviewFlagRef.current) return;
    lastUrlPreviewFlagRef.current = urlPreviewFlag;
    if (pendingPreviewFlagRef.current !== undefined) {
      if (urlPreviewFlag === pendingPreviewFlagRef.current) {
        pendingPreviewFlagRef.current = undefined;
      }
      return;
    }
    setPreviewFlagState(urlPreviewFlag);
  }, [previewBackground, urlPreviewFlag]);

  const previewFlag: TrackFlagKind | null = previewBackground ? previewFlagState : null;

  const selectPreviewFlag = (nextFlag: TrackFlagKind | null) => {
    if (!previewBackground) return;
    pendingPreviewFlagRef.current =
      nextFlag === lastUrlPreviewFlagRef.current ? undefined : nextFlag;
    setPreviewFlagState(nextFlag);
    setControlsVisible(true);
    setSearchParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev);
        if (nextFlag) {
          nextParams.set('flag', nextFlag);
        } else {
          nextParams.delete('flag');
        }
        return nextParams;
      },
      { replace: true },
    );
  };

  const toggleSatellite = () => {
    const next = !satelliteView;
    setSatelliteView(next);
    setSearchParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev);
        if (next) {
          nextParams.set('sat', '1');
        } else {
          nextParams.delete('sat');
        }
        return nextParams;
      },
      { replace: true },
    );
  };

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const { data: dashboardData } = useQuery({
    queryKey: ['dashboard', currentYear],
    queryFn: () => fetchDashboardData(currentYear),
    staleTime: 5 * 60 * 1000,
  });

  const nextEvent = useMemo(
    () =>
      resolveNextRaceFromSources(
        dashboardData?.race_analytics,
        dashboardData?.next_race_event,
      ),
    [dashboardData],
  );

  const previewCircuit = useMemo(() => {
    if (data.circuit || !nextEvent) return null;
    const geom = getCircuitGeometry({
      round: nextEvent.round,
      name: nextEvent.name,
      location: nextEvent.location,
    });
    return geom ? buildPreviewCircuit(geom) : null;
  }, [data.circuit, nextEvent]);

  const trackCircuit = data.circuit ?? previewCircuit;
  const sortedLines = useMemo(() => sortLines(data.lines), [data.lines]);
  const pauseState = useMemo(() => resolveLiveSessionPauseState(data), [data]);
  const isFinished = data.session_state === 'finished';
  const isPaused = pauseState.isPaused;
  const hideTrackMarkers = Boolean(
    data.circuit && (isPaused || pauseState.allCarsInPit) && pauseState.onTrackCount === 0,
  );
  const flagState = useMemo(
    () => resolveTrackFlagState(data, pauseState, previewFlag),
    [data, pauseState, previewFlag],
  );
  const effectiveMapTrackStatus = useMemo(() => {
    if (previewFlag) return trackFlagKindToStatusString(previewFlag);
    if (flagState.isAlert) return trackFlagKindToStatusString(flagState.kind);
    return data.trackStatus;
  }, [previewFlag, flagState.isAlert, flagState.kind, data.trackStatus]);

  const clockRunning = Boolean(data.clock?.extrapolating && !isFinished && !isPaused);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!clockRunning) return;
    setClockNowMs(Date.now());
    const id = window.setInterval(() => setClockNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockRunning, data.clock?.utc, data.clock?.remaining]);

  const clockDisplay = useMemo(
    () => computeExtrapolatedClock(data.clock, clockNowMs, isFinished || isPaused),
    [data.clock, clockNowMs, isFinished, isPaused],
  );

  const stewardStatuses = useMemo(
    () => extractDriverStewardStatuses(data.messages),
    [data.messages],
  );
  // Backend orders RaceControlMessages newest-first
  const latestMessage = data.messages.length > 0 ? data.messages[0] : null;
  const rcBadge = useMemo(() => classifyRaceControlBadge(latestMessage), [latestMessage]);

  const sessionTitle =
    data.session_title?.replace(/\s+(?:\u2014|-)\s+/g, ' · ') ||
    (nextEvent?.name ? nextEvent.name.split(' - ')[0] : 'Formula 1');

  const qPrefix = /sprint/i.test(data.session_title || '') ? 'SQ' : 'Q';
  const lapLabel = data.qualifying_part
    ? `${qPrefix}${data.qualifying_part}`
    : data.lap && data.total_laps
      ? `LAP ${data.lap} / ${data.total_laps}`
      : data.lap
        ? `LAP ${data.lap}`
        : 'LIVE TIMING';

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtml = html.style.background;
    const previousBody = body.style.background;
    html.style.background = 'transparent';
    body.style.background = 'transparent';
    return () => {
      html.style.background = previousHtml;
      body.style.background = previousBody;
    };
  }, []);

  useEffect(() => {
    if (!previewBackground || !controlsVisible) return;
    const timer = setTimeout(() => setControlsVisible(false), 9000);
    return () => clearTimeout(timer);
  }, [previewBackground, controlsVisible, previewFlag]);

  const handleMouseMove = () => {
    if (previewBackground && !controlsVisible) setControlsVisible(true);
  };

  const copyObsUrl = async () => {
    const params = new URLSearchParams();
    if (satelliteView) params.set('sat', '1');
    const qs = params.toString();
    const url = `${window.location.origin}/overlay/live${qs ? `?${qs}` : ''}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main
      className="relative h-screen w-full overflow-hidden font-sans text-[#eef0f2]"
      onMouseMove={handleMouseMove}
    >
      {previewBackground && (
        <div
          className="absolute inset-0 bg-[#08090b]"
          aria-hidden="true"
        />
      )}

      <div className="relative z-10 flex h-full flex-col gap-[1.2vh] p-[1.8vh]">
        <header className="flex shrink-0 items-center justify-between gap-[1.8vh]">
          <div className="flex min-w-0 flex-1 items-center gap-[1.2vh]">
            <div
              className="h-[4.9vh] w-[0.45vh] shrink-0 -skew-x-12 rounded-[1px] bg-red-600"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-[0.75vh] text-[0.92vh] font-bold uppercase tracking-[0.26em] text-neutral-400">
                <span
                  className={`inline-flex h-[0.72vh] w-[0.72vh] shrink-0 rounded-full ${
                    flagState.isAlert
                      ? ''
                      : isPaused
                        ? 'bg-amber-400'
                        : data.isLiveSession && !isFinished
                          ? 'bg-red-500'
                          : 'bg-neutral-500'
                  }`}
                  style={flagState.isAlert ? { backgroundColor: flagState.accentHex } : undefined}
                  aria-hidden="true"
                />
                <span>Live Timing</span>
                {previewBackground && (
                  <span className="rounded-xs border border-white/20 bg-white/10 px-[0.55vh] py-[0.1vh] text-[0.78vh] font-black tracking-[0.18em] text-neutral-200">
                    Preview
                  </span>
                )}
              </div>

              <div className="mt-[0.2vh] flex min-w-0 items-center gap-[1.1vh]">
                <h1 className="truncate text-[2.55vh] font-black italic uppercase leading-none tracking-tight text-[#eef0f2]">
                  {sessionTitle}
                </h1>
                <span
                  data-testid="overlay-lap-pill"
                  className={`shrink-0 rounded-xs border px-[0.95vh] py-[0.32vh] text-[1.2vh] font-black uppercase leading-none tracking-[0.14em] tabular-nums ${
                    data.isLiveSession && !isFinished
                      ? 'border-red-500/60 bg-red-600/20 text-white'
                      : 'border-white/15 bg-white/[0.08] text-neutral-200'
                  }`}
                >
                  {lapLabel}
                </span>
              </div>

              <div className="mt-[0.3vh] truncate text-[0.98vh] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                {trackCircuit?.name ?? 'Awaiting circuit'}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-[0.9vh]">
            <div
              aria-label="Track weather telemetry"
              className="flex items-center divide-x divide-white/10 rounded-xs border border-white/10 bg-[#0b0d10]/85"
            >
              <WeatherCell
                icon={<Thermometer size={12} />}
                label="Air"
                value={data.weather.air}
              />
              <WeatherCell
                icon={<Thermometer size={12} />}
                label="Track"
                value={data.weather.track}
              />
              <WeatherCell
                icon={<CloudRain size={12} />}
                label="Rain"
                value={data.weather.rain}
              />
            </div>

            {clockDisplay && (
              <div
                data-testid="overlay-clock-readout"
                className="flex items-center gap-[0.75vh] rounded-xs border border-white/15 bg-[#0b0d10]/95 px-[1.2vh] py-[0.6vh]"
              >
                <Clock size={14} className="text-neutral-400" aria-hidden="true" />
                <span className="text-[0.85vh] font-black uppercase tracking-[0.16em] text-neutral-400">
                  {isPaused ? 'Paused' : 'Clock'}
                </span>
                <span className="text-[1.75vh] font-black leading-none tracking-wider tabular-nums text-[#eef0f2]">
                  {clockDisplay}
                </span>
              </div>
            )}

            <div
              data-testid="overlay-track-status-pill"
              data-flag-kind={flagState.kind}
              className={`flex items-center gap-[0.7vh] rounded-xs border px-[1.35vh] py-[0.68vh] text-[1.22vh] font-black uppercase leading-none tracking-[0.16em] transition-colors duration-200 ${flagState.pillClass}`}
            >
              <Flag size={14} aria-hidden="true" />
              <span>{flagState.label}</span>
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 gap-[1.3vh]">
          <section className="flex w-[clamp(18.5rem,29.5vw,29.5rem)] min-w-0 flex-col overflow-hidden rounded-xs border border-white/10 bg-[#0b0d10]/95">
            {flagState.isAlert && (
              <div
                data-testid="overlay-tower-flag-bar"
                className="h-[0.3vh] w-full shrink-0 transition-colors duration-200"
                style={{ backgroundColor: flagState.accentHex }}
                aria-hidden="true"
              />
            )}

            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-[1.2vh] py-[0.75vh]">
              <div className="flex items-center gap-[0.65vh] text-[1vh] font-black uppercase tracking-[0.24em] text-neutral-200">
                <Activity size={13} className="text-red-500" aria-hidden="true" />
                <span>Timing Tower</span>
              </div>
              <div className="flex items-center gap-[0.55vh] text-[0.88vh] font-bold uppercase tracking-[0.14em] text-neutral-400">
                <span
                  className={`h-[0.6vh] w-[0.6vh] rounded-full ${
                    connectionStatus === 'connected'
                      ? isPaused
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                      : connectionStatus === 'lost'
                        ? 'bg-amber-400'
                        : 'bg-neutral-500'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {gaveUp
                    ? 'Offline'
                    : connectionStatus === 'connected'
                      ? isPaused
                        ? 'Paused'
                        : 'Live feed'
                      : 'Connecting'}
                </span>
              </div>
            </div>

            {isPaused && sortedLines.length > 0 && (
              <div
                data-testid="overlay-tower-pause-banner"
                className={`flex shrink-0 items-center justify-between gap-[0.8vh] border-b px-[1.1vh] py-[0.45vh] text-[0.88vh] font-black uppercase tracking-[0.14em] ${
                  flagState.kind === 'red'
                    ? 'border-red-500/40 bg-red-600/20 text-red-100'
                    : 'border-amber-400/25 bg-amber-500/12 text-amber-200'
                }`}
              >
                <span className="truncate">{pauseState.badgeLabel || 'SESSION PAUSED'}</span>
                {pauseState.detailLabel && (
                  <span className="truncate text-[0.78vh] font-bold tracking-[0.1em] opacity-85">
                    {pauseState.detailLabel}
                  </span>
                )}
              </div>
            )}

            {sortedLines.length > 0 && (
              <div
                aria-hidden="true"
                className="grid shrink-0 grid-cols-[2.7vh_minmax(0,1fr)_auto] items-center gap-[0.85vh] border-b border-white/10 bg-white/[0.02] px-[1.1vh] py-[0.38vh] text-[0.78vh] font-bold uppercase tracking-[0.16em] text-neutral-400"
              >
                <span className="text-center">Pos</span>
                <span>Driver</span>
                <div className="flex items-center justify-end gap-[0.95vh]">
                  <span className="w-[1.95vh] text-center">Tyr</span>
                  <span className="w-[6.4vh] text-right">Gap</span>
                </div>
              </div>
            )}

            {sortedLines.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-[1.1vh] px-[2vh] text-center">
                <div className="flex h-[5.6vh] w-[5.6vh] items-center justify-center rounded-xs border border-white/15 bg-white/[0.04]">
                  <Radio size={22} className="text-red-500" aria-hidden="true" />
                </div>
                <div className="text-[1.3vh] font-black uppercase tracking-[0.24em] text-[#eef0f2]">
                  Awaiting live session
                </div>
                <p className="max-w-[26ch] text-[1.02vh] font-semibold leading-relaxed text-neutral-400">
                  {data.status === 'unavailable_subscription'
                    ? 'This feed requires the paid live timing subscription.'
                    : 'Timing rows appear automatically when the session starts.'}
                </p>
              </div>
            ) : (
              <div
                data-testid="overlay-timing-rows"
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                {sortedLines.map((row, index) => (
                  <DriverRow
                    key={`${row.driver}-${row.position}`}
                    row={row}
                    leader={index === 0}
                    stewardStatus={stewardStatuses.get((row.driver || '').toUpperCase())}
                  />
                ))}
              </div>
            )}

            <div className="flex shrink-0 items-center justify-between border-t border-white/10 px-[1.2vh] py-[0.55vh] text-[0.84vh] font-bold uppercase tracking-[0.16em] text-neutral-400">
              <span>{sortedLines.length > 0 ? `${sortedLines.length} cars` : 'No cars'}</span>
              <span className="tabular-nums">{data.weather.humidity} humidity</span>
            </div>
          </section>

          <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xs border border-white/10 bg-[#0b0d10]/95">
            {flagState.isAlert && (
              <div
                className="h-[0.3vh] w-full shrink-0 transition-colors duration-200"
                style={{ backgroundColor: flagState.accentHex }}
                aria-hidden="true"
              />
            )}

            <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-[1.4vh] py-[0.75vh]">
              <div className="flex min-w-0 items-center gap-[0.75vh] text-[1vh] font-black uppercase tracking-[0.24em] text-neutral-200">
                <MonitorPlay size={13} className="text-red-500" aria-hidden="true" />
                <span className="truncate">Circuit Map</span>
              </div>
              <div
                role="group"
                aria-label="Overlay map options"
                className="flex shrink-0 items-center gap-[0.8vh] text-[0.88vh] font-black uppercase tracking-[0.14em] text-neutral-300"
              >
                <button
                  type="button"
                  aria-pressed={satelliteView}
                  data-testid="toggle-overlay-sat"
                  onClick={toggleSatellite}
                  title={satelliteView ? 'Hide satellite backdrop' : 'Show satellite backdrop'}
                  className={`flex cursor-pointer items-center gap-[0.45vh] rounded-xs border px-[0.8vh] py-[0.24vh] transition-colors ${
                    satelliteView
                      ? 'border-emerald-400/45 bg-emerald-400/15 text-emerald-200'
                      : 'border-white/15 bg-white/[0.04] text-neutral-300 hover:border-white/35 hover:text-white'
                  }`}
                >
                  <span
                    className={`h-[0.55vh] w-[0.55vh] rounded-full ${
                      satelliteView ? 'bg-emerald-400' : 'bg-neutral-500'
                    }`}
                    aria-hidden="true"
                  />
                  {satelliteView ? 'Sat: ON' : 'Sat: OFF'}
                </button>
                <span className="tabular-nums text-neutral-400">{lapLabel}</span>
              </div>
            </div>

            <div className="relative min-h-0 flex-1">
              {flagState.isAlert && (
                <div
                  data-testid="overlay-flag-alert-banner"
                  data-flag-kind={flagState.kind}
                  role="status"
                  aria-live="assertive"
                  className={`pointer-events-none absolute inset-x-[1.4vh] top-[1.2vh] z-20 flex items-center justify-between gap-[1.2vh] rounded-xs border-2 px-[1.4vh] py-[0.8vh] transition-colors duration-200 ${flagState.bannerClass}`}
                >
                  <div className="flex min-w-0 items-center gap-[0.95vh]">
                    <span
                      className={`flex h-[2.45vh] w-[2.45vh] shrink-0 items-center justify-center rounded-xs ${
                        flagState.kind === 'red' ? 'bg-black/25' : 'bg-neutral-950/12'
                      }`}
                      aria-hidden="true"
                    >
                      <Flag size={14} strokeWidth={2.5} />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-[0.85vh] gap-y-[0.15vh]">
                      <span className="text-[1.6vh] font-black italic uppercase leading-none tracking-[0.14em]">
                        {flagState.label}
                      </span>
                      {flagState.subtitle && (
                        <>
                          <span className="text-[1.25vh] font-black opacity-65" aria-hidden="true">
                            ·
                          </span>
                          <span className="truncate text-[1.2vh] font-black uppercase leading-none tracking-[0.14em] tabular-nums opacity-90">
                            {flagState.subtitle}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-xs border px-[0.75vh] py-[0.22vh] text-[0.92vh] font-black uppercase tracking-[0.18em] ${
                      flagState.kind === 'red'
                        ? 'border-white/35 bg-black/20'
                        : 'border-neutral-950/25 bg-neutral-950/10'
                    }`}
                  >
                    {flagState.shortLabel}
                  </span>
                </div>
              )}

              {trackCircuit ? (
                <Track3D
                  className="h-full w-full p-[1vh]"
                  tone="red"
                  tilt={0}
                  interactive={false}
                  flat
                >
                  <LiveCircuitMap
                    circuit={trackCircuit}
                    lines={data.circuit && !hideTrackMarkers ? sortedLines : []}
                    preview={Boolean(previewCircuit)}
                    showCorners={false}
                    satellite={satelliteView}
                    cornerTone="overlay"
                    liveMotion={Boolean(
                      data.isLiveSession &&
                        data.session_state === 'live' &&
                        !isPaused &&
                        !pauseState.allCarsInPit,
                    )}
                    trackStatus={effectiveMapTrackStatus}
                    lap={data.lap}
                  />
                </Track3D>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-[0.8vh] text-center">
                  <MonitorPlay size={28} className="text-neutral-500" aria-hidden="true" />
                  <p className="text-[1.1vh] font-black uppercase tracking-[0.24em] text-neutral-400">
                    Awaiting circuit
                  </p>
                </div>
              )}

              {previewCircuit && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent px-[1.5vh] pb-[1vh] pt-[4.5vh] text-center">
                  <p className="text-[0.95vh] font-black uppercase tracking-[0.22em] text-neutral-200">
                    Next round · {nextEvent?.name?.split(' - ')[0] ?? 'Formula 1'}
                  </p>
                </div>
              )}

              {!previewCircuit && hideTrackMarkers && (
                <div
                  data-testid="overlay-track-status-banner"
                  className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-[0.35vh] bg-linear-to-t from-black/85 via-black/45 to-transparent px-[1.8vh] pb-[1.4vh] pt-[4.5vh] text-center"
                >
                  <span
                    className={`rounded-xs border px-[1.2vh] py-[0.35vh] text-[0.98vh] font-black uppercase tracking-[0.2em] ${
                      isPaused
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : 'border-white/20 bg-[#0b0d10]/90 text-[#eef0f2]'
                    }`}
                  >
                    {isPaused ? pauseState.badgeLabel || 'SESSION PAUSED' : 'ALL CARS IN PIT LANE'}
                  </span>
                  <p className="text-[0.88vh] font-bold uppercase tracking-[0.14em] text-neutral-300">
                    {isPaused
                      ? pauseState.detailLabel || 'Live timing paused · awaiting next segment'
                      : 'No cars on track · waiting for pit exit'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between border-t border-white/10 px-[1.4vh] py-[0.55vh] text-[0.84vh] font-bold uppercase tracking-[0.16em] text-neutral-400">
              <span className="truncate">
                {trackCircuit
                  ? [trackCircuit.location, trackCircuit.country].filter(Boolean).join(' · ')
                  : 'Circuit data pending'}
              </span>
              <span className="flex items-center gap-[0.65vh] tabular-nums">
                <Wind size={11} aria-hidden="true" />
                <span>
                  {data.weather.wind_speed && data.weather.wind_speed !== '--'
                    ? data.weather.wind_speed
                    : `${data.weather.humidity} humidity`}
                </span>
              </span>
            </div>
          </section>
        </div>

        <footer className="flex shrink-0 items-center gap-[1vh] rounded-xs border border-white/10 bg-[#0b0d10]/95 px-[1.3vh] py-[0.65vh]">
          <span className="flex shrink-0 items-center gap-[0.5vh] text-[0.9vh] font-black uppercase tracking-[0.22em] text-red-400">
            <Radio size={12} aria-hidden="true" />
            <span>Race Control</span>
          </span>
          <span className="h-[1.1vh] w-px shrink-0 bg-white/15" aria-hidden="true" />
          <span
            data-testid="overlay-rc-badge"
            className={`shrink-0 rounded-xs border px-[0.65vh] py-[0.16vh] text-[0.82vh] font-black uppercase leading-none tracking-[0.14em] ${rcBadge.badgeClass}`}
          >
            {rcBadge.label}
          </span>
          <span className="min-w-0 flex-1 truncate text-[1.12vh] font-bold tracking-wide text-[#eef0f2]">
            {latestMessage?.msg ?? 'Monitoring race control channels...'}
          </span>
          <span className="shrink-0 text-[0.95vh] font-black tabular-nums text-neutral-400">
            {latestMessage?.time ?? '-'}
          </span>
        </footer>
      </div>

      {previewBackground && controlsVisible && (
        <div
          data-testid="overlay-preview-controls"
          className="absolute bottom-[10.2vh] right-[2.8vh] z-50 flex items-center gap-[0.85vh] rounded-xs border border-white/15 bg-[#0b0d10]/95 px-[1.1vh] py-[0.55vh] text-[0.95vh] font-bold text-neutral-200"
        >
          <span className="flex items-center gap-[0.45vh] text-emerald-300">
            <span className="h-[0.55vh] w-[0.55vh] rounded-full bg-emerald-400" aria-hidden="true" />
            OBS 1920×1080
          </span>
          <span className="h-[1.1vh] w-px bg-white/15" aria-hidden="true" />
          <div
            role="group"
            aria-label="Preview track flag"
            data-testid="overlay-preview-flag-bar"
            className="flex items-center gap-[0.35vh]"
          >
            <span className="mr-[0.2vh] text-[0.82vh] font-black uppercase tracking-[0.14em] text-neutral-400">
              Flag
            </span>
            {PREVIEW_FLAG_OPTIONS.map((option) => {
              const isSelected = previewFlag === option.value;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`preview-flag-${option.id}`}
                  title={option.title}
                  onClick={() => selectPreviewFlag(option.value)}
                  className={`cursor-pointer rounded-xs border px-[0.65vh] py-[0.2vh] text-[0.82vh] font-black uppercase tracking-[0.12em] transition-colors ${
                    isSelected
                      ? option.activeClass
                      : 'border-white/15 bg-white/[0.04] text-neutral-300 hover:border-white/35 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <span className="h-[1.1vh] w-px bg-white/15" aria-hidden="true" />
          <button
            type="button"
            onClick={copyObsUrl}
            className="flex cursor-pointer items-center gap-[0.45vh] rounded-xs px-[0.65vh] py-[0.22vh] text-neutral-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy transparent URL'}
          </button>
          <Link
            to="/live"
            viewTransition
            className="flex items-center gap-[0.45vh] rounded-xs px-[0.65vh] py-[0.22vh] text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft size={12} aria-hidden="true" /> Pit Wall
          </Link>
        </div>
      )}
    </main>
  );
};

export default OverlayLivePage;
