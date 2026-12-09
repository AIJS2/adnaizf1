import {
  CircuitGeometry,
  getCircuitGeometry,
  sampleCircuitPosition,
} from './circuitPaths';

export interface StraightModeZoneDef {
  /** Normalized lap distance start in [0, 1). May exceed end when crossing Start/Finish. */
  start: number;
  /** Normalized lap distance end in [0, 1). */
  end: number;
  /** Human-readable straight name for accessibility/tooltips. */
  name: string;
}

export interface RenderedAeroZone {
  label: string;
  name: string;
  start: number;
  end: number;
  /** SVG display-space points (after flipY), in strict track travel order. */
  points: Array<{ x: number; y: number }>;
  polyline: string;
  /** SVG display-space badge center coordinate. */
  midPoint: { x: number; y: number };
}

/**
 * Curvature-verified Active Aero Straight Mode zones for all 27 canonical circuits,
 * keyed by canonical circuit ID (1..27, including 2027 venues Portimão & Istanbul Park).
 *
 * Zones wrapping across Start/Finish intentionally specify start > end and are assembled
 * in track-travel order by buildOrderedZonePoints so SVG polylines never draw chords.
 */
export const CIRCUIT_AERO_ZONES: Record<number, StraightModeZoneDef[]> = {
  1: [
    { start: 0.935, end: 0.050, name: 'Main Pit Straight' },
    { start: 0.112, end: 0.188, name: 'Turn 2 to Turn 3' },
    { start: 0.435, end: 0.515, name: 'Lakeside Drive' },
    { start: 0.715, end: 0.768, name: 'Turn 10 to Turn 11' },
  ],
  2: [
    { start: 0.672, end: 0.862, name: 'Back Straight' },
    { start: 0.968, end: 0.085, name: 'Main Pit Straight' },
  ],
  3: [
    { start: 0.990, end: 0.102, name: 'Main Pit Straight' },
    { start: 0.715, end: 0.838, name: 'Back Straight (130R Approach)' },
  ],
  4: [
    { start: 0.992, end: 0.056, name: 'Main Pit Straight' },
    { start: 0.470, end: 0.562, name: 'Turn 10 to Turn 11' },
    { start: 0.680, end: 0.888, name: 'Back Straight' },
  ],
  5: [
    { start: 0.335, end: 0.438, name: 'Turn 7 to Turn 8' },
    { start: 0.655, end: 0.870, name: 'Casino Straight' },
    { start: 0.922, end: 0.036, name: 'Main Pit Straight' },
  ],
  6: [
    { start: 0.960, end: 0.044, name: 'Main Pit Straight' },
  ],
  7: [
    { start: 0.960, end: 0.152, name: 'Main Pit Straight' },
    { start: 0.648, end: 0.728, name: 'Back Straight' },
  ],
  8: [
    { start: 0.948, end: 0.082, name: 'Main Pit Straight' },
    { start: 0.125, end: 0.298, name: 'Turn 1 to Turn 3' },
    { start: 0.342, end: 0.486, name: 'Turn 3 to Turn 4' },
  ],
  9: [
    { start: 0.232, end: 0.312, name: 'Wellington Straight' },
    { start: 0.728, end: 0.830, name: 'Hangar Straight' },
  ],
  10: [
    { start: 0.986, end: 0.039, name: 'Main Pit Straight' },
    { start: 0.215, end: 0.330, name: 'Kemmel Straight' },
  ],
  11: [
    { start: 0.972, end: 0.122, name: 'Main Pit Straight' },
    { start: 0.198, end: 0.240, name: 'Turn 1 to Turn 2' },
  ],
  12: [
    { start: 0.916, end: 0.058, name: 'Main Pit Straight' },
    { start: 0.618, end: 0.710, name: 'Back Straight' },
  ],
  13: [
    { start: 0.954, end: 0.142, name: 'Main Pit Straight' },
    { start: 0.515, end: 0.662, name: 'Serraglio Back Straight' },
    { start: 0.732, end: 0.870, name: 'Ascari to Parabolica' },
  ],
  14: [
    { start: 0.960, end: 0.152, name: 'Main Pit Straight' },
    { start: 0.648, end: 0.728, name: 'Back Straight' },
  ],
  15: [
    { start: 0.848, end: 0.034, name: 'Main Waterfront Straight' },
    { start: 0.122, end: 0.235, name: 'Turn 2 to Turn 3' },
  ],
  16: [
    { start: 0.940, end: 0.115, name: 'Main Pit Straight' },
    { start: 0.188, end: 0.260, name: 'Turn 3 to Turn 4' },
    { start: 0.520, end: 0.614, name: 'Back Straight' },
  ],
  17: [
    { start: 0.992, end: 0.066, name: 'Main Pit Straight' },
    { start: 0.218, end: 0.282, name: 'Raffles Boulevard' },
    { start: 0.638, end: 0.712, name: 'Esplanade Drive' },
    { start: 0.798, end: 0.866, name: 'Bayfront Back Straight' },
  ],
  18: [
    { start: 0.990, end: 0.098, name: 'Main Pit Straight' },
    { start: 0.490, end: 0.668, name: 'Back Straight' },
  ],
  19: [
    { start: 0.992, end: 0.260, name: 'Main Pit Straight' },
    { start: 0.340, end: 0.458, name: 'Turn 3 to Turn 4' },
    { start: 0.742, end: 0.830, name: 'Back Straight' },
  ],
  20: [
    { start: 0.955, end: 0.060, name: 'Main Pit Straight' },
    { start: 0.188, end: 0.305, name: 'Reta Oposta' },
  ],
  21: [
    { start: 0.128, end: 0.232, name: 'Koval Lane' },
    { start: 0.610, end: 0.818, name: 'Las Vegas Strip' },
  ],
  22: [
    { start: 0.946, end: 0.118, name: 'Main Pit Straight' },
  ],
  23: [
    { start: 0.298, end: 0.482, name: 'First Back Straight' },
    { start: 0.572, end: 0.678, name: 'Second Back Straight' },
  ],
  24: [
    { start: 0.535, end: 0.610, name: 'Turn 19 to Turn 22' },
    { start: 0.825, end: 0.885, name: 'Turn 25 to Turn 27' },
    { start: 0.924, end: 0.062, name: 'Main Pit Straight' },
  ],
  25: [
    { start: 0.992, end: 0.165, name: 'Main Pit Straight' },
  ],
  // 26: Autódromo Internacional do Algarve (Portimão, Portugal)
  26: [
    { start: 0.938, end: 0.100, name: 'Main Pit Straight' },
    { start: 0.268, end: 0.343, name: 'Turn 4 to Turn 5' },
  ],
  // 27: Istanbul Park (Istanbul, Türkiye)
  27: [
    { start: 0.975, end: 0.062, name: 'Main Pit Straight' },
    { start: 0.787, end: 0.887, name: 'Back Straight (Turn 11 to Turn 12)' },
  ],
};

function detectFallbackStraightZones(geom: CircuitGeometry): StraightModeZoneDef[] {
  if (!geom.points || geom.points.length < 20) {
    return [{ start: 0.01, end: 0.08, name: 'Main Straight' }];
  }

  const N = 200;
  const sampled = Array.from({ length: N }, (_, i) => sampleCircuitPosition(geom, i / N));
  const W = 2;
  const headings = sampled.map((_, i) => {
    const prev = sampled[(i - W + N) % N];
    const next = sampled[(i + W) % N];
    return Math.atan2(next.y - prev.y, next.x - prev.x);
  });

  const isStraight = headings.map((_, i) => {
    const hPrev = headings[(i - W + N) % N];
    const hNext = headings[(i + W) % N];
    let diff = Math.abs(hNext - hPrev);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    return (diff * 180) / Math.PI < 12;
  });

  if (isStraight.every(Boolean)) {
    return [{ start: 0.02, end: 0.18, name: 'Main Straight' }];
  }

  const firstFalse = isStraight.indexOf(false);
  if (firstFalse === -1) {
    return [{ start: 0.02, end: 0.18, name: 'Main Straight' }];
  }

  const runs: Array<{ start: number; end: number; len: number }> = [];
  let inRun = false;
  let runStart = 0;

  for (let step = 0; step <= N; step++) {
    const idx = (firstFalse + step) % N;
    if (isStraight[idx] && !inRun) {
      inRun = true;
      runStart = idx;
    } else if (!isStraight[idx] && inRun) {
      inRun = false;
      const runEnd = (idx - 1 + N) % N;
      const len = ((runEnd - runStart + N) % N) + 1;
      if (len >= 10) {
        runs.push({ start: runStart / N, end: runEnd / N, len });
      }
    }
  }

  runs.sort((a, b) => b.len - a.len);
  const picked = runs.slice(0, 2);
  if (picked.length === 0) {
    return [{ start: 0.01, end: 0.08, name: 'Main Straight' }];
  }

  return picked.map((r, i) => ({
    start: Number(r.start.toFixed(3)),
    end: Number(r.end.toFixed(3)),
    name: i === 0 ? 'Main Straight' : `Straight ${i + 1}`,
  }));
}

/**
 * Resolve verified Active Aero Straight Mode zones for a circuit geometry.
 * Matches by canonical venue identity (location, name, aliases, circuitKey, country)
 * BEFORE falling back to legacy numeric `round` so shifted multi-season calendars
 * (e.g. 2027 R1 Bahrain vs 2026 R1 Melbourne) always map to the true circuit zones.
 */
export function getCircuitAeroZones(geom: CircuitGeometry): StraightModeZoneDef[] {
  const canonicalMatch = getCircuitGeometry({
    circuitKey: geom.circuitKey,
    name: geom.name,
    location: geom.location,
    country: geom.country,
  });

  if (canonicalMatch && CIRCUIT_AERO_ZONES[canonicalMatch.round]) {
    return CIRCUIT_AERO_ZONES[canonicalMatch.round];
  }

  const hasIdentityText = Boolean(
    (geom.location && geom.location.trim()) ||
      (geom.name && geom.name.trim()) ||
      (geom.country && geom.country.trim()),
  );
  const byRound = CIRCUIT_AERO_ZONES[geom.round];
  if (byRound && !hasIdentityText) {
    return byRound;
  }

  return detectFallbackStraightZones(geom);
}

/**
 * Build ordered polyline vertices for a zone interval [start, end].
 * When start > end (crossing Start/Finish at d=1->0), vertices with d > start come first,
 * followed by vertices with d < end, preserving true travel order with no diagonal chord.
 */
export function buildOrderedZonePoints(
  geom: CircuitGeometry,
  start: number,
  end: number,
): Array<{ x: number; y: number }> {
  const startPt = sampleCircuitPosition(geom, start);
  const endPt = sampleCircuitPosition(geom, end);

  const interior =
    start > end
      ? [
          ...geom.points.filter((p) => p.d > start),
          ...geom.points.filter((p) => p.d < end),
        ]
      : geom.points.filter((p) => p.d > start && p.d < end);

  return [
    startPt,
    ...interior.map((p) => ({ x: p.x, y: p.y })),
    endPt,
  ];
}

/**
 * Compute SVG-ready Straight Mode polylines and collision-free badge placements.
 */
export function computeAeroZoneRenderData(
  geom: CircuitGeometry,
  flipY: (y: number) => number,
  maxDim: number,
  sfAnchor: { x: number; y: number } | null,
): RenderedAeroZone[] {
  const zonesDef = getCircuitAeroZones(geom);
  if (!geom.points.length || zonesDef.length === 0) return [];

  let sumX = 0;
  let sumY = 0;
  for (const p of geom.points) {
    sumX += p.x;
    sumY += flipY(p.y);
  }
  const cx = sumX / geom.points.length;
  const cy = sumY / geom.points.length;

  const sampleFlipped = (d: number) => {
    const normalizedD = ((d % 1) + 1) % 1;
    const pt = sampleCircuitPosition(geom, normalizedD);
    return { x: pt.x, y: flipY(pt.y) };
  };

  const placedBadges: Array<{ x: number; y: number }> = [];
  const candidateFractions = [0.5, 0.28, 0.72, 0.22, 0.78];

  return zonesDef.map((z, idx) => {
    const rawPts = buildOrderedZonePoints(geom, z.start, z.end);
    const flippedPts = rawPts.map((p) => ({ x: p.x, y: flipY(p.y) }));
    const polyline = flippedPts.map((p) => `${p.x},${p.y}`).join(' ');

    const span = z.start > z.end ? 1 - z.start + z.end : z.end - z.start;
    let chosen: {
      score: number;
      sfDist: number;
      pairDist: number;
      x: number;
      y: number;
      d: number;
    } | null = null;

    for (const frac of candidateFractions) {
      const d = (z.start + span * frac) % 1;
      const candPt = sampleFlipped(d);
      const sfDist = sfAnchor
        ? Math.hypot(candPt.x - sfAnchor.x, candPt.y - sfAnchor.y) / maxDim
        : 1;
      const pairDist =
        placedBadges.length > 0
          ? Math.min(
              ...placedBadges.map(
                (pb) => Math.hypot(candPt.x - pb.x, candPt.y - pb.y) / maxDim,
              ),
            )
          : 1;
      const score = Math.min(sfDist / 0.075, pairDist / 0.14);

      if (frac === 0.5 && score >= 1.0) {
        chosen = { score, sfDist, pairDist, x: candPt.x, y: candPt.y, d };
        break;
      }

      if (!chosen || score > chosen.score) {
        chosen = { score, sfDist, pairDist, x: candPt.x, y: candPt.y, d };
      }
    }

    let badgeX = chosen?.x ?? flippedPts[0].x;
    let badgeY = chosen?.y ?? flippedPts[0].y;
    const bestD = chosen?.d ?? z.start;

    if (chosen && (chosen.sfDist < 0.065 || chosen.pairDist < 0.13)) {
      const pPrev = sampleFlipped(bestD - 0.005);
      const pNext = sampleFlipped(bestD + 0.005);
      const tx = pNext.x - pPrev.x;
      const ty = pNext.y - pPrev.y;
      const tLen = Math.hypot(tx, ty) || 1;
      let nx = -ty / tLen;
      let ny = tx / tLen;
      if (nx * (badgeX - cx) + ny * (badgeY - cy) < 0) {
        nx = -nx;
        ny = -ny;
      }
      badgeX += nx * maxDim * 0.055;
      badgeY += ny * maxDim * 0.055;
    }

    placedBadges.push({ x: badgeX, y: badgeY });

    return {
      label: `AERO ${idx + 1}`,
      name: z.name,
      start: z.start,
      end: z.end,
      points: flippedPts,
      polyline,
      midPoint: { x: badgeX, y: badgeY },
    };
  });
}
