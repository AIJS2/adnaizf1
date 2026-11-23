import type { LiveTimingMessage } from '../types/f1';

export interface DriverStewardStatus {
  driver: string;
  penaltySeconds: number;
  otherPenalties: string[];
  underInvestigation: boolean;
  noted: boolean;
  blackWhiteFlag: boolean;
  details: string[];
}

const DRIVER_REF_RE = /\b\d{1,2}\s*\(([A-Z]{3})\)/g;
const TIME_PENALTY_RE = /(\d+)\s+SECOND\s+TIME\s+PENALTY/;
const DRIVE_THROUGH_RE = /DRIVE[\s-]+THROUGH\s+PENALTY/;
const STOP_GO_RE = /STOP(?:\s+AND)?\s+GO\s+PENALTY/;
const DISQUALIFIED_RE = /\bDISQUALIFIED\b/;
const NO_FURTHER_ACTION_RE =
  /NO\s+(?:FURTHER\s+(?:ACTION|INVESTIGATION)|INVESTIGATION\s+NECESSARY)/;
const UNDER_INVESTIGATION_RE = /UNDER\s+INVESTIGATION|WILL\s+BE\s+INVESTIGATED/;
const NOTED_RE = /\bNOTED\b/;
const BLACK_WHITE_RE = /BLACK\s+AND\s+WHITE\s+FLAG/;

function formatStewardTime(raw?: string): string {
  if (!raw) return '--:--';
  const match = raw.match(/(\d{2}:\d{2}(?::\d{2})?)/);
  return match ? match[1] : raw.trim();
}

function getOrCreateStatus(
  map: Map<string, DriverStewardStatus>,
  driver: string,
): DriverStewardStatus {
  let entry = map.get(driver);
  if (!entry) {
    entry = {
      driver,
      penaltySeconds: 0,
      otherPenalties: [],
      underInvestigation: false,
      noted: false,
      blackWhiteFlag: false,
      details: [],
    };
    map.set(driver, entry);
  }
  return entry;
}

function hasAnyBadge(status: DriverStewardStatus): boolean {
  return (
    status.penaltySeconds > 0 ||
    status.otherPenalties.length > 0 ||
    status.underInvestigation ||
    status.noted ||
    status.blackWhiteFlag
  );
}

/**
 * Extracts active FIA Stewards penalties, investigations, noted incidents, and
 * black-and-white flags per driver code from newest-first Race Control messages.
 */
export function extractDriverStewardStatuses(
  messages: LiveTimingMessage[],
): Map<string, DriverStewardStatus> {
  const map = new Map<string, DriverStewardStatus>();
  if (!Array.isArray(messages) || messages.length === 0) {
    return map;
  }

  const chronological = [...messages].reverse();

  for (const item of chronological) {
    const rawMsg = (item?.msg || '').trim();
    if (!rawMsg) continue;
    const upper = rawMsg.toUpperCase();

    const isLapDeleted = upper.includes('TIME') && upper.includes('DELETED');
    if (isLapDeleted && !upper.includes('PENALTY') && !BLACK_WHITE_RE.test(upper)) {
      continue;
    }

    const drivers = new Set<string>();
    for (const match of upper.matchAll(DRIVER_REF_RE)) {
      if (match[1]) drivers.add(match[1]);
    }
    if (drivers.size === 0) continue;

    const timePenaltyMatch = upper.match(TIME_PENALTY_RE);
    const hasDriveThrough = DRIVE_THROUGH_RE.test(upper);
    const hasStopGo = STOP_GO_RE.test(upper);
    const hasDisqualified = DISQUALIFIED_RE.test(upper);
    const hasNoFurtherAction = NO_FURTHER_ACTION_RE.test(upper);
    const hasUnderInvestigation = UNDER_INVESTIGATION_RE.test(upper);
    const hasNoted = NOTED_RE.test(upper);
    const hasBlackWhite = BLACK_WHITE_RE.test(upper);

    const anyMatched =
      Boolean(timePenaltyMatch) ||
      hasDriveThrough ||
      hasStopGo ||
      hasDisqualified ||
      hasNoFurtherAction ||
      hasUnderInvestigation ||
      hasNoted ||
      hasBlackWhite;

    if (!anyMatched) continue;

    const detailLine = `[${formatStewardTime(item.time)}] ${rawMsg}`;

    for (const driver of drivers) {
      const status = getOrCreateStatus(map, driver);
      let touched = false;

      if (timePenaltyMatch) {
        const secs = Number.parseInt(timePenaltyMatch[1], 10);
        if (Number.isFinite(secs) && secs > 0) {
          status.penaltySeconds += secs;
          status.underInvestigation = false;
          status.noted = false;
          touched = true;
        }
      }

      if (hasDriveThrough) {
        status.otherPenalties.push('DT');
        status.underInvestigation = false;
        status.noted = false;
        touched = true;
      }

      if (hasStopGo) {
        status.otherPenalties.push('S/G');
        status.underInvestigation = false;
        status.noted = false;
        touched = true;
      }

      if (hasDisqualified) {
        status.otherPenalties.push('DSQ');
        status.underInvestigation = false;
        status.noted = false;
        touched = true;
      }

      if (hasNoFurtherAction) {
        status.underInvestigation = false;
        status.noted = false;
        touched = true;
      } else if (hasUnderInvestigation) {
        status.underInvestigation = true;
        status.noted = false;
        touched = true;
      } else if (hasNoted) {
        if (!status.underInvestigation) {
          status.noted = true;
        }
        touched = true;
      }

      if (hasBlackWhite) {
        status.blackWhiteFlag = true;
        touched = true;
      }

      if (touched) {
        status.details.push(detailLine);
      }
    }
  }

  for (const [driver, status] of map.entries()) {
    if (!hasAnyBadge(status)) {
      map.delete(driver);
    }
  }

  return map;
}

/** Formats a concise penalty badge label such as `+10s`, `DT`, or `+5s · DT`. */
export function formatPenaltyLabel(status?: DriverStewardStatus | null): string | null {
  if (!status) return null;
  const parts: string[] = [];
  if (status.penaltySeconds > 0) {
    parts.push(`+${status.penaltySeconds}s`);
  }
  if (status.otherPenalties.length > 0) {
    parts.push(...status.otherPenalties);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Formats the multi-line hover tooltip detailing a driver's FIA steward events. */
export function formatStewardTooltip(status?: DriverStewardStatus | null): string | undefined {
  if (!status || status.details.length === 0) return undefined;
  return status.details.join('\n');
}
