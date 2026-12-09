import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LiveTimingCircuit, LiveTimingData, LiveTimingMessage } from '../../types/f1';
import type { LiveSessionPauseState } from '../liveSessionState';
import { LiveCircuitMap } from '../../components/ui/LiveCircuitMap';
import {
  classifyRaceControlBadge,
  classifyTrackStatusKind,
  extractActiveYellowSectors,
  formatYellowSectorSubtitle,
  parseTrackFlagPreviewParam,
  resolveTrackFlagState,
  trackFlagKindToStatusString,
  type TrackFlagKind,
} from '../trackFlagStatus';

const NOT_PAUSED: LiveSessionPauseState = {
  isPaused: false,
  badgeLabel: null,
  detailLabel: null,
  allCarsInPit: false,
  onTrackCount: 20,
};

function makeData(overrides: Partial<LiveTimingData> = {}): LiveTimingData {
  return {
    lines: [],
    trackStatus: 'GREEN',
    weather: { air: '24°C', track: '38°C', humidity: '45%', rain: 'DRY' },
    messages: [],
    status: 'live',
    isLiveSession: true,
    session_state: 'live',
    session_paused: false,
    pause_reason: null,
    pause_detail: null,
    session_title: 'Abu Dhabi Grand Prix - Race',
    qualifying_part: null,
    circuit: null,
    lap: 18,
    total_laps: 58,
    clock: { utc: '', remaining: '01:02:00', extrapolating: true },
    last_session: null,
    ...overrides,
  };
}

function rc(msg: string, time = '14:15:00', type?: string): LiveTimingMessage {
  return type ? { time, msg, type } : { time, msg };
}

describe('extractActiveYellowSectors', () => {
  it('parses newest-first single and double yellow messages and handles sector clearing', () => {
    const messages: LiveTimingMessage[] = [
      rc('CLEAR IN TRACK SECTOR 14', '14:16:00'),
      rc('DOUBLE YELLOW IN TRACK SECTOR 15', '14:15:30'),
      rc('YELLOW IN TRACK SECTOR 14', '14:15:00'),
      rc('YELLOW IN TRACK SECTOR 7', '14:14:00'),
      rc('TRACK CLEAR', '14:12:00'),
      rc('YELLOW IN TRACK SECTOR 2', '14:10:00'),
    ];

    expect(extractActiveYellowSectors(messages)).toEqual({
      yellowSectors: [7],
      doubleYellowSectors: [15],
    });
  });

  it('handles escalation and de-escalation on the same sector', () => {
    const escalated = [
      rc('DOUBLE YELLOW IN TRACK SECTOR 14', '14:16:00'),
      rc('YELLOW IN TRACK SECTOR 14', '14:15:00'),
    ];
    expect(extractActiveYellowSectors(escalated)).toEqual({
      yellowSectors: [],
      doubleYellowSectors: [14],
    });

    const deEscalated = [
      rc('YELLOW IN TRACK SECTOR 14', '14:17:00'),
      rc('DOUBLE YELLOW IN TRACK SECTOR 14', '14:16:00'),
    ];
    expect(extractActiveYellowSectors(deEscalated)).toEqual({
      yellowSectors: [14],
      doubleYellowSectors: [],
    });
  });

  it('clears all active yellow sectors on TRACK CLEAR, GREEN LIGHT, and CHEQUERED FLAG', () => {
    for (const clearMsg of [
      'TRACK CLEAR',
      'GREEN LIGHT - PIT EXIT OPEN',
      'CHEQUERED FLAG',
    ]) {
      const messages = [
        rc(clearMsg, '14:20:00'),
        rc('DOUBLE YELLOW IN TRACK SECTOR 15', '14:19:00'),
        rc('YELLOW IN TRACK SECTOR 14', '14:18:00'),
      ];
      expect(extractActiveYellowSectors(messages)).toEqual({
        yellowSectors: [],
        doubleYellowSectors: [],
      });
    }
  });

  it('prefers backend-supplied arrays when non-empty and deduplicates overlap in favor of double yellow', () => {
    const messages = [rc('YELLOW IN TRACK SECTOR 3')];

    expect(extractActiveYellowSectors(messages, [15, 14, 14, -1, 0], [15])).toEqual({
      yellowSectors: [14],
      doubleYellowSectors: [15],
    });

    // When backend supplies yellow only and doubleYellow is omitted, merges parsed double yellow
    const mixedMessages = [rc('DOUBLE YELLOW IN TRACK SECTOR 9')];
    expect(extractActiveYellowSectors(mixedMessages, [14], undefined)).toEqual({
      yellowSectors: [14],
      doubleYellowSectors: [9],
    });

    // Falls back to messages when backend arrays are omitted or both empty
    expect(extractActiveYellowSectors(messages, [], [])).toEqual({
      yellowSectors: [3],
      doubleYellowSectors: [],
    });
  });
});

describe('classifyTrackStatusKind & helpers', () => {
  it('classifies numeric SignalR codes and string variants accurately', () => {
    expect(classifyTrackStatusKind('1')).toBe('green');
    expect(classifyTrackStatusKind('AllClear')).toBe('green');
    expect(classifyTrackStatusKind('2')).toBe('yellow');
    expect(classifyTrackStatusKind('YELLOW')).toBe('yellow');
    expect(classifyTrackStatusKind('DOUBLE YELLOW')).toBe('double_yellow');
    expect(classifyTrackStatusKind('4')).toBe('sc');
    expect(classifyTrackStatusKind('SCDeployed')).toBe('sc');
    expect(classifyTrackStatusKind('SAFETY CAR')).toBe('sc');
    expect(classifyTrackStatusKind('5')).toBe('red');
    expect(classifyTrackStatusKind('RED')).toBe('red');
    expect(classifyTrackStatusKind('6')).toBe('vsc');
    expect(classifyTrackStatusKind('VSC')).toBe('vsc');
    expect(classifyTrackStatusKind('VIRTUAL SAFETY CAR')).toBe('vsc');
    expect(classifyTrackStatusKind('7')).toBe('vsc_ending');
    expect(classifyTrackStatusKind('VSC ENDING')).toBe('vsc_ending');
    expect(classifyTrackStatusKind('VSCEnding')).toBe('vsc_ending');
    expect(classifyTrackStatusKind('CHEQUERED FLAG')).toBe('chequered');
  });

  it('parses preview flag query param aliases and formats sector subtitles', () => {
    expect(parseTrackFlagPreviewParam('live')).toBeNull();
    expect(parseTrackFlagPreviewParam('')).toBeNull();
    expect(parseTrackFlagPreviewParam('yel')).toBe('yellow');
    expect(parseTrackFlagPreviewParam('double-yellow')).toBe('double_yellow');
    expect(parseTrackFlagPreviewParam('vsc')).toBe('vsc');
    expect(parseTrackFlagPreviewParam('vsc-ending')).toBe('vsc_ending');
    expect(parseTrackFlagPreviewParam('sc')).toBe('sc');
    expect(parseTrackFlagPreviewParam('red')).toBe('red');
    expect(parseTrackFlagPreviewParam('unknown')).toBeNull();

    expect(formatYellowSectorSubtitle([], [])).toBeNull();
    expect(formatYellowSectorSubtitle([14], [])).toBe('SECTOR 14');
    expect(formatYellowSectorSubtitle([14], [15])).toBe('SECTORS 14 · 15');

    expect(trackFlagKindToStatusString('double_yellow')).toBe('DOUBLE YELLOW');
    expect(trackFlagKindToStatusString('vsc_ending')).toBe('VSC ENDING');
    expect(trackFlagKindToStatusString('sc')).toBe('SC');
  });
});

describe('resolveTrackFlagState', () => {
  it('resolves green racing state without alert and ignores stale yellow messages under explicit GREEN', () => {
    const data = makeData({
      trackStatus: 'GREEN',
      messages: [rc('YELLOW IN TRACK SECTOR 14')],
    });
    const state = resolveTrackFlagState(data, NOT_PAUSED);
    expect(state.kind).toBe('green');
    expect(state.label).toBe('GREEN');
    expect(state.isAlert).toBe(false);
    expect(state.pulse).toBe(false);
    expect(state.yellowSectors).toEqual([]);
    expect(state.doubleYellowSectors).toEqual([]);
  });

  it('resolves yellow and escalates to double_yellow when double yellow sectors are active', () => {
    const yellowData = makeData({
      trackStatus: 'YELLOW',
      messages: [rc('YELLOW IN TRACK SECTOR 14')],
    });
    const yellowState = resolveTrackFlagState(yellowData, NOT_PAUSED);
    expect(yellowState.kind).toBe('yellow');
    expect(yellowState.label).toBe('YELLOW FLAG');
    expect(yellowState.subtitle).toBe('SECTOR 14');
    expect(yellowState.isAlert).toBe(true);
    expect(yellowState.yellowSectors).toEqual([14]);

    const doubleData = makeData({
      trackStatus: 'YELLOW',
      yellow_sectors: [14],
      double_yellow_sectors: [15],
    });
    const doubleState = resolveTrackFlagState(doubleData, NOT_PAUSED);
    expect(doubleState.kind).toBe('double_yellow');
    expect(doubleState.label).toBe('DOUBLE YELLOW');
    expect(doubleState.shortLabel).toBe('DBL YEL');
    expect(doubleState.subtitle).toBe('SECTORS 14 · 15');
    expect(doubleState.isAlert).toBe(true);
    expect(doubleState.yellowSectors).toEqual([14]);
    expect(doubleState.doubleYellowSectors).toEqual([15]);
  });

  it('resolves VSC, VSC ENDING, SC, RED FLAG, CHEQUERED, PAUSED, and OFFLINE correctly', () => {
    const vsc = resolveTrackFlagState(makeData({ trackStatus: 'VSC' }), NOT_PAUSED);
    expect(vsc.kind).toBe('vsc');
    expect(vsc.label).toBe('VIRTUAL SAFETY CAR');
    expect(vsc.isAlert).toBe(true);

    const vscEnding = resolveTrackFlagState(makeData({ trackStatus: 'VSC ENDING' }), NOT_PAUSED);
    expect(vscEnding.kind).toBe('vsc_ending');
    expect(vscEnding.label).toBe('VSC ENDING');
    expect(vscEnding.isAlert).toBe(true);

    const sc = resolveTrackFlagState(makeData({ trackStatus: 'SC' }), NOT_PAUSED);
    expect(sc.kind).toBe('sc');
    expect(sc.label).toBe('SAFETY CAR');
    expect(sc.isAlert).toBe(true);

    // RED FLAG takes precedence over generic paused state and preserves suspension detail
    const redPaused: LiveSessionPauseState = {
      isPaused: true,
      badgeLabel: 'RED FLAG · SESSION SUSPENDED',
      detailLabel: 'RACE WILL RESUME AT 15:20',
      allCarsInPit: true,
      onTrackCount: 0,
    };
    const red = resolveTrackFlagState(makeData({ trackStatus: 'RED' }), redPaused);
    expect(red.kind).toBe('red');
    expect(red.label).toBe('RED FLAG');
    expect(red.subtitle).toBe('RACE WILL RESUME AT 15:20');
    expect(red.isAlert).toBe(true);

    const qBreak: LiveSessionPauseState = {
      isPaused: true,
      badgeLabel: 'Q2 → Q3 BREAK',
      detailLabel: 'Q3 WILL START AT 18:54',
      allCarsInPit: true,
      onTrackCount: 0,
    };
    const paused = resolveTrackFlagState(makeData({ trackStatus: 'GREEN' }), qBreak);
    expect(paused.kind).toBe('paused');
    expect(paused.label).toBe('Q2 → Q3 BREAK');
    expect(paused.subtitle).toBe('Q3 WILL START AT 18:54');
    expect(paused.isAlert).toBe(false);

    const finished = resolveTrackFlagState(makeData({ session_state: 'finished' }), NOT_PAUSED);
    expect(finished.kind).toBe('chequered');
    expect(finished.label).toBe('CHEQUERED FLAG');
    expect(finished.isAlert).toBe(false);

    const offline = resolveTrackFlagState(makeData({ isLiveSession: false }), NOT_PAUSED);
    expect(offline.kind).toBe('offline');
    expect(offline.label).toBe('NO LIVE SESSION');
    expect(offline.isAlert).toBe(false);

    const unavail = resolveTrackFlagState(
      makeData({ isLiveSession: false, status: 'unavailable_subscription' }),
      NOT_PAUSED,
    );
    expect(unavail.kind).toBe('offline');
    expect(unavail.label).toBe('FEED UNAVAILABLE');
    expect(unavail.isAlert).toBe(false);
  });

  it('applies previewOverride even when session is offline or green', () => {
    const offlineData = makeData({ isLiveSession: false, trackStatus: 'GREEN' });
    const alertKinds: TrackFlagKind[] = [
      'yellow',
      'double_yellow',
      'vsc',
      'vsc_ending',
      'sc',
      'red',
    ];
    for (const kind of alertKinds) {
      const state = resolveTrackFlagState(offlineData, NOT_PAUSED, kind);
      expect(state.kind).toBe(kind);
      expect(state.isAlert).toBe(true);
      expect(state.accentHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(state.pillClass.length).toBeGreaterThan(0);
      expect(state.bannerClass.length).toBeGreaterThan(0);
    }

    const greenOverride = resolveTrackFlagState(offlineData, NOT_PAUSED, 'green');
    expect(greenOverride.kind).toBe('green');
    expect(greenOverride.isAlert).toBe(false);
  });
});

describe('classifyRaceControlBadge', () => {
  it('classifies all broadcast Race Control message types accurately', () => {
    expect(classifyRaceControlBadge(rc('RED FLAG')).label).toBe('RED');
    expect(classifyRaceControlBadge(rc('VIRTUAL SAFETY CAR DEPLOYED')).label).toBe('VSC');
    expect(classifyRaceControlBadge(rc('VIRTUAL SAFETY CAR ENDING')).label).toBe('VSC');
    expect(classifyRaceControlBadge(rc('SAFETY CAR DEPLOYED')).label).toBe('SC');
    expect(classifyRaceControlBadge(rc('DOUBLE YELLOW IN TRACK SECTOR 15')).label).toBe('DBL YEL');
    expect(classifyRaceControlBadge(rc('YELLOW IN TRACK SECTOR 14')).label).toBe('YELLOW');
    expect(classifyRaceControlBadge(rc('CHEQUERED FLAG')).label).toBe('FINISH');
    expect(classifyRaceControlBadge(rc('CLEAR IN TRACK SECTOR 14')).label).toBe('GREEN');
    expect(classifyRaceControlBadge(rc('TRACK CLEAR')).label).toBe('GREEN');
    expect(classifyRaceControlBadge(rc('GREEN LIGHT - PIT EXIT OPEN')).label).toBe('GREEN');
    expect(classifyRaceControlBadge(rc('DRS ENABLED')).label).toBe('GREEN');
    expect(
      classifyRaceControlBadge(rc('FIA STEWARDS: 10 SECOND TIME PENALTY FOR CAR 44 (HAM)')).label,
    ).toBe('FIA');
    expect(classifyRaceControlBadge(rc('PIT LANE CLOSED')).label).toBe('PIT');
    expect(classifyRaceControlBadge(rc('PIT ENTRY MESSAGE', '14:00', 'pit')).label).toBe('PIT');
    expect(classifyRaceControlBadge(rc('Q3 WILL START AT 18:54')).label).toBe('RC');
    expect(classifyRaceControlBadge(null).label).toBe('RC');
    expect(classifyRaceControlBadge('SAFETY CAR IN THIS LAP').label).toBe('SC');
  });
});

describe('LiveCircuitMap track flag treatment', () => {
  const TEST_CIRCUIT: LiveTimingCircuit = {
    key: 'yas-marina',
    name: 'Yas Marina Circuit',
    location: 'Abu Dhabi',
    country: 'UAE',
    viewBox: '0 0 500 500',
    path: 'M 20 20 L 420 20 L 420 420 L 20 420 Z',
  };

  it('defaults showCorners to false and renders subtle flag halo only on alert states', () => {
    const { rerender } = render(
      React.createElement(LiveCircuitMap, {
        circuit: TEST_CIRCUIT,
        lines: [],
        trackStatus: 'GREEN',
      }),
    );

    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'green');
    expect(screen.queryByTestId('circuit-track-flag-halo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('circuit-corner-markers')).not.toBeInTheDocument();

    rerender(
      React.createElement(LiveCircuitMap, {
        circuit: TEST_CIRCUIT,
        lines: [],
        trackStatus: 'YELLOW',
      }),
    );
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'yellow');
    expect(screen.getByTestId('circuit-track-flag-halo')).toBeInTheDocument();
    expect(screen.getByTestId('circuit-track-kerb').getAttribute('stroke')).toContain('250, 204, 21');

    rerender(
      React.createElement(LiveCircuitMap, {
        circuit: TEST_CIRCUIT,
        lines: [],
        trackStatus: 'VSC',
      }),
    );
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'vsc');
    expect(screen.getByTestId('circuit-track-flag-halo')).toBeInTheDocument();

    rerender(
      React.createElement(LiveCircuitMap, {
        circuit: TEST_CIRCUIT,
        lines: [],
        trackStatus: 'RED',
      }),
    );
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'red');
    expect(screen.getByTestId('circuit-track-flag-halo')).toBeInTheDocument();
    expect(screen.getByTestId('circuit-track-kerb').getAttribute('stroke')).toContain('239, 68, 68');
  });
});
