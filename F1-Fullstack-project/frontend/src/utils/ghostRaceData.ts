// Helper and demo synthesizer for Telemetry Ghost Race.
//
// When live FastF1 telemetry is available from `/api/telemetry/{year}/{round}`,
// we use the real lap traces. When a race is in the future, when the local
// backend is offline, or when the user wants an instant demo, this module
// generates a physically plausible head-to-head lap between two drivers
// sampled over canonical circuit geometry.
//
// The synth models the track as a closed loop of uniformly arc-length-spaced
// samples, estimates local curvature, then runs a two-pass racing-line
// velocity solver: a backward "braking" pass constrains how fast a car can be
// traveling when it arrives at each corner (so braking happens BEFORE the
// apex), and a forward "acceleration" pass constrains how much speed it can
// carry out of a corner. Throttle and brake stay mutually exclusive, braking
// zones appear ahead of every corner, and DRS only opens on straights.

import { TelemetryDataPoint } from '../types/f1';
import { CircuitGeometry, sampleCircuitPosition } from '../data/circuitPaths';
import { getCircuitSpec } from '../data/circuitSpecs';

export interface GhostDriverSample {
  code: string;
  name: string;
  team: string;
  baseColor: string;
}

/** Physics tuning for the synthetic drivers (A vs B produce a natural duel). */
const PHYSICS = {
  // Lateral acceleration at the apex (downforce-limited), m/s^2
  latAccel: { A: 38, B: 37.5 },
  // Braking deceleration, m/s^2 (A brakes later/deeper, B brakes earlier)
  brakeDecel: { A: 36, B: 33 },
  // Forward acceleration model: a = accelBase - accelTopK * v (v in m/s)
  accelBase: { A: 13.5, B: 13.2 },
  accelTopK: { A: 0.11, B: 0.113 },
  // Absolute top-speed caps, m/s (~338 vs ~335 km/h)
  topSpeedMs: { A: 94, B: 93 },
  minApexSpeedMs: 21, // ~76 km/h slowest corner
};

function gearForSpeed(speedKmh: number): number {
  if (speedKmh < 70) return 2;
  if (speedKmh < 105) return 3;
  if (speedKmh < 145) return 4;
  if (speedKmh < 185) return 5;
  if (speedKmh < 225) return 6;
  if (speedKmh < 265) return 7;
  return 8;
}

const GEAR_SPEED_BOUNDS: Record<number, [number, number]> = {
  1: [0, 75],
  2: [50, 110],
  3: [85, 145],
  4: [125, 185],
  5: [165, 225],
  6: [205, 265],
  7: [245, 305],
  8: [285, 345],
};

function estimateRpmForGear(speedKmh: number, gear: number): number {
  const [low, high] = GEAR_SPEED_BOUNDS[gear] || [0, 340];
  const ratio = Math.max(0, Math.min(1, (speedKmh - low) / Math.max(25, high - low)));
  return Math.round(9000 + ratio * 3400);
}

/**
 * Generate a realistic synthetic lap trace with braking zones, straights,
 * throttle modulation, gear changes, and speed deltas.
 *
 * Uses a two-pass (backward braking / forward acceleration) velocity solver
 * over uniformly arc-length-sampled circuit positions.
 */
export function generateDemoTelemetry(
  geom: CircuitGeometry,
  driverA: GhostDriverSample,
  driverB: GhostDriverSample,
  pointCount = 350,
): TelemetryDataPoint[] {
  const spec = getCircuitSpec(geom.name) || getCircuitSpec(geom.country);
  const totalDistanceMeters = parseFloat(spec.length) * 1000 || 5200;

  const N = pointCount;
  if (N < 4) return [];

  // 1. Uniformly sample the closed loop by normalized arc length.
  const positions: { x: number; y: number }[] = [];
  for (let i = 0; i < N; i++) {
    positions.push(sampleCircuitPosition(geom, i / (N - 1)));
  }
  const ds = totalDistanceMeters / (N - 1);

  // 2. Local curvature over a ~20 m half-window (true chord arc length w * ds).
  const w = Math.max(1, Math.round(20 / ds));
  const rawCurv = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const pPrev = positions[(i - w + N) % N];
    const pCurr = positions[i];
    const pNext = positions[(i + w) % N];
    const dx1 = pCurr.x - pPrev.x;
    const dy1 = pCurr.y - pPrev.y;
    const dx2 = pNext.x - pCurr.x;
    const dy2 = pNext.y - pCurr.y;
    const a1 = Math.atan2(dy1, dx1);
    const a2 = Math.atan2(dy2, dx2);
    let diff = Math.abs(a1 - a2);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    rawCurv[i] = diff / (w * ds);
  }
  // Weighted 3-point smoothing kills discretization noise without blunting tight apexes.
  const curv = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    curv[i] = 0.2 * rawCurv[(i - 1 + N) % N] + 0.6 * rawCurv[i] + 0.2 * rawCurv[(i + 1) % N];
  }

  // 3. Corner apex speed (m/s) from curvature, per driver.
  const apexOf = (driver: 'A' | 'B'): number[] => {
    const arr: number[] = [];
    for (let i = 0; i < N; i++) {
      const k = Math.max(curv[i], 0.001);
      const v = Math.sqrt(PHYSICS.latAccel[driver] / k);
      arr.push(Math.min(PHYSICS.topSpeedMs[driver], Math.max(PHYSICS.minApexSpeedMs, v)));
    }
    return arr;
  };
  const vApexA = apexOf('A');
  const vApexB = apexOf('B');

  // 4. Backward pass: cap speed by what braking deceleration allows before
  //    each upcoming corner (two sweeps settle the lap-boundary seam).
  const brakingPass = (apex: number[], decel: number): number[] => {
    const v = apex.slice();
    for (let iter = 0; iter < 2; iter++) {
      for (let i = N - 1; i >= 0; i--) {
        const nxt = (i + 1) % N;
        const maxV = Math.sqrt(v[nxt] * v[nxt] + 2 * decel * ds);
        if (v[i] > maxV) v[i] = maxV;
      }
    }
    return v;
  };
  const vBrakeA = brakingPass(vApexA, PHYSICS.brakeDecel.A);
  const vBrakeB = brakingPass(vApexB, PHYSICS.brakeDecel.B);

  // 5. Forward pass: cap speed by available traction/engine acceleration.
  const accelerationPass = (brakeV: number[], base: number, k: number): number[] => {
    const v = brakeV.slice();
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < N; i++) {
        const prevIdx = (i - 1 + N) % N;
        const vPrev = v[prevIdx];
        const aAcc = Math.max(3.8, base - k * vPrev);
        const maxV = Math.sqrt(vPrev * vPrev + 2 * aAcc * ds);
        if (v[i] > maxV) v[i] = maxV;
      }
    }
    return v;
  };
  const vSpeedA = accelerationPass(vBrakeA, PHYSICS.accelBase.A, PHYSICS.accelTopK.A);
  const vSpeedB = accelerationPass(vBrakeB, PHYSICS.accelBase.B, PHYSICS.accelTopK.B);

  // 6. Assemble per-sample telemetry; infer brake/throttle from dv/ds.
  const telemetry: TelemetryDataPoint[] = [];

  const inputsFor = (vSpeed: number[], i: number): { throttle: number; brake: number } => {
    const vCurr = vSpeed[i];
    const dv = vSpeed[(i + 1) % N] - vCurr;
    if (dv < -0.3) {
      // Braking zone ahead of a corner: brake on, throttle fully off.
      const decel = Math.abs((dv * vCurr) / ds);
      return { throttle: 0, brake: Math.round(Math.min(100, Math.max(20, (decel / 35) * 100))) };
    }
    if (dv > 0.15) {
      // Accelerating out of a corner / down a straight.
      return { throttle: Math.round(Math.min(100, Math.max(45, (vCurr / 75) * 100))), brake: 0 };
    }
    // Mid-corner maintenance or steady-state.
    const throttle = curv[i] > 0.007 ? Math.round(Math.max(20, 60 - curv[i] * 1200)) : 100;
    return { throttle, brake: 0 };
  };

  const noUpcomingBrake = (vSpeed: number[], i: number): boolean => {
    const lookahead = Math.max(1, Math.round(120 / ds));
    for (let j = 1; j <= lookahead; j++) {
      const idx = (i + j) % N;
      if (vSpeed[(idx + 1) % N] - vSpeed[idx] < -0.3) return false;
    }
    return true;
  };

  let elapsedA = 0;
  let elapsedB = 0;

  for (let i = 0; i < N; i++) {
    const distance = Math.round(i * ds);
    const pos = positions[i];

    if (i > 0) {
      elapsedA += ds / Math.max(8, (vSpeedA[i - 1] + vSpeedA[i]) / 2);
      elapsedB += ds / Math.max(8, (vSpeedB[i - 1] + vSpeedB[i]) / 2);
    }

    const speedA = Math.round(vSpeedA[i] * 3.6);
    const speedB = Math.round(vSpeedB[i] * 3.6);

    const inA = inputsFor(vSpeedA, i);
    const inB = inputsFor(vSpeedB, i);
    const throttleA = inA.throttle;
    const brakeA = inA.brake;
    const throttleB = inB.throttle;
    const brakeB = inB.brake;

    // DRS: only full-throttle, high-speed, low-curvature points with no
    // braking within the next ~120 m (i.e. real straight-line zones).
    const drsA =
      throttleA >= 98 && speedA > 265 && curv[i] < 0.002 && noUpcomingBrake(vSpeedA, i) ? 1 : 0;
    const drsB =
      throttleB >= 98 && speedB > 265 && curv[i] < 0.002 && noUpcomingBrake(vSpeedB, i) ? 1 : 0;

    const gearA = gearForSpeed(speedA);
    const gearB = gearForSpeed(speedB);
    const rpmA = estimateRpmForGear(speedA, gearA);
    const rpmB = estimateRpmForGear(speedB, gearB);

    const dominant = speedA >= speedB ? driverA.code : driverB.code;

    telemetry.push({
      distance,
      dominant_driver: dominant,
      x: pos.x,
      y: pos.y,
      [`speed_${driverA.code}`]: speedA,
      [`speed_${driverB.code}`]: speedB,
      [`throttle_${driverA.code}`]: throttleA,
      [`throttle_${driverB.code}`]: throttleB,
      [`brake_${driverA.code}`]: brakeA,
      [`brake_${driverB.code}`]: brakeB,
      [`gear_${driverA.code}`]: gearA,
      [`gear_${driverB.code}`]: gearB,
      [`drs_${driverA.code}`]: drsA,
      [`drs_${driverB.code}`]: drsB,
      [`rpm_${driverA.code}`]: rpmA,
      [`rpm_${driverB.code}`]: rpmB,
      [`time_${driverA.code}`]: Math.round(elapsedA * 1000) / 1000,
      [`time_${driverB.code}`]: Math.round(elapsedB * 1000) / 1000,
      [`delta_${driverB.code}`]: Math.round((elapsedB - elapsedA) * 1000) / 1000,
    });
  }

  return telemetry;
}

export interface GhostTelemetrySample {
  distance: number;
  speedA: number;
  speedB: number;
  throttleA: number;
  throttleB: number;
  brakeA: number;
  brakeB: number;
  gearA: number;
  gearB: number;
  rpmA: number | null;
  rpmB: number | null;
  drsA: boolean;
  drsB: boolean;
  timeA: number | null;
  timeB: number | null;
  timeDeltaSec: number | null;
}

export interface DriverTimeAxis {
  times: number[];
  totalTime: number;
  maxDist: number;
}

export interface DriverTimeSample {
  progress: number;
  distance: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number | null;
  drs: boolean;
  elapsedSec: number;
  finished: boolean;
}

export interface GhostTimeSample extends GhostTelemetrySample {
  progressA: number;
  progressB: number;
  distanceA: number;
  distanceB: number;
  elapsedSec: number;
  totalLapTimeSec: number;
  distanceGapMeters: number;
}

/**
 * Detect whether a telemetry trace encodes brake pressure as binary 0/1
 * (FastF1 & OpenF1 official API behavior) vs continuous 0-100 percentage.
 */
export function isBinaryBrakeChannel(
  points: TelemetryDataPoint[],
  drivers: string[],
): boolean {
  let maxVal = 0;
  let hasPositive = false;
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    for (let d = 0; d < drivers.length; d++) {
      const val = Number(pt[`brake_${drivers[d]}`]);
      if (Number.isFinite(val) && val > 0) {
        hasPositive = true;
        if (val > maxVal) maxVal = val;
        if (maxVal > 1) return false;
      }
    }
  }
  return hasPositive && maxVal <= 1;
}

/** Convert raw brake channel value (0/1 binary or 0..100%) to integer 0..100%. */
export function normalizeBrakePercent(rawValue: unknown, isBinary: boolean): number {
  const v = Number(rawValue);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (isBinary || v <= 1) {
    return Math.round(Math.min(100, Math.max(0, v * 100)));
  }
  return Math.round(Math.min(100, Math.max(0, v)));
}

function finiteNumber(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Sample Ghost Race telemetry at normalized lap distance `progress` [0..1].
 *
 * Unlike array-index lookup (`floor(progress * N)`), this interpolates along the
 * real `distance` axis so non-uniform time-based sampling never drifts ahead or
 * behind track map corners, and normalizes binary 0/1 brake channels to 0/100%.
 */
export function sampleTelemetryAtProgress(
  points: TelemetryDataPoint[],
  progress: number,
  driverA: string,
  driverB: string,
  isBinaryBrake?: boolean,
): GhostTelemetrySample | null {
  const len = points.length;
  if (len === 0) return null;

  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const binary = isBinaryBrake ?? isBinaryBrakeChannel(points, [driverA, driverB]);

  const minDist = finiteNumber(points[0]?.distance, 0);
  const maxDist = finiteNumber(points[len - 1]?.distance, 0);

  let lo = 0;
  let hi = 0;
  let t = 0;

  if (len === 1) {
    lo = 0;
    hi = 0;
    t = 0;
  } else if (maxDist > minDist) {
    const targetDist = minDist + p * (maxDist - minDist);
    if (targetDist <= minDist) {
      lo = 0;
      hi = 0;
    } else if (targetDist >= maxDist) {
      lo = len - 1;
      hi = len - 1;
    } else {
      let low = 0;
      let high = len - 1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (finiteNumber(points[mid]?.distance, 0) <= targetDist) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }
      lo = low;
      hi = Math.min(len - 1, lo + 1);
      const dLo = finiteNumber(points[lo]?.distance, 0);
      const dHi = finiteNumber(points[hi]?.distance, dLo);
      const span = dHi - dLo;
      t = span > 0 ? Math.max(0, Math.min(1, (targetDist - dLo) / span)) : 0;
    }
  } else {
    lo = Math.max(0, Math.min(len - 1, Math.floor(p * (len - 1))));
    hi = Math.min(len - 1, lo + 1);
    t = 0;
  }

  const ptLo = points[lo];
  const ptHi = points[hi];
  const ptNear = t < 0.5 ? ptLo : ptHi;

  const lerpRounded = (key: string): number => {
    const a = finiteNumber(ptLo[key], 0);
    const b = finiteNumber(ptHi[key], a);
    return Math.round(a + (b - a) * t);
  };

  const lerpOptionalInt = (key: string): number | null => {
    const a = Number(ptLo[key]);
    const b = Number(ptHi[key]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return Math.round(a + (b - a) * t);
    }
    if (Number.isFinite(a)) return Math.round(a);
    if (Number.isFinite(b)) return Math.round(b);
    return null;
  };

  const lerpOptionalSec = (key: string): number | null => {
    const a = Number(ptLo[key]);
    const b = Number(ptHi[key]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return Math.round((a + (b - a) * t) * 1000) / 1000;
    }
    if (Number.isFinite(a)) return Math.round(a * 1000) / 1000;
    return null;
  };

  const dLo = finiteNumber(ptLo.distance, 0);
  const dHi = finiteNumber(ptHi.distance, dLo);
  const distance = Math.round(dLo + (dHi - dLo) * t);

  const deltaKey = `delta_${driverB}`;
  const rawDeltaLo = ptLo[deltaKey];
  const rawDeltaHi = ptHi[deltaKey];
  let timeDeltaSec: number | null = null;
  if (typeof rawDeltaLo === 'number' && Number.isFinite(rawDeltaLo)) {
    const hiVal =
      typeof rawDeltaHi === 'number' && Number.isFinite(rawDeltaHi) ? rawDeltaHi : rawDeltaLo;
    timeDeltaSec = Math.round((rawDeltaLo + (hiVal - rawDeltaLo) * t) * 1000) / 1000;
  }

  return {
    distance,
    speedA: lerpRounded(`speed_${driverA}`),
    speedB: lerpRounded(`speed_${driverB}`),
    throttleA: Math.max(0, Math.min(100, lerpRounded(`throttle_${driverA}`))),
    throttleB: Math.max(0, Math.min(100, lerpRounded(`throttle_${driverB}`))),
    brakeA: normalizeBrakePercent(ptNear[`brake_${driverA}`], binary),
    brakeB: normalizeBrakePercent(ptNear[`brake_${driverB}`], binary),
    gearA: Math.max(1, Math.round(finiteNumber(ptNear[`gear_${driverA}`], 1))),
    gearB: Math.max(1, Math.round(finiteNumber(ptNear[`gear_${driverB}`], 1))),
    rpmA: lerpOptionalInt(`rpm_${driverA}`),
    rpmB: lerpOptionalInt(`rpm_${driverB}`),
    drsA: Number(ptNear[`drs_${driverA}`]) >= 0.5 || ptNear[`drs_${driverA}`] === true,
    drsB: Number(ptNear[`drs_${driverB}`]) >= 0.5 || ptNear[`drs_${driverB}`] === true,
    timeA: lerpOptionalSec(`time_${driverA}`),
    timeB: lerpOptionalSec(`time_${driverB}`),
    timeDeltaSec,
  };
}

/** Return true only when at least one point carries a non-zero DRS / Active Aero flag. */
export function hasActiveDrsChannel(
  points: TelemetryDataPoint[],
  drivers: string[],
): boolean {
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    for (let d = 0; d < drivers.length; d++) {
      const raw = pt[`drs_${drivers[d]}`];
      if (raw === true || Number(raw) >= 0.5) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Build a monotonically non-decreasing cumulative lap-time axis (seconds)
 * aligned 1:1 with `points` for a given driver.
 */
export function buildDriverTimeAxis(
  points: TelemetryDataPoint[],
  driverCode: string,
  refDriverCode?: string,
): DriverTimeAxis {
  const len = points.length;
  if (len === 0) return { times: [], totalTime: 0.001, maxDist: 0 };

  const maxDist = finiteNumber(points[len - 1]?.distance, 0);
  const timeKey = `time_${driverCode}`;
  const times = new Array<number>(len);

  let validTimeCount = 0;
  for (let i = 0; i < len; i++) {
    const val = Number(points[i]?.[timeKey]);
    if (Number.isFinite(val)) validTimeCount++;
  }

  if (validTimeCount >= Math.max(2, Math.floor(len * 0.9))) {
    let running = Math.max(0, finiteNumber(points[0]?.[timeKey], 0));
    times[0] = running;
    for (let i = 1; i < len; i++) {
      const raw = Number(points[i]?.[timeKey]);
      const val = Number.isFinite(raw) ? raw : running;
      running = Math.max(running, val);
      times[i] = running;
    }
    const totalTime = times[len - 1];
    if (totalTime > 0.1) {
      return { times, totalTime, maxDist };
    }
  }

  // Integrate dt = dd / v along each distance segment
  times[0] = 0;
  for (let i = 1; i < len; i++) {
    const dPrev = finiteNumber(points[i - 1]?.distance, 0);
    const dCurr = finiteNumber(points[i]?.distance, dPrev);
    const dd = Math.max(0, dCurr - dPrev);
    const vPrev = finiteNumber(points[i - 1]?.[`speed_${driverCode}`], 100);
    const vCurr = finiteNumber(points[i]?.[`speed_${driverCode}`], vPrev);
    const avgMs = Math.max(8, ((vPrev + vCurr) / 2) / 3.6);
    times[i] = times[i - 1] + dd / avgMs;
  }

  // If this driver has a delta_{driverCode} trace against refDriverCode, prefer exact delta offset
  if (refDriverCode && driverCode !== refDriverCode) {
    const deltaKey = `delta_${driverCode}`;
    let validDeltas = 0;
    for (let i = 0; i < len; i++) {
      const d = Number(points[i]?.[deltaKey]);
      if (Number.isFinite(d)) validDeltas++;
    }
    if (validDeltas >= Math.max(2, Math.floor(len * 0.5))) {
      const refAxis = buildDriverTimeAxis(points, refDriverCode);
      let running = 0;
      times[0] = 0;
      for (let i = 1; i < len; i++) {
        const d = Number(points[i]?.[deltaKey]);
        const candidate = Number.isFinite(d) ? refAxis.times[i] + d : times[i];
        running = Math.max(running, candidate);
        times[i] = running;
      }
    }
  }

  return {
    times,
    totalTime: Math.max(0.001, times[len - 1] || 0.001),
    maxDist,
  };
}

/** Sample one driver's telemetry and track progress at a given elapsed lap time. */
export function sampleDriverAtTime(
  points: TelemetryDataPoint[],
  axis: DriverTimeAxis,
  driverCode: string,
  targetTimeSec: number,
  isBinaryBrake = true,
): DriverTimeSample {
  const len = points.length;
  if (len === 0 || axis.times.length !== len) {
    return {
      progress: 0,
      distance: 0,
      speed: 0,
      throttle: 0,
      brake: 0,
      gear: 1,
      rpm: null,
      drs: false,
      elapsedSec: 0,
      finished: false,
    };
  }

  const clampedTime = Math.max(axis.times[0], Math.min(axis.totalTime, targetTimeSec));
  const finished = targetTimeSec >= axis.totalTime;

  let lo = 0;
  let hi = 0;
  let t = 0;

  if (len === 1 || clampedTime <= axis.times[0]) {
    lo = 0;
    hi = 0;
  } else if (clampedTime >= axis.times[len - 1]) {
    lo = len - 1;
    hi = len - 1;
  } else {
    let low = 0;
    let high = len - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (axis.times[mid] <= clampedTime) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    lo = low;
    hi = Math.min(len - 1, lo + 1);
    const tLo = axis.times[lo];
    const tHi = axis.times[hi];
    const span = tHi - tLo;
    t = span > 0 ? Math.max(0, Math.min(1, (clampedTime - tLo) / span)) : 0;
  }

  const ptLo = points[lo];
  const ptHi = points[hi];
  const ptNear = t < 0.5 ? ptLo : ptHi;

  const dLo = finiteNumber(ptLo.distance, 0);
  const dHi = finiteNumber(ptHi.distance, dLo);
  const distance = dLo + (dHi - dLo) * t;
  const minDist = finiteNumber(points[0]?.distance, 0);
  const maxDist = finiteNumber(points[len - 1]?.distance, 0);
  const distSpan = maxDist - minDist;
  const progress =
    distSpan > 0
      ? Math.max(0, Math.min(1, (distance - minDist) / distSpan))
      : len > 1
      ? (lo + t) / (len - 1)
      : 0;

  const lerpInt = (key: string): number => {
    const a = finiteNumber(ptLo[key], 0);
    const b = finiteNumber(ptHi[key], a);
    return Math.round(a + (b - a) * t);
  };

  const rpmLo = Number(ptLo[`rpm_${driverCode}`]);
  const rpmHi = Number(ptHi[`rpm_${driverCode}`]);
  let rpm: number | null = null;
  if (Number.isFinite(rpmLo) && Number.isFinite(rpmHi)) {
    rpm = Math.round(rpmLo + (rpmHi - rpmLo) * t);
  } else if (Number.isFinite(rpmLo)) {
    rpm = Math.round(rpmLo);
  }

  const rawDrs = ptNear[`drs_${driverCode}`];

  return {
    progress,
    distance: Math.round(distance),
    speed: lerpInt(`speed_${driverCode}`),
    throttle: Math.max(0, Math.min(100, lerpInt(`throttle_${driverCode}`))),
    brake: normalizeBrakePercent(ptNear[`brake_${driverCode}`], isBinaryBrake),
    gear: Math.max(1, Math.round(finiteNumber(ptNear[`gear_${driverCode}`], 1))),
    rpm,
    drs: rawDrs === true || Number(rawDrs) >= 0.5,
    elapsedSec: clampedTime,
    finished,
  };
}

/** Sample both ghost cars concurrently at real-time progress01 [0..1] of the slower lap. */
export function sampleGhostAtTime(
  points: TelemetryDataPoint[],
  axisA: DriverTimeAxis,
  axisB: DriverTimeAxis,
  driverA: string,
  driverB: string,
  progress01: number,
  isBinaryBrake?: boolean,
): GhostTimeSample | null {
  if (points.length === 0) return null;
  const binary = isBinaryBrake ?? isBinaryBrakeChannel(points, [driverA, driverB]);
  const p = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const totalLapTimeSec = Math.max(axisA.totalTime, axisB.totalTime);
  const elapsedSec = p * totalLapTimeSec;

  const sampleA = sampleDriverAtTime(points, axisA, driverA, elapsedSec, binary);
  const sampleB = sampleDriverAtTime(points, axisB, driverB, elapsedSec, binary);
  const atCarADist = sampleTelemetryAtProgress(points, sampleA.progress, driverA, driverB, binary);

  return {
    distance: sampleA.distance,
    speedA: sampleA.speed,
    speedB: sampleB.speed,
    throttleA: sampleA.throttle,
    throttleB: sampleB.throttle,
    brakeA: sampleA.brake,
    brakeB: sampleB.brake,
    gearA: sampleA.gear,
    gearB: sampleB.gear,
    rpmA: sampleA.rpm,
    rpmB: sampleB.rpm,
    drsA: sampleA.drs,
    drsB: sampleB.drs,
    timeA: Math.round(sampleA.elapsedSec * 1000) / 1000,
    timeB: Math.round(sampleB.elapsedSec * 1000) / 1000,
    timeDeltaSec: atCarADist?.timeDeltaSec ?? null,
    progressA: sampleA.progress,
    progressB: sampleB.progress,
    distanceA: sampleA.distance,
    distanceB: sampleB.distance,
    elapsedSec,
    totalLapTimeSec,
    distanceGapMeters: Math.round(sampleA.distance - sampleB.distance),
  };
}
