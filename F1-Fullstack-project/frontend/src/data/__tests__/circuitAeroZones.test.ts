import { describe, expect, it } from 'vitest';
import {
  CANONICAL_CIRCUITS,
  getCircuitGeometry,
  sampleCircuitPosition,
} from '../circuitPaths';
import { getCircuitCorners } from '../circuitCorners';
import { resolveCircuitSpec } from '../circuitSpecs';
import {
  buildOrderedZonePoints,
  computeAeroZoneRenderData,
  getCircuitAeroZones,
} from '../circuitAeroZones';

function getBounds(points: Array<{ x: number; y: number }>) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const maxDim = Math.max(maxX - minX, maxY - minY, 1);
  const flipY = (y: number) => maxY + minY - y;
  return { maxDim, flipY };
}

function angleDiffRad(a: number, b: number): number {
  return Math.abs(((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
}

describe('2026 Active Aero Straight Mode Zones across all 25 canonical circuits', () => {
  it('verifies every canonical circuit has straight, chord-free, collision-free Aero zones', () => {
    expect(CANONICAL_CIRCUITS).toHaveLength(25);

    for (const geom of CANONICAL_CIRCUITS) {
      const { maxDim, flipY } = getBounds(geom.points);
      const sfRaw = sampleCircuitPosition(geom, 0.002);
      const sfAnchor = { x: sfRaw.x, y: flipY(sfRaw.y) };

      const defs = getCircuitAeroZones(geom);
      expect(defs.length, `${geom.name} (${geom.location}) should have >= 1 Aero zone`).toBeGreaterThanOrEqual(1);

      const rendered = computeAeroZoneRenderData(geom, flipY, maxDim, sfAnchor);
      expect(rendered).toHaveLength(defs.length);

      for (const zone of rendered) {
        // 1. No diagonal chord jumps between consecutive vertices (even when crossing Start/Finish)
        const ordered = buildOrderedZonePoints(geom, zone.start, zone.end);
        expect(ordered.length).toBeGreaterThan(2);

        let maxJump = 0;
        for (let i = 0; i < ordered.length - 1; i++) {
          const jump = Math.hypot(ordered[i + 1].x - ordered[i].x, ordered[i + 1].y - ordered[i].y) / maxDim;
          if (jump > maxJump) maxJump = jump;
        }
        expect(maxJump, `${geom.name} ${zone.label} has chord jump ${maxJump.toFixed(4)}`).toBeLessThan(0.065);

        // 2. True straightness and gentle-kink check over 40 resampled steps
        const span = zone.start > zone.end ? 1 - zone.start + zone.end : zone.end - zone.start;
        const K = 40;
        const sampled = Array.from({ length: K + 1 }, (_, i) => {
          const d = (zone.start + span * (i / K)) % 1;
          return sampleCircuitPosition(geom, d);
        });

        let arcLen = 0;
        for (let i = 0; i < K; i++) {
          arcLen += Math.hypot(sampled[i + 1].x - sampled[i].x, sampled[i + 1].y - sampled[i].y);
        }
        const chordLen = Math.hypot(sampled[K].x - sampled[0].x, sampled[K].y - sampled[0].y);
        const straightness = arcLen > 0 ? chordLen / arcLen : 0;
        expect(straightness, `${geom.name} ${zone.label} straightness=${straightness.toFixed(4)}`).toBeGreaterThanOrEqual(0.97);

        let maxLocalBendDeg = 0;
        for (let i = 3; i < K - 2; i++) {
          const hA = Math.atan2(sampled[i].y - sampled[i - 3].y, sampled[i].x - sampled[i - 3].x);
          const hB = Math.atan2(sampled[i + 3].y - sampled[i].y, sampled[i + 3].x - sampled[i].x);
          const deg = (angleDiffRad(hA, hB) * 180) / Math.PI;
          if (deg > maxLocalBendDeg) maxLocalBendDeg = deg;
        }
        expect(maxLocalBendDeg, `${geom.name} ${zone.label} maxLocalBend=${maxLocalBendDeg.toFixed(1)}°`).toBeLessThanOrEqual(13);

        // 3. Badge clearance from Start/Finish bar
        const sfDist = Math.hypot(zone.midPoint.x - sfAnchor.x, zone.midPoint.y - sfAnchor.y) / maxDim;
        expect(sfDist, `${geom.name} ${zone.label} overlaps S/F bar (${sfDist.toFixed(3)})`).toBeGreaterThanOrEqual(0.05);
      }

      // 4. Pairwise badge spacing on multi-zone circuits
      for (let i = 0; i < rendered.length; i++) {
        for (let j = i + 1; j < rendered.length; j++) {
          const pairDist =
            Math.hypot(
              rendered[i].midPoint.x - rendered[j].midPoint.x,
              rendered[i].midPoint.y - rendered[j].midPoint.y,
            ) / maxDim;
          expect(
            pairDist,
            `${geom.name} ${rendered[i].label}-${rendered[j].label} overlap (${pairDist.toFixed(3)})`,
          ).toBeGreaterThanOrEqual(0.13);
        }
      }
    }
  });

  it('places Las Vegas Strip Circuit Straight Mode zones on Koval Lane and the Strip without wrap chords', () => {
    const vegas = getCircuitGeometry({
      name: 'Las Vegas Grand Prix',
      location: 'Las Vegas',
      country: 'United States',
    });
    expect(vegas).not.toBeNull();
    expect(vegas?.round).toBe(21);

    const zones = getCircuitAeroZones(vegas!);
    expect(zones).toHaveLength(2);
    expect(zones[0]).toMatchObject({ start: 0.128, end: 0.232, name: 'Koval Lane' });
    expect(zones[1]).toMatchObject({ start: 0.61, end: 0.818, name: 'Las Vegas Strip' });

    const { maxDim, flipY } = getBounds(vegas!.points);
    const ordered = buildOrderedZonePoints(vegas!, zones[1].start, zones[1].end);
    for (let i = 0; i < ordered.length - 1; i++) {
      const jump = Math.hypot(ordered[i + 1].x - ordered[i].x, ordered[i + 1].y - ordered[i].y) / maxDim;
      expect(jump).toBeLessThan(0.03);
    }

    const sfRaw = sampleCircuitPosition(vegas!, 0.002);
    const rendered = computeAeroZoneRenderData(vegas!, flipY, maxDim, { x: sfRaw.x, y: flipY(sfRaw.y) });
    expect(rendered.map((z) => z.label)).toEqual(['AERO 1', 'AERO 2']);
  });

  it('renders Austin COTA (USA GP) Main Pit Straight across Start/Finish and Back Straight accurately', () => {
    const austin = getCircuitGeometry({
      name: 'United States Grand Prix',
      location: 'Austin',
      country: 'United States',
    });
    expect(austin).not.toBeNull();
    expect(austin?.round).toBe(18);

    const zones = getCircuitAeroZones(austin!);
    expect(zones).toHaveLength(2);
    expect(zones[0]).toMatchObject({ start: 0.99, end: 0.098, name: 'Main Pit Straight' });
    expect(zones[1]).toMatchObject({ start: 0.49, end: 0.668, name: 'Back Straight' });

    const { maxDim } = getBounds(austin!.points);
    const pitPts = buildOrderedZonePoints(austin!, zones[0].start, zones[0].end);
    for (let i = 0; i < pitPts.length - 1; i++) {
      const jump = Math.hypot(pitPts[i + 1].x - pitPts[i].x, pitPts[i + 1].y - pitPts[i].y) / maxDim;
      expect(jump).toBeLessThan(0.02);
    }
  });

  it('disambiguates multi-season rounds and multi-venue countries accurately', () => {
    // 2025 R19 was Austin (whereas 2026 R19 is Mexico City)
    const austin2025 = getCircuitGeometry({
      round: 19,
      name: 'United States Grand Prix',
      location: 'Austin',
      country: 'United States',
    });
    expect(austin2025?.name).toBe('Circuit of the Americas');
    expect(
      getCircuitCorners({
        round: 19,
        name: 'United States Grand Prix',
        location: 'Austin',
        country: 'United States',
      }),
    ).toHaveLength(20);

    // 2025 R22 was Las Vegas (whereas 2026 R22 is Qatar)
    const vegas2025 = getCircuitGeometry({
      round: 22,
      name: 'Las Vegas Grand Prix',
      location: 'Las Vegas',
      country: 'United States',
    });
    expect(vegas2025?.name).toBe('Las Vegas Strip Circuit');
    expect(
      getCircuitCorners({
        round: 22,
        name: 'Las Vegas Grand Prix',
        location: 'Las Vegas',
        country: 'United States',
      }),
    ).toHaveLength(17);

    // Spanish GP in Madrid vs Barcelona
    const madridSpec = resolveCircuitSpec({
      name: 'Spanish Grand Prix',
      location: 'Madrid',
      country: 'Spain',
    });
    expect(madridSpec.circuitName).toBe('Madrid Circuit');
    expect(madridSpec.turns).toBe(20);
  });
});
