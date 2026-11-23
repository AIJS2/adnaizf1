import { describe, expect, it } from 'vitest';
import type { LiveTimingMessage } from '../../types/f1';
import {
  extractDriverStewardStatuses,
  formatPenaltyLabel,
  formatStewardTooltip,
} from '../stewardsStatus';

describe('stewardsStatus', () => {
  it('parses newest-first Race Control messages chronologically for penalties and investigations', () => {
    const newestFirst: LiveTimingMessage[] = [
      {
        time: '2026-11-22T04:37:15',
        msg: 'TURN 14 INCIDENT INVOLVING CARS 11 (PER) AND 51 (CAM) NOTED - CAUSING A COLLISION (20:33:38)',
      },
      {
        time: '2026-11-22T04:35:00',
        msg: 'FIA STEWARDS: TURN 8 INCIDENT INVOLVING CAR 1 (NOR) NO FURTHER ACTION',
      },
      {
        time: '2026-11-22T04:31:29',
        msg: 'FIA STEWARDS: 10 SECOND TIME PENALTY FOR CAR 44 (HAM) - LEAVING THE TRACK AND GAINING AN ADVANTAGE (20:22:42)',
      },
      {
        time: '2026-11-22T04:26:44',
        msg: 'FIA STEWARDS: TURN 8 INCIDENT INVOLVING CARS 44 (HAM) AND 1 (NOR) UNDER INVESTIGATION - LEAVING THE TRACK AND GAINING AN ADVANTAGE (20:22:42)',
      },
      {
        time: '2026-11-22T04:17:59',
        msg: 'CAR 27 (HUL) TIME 1:43.760 DELETED - TRACK LIMITS AT TURN 14 LAP 8 20:16:57',
      },
    ];

    const result = extractDriverStewardStatuses(newestFirst);

    expect(result.has('HUL')).toBe(false);
    expect(result.has('NOR')).toBe(false);

    const ham = result.get('HAM');
    expect(ham).toBeDefined();
    expect(ham?.penaltySeconds).toBe(10);
    expect(ham?.underInvestigation).toBe(false);
    expect(formatPenaltyLabel(ham)).toBe('+10s');
    expect(formatStewardTooltip(ham)).toContain('10 SECOND TIME PENALTY');

    const per = result.get('PER');
    const cam = result.get('CAM');
    expect(per?.noted).toBe(true);
    expect(cam?.noted).toBe(true);
  });

  it('accumulates multiple penalties, drive-throughs, and black-and-white flags', () => {
    const messages: LiveTimingMessage[] = [
      {
        time: '2026-11-22T05:01:31',
        msg: 'FIA STEWARDS: INCIDENT INVOLVING CARS 6 (HAD) AND 63 (RUS) WILL BE INVESTIGATED AFTER THE RACE (20:35:11)',
      },
      {
        time: '2026-11-22T04:42:00',
        msg: 'FIA STEWARDS: DRIVE THROUGH PENALTY FOR CAR 10 (GAS) - SPEEDING IN PIT LANE',
      },
      {
        time: '2026-11-22T04:40:00',
        msg: 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - TRACK LIMITS',
      },
      {
        time: '2026-11-22T04:36:00',
        msg: 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - FORCING ANOTHER DRIVER OFF TRACK',
      },
      {
        time: '2026-11-22T04:30:00',
        msg: 'BLACK AND WHITE FLAG FOR CAR 16 (LEC) - TRACK LIMITS',
      },
    ];

    const result = extractDriverStewardStatuses(messages);
    expect(formatPenaltyLabel(result.get('RUS'))).toBe('+10s');
    expect(formatPenaltyLabel(result.get('GAS'))).toBe('DT');
    expect(result.get('HAD')?.underInvestigation).toBe(true);
    expect(result.get('RUS')?.underInvestigation).toBe(true);
    expect(result.get('LEC')?.blackWhiteFlag).toBe(true);
  });
});
