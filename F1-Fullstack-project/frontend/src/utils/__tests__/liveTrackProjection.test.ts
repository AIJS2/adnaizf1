import { describe, expect, it } from 'vitest';
import type { LiveTimingLine } from '../../types/f1';
import {
  blendPhaseForward,
  computeProjectedCarProgress,
  estimateLiveLapSeconds,
  isGapFallbackMode,
  parseGapToSeconds,
  parseLapTimeToSeconds,
  wrapProgress,
} from '../liveTrackProjection';

function makeLine(overrides: Partial<LiveTimingLine>): LiveTimingLine {
  return {
    position: 1,
    driver: 'VER',
    team: 'Red Bull Racing',
    status: 'TRACK',
    gap: 'LEADER',
    interval: '-',
    lastLap: '1:38.200',
    best_lap: '1:37.500',
    pits: 0,
    tyre: 'M',
    tyre_age: 5,
    progress: 0,
    ...overrides,
  };
}

describe('liveTrackProjection', () => {
  it('parses lap time strings in M:SS.mmm and SS.mmm formats', () => {
    expect(parseLapTimeToSeconds('1:38.227')).toBeCloseTo(98.227, 3);
    expect(parseLapTimeToSeconds('88.500')).toBeCloseTo(88.5, 3);
    expect(parseLapTimeToSeconds('-')).toBeNull();
    expect(parseLapTimeToSeconds('OUT')).toBeNull();
    expect(parseLapTimeToSeconds('10.000')).toBeNull();
  });

  it('parses live gaps and treats lapped markers as null', () => {
    expect(parseGapToSeconds('LEADER')).toBe(0);
    expect(parseGapToSeconds('+1.234')).toBeCloseTo(1.234, 3);
    expect(parseGapToSeconds('+2.5s', 2.5)).toBeCloseTo(2.5, 3);
    expect(parseGapToSeconds('1 L')).toBeNull();
    expect(parseGapToSeconds('-')).toBeNull();
  });

  it('calibrates lap speed for GREEN, SC, and stops on RED/FINISH', () => {
    const greenLines = [
      makeLine({ driver: 'VER', position: 1, lastLap: '1:38.000' }),
      makeLine({ driver: 'RUS', position: 2, lastLap: '1:38.400' }),
    ];
    expect(estimateLiveLapSeconds(greenLines, 'GREEN')).toBeCloseTo(98.2, 1);

    const scLines = [
      makeLine({ driver: 'VER', position: 1, lastLap: '2:35.000' }),
      makeLine({ driver: 'RUS', position: 2, lastLap: '2:33.000' }),
    ];
    expect(estimateLiveLapSeconds(scLines, 'SC')).toBeCloseTo(154.0, 1);
    expect(estimateLiveLapSeconds(greenLines, 'SC')).toBeCloseTo(98.2 * 1.45, 1);

    expect(estimateLiveLapSeconds(greenLines, 'RED')).toBe(0);
    expect(estimateLiveLapSeconds(greenLines, 'FINISH')).toBe(0);
  });

  it('detects gap-fallback mode when P1 is pinned at progress 0', () => {
    expect(isGapFallbackMode([makeLine({ progress: 0 })])).toBe(true);
    expect(isGapFallbackMode([makeLine({ progress: 0.42 })])).toBe(false);
    expect(isGapFallbackMode([])).toBe(false);
  });

  it('projects leader forward and spaces trailing cars behind in racing direction', () => {
    const lines = [
      makeLine({ driver: 'VER', position: 1, gap: 'LEADER', gap_seconds: 0 }),
      makeLine({ driver: 'RUS', position: 2, gap: '+10.000', gap_seconds: 10 }),
      makeLine({ driver: 'HAD', position: 3, gap: '+20.000', gap_seconds: 20 }),
      makeLine({ driver: 'HAM', position: 4, status: 'PIT', gap: '+25.000', gap_seconds: 25 }),
      makeLine({ driver: 'LAW', position: 5, gap: '1 L', interval: '+2.000' }),
    ];

    const map = computeProjectedCarProgress(lines, 0.3, 100);
    expect(map.get('VER')).toBeCloseTo(0.3, 4);
    expect(map.get('RUS')).toBeCloseTo(0.2, 4);
    expect(map.get('HAD')).toBeCloseTo(0.1, 4);
    expect(map.get('HAM')).toBeCloseTo(0.985, 4);
    expect(map.get('LAW')).toBeCloseTo(wrapProgress(0.3 - 22 / 100), 4);
  });

  it('wraps progress across Start/Finish and blends smoothly', () => {
    expect(wrapProgress(-0.1)).toBeCloseTo(0.9, 4);
    expect(wrapProgress(1.25)).toBeCloseTo(0.25, 4);
    expect(blendPhaseForward(0.98, 0.02, 0.22)).toBeCloseTo(0.998, 3);
  });

  it('stops motion when all cars are in PIT or KO and keeps P1 in pit lane', () => {
    const pitAndKoLines = [
      makeLine({ driver: 'HAD', position: 1, status: 'PIT', gap: '-', progress: 0.99 }),
      makeLine({ driver: 'VER', position: 2, status: 'PIT', gap: '-', progress: 0.985 }),
      makeLine({ driver: 'GAS', position: 11, status: 'KO', knocked_out: true, gap: '+1.059', progress: 0 }),
    ];

    expect(estimateLiveLapSeconds(pitAndKoLines, 'GREEN')).toBe(0);
    expect(isGapFallbackMode(pitAndKoLines)).toBe(false);

    const parkedMap = computeProjectedCarProgress(pitAndKoLines, 0.35, 0);
    expect(parkedMap.get('HAD')).toBeCloseTo(0.985, 4);
    expect(parkedMap.get('VER')).toBeCloseTo(0.978, 4);
    expect(parkedMap.has('GAS')).toBe(false);

    // When P1 is in PIT and P2/P3 are on track, P1 stays in pit lane while P2 anchors leaderPhase
    const mixedLines = [
      makeLine({ driver: 'HAD', position: 1, status: 'PIT', gap: 'LEADER', gap_seconds: 0, progress: 0.99 }),
      makeLine({ driver: 'RUS', position: 2, status: 'TRACK', gap: '+0.200', gap_seconds: 0.2, progress: 0 }),
      makeLine({ driver: 'PIA', position: 3, status: 'TRACK', gap: '+10.200', gap_seconds: 10.2, progress: 0.1 }),
      makeLine({ driver: 'GAS', position: 11, status: 'KO', knocked_out: true, gap: '+1.059', progress: 0 }),
    ];

    expect(isGapFallbackMode(mixedLines)).toBe(true);
    expect(estimateLiveLapSeconds(mixedLines, 'GREEN')).toBeGreaterThan(0);

    const mixedMap = computeProjectedCarProgress(mixedLines, 0.4, 100);
    expect(mixedMap.get('HAD')).toBeCloseTo(0.985, 4);
    expect(mixedMap.get('RUS')).toBeCloseTo(0.4, 4);
    expect(mixedMap.get('PIA')).toBeCloseTo(0.3, 4);
    expect(mixedMap.has('GAS')).toBe(false);
  });
});
