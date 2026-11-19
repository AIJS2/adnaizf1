import { useState, useMemo } from 'react';
import { Flag, Thermometer } from 'lucide-react';
import { getTrackMap, getCountryCode } from '../../data/trackData';
import { resolveCircuitSpec } from '../../data/circuitSpecs';
import { CountryFlag } from './CountryFlag';
import { getCircuitGeometry } from '../../data/circuitPaths';
import { CircuitVectorView, CircuitVectorMode } from './CircuitVectorView';

export type TrackMapMode = CircuitVectorMode;

export interface TrackMapProps {
  raceInfo?: {
    location?: string;
    country?: string;
    name?: string;
    round?: number;
    circuitKey?: number;
    circuit_name?: string;
  } | null;
  laps?: number | null;
  weatherInfo?: Array<{ track_temp?: number; air_temp?: number; TrackTemp?: number; AirTemp?: number }> | null;
  className?: string;
  defaultMode?: TrackMapMode;
}

function calculateAverageSpeed(lengthStr: string, lapRecordStr?: string): string {
  if (!lapRecordStr || lapRecordStr === '-' || lapRecordStr === 'TBA') return '-';
  const kmMatch = lengthStr.match(/([\d.]+)/);
  if (!kmMatch) return '-';
  const km = parseFloat(kmMatch[1]);
  const recordMatch = lapRecordStr.match(/(?:(\d+):)?([\d.]+)/);
  if (!recordMatch) return '-';
  const mins = recordMatch[1] ? parseFloat(recordMatch[1]) : 0;
  const secs = parseFloat(recordMatch[2]);
  const totalSecs = mins * 60 + secs;
  if (totalSecs <= 0 || km <= 0) return '-';
  const avgKmh = Math.round(km / (totalSecs / 3600));
  return `${avgKmh} km/h`;
}

/**
 * Premium Circuit Layout Card modeled after the broadcast & console telemetry UI.
 *
 * Features:
 * - Country Flag + Circuit Name + Country Header
 * - Segmented Tab Switcher: [ Tracking | Sectors | Aero | Turns ]
 * - High-fidelity Vector Circuit Path with glowing outline
 * - Clean Turn Markers (apex anchor dots + compact badges, no long leader lines)
 * - Sector 1 / 2 / 3 segment highlighting
 * - Active Aero straight-line zones (2026 Straight Mode)
 * - Telemetry Footer: Average Speed, Circuit Length, Lap Record
 */
export function TrackMap({
  raceInfo,
  laps,
  weatherInfo,
  className,
  defaultMode = 'Turns',
}: TrackMapProps) {
  const [activeMode, setActiveMode] = useState<TrackMapMode>(defaultMode);

  const country = raceInfo?.country;
  const circuitName = raceInfo?.name || raceInfo?.circuit_name || raceInfo?.location || 'Circuit';
  const countryCode = getCountryCode(raceInfo);
  const spec = resolveCircuitSpec(raceInfo);

  const trackMapImg = getTrackMap(raceInfo);
  const geom = useMemo(() => getCircuitGeometry(raceInfo), [raceInfo]);

  const latestWeather = weatherInfo?.[weatherInfo.length - 1] || {};
  const trackTemp = latestWeather.track_temp ?? latestWeather.TrackTemp;
  const airTemp = latestWeather.air_temp ?? latestWeather.AirTemp;

  const avgSpeed = useMemo(
    () => calculateAverageSpeed(spec.length, spec.lapRecord),
    [spec.length, spec.lapRecord],
  );

  const MODES: TrackMapMode[] = ['Tracking', 'Sectors', 'Aero', 'Turns'];

  return (
    <section
      data-testid="circuit-layout-card"
      className={`pit-panel relative mb-8 overflow-hidden rounded-2xl p-5 sm:p-6 ${className ?? ''}`}
    >
      <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />

      {/* 1. Header Bar: Flag + Circuit Name + Country & Segmented Mode Pills */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 mb-4">
        {/* Left: Country flag and circuit identity */}
        <div className="flex items-center gap-3">
          <div className="shrink-0 overflow-hidden rounded-md border border-white/10">
            <CountryFlag code={countryCode} alt={country ?? ''} className="w-9 sm:w-11 h-auto" />
          </div>
          <div>
            <span className="block text-xs font-semibold text-neutral-400 leading-tight">
              {spec.circuitName || circuitName}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-tight">
              {country || 'Circuit'}
            </h2>
          </div>
        </div>

        {/* Right: Segmented Pill Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {geom && (
            <div
              role="tablist"
              aria-label="Circuit Map View Modes"
              className="inline-flex items-center p-1 rounded-lg bg-neutral-950 border border-white/10"
            >
              {MODES.map((mode) => {
                const isActive = activeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={mode === 'Aero' ? '2026 Active Aero: FIA-designated Straight Mode (low-drag) zones' : undefined}
                    onClick={() => setActiveMode(mode)}
                    data-testid={`circuit-tab-${mode.toLowerCase()}`}
                    className={`inline-flex min-h-9 items-center justify-center px-3 sm:px-4 py-1.5 rounded-md text-xs font-mono font-black uppercase tracking-wider transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                      isActive
                        ? 'bg-red-600 text-white border border-red-500'
                        : 'text-neutral-300 border border-transparent hover:text-white hover:bg-neutral-900'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          )}

          {/* Environmental weather / laps pills */}
          {laps != null && laps > 0 && (
            <span className="hidden md:inline-flex min-h-9 items-center gap-1 px-3 py-1 rounded-md text-xs font-mono font-bold bg-red-950/40 text-red-300 border border-red-800/45 telemetry-readout tabular-nums">
              <Flag size={11} className="text-red-500" aria-hidden="true" />
              <span>{laps} LAPS</span>
            </span>
          )}
          {(trackTemp != null || airTemp != null) && (
            <span className="hidden md:inline-flex min-h-9 items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono font-bold bg-neutral-950 text-neutral-300 border border-white/10 telemetry-readout tabular-nums">
              <Thermometer size={12} className="text-amber-500" aria-hidden="true" />
              {trackTemp != null && <span>Track {Math.round(trackTemp)}°C</span>}
              {trackTemp != null && airTemp != null && <span className="text-neutral-600">·</span>}
              {airTemp != null && <span>Air {Math.round(airTemp)}°C</span>}
            </span>
          )}
        </div>
      </div>

      {/* 2. Center Stage: Pit Wall Vector Circuit Map */}
      <div
        data-testid="circuit-map-stage"
        className="relative my-2 w-full h-[320px] sm:h-[380px] md:h-[440px] flex items-center justify-center overflow-hidden rounded-xl bg-neutral-950 border border-white/10"
      >
        <CircuitVectorView
          circuitLookup={raceInfo}
          mode={activeMode}
          tone="cyan"
          fallbackImg={trackMapImg}
        />
      </div>

      {/* 3. Bottom Stat Bar (Three columns, matching Pit Wall readout grid) */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 mt-3 border-t border-white/10">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400 block">
            Average Speed
          </span>
          <span className="font-mono font-black text-xl sm:text-2xl text-white tracking-tight mt-0.5 block tabular-nums telemetry-readout">
            {avgSpeed}
          </span>
        </div>
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400 block">
            Circuit Length
          </span>
          <span className="font-mono font-black text-xl sm:text-2xl text-white tracking-tight mt-0.5 block tabular-nums telemetry-readout">
            {spec.length}
          </span>
        </div>
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-400 block">
            Lap Record
          </span>
          <span className="font-mono font-black text-xl sm:text-2xl text-white tracking-tight mt-0.5 block truncate tabular-nums telemetry-readout">
            {spec.lapRecord ?? '-'}
          </span>
        </div>
      </div>
    </section>
  );
}

export default TrackMap;
