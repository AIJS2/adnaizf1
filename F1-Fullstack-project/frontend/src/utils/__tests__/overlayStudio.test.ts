import { describe, expect, it } from 'vitest';
import {
  OVERLAY_LAYOUT_PRESETS,
  buildCleanObsOverlayUrl,
  hasRealWeatherMetrics,
  isKnownMetric,
  parseOverlayLayoutParam,
} from '../overlayStudio';

describe('overlayStudio helpers', () => {
  it('defines the three OBS layout presets in order with zero em-dashes', () => {
    expect(OVERLAY_LAYOUT_PRESETS).toEqual([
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
    ]);

    for (const preset of OVERLAY_LAYOUT_PRESETS) {
      expect(preset.label).not.toContain('\u2014');
      expect(preset.shortLabel).not.toContain('\u2014');
      expect(preset.title).not.toContain('\u2014');
    }
  });

  it('parses layout query params across valid values, aliases, casing, and fallbacks', () => {
    expect(parseOverlayLayoutParam('tower')).toBe('tower');
    expect(parseOverlayLayoutParam('  TOWER  ')).toBe('tower');
    expect(parseOverlayLayoutParam('map')).toBe('map');
    expect(parseOverlayLayoutParam('track')).toBe('map');
    expect(parseOverlayLayoutParam('TRACK')).toBe('map');
    expect(parseOverlayLayoutParam('full')).toBe('full');
    expect(parseOverlayLayoutParam('unknown')).toBe('full');
    expect(parseOverlayLayoutParam('')).toBe('full');
    expect(parseOverlayLayoutParam(null)).toBe('full');
    expect(parseOverlayLayoutParam(undefined)).toBe('full');
  });

  it('builds clean OBS overlay URLs for all layout and passive satellite combinations', () => {
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz', { layout: 'full', satellite: false }),
    ).toBe('https://adnaiz.xyz/overlay/live');
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz/', { layout: 'full', satellite: true }),
    ).toBe('https://adnaiz.xyz/overlay/live?sat=1');
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz', { layout: 'tower', satellite: false }),
    ).toBe('https://adnaiz.xyz/overlay/live?layout=tower');
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz', { layout: 'tower', satellite: true }),
    ).toBe('https://adnaiz.xyz/overlay/live?layout=tower');
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz', { layout: 'map', satellite: false }),
    ).toBe('https://adnaiz.xyz/overlay/live?layout=map');
    expect(
      buildCleanObsOverlayUrl('https://adnaiz.xyz', { layout: 'map', satellite: true }),
    ).toBe('https://adnaiz.xyz/overlay/live?layout=map&sat=1');
  });

  it('filters unknown placeholder metrics and detects real weather readings', () => {
    expect(isKnownMetric(undefined)).toBe(false);
    expect(isKnownMetric(null)).toBe(false);
    expect(isKnownMetric('')).toBe(false);
    expect(isKnownMetric('   ')).toBe(false);
    expect(isKnownMetric('-')).toBe(false);
    expect(isKnownMetric('--')).toBe(false);
    expect(isKnownMetric('\u2014')).toBe(false);
    expect(isKnownMetric('N/A')).toBe(false);
    expect(isKnownMetric('n/a')).toBe(false);
    expect(isKnownMetric('24.6°C')).toBe(true);
    expect(isKnownMetric('DRY')).toBe(true);

    expect(hasRealWeatherMetrics(null)).toBe(false);
    expect(
      hasRealWeatherMetrics({ air: '--', track: '-', humidity: '50%', rain: 'N/A' }),
    ).toBe(false);
    expect(
      hasRealWeatherMetrics({ air: '26.1°C', track: '--', humidity: '--', rain: '--' }),
    ).toBe(true);
    expect(
      hasRealWeatherMetrics({ air: '--', track: '38.0°C', humidity: '--', rain: '--' }),
    ).toBe(true);
    expect(
      hasRealWeatherMetrics({ air: '--', track: '--', humidity: '--', rain: 'WET' }),
    ).toBe(true);
  });
});
