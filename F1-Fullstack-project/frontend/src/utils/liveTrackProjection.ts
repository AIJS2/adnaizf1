import type { LiveTimingLine } from '../types/f1';

const NON_TIMED_TOKENS = new Set(['', '-', 'OUT', 'DNF', 'DNS', 'STOP', 'RET']);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Parses an F1 lap-time string (`M:SS.mmm` or `SS.mmm`) into seconds.
 */
export function parseLapTimeToSeconds(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  if (NON_TIMED_TOKENS.has(trimmed)) return null;

  let seconds: number;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) return null;
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || mins < 0 || secs < 0) {
      return null;
    }
    seconds = mins * 60 + secs;
  } else {
    const secs = Number(trimmed);
    if (!Number.isFinite(secs)) return null;
    seconds = secs;
  }

  if (!Number.isFinite(seconds) || seconds < 40 || seconds > 300) {
    return null;
  }
  return seconds;
}

/**
 * Parses a live gap/interval string or numeric gap field into seconds.
 * Returns `null` for lapped indicators (e.g. `"1 L"`) or non-numeric tokens.
 */
export function parseGapToSeconds(
  gap?: string | null,
  gapSeconds?: number | null,
): number | null {
  if (typeof gapSeconds === 'number' && Number.isFinite(gapSeconds) && gapSeconds >= 0) {
    return gapSeconds;
  }
  if (gap === null || gap === undefined) return null;
  const normalized = gap.trim().toUpperCase();
  if (normalized === '' || normalized === 'LEADER') return 0;
  if (normalized === '-' || normalized.endsWith('L')) return null;

  const cleaned = normalized.replace(/^\+/, '').replace(/S$/i, '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const OUT_STATUS_TOKENS = new Set(['OUT', 'RET', 'STOP', 'DNF', 'DNS', 'DSQ']);

/**
 * Returns true when a driver is retired or knocked out (Q1/Q2 eliminated)
 * and therefore should not be rendered on the live circuit map.
 */
export function isExcludedFromTrackMap(line: LiveTimingLine): boolean {
  if (line.retired === true || line.knocked_out === true) return true;
  const status = (line.status || '').trim().toUpperCase();
  if (status === 'KO') return true;
  const gap = (line.gap || '').trim().toUpperCase();
  const lap = (line.lastLap || line.last_lap || '').trim().toUpperCase();
  if (status === 'OUT' && (OUT_STATUS_TOKENS.has(gap) || OUT_STATUS_TOKENS.has(lap) || gap === '' || gap === '-')) {
    return true;
  }
  return false;
}

/** Returns true when an eligible driver is currently parked/stopped in pit lane. */
export function isPitLaneCar(line: LiveTimingLine): boolean {
  if (isExcludedFromTrackMap(line)) return false;
  return (line.status || '').trim().toUpperCase() === 'PIT';
}

/** Returns true when a driver is actively circulating on track (`TRACK` or `PIT OUT`). */
export function isOnTrackCar(line: LiveTimingLine): boolean {
  return !isExcludedFromTrackMap(line) && !isPitLaneCar(line);
}

/**
 * Estimates the current representative lap duration (in seconds) from live
 * timing rows and track flag status. Returns `0` when cars are stopped
 * (RED/FINISH) or when zero cars are currently on track.
 */
export function estimateLiveLapSeconds(
  lines: LiveTimingLine[],
  trackStatus?: string | null,
): number {
  const statusUpper = (trackStatus || '').trim().toUpperCase();
  if (
    statusUpper.includes('RED') ||
    statusUpper.includes('STOP') ||
    statusUpper.includes('FINISH')
  ) {
    return 0;
  }

  const onTrackCars = lines.filter(isOnTrackCar);
  if (onTrackCars.length === 0) {
    return 0;
  }

  const flyingSample = onTrackCars.filter(
    (line) => (line.status || '').trim().toUpperCase() !== 'PIT OUT',
  );
  const activeSample = (flyingSample.length > 0 ? flyingSample : onTrackCars).slice(0, 6);
  const lastLaps = activeSample
    .map((line) => parseLapTimeToSeconds(line.lastLap || line.last_lap))
    .filter((val): val is number => val !== null);
  const bestLaps = activeSample
    .map((line) => parseLapTimeToSeconds(line.best_lap))
    .filter((val): val is number => val !== null);

  const medianLastLap = median(lastLaps);
  const medianBestLap = median(bestLaps);
  const base = medianLastLap ?? medianBestLap ?? 94.0;

  const isVsc = statusUpper.includes('VSC');
  const isSc = !isVsc && statusUpper.includes('SC');

  if (isSc) {
    if (medianLastLap !== null && medianLastLap >= 115) {
      return clamp(medianLastLap, 115, 185);
    }
    return Math.min(185, base * 1.45);
  }

  if (isVsc) {
    if (medianLastLap !== null && medianLastLap >= 105) {
      return clamp(medianLastLap, 105, 165);
    }
    return Math.min(165, base * 1.32);
  }

  return clamp(base, 55, 140);
}

/**
 * Detects when the live feed lacks real GPS coordinates (SignalR `Position.z`)
 * and therefore pins the on-track leader at `progress = 0`.
 */
export function isGapFallbackMode(lines: LiveTimingLine[]): boolean {
  const onTrack = lines.filter(isOnTrackCar);
  if (onTrack.length === 0) return false;
  const p0 = onTrack[0].progress;
  return typeof p0 !== 'number' || !Number.isFinite(p0) || Math.abs(p0) < 0.0005;
}

/** Wraps normalized track progress cleanly onto `[0, 1)`. */
export function wrapProgress(value: number): number {
  return ((value % 1) + 1) % 1;
}

/**
 * Projects every active car onto `[0, 1)` along the forward racing direction
 * using `leaderPhase` and live gap seconds behind the on-track leader.
 * Knocked-out / retired cars are skipped; `PIT` cars (including P1) remain
 * stationary in the pit lane.
 */
export function computeProjectedCarProgress(
  lines: LiveTimingLine[],
  leaderPhase: number,
  estLapSeconds: number,
  smoothedGaps?: Map<string, number>,
): Map<string, number> {
  const result = new Map<string, number>();
  const effectiveLapSec = estLapSeconds > 0 ? estLapSeconds : 94;
  let runningGapSec = 0;
  let pitIndex = 0;
  let assignedTrackLeader = false;
  let leaderGapOffset = 0;

  lines.forEach((line) => {
    if (isExcludedFromTrackMap(line)) {
      return;
    }

    if (isPitLaneCar(line)) {
      result.set(line.driver, wrapProgress(0.985 - pitIndex * 0.007));
      pitIndex += 1;
      return;
    }

    const smoothed = smoothedGaps?.get(line.driver);
    const gapSec =
      smoothed !== undefined && Number.isFinite(smoothed)
        ? smoothed
        : parseGapToSeconds(line.gap, line.gap_seconds);

    if (!assignedTrackLeader) {
      assignedTrackLeader = true;
      leaderGapOffset =
        String(line.position) === '1'
          ? 0
          : gapSec !== null
            ? gapSec
            : 0;
      runningGapSec = 0;
      result.set(line.driver, wrapProgress(leaderPhase));
      return;
    }

    if (gapSec !== null) {
      const relativeGap = Math.max(0, gapSec - leaderGapOffset);
      runningGapSec = relativeGap;
      result.set(line.driver, wrapProgress(leaderPhase - relativeGap / effectiveLapSec));
      return;
    }

    const intervalSec = parseGapToSeconds(line.interval, null);
    runningGapSec +=
      intervalSec !== null && intervalSec > 0 && intervalSec < effectiveLapSec
        ? intervalSec
        : 3.5;
    result.set(line.driver, wrapProgress(leaderPhase - runningGapSec / effectiveLapSec));
  });

  return result;
}

/**
 * Gently blends the projected leader phase toward a lap/sector checkpoint
 * along the shortest circular path without abrupt jumps.
 */
export function blendPhaseForward(
  currentPhase: number,
  targetPhase: number,
  maxNudgeWindow = 0.22,
): number {
  const delta = ((targetPhase - currentPhase + 1.5) % 1) - 0.5;
  if (Math.abs(delta) <= maxNudgeWindow) {
    return wrapProgress(currentPhase + delta * 0.45);
  }
  return wrapProgress(currentPhase);
}
