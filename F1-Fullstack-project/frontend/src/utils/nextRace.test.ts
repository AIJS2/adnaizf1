// Unit tests for the shared next-race selector.
//
// These lock in the day-level comparison that fixes the "hero banner jumps to
// next weekend on race day" class of bug, across all three payload shapes the
// app feeds it (Race, RaceSummary, NextRaceEvent).
import { describe, expect, it } from 'vitest';
import { resolveNextRace, resolveNextRaceFromSources, dayKey, countdownTarget } from './nextRace';

/** Fixed "now" = race day for Singapore (2026-10-11), midday local. */
const RACE_DAY = new Date(2026, 9, 11, 12, 0, 0);
const TODAY = '2026-10-11';
const NEXT_WEEKEND = '2026-10-25';

const CALENDAR = [
  { round: 16, name: 'Bahrain Grand Prix', date: '2026-10-04', status: 'Finished' },
  { round: 17, name: 'Singapore Grand Prix', date: TODAY, status: 'Ongoing' },
  { round: 18, name: 'United States Grand Prix', date: NEXT_WEEKEND, status: 'Upcoming' },
];

describe('dayKey', () => {
  it('ignores the time-of-day component', () => {
    expect(dayKey(new Date(2026, 9, 11, 0, 0, 0))).toBe(dayKey(new Date(2026, 9, 11, 23, 59, 59)));
  });
});

describe('countdownTarget', () => {
  it('appends the known race start (12:00 UTC) to a date-only string', () => {
    expect(countdownTarget('2026-10-11')).toBe('2026-10-11T12:00:00Z');
  });

  it('passes a full ISO timestamp through unchanged', () => {
    expect(countdownTarget('2026-10-11T12:00:00+00:00')).toBe('2026-10-11T12:00:00+00:00');
    expect(countdownTarget('2026-10-11T20:00:00Z')).toBe('2026-10-11T20:00:00Z');
  });

  it('returns null for empty or missing dates', () => {
    expect(countdownTarget('')).toBeNull();
    expect(countdownTarget(null)).toBeNull();
    expect(countdownTarget(undefined)).toBeNull();
  });
});

describe('resolveNextRace', () => {
  it('picks today\'s Ongoing race over next weekend\'s Upcoming race', () => {
    const r = resolveNextRace(CALENDAR, new Date('2026-10-11T15:00:00Z'));
    expect(r?.round).toBe(17);
    expect(r?.isOngoing).toBe(true);
  });

  it('skips finished races', () => {
    const r = resolveNextRace([{ round: 16, name: 'Bahrain', date: '2026-10-04', status: 'Finished' }], RACE_DAY);
    expect(r).toBeNull();
  });

  it('moves to the next race once today\'s race is finished', () => {
    const afterRaceDay = CALENDAR.map((r) => (r.round === 17 ? { ...r, status: 'Finished' } : r));
    const r = resolveNextRace(afterRaceDay, RACE_DAY);
    expect(r?.round).toBe(18);
    expect(r?.isOngoing).toBe(false);
  });

  it('handles a pre-race day (no race today)', () => {
    // Viewed 3 days before the Singapore GP, when it is still Upcoming.
    const beforeRaceDay = new Date(2026, 9, 8, 12, 0, 0);
    const preRaceCalendar = CALENDAR.map((r) =>
      r.round === 17 ? { ...r, status: 'Upcoming' } : r,
    );
    const r = resolveNextRace(preRaceCalendar, beforeRaceDay);
    expect(r?.round).toBe(17);
    expect(r?.isOngoing).toBe(false);
  });

  it('accepts the backend ISO timestamp shape (next_race_event)', () => {
    const iso = [{ name: 'Singapore Grand Prix - Race', date: `${TODAY}T00:00:00Z`, round: 17, status: 'Ongoing' }];
    const r = resolveNextRace(iso, RACE_DAY);
    expect(r?.name).toBe('Singapore Grand Prix - Race');
    expect(r?.isOngoing).toBe(true);
  });

  it('accepts lowercase status variants', () => {
    const lower = [
      { round: 17, name: 'Singapore Grand Prix', date: TODAY, status: 'ongoing' },
      { round: 18, name: 'US GP', date: NEXT_WEEKEND, status: 'upcoming' },
    ];
    expect(resolveNextRace(lower, RACE_DAY)?.round).toBe(17);
  });

  it('does not treat race as ongoing when current time is before start time on race day', () => {
    const raceDayStartUTC = '2026-10-11T12:00:00Z'; // 19:00 WIB
    const race = { round: 17, name: 'Singapore Grand Prix', date: raceDayStartUTC, status: 'Ongoing' };
    // Current time: 10:19 AM WIB = 03:19 UTC
    const now = new Date('2026-10-11T03:19:00Z');
    const r = resolveNextRace([race], now);
    expect(r?.round).toBe(17);
    expect(r?.isOngoing).toBe(false); // Should not be ongoing yet
  });

  // ── 3-state lifecycle ────────────────────────────────────────────────
  it('resolves phase "race_day" on race day BEFORE the start time', () => {
    const race = { round: 17, name: 'Singapore Grand Prix', date: '2026-10-11T12:00:00Z', status: 'Ongoing' };
    const before = new Date('2026-10-11T10:00:00Z'); // 2h before start
    const r = resolveNextRace([race], before);
    expect(r?.phase).toBe('race_day');
    expect(r?.isOngoing).toBe(false);
  });

  it('resolves phase "live" on race day AFTER the start time', () => {
    const race = { round: 17, name: 'Singapore Grand Prix', date: '2026-10-11T12:00:00Z', status: 'Ongoing' };
    const after = new Date('2026-10-11T13:00:00Z'); // 1h after start
    const r = resolveNextRace([race], after);
    expect(r?.phase).toBe('live');
    expect(r?.isOngoing).toBe(true);
  });

  it('resolves phase "future" for a race on a later day', () => {
    const r = resolveNextRace(CALENDAR, new Date(2026, 9, 9, 12, 0, 0));
    expect(r?.round).toBe(17);
    expect(r?.phase).toBe('future');
    expect(r?.isOngoing).toBe(false);
  });

  it('never shows live for a stale Ongoing status on a past day', () => {
    // Status still says Ongoing but the race day is behind us (backend lag).
    // Past-dated candidates are filtered out; with nothing else to show the
    // selector returns null rather than falsely reading LIVE.
    const stale = [{ round: 17, name: 'Singapore Grand Prix', date: '2026-10-11', status: 'Ongoing' }];
    const r = resolveNextRace(stale, new Date(2026, 9, 13, 12, 0, 0));
    expect(r).toBeNull();
  });

  it('never shows live when a stale Ongoing past race coexists with a future one', () => {
    // The stale past-dated Ongoing race must not win; the future race does,
    // and it must not be marked LIVE even if the day is behind the status.
    const mixed = [
      { round: 17, name: 'Singapore Grand Prix', date: '2026-10-11', status: 'Ongoing' },
      { round: 18, name: 'US GP', date: '2026-10-25', status: 'Upcoming' },
    ];
    const r = resolveNextRace(mixed, new Date(2026, 9, 13, 12, 0, 0));
    expect(r?.round).toBe(18);
    expect(r?.isOngoing).toBe(false);
    expect(r?.phase).toBe('future');
  });

  it('does not show live for a date-only string when the day is not today', () => {
    // Date-only "next weekend" must never be LIVE even if the default 12:00Z
    // start time has already passed for that day.
    const dateOnly = [{ round: 18, name: 'US GP', date: '2026-10-25', status: 'Ongoing' }];
    const r = resolveNextRace(dateOnly, new Date('2026-10-26T20:00:00Z'));
    expect(r?.isOngoing).not.toBe(true);
  });

  it('returns null for an empty or all-finished list and treats Completed identically to Finished', () => {
    expect(resolveNextRace([], RACE_DAY)).toBeNull();
    expect(resolveNextRace(null, RACE_DAY)).toBeNull();
    expect(resolveNextRace(undefined, RACE_DAY)).toBeNull();

    const completedList = [
      { round: 19, name: 'Mexico City GP', date: '2026-11-01', status: 'Completed' },
      { round: 20, name: 'Sao Paulo GP', date: '2026-11-08', status: 'completed' },
      { round: 21, name: 'Las Vegas GP', date: '2026-11-22', status: 'Upcoming' },
    ];
    const resolved = resolveNextRace(completedList, new Date('2026-10-15T12:00:00Z'));
    expect(resolved?.round).toBe(21);
  });
});

describe('resolveNextRaceFromSources', () => {
  it('returns the same object for name and countdown (no desync)', () => {
    const nextRaceEvent = { name: 'Singapore Grand Prix - Race', date: `${TODAY}T20:00:00Z`, round: 17 };
    const r = resolveNextRaceFromSources(CALENDAR, nextRaceEvent, RACE_DAY);
    expect(r?.round).toBe(17);
    // The name and the date come from ONE object, so they can never disagree.
    expect(r?.name).toBeDefined();
    expect(r?.date).toBeDefined();
  });

  it('falls back to race_analytics when next_race_event is null', () => {
    const r = resolveNextRaceFromSources(CALENDAR, null, new Date('2026-10-11T15:00:00Z'));
    expect(r?.round).toBe(17);
    expect(r?.isOngoing).toBe(true);
  });

  it('uses next_race_event when race_analytics is empty', () => {
    const r = resolveNextRaceFromSources([], { name: 'US GP - Practice 1', date: `${NEXT_WEEKEND}T17:30:00Z`, round: 18 }, RACE_DAY);
    expect(r?.round).toBe(18);
  });
});
