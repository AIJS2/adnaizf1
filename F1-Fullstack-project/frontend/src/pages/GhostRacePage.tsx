import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Play,
  Pause,
  RotateCcw,
  Gauge,
  Radio,
} from 'lucide-react';
import { API_URL } from '../config';
import { DriverStatsInfo, Race, TelemetryDataPoint } from '../types/f1';
import { getCircuitGeometry, sampleCircuitPosition, CircuitGeometry } from '../data/circuitPaths';
import { getCircuitCorners } from '../data/circuitCorners';
import { getDriverColor, DRIVER_TEAM_COLORS_2026 } from '../data/teamData';
import { DriverPortrait } from '../components/ui/F1Media';
import { CircuitCornerMarkers } from '../components/ui/CircuitCornerMarkers';
import {
  buildDriverTimeAxis,
  generateDemoTelemetry,
  GhostDriverSample,
  hasActiveDrsChannel,
  isBinaryBrakeChannel,
  sampleGhostAtTime,
  sampleTelemetryAtProgress,
} from '../utils/ghostRaceData';
import { resolveNextRace } from '../utils/nextRace';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CURRENT_YEAR = new Date().getFullYear();

function formatDriverLapMeta(info?: DriverStatsInfo): string | null {
  if (!info) return null;
  const parts: string[] = [];
  if (typeof info.lap_number === 'number' && info.lap_number > 0) {
    parts.push(`Lap ${info.lap_number}`);
  }
  if (info.lap_time) {
    parts.push(info.lap_time);
  }
  if (info.compound && info.compound !== 'UNKNOWN') {
    parts.push(info.compound);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const SecondaryTelemetryTile: React.FC<{
  hasDrsSignal: boolean;
  isActiveAeroEra: boolean;
  drsActive: boolean;
  rpm: number | null;
}> = ({ hasDrsSignal, isActiveAeroEra, drsActive, rpm }) => {
  if (hasDrsSignal) {
    return (
      <div className="p-1.5 sm:p-2 text-center min-w-0">
        <span className="text-[9px] font-mono font-black uppercase tracking-normal sm:tracking-wider text-neutral-400 block">
          {isActiveAeroEra ? 'Active Aero' : 'DRS'}
        </span>
        <span
          className={`text-[11px] font-black font-mono uppercase px-1.5 py-0.5 rounded-xs inline-block mt-0.5 tabular-nums ${
            drsActive ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35' : 'text-neutral-400'
          }`}
        >
          {drsActive ? (isActiveAeroEra ? 'STRAIGHT' : 'ACTIVE') : (isActiveAeroEra ? 'CORNER' : 'OFF')}
        </span>
      </div>
    );
  }

  if (rpm !== null) {
    return (
      <div className="p-1.5 sm:p-2 text-center min-w-0">
        <span className="text-[9px] font-mono font-black uppercase tracking-normal sm:tracking-wider text-neutral-400 block">
          Engine RPM
        </span>
        <span className="text-sm sm:text-base font-black font-mono text-chalk telemetry-readout tabular-nums mt-0.5 inline-block pr-0.5">
          {rpm.toLocaleString()}
        </span>
      </div>
    );
  }

  return (
    <div className="p-1.5 sm:p-2 text-center min-w-0">
      <span className="text-[9px] font-mono font-black uppercase tracking-normal sm:tracking-wider text-neutral-400 block">
        {isActiveAeroEra ? 'Active Aero' : 'DRS'}
      </span>
      <span className="text-[11px] font-black font-mono uppercase px-1.5 py-0.5 rounded-xs inline-block mt-0.5 text-neutral-500">
        N/A
      </span>
    </div>
  );
};

const PRESETS = [
  { a: 'VER', b: 'NOR', label: 'Verstappen vs Norris' },
  { a: 'LEC', b: 'HAM', label: 'Leclerc vs Hamilton' },
  { a: 'PIA', b: 'RUS', label: 'Piastri vs Russell' },
  { a: 'ALO', b: 'SAI', label: 'Alonso vs Sainz' },
];

const GhostRacePage: React.FC = () => {
  useDocumentTitle('Ghost Race Replay');
  // Calendar data for round/circuit selector
  const {
    data: races = [],
    isLoading: racesLoading,
    isError: racesError,
    refetch: refetchRaces,
  } = useQuery<Race[]>({
    queryKey: ['races', CURRENT_YEAR],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_URL}/api/races/${CURRENT_YEAR}`, { signal });
      if (!res.ok) throw new Error('Failed to load races');
      const data = await res.json();
      return Array.isArray(data) ? data : (Array.isArray(data?.races) ? data.races : []);
    },
  });

  const nextRace = useMemo(() => resolveNextRace(races), [races]);
  // Default to latest completed round (has real telemetry), else nextRace or 1
  const [selectedRound, setSelectedRound] = useState<number>(1);
  const initializedRoundRef = useRef(false);

  useEffect(() => {
    if (initializedRoundRef.current || races.length === 0) return;
    const completed = races.filter((r) => {
      const status = String(r.status || '').trim().toLowerCase();
      return status === 'finished' || status === 'completed';
    });
    if (completed.length > 0 && completed[completed.length - 1]?.round) {
      initializedRoundRef.current = true;
      setSelectedRound(Number(completed[completed.length - 1].round));
      return;
    }
    if (nextRace && nextRace.round) {
      initializedRoundRef.current = true;
      setSelectedRound(Number(nextRace.round));
    } else if (races[0]?.round) {
      initializedRoundRef.current = true;
      setSelectedRound(Number(races[0].round));
    }
  }, [nextRace, races]);

  const activeRace = useMemo(
    () => races.find((r) => Number(r.round) === Number(selectedRound)) ?? null,
    [races, selectedRound],
  );

  // Drivers
  const [driverA, setDriverA] = useState<string>('VER');
  const [driverB, setDriverB] = useState<string>('NOR');

  // Available drivers for the round
  const { data: availableDrivers = [] } = useQuery<{ abbreviation: string; full_name: string; team_name: string }[]>({
    queryKey: ['telemetry-drivers', CURRENT_YEAR, selectedRound],
    queryFn: async ({ signal }) => {
      try {
        const res = await fetch(`${API_URL}/api/telemetry-drivers/${CURRENT_YEAR}/${selectedRound}`, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    staleTime: 60000,
  });

  // Circuit geometry
  const circuitGeom = useMemo<CircuitGeometry | null>(() => {
    return getCircuitGeometry({
      round: selectedRound,
      name: activeRace?.circuit ?? activeRace?.name,
      location: activeRace?.location,
      country: activeRace?.country,
    });
  }, [selectedRound, activeRace]);

  // Telemetry Query
  const {
    data: realTelemetryData,
  } = useQuery<{
    drivers: string[];
    driver_info: Record<string, DriverStatsInfo>;
    telemetry: TelemetryDataPoint[];
    source?: string;
  } | null>({
    queryKey: ['ghost-telemetry', CURRENT_YEAR, selectedRound, driverA, driverB],
    queryFn: async ({ signal }) => {
      if (!driverA || !driverB || driverA === driverB) return null;
      const res = await fetch(
        `${API_URL}/api/telemetry/${CURRENT_YEAR}/${selectedRound}?drivers=${driverA},${driverB}`,
        { signal },
      );
      if (!res.ok) throw new Error('Telemetry not available');
      const data = await res.json();
      if (!data || !Array.isArray(data.telemetry) || data.telemetry.length === 0) {
        throw new Error('No telemetry points');
      }
      return data;
    },
    retry: 1,
  });

  // Synthetic fallback when API has no telemetry for this session
  const telemetryPoints: TelemetryDataPoint[] = useMemo(() => {
    if (realTelemetryData && realTelemetryData.telemetry.length > 10) {
      return realTelemetryData.telemetry;
    }
    // Fallback synthesis over circuit geometry or generic circle
    if (!circuitGeom) return [];
    const sampleA: GhostDriverSample = {
      code: driverA,
      name: driverA,
      team: DRIVER_TEAM_COLORS_2026[driverA]?.team || 'Team A',
      baseColor: getDriverColor(driverA),
    };
    const sampleB: GhostDriverSample = {
      code: driverB,
      name: driverB,
      team: DRIVER_TEAM_COLORS_2026[driverB]?.team || 'Team B',
      baseColor: getDriverColor(driverB),
    };
    return generateDemoTelemetry(circuitGeom, sampleA, sampleB, 350);
  }, [realTelemetryData, circuitGeom, driverA, driverB]);

  const isSimulated = !realTelemetryData || realTelemetryData.telemetry.length === 0;

  // Replay State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0); // 0.0 to 1.0
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1); // 0.5x, 1x, 2x, 4x
  const [syncMode, setSyncMode] = useState<'time' | 'distance'>('time');
  const [showCorners, setShowCorners] = useState<boolean>(true);

  const isBinaryBrake = useMemo(
    () => isBinaryBrakeChannel(telemetryPoints, [driverA, driverB]),
    [telemetryPoints, driverA, driverB],
  );

  const hasDrsSignal = useMemo(
    () => hasActiveDrsChannel(telemetryPoints, [driverA, driverB]),
    [telemetryPoints, driverA, driverB],
  );

  const axisA = useMemo(
    () => buildDriverTimeAxis(telemetryPoints, driverA, driverA),
    [telemetryPoints, driverA],
  );

  const axisB = useMemo(
    () => buildDriverTimeAxis(telemetryPoints, driverB, driverA),
    [telemetryPoints, driverB, driverA],
  );

  const totalLapTimeSec = useMemo(
    () => Math.max(axisA.totalTime, axisB.totalTime, 1),
    [axisA.totalTime, axisB.totalTime],
  );

  // Animation frame loop
  const lastTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const LAP_DURATION_MS = 25000; // Fallback 25s sweep for distance-locked mode

  useEffect(() => {
    if (!isPlaying) {
      lastTimeRef.current = null;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const animate = (timestamp: number) => {
      if (lastTimeRef.current !== null) {
        const delta = timestamp - lastTimeRef.current;
        const progressIncrement =
          syncMode === 'time'
            ? ((delta / 1000) * playbackSpeed) / totalLapTimeSec
            : delta / (LAP_DURATION_MS / playbackSpeed);
        setProgress((prev) => {
          const next = prev + progressIncrement;
          if (next >= 1) {
            return 0; // Loop lap
          }
          return next;
        });
      }
      lastTimeRef.current = timestamp;
      rafRef.current = requestAnimationFrame(animate);
    };

    rafRef.current = requestAnimationFrame(animate);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, playbackSpeed, syncMode, totalLapTimeSec]);

  // Physics-accurate real-time race or distance-locked telemetry sampling
  const { currentSample, progressA, progressB, elapsedSec } = useMemo(() => {
    if (syncMode === 'time') {
      const s = sampleGhostAtTime(
        telemetryPoints,
        axisA,
        axisB,
        driverA,
        driverB,
        progress,
        isBinaryBrake,
      );
      return {
        currentSample: s,
        progressA: s ? s.progressA : progress,
        progressB: s ? s.progressB : progress,
        elapsedSec: s ? s.elapsedSec : null,
      };
    }
    const s = sampleTelemetryAtProgress(telemetryPoints, progress, driverA, driverB, isBinaryBrake);
    return {
      currentSample: s,
      progressA: progress,
      progressB: progress,
      elapsedSec: null as number | null,
    };
  }, [syncMode, telemetryPoints, axisA, axisB, driverA, driverB, progress, isBinaryBrake]);

  // Static map coordinates & track viewbox (Y-flipped to match official Pit Wall orientation)
  const { viewBox, trackPathStr, trackPoints, trackDimensions, sfLine } = useMemo(() => {
    if (!circuitGeom || circuitGeom.points.length === 0) {
      return {
        viewBox: '0 0 1000 600',
        trackPathStr: '',
        trackPoints: [] as Array<{ x: number; y: number }>,
        trackDimensions: { width: 1000, height: 600, maxDim: 1000, yCenter: 600 },
        sfLine: null as { x1: number; y1: number; x2: number; y2: number } | null,
      };
    }

    const pts = circuitGeom.points;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }

    const width = maxX - minX || 1;
    const height = maxY - minY || 1;
    const maxDim = Math.max(width, height, 1);
    const padding = maxDim * 0.12;
    const yCenter = minY + maxY;

    const vb = `${minX - padding} ${minY - padding} ${width + padding * 2} ${height + padding * 2}`;
    const segments = new Array<string>(pts.length + 1);
    const flippedPts = new Array<{ x: number; y: number }>(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const fy = yCenter - pts[i].y;
      segments[i] = `${i === 0 ? 'M' : 'L'} ${pts[i].x} ${fy}`;
      flippedPts[i] = { x: pts[i].x, y: fy };
    }
    segments[pts.length] = 'Z';

    const sfPt = sampleCircuitPosition(circuitGeom, 0);
    const beforePt = sampleCircuitPosition(circuitGeom, 0.996);
    const afterPt = sampleCircuitPosition(circuitGeom, 0.004);
    let tx = afterPt.x - beforePt.x;
    let ty = (yCenter - afterPt.y) - (yCenter - beforePt.y);
    const tLen = Math.hypot(tx, ty) || 1;
    tx /= tLen;
    ty /= tLen;
    const nx = -ty;
    const ny = tx;
    const barR = Math.max(12, maxDim * 0.018) * 1.15;
    const sfY = yCenter - sfPt.y;

    return {
      viewBox: vb,
      trackPathStr: segments.join(' '),
      trackPoints: flippedPts,
      trackDimensions: { width, height, maxDim, yCenter },
      sfLine: {
        x1: sfPt.x - nx * barR,
        y1: sfY - ny * barR,
        x2: sfPt.x + nx * barR,
        y2: sfY + ny * barR,
      },
    };
  }, [circuitGeom]);

  const corners = useMemo(
    () =>
      getCircuitCorners({
        round: selectedRound,
        name: activeRace?.circuit ?? activeRace?.name,
        location: activeRace?.location,
        country: activeRace?.country,
      }),
    [selectedRound, activeRace],
  );

  const sampleFlipped = useCallback(
    (d: number) => {
      if (!circuitGeom) return { x: 500, y: 300 };
      const pt = sampleCircuitPosition(circuitGeom, d);
      return { x: pt.x, y: trackDimensions.yCenter - pt.y };
    },
    [circuitGeom, trackDimensions.yCenter],
  );

  // Dynamic 60fps car positions with smooth lateral separation when close on track
  const { carAPos, carBPos } = useMemo(() => {
    if (!circuitGeom || circuitGeom.points.length === 0) {
      return {
        carAPos: { x: 500, y: 300 },
        carBPos: { x: 500, y: 300 },
      };
    }

    const normalAt = (prog: number) => {
      const p = Math.max(0, Math.min(1, prog));
      const pBack = sampleFlipped((p - 0.004 + 1) % 1);
      const pFwd = sampleFlipped((p + 0.004) % 1);
      let tx = pFwd.x - pBack.x;
      let ty = pFwd.y - pBack.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      return { nx: -ty, ny: tx };
    };

    const pA = Math.max(0, Math.min(1, progressA));
    const pB = Math.max(0, Math.min(1, progressB));
    const centerA = sampleFlipped(pA);
    const centerB = sampleFlipped(pB);
    const nA = normalAt(pA);
    const nB = normalAt(pB);
    const lateral = Math.max(6, trackDimensions.maxDim * 0.0085);
    const rawDiff = Math.abs(pA - pB);
    const distAlong = Math.min(rawDiff, 1 - rawDiff);
    const overlapFactor =
      syncMode === 'distance' ? 1 : Math.max(0, Math.min(1, 1 - distAlong / 0.015));

    return {
      carAPos: {
        x: centerA.x + nA.nx * lateral * overlapFactor,
        y: centerA.y + nA.ny * lateral * overlapFactor,
      },
      carBPos: {
        x: centerB.x - nB.nx * lateral * overlapFactor,
        y: centerB.y - nB.ny * lateral * overlapFactor,
      },
    };
  }, [circuitGeom, progressA, progressB, syncMode, sampleFlipped, trackDimensions.maxDim]);

  // Telemetry metrics
  const currentDistance = currentSample?.distance ?? 0;
  const speedA = currentSample?.speedA ?? 0;
  const speedB = currentSample?.speedB ?? 0;
  const speedDelta = speedA - speedB;
  const timeDeltaSec = currentSample?.timeDeltaSec ?? null;

  const throttleA = currentSample?.throttleA ?? 0;
  const throttleB = currentSample?.throttleB ?? 0;

  const brakeA = currentSample?.brakeA ?? 0;
  const brakeB = currentSample?.brakeB ?? 0;

  const gearA = currentSample?.gearA ?? 1;
  const gearB = currentSample?.gearB ?? 1;

  const rpmA = currentSample?.rpmA ?? null;
  const rpmB = currentSample?.rpmB ?? null;

  const isActiveAeroEra = CURRENT_YEAR >= 2026;
  const drsA = currentSample?.drsA ?? false;
  const drsB = currentSample?.drsB ?? false;

  const lapMetaA = !isSimulated ? formatDriverLapMeta(realTelemetryData?.driver_info?.[driverA]) : null;
  const lapMetaB = !isSimulated ? formatDriverLapMeta(realTelemetryData?.driver_info?.[driverB]) : null;
  const sourceLabel = isSimulated
    ? 'Synthesized Physics Demo (official telemetry pending)'
    : realTelemetryData?.source === 'openf1'
    ? 'OpenF1 Official Car Telemetry (~3.7 Hz)'
    : realTelemetryData?.source === 'mixed'
    ? 'FastF1 + OpenF1 Official Telemetry'
    : 'FastF1 Official Session Telemetry';

  const colorA = getDriverColor(driverA);
  const baseColorB = getDriverColor(driverB);
  const altColorB = baseColorB === colorA ? getDriverColor(driverB, undefined, true) : baseColorB;
  const colorB = altColorB === colorA ? '#FACC15' : altColorB;

  // Scrubber scrub handler
  const handleScrubberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setProgress(val);
  };

  const handlePreset = (pA: string, pB: string) => {
    setDriverA(pA);
    setDriverB(pB);
    setProgress(0);
    setIsPlaying(false);
  };

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const resetReplay = useCallback(() => {
    setIsPlaying(false);
    setProgress(0);
  }, []);

  return (
    <div className="min-h-screen bg-tarmac text-chalk font-sans">
      <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        {/* TOP INTEGRATED GHOST TELEMETRY COMMAND RIBBON */}
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-5 sm:p-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 pb-5 mb-5 border-b border-white/10">
            <div>
              <span className="pit-kicker text-red-400 block mb-1.5">
                HEAD-TO-HEAD LAP REPLAY
              </span>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-chalk uppercase italic font-display pr-1.5">
                Ghost <span className="text-red-500 pr-1">Race</span>
              </h1>
              <p className="text-neutral-300 mt-1.5 text-xs sm:text-sm max-w-lg leading-relaxed">
                Synchronous head-to-head lap replay. Watch two drivers race each other over the exact circuit
                geometry with real-time speed, throttle, brake, and gear instrumentation.
              </p>
            </div>

            {/* Quick presets */}
            <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
              <span className="text-[10px] font-mono font-black text-neutral-400 uppercase tracking-widest mr-1">
                Top Duels:
              </span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePreset(p.a, p.b)}
                  className={`min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold transition-colors cursor-pointer ${
                    driverA === p.a && driverB === p.b
                      ? 'bg-red-600 text-white border border-red-500 active:bg-red-700'
                      : 'bg-[#08090b] border border-white/15 text-neutral-300 hover:text-chalk hover:border-white/30 active:bg-neutral-800'
                  }`}
                >
                  {p.a} vs {p.b}
                </button>
              ))}
            </div>
          </div>

          {racesError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xs border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
            >
              <span>Season calendar unavailable — using fallback circuit geometry.</span>
              <button
                type="button"
                onClick={() => {
                  void refetchRaces();
                }}
                className="min-h-11 sm:min-h-8 px-3 rounded-xs bg-amber-500/20 hover:bg-amber-500/30 active:bg-amber-500/40 border border-amber-400/40 text-amber-100 font-mono font-bold uppercase tracking-wider text-[10px] transition-colors cursor-pointer"
              >
                Retry Calendar
              </button>
            </div>
          )}

          {driverA === driverB && (
            <div
              role="status"
              className="mb-4 rounded-xs border border-amber-400/35 border-l-2 border-l-amber-400 bg-[#08090b] px-3 py-2 text-xs font-semibold text-amber-200"
            >
              Car A and Car B are set to the same driver ({driverA}). Pick two different drivers to compare official lap telemetry.
            </div>
          )}

          {/* Integrated Selectors + Telemetry Status Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ghost-round-select" className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Circuit / Grand Prix
              </label>
              <div className="relative">
                <select
                  id="ghost-round-select"
                  value={selectedRound}
                  onChange={(e) => {
                    setSelectedRound(Number(e.target.value));
                    setProgress(0);
                    setIsPlaying(false);
                  }}
                  className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm font-bold text-chalk cursor-pointer focus:outline-hidden focus:border-red-500 transition-colors tabular-nums"
                >
                  {races.length === 0 && (
                    <option value={selectedRound}>
                      {racesLoading ? 'Loading calendar…' : `Round ${selectedRound}`}
                    </option>
                  )}
                  {races.map((r) => (
                    <option key={r.round} value={r.round}>
                      R{String(r.round).padStart(2, '0')} · {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ghost-driver-a" className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5 flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-none shrink-0" style={{ backgroundColor: colorA }} aria-hidden="true" />
                <span>Driver 1 (Car A)</span>
              </label>
              <div className="relative">
                <select
                  id="ghost-driver-a"
                  value={driverA}
                  onChange={(e) => {
                    setDriverA(e.target.value);
                    setProgress(0);
                  }}
                  className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm font-bold text-chalk cursor-pointer focus:outline-hidden focus:border-red-500 transition-colors tabular-nums"
                >
                  {availableDrivers.length > 0
                    ? availableDrivers.map((d) => (
                        <option key={d.abbreviation} value={d.abbreviation}>
                          {d.abbreviation} - {d.full_name}
                        </option>
                      ))
                    : Object.keys(DRIVER_TEAM_COLORS_2026).map((code) => (
                        <option key={code} value={code}>
                          {code} - {DRIVER_TEAM_COLORS_2026[code].team}
                        </option>
                      ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ghost-driver-b" className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5 flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-none shrink-0" style={{ backgroundColor: colorB }} aria-hidden="true" />
                <span>Driver 2 (Car B)</span>
              </label>
              <div className="relative">
                <select
                  id="ghost-driver-b"
                  value={driverB}
                  onChange={(e) => {
                    setDriverB(e.target.value);
                    setProgress(0);
                  }}
                  className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm font-bold text-chalk cursor-pointer focus:outline-hidden focus:border-red-500 transition-colors tabular-nums"
                >
                  {availableDrivers.length > 0
                    ? availableDrivers.map((d) => (
                        <option key={d.abbreviation} value={d.abbreviation}>
                          {d.abbreviation} - {d.full_name}
                        </option>
                      ))
                    : Object.keys(DRIVER_TEAM_COLORS_2026).map((code) => (
                        <option key={code} value={code}>
                          {code} - {DRIVER_TEAM_COLORS_2026[code].team}
                        </option>
                      ))}
                </select>
              </div>
            </div>
          </div>
        </header>

        {/* SPLIT TELEMETRY REPLAY STUDIO: CIRCUIT ARENA + TRANSPORT DOCK (7 COLS) & SIDE-BY-SIDE DUAL COCKPIT RACK (5 COLS) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7 Columns: Widescreen Circuit Map + Integrated Transport Scrubber Dock */}
          <div className="xl:col-span-7 pit-panel rounded-xs p-4 sm:p-5 flex flex-col justify-between">
            {/* Map Top Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Radio
                  size={13}
                  className={`${isSimulated ? 'text-amber-400' : 'text-emerald-400'} shrink-0`}
                  aria-hidden="true"
                />
                <span className="font-bold text-chalk text-xs truncate">
                  {sourceLabel}
                </span>
                <span className="text-neutral-400 hidden sm:inline font-mono text-[11px] tabular-nums shrink-0">
                  · {circuitGeom?.name || activeRace?.circuit || 'Circuit'} ({telemetryPoints.length} points)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-pressed={showCorners}
                  data-testid="toggle-ghost-turns"
                  onClick={() => setShowCorners((prev) => !prev)}
                  className={`min-h-11 sm:min-h-8 inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-wider px-3 sm:px-2.5 rounded-xs border transition-colors cursor-pointer ${
                    showCorners
                      ? 'border-red-500/40 bg-red-600/20 text-red-300 active:bg-red-600/30'
                      : 'border-white/15 bg-[#08090b] text-neutral-400 hover:border-white/30 hover:text-chalk active:bg-neutral-800'
                  }`}
                  title={showCorners ? 'Hide corner numbers' : 'Show corner numbers'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-none ${
                      showCorners ? 'bg-red-500' : 'bg-neutral-500'
                    }`}
                    aria-hidden="true"
                  />
                  {showCorners ? 'Turns: ON' : 'Turns: OFF'}
                </button>
                <div className="min-h-8 inline-flex items-center gap-2 font-mono text-[11px] tabular-nums text-neutral-300 bg-[#08090b] border border-white/15 px-2.5 rounded-xs">
                  <span>Lap {Math.round(progress * 100)}%</span>
                  <span className="text-neutral-600" aria-hidden="true">·</span>
                  <span>{currentDistance}m</span>
                  {elapsedSec !== null && (
                    <>
                      <span className="text-neutral-600" aria-hidden="true">·</span>
                      <span>{elapsedSec.toFixed(2)}s</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* SVG Track View */}
            <div className="w-full flex-1 min-h-[300px] sm:min-h-[380px] bg-[#08090b] rounded-xs border border-white/10 flex items-center justify-center p-3 relative overflow-hidden">
              {!trackPathStr ? (
                <div className="text-center px-4 py-8">
                  <Radio size={28} className="mx-auto text-neutral-500 mb-2" aria-hidden="true" />
                  <p className="text-sm font-bold text-neutral-200">Circuit layout unavailable</p>
                  <p className="text-xs text-neutral-400 mt-1">
                    Select another Grand Prix round to load the circuit telemetry replay.
                  </p>
                </div>
              ) : (
              <svg
                viewBox={viewBox}
                className="w-full h-full max-h-[420px] overflow-visible"
              >
                <path
                  d={trackPathStr}
                  fill="none"
                  stroke="rgba(255,255,255,0.04)"
                  strokeWidth={trackDimensions.width * 0.04}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={trackPathStr}
                  fill="none"
                  stroke="#1c1f26"
                  strokeWidth={Math.max(12, trackDimensions.width * 0.018)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={trackPathStr}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={Math.max(1.5, trackDimensions.width * 0.002)}
                  strokeDasharray="4 8"
                  opacity={0.3}
                />

                {sfLine && (
                  <line
                    x1={sfLine.x1}
                    y1={sfLine.y1}
                    x2={sfLine.x2}
                    y2={sfLine.y2}
                    stroke="#ef4444"
                    strokeWidth={Math.max(3, trackDimensions.maxDim * 0.005)}
                    strokeLinecap="round"
                  />
                )}

                {showCorners && corners.length > 0 && (
                  <CircuitCornerMarkers
                    corners={corners}
                    trackPoints={trackPoints}
                    sample={sampleFlipped}
                    viewBox={viewBox}
                    tone="clean"
                    trackWidth={Math.max(12, trackDimensions.maxDim * 0.018)}
                    radius={Math.max(12, trackDimensions.maxDim * 0.019)}
                    showLeaderLines={false}
                  />
                )}

                {/* Ghost Car B */}
                <g transform={`translate(${carBPos.x}, ${carBPos.y})`}>
                  <circle
                    r={Math.max(14, trackDimensions.width * 0.024)}
                    fill={colorB}
                    opacity={0.25}
                  />
                  <circle
                    r={Math.max(7, trackDimensions.width * 0.012)}
                    fill={colorB}
                    stroke={brakeB > 0 ? '#ef4444' : '#ffffff'}
                    strokeWidth={Math.max(1.5, trackDimensions.width * (brakeB > 0 ? 0.004 : 0.002))}
                  />
                  {brakeB > 0 && (
                    <circle
                      r={Math.max(19, trackDimensions.width * 0.031)}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth={Math.max(2.5, trackDimensions.width * 0.004)}
                      opacity={0.9}
                    />
                  )}
                  <text
                    y={-Math.max(12, trackDimensions.width * 0.02)}
                    textAnchor="middle"
                    fill="#ffffff"
                    paintOrder="stroke"
                    stroke="#08090b"
                    strokeWidth={Math.max(3, trackDimensions.width * 0.005)}
                    fontSize={Math.max(10, trackDimensions.width * 0.016)}
                    fontWeight="900"
                    fontFamily="monospace"
                    className="pointer-events-none"
                  >
                    {driverB}
                  </text>
                </g>

                {/* Ghost Car A */}
                <g transform={`translate(${carAPos.x}, ${carAPos.y})`}>
                  <circle
                    r={Math.max(16, trackDimensions.width * 0.026)}
                    fill={colorA}
                    opacity={0.35}
                  />
                  <circle
                    r={Math.max(8, trackDimensions.width * 0.013)}
                    fill={colorA}
                    stroke={brakeA > 0 ? '#ef4444' : '#ffffff'}
                    strokeWidth={Math.max(1.5, trackDimensions.width * (brakeA > 0 ? 0.004 : 0.002))}
                  />
                  {brakeA > 0 && (
                    <circle
                      r={Math.max(21, trackDimensions.width * 0.033)}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth={Math.max(2.5, trackDimensions.width * 0.004)}
                      opacity={0.95}
                    />
                  )}
                  <text
                    y={-Math.max(14, trackDimensions.width * 0.022)}
                    textAnchor="middle"
                    fill="#ffffff"
                    paintOrder="stroke"
                    stroke="#08090b"
                    strokeWidth={Math.max(3, trackDimensions.width * 0.005)}
                    fontSize={Math.max(11, trackDimensions.width * 0.017)}
                    fontWeight="900"
                    fontFamily="monospace"
                    className="pointer-events-none"
                  >
                    {driverA}
                  </text>
                </g>
              </svg>
              )}
            </div>

            {/* Integrated Transport Scrubber & Playback Dock */}
            <div className="mt-4 pt-4 border-t border-white/10">
              <div className="mb-3">
                <div className="flex justify-between items-center text-[10px] font-mono font-bold text-neutral-400 mb-1.5 uppercase tracking-wider tabular-nums">
                  <span>LAP START</span>
                  <span className="text-chalk">SECTOR {progress < 0.33 ? '1' : progress < 0.66 ? '2' : '3'}</span>
                  <span>CHECKERED FLAG</span>
                </div>
                <div className="relative flex items-center min-h-11">
                  <div className="pointer-events-none absolute inset-x-0 h-2 bg-[#08090b] border border-white/15 overflow-hidden">
                    <div
                      className="h-full bg-red-600"
                      style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="Replay lap progress"
                    min={0}
                    max={1}
                    step={0.001}
                    value={progress}
                    disabled={telemetryPoints.length === 0}
                    onChange={handleScrubberChange}
                    className="relative z-10 w-full h-11 bg-transparent cursor-pointer disabled:opacity-40 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    disabled={telemetryPoints.length === 0}
                    className="min-h-11 sm:min-h-9 inline-flex items-center gap-2 px-4 rounded-xs font-mono font-black uppercase tracking-wider text-xs bg-red-600 text-white hover:bg-red-500 active:bg-red-700 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause size={14} aria-hidden="true" /> : <Play size={14} fill="currentColor" aria-hidden="true" />}
                    {isPlaying ? 'Pause Replay' : 'Play Ghost Lap'}
                  </button>

                  <button
                    type="button"
                    onClick={resetReplay}
                    disabled={telemetryPoints.length === 0 && progress === 0}
                    className="min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 px-3 rounded-xs font-mono font-bold uppercase tracking-wider text-xs bg-[#08090b] border border-white/15 text-neutral-300 hover:text-chalk hover:border-white/30 active:bg-neutral-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={13} aria-hidden="true" /> Reset
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Telemetry sync mode">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-neutral-400">Sync:</span>
                    <div className="inline-flex items-center bg-[#08090b] border border-white/15 rounded-xs p-0.5">
                      {(
                        [
                          { id: 'time', label: 'Race Time' },
                          { id: 'distance', label: 'Same Meter' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          aria-pressed={syncMode === mode.id}
                          onClick={() => setSyncMode(mode.id)}
                          className={`min-h-11 sm:min-h-8 px-3 sm:px-2.5 rounded-xs text-[11px] font-mono font-bold tabular-nums cursor-pointer transition-colors ${
                            syncMode === mode.id
                              ? 'bg-red-600 text-white'
                              : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5" role="group" aria-label="Playback speed">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-neutral-400">Speed:</span>
                    <div className="inline-flex items-center bg-[#08090b] border border-white/15 rounded-xs p-0.5">
                      {[0.5, 1, 2, 4].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          aria-pressed={playbackSpeed === spd}
                          onClick={() => setPlaybackSpeed(spd)}
                          className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 px-2 rounded-xs text-[11px] font-mono font-bold tabular-nums cursor-pointer transition-colors ${
                            playbackSpeed === spd
                              ? 'bg-red-600 text-white'
                              : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Side-by-Side Dual Cockpit Telemetry Rack */}
          <div className="xl:col-span-5 flex flex-col gap-5">
            {/* Live Head-to-Head Speed Delta Pod */}
            <div className="pit-panel rounded-xs border-l-2 border-l-red-600 p-4 sm:p-5">
              <div className="flex items-center gap-2 mb-3">
                <Gauge size={15} className="text-red-500 shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono font-black uppercase tracking-widest text-chalk">
                  Instantaneous Speed Delta
                </span>
              </div>

              <div className="grid grid-cols-2 border border-white/10 rounded-xs divide-x divide-white/10 bg-[#08090b]">
                <div className="p-2.5 sm:p-3 text-center min-w-0">
                  <span className="block text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400">
                    Speed Delta
                  </span>
                  <span
                    className={`mt-1 block text-base sm:text-lg font-black font-mono telemetry-readout tabular-nums ${
                      speedDelta > 0
                        ? 'text-emerald-400'
                        : speedDelta < 0
                        ? 'text-red-400'
                        : 'text-chalk'
                    }`}
                  >
                    {speedDelta > 0 ? `+${speedDelta}` : speedDelta} km/h
                  </span>
                </div>
                <div className="p-2.5 sm:p-3 text-center min-w-0">
                  {timeDeltaSec !== null ? (
                    <>
                      <span className="block text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400">
                        Time Gap
                      </span>
                      <span
                        className={`mt-1 block text-base sm:text-lg font-black font-mono telemetry-readout tabular-nums ${
                          timeDeltaSec > 0
                            ? 'text-emerald-400'
                            : timeDeltaSec < 0
                            ? 'text-red-400'
                            : 'text-chalk'
                        }`}
                      >
                        {timeDeltaSec > 0 ? `+${timeDeltaSec.toFixed(3)}` : timeDeltaSec.toFixed(3)}s
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="block text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400">
                        Sync Mode
                      </span>
                      <span className="mt-1 block text-xs sm:text-sm font-black font-mono uppercase tracking-wider text-neutral-300">
                        Same Meter
                      </span>
                    </>
                  )}
                </div>
              </div>

              <p className="mt-3 pt-2.5 border-t border-white/10 text-[11px] text-neutral-400 leading-relaxed">
                {isSimulated
                  ? 'Drag the scrubber slider anytime to inspect braking zones & corner apexes.'
                  : 'Official car feed (~3.7 Hz, binary ON/OFF brake); lift-and-coast or brief brake stabs between ticks can read 0%.'}
              </p>
            </div>

            {/* Side-by-Side Twin Cockpit Cards (Car A & Car B next to each other) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  slot: 'Car 1',
                  code: driverA,
                  color: colorA,
                  speed: speedA,
                  throttle: throttleA,
                  brake: brakeA,
                  gear: gearA,
                  drs: drsA,
                  rpm: rpmA,
                  lapMeta: lapMetaA,
                },
                {
                  slot: 'Car 2',
                  code: driverB,
                  color: colorB,
                  speed: speedB,
                  throttle: throttleB,
                  brake: brakeB,
                  gear: gearB,
                  drs: drsB,
                  rpm: rpmB,
                  lapMeta: lapMetaB,
                },
              ].map((car) => (
                <div
                  key={car.slot}
                  className="pit-panel rounded-xs border-t-2 p-3.5 sm:p-4 flex flex-col justify-between"
                  style={{ borderTopColor: car.color }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <DriverPortrait
                          codeOrName={car.code}
                          name={car.code}
                          teamColor={car.color}
                          variant="avatar"
                          decorative
                          className="w-8 h-8 shrink-0"
                        />
                        <span className="text-lg sm:text-xl font-black tracking-tight text-chalk font-mono leading-tight tabular-nums">
                          {car.code}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400 bg-[#08090b] border border-white/10 px-1.5 py-0.5 rounded-xs shrink-0">
                        {car.slot}
                      </span>
                    </div>

                    {car.lapMeta && (
                      <p className="text-[10px] font-mono text-neutral-400 truncate tabular-nums mb-3">
                        {car.lapMeta}
                      </p>
                    )}

                    <div className="bg-[#08090b] rounded-xs px-3 py-3 border border-white/10 mb-3.5 text-center">
                      <span className="text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400 block mb-0.5">
                        Speed
                      </span>
                      <div className="text-2xl sm:text-3xl font-black font-mono text-chalk tracking-tight telemetry-readout tabular-nums">
                        {car.speed} <span className="text-xs font-bold text-neutral-400 uppercase">km/h</span>
                      </div>
                    </div>

                    <div className="space-y-3 mb-4">
                      <div>
                        <div className="flex justify-between text-[10px] font-mono font-black uppercase tracking-wider mb-1 tabular-nums">
                          <span className="text-emerald-400">Throttle</span>
                          <span className="text-chalk telemetry-readout">{car.throttle}%</span>
                        </div>
                        <div className="h-2 rounded-none bg-[#08090b] overflow-hidden border border-white/10">
                          <div
                            className="h-full bg-emerald-500 transition-[width] duration-75"
                            style={{ width: `${car.throttle}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center text-[10px] font-mono font-black uppercase tracking-wider mb-1 tabular-nums">
                          <span className="inline-flex items-center gap-1.5 text-red-400">
                            Brake
                            {car.brake > 0 && (
                              <span className="px-1.5 py-0.5 rounded-xs bg-red-600/25 border border-red-500/50 text-red-300 text-[9px] leading-none">
                                BRAKING
                              </span>
                            )}
                          </span>
                          <span className="text-chalk telemetry-readout">{car.brake}%</span>
                        </div>
                        <div className="h-2 rounded-none bg-[#08090b] overflow-hidden border border-white/10">
                          <div
                            className="h-full bg-red-600 transition-[width] duration-75"
                            style={{ width: `${car.brake}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 border border-white/10 rounded-xs divide-x divide-white/10 bg-[#08090b] mt-auto">
                    <div className="p-1.5 sm:p-2 text-center min-w-0">
                      <span className="text-[9px] font-mono font-black uppercase tracking-normal sm:tracking-wider text-neutral-400 block">
                        Gear
                      </span>
                      <span className="text-lg sm:text-xl font-black font-mono text-chalk telemetry-readout tabular-nums mt-0.5 inline-block">
                        {car.gear}
                      </span>
                    </div>
                    <SecondaryTelemetryTile
                      hasDrsSignal={hasDrsSignal}
                      isActiveAeroEra={isActiveAeroEra}
                      drsActive={car.drs}
                      rpm={car.rpm}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GhostRacePage;
