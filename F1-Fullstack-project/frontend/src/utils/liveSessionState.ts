import type { LiveTimingClock, LiveTimingData, LiveTimingMessage } from '../types/f1';
import { isOnTrackCar } from './liveTrackProjection';

const NEXT_SEGMENT_RE =
  /\b(?:S?Q[123]|SESSION)\s+WILL\s+(?:START|RESUME)\s+AT\s+\d{1,2}:\d{2}\b/i;

export interface LiveSessionPauseState {
  /** True during qualifying inter-segment breaks, red flags, or inactive holds. */
  isPaused: boolean;
  /** Short uppercase badge label, e.g. "Q1 → Q2 BREAK" or "RED FLAG · SESSION SUSPENDED". */
  badgeLabel: string | null;
  /** Optional secondary explanation (e.g. "Q3 WILL START AT 18:54"). */
  detailLabel: string | null;
  /** True when a live session has drivers loaded, but zero cars are currently on track. */
  allCarsInPit: boolean;
  /** Number of cars actively running on track (`TRACK` or `PIT OUT`). */
  onTrackCount: number;
}

/** Parses `HH:MM:SS` or `MM:SS` into total seconds. */
export function parseDurationSeconds(raw?: string | null): number | null {
  if (!raw) return null;
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

/** Formats total seconds as `HH:MM:SS`, clamping at `00:00:00`. */
export function formatDurationSeconds(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * Computes the live display string for SignalR `ExtrapolatedClock`.
 * Extrapolates forward from `clock.utc` only while `clock.extrapolating` is true
 * and the session is neither finished nor paused.
 */
export function computeExtrapolatedClock(
  clock?: LiveTimingClock | null,
  nowMs: number = Date.now(),
  frozen = false,
): string {
  if (!clock?.remaining) return '';
  if (!frozen && clock.extrapolating && clock.utc) {
    const baseSec = parseDurationSeconds(clock.remaining);
    const refMs = Date.parse(clock.utc);
    if (baseSec !== null && !Number.isNaN(refMs)) {
      const elapsedSec = Math.max(0, (nowMs - refMs) / 1000);
      return formatDurationSeconds(baseSec - elapsedSec);
    }
  }
  return clock.remaining;
}

function findNextSegmentMessage(messages?: LiveTimingMessage[]): string | null {
  if (!messages || messages.length === 0) return null;
  for (const item of messages) {
    const text = String(item.msg || '').trim();
    const upper = text.toUpperCase();
    if (upper.includes('GREEN LIGHT')) {
      break;
    }
    if (NEXT_SEGMENT_RE.test(text)) {
      return text;
    }
  }
  return null;
}

/**
 * Resolves whether the current live session is paused (between Q1/Q2/Q3,
 * suspended under red flag, or inactive pre-session) or simply has zero cars on track.
 */
export function resolveLiveSessionPauseState(data: LiveTimingData): LiveSessionPauseState {
  const onTrackCount = data.lines.filter(isOnTrackCar).length;
  const isLiveRunning = Boolean(data.isLiveSession && data.session_state === 'live');
  const allCarsInPit = isLiveRunning && data.lines.length > 0 && onTrackCount === 0;

  if (!isLiveRunning) {
    return {
      isPaused: false,
      badgeLabel: null,
      detailLabel: null,
      allCarsInPit: false,
      onTrackCount,
    };
  }

  const nextStartMsg = findNextSegmentMessage(data.messages);

  if (data.session_paused === true) {
    return {
      isPaused: true,
      badgeLabel: data.pause_reason || 'SESSION PAUSED',
      detailLabel:
        data.pause_detail || nextStartMsg || 'All cars in pit lane · awaiting next segment',
      allCarsInPit,
      onTrackCount,
    };
  }

  const trackUpper = (data.trackStatus || '').trim().toUpperCase();
  const sessStatus = (data.session_status || '').trim().toLowerCase();

  if (sessStatus === 'suspended' || trackUpper.includes('RED')) {
    return {
      isPaused: true,
      badgeLabel: 'RED FLAG · SESSION SUSPENDED',
      detailLabel: nextStartMsg || 'Session suspended by Race Control',
      allCarsInPit,
      onTrackCount,
    };
  }

  const title = data.session_title || '';
  const isQualifying =
    /qualifying|shootout/i.test(title) ||
    (data.qualifying_part != null && data.qualifying_part > 0);
  const qPrefix = /sprint/i.test(title) ? 'SQ' : 'Q';
  const clockRemaining = (data.clock?.remaining || '').trim();
  const clockExtrapolating = Boolean(data.clock?.extrapolating);
  const clockZero =
    clockRemaining === '00:00:00' || clockRemaining === '0:00:00' || clockRemaining === '00:00';
  const hasPartLap = data.lines.some(
    (line) =>
      line.knocked_out !== true &&
      line.retired !== true &&
      Boolean(line.best_lap && line.best_lap !== '-'),
  );

  if (isQualifying && onTrackCount === 0 && !clockExtrapolating) {
    const qualifyingStopped =
      sessStatus === 'inactive' ||
      sessStatus === 'finished' ||
      Boolean(clockRemaining) ||
      nextStartMsg !== null;
    if (qualifyingStopped) {
      let badgeLabel: string;
      if (data.qualifying_part === 1) {
        badgeLabel =
          sessStatus === 'finished' || clockZero || hasPartLap || nextStartMsg !== null
            ? `${qPrefix}1 → ${qPrefix}2 BREAK`
            : `AWAITING ${qPrefix}1 START`;
      } else if (data.qualifying_part === 2) {
        badgeLabel =
          hasPartLap && (sessStatus === 'finished' || clockZero || nextStartMsg !== null)
            ? `${qPrefix}2 → ${qPrefix}3 BREAK`
            : `${qPrefix}1 → ${qPrefix}2 BREAK`;
      } else if (data.qualifying_part === 3) {
        badgeLabel = `${qPrefix}2 → ${qPrefix}3 BREAK`;
      } else {
        badgeLabel = `AWAITING ${qPrefix}1 START`;
      }

      return {
        isPaused: true,
        badgeLabel,
        detailLabel: nextStartMsg || 'All cars in pit lane · awaiting next segment',
        allCarsInPit,
        onTrackCount,
      };
    }
  }

  if (sessStatus === 'inactive' && onTrackCount === 0 && !clockExtrapolating) {
    return {
      isPaused: true,
      badgeLabel: 'SESSION PAUSED',
      detailLabel: nextStartMsg || 'Waiting for session to start',
      allCarsInPit,
      onTrackCount,
    };
  }

  return {
    isPaused: false,
    badgeLabel: null,
    detailLabel: null,
    allCarsInPit,
    onTrackCount,
  };
}
