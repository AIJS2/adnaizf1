import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Play,
  Pause,
  RotateCcw,
  Gauge,
  Zap,
  ChevronDown,
  Radio,
  Sliders,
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
      <div className="bg-neutral-950/90 border border-white/10 rounded-lg p-2.5 text-center">
        <span className="text-[9px] font-mono font-black uppercase text-neutral-400 block">
          {isActiveAeroEra ? 'Active Aero' : 'DRS'}
        </span>
        <span
          className={`text-xs font-black font-mono uppercase px-2 py-0.5 rounded inline-block mt-1 ${
            drsActive ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-neutral-400'
          }`}
        >
          {drsActive ? (isActiveAeroEra ? 'STRAIGHT' : 'ACTIVE') : (isActiveAeroEra ? 'CORNER' : 'OFF')}
        </span>
      </div>
    );
  }

  if (rpm !== null) {
    return (
      <div className="bg-neutral-950/90 border border-white/10 rounded-lg p-2.5 text-center">
        <span className="text-[9px] font-mono font-black uppercase text-neutral-400 block">
          Engine RPM
        </span>
        <span className="text-lg font-black font-mono text-white telemetry-readout mt-0.5 inline-block">
          {rpm.toLocaleString()}
        </span>
      </div>
    );
  }

  return (
    <div className="bg-neutral-950/90 border border-white/10 rounded-lg p-2.5 text-center">
      <span className="text-[9px] font-mono font-black uppercase text-neutral-400 block">
        {isActiveAeroEra ? 'Active Aero' : 'DRS'}
      </span>
      <span className="text-xs font-black font-mono uppercase px-2 py-0.5 rounded inline-block mt-1 text-neutral-500">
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
  const { data: races = [] } = useQuery<Race[]>({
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
    <div className="relative min-h-screen bg-tarmac text-white font-sans">
      <div className="fixed inset-0 bg-linear-to-b from-red-900/10 via-neutral-950/80 to-neutral-950 pointer-events-none" />

      <div className="relative w-full max-w-[1720px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        {/* TOP INTEGRATED GHOST TELEMETRY COMMAND RIBBON */}
        <section className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 pb-5 mb-5 border-b border-white/10">
            <div>
              <div className="inline-flex items-center gap-2 bg-red-600/15 border border-red-500/35 text-red-400 text-[11px] font-mono font-black uppercase tracking-widest px-3 py-1 rounded-sm mb-2">
                <Zap size={13} /> CH-07 // TELEMETRY REPLAY ENGINE
              </div>
              <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white uppercase italic font-display">
                Ghost <span className="text-red-500">Race</span>
              </h1>
              <p className="text-neutral-400 mt-1 text-xs sm:text-sm max-w-xl">
                Synchronous head-to-head lap replay. Watch two drivers race each other over the exact circuit
                geometry with real-time speed, throttle, brake, and gear instrumentation.
              </p>
            </div>

            {/* Quick presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono font-black text-neutral-400 uppercase tracking-wider mr-1">
                Top Duels:
              </span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePreset(p.a, p.b)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    driverA === p.a && driverB === p.b
                      ? 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                      : 'bg-neutral-950 border border-white/10 text-neutral-300 hover:text-white hover:border-red-500/40'
                  }`}
                >
                  {p.a} vs {p.b}
                </button>
              ))}
            </div>
          </div>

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
                  className="appearance-none w-full bg-neutral-950/90 border border-white/10 hover:border-red-500/40 rounded-xl px-4 py-2.5 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-red-500/60"
                >
                  {races.map((r) => (
                    <option key={r.round} value={r.round}>
                      R{String(r.round).padStart(2, '0')} · {r.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ghost-driver-a" className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Driver 1 (Car A)
              </label>
              <div className="relative">
                <select
                  id="ghost-driver-a"
                  value={driverA}
                  onChange={(e) => {
                    setDriverA(e.target.value);
                    setProgress(0);
                  }}
                  className="appearance-none w-full bg-neutral-950/90 border border-white/10 hover:border-red-500/40 rounded-xl px-4 py-2.5 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-red-500/60"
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
                <ChevronDown
                  size={16}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ghost-driver-b" className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Driver 2 (Car B)
              </label>
              <div className="relative">
                <select
                  id="ghost-driver-b"
                  value={driverB}
                  onChange={(e) => {
                    setDriverB(e.target.value);
                    setProgress(0);
                  }}
                  className="appearance-none w-full bg-neutral-950/90 border border-white/10 hover:border-red-500/40 rounded-xl px-4 py-2.5 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-red-500/60"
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
                <ChevronDown
                  size={16}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* SPLIT TELEMETRY REPLAY STUDIO: CIRCUIT ARENA + TRANSPORT DOCK (7 COLS) & SIDE-BY-SIDE DUAL COCKPIT RACK (5 COLS) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Columns: Widescreen Circuit Map + Integrated Transport Scrubber Dock */}
          <div className="xl:col-span-7 pit-panel rounded-2xl p-5 relative overflow-hidden flex flex-col justify-between">
            <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />

            {/* Map Top Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 text-xs">
              <div className="flex items-center gap-2">
                <Radio
                  size={14}
                  className={`${isSimulated ? 'text-amber-400' : 'text-emerald-400'} ${isPlaying ? 'motion-safe:animate-pulse' : ''}`}
                />
                <span className="font-bold text-white">
                  {sourceLabel}
                </span>
                <span className="text-neutral-400 hidden sm:inline font-mono text-[11px]">
                  · {circuitGeom?.name || activeRace?.circuit || 'Circuit'} ({telemetryPoints.length} points)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={showCorners}
                  data-testid="toggle-ghost-turns"
                  onClick={() => setShowCorners((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                    showCorners
                      ? 'border-red-500/40 bg-red-600/15 text-red-300'
                      : 'border-white/10 bg-neutral-950/90 text-neutral-400 hover:border-white/25 hover:text-white'
                  }`}
                  title={showCorners ? 'Hide corner numbers' : 'Show corner numbers'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      showCorners ? 'bg-red-400' : 'bg-neutral-500'
                    }`}
                    aria-hidden="true"
                  />
                  {showCorners ? 'Turns: ON' : 'Turns: OFF'}
                </button>
                <div className="flex items-center gap-2 font-mono text-[11px] text-neutral-300 bg-neutral-950/90 border border-white/10 px-3 py-1 rounded-lg">
                  <span>Lap {Math.round(progress * 100)}%</span>
                  <span className="text-neutral-600">·</span>
                  <span>{currentDistance}m</span>
                  {elapsedSec !== null && (
                    <>
                      <span className="text-neutral-600">·</span>
                      <span>{elapsedSec.toFixed(2)}s</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* SVG Track View */}
            <div className="w-full flex-1 min-h-[320px] sm:min-h-[380px] bg-tarmac pit-grid-bg rounded-xl border border-white/10 flex items-center justify-center p-3 relative overflow-hidden">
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
                    className={isPlaying ? 'motion-safe:animate-pulse' : undefined}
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
                    fontSize={Math.max(10, trackDimensions.width * 0.016)}
                    fontWeight="900"
                    fontFamily="monospace"
                    className="pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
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
                    className={isPlaying ? 'motion-safe:animate-pulse' : undefined}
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
                    fontSize={Math.max(11, trackDimensions.width * 0.017)}
                    fontWeight="900"
                    fontFamily="monospace"
                    className="pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                  >
                    {driverA}
                  </text>
                </g>
              </svg>
            </div>

            {/* Integrated Transport Scrubber & Playback Dock */}
            <div className="mt-4 pt-4 border-t border-white/10">
              <div className="mb-3">
                <div className="flex justify-between items-center text-[11px] font-mono font-bold text-neutral-400 mb-1.5">
                  <span>LAP START</span>
                  <span className="text-white">SECTOR {progress < 0.33 ? '1' : progress < 0.66 ? '2' : '3'}</span>
                  <span>CHECKERED FLAG</span>
                </div>
                <input
                  type="range"
                  aria-label="Replay lap progress"
                  min={0}
                  max={1}
                  step={0.001}
                  value={progress}
                  onChange={handleScrubberChange}
                  className="w-full h-2.5 bg-neutral-950 rounded-lg appearance-none cursor-pointer accent-red-600 border border-neutral-800 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-red-600 text-white hover:bg-red-500 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
                  >
                    {isPlaying ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}
                    {isPlaying ? 'Pause Replay' : 'Play Ghost Lap'}
                  </button>

                  <button
                    type="button"
                    onClick={resetReplay}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-neutral-950 border border-white/10 text-neutral-300 hover:text-white hover:border-neutral-700 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5" role="group" aria-label="Telemetry sync mode">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-neutral-400">Sync:</span>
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
                        className={`min-h-8 px-2.5 py-1.5 rounded-md text-xs font-mono font-bold cursor-pointer transition-colors ${
                          syncMode === mode.id
                            ? 'bg-red-600 text-white'
                            : 'bg-neutral-950 border border-white/10 text-neutral-300 hover:text-white'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2" role="group" aria-label="Playback speed">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-neutral-400">Speed:</span>
                    {[0.5, 1, 2, 4].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        aria-pressed={playbackSpeed === spd}
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`min-h-8 min-w-9 px-2.5 py-1.5 rounded-md text-xs font-mono font-bold cursor-pointer transition-colors ${
                          playbackSpeed === spd
                            ? 'bg-red-600 text-white'
                            : 'bg-neutral-950 border border-white/10 text-neutral-300 hover:text-white'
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

          {/* Right 5 Columns: Side-by-Side Dual Cockpit Telemetry Rack */}
          <div className="xl:col-span-5 flex flex-col gap-5">
            {/* Live Head-to-Head Speed Delta Pod */}
            <div className="pit-panel rounded-2xl p-5 relative overflow-hidden">
              <div
                className="h-1 w-full absolute top-0 left-0 right-0"
                style={{ background: `linear-gradient(90deg, ${colorA} 0%, ${colorB} 100%)` }}
                aria-hidden="true"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Gauge size={16} className="text-red-500" />
                  <span className="text-xs font-mono font-black uppercase tracking-widest text-neutral-300">
                    Instantaneous Speed Delta
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-neutral-950 border border-white/10 px-3 py-1 rounded-lg">
                    <span className="text-[11px] font-bold text-neutral-400">Delta:</span>
                    <span
                      className={`text-sm font-black font-mono telemetry-readout ${
                        speedDelta > 0
                          ? 'text-emerald-400'
                          : speedDelta < 0
                          ? 'text-rose-400'
                          : 'text-neutral-300'
                      }`}
                    >
                      {speedDelta > 0 ? `+${speedDelta}` : speedDelta} km/h
                    </span>
                  </div>
                  {timeDeltaSec !== null && (
                    <div className="flex items-center gap-1.5 bg-neutral-950 border border-white/10 px-2.5 py-1 rounded-lg">
                      <span className="text-[11px] font-bold text-neutral-400">Gap:</span>
                      <span
                        className={`text-xs font-black font-mono telemetry-readout ${
                          timeDeltaSec > 0
                            ? 'text-emerald-400'
                            : timeDeltaSec < 0
                            ? 'text-rose-400'
                            : 'text-neutral-300'
                        }`}
                      >
                        {timeDeltaSec > 0 ? `+${timeDeltaSec.toFixed(3)}` : timeDeltaSec.toFixed(3)}s
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3 text-xs text-neutral-400 flex items-center gap-2">
                <Sliders size={13} className="text-cyan-400 shrink-0" />
                <span>
                  {isSimulated
                    ? 'Drag the scrubber slider anytime to inspect braking zones & corner apexes'
                    : 'Official car feed (~3.7 Hz, binary ON/OFF brake); lift-and-coast or brief brake stabs between ticks can read 0%.'}
                </span>
              </div>
            </div>

            {/* Side-by-Side Twin Cockpit Cards (Car A & Car B next to each other) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
              {/* Driver A Cockpit Card */}
              <div className="pit-panel rounded-2xl p-5 relative overflow-hidden flex flex-col justify-between">
                <div
                  className="absolute top-0 left-0 right-0 h-1.5"
                  style={{ backgroundColor: colorA }}
                />
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <DriverPortrait
                        codeOrName={driverA}
                        name={driverA}
                        teamColor={colorA}
                        variant="avatar"
                        decorative
                        className="w-9 h-9 shrink-0 ring-1 ring-white/20"
                      />
                      <span
                        className="w-3 h-3 rounded-full ring-2 ring-white/20 shrink-0"
                        style={{ backgroundColor: colorA }}
                        aria-hidden="true"
                      />
                      <div>
                        <span className="text-xl font-black tracking-tight text-white font-mono block leading-tight">
                          {driverA}
                        </span>
                        {lapMetaA && (
                          <span className="text-[10px] font-mono text-neutral-400 block">
                            {lapMetaA}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                      Ghost Car 1
                    </span>
                  </div>

                  <div className="bg-neutral-950/90 rounded-xl p-4 border border-white/10 mb-4 text-center">
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 block mb-1">
                      Speed
                    </span>
                    <div className="text-4xl font-black font-mono text-white tracking-tight telemetry-readout">
                      {speedA} <span className="text-xs font-bold text-neutral-400 uppercase">km/h</span>
                    </div>
                  </div>

                  <div className="space-y-3.5 mb-4">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono font-black uppercase tracking-wider mb-1">
                        <span className="text-emerald-400">Throttle</span>
                        <span className="text-white telemetry-readout">{throttleA}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-neutral-950 overflow-hidden border border-white/10">
                        <div
                          className="h-full bg-linear-to-r from-emerald-500 to-green-400 transition-all duration-75"
                          style={{ width: `${throttleA}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between items-center text-[10px] font-mono font-black uppercase tracking-wider mb-1">
                        <span className="inline-flex items-center gap-1.5 text-red-400">
                          Brake
                          {brakeA > 0 && (
                            <span className="px-1.5 py-0.5 rounded-xs bg-red-600/25 border border-red-500/50 text-red-300 text-[9px] leading-none">
                              BRAKING
                            </span>
                          )}
                        </span>
                        <span className="text-white telemetry-readout">{brakeA}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-neutral-950 overflow-hidden border border-white/10">
                        <div
                          className="h-full bg-linear-to-r from-red-600 to-rose-400 transition-all duration-75"
                          style={{ width: `${brakeA}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10">
                  <div className="bg-neutral-950/90 border border-white/10 rounded-lg p-2.5 text-center">
                    <span className="text-[9px] font-mono font-black uppercase text-neutral-400 block">Gear</span>
                    <span className="text-xl font-black font-mono text-white telemetry-readout">{gearA}</span>
                  </div>
                  <SecondaryTelemetryTile
                    hasDrsSignal={hasDrsSignal}
                    isActiveAeroEra={isActiveAeroEra}
                    drsActive={drsA}
                    rpm={rpmA}
                  />
                </div>
              </div>

              {/* Driver B Cockpit Card */}
              <div className="pit-panel rounded-2xl p-5 relative overflow-hidden flex flex-col justify-between">
                <div
                  className="absolute top-0 left-0 right-0 h-1.5"
                  style={{ backgroundColor: colorB }}
                />
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <DriverPortrait
                        codeOrName={driverB}
                        name={driverB}
                        teamColor={colorB}
                        variant="avatar"
                        decorative
                        className="w-9 h-9 shrink-0 ring-1 ring-white/20"
                      />
                      <span
                        className="w-3 h-3 rounded-full ring-2 ring-white/20 shrink-0"
                        style={{ backgroundColor: colorB }}
                        aria-hidden="true"
                      />
                      <div>
                        <span className="text-xl font-black tracking-tight text-white font-mono block leading-tight">
                          {driverB}
                        </span>
                        {lapMetaB && (
                          <span className="text-[10px] font-mono text-neutral-400 block">
                            {lapMetaB}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                      Ghost Car 2
                    </span>
                  </div>

                  <div className="bg-neutral-950/90 rounded-xl p-4 border border-white/10 mb-4 text-center">
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 block mb-1">
                      Speed
                    </span>
                    <div className="text-4xl font-black font-mono text-white tracking-tight telemetry-readout">
                      {speedB} <span className="text-xs font-bold text-neutral-400 uppercase">km/h</span>
                    </div>
                  </div>

                  <div className="space-y-3.5 mb-4">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono font-black uppercase tracking-wider mb-1">
                        <span className="text-emerald-400">Throttle</span>
                        <span className="text-white telemetry-readout">{throttleB}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-neutral-950 overflow-hidden border border-white/10">
                        <div
                          className="h-full bg-linear-to-r from-emerald-500 to-green-400 transition-all duration-75"
                          style={{ width: `${throttleB}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between items-center text-[10px] font-mono font-black uppercase tracking-wider mb-1">
                        <span className="inline-flex items-center gap-1.5 text-red-400">
                          Brake
                          {brakeB > 0 && (
                            <span className="px-1.5 py-0.5 rounded-xs bg-red-600/25 border border-red-500/50 text-red-300 text-[9px] leading-none">
                              BRAKING
                            </span>
                          )}
                        </span>
                        <span className="text-white telemetry-readout">{brakeB}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-neutral-950 overflow-hidden border border-white/10">
                        <div
                          className="h-full bg-linear-to-r from-red-600 to-rose-400 transition-all duration-75"
                          style={{ width: `${brakeB}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10">
                  <div className="bg-neutral-950/90 border border-white/10 rounded-lg p-2.5 text-center">
                    <span className="text-[9px] font-mono font-black uppercase text-neutral-400 block">Gear</span>
                    <span className="text-xl font-black font-mono text-white telemetry-readout">{gearB}</span>
                  </div>
                  <SecondaryTelemetryTile
                    hasDrsSignal={hasDrsSignal}
                    isActiveAeroEra={isActiveAeroEra}
                    drsActive={drsB}
                    rpm={rpmB}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GhostRacePage;
