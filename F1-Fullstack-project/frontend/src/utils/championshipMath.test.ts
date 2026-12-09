import { describe, it, expect } from 'vitest';
import {
  calculateMaxRemainingPoints,
  compareChampionshipEntries,
  evaluateChampionship,
  getSeasonRemainingRaces,
} from './championshipMath';
import { formatPoints, roundPoints } from './data';

describe('championshipMath utilities', () => {
  describe('calculateMaxRemainingPoints', () => {
    it('returns 0 when no races remain', () => {
      expect(calculateMaxRemainingPoints(0, 0, false)).toBe(0);
      expect(calculateMaxRemainingPoints(0, 0, true)).toBe(0);
    });

    it('calculates driver maximum points correctly for 3 races with 0 sprints', () => {
      // 3 * 25 = 75
      expect(calculateMaxRemainingPoints(3, 0, false)).toBe(75);
    });

    it('calculates driver maximum points with 1 sprint weekend', () => {
      // 3 * 25 + 1 * 8 = 83
      expect(calculateMaxRemainingPoints(3, 1, false)).toBe(83);
    });

    it('calculates constructor maximum points for 3 races with 0 sprints', () => {
      // 3 * 43 = 129
      expect(calculateMaxRemainingPoints(3, 0, true)).toBe(129);
    });

    it('calculates constructor maximum points with 1 sprint weekend', () => {
      // 3 * 43 + 1 * 15 = 144
      expect(calculateMaxRemainingPoints(3, 1, true)).toBe(144);
    });
  });

  describe('getSeasonRemainingRaces', () => {
    it('calculates completed and remaining races from race list', () => {
      const mockRaces = [
        { round: 1, name: 'GP 1', status: 'Finished', is_sprint: false },
        { round: 2, name: 'GP 2', status: 'Finished', is_sprint: false },
        { round: 3, name: 'GP 3', status: 'Upcoming', is_sprint: true },
        { round: 4, name: 'GP 4', status: 'Upcoming', is_sprint: false },
      ];

      const res = getSeasonRemainingRaces(mockRaces);
      expect(res.totalRaces).toBe(4);
      expect(res.completedRaces).toBe(2);
      expect(res.remainingRaces).toBe(2);
      expect(res.remainingSprints).toBe(1);
    });

    it('handles partial race_analytics sliding window and past dates marked Upcoming', () => {
      const slidingWindow = [
        { round: 17, name: 'Japanese GP', date: '2026-10-11', status: 'Finished' },
        { round: 18, name: 'United States GP', date: '2026-10-25', status: 'Finished' },
        { round: 19, name: 'Mexico City GP', date: '2026-11-01', status: 'Upcoming' },
        { round: 20, name: 'São Paulo GP', date: '2099-11-08', status: 'Upcoming' },
      ];

      const res = getSeasonRemainingRaces(slidingWindow, 23, 18);
      expect(res.totalRaces).toBe(23);
      expect(res.completedRaces).toBe(19);
      expect(res.remainingRaces).toBe(4);
    });
  });

  describe('evaluateChampionship - 2026 Antonelli WDC Clinch Scenario', () => {
    const drivers2026 = [
      { name: 'Andrea Kimi Antonelli', points: 365, wins: 11, team: 'Mercedes' },
      { name: 'George Russell', points: 242, wins: 1, team: 'Mercedes' },
      { name: 'Lewis Hamilton', points: 241, wins: 2, team: 'Ferrari' },
      { name: 'Max Verstappen', points: 236, wins: 2, team: 'Red Bull' },
      { name: 'Charles Leclerc', points: 233, wins: 0, team: 'Ferrari' },
      { name: 'Lando Norris', points: 211, wins: 1, team: 'McLaren' },
    ];

    it('confirms Kimi Antonelli has CLINCHED WDC when 3 or 4 races remain', () => {
      // Antonelli: 365, Russell: 242. Gap = 123 pts.
      // With 4 races remaining without sprints: max = 4 * 25 = 100 pts.
      // Gap 123 > 100 -> Clinched!
      const result = evaluateChampionship(drivers2026, {
        remainingRaces: 4,
        remainingSprints: 0,
      });

      expect(result.isClinched).toBe(true);
      expect(result.champion?.name).toBe('Andrea Kimi Antonelli');
      expect(result.gap).toBe(123);
      expect(result.magicNumber).toBe(0);

      // Antonelli is Champion
      expect(result.entries[0].status).toBe('CHAMPION');
      expect(result.entries[0].isChampion).toBe(true);

      // All contenders are Eliminated
      expect(result.entries[1].status).toBe('ELIMINATED');
      expect(result.entries[1].isEliminated).toBe(true);
      expect(result.entries[2].status).toBe('ELIMINATED');
      expect(result.entries[3].status).toBe('ELIMINATED');
    });

    it('confirms Kimi Antonelli has CLINCHED WDC even with 4 races and 1 sprint', () => {
      // Max remaining points = 4 * 25 + 1 * 8 = 108 pts.
      // Gap 123 > 108 -> Still Clinched!
      const result = evaluateChampionship(drivers2026, {
        remainingRaces: 4,
        remainingSprints: 1,
      });

      expect(result.isClinched).toBe(true);
      expect(result.champion?.name).toBe('Andrea Kimi Antonelli');
    });
  });

  describe('evaluateChampionship - 2026 Mercedes WCC Clinch Scenario', () => {
    const teams2026 = [
      { name: 'Mercedes', points: 607, wins: 12 },
      { name: 'Ferrari', points: 474, wins: 2 },
      { name: 'Red Bull', points: 355, wins: 2 },
      { name: 'McLaren', points: 355, wins: 2 },
    ];

    it('confirms Mercedes has CLINCHED WCC when 3 races remain with no sprints', () => {
      // Mercedes: 607, Ferrari: 474. Gap = 133 pts.
      // 3 races remaining: 3 * 43 = 129 pts max.
      // Gap 133 > 129 -> Clinched!
      const result = evaluateChampionship(teams2026, {
        remainingRaces: 3,
        remainingSprints: 0,
        isConstructor: true,
      });

      expect(result.isClinched).toBe(true);
      expect(result.champion?.name).toBe('Mercedes');
      expect(result.gap).toBe(133);
      expect(result.entries[0].status).toBe('CHAMPION');
      expect(result.entries[1].status).toBe('ELIMINATED');
    });
  });

  describe('evaluateChampionship - Mid-Season Active Contention', () => {
    const activeGrid = [
      { name: 'Leader', points: 150, wins: 4 },
      { name: 'Challenger', points: 135, wins: 3 },
      { name: 'Backmarker', points: 10, wins: 0 },
    ];

    it('evaluates active contention correctly when title is not clinched', () => {
      // Gap = 15 pts, 10 races remaining: max points = 250
      const result = evaluateChampionship(activeGrid, {
        remainingRaces: 10,
        remainingSprints: 0,
      });

      expect(result.isClinched).toBe(false);
      expect(result.champion).toBeNull();
      expect(result.magicNumber).toBeGreaterThan(0);

      // Challenger can still win
      expect(result.entries[1].status).toBe('IN_CONTENTION');
      expect(result.entries[1].canWinTitle).toBe(true);

      // Backmarker with 10 pts + 250 = 260 can theoretically still contest if leader stalls
      expect(result.entries[2].status).toBe('IN_CONTENTION');
    });

    it('marks mathematically eliminated driver when cannot catch leader', () => {
      const lateGrid = [
        { name: 'Leader', points: 300, wins: 8 },
        { name: 'Challenger', points: 280, wins: 4 },
        { name: 'Eliminated Driver', points: 100, wins: 0 },
      ];

      // 2 races remaining: max points = 2 * 25 = 50.
      // Eliminated Driver max = 150 < 300 -> ELIMINATED!
      // Challenger max = 280 + 50 = 330 >= 300 -> IN_CONTENTION!
      const result = evaluateChampionship(lateGrid, {
        remainingRaces: 2,
        remainingSprints: 0,
      });

      expect(result.isClinched).toBe(false);
      expect(result.entries[1].status).toBe('IN_CONTENTION');
      expect(result.entries[2].status).toBe('ELIMINATED');
      expect(result.entries[2].isEliminated).toBe(true);
    });
  });

  describe('FIA half-points, countback tie-breakers & magic number precision', () => {
    it('preserves FIA half-points without rounding drift', () => {
      expect(roundPoints(12.5)).toBe(12.5);
      expect(roundPoints('0.5')).toBe(0.5);
      expect(roundPoints(12.5000000001)).toBe(12.5);
      expect(roundPoints(-0)).toBe(0);
      expect(formatPoints(390)).toBe('390');
      expect(formatPoints(12.5)).toBe('12.5');
      expect(formatPoints('25.00')).toBe('25');

      const halfPtGrid = [
        { name: 'Leader', points: 100.5, wins: 3 },
        { name: 'Rival', points: 75, wins: 2 },
      ];
      // Gap is 25.5 > 25 (1 race left, 0 sprints) -> mathematically clinched by 0.5 pts!
      const calc = evaluateChampionship(halfPtGrid, { remainingRaces: 1, remainingSprints: 0 });
      expect(calc.gap).toBe(25.5);
      expect(calc.isClinched).toBe(true);
      expect(calc.champion?.name).toBe('Leader');
    });

    it('breaks equal-point ties with full FIA P1..P24 countback', () => {
      const tiedDrivers = [
        { name: 'Carlos Sainz', points: 7, wins: 0, countback: [0, 0, 0, 0, 0, 0, 0, 0, 3, 1] },
        { name: 'Fernando Alonso', points: 7, wins: 0, countback: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 1] },
        { name: 'Esteban Ocon', points: 7, wins: 0, countback: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2] },
      ];
      const ranked = [...tiedDrivers].sort(compareChampionshipEntries);
      expect(ranked.map((d) => d.name)).toEqual([
        'Esteban Ocon',
        'Fernando Alonso',
        'Carlos Sainz',
      ]);
    });

    it('accounts for unassailable wins tie-breaker in magic number & clinching', () => {
      // 3 races left = 75 pts max. Leader has 8 wins vs Rival's 1 win (max 4 wins).
      // Gap = 70 -> Leader needs only 5 pts to tie Rival's 275 ceiling and win on countback.
      const almostClinched = [
        { name: 'Leader', points: 270, wins: 8 },
        { name: 'Rival', points: 200, wins: 1 },
      ];
      const calc = evaluateChampionship(almostClinched, { remainingRaces: 3, remainingSprints: 0 });
      expect(calc.isClinched).toBe(false);
      expect(calc.magicNumber).toBe(5);

      // At gap === 75 with unassailable wins lead (8 > 1 + 3), title is already clinched.
      const tiedCeilingClinched = evaluateChampionship(
        [
          { name: 'Leader', points: 275, wins: 8 },
          { name: 'Rival', points: 200, wins: 1 },
        ],
        { remainingRaces: 3, remainingSprints: 0 },
      );
      expect(tiedCeilingClinched.isClinched).toBe(true);
      expect(tiedCeilingClinched.magicNumber).toBe(0);
    });
  });

  describe('getSeasonRemainingRaces date buffers & status parity', () => {
    it('keeps date-only race-day events remaining until 23:59:59Z and respects 4h ISO buffer', () => {
      const dateOnlyRace = [
        { round: 1, name: 'Opening Grand Prix', status: 'Completed', date: '2026-11-08' },
        { round: 2, name: 'Second Grand Prix', status: 'Upcoming', date: '2026-11-19' },
      ];
      const raceDayEvening = getSeasonRemainingRaces(
        dateOnlyRace,
        2,
        0,
        new Date('2026-11-19T18:00:00Z'),
      );
      expect(raceDayEvening.completedRaces).toBe(1);
      expect(raceDayEvening.remainingRaces).toBe(1);

      const isoRace = [
        { round: 1, name: 'Opening Grand Prix', status: 'completed', date: '2026-11-08T17:00:00Z' },
        { round: 2, name: 'Second Grand Prix', status: 'Upcoming', date: '2026-11-19T14:00:00Z' },
      ];
      // 3.5h after lights out: inside 4h buffer -> still remaining
      const withinBuffer = getSeasonRemainingRaces(
        isoRace,
        2,
        0,
        new Date('2026-11-19T17:30:00Z'),
      );
      expect(withinBuffer.remainingRaces).toBe(1);

      // 5h after lights out: outside 4h buffer -> counted as past
      const afterBuffer = getSeasonRemainingRaces(
        isoRace,
        2,
        0,
        new Date('2026-11-19T19:00:00Z'),
      );
      expect(afterBuffer.remainingRaces).toBe(0);
    });

    it('ranks tied championship leaders identically via FIA countback in evaluateChampionship', () => {
      const calc = evaluateChampionship(
        [
          { name: 'Driver B', points: 100, wins: 1, countback: [1, 2] },
          { name: 'Driver A', points: 100, wins: 3, countback: [3, 0] },
        ],
        { remainingRaces: 5, remainingSprints: 0 },
      );
      expect(calc.leader?.name).toBe('Driver A');
      expect(calc.runnerUp?.name).toBe('Driver B');
    });
  });

  describe('2027 24-Round / 10-Sprint Calendar Championship Math', () => {
    const SPRINT_ROUNDS_2027 = new Set([2, 5, 6, 7, 9, 12, 15, 19, 21, 23]);

    const build2027Calendar = (completedCount: number) =>
      Array.from({ length: 24 }, (_, idx) => {
        const round = idx + 1;
        return {
          round,
          name: `2027 Round ${round} GP`,
          status: round <= completedCount ? 'Finished' : 'Upcoming',
          is_sprint: SPRINT_ROUNDS_2027.has(round),
        };
      });

    it('counts all 10 Sprint weekends across a full 24-round 2027 season with no fastest-lap bonus', () => {
      const fullSeason = build2027Calendar(0);
      const remaining = getSeasonRemainingRaces(fullSeason);

      expect(remaining.totalRaces).toBe(24);
      expect(remaining.completedRaces).toBe(0);
      expect(remaining.remainingRaces).toBe(24);
      expect(remaining.remainingSprints).toBe(10);

      // 24 * 25 GP + 10 * 8 Sprint = 680 max driver pts (33 pts per Sprint weekend, 25 per GP)
      expect(calculateMaxRemainingPoints(24, 10, false)).toBe(680);
      // 24 * 43 GP + 10 * 15 Sprint = 1182 max constructor pts (58 pts per Sprint weekend, 43 per GP)
      expect(calculateMaxRemainingPoints(24, 10, true)).toBe(1182);
    });

    it('evaluates WDC and WCC clinching accurately across a 24-round / 10-Sprint 2027 season', () => {
      // After Round 14: 10 GPs + 4 Sprints remaining (R15, R19, R21, R23) -> 282 max driver pts
      const afterRound14 = build2027Calendar(14);
      const rem14 = getSeasonRemainingRaces(afterRound14);
      expect(rem14.totalRaces).toBe(24);
      expect(rem14.completedRaces).toBe(14);
      expect(rem14.remainingRaces).toBe(10);
      expect(rem14.remainingSprints).toBe(4);

      const wdcUnclinched = evaluateChampionship(
        [
          { name: 'Andrea Kimi Antonelli', points: 360, wins: 8, team: 'Mercedes' },
          { name: 'Lando Norris', points: 95, wins: 3, team: 'McLaren' },
        ],
        { races: afterRound14 },
      );
      expect(wdcUnclinched.remainingRaces).toBe(10);
      expect(wdcUnclinched.remainingSprints).toBe(4);
      expect(wdcUnclinched.maxPointsPerRace).toBe(25);
      expect(wdcUnclinched.maxPointsPerSprint).toBe(8);
      expect(wdcUnclinched.maxRemainingPoints).toBe(282);
      // Gap is 265: > 250 (GP-only ceiling) but < 282 (with 4 Sprints) -> NOT clinched
      expect(wdcUnclinched.gap).toBe(265);
      expect(wdcUnclinched.isClinched).toBe(false);
      // Rival can still tie/pass wins (3 + 10 = 13 >= 8), so leader needs 282 - 265 + 1 = 18 pts
      expect(wdcUnclinched.magicNumber).toBe(18);

      // After Round 18: 6 GPs + 3 Sprints remaining (R19, R21, R23) -> 174 max driver pts
      const lateSeason = build2027Calendar(18);
      const wdcClinched = evaluateChampionship(
        [
          { name: 'Andrea Kimi Antonelli', points: 455, wins: 11, team: 'Mercedes' },
          { name: 'Lando Norris', points: 280, wins: 4, team: 'McLaren' },
        ],
        { races: lateSeason },
      );
      expect(wdcClinched.remainingRaces).toBe(6);
      expect(wdcClinched.remainingSprints).toBe(3);
      expect(wdcClinched.maxRemainingPoints).toBe(174);
      // Gap is 175 > 174 -> mathematically clinched!
      expect(wdcClinched.gap).toBe(175);
      expect(wdcClinched.isClinched).toBe(true);
      expect(wdcClinched.champion?.name).toBe('Andrea Kimi Antonelli');
      expect(wdcClinched.magicNumber).toBe(0);

      // WCC with 6 GPs + 3 Sprints remaining -> 6 * 43 + 3 * 15 = 303 max constructor pts
      const wccClinched = evaluateChampionship(
        [
          { name: 'Mercedes', points: 790, wins: 13 },
          { name: 'McLaren', points: 486, wins: 4 },
        ],
        { races: lateSeason, isConstructor: true },
      );
      expect(wccClinched.maxRemainingPoints).toBe(303);
      expect(wccClinched.gap).toBe(304);
      expect(wccClinched.isClinched).toBe(true);
      expect(wccClinched.champion?.name).toBe('Mercedes');
    });
  });
});
