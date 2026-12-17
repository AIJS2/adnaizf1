import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Flag,
  MonitorPlay,
  Radio,
} from 'lucide-react';
import { useLiveTimingFeed } from '../hooks/useLiveTimingFeed';
import { fetchDashboardData } from '../services/api';
import { resolveNextRaceFromSources } from '../utils/nextRace';
import { getCircuitGeometry } from '../data/circuitPaths';
import { buildPreviewCircuit } from '../utils/liveCircuit';
import { getDriverColor, getDriverPortraitUrl } from '../data/teamData';
import { getTyreVisualSpec } from '../utils/tyreCompound';
import {
  extractDriverStewardStatuses,
  formatPenaltyLabel,
  formatStewardTooltip,
  type DriverStewardStatus,
} from '../utils/stewardsStatus';
import { LiveCircuitMap } from '../components/ui/LiveCircuitMap';
import { Track3D } from '../components/ui/Track3D';
import type { LiveTimingClock, LiveTimingLine } from '../types/f1';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  computeExtrapolatedClock,
  resolveLiveSessionPauseState,
} from '../utils/liveSessionState';
import {
  classifyRaceControlBadge,
  resolveTrackFlagState,
  trackFlagKindToStatusString,
} from '../utils/trackFlagStatus';
import {
  OVERLAY_LAYOUT_PRESETS,
  buildCleanObsOverlayUrl,
  hasRealWeatherMetrics,
  isKnownMetric,
  parseOverlayLayoutParam,
  type OverlayLayoutPreset,
} from '../utils/overlayStudio';

const FOCUS_RING_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500';

const EMPTY_LINES: LiveTimingLine[] = [];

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

function parseBoolParam(value: string | null, fallback: boolean): boolean {
  if (value === null) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === '0' || normalized === 'false' || normalized === 'off') return false;
  if (normalized === '1' || normalized === 'true' || normalized === 'on') return true;
  return fallback;
}

function WeatherCell({ label, value }: { label?: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1">
      {label && (
        <span className="text-[clamp(10px,0.9vh,11px)] font-bold uppercase tracking-[0.12em] text-neutral-400">
          {label}
        </span>
      )}
      <span className="text-[clamp(11.5px,1.2vh,14px)] font-black uppercase tabular-nums text-white">
        {value}
      </span>
    </div>
  );
}

const OverlayClock = memo(function OverlayClock({
  clock,
  isFinished,
  isPaused,
  compact = false,
}: {
  clock?: LiveTimingClock | null;
  isFinished: boolean;
  isPaused: boolean;
  compact?: boolean;
}) {
  const clockRunning = Boolean(clock?.extrapolating && !isFinished && !isPaused);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!clockRunning) return;
    setClockNowMs(Date.now());
    const id = window.setInterval(() => setClockNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockRunning, clock?.utc, clock?.remaining]);

  const clockDisplay = useMemo(
    () => computeExtrapolatedClock(clock, clockNowMs, isFinished || isPaused),
    [clock, clockNowMs, isFinished, isPaused],
  );

  if (!clockDisplay) return null;

  return (
    <div
      data-testid="overlay-clock-readout"
      className={`ov-chipbox flex items-center gap-1.5 ${
        compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
      }`}
    >
      <Clock size={compact ? 12 : 13} className="text-neutral-300" aria-hidden="true" />
      <span className="text-[clamp(10px,0.9vh,11px)] font-black uppercase tracking-[0.12em] text-neutral-400">
        {isPaused ? 'Paused' : 'Time'}
      </span>
      <span
        className={`font-black leading-none tracking-wider tabular-nums text-white ${
          compact ? 'text-[clamp(12px,1.35vh,15px)]' : 'text-[clamp(13px,1.55vh,18px)]'
        }`}
      >
        {clockDisplay}
      </span>
    </div>
  );
});

/** Tiny driver headshot on a team-colour wash; hidden when the asset is missing. */
function OverlayHead({ code, color }: { code: string; color: string }) {
  const [failed, setFailed] = useState(false);
  const src = getDriverPortraitUrl(code, 'headshot');
  if (!src || failed) return null;
  return (
    <span
      className="h-[clamp(18px,2.25vh,24px)] w-[clamp(18px,2.25vh,24px)] shrink-0 overflow-hidden"
      style={{ background: `linear-gradient(180deg, ${color}70, ${color}1a)` }}
      aria-hidden="true"
    >
      <img
        src={src}
        alt=""
        width={32}
        height={32}
        decoding="async"
        className="h-full w-full object-cover object-top"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

const DriverRow = memo(function DriverRow({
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
  const isDimmed = isOut || isKnockedOut;
  const tyreBg =
    spec.code === 'S' ? '#e10600' : spec.code === 'W' ? '#2563eb' : spec.hexBg;
  const penaltyLabel = formatPenaltyLabel(stewardStatus);
  const stewardTooltip = formatStewardTooltip(stewardStatus);

  return (
    <div
      className={`grid min-h-0 flex-1 max-h-[4.2vh] grid-cols-[clamp(24px,2.7vh,30px)_minmax(0,1fr)_auto] items-center gap-2 px-3 ${
        row.cutoff ? 'border-b-2 border-b-red-500/80' : 'border-b border-white/[0.07]'
      }`}
      style={{
        background:
          leader || isPodium
            ? `linear-gradient(90deg, ${teamColor}${leader ? '38' : '1f'}, transparent 72%)`
            : undefined,
      }}
    >
      <span
        className={`lt-pos flex h-[clamp(18px,2.15vh,24px)] w-[clamp(24px,2.7vh,30px)] items-center justify-center text-[clamp(11px,1.25vh,14px)] font-black italic tabular-nums ${
          leader || position === 1
            ? 'bg-[#f2c94c] text-neutral-950'
            : position === 2
              ? 'bg-[#d7dce2] text-neutral-950'
              : position === 3
                ? 'bg-[#c98a4b] text-neutral-950'
                : isDimmed
                  ? 'bg-white/[0.06] text-neutral-300'
                  : 'bg-white/[0.08] text-[#eef0f2]'
        }`}
      >
        {row.position}
      </span>

      <div className="flex min-w-0 items-center gap-2">
        <span
          className="h-[clamp(16px,2vh,22px)] w-[4px] shrink-0 -skew-x-12"
          style={{ background: teamColor }}
          aria-hidden="true"
        />
        <OverlayHead code={row.driver} color={teamColor} />
        <span
          className={`shrink-0 text-[clamp(12px,1.48vh,16px)] font-black italic tracking-tight ${
            isDimmed
              ? 'text-neutral-300'
              : leader || isPodium
                ? 'text-white'
                : 'text-[#eef0f2]'
          }`}
        >
          {row.driver}
        </span>
        <span
          className={`truncate text-[clamp(10px,0.95vh,11.5px)] font-semibold uppercase tracking-[0.06em] ${
            leader || isPodium ? 'text-neutral-200' : 'text-neutral-400'
          }`}
        >
          {row.team}
        </span>
        {penaltyLabel && (
          <span
            data-testid={`steward-penalty-${row.driver}`}
            title={stewardTooltip}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xs border border-red-500/60 bg-red-600/25 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.08em] text-red-200 tabular-nums"
          >
            <AlertTriangle size={10} aria-hidden="true" />
            {penaltyLabel}
          </span>
        )}
        {stewardStatus?.underInvestigation && (
          <span
            data-testid={`steward-inv-${row.driver}`}
            title={stewardTooltip}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-xs border border-amber-400/55 bg-amber-500/20 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-amber-200"
          >
            <AlertTriangle size={10} aria-hidden="true" />
            INV
          </span>
        )}
        {!stewardStatus?.underInvestigation && stewardStatus?.noted && (
          <span
            data-testid={`steward-noted-${row.driver}`}
            title={stewardTooltip}
            className="shrink-0 rounded-xs border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-amber-200"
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
              className="inline-flex shrink-0 items-center gap-0.5 rounded-xs border border-white/35 bg-white/10 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.08em] text-white"
            >
              <Flag size={9} aria-hidden="true" />
              B/W
            </span>
          )}
        {isPit && (
          <span className="shrink-0 rounded-xs border border-red-400/45 bg-red-600/20 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-red-200">
            Pit
          </span>
        )}
        {isOutLap && (
          <span className="shrink-0 rounded-xs border border-amber-400/45 bg-amber-500/20 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-amber-200">
            OUT LAP
          </span>
        )}
        {isKnockedOut && (
          <span className="shrink-0 rounded-xs border border-rose-400/45 bg-rose-600/25 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-rose-200">
            KO
          </span>
        )}
        {isOut && (
          <span className="shrink-0 rounded-xs border border-white/20 bg-white/10 px-1.5 py-0.5 text-[clamp(9.5px,0.88vh,11px)] font-black uppercase leading-none tracking-[0.1em] text-neutral-300">
            Out
          </span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5">
        <span
          className="flex h-[clamp(18px,1.95vh,22px)] w-[clamp(18px,1.95vh,22px)] shrink-0 items-center justify-center rounded-full text-[clamp(10px,0.98vh,11.5px)] font-black"
          style={{ background: tyreBg, color: spec.hexText }}
          title={`${spec.label} · ${row.tyre_age ?? 0} laps`}
        >
          {spec.code}
        </span>
        <span
          className={`w-[clamp(58px,6.4vh,72px)] text-right text-[clamp(11.5px,1.28vh,14.5px)] font-black tabular-nums ${
            isDimmed
              ? 'text-neutral-300'
              : leader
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
});

const OverlayLivePage: React.FC = () => {
  useDocumentTitle('Stream Overlay · Live Timing');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const previewBackground = searchParams.get('preview') === '1';
  const satelliteView = parseBoolParam(searchParams.get('sat'), false);
  const { data: liveData, connectionStatus, gaveUp } = useLiveTimingFeed();
  const [copied, setCopied] = useState(false);

  // Layout preset (?layout=full | tower | map), synced synchronously for rapid switching
  const urlLayout: OverlayLayoutPreset = parseOverlayLayoutParam(searchParams.get('layout'));
  const [layout, setLayout] = useState<OverlayLayoutPreset>(() => urlLayout);
  const pendingLayoutRef = useRef<OverlayLayoutPreset | undefined>(undefined);
  const lastUrlLayoutRef = useRef<OverlayLayoutPreset>(urlLayout);

  useEffect(() => {
    if (urlLayout === lastUrlLayoutRef.current) return;
    lastUrlLayoutRef.current = urlLayout;
    if (pendingLayoutRef.current !== undefined) {
      if (urlLayout === pendingLayoutRef.current) {
        pendingLayoutRef.current = undefined;
      }
      return;
    }
    setLayout(urlLayout);
  }, [urlLayout]);

  const selectLayout = (nextLayout: OverlayLayoutPreset) => {
    pendingLayoutRef.current = nextLayout === lastUrlLayoutRef.current ? undefined : nextLayout;
    setLayout(nextLayout);
    setSearchParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev);
        if (nextLayout === 'full') {
          nextParams.delete('layout');
        } else {
          nextParams.set('layout', nextLayout);
        }
        return nextParams;
      },
      { replace: true },
    );
  };

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const { data: dashboardData } = useQuery({
    queryKey: ['dashboard', currentYear],
    queryFn: ({ signal }) => fetchDashboardData(currentYear, signal),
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

  // After the finale there is no next round: preview the last completed round instead.
  const lastFinishedRace = useMemo(() => {
    const finished = (dashboardData?.race_analytics ?? []).filter((r) =>
      ['finished', 'completed'].includes(String(r.status).trim().toLowerCase()),
    );
    return finished.length ? finished[finished.length - 1] : null;
  }, [dashboardData]);

  const previewCircuit = useMemo(() => {
    if (liveData.circuit) return null;
    const source = nextEvent ?? lastFinishedRace;
    if (!source) return null;
    const geom = getCircuitGeometry({
      round: source.round,
      name: source.name,
      location: source.location,
    });
    return geom ? buildPreviewCircuit(geom) : null;
  }, [liveData.circuit, nextEvent, lastFinishedRace]);

  const trackCircuit = liveData.circuit ?? previewCircuit;
  const showingCircuitPreviewOnly = Boolean(!liveData.circuit && previewCircuit);
  const sortedLines = useMemo(() => sortLines(liveData.lines), [liveData.lines]);
  const pauseState = useMemo(() => resolveLiveSessionPauseState(liveData), [liveData]);
  const isFinished = liveData.session_state === 'finished';
  const isPaused = pauseState.isPaused;
  const hideTrackMarkers = Boolean(
    liveData.circuit && (isPaused || pauseState.allCarsInPit) && pauseState.onTrackCount === 0,
  );
  const flagState = useMemo(
    () => resolveTrackFlagState(liveData, pauseState),
    [liveData, pauseState],
  );
  const effectiveMapTrackStatus = useMemo(() => {
    if (flagState.isAlert) return trackFlagKindToStatusString(flagState.kind);
    return liveData.trackStatus;
  }, [flagState.isAlert, flagState.kind, liveData.trackStatus]);

  const stewardStatuses = useMemo(
    () => extractDriverStewardStatuses(liveData.messages),
    [liveData.messages],
  );
  const latestMessage = liveData.messages.length > 0 ? liveData.messages[0] : null;
  const hasRaceControlMessage = Boolean(latestMessage && isKnownMetric(latestMessage.msg));
  const rcBadge = useMemo(() => classifyRaceControlBadge(latestMessage), [latestMessage]);

  const sessionTitle =
    liveData.session_title?.replace(/\s+(?:\u2014|-)\s+/g, ' · ') ||
    (nextEvent?.name ? nextEvent.name.split(' - ')[0] : 'Formula 1');

  const qPrefix = /sprint/i.test(liveData.session_title || '') ? 'SQ' : 'Q';
  const hasLapOrQPart = Boolean(liveData.qualifying_part || liveData.lap);
  const lapLabel = liveData.qualifying_part
    ? `${qPrefix}${liveData.qualifying_part}`
    : liveData.lap && liveData.total_laps
      ? `LAP ${liveData.lap} / ${liveData.total_laps}`
      : liveData.lap
        ? `LAP ${liveData.lap}`
        : '';

  const showWeatherPod = hasRealWeatherMetrics(liveData.weather);
  const circuitLocationLabel = trackCircuit
    ? [trackCircuit.location, trackCircuit.country].filter(Boolean).join(' · ')
    : '';
  const headerKicker = liveData.circuit
    ? [trackCircuit?.name, trackCircuit?.location].filter(Boolean).join(' · ') || 'Formula 1'
    : nextEvent
      ? [
          `Next round · ${nextEvent.name?.split(' - ')[0] ?? 'Formula 1'}`,
          trackCircuit?.name,
        ]
          .filter(Boolean)
          .join(' · ')
      : lastFinishedRace
        ? [
            `Season finale · ${lastFinishedRace.name?.split(' - ')[0] ?? 'Formula 1'}`,
            trackCircuit?.name,
          ]
            .filter(Boolean)
            .join(' · ')
        : 'Formula 1';

  const cleanObsUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://adnaiz.xyz';
    return buildCleanObsOverlayUrl(origin, {
      layout,
      satellite: satelliteView,
    });
  }, [layout, satelliteView]);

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
    if (!previewBackground) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      navigate('/live');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewBackground, navigate]);

  const copyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(cleanObsUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const renderBroadcastHeader = () => (
    <header
      className="ov-panel flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 sm:px-[1.8vh] sm:py-[0.95vh]"
      style={flagState.isAlert ? { borderColor: flagState.accentHex } : undefined}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          className="h-[clamp(30px,3.8vh,44px)] w-1.5 shrink-0 -skew-x-12 transition-colors duration-150"
          style={{ backgroundColor: flagState.isAlert ? flagState.accentHex : '#e10600' }}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="truncate text-[clamp(10px,0.95vh,11.5px)] font-bold uppercase tracking-[0.14em] text-neutral-400">
            {headerKicker}
          </div>

          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate text-[clamp(17px,2.35vh,28px)] font-black italic uppercase leading-none tracking-tight text-white">
              {sessionTitle}
            </h1>
            {hasLapOrQPart && (
              <span
                data-testid="overlay-lap-pill"
                className={`bc-chip shrink-0 border px-2.5 py-1 text-[clamp(10.5px,1.1vh,13px)] font-black italic uppercase leading-none tracking-[0.08em] tabular-nums ${
                  liveData.isLiveSession && !isFinished
                    ? 'border-transparent bg-[#e10600] text-white'
                    : 'border-white/20 bg-white/[0.1] text-neutral-100'
                }`}
              >
                {lapLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {showWeatherPod && (
          <div
            data-testid="overlay-weather-pod"
            aria-label="Track weather telemetry"
            className="ov-chipbox flex items-center divide-x divide-white/10"
          >
            {isKnownMetric(liveData.weather.air) && (
              <WeatherCell label="Air" value={liveData.weather.air} />
            )}
            {isKnownMetric(liveData.weather.track) && (
              <WeatherCell label="Track" value={liveData.weather.track} />
            )}
            {isKnownMetric(liveData.weather.rain) && (
              <WeatherCell
                label={/^\d/.test(liveData.weather.rain.trim()) ? 'Rain' : undefined}
                value={liveData.weather.rain}
              />
            )}
          </div>
        )}

        <OverlayClock
          clock={liveData.clock}
          isFinished={isFinished}
          isPaused={isPaused}
        />

        <div
          data-testid="overlay-track-status-pill"
          data-flag-kind={flagState.kind}
          className={`lt-flag flex items-center gap-2 border px-3.5 py-1.5 text-[clamp(11.5px,1.25vh,14.5px)] font-black italic uppercase leading-none tracking-[0.08em] transition-colors duration-150 ${flagState.pillClass}`}
        >
          <Flag size={13} aria-hidden="true" />
          <span>{flagState.label}</span>
        </div>
      </div>
    </header>
  );

  const renderTowerBody = () => (
    <>
      {isPaused && sortedLines.length > 0 && (
        <div
          data-testid="overlay-tower-pause-banner"
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-[clamp(10.5px,0.98vh,12.5px)] font-black uppercase tracking-[0.1em] ${
            flagState.kind === 'red'
              ? 'border-red-500/40 bg-red-600/20 text-red-100'
              : 'border-amber-400/25 bg-amber-500/12 text-amber-200'
          }`}
        >
          <span className="truncate">{pauseState.badgeLabel || 'SESSION PAUSED'}</span>
          {pauseState.detailLabel && (
            <span className="truncate text-[clamp(10px,0.9vh,11.5px)] font-bold tracking-[0.08em]">
              {pauseState.detailLabel}
            </span>
          )}
        </div>
      )}

      <div
        aria-hidden="true"
        className="ov-colhead grid shrink-0 grid-cols-[clamp(24px,2.7vh,30px)_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5 text-[clamp(10px,0.92vh,11.5px)] font-black italic uppercase tracking-[0.12em] text-neutral-300"
      >
        <span className="text-center">Pos</span>
        <span>Driver</span>
        <div className="flex items-center justify-end gap-2.5">
          <span className="w-[clamp(19px,1.95vh,22px)] text-center">Tyr</span>
          <span className="w-[clamp(58px,6.4vh,72px)] text-right">Gap</span>
        </div>
      </div>

      {sortedLines.length === 0 ? (
        (() => {
          const isOfflineError = gaveUp;
          const isSubscriptionError =
            !isOfflineError && liveData.status === 'unavailable_subscription';
          const isReconnecting = !isOfflineError && connectionStatus === 'lost';
          const isConnecting = !isOfflineError && connectionStatus === 'connecting';

          const stateRole = isOfflineError || isSubscriptionError ? 'alert' : 'status';
          const stateHeading = isOfflineError
            ? 'Live feed offline'
            : isReconnecting
              ? 'Connection lost'
              : 'Awaiting live session';
          const stateMessage = isOfflineError
            ? 'Connection to the live timing stream was rejected. Reload the overlay or check API access.'
            : isSubscriptionError
              ? 'This feed requires the paid live timing subscription.'
              : isReconnecting
                ? 'Reconnecting to the live timing stream. Timing rows resume automatically.'
                : isConnecting
                  ? 'Connecting to live timing stream. Timing rows appear automatically when the session starts.'
                  : 'Timing rows and live track positions populate automatically once the F1 session starts.';

          return (
            <div
              role={stateRole}
              className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center"
            >
              <Radio size={22} className="text-red-500" aria-hidden="true" />
              <div className="mt-3 text-[clamp(13px,1.35vh,16px)] font-black uppercase tracking-[0.12em] text-white">
                {stateHeading}
              </div>
              <p className="mt-1.5 max-w-[30ch] text-[clamp(11.5px,1.12vh,13.5px)] font-semibold leading-relaxed text-neutral-300">
                {stateMessage}
              </p>
            </div>
          );
        })()
      ) : (
        <div
          data-testid="overlay-timing-rows"
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {sortedLines.map((row, index) => (
            <DriverRow
              key={row.driver}
              row={row}
              leader={index === 0}
              stewardStatus={stewardStatuses.get((row.driver || '').toUpperCase())}
            />
          ))}
        </div>
      )}
    </>
  );

  const renderCircuitMap = () => {
    const mapWatermark = showingCircuitPreviewOnly
      ? 'Next round circuit outline'
      : [trackCircuit?.name, circuitLocationLabel].filter(Boolean).join(' · ') || 'Circuit map';

    return (
      <section
        data-testid="overlay-circuit-map-panel"
        className="ov-panel relative flex min-h-[260px] min-w-0 flex-1 flex-col overflow-hidden lg:min-h-0"
      >
        {flagState.isAlert && (
          <div
            className="h-[3px] w-full shrink-0 transition-colors duration-150"
            style={{ backgroundColor: flagState.accentHex }}
            aria-hidden="true"
          />
        )}

        <div className="pointer-events-none flex shrink-0 items-center justify-between gap-2 px-3.5 pt-2.5 text-[clamp(10px,0.92vh,11px)] font-bold uppercase tracking-[0.14em] text-neutral-400">
          <span className="truncate">{mapWatermark}</span>
          {!showingCircuitPreviewOnly &&
            sortedLines.length > 0 &&
            !hideTrackMarkers &&
            !flagState.isAlert && (
              <span className="shrink-0 tabular-nums">
                {pauseState.onTrackCount} cars on track
              </span>
            )}
        </div>

        <div className="relative min-h-0 flex-1">
          {flagState.isAlert && (
            <div
              data-testid="overlay-flag-alert-banner"
              data-flag-kind={flagState.kind}
              role="status"
              aria-live="assertive"
              className={`lt-flag pointer-events-none absolute inset-x-3.5 top-2 z-20 flex items-center justify-between gap-3 border-2 px-4 py-2 transition-colors duration-150 ${flagState.bannerClass}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-xs ${
                    flagState.kind === 'red' ? 'bg-black/25' : 'bg-neutral-950/12'
                  }`}
                  aria-hidden="true"
                >
                  <Flag size={14} strokeWidth={2.5} />
                </span>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[clamp(14px,1.6vh,20px)] font-black italic uppercase leading-none tracking-[0.1em]">
                    {flagState.label}
                  </span>
                  {flagState.subtitle && (
                    <>
                      <span
                        className="text-[clamp(12px,1.25vh,15px)] font-black opacity-75"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                      <span className="truncate text-[clamp(11px,1.2vh,15px)] font-black uppercase leading-none tracking-[0.1em] tabular-nums">
                        {flagState.subtitle}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-xs border px-2 py-0.5 text-[clamp(10px,0.95vh,12px)] font-black uppercase tracking-[0.12em] ${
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
                lines={liveData.circuit && !hideTrackMarkers ? sortedLines : EMPTY_LINES}
                preview={showingCircuitPreviewOnly}
                showCorners={false}
                satellite={satelliteView}
                cornerTone="overlay"
                liveMotion={Boolean(
                  liveData.isLiveSession &&
                    liveData.session_state === 'live' &&
                    !isPaused &&
                    !pauseState.allCarsInPit,
                )}
                trackStatus={effectiveMapTrackStatus}
                lap={liveData.lap}
              />
            </Track3D>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <MonitorPlay size={28} className="text-neutral-400" aria-hidden="true" />
              <p className="text-[clamp(11.5px,1.15vh,14px)] font-black uppercase tracking-[0.16em] text-neutral-300">
                Awaiting circuit
              </p>
            </div>
          )}

          {!showingCircuitPreviewOnly && hideTrackMarkers && (
            <div
              data-testid="overlay-track-status-banner"
              className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 bg-linear-to-t from-black/85 via-black/45 to-transparent px-4 pb-3.5 pt-10 text-center"
            >
              <span
                className={`rounded-xs border px-3 py-1 text-[clamp(11px,1.08vh,13.5px)] font-black uppercase tracking-[0.14em] ${
                  isPaused
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/20 bg-[#0b0d10]/90 text-[#eef0f2]'
                }`}
              >
                {isPaused ? pauseState.badgeLabel || 'SESSION PAUSED' : 'ALL CARS IN PIT LANE'}
              </span>
              <p className="text-[clamp(10.5px,0.98vh,12.5px)] font-bold uppercase tracking-[0.12em] text-neutral-200">
                {isPaused
                  ? pauseState.detailLabel || 'Live timing paused · awaiting next segment'
                  : 'No cars on track · waiting for pit exit'}
              </p>
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderRaceControlFooter = () => {
    if (!hasRaceControlMessage || !latestMessage) return null;
    return (
      <footer className="ov-panel flex shrink-0 items-center gap-2.5 px-3 py-1.5 sm:px-3.5">
        <span className="bc-chip flex shrink-0 items-center gap-1.5 bg-[#e10600] px-2.5 py-1 text-[clamp(10.5px,1vh,12px)] font-black italic uppercase tracking-[0.08em] text-white">
          <Radio size={12} aria-hidden="true" />
          <span>Race Control</span>
        </span>
        <span className="h-3.5 w-px shrink-0 bg-white/10" aria-hidden="true" />
        <span
          data-testid="overlay-rc-badge"
          className={`shrink-0 rounded-xs border px-2 py-0.5 text-[clamp(10px,0.92vh,11.5px)] font-black uppercase leading-none tracking-[0.12em] ${rcBadge.badgeClass}`}
        >
          {rcBadge.label}
        </span>
        <span className="min-w-0 flex-1 truncate text-[clamp(12px,1.18vh,14.5px)] font-bold tracking-wide text-white">
          {latestMessage.msg}
        </span>
        {isKnownMetric(latestMessage.time) && (
          <span className="shrink-0 text-[clamp(10.5px,0.98vh,12px)] font-black tabular-nums text-neutral-300">
            {latestMessage.time}
          </span>
        )}
      </footer>
    );
  };

  return (
    <main
      className={`relative flex w-full flex-col font-sans text-[#eef0f2] ${
        previewBackground
          ? 'min-h-dvh overflow-x-hidden lg:h-dvh lg:overflow-hidden'
          : 'h-dvh overflow-hidden'
      }`}
    >
      {previewBackground && (
        <div className="absolute inset-0 bg-[#08090b]" aria-hidden="true" />
      )}

      {previewBackground && (
        <div
          data-testid="overlay-preview-controls"
          className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#08090b] px-3 py-1.5 sm:px-4"
        >
          <Link
            to="/live"
            viewTransition
            className={`inline-flex min-h-11 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-xs border border-white/20 bg-[#171b22] px-2.5 py-1 text-xs font-bold text-white transition-colors duration-150 hover:border-white/35 hover:bg-[#202631] active:bg-[#252b36] ${FOCUS_RING_CLASS}`}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Live Timing</span>
            <kbd className="hidden rounded-xs border border-white/15 bg-[#08090b] px-1.5 py-0.5 font-mono text-[10px] font-bold text-neutral-300 sm:inline">
              ESC
            </kbd>
          </Link>

          <div
            role="group"
            aria-label="OBS layout preset"
            data-testid="overlay-layout-preset-bar"
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="mr-0.5 hidden text-[10px] font-black uppercase tracking-[0.14em] text-neutral-400 sm:inline">
              OBS Layout
            </span>
            {OVERLAY_LAYOUT_PRESETS.map((preset) => {
              const isSelected = layout === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`preset-layout-${preset.id}`}
                  title={preset.title}
                  onClick={() => selectLayout(preset.id)}
                  className={`min-h-11 sm:min-h-8 cursor-pointer rounded-xs border px-3 py-1 text-[11px] font-black uppercase tracking-wider transition-colors duration-150 active:bg-white/[0.22] ${FOCUS_RING_CLASS} ${
                    isSelected
                      ? 'border-white/45 bg-[#252b36] text-white'
                      : 'border-white/12 bg-[#171b22] text-neutral-300 hover:border-white/30 hover:bg-[#1f242e] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={copyObsUrl}
            className={`inline-flex min-h-11 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-xs border px-3 py-1 text-xs font-black uppercase tracking-wider transition-colors duration-150 ${FOCUS_RING_CLASS} ${
              copied
                ? 'border-emerald-400/60 bg-emerald-700 text-white active:bg-emerald-800'
                : 'border-red-400/40 bg-[#e10600] text-white hover:bg-[#bd0500] active:bg-[#9e0400]'
            }`}
          >
            {copied ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <Copy size={13} aria-hidden="true" />
            )}
            <span>{copied ? 'Copied OBS URL' : 'Copy OBS URL'}</span>
          </button>
        </div>
      )}

      <div
        data-testid={`overlay-canvas-${layout}`}
        className="relative z-10 flex min-h-0 flex-1 flex-col gap-[1vh] p-[1.2vh] sm:p-[1.5vh]"
      >
        {layout === 'tower' ? (
          <div className="flex min-h-0 flex-1 gap-[1.2vh]">
            <section
              data-testid="overlay-timing-tower"
              className="ov-panel flex h-full w-full shrink-0 flex-col overflow-hidden sm:w-[clamp(21rem,26vw,26rem)]"
            >
              {flagState.isAlert && (
                <div
                  data-testid="overlay-tower-flag-bar"
                  className="h-[3px] w-full shrink-0 transition-colors duration-150"
                  style={{ backgroundColor: flagState.accentHex }}
                  aria-hidden="true"
                />
              )}

              <header className="shrink-0 border-b border-white/10 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className="h-5 w-1.5 shrink-0 -skew-x-12"
                    style={{
                      backgroundColor: flagState.isAlert ? flagState.accentHex : '#e10600',
                    }}
                    aria-hidden="true"
                  />
                  <h1 className="min-w-0 flex-1 truncate text-[clamp(14px,1.65vh,20px)] font-black italic uppercase leading-none tracking-tight text-white">
                    {sessionTitle}
                  </h1>
                  {hasLapOrQPart && (
                    <span
                      data-testid="overlay-lap-pill"
                      className={`bc-chip shrink-0 border px-2 py-0.5 text-[clamp(10px,1.05vh,12.5px)] font-black italic uppercase leading-none tracking-[0.08em] tabular-nums ${
                        liveData.isLiveSession && !isFinished
                          ? 'border-transparent bg-[#e10600] text-white'
                          : 'border-white/20 bg-white/[0.1] text-neutral-100'
                      }`}
                    >
                      {lapLabel}
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div
                    data-testid="overlay-track-status-pill"
                    data-flag-kind={flagState.kind}
                    className={`lt-flag flex items-center gap-1.5 border px-2.5 py-1 text-[clamp(10.5px,1.1vh,13px)] font-black italic uppercase leading-none tracking-[0.08em] transition-colors duration-150 ${flagState.pillClass}`}
                  >
                    <Flag size={12} aria-hidden="true" />
                    <span>{flagState.label}</span>
                  </div>
                  <OverlayClock
                    clock={liveData.clock}
                    isFinished={isFinished}
                    isPaused={isPaused}
                    compact
                  />
                </div>
              </header>

              {renderTowerBody()}

              {hasRaceControlMessage && latestMessage && (
                <footer className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-[#11141a] px-3 py-1.5">
                  <span
                    data-testid="overlay-rc-badge"
                    className={`shrink-0 rounded-xs border px-1.5 py-0.5 text-[10px] font-black uppercase leading-none tracking-[0.1em] ${rcBadge.badgeClass}`}
                  >
                    {rcBadge.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[clamp(11px,1.05vh,13px)] font-bold text-white">
                    {latestMessage.msg}
                  </span>
                </footer>
              )}
            </section>

            {previewBackground && (
              <div
                data-testid="overlay-transparent-zone-guide"
                className="hidden min-w-0 flex-1 flex-col items-center justify-center gap-2.5 border border-dashed border-white/15 bg-[#0e1116]/45 p-6 text-center sm:flex"
              >
                <p className="text-lg font-black italic uppercase tracking-[0.06em] text-white">
                  Transparent OBS Video Zone · 1920×1080
                </p>
                <p className="max-w-[44ch] text-xs font-semibold leading-relaxed text-neutral-300">
                  77% open canvas for your camera, co-stream, or live F1 race feed.
                </p>
                <code className="rounded-xs border border-white/10 bg-[#0b0d10] px-3 py-1.5 font-mono text-xs font-bold text-[#eef0f2]">
                  {cleanObsUrl}
                </code>
              </div>
            )}
          </div>
        ) : layout === 'map' ? (
          <>
            {renderBroadcastHeader()}
            <div className="flex min-h-0 flex-1 flex-col">{renderCircuitMap()}</div>
            {renderRaceControlFooter()}
          </>
        ) : (
          <>
            {renderBroadcastHeader()}
            <div className="flex min-h-0 flex-1 flex-col gap-[1vh] lg:flex-row">
              <section
                data-testid="overlay-timing-tower"
                className="ov-panel flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:w-[clamp(20rem,28vw,27rem)] lg:flex-none"
              >
                {flagState.isAlert && (
                  <div
                    data-testid="overlay-tower-flag-bar"
                    className="h-[3px] w-full shrink-0 transition-colors duration-150"
                    style={{ backgroundColor: flagState.accentHex }}
                    aria-hidden="true"
                  />
                )}
                {renderTowerBody()}
              </section>
              {renderCircuitMap()}
            </div>
            {renderRaceControlFooter()}
          </>
        )}
      </div>
    </main>
  );
};

export default OverlayLivePage;
