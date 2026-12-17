import type { LiveTimingWeather } from '../types/f1';

export type OverlayLayoutPreset = 'full' | 'tower' | 'map';

export interface OverlayPresetOption {
  id: OverlayLayoutPreset;
  label: string;
  shortLabel: string;
  title: string;
}

export const OVERLAY_LAYOUT_PRESETS: readonly OverlayPresetOption[] = [
  {
    id: 'full',
    label: 'Full Split',
    shortLabel: 'Full',
    title: 'Timing tower and circuit map',
  },
  {
    id: 'tower',
    label: 'Timing Tower',
    shortLabel: 'Tower',
    title: 'Left timing tower only for OBS camera scenes',
  },
  {
    id: 'map',
    label: 'Track Map',
    shortLabel: 'Map',
    title: 'Circuit map and automatic FIA flag alerts only',
  },
] as const;

const UNKNOWN_METRIC_TOKENS = new Set(['-', '--', '\u2014', 'n/a']);

export function parseOverlayLayoutParam(raw?: string | null): OverlayLayoutPreset {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'tower') return 'tower';
  if (normalized === 'map' || normalized === 'track') return 'map';
  return 'full';
}

export function buildCleanObsOverlayUrl(
  origin: string,
  options: { layout: OverlayLayoutPreset; satellite?: boolean },
): string {
  const baseOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (options.layout !== 'full') {
    params.set('layout', options.layout);
  }
  if (options.satellite && options.layout !== 'tower') {
    params.set('sat', '1');
  }
  const qs = params.toString();
  return `${baseOrigin}/overlay/live${qs ? `?${qs}` : ''}`;
}

export function isKnownMetric(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !UNKNOWN_METRIC_TOKENS.has(trimmed.toLowerCase());
}

export function hasRealWeatherMetrics(weather?: LiveTimingWeather | null): boolean {
  if (!weather) return false;
  return (
    isKnownMetric(weather.air) ||
    isKnownMetric(weather.track) ||
    isKnownMetric(weather.rain)
  );
}
