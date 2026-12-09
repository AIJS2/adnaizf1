/**
 * Mathematical F1 World Championship Clinching & Elimination Engine
 * Calculates maximum remaining points, title clinching scenarios, magic numbers,
 * FIA Article 7.2 countback tie-breakers, and elimination thresholds for both
 * Drivers (WDC) and Constructors (WCC).
 */

import { roundPoints } from './data';

export interface ChampionshipRace {
  round: number;
  name?: string;
  date?: string;
  status?: string;
  is_sprint?: boolean;
}

export interface ChampionshipEntry {
  id?: string;
  name: string;
  team?: string;
  position?: number;
  points: number;
  wins?: number;
  podiums?: number;
  countback?: number[];
  color?: string;
  [key: string]: unknown;
}

/**
 * Official FIA Article 7.2 tie-breaker comparator (descending order: best first):
 * 1. Championship points (float-safe to 2 decimals)
 * 2. Grand Prix wins
 * 3. Full Grand Prix classified finishing position countback (P1..P24)
 * 4. Grand Prix podiums
 * 5. Preserved backend position (ascending) as deterministic fallback
 */
export function compareChampionshipEntries(
  a: Pick<ChampionshipEntry, 'points' | 'wins' | 'podiums' | 'countback' | 'position'>,
  b: Pick<ChampionshipEntry, 'points' | 'wins' | 'podiums' | 'countback' | 'position'>
): number {
  const ptA = roundPoints(a.points);
  const ptB = roundPoints(b.points);
  if (ptB !== ptA) return ptB - ptA;

  const cbA = Array.isArray(a.countback) ? a.countback : [];
  const cbB = Array.isArray(b.countback) ? b.countback : [];

  const winA = typeof a.wins === 'number' ? a.wins : Number(a.wins ?? cbA[0] ?? 0);
  const winB = typeof b.wins === 'number' ? b.wins : Number(b.wins ?? cbB[0] ?? 0);
  if (winB !== winA) return winB - winA;

  const maxLen = Math.max(cbA.length, cbB.length);
  for (let i = 0; i < maxLen; i++) {
    const countA = Number(cbA[i]) || 0;
    const countB = Number(cbB[i]) || 0;
    if (countB !== countA) return countB - countA;
  }

  const podA = typeof a.podiums === 'number' ? a.podiums : Number(a.podiums ?? 0);
  const podB = typeof b.podiums === 'number' ? b.podiums : Number(b.podiums ?? 0);
  if (podB !== podA) return podB - podA;

  const posA = Number(a.position) || Number.MAX_SAFE_INTEGER;
  const posB = Number(b.position) || Number.MAX_SAFE_INTEGER;
  return posA - posB;
}

export type TitleStatus = 'CHAMPION' | 'IN_CONTENTION' | 'ELIMINATED';

export interface EvaluatedEntry<T extends ChampionshipEntry = ChampionshipEntry> {
  entry: T;
  position: number;
  points: number;
  gapToLeader: number;
  maxPossiblePoints: number;
  status: TitleStatus;
  isChampion: boolean;
  isEliminated: boolean;
  canWinTitle: boolean;
}

export interface ChampionshipCalculation<T extends ChampionshipEntry = ChampionshipEntry> {
  leader: T | null;
  runnerUp: T | null;
  gap: number;
  totalRaces: number;
  completedRaces: number;
  remainingRaces: number;
  remainingSprints: number;
  maxPointsPerRace: number;
  maxPointsPerSprint: number;
  maxRemainingPoints: number;
  isClinched: boolean;
  champion: T | null;
  magicNumber: number; // Points leader needs to guarantee title without relying on runner-up results
  entries: EvaluatedEntry<T>[];
}

/**
 * Standard F1 Points System (2025+ FIA Sporting Regulations)
 * Grand Prix Win: 25 pts
 * Sprint Win: 8 pts
 * Constructor 1-2 GP: 25 + 18 = 43 pts
 * Constructor 1-2 Sprint: 8 + 7 = 15 pts
 * Fastest lap point (optional/historical): 1 pt
 */
export const F1_POINTS = {
  DRIVER_GP_WIN: 25,
  DRIVER_SPRINT_WIN: 8,
  CONSTRUCTOR_GP_MAX: 43, // 1st (25) + 2nd (18)
  CONSTRUCTOR_SPRINT_MAX: 15, // 1st (8) + 2nd (7)
  FASTEST_LAP_POINT: 0, // 0 for 2025+ FIA regulations, 1 for legacy
} as const;

/**
 * Resolve remaining races and sprint weekends from schedule list.
 */
export function getSeasonRemainingRaces(
  races: ChampionshipRace[] = [],
  fallbackTotalRaces: number = 24,
  fallbackCompletedRaces: number = 0,
  now: Date = new Date()
): {
  totalRaces: number;
  completedRaces: number;
  remainingRaces: number;
  remainingSprints: number;
} {
  if (!races || races.length === 0) {
    const remaining = Math.max(0, fallbackTotalRaces - fallbackCompletedRaces);
    return {
      totalRaces: fallbackTotalRaces,
      completedRaces: fallbackCompletedRaces,
      remainingRaces: remaining,
      remainingSprints: 0,
    };
  }

  let completed = 0;
  let remainingSprints = 0;
  let maxFinishedRound = 0;
  let maxRoundInList = 0;

  for (const r of races) {
    const roundNum = Number(r.round) || 0;
    if (roundNum > maxRoundInList) {
      maxRoundInList = roundNum;
    }

    const statusLower = r.status?.toLowerCase() ?? '';
    const isExplicitlyFinished =
      statusLower === 'finished' ||
      statusLower === 'completed';
    const isExplicitlyOngoing =
      statusLower === 'ongoing' ||
      statusLower === 'live';

    // Date-only strings stay valid until end of race day UTC; full ISO timestamps allow a 4h buffer
    let isPastDate = false;
    if (r.date) {
      const trimmed = r.date.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const raceMs = Date.parse(`${trimmed}T23:59:59Z`);
        if (!Number.isNaN(raceMs)) {
          isPastDate = raceMs < now.getTime();
        }
      } else if (trimmed) {
        const isoReady = trimmed.replace(' ', 'T');
        const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoReady)
          ? isoReady
          : `${isoReady}Z`;
        const raceMs = Date.parse(normalized);
        if (!Number.isNaN(raceMs)) {
          isPastDate = raceMs + 4 * 3600 * 1000 < now.getTime();
        }
      }
    }

    if (isExplicitlyFinished || (isPastDate && !isExplicitlyOngoing)) {
      completed++;
      if (roundNum > maxFinishedRound) {
        maxFinishedRound = roundNum;
      }
    } else {
      if (r.is_sprint) {
        remainingSprints++;
      }
    }
  }

  // Detect whether `races` is a partial sliding window (e.g., Dashboard's 4-race `race_analytics`)
  // rather than the full season calendar.
  const isPartialWindow = maxRoundInList > races.length;
  const total = isPartialWindow
    ? Math.max(fallbackTotalRaces, maxRoundInList)
    : races.length;
  const effectiveCompleted = isPartialWindow
    ? Math.max(completed, maxFinishedRound, fallbackCompletedRaces)
    : completed;
  const remaining = Math.max(0, total - effectiveCompleted);

  return {
    totalRaces: total,
    completedRaces: effectiveCompleted,
    remainingRaces: remaining,
    remainingSprints,
  };
}

/**
 * Calculate maximum remaining points a driver or constructor can theoretically earn.
 */
export function calculateMaxRemainingPoints(
  remainingRaces: number,
  remainingSprints: number = 0,
  isConstructor: boolean = false,
  includeFastestLap: boolean = false
): number {
  if (remainingRaces <= 0) return 0;

  const flPoint = includeFastestLap ? 1 : 0;
  if (isConstructor) {
    const perRace = F1_POINTS.CONSTRUCTOR_GP_MAX + flPoint;
    const perSprint = F1_POINTS.CONSTRUCTOR_SPRINT_MAX;
    return remainingRaces * perRace + remainingSprints * perSprint;
  }

  const perRace = F1_POINTS.DRIVER_GP_WIN + flPoint;
  const perSprint = F1_POINTS.DRIVER_SPRINT_WIN;
  return remainingRaces * perRace + remainingSprints * perSprint;
}

/**
 * Mathematical Title Clinching & Elimination Calculator
 * Evaluates whether P1 has mathematically sealed the championship,
 * or calculates the magic number and marks eliminated contenders.
 */
export function evaluateChampionship<T extends ChampionshipEntry>(
  entries: T[],
  options: {
    races?: ChampionshipRace[];
    remainingRaces?: number;
    remainingSprints?: number;
    totalRaces?: number;
    completedRaces?: number;
    isConstructor?: boolean;
    includeFastestLap?: boolean;
  } = {}
): ChampionshipCalculation<T> {
  const isConstructor = options.isConstructor ?? false;
  const includeFastestLap = options.includeFastestLap ?? false;

  // 1. Determine race counts
  const {
    totalRaces,
    completedRaces,
    remainingRaces: calculatedRemainingRaces,
    remainingSprints: calculatedRemainingSprints,
  } = getSeasonRemainingRaces(
    options.races,
    options.totalRaces ?? 24,
    options.completedRaces ?? 0
  );
  let remainingRaces = calculatedRemainingRaces;
  let remainingSprints = calculatedRemainingSprints;

  // If explicit remaining races passed in options, respect them
  if (typeof options.remainingRaces === 'number') {
    remainingRaces = Math.max(0, options.remainingRaces);
  }
  if (typeof options.remainingSprints === 'number') {
    remainingSprints = Math.max(0, options.remainingSprints);
  }
  // A season cannot have more remaining sprint sessions than remaining GP weekends.
  remainingSprints = Math.min(remainingSprints, remainingRaces);

  const maxPointsPerRace = isConstructor
    ? F1_POINTS.CONSTRUCTOR_GP_MAX + (includeFastestLap ? 1 : 0)
    : F1_POINTS.DRIVER_GP_WIN + (includeFastestLap ? 1 : 0);

  const maxPointsPerSprint = isConstructor
    ? F1_POINTS.CONSTRUCTOR_SPRINT_MAX
    : F1_POINTS.DRIVER_SPRINT_WIN;

  const maxRemainingPoints = roundPoints(
    calculateMaxRemainingPoints(
      remainingRaces,
      remainingSprints,
      isConstructor,
      includeFastestLap
    )
  );

  // Sort entries using official FIA tie-breaker rules (points -> wins -> countback -> podiums)
  const sorted = [...entries].sort(compareChampionshipEntries);

  const leader = sorted[0] || null;
  const runnerUp = sorted[1] || null;

  const leaderPoints = leader ? roundPoints(leader.points) : 0;
  const runnerUpPoints = runnerUp ? roundPoints(runnerUp.points) : 0;
  const gap = roundPoints(Math.max(0, leaderPoints - runnerUpPoints));

  const leaderWins = leader
    ? Number(leader.wins ?? (Array.isArray(leader.countback) ? leader.countback[0] : 0)) || 0
    : 0;
  const runnerUpWins = runnerUp
    ? Number(runnerUp.wins ?? (Array.isArray(runnerUp.countback) ? runnerUp.countback[0] : 0)) || 0
    : 0;
  const leaderOwnsWinsTiebreaker = Boolean(
    leader && runnerUp && leaderWins > runnerUpWins + remainingRaces
  );

  // 2. Clinch Determination
  // A leader is clinched if their gap to P2 is strictly greater than maxRemainingPoints,
  // OR if gap equals maxRemainingPoints and P1 owns the wins tie-breaker (cannot be overtaken on wins).
  let isClinched = false;
  if (leader && sorted.length > 0) {
    if (remainingRaces === 0) {
      isClinched = true;
    } else if (gap > maxRemainingPoints) {
      isClinched = true;
    } else if (gap === maxRemainingPoints && leaderOwnsWinsTiebreaker) {
      isClinched = true;
    }
  }

  // Magic Number: Points leader needs to guarantee the title regardless of rival results.
  // If P1 already owns an unassailable GP wins tie-breaker, matching P2's max ceiling suffices.
  // Otherwise P1 must clear P2's max ceiling strictly (+1 for integer scoring, or next half-point step).
  let magicNumber = 0;
  if (leader && runnerUp && !isClinched) {
    const neededToTie = roundPoints(runnerUpPoints + maxRemainingPoints - leaderPoints);
    const marginNeeded = leaderOwnsWinsTiebreaker ? 0 : 1;
    magicNumber = Math.max(0, roundPoints(neededToTie + marginNeeded));
  }

  // 3. Evaluate each entry status
  const evaluatedEntries: EvaluatedEntry<T>[] = sorted.map((entry, idx) => {
    const pos = idx + 1;
    const pts = roundPoints(entry.points);
    const gapToLeader = roundPoints(Math.max(0, leaderPoints - pts));
    const maxPossiblePoints = roundPoints(pts + maxRemainingPoints);

    let status: TitleStatus = 'IN_CONTENTION';
    let isChampion = false;
    let isEliminated = false;
    let canWinTitle = true;

    if (pos === 1 && isClinched) {
      status = 'CHAMPION';
      isChampion = true;
      canWinTitle = true;
      isEliminated = false;
    } else if (isClinched && pos > 1) {
      status = 'ELIMINATED';
      isChampion = false;
      canWinTitle = false;
      isEliminated = true;
    } else {
      // Not yet clinched overall, check individual elimination
      if (maxPossiblePoints < leaderPoints) {
        status = 'ELIMINATED';
        isEliminated = true;
        canWinTitle = false;
      } else if (maxPossiblePoints === leaderPoints) {
        // Can only tie on points: check wins tie-breaker
        const entryWins =
          Number(entry.wins ?? (Array.isArray(entry.countback) ? entry.countback[0] : 0)) || 0;
        if (entryWins + remainingRaces < leaderWins) {
          status = 'ELIMINATED';
          isEliminated = true;
          canWinTitle = false;
        } else {
          status = 'IN_CONTENTION';
          canWinTitle = true;
          isEliminated = false;
        }
      } else {
        status = 'IN_CONTENTION';
        canWinTitle = true;
        isEliminated = false;
      }
    }

    return {
      entry,
      position: pos,
      points: pts,
      gapToLeader,
      maxPossiblePoints,
      status,
      isChampion,
      isEliminated,
      canWinTitle,
    };
  });

  return {
    leader,
    runnerUp,
    gap,
    totalRaces,
    completedRaces,
    remainingRaces,
    remainingSprints,
    maxPointsPerRace,
    maxPointsPerSprint,
    maxRemainingPoints,
    isClinched,
    champion: isClinched ? leader : null,
    magicNumber,
    entries: evaluatedEntries,
  };
}
