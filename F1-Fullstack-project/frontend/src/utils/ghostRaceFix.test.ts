import { describe, expect, it } from 'vitest';
import {
  buildDriverTimeAxis,
  generateDemoTelemetry,
  GhostDriverSample,
  hasActiveDrsChannel,
  isBinaryBrakeChannel,
  normalizeBrakePercent,
  sampleGhostAtTime,
  sampleTelemetryAtProgress,
} from './ghostRaceData';
import { CANONICAL_CIRCUITS } from '../data/circuitPaths';
import { getCircuitSpec } from '../data/circuitSpecs';

const driverA: GhostDriverSample = { code: 'VER', name: 'Max Verstappen', team: 'Red Bull', baseColor: '#3671C6' };
const driverB: GhostDriverSample = { code: 'NOR', name: 'Lando Norris', team: 'McLaren', baseColor: '#FF8000' };

describe('generateDemoTelemetry physics fix', () => {
  const circuit = CANONICAL_CIRCUITS.find((c) => c.round === 19)!;
  const points = generateDemoTelemetry(circuit, driverA, driverB, 350);

  it('resolves Mexico spec (Hermano Rodríguez)', () => {
    expect(getCircuitSpec('Autódromo Hermanos Rodríguez').length).toBe('4.304 km');
  });

  it('produces braking (brake > 0) at real corner zones', () => {
    const brakingPts = points.filter((p) => Number(p.brake_VER) > 0).length;
    expect(brakingPts).toBeGreaterThan(25);
  });

  it('keeps throttle at 0 whenever brake is applied', () => {
    let checked = 0;
    for (const p of points) {
      const brk = Number(p.brake_VER);
      const thr = Number(p.throttle_VER);
      if (brk > 0) {
        expect(thr).toBe(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('has extensive braking zones with high brake force', () => {
    const strongBrake = points.filter((p) => Number(p.brake_VER) >= 50).length;
    expect(strongBrake).toBeGreaterThan(8);
  });

  it('resolves the real Mexico track length (4304 m), not the old 5200 m', () => {
    const last = points[points.length - 1];
    expect(last.distance).toBeGreaterThan(4200);
    expect(last.distance).toBeLessThan(4400);
  });

  it('works consistently across several circuits', () => {
    for (const round of [1, 5, 9, 14, 19, 22]) {
      const c = CANONICAL_CIRCUITS.find((x) => x.round === round);
      if (!c) continue;
      const pts = generateDemoTelemetry(c, driverA, driverB, 300);
      const brk = pts.filter((p) => Number(p.brake_VER) > 0).length;
      const speeds = pts.map((p) => Number(p.speed_VER));
      const minSpeed = Math.min(...speeds);
      const maxSpeed = Math.max(...speeds);
      expect(brk).toBeGreaterThan(15);
      expect(minSpeed).toBeLessThanOrEqual(230);
      expect(maxSpeed).toBeGreaterThanOrEqual(280);
    }
  });

  it('produces realistic hairpin slowing and dense braking coverage on Interlagos (R20) and Las Vegas (R21)', () => {
    for (const round of [20, 21]) {
      const c = CANONICAL_CIRCUITS.find((x) => x.round === round)!;
      const pts = generateDemoTelemetry(c, driverA, driverB, 350);
      const brk = pts.filter((p) => Number(p.brake_VER) > 0).length;
      const minSpeed = Math.min(...pts.map((p) => Number(p.speed_VER)));
      expect(brk).toBeGreaterThanOrEqual(35);
      expect(minSpeed).toBeLessThanOrEqual(140);
    }
  });

  it('normalizes binary 0/1 FastF1/OpenF1 brake values to 0/100% and preserves continuous demo brake%', () => {
    const binaryTrace = [
      { distance: 0, speed_VER: 310, speed_NOR: 308, throttle_VER: 100, throttle_NOR: 100, brake_VER: 0, brake_NOR: 0, gear_VER: 8, gear_NOR: 8, drs_VER: 1, drs_NOR: 1 },
      { distance: 300, speed_VER: 140, speed_NOR: 145, throttle_VER: 0, throttle_NOR: 0, brake_VER: 1, brake_NOR: 1, gear_VER: 3, gear_NOR: 4, drs_VER: 0, drs_NOR: 0 },
    ];
    expect(isBinaryBrakeChannel(binaryTrace, ['VER', 'NOR'])).toBe(true);
    expect(normalizeBrakePercent(1, true)).toBe(100);
    expect(normalizeBrakePercent(0, true)).toBe(0);

    const continuousTrace = [
      { distance: 0, speed_VER: 310, brake_VER: 0 },
      { distance: 300, speed_VER: 140, brake_VER: 68 },
    ];
    expect(isBinaryBrakeChannel(continuousTrace, ['VER'])).toBe(false);
    expect(normalizeBrakePercent(68, false)).toBe(68);
  });

  it('samples by real lap distance rather than array index so braking stays aligned to corners', () => {
    // Non-uniform spacing: 2 points across 0..500m (fast straight), then 6 densely clustered points at 950..1000m (hairpin)
    const nonUniform = [
      { distance: 0, speed_VER: 320, speed_NOR: 318, throttle_VER: 100, throttle_NOR: 100, brake_VER: 0, brake_NOR: 0, gear_VER: 8, gear_NOR: 8, drs_VER: 1, drs_NOR: 1, delta_NOR: 0 },
      { distance: 500, speed_VER: 330, speed_NOR: 329, throttle_VER: 100, throttle_NOR: 100, brake_VER: 0, brake_NOR: 0, gear_VER: 8, gear_NOR: 8, drs_VER: 1, drs_NOR: 1, delta_NOR: 0.05 },
      { distance: 920, speed_VER: 190, speed_NOR: 195, throttle_VER: 0, throttle_NOR: 0, brake_VER: 1, brake_NOR: 1, gear_VER: 5, gear_NOR: 5, drs_VER: 0, drs_NOR: 0, delta_NOR: 0.1 },
      { distance: 940, speed_VER: 150, speed_NOR: 155, throttle_VER: 0, throttle_NOR: 0, brake_VER: 1, brake_NOR: 1, gear_VER: 4, gear_NOR: 4, drs_VER: 0, drs_NOR: 0, delta_NOR: 0.12 },
      { distance: 960, speed_VER: 110, speed_NOR: 112, throttle_VER: 0, throttle_NOR: 0, brake_VER: 1, brake_NOR: 1, gear_VER: 3, gear_NOR: 3, drs_VER: 0, drs_NOR: 0, delta_NOR: 0.14 },
      { distance: 980, speed_VER: 85, speed_NOR: 88, throttle_VER: 20, throttle_NOR: 15, brake_VER: 0, brake_NOR: 0, gear_VER: 2, gear_NOR: 2, drs_VER: 0, drs_NOR: 0, delta_NOR: 0.16 },
      { distance: 1000, speed_VER: 130, speed_NOR: 128, throttle_VER: 100, throttle_NOR: 100, brake_VER: 0, brake_NOR: 0, gear_VER: 3, gear_NOR: 3, drs_VER: 0, drs_NOR: 0, delta_NOR: 0.18 },
    ];

    // At 50% lap progress -> 500m (still on the fast straight, NOT index 3's 940m braking zone!)
    const midLap = sampleTelemetryAtProgress(nonUniform, 0.5, 'VER', 'NOR');
    expect(midLap).not.toBeNull();
    expect(midLap!.distance).toBe(500);
    expect(midLap!.speedA).toBe(330);
    expect(midLap!.brakeA).toBe(0);

    // At 94% lap progress -> 940m (braking zone, binary brake=1 normalized to 100%)
    const brakeZone = sampleTelemetryAtProgress(nonUniform, 0.94, 'VER', 'NOR');
    expect(brakeZone).not.toBeNull();
    expect(brakeZone!.distance).toBe(940);
    expect(brakeZone!.brakeA).toBe(100);
    expect(brakeZone!.brakeB).toBe(100);
    expect(brakeZone!.timeDeltaSec).toBe(0.12);
  });

  it('detects absent vs active DRS signal cleanly', () => {
    const noDrs = [
      { distance: 0, drs_VER: 0, drs_NOR: 0 },
      { distance: 100, drs_VER: 0 },
    ];
    expect(hasActiveDrsChannel(noDrs, ['VER', 'NOR'])).toBe(false);

    const withDrs = [
      { distance: 0, drs_VER: 0, drs_NOR: 0 },
      { distance: 100, drs_VER: 1, drs_NOR: 0 },
    ];
    expect(hasActiveDrsChannel(withDrs, ['VER', 'NOR'])).toBe(true);
  });

  it('clamps sentinel throttle values > 100 to 100 in sampleTelemetryAtProgress', () => {
    const dirty = [
      { distance: 0, speed_VER: 310, throttle_VER: 104, brake_VER: 0, gear_VER: 8 },
      { distance: 100, speed_VER: 315, throttle_VER: 104, brake_VER: 0, gear_VER: 8 },
    ];
    const sample = sampleTelemetryAtProgress(dirty, 0.5, 'VER', 'NOR');
    expect(sample).not.toBeNull();
    expect(sample!.throttleA).toBe(100);
  });

  it('advances faster car ahead in time mode and varies progress speed physically between straights and corners', () => {
    const c = CANONICAL_CIRCUITS.find((x) => x.round === 20)!;
    const pts = generateDemoTelemetry(c, driverA, driverB, 350);
    const axisA = buildDriverTimeAxis(pts, 'VER', 'VER');
    const axisB = buildDriverTimeAxis(pts, 'NOR', 'VER');

    // Car A (VER) has higher top speed & lateral grip, so Car A reaches lap finish in fewer seconds
    expect(axisA.totalTime).toBeLessThan(axisB.totalTime);

    const mid = sampleGhostAtTime(pts, axisA, axisB, 'VER', 'NOR', 0.5, false);
    expect(mid).not.toBeNull();
    expect(mid!.progressA).toBeGreaterThan(mid!.progressB);
    expect(mid!.distanceA).toBeGreaterThan(mid!.distanceB);

    // Progress delta per fixed dt must be larger when Car A is faster than when slowing at a corner
    let maxStep = 0;
    let minStep = Infinity;
    for (let p = 0.05; p <= 0.9; p += 0.05) {
      const s0 = sampleGhostAtTime(pts, axisA, axisB, 'VER', 'NOR', p, false)!;
      const s1 = sampleGhostAtTime(pts, axisA, axisB, 'VER', 'NOR', p + 0.01, false)!;
      const dp = s1.progressA - s0.progressA;
      if (dp > maxStep) maxStep = dp;
      if (dp < minStep) minStep = dp;
    }
    expect(maxStep).toBeGreaterThan(minStep * 1.5);
  });
});
