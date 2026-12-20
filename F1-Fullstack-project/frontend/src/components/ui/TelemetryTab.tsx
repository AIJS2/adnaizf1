// src/TelemetryTab
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { API_URL } from '../../config';
import { 
  RefreshCw, AlertTriangle, Zap, 
  Radio, Flag, ChevronLeft, ChevronRight, Crosshair
} from 'lucide-react';
import { teamColors, teamLogos, getDriverColor, getTeamLogoToneClass } from '../../data/teamData';
import { getCircuitSpec } from '../../data/circuitSpecs';
import { buildDriverStyles } from '../../utils/teammateColors';

import TrackDominationMap from './TrackDominationMap';
import SpeedChart from '../dashboard/SpeedChart';
import ThrottleChart from '../dashboard/ThrottleChart';
import TimeDeltaChart from '../dashboard/TimeDeltaChart';
import { TelemetryResponse } from '../../types/f1';

/** One entry of the `/api/telemetry-drivers/{year}/{round}` response. */
interface TelemetryDriverOption {
  abbreviation: string;
  full_name?: string;
  team_name?: string;
  /** Official race status from FastF1 results ("Lapped", "Did not start", ...). */
  status?: string;
}

/** Drivers classified as non-starters can never have lap telemetry. */
const isDidNotStart = (status?: string): boolean =>
  typeof status === 'string' && status.toLowerCase().includes('did not start');

const DEFAULT_DRIVERS = [
  'VER', 'HAD', 'NOR', 'PIA', 'LEC', 'HAM', 'RUS', 'ANT', 'ALO', 'STR',
  'ALB', 'SAI', 'GAS', 'COL', 'LAW', 'LIN', 'HUL', 'BOR', 'OCO', 'BEA',
  'PER', 'BOT', 'CAM'
];

const LapRuler = ({
  lap,
  setLap,
  maxLap,
}: {
  lap: string;
  setLap: React.Dispatch<React.SetStateAction<string>>;
  maxLap: number;
}) => {
  const safeMaxLap = Math.max(1, maxLap);
  const parsedLap = lap ? parseInt(lap, 10) : NaN;
  const currentLap = Number.isFinite(parsedLap) && parsedLap >= 1
    ? Math.min(safeMaxLap, parsedLap)
    : null;
  const [draftLap, setDraftLap] = useState<string>(lap);

  useEffect(() => {
    setDraftLap(lap);
  }, [lap]);

  useEffect(() => {
    if (Number.isFinite(parsedLap) && parsedLap > safeMaxLap) {
      setLap(safeMaxLap.toString());
    }
  }, [parsedLap, safeMaxLap, setLap]);

  const handleLapClick = (l: number) => setLap(Math.min(safeMaxLap, Math.max(1, l)).toString());
  const setFastest = () => setLap('');

  const handleManualLapChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraftLap(raw);
    if (raw.trim() === '') return;
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(safeMaxLap, Math.max(1, parsed));
      setLap(clamped.toString());
      if (clamped !== parsed) {
        setDraftLap(clamped.toString());
      }
    }
  };

  const handleManualLapBlur = () => {
    if (draftLap.trim() === '' && currentLap !== null) {
      setDraftLap(currentLap.toString());
    }
  };

  const getVisibleLaps = () => {
    const count = Math.min(5, safeMaxLap);
    if (!currentLap) return Array.from({ length: count }, (_, i) => i + 1);
    const start = Math.max(1, Math.min(safeMaxLap - count + 1, currentLap - 2));
    return Array.from({ length: count }, (_, i) => start + i);
  };

  const visibleLaps = getVisibleLaps();

  return (
    <div className="bg-[#08090b] border border-white/10 rounded-xs p-4 flex flex-col items-center relative w-full md:w-72 shrink-0">
      <div className="text-[11px] text-neutral-400 font-mono font-bold uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
        <Crosshair size={12} className="text-red-500" aria-hidden="true" /> Lap Selector
      </div>
      
      <div className="flex items-center justify-between w-full mb-3 px-1 h-16">
        <button 
          type="button"
          aria-label="Previous lap"
          disabled={!currentLap || currentLap <= 1}
          onClick={() => {
            setLap((prev) => {
              const cur = prev ? parseInt(prev, 10) : NaN;
              return Number.isFinite(cur) && cur > 1 ? Math.min(safeMaxLap, cur - 1).toString() : prev;
            });
          }}
          className="h-11 w-11 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-white hover:bg-neutral-800/80 active:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        
        <div className="flex-1 flex justify-center items-center gap-2 min-w-0">
          {!currentLap ? (
            <div className="text-2xl font-black tracking-widest text-chalk font-mono">
              FASTEST
            </div>
          ) : (
            <div className="flex items-end gap-1">
              {visibleLaps.map(l => {
                const isActive = l === currentLap;
                return (
                  <button
                    key={l}
                    type="button"
                    aria-label={`Select lap ${l}`}
                    aria-pressed={isActive}
                    onClick={() => handleLapClick(l)}
                    className={`min-h-11 min-w-8 flex flex-col items-center justify-end px-1.5 py-1 rounded-xs transition-colors cursor-pointer ${
                      isActive ? 'opacity-100' : 'opacity-60 hover:opacity-100 active:bg-white/[0.06]'
                    }`}
                  >
                    <span className={`text-[11px] mb-1.5 font-mono tabular-nums ${isActive ? 'text-red-400 font-black' : 'text-neutral-400 font-bold'}`}>
                      {l}
                    </span>
                    <span className={`w-1 rounded-none transition-[height,background-color] ${isActive ? 'h-8 bg-red-500' : 'h-3 bg-neutral-600'}`} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button 
          type="button"
          aria-label="Next lap"
          disabled={Boolean(currentLap && currentLap >= safeMaxLap)}
          onClick={() => {
            setLap((prev) => {
              const cur = prev ? parseInt(prev, 10) : NaN;
              const next = Number.isFinite(cur) && cur >= 1 ? Math.min(safeMaxLap, cur + 1) : 1;
              return next.toString();
            });
          }}
          className="h-11 w-11 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-white hover:bg-neutral-800/80 active:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      </div>

      {currentLap !== null && (
        <div className="flex items-center justify-center gap-2 mb-3 w-full max-w-[200px]">
          <label
            htmlFor="telemetry-manual-lap-input"
            className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400"
          >
            Lap
          </label>
          <input
            id="telemetry-manual-lap-input"
            type="number"
            min={1}
            max={safeMaxLap}
            inputMode="numeric"
            aria-label="Manual lap number"
            value={draftLap}
            onChange={handleManualLapChange}
            onBlur={handleManualLapBlur}
            className="w-16 min-h-11 sm:min-h-8 px-2 bg-[#0b0d10] border border-white/15 focus:border-red-500 focus:outline-hidden rounded-xs text-center text-xs font-mono font-bold text-chalk tabular-nums"
          />
          <span className="text-[10px] font-mono text-neutral-400 tabular-nums">/ {safeMaxLap}</span>
        </div>
      )}

      <div className="flex bg-[#0b0d10] border border-white/15 rounded-xs overflow-hidden p-0.5 w-full max-w-[200px]">
        <button 
          type="button"
          aria-pressed={!currentLap}
          onClick={setFastest}
          className={`flex-1 min-h-11 sm:min-h-8 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer ${!currentLap ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white hover:bg-white/[0.04] active:bg-white/[0.08]'}`}
        >
          FASTEST
        </button>
        <button 
          type="button"
          aria-pressed={Boolean(currentLap)}
          onClick={() => { if(!currentLap) setLap('1') }}
          className={`flex-1 min-h-11 sm:min-h-8 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer ${currentLap ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white hover:bg-white/[0.04] active:bg-white/[0.08]'}`}
        >
          MANUAL
        </button>
      </div>
    </div>
  );
};

interface TelemetryTabProps {
  year: string | number;
  round: string | number;
  raceInfo?: {
    location?: string;
    circuit?: string;
    country?: string;
    name?: string;
  } | null;
}

const MAX_COMPARISON_DRIVERS = 5;

const TelemetryTab = ({ year, round, raceInfo }: TelemetryTabProps) => {
  const [selectedDrivers, setSelectedDrivers] = useState<string[]>([]);
  const [availableDrivers, setAvailableDrivers] = useState<TelemetryDriverOption[]>([]);
  const [lap, setLap] = useState<string>('');
  
  const [loading, setLoading] = useState<boolean>(false);
  const [telemetryData, setTelemetryData] = useState<TelemetryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ driver: string; reason: string }[] | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!round || !year) return;
    let isMounted = true;
    const controller = new AbortController();
    fetch(`${API_URL}/api/telemetry-drivers/${year}/${round}`, { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (!isMounted) return;
        if (Array.isArray(data) && data.length > 0) {
          setAvailableDrivers(data);
          setSelectedDrivers([]); // No drivers selected initially
        } else {
          setAvailableDrivers(DEFAULT_DRIVERS.map(d => ({ abbreviation: d, full_name: d, team_name: '' })));
        }
      })
      .catch((err) => {
        if (!isMounted || err?.name === 'AbortError') return;
        setAvailableDrivers(DEFAULT_DRIVERS.map(d => ({ abbreviation: d, full_name: d, team_name: '' })));
      });
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [year, round]);

  const toggleDriver = (drv: string) => {
    setLimitNotice(null);
    if (selectedDrivers.includes(drv)) {
      setSelectedDrivers(selectedDrivers.filter(d => d !== drv));
    } else {
      if (selectedDrivers.length >= MAX_COMPARISON_DRIVERS) {
        setLimitNotice(`Maximum ${MAX_COMPARISON_DRIVERS} drivers can be compared at once.`);
        return;
      }
      setSelectedDrivers([...selectedDrivers, drv]);
    }
  };

  const fetchIdRef = React.useRef(0);
  const telemetryAbortRef = React.useRef<AbortController | null>(null);
  const hasRunRef = React.useRef(false);
  const selectedDriversRef = React.useRef<string[]>(selectedDrivers);
  const lapRef = React.useRef<string>(lap);
  const lapDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  selectedDriversRef.current = selectedDrivers;
  lapRef.current = lap;

  useEffect(() => {
    hasRunRef.current = false;
    if (lapDebounceRef.current) {
      clearTimeout(lapDebounceRef.current);
      lapDebounceRef.current = null;
    }
    telemetryAbortRef.current?.abort();
  }, [year, round]);

  useEffect(() => {
    return () => {
      if (lapDebounceRef.current) {
        clearTimeout(lapDebounceRef.current);
        lapDebounceRef.current = null;
      }
      telemetryAbortRef.current?.abort();
    };
  }, []);

  const executeTelemetryFetch = useCallback(async (driversToFetch: string[], lapToFetch: string) => {
    if (!round || !year || driversToFetch.length === 0) return;
    if (lapDebounceRef.current) {
      clearTimeout(lapDebounceRef.current);
      lapDebounceRef.current = null;
    }
    telemetryAbortRef.current?.abort();
    const controller = new AbortController();
    telemetryAbortRef.current = controller;
    const fetchId = ++fetchIdRef.current;

    setLoading(true);
    setError(null);
    setWarning(null);
    try {
      const lapQuery = lapToFetch ? `&lap=${lapToFetch}` : '';
      const url = `${API_URL}/api/telemetry/${year}/${round}?drivers=${driversToFetch.join(',')}${lapQuery}`;
      const res = await fetch(url, { signal: controller.signal });

      let data: TelemetryResponse | undefined;
      let rawText = '';
      try {
        rawText = await res.text();
        data = JSON.parse(rawText) as TelemetryResponse;
      } catch {
        throw new Error(`Invalid JSON response from backend: ${rawText.slice(0, 200)}`);
      }

      if (fetchId !== fetchIdRef.current) return;

      if (!res.ok) {
        throw new Error(data?.detail || data?.error || rawText || "Failed to fetch telemetry data.");
      }
      if (data?.error) throw new Error(data.error);

      // The endpoint answers with several partial shapes: a payload with no
      // `drivers`/`driver_info`/`telemetry` keys at all (just the unavailable
      // reasons), the "no drivers selected" envelope, and the full one. Keep
      // only the fields the render code actually reads, defaulted, so no
      // render path can trip over a missing key.
      const normalized = {
        ...data,
        drivers: Array.isArray(data?.drivers) ? data.drivers : [],
        driver_info: data?.driver_info ?? {},
        telemetry: Array.isArray(data?.telemetry) ? data.telemetry : [],
        unavailable_drivers: Array.isArray(data?.unavailable_drivers) ? data.unavailable_drivers : [],
        unavailable_reasons: data?.unavailable_reasons ?? {},
      } as TelemetryResponse & Required<Pick<TelemetryResponse, 'drivers' | 'driver_info' | 'telemetry' | 'unavailable_drivers' | 'unavailable_reasons'>>;
      setTelemetryData(normalized);
      if (normalized.unavailable_drivers.length) {
        setWarning(
          normalized.unavailable_drivers.map((drv: string) => ({
            driver: drv,
            reason: normalized.unavailable_reasons[drv] || 'No data available',
          })),
        );
      }
    } catch (err) {
      if (controller.signal.aborted || fetchId !== fetchIdRef.current) return;
      console.error("API Error:", err);
      setTelemetryData(null);
      setError(err instanceof Error && err.message === "Failed to fetch" ? "Network Error: Failed to connect to backend (check CORS or if backend is running)." : err instanceof Error ? err.message : String(err));
    } finally {
      if (fetchId === fetchIdRef.current) {
        setLoading(false);
      }
    }
  }, [year, round]);

  const executeTelemetryFetchRef = React.useRef(executeTelemetryFetch);
  executeTelemetryFetchRef.current = executeTelemetryFetch;

  const fetchTelemetry = useCallback(() => {
    const drivers = selectedDriversRef.current;
    if (!round || !year || drivers.length === 0) return;
    hasRunRef.current = true;
    void executeTelemetryFetchRef.current(drivers, lapRef.current);
  }, [year, round]);

  useEffect(() => {
    if (!hasRunRef.current || selectedDriversRef.current.length === 0) return;
    if (lapDebounceRef.current) {
      clearTimeout(lapDebounceRef.current);
    }
    lapDebounceRef.current = setTimeout(() => {
      lapDebounceRef.current = null;
      if (hasRunRef.current && selectedDriversRef.current.length > 0) {
        void executeTelemetryFetchRef.current(selectedDriversRef.current, lapRef.current);
      }
    }, 250);
    return () => {
      if (lapDebounceRef.current) {
        clearTimeout(lapDebounceRef.current);
        lapDebounceRef.current = null;
      }
    };
  }, [lap]);

  const [activeDistance, setActiveDistance] = useState<number | null>(null);
  const distanceRafRef = useRef<number | null>(null);
  const pendingDistanceRef = useRef<number | null>(null);

  const handleActiveDistance = useCallback((next: number | null) => {
    pendingDistanceRef.current = next;
    if (next === null) {
      if (distanceRafRef.current !== null) {
        window.cancelAnimationFrame(distanceRafRef.current);
        distanceRafRef.current = null;
      }
      setActiveDistance((prev) => (prev === null ? prev : null));
      return;
    }
    if (typeof window.requestAnimationFrame !== 'function') {
      setActiveDistance((prev) => (prev === next ? prev : next));
      return;
    }
    if (distanceRafRef.current !== null) return;
    distanceRafRef.current = window.requestAnimationFrame(() => {
      distanceRafRef.current = null;
      const target = pendingDistanceRef.current;
      setActiveDistance((prev) => (prev === target ? prev : target));
    });
  }, []);

  useEffect(() => {
    return () => {
      if (distanceRafRef.current !== null) {
        window.cancelAnimationFrame(distanceRafRef.current);
        distanceRafRef.current = null;
      }
    };
  }, []);

  const driverStyles = useMemo(
    () => (telemetryData ? buildDriverStyles(telemetryData.drivers, telemetryData.driver_info) : {}),
    [telemetryData]
  );

  const maxLap = useMemo(() => {
    const candidates = [raceInfo?.location, raceInfo?.circuit, raceInfo?.name];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const laps = getCircuitSpec(candidate)?.laps;
      if (typeof laps === 'number' && laps > 0) return laps;
    }
    return 85;
  }, [raceInfo?.location, raceInfo?.circuit, raceInfo?.name]);

  const circuitInfo = useMemo(
    () => ({
      round,
      country: raceInfo?.country,
      location: raceInfo?.location,
      name: raceInfo?.name,
    }),
    [round, raceInfo?.country, raceInfo?.location, raceInfo?.name]
  );

  // Removed auto-fetch useEffect to prevent heavy requests on every click

  const handleExportPNG = async () => {
    const el = document.getElementById('telemetry-card');
    if (!el || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const html2canvas = (await import('html2canvas-pro')).default;
      const canvas = await html2canvas(el, { backgroundColor: '#0a0a0a', scale: 2, useCORS: true });
      const image = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = image;
      link.download = `Telemetry_Multidriver.png`;
      link.click();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to render telemetry card.';
      setExportError(`PNG export failed: ${msg}`);
    } finally {
      setExporting(false);
    }
  };

  const statusByDriver = new Map(availableDrivers.map(d => [d.abbreviation, d.status]));
  const selectedWithoutData = selectedDrivers.filter(d => isDidNotStart(statusByDriver.get(d)));
  const emptyStateMessage =
    telemetryData && typeof telemetryData.message === 'string' && telemetryData.message
      ? telemetryData.message
      : null;

  // When every requested driver failed for the same reason, that reason is a
  // property of the session (e.g. "F1's archive has no lap data for this
  // race"), not of each driver. Repeating it per driver buries the answer.
  const unavailableDrivers = telemetryData?.unavailable_drivers ?? [];
  const unavailableReasonList = unavailableDrivers.map(
    (drv) => telemetryData?.unavailable_reasons?.[drv] || 'No data available'
  );
  const sharedUnavailableReason =
    unavailableReasonList.length > 0 && new Set(unavailableReasonList).size === 1
      ? unavailableReasonList[0]
      : null;

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
            <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-neutral-400">
              Multi-Driver Lap Telemetry
            </span>
          </div>
          <h2 className="text-3xl md:text-4xl font-black tracking-tight text-white flex items-center gap-3">
            Lap Telemetry <span className="text-chalk">Analysis</span>
          </h2>
          <p className="text-neutral-400 mt-2 text-sm">
            Synchronized throttle, braking, corner speed, and delta time comparison for up to {MAX_COMPARISON_DRIVERS} drivers.
          </p>
        </div>
      </div>

      <section className="bg-[#0b0d10] border border-white/10 rounded-xs p-4 sm:p-5 mb-6 flex flex-col xl:flex-row gap-4 items-stretch">
        
        {/* Drivers Box */}
        <div className="flex-1 min-w-0 bg-[#08090b] border border-white/10 rounded-xs p-4 flex flex-col">
          <div className="text-[11px] text-neutral-400 font-mono font-bold uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
            <Radio size={12} className="text-red-500" /> Select Drivers (Max {MAX_COMPARISON_DRIVERS})
          </div>

          <div className="flex-1 flex flex-wrap gap-1.5 overflow-y-auto content-start">
            {availableDrivers.map(d => {
              const isSelected = selectedDrivers.includes(d.abbreviation);
              const isDisabled = !isSelected && selectedDrivers.length >= MAX_COMPARISON_DRIVERS;
              const color = getDriverColor(d.abbreviation, d.team_name);
              return (
                <button
                  key={d.abbreviation}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleDriver(d.abbreviation)}
                  disabled={isDisabled}
                  className={`min-h-11 sm:min-h-9 px-3 sm:px-2.5 rounded-xs text-xs font-mono font-bold transition-colors flex items-center gap-1.5 border ${
                    isSelected 
                      ? 'bg-neutral-800 text-white border-white/30' 
                      : isDisabled
                        ? 'bg-transparent text-neutral-500 border-white/5 opacity-40 cursor-not-allowed'
                        : 'bg-[#0b0d10] text-neutral-300 border-white/10 hover:text-white hover:border-white/25 active:bg-neutral-800 cursor-pointer'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                  {d.abbreviation}
                  {isDidNotStart(d.status) && (
                    <span
                      className="ml-0.5 px-1 py-px rounded-xs text-[11px] leading-none font-black bg-amber-500/20 text-amber-400 border border-amber-500/40"
                      title="Did not start - no telemetry available for this driver"
                    >
                      DNS
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {limitNotice && (
            <div role="status" className="mt-3 p-2 rounded-xs bg-amber-950/30 border border-amber-500/30 text-xs font-bold text-amber-300">
              {limitNotice}
            </div>
          )}

          {/* Selection hint: warn when a selected driver has no telemetry (DNS). */}
          {selectedDrivers.length > 0 && !telemetryData && (
            <div className="mt-3 p-2 rounded-xs bg-amber-950/30 border border-amber-500/30 flex items-start gap-2 text-xs font-bold text-amber-400">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="block">{selectedDrivers.length} driver(s) selected: click <b>Run Analysis</b> to load telemetry.</span>
                {selectedWithoutData.length > 0 && (
                  <span className="block text-amber-300/90">
                    No data: {selectedWithoutData.join(', ')} - did not start (no lap telemetry).
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <LapRuler lap={lap} setLap={setLap} maxLap={maxLap} />

        <div className="flex flex-col justify-end shrink-0">
          <button 
            type="button"
            onClick={fetchTelemetry}
            disabled={loading || selectedDrivers.length === 0}
            className="w-full xl:w-auto bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-mono font-black uppercase tracking-wider px-6 rounded-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs min-h-11 xl:h-full xl:min-h-[140px]"
          >
            <div className="flex xl:flex-col items-center gap-2">
              {loading ? <RefreshCw className="motion-safe:animate-spin" size={24} aria-hidden="true" /> : <Zap size={24} aria-hidden="true" />}
              <span>{loading ? 'Analyzing…' : 'Run Analysis'}</span>
            </div>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="bg-red-950/30 border border-red-500/40 text-red-400 p-5 rounded-xs mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle size={24} className="shrink-0" aria-hidden="true" />
            <span className="font-semibold text-sm">{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchTelemetry}
            disabled={loading}
            className="min-h-11 px-4 py-2 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white rounded-xs text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {warning && warning.length > 0 && !error && telemetryData && telemetryData.drivers.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-xs p-4 mb-6 flex items-start gap-3">
          <AlertTriangle size={20} className="shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold">No telemetry data:</p>
            <ul className="mt-1 space-y-0.5 font-medium">
              {warning.map(w => (
                <li key={w.driver}>{w.driver}: {w.reason}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {loading && !telemetryData && (
        <div role="status" className="bg-[#08090b] border border-white/10 rounded-xs p-12 sm:p-16 flex flex-col items-center justify-center min-h-[40vh] mb-8">
          <RefreshCw className="motion-safe:animate-spin text-red-500 mb-4" size={44} aria-hidden="true" />
          <h3 className="text-xl font-bold text-white">Extracting Multi-Driver Telemetry…</h3>
          <p className="text-xs text-neutral-400 mt-2">Aligning GPS distance & channels for {selectedDrivers.length} drivers</p>
        </div>
      )}

      {/* A payload with no selected drivers still carries a `message`; show it
          instead of rendering an empty card with nothing to read. When instead
          every requested driver failed, list each one with its own reason. */}
      {telemetryData && telemetryData.drivers.length === 0 && (
        <div className="bg-[#08090b] border border-white/10 rounded-xs p-10 mb-8 text-center">
          <Radio className="mx-auto text-neutral-600 mb-3" size={32} />
          <p className="text-sm font-semibold text-neutral-300">
            {emptyStateMessage ??
              sharedUnavailableReason ??
              (telemetryData.unavailable_drivers?.length
                ? 'No telemetry data available for the following drivers:'
                : 'No telemetry data available for the selected round.')}
          </p>
          {sharedUnavailableReason && unavailableDrivers.length > 0 && (
            <p className="mt-2 text-xs font-medium text-neutral-500">
              Driver: {unavailableDrivers.join(', ')}
            </p>
          )}
          {!emptyStateMessage && !sharedUnavailableReason && telemetryData.unavailable_drivers && telemetryData.unavailable_drivers.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs font-medium text-amber-300/90">
              {telemetryData.unavailable_drivers.map((drv: string) => (
                <li key={drv}>
                  {drv}: {telemetryData.unavailable_reasons?.[drv] || 'No data available'}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {telemetryData && telemetryData.drivers.length > 0 && (
        <div className={`space-y-8 transition-opacity duration-300 ${loading ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
          <div className="flex justify-between items-center">
            {loading && (
              <div className="flex items-center gap-2 text-red-400 font-mono font-bold text-xs bg-red-600/15 border border-red-500/30 px-3 py-1.5 rounded-xs motion-safe:animate-pulse">
                <RefreshCw className="motion-safe:animate-spin" size={14} /> Fetching {selectedDrivers.length} Drivers Telemetry…
              </div>
            )}
            <div className="flex-1 flex justify-end">
              <button 
                type="button"
                onClick={handleExportPNG}
                disabled={exporting}
                className="min-h-11 sm:min-h-9 bg-[#08090b] hover:bg-neutral-900 active:bg-neutral-800 text-white text-xs font-mono font-bold uppercase tracking-wider px-4 rounded-xs transition-colors border border-white/15 hover:border-white/30 disabled:opacity-40 flex items-center gap-2 cursor-pointer"
              >
                {exporting ? 'Exporting…' : 'Export Social Card (PNG)'}
              </button>
            </div>
          </div>

          {exportError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xs border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
            >
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle size={14} className="text-red-400 shrink-0" aria-hidden="true" />
                {exportError}
              </span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="min-h-9 px-2.5 rounded-xs border border-red-400/35 bg-red-600/20 hover:bg-red-600/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-100 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div id="telemetry-card" className="space-y-8 p-5 sm:p-6 bg-[#08090b] border border-white/10 rounded-xs">

            
            {/* Track Domination Map */}
            <TrackDominationMap 
              telemetry={telemetryData.telemetry} 
              drivers={telemetryData.drivers} 
              driver_info={telemetryData.driver_info} 
              activeDistance={activeDistance}
              circuitInfo={circuitInfo}
            />

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {telemetryData.drivers.map(drv => {
                const info = telemetryData.driver_info[drv];
                if (!info) return null;
                const teamCol = teamColors[info.team] || '#fff';
                const logo = teamLogos[info.team];
                
                return (
                  <div key={drv} className="bg-[#0b0d10] border border-white/10 border-l-2 rounded-xs p-4 relative overflow-hidden" style={{ borderLeftColor: teamCol }}>
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <h3 className="text-2xl font-black text-white">{drv}</h3>
                        <p className="text-xs text-neutral-400 font-bold">{info.name}</p>
                      </div>
                      {logo && (
                        <img
                          src={logo}
                          alt={info.team}
                          width={30}
                          height={24}
                          className={`h-6 w-auto object-contain ${getTeamLogoToneClass(info.team)}`}
                        />
                      )}
                    </div>
                    
                    <div className="border border-white/10 rounded-xs overflow-hidden divide-y divide-white/10 bg-[#08090b]">
                      <div className="p-3">
                        <div className="text-[11px] font-mono text-neutral-500 font-bold uppercase mb-1 flex items-center gap-1"><Flag size={12}/> Lap Time</div>
                        <div className="font-mono text-lg font-bold text-white tabular-nums">{info.lap_time || 'N/A'}</div>
                        <div className="text-[11px] font-mono font-bold mt-1 uppercase" style={{color: info.compound === 'SOFT' ? '#FF3333' : info.compound === 'MEDIUM' ? '#EAEA00' : info.compound === 'HARD' ? '#FFFFFF' : info.compound === 'INTERMEDIATE' ? '#22C55E' : info.compound === 'WET' ? '#3B82F6' : '#888888'}}>
                          {info.compound} TYRE
                        </div>
                      </div>

                      <div className="grid grid-cols-2 divide-x divide-white/10">
                        <div className="p-2.5">
                          <div className="text-[11px] font-mono text-neutral-500 font-bold uppercase mb-1">Top Speed</div>
                          <div className="font-mono text-sm font-bold text-white tabular-nums">{info.max_speed} <span className="text-[11px] text-neutral-500">km/h</span></div>
                        </div>
                        <div className="p-2.5">
                          <div className="text-[11px] font-mono text-neutral-500 font-bold uppercase mb-1">Avg Speed</div>
                          <div className="font-mono text-sm font-bold text-white tabular-nums">{info.avg_speed} <span className="text-[11px] text-neutral-500">km/h</span></div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Synchronized Telemetry Traces */}
            <div className="space-y-6">
              <SpeedChart
                data={telemetryData.telemetry}
                drivers={telemetryData.drivers}
                driverStyles={driverStyles}
                setActiveDistance={handleActiveDistance}
                activeDistance={activeDistance}
              />
              <ThrottleChart
                data={telemetryData.telemetry}
                drivers={telemetryData.drivers}
                driverStyles={driverStyles}
                setActiveDistance={handleActiveDistance}
                activeDistance={activeDistance}
              />
              <TimeDeltaChart
                data={telemetryData.telemetry}
                drivers={telemetryData.drivers}
                driverStyles={driverStyles}
                setActiveDistance={handleActiveDistance}
                activeDistance={activeDistance}
              />
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default TelemetryTab;
