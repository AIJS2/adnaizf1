import type { LiveTimingData, LiveTimingMessage } from '../types/f1';
import type { LiveSessionPauseState } from './liveSessionState';

export type TrackFlagKind =
  | 'green'
  | 'yellow'
  | 'double_yellow'
  | 'vsc'
  | 'vsc_ending'
  | 'sc'
  | 'red'
  | 'chequered'
  | 'paused'
  | 'offline';

export interface ActiveYellowSectors {
  yellowSectors: number[];
  doubleYellowSectors: number[];
}

export interface TrackFlagState {
  kind: TrackFlagKind;
  label: string;
  shortLabel: string;
  subtitle: string | null;
  isAlert: boolean;
  yellowSectors: number[];
  doubleYellowSectors: number[];
  accentHex: string;
  pillClass: string;
  bannerClass: string;
  pulse: boolean;
}

export interface RaceControlBadge {
  label: string;
  badgeClass: string;
}

interface FlagVisualSpec {
  label: string;
  shortLabel: string;
  isAlert: boolean;
  accentHex: string;
  pillClass: string;
  bannerClass: string;
  pulse: boolean;
}

const FLAG_VISUAL_SPECS: Record<TrackFlagKind, FlagVisualSpec> = {
  green: {
    label: 'GREEN',
    shortLabel: 'GREEN',
    isAlert: false,
    accentHex: '#10b981',
    pillClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
    bannerClass: 'border-emerald-400/45 bg-emerald-950/90 text-emerald-100',
    pulse: false,
  },
  yellow: {
    label: 'YELLOW FLAG',
    shortLabel: 'YELLOW',
    isAlert: true,
    accentHex: '#facc15',
    pillClass: 'border-yellow-400/80 bg-yellow-400/20 text-yellow-200',
    bannerClass: 'border-yellow-300 bg-yellow-400 text-neutral-950',
    pulse: true,
  },
  double_yellow: {
    label: 'DOUBLE YELLOW',
    shortLabel: 'DBL YEL',
    isAlert: true,
    accentHex: '#eab308',
    pillClass: 'border-yellow-300 bg-yellow-400 text-neutral-950',
    bannerClass: 'border-yellow-200 bg-yellow-400 text-neutral-950 ring-1 ring-amber-500/80',
    pulse: true,
  },
  vsc: {
    label: 'VIRTUAL SAFETY CAR',
    shortLabel: 'VSC',
    isAlert: true,
    accentHex: '#f59e0b',
    pillClass: 'border-amber-400/85 bg-amber-500/25 text-amber-100',
    bannerClass: 'border-amber-300 bg-amber-400 text-neutral-950',
    pulse: true,
  },
  vsc_ending: {
    label: 'VSC ENDING',
    shortLabel: 'VSC END',
    isAlert: true,
    accentHex: '#fbbf24',
    pillClass: 'border-amber-300/85 bg-amber-400/25 text-amber-100',
    bannerClass: 'border-amber-200 bg-amber-300 text-neutral-950',
    pulse: true,
  },
  sc: {
    label: 'SAFETY CAR',
    shortLabel: 'SC',
    isAlert: true,
    accentHex: '#f97316',
    pillClass: 'border-orange-400/85 bg-orange-500/25 text-orange-100',
    bannerClass: 'border-orange-300 bg-amber-500 text-neutral-950',
    pulse: true,
  },
  red: {
    label: 'RED FLAG',
    shortLabel: 'RED FLAG',
    isAlert: true,
    accentHex: '#e10600',
    pillClass: 'border-red-400 bg-red-600 text-white',
    bannerClass: 'border-red-400 bg-red-600 text-white',
    pulse: true,
  },
  chequered: {
    label: 'CHEQUERED FLAG',
    shortLabel: 'FINISH',
    isAlert: false,
    accentHex: '#fcd34d',
    pillClass: 'border-amber-300/50 bg-amber-300/15 text-amber-200',
    bannerClass: 'border-white/40 bg-neutral-900/95 text-white',
    pulse: false,
  },
  paused: {
    label: 'SESSION PAUSED',
    shortLabel: 'PAUSED',
    isAlert: false,
    accentHex: '#fbbf24',
    pillClass: 'border-amber-400/55 bg-amber-500/15 text-amber-200',
    bannerClass: 'border-amber-400/50 bg-amber-950/90 text-amber-100',
    pulse: false,
  },
  offline: {
    label: 'NO LIVE SESSION',
    shortLabel: 'OFFLINE',
    isAlert: false,
    accentHex: '#94a3b8',
    pillClass: 'border-white/15 bg-white/5 text-white/70',
    bannerClass: 'border-white/15 bg-neutral-900/90 text-white/75',
    pulse: false,
  },
};

const CLEAR_SECTOR_RE =
  /\bCLEAR\b.*?\b(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|&|AND)\s*\d+)*)\b/i;
const GLOBAL_CLEAR_RE =
  /\b(?:TRACK\s+CLEAR|ALL\s+CLEAR|GREEN\s+LIGHT|CHEQUERED\s+FLAG|CHECKERED\s+FLAG)\b/i;
const DOUBLE_YELLOW_SECTOR_RE =
  /\bDOUBLE\s+YELLOW\b.*?\b(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|&|AND)\s*\d+)*)\b/i;
const YELLOW_SECTOR_RE =
  /\bYELLOW\b.*?\b(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|&|AND)\s*\d+)*)\b/i;

const RC_RED_RE = /\bRED\s+FLAG\b|\bSESSION\s+(?:STOPPED|SUSPENDED|ABORTED)\b/i;
const RC_VSC_RE = /\bVIRTUAL\s+SAFETY\s+CAR\b|\bVSC\b/i;
const RC_SC_RE = /\bSAFETY\s+CAR\b|\bSC\s+(?:DEPLOYED|IN\s+THIS\s+LAP)\b/i;
const RC_DOUBLE_YELLOW_RE = /\bDOUBLE\s+YELLOW\b/i;
const RC_YELLOW_RE = /\bYELLOW\b/i;
const RC_CHEQUERED_RE = /\bCHEQUERED\s+FLAG\b|\bCHECKERED\s+FLAG\b/i;
const RC_GREEN_RE =
  /\bTRACK\s+CLEAR\b|\bCLEAR\s+IN\s+(?:TRACK\s+)?SECTOR\b|\bGREEN\s+LIGHT\b|\bGREEN\s+FLAG\b|\bDRS\s+ENABLED\b/i;
const RC_FIA_RE =
  /\bFIA\s+STEWARDS\b|\bSTEWARDS\b|\bPENALTY\b|\bINVESTIGATION\b|\bNOTED\b|\bBLACK\s+AND\s+WHITE\b|\bTRACK\s+LIMITS\b|\bTIME\s+.*DELETED\b|\bDISQUALIFIED\b/i;
const RC_PIT_RE = /\bPIT\s+(?:LANE|EXIT|ENTRY|SPEED)\b/i;

function sanitizeSectors(values?: readonly number[] | null): number[] {
  if (!Array.isArray(values) || values.length === 0) return [];
  const unique = new Set<number>();
  for (const val of values) {
    if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
      unique.add(val);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function parseSectorList(rawList: string): number[] {
  const matches = rawList.match(/\d+/g);
  if (!matches) return [];
  const nums: number[] = [];
  for (const token of matches) {
    const parsed = Number.parseInt(token, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nums.push(parsed);
    }
  }
  return nums;
}

/**
 * Classifies a raw SignalR / backend track status string (or preview flag kind)
 * into its canonical `TrackFlagKind`.
 */
export function classifyTrackStatusKind(trackStatus?: string | null): TrackFlagKind {
  const upper = (trackStatus || '').trim().toUpperCase().replace(/-/g, '_');
  if (!upper || upper === '1' || upper === 'GREEN' || upper === 'ALLCLEAR' || upper === 'ALL CLEAR') {
    return 'green';
  }
  if (upper.includes('CHEQUERED') || upper.includes('CHECKERED') || upper.includes('FINISH')) {
    return 'chequered';
  }
  if (
    upper === '5' ||
    upper === 'RED' ||
    upper === 'RED_FLAG' ||
    upper === 'REDFLAG' ||
    /\bRED\b/.test(upper)
  ) {
    return 'red';
  }
  if (
    upper === '7' ||
    upper === 'VSC_ENDING' ||
    upper === 'VSCENDING' ||
    upper.includes('VSC ENDING') ||
    (upper.includes('VSC') && upper.includes('END'))
  ) {
    return 'vsc_ending';
  }
  if (upper === '6' || upper === 'VSC' || upper.includes('VSC') || upper.includes('VIRTUAL SAFETY')) {
    return 'vsc';
  }
  if (
    upper === '4' ||
    upper === 'SC' ||
    upper.includes('SAFETY CAR') ||
    upper.includes('SCDEPLOYED') ||
    /\bSC\b/.test(upper)
  ) {
    return 'sc';
  }
  if (
    upper === 'DOUBLE_YELLOW' ||
    upper === 'DOUBLEYELLOW' ||
    upper.includes('DOUBLE YELLOW') ||
    upper.includes('DBL YEL')
  ) {
    return 'double_yellow';
  }
  if (upper === '2' || upper.includes('YELLOW')) {
    return 'yellow';
  }
  if (upper === 'PAUSED') {
    return 'paused';
  }
  if (upper === 'OFFLINE') {
    return 'offline';
  }
  return 'green';
}

/**
 * Parses an overlay preview query param (e.g. `?flag=vsc`, `?flag=yellow`,
 * `?flag=double_yellow`, `?flag=sc`, `?flag=red`) into a `TrackFlagKind` override.
 */
export function parseTrackFlagPreviewParam(raw?: string | null): TrackFlagKind | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized || normalized === 'live' || normalized === 'auto') return null;
  switch (normalized) {
    case 'green':
    case 'grn':
    case '1':
      return 'green';
    case 'yellow':
    case 'yel':
    case '2':
      return 'yellow';
    case 'double_yellow':
    case 'doubleyellow':
    case 'dbl_yel':
    case 'dbl':
      return 'double_yellow';
    case 'vsc':
    case '6':
      return 'vsc';
    case 'vsc_ending':
    case 'vscending':
    case '7':
      return 'vsc_ending';
    case 'sc':
    case 'safety_car':
    case '4':
      return 'sc';
    case 'red':
    case 'red_flag':
    case '5':
      return 'red';
    case 'chequered':
    case 'checkered':
    case 'finish':
      return 'chequered';
    case 'paused':
      return 'paused';
    case 'offline':
      return 'offline';
    default:
      return null;
  }
}

/**
 * Converts a canonical `TrackFlagKind` back to a SignalR-compatible status label
 * suitable for `LiveCircuitMap`'s `trackStatus` prop.
 */
export function trackFlagKindToStatusString(kind: TrackFlagKind): string {
  switch (kind) {
    case 'yellow':
      return 'YELLOW';
    case 'double_yellow':
      return 'DOUBLE YELLOW';
    case 'vsc':
      return 'VSC';
    case 'vsc_ending':
      return 'VSC ENDING';
    case 'sc':
      return 'SC';
    case 'red':
      return 'RED';
    case 'chequered':
      return 'CHEQUERED';
    default:
      return 'GREEN';
  }
}

/**
 * Extracts active single-yellow and double-yellow marshalling sector numbers from
 * newest-first FIA Race Control messages, preferring backend-supplied sector arrays
 * when present and non-empty.
 */
export function extractActiveYellowSectors(
  messages?: readonly LiveTimingMessage[] | null,
  backendYellow?: readonly number[] | null,
  backendDoubleYellow?: readonly number[] | null,
): ActiveYellowSectors {
  const yellowSet = new Set<number>();
  const doubleSet = new Set<number>();

  if (Array.isArray(messages) && messages.length > 0) {
    // Messages arrive newest-first; replay chronologically oldest -> newest.
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const text = (messages[i]?.msg || '').trim();
      if (!text) continue;

      const clearSectorMatch = text.match(CLEAR_SECTOR_RE);
      if (clearSectorMatch) {
        for (const sector of parseSectorList(clearSectorMatch[1])) {
          yellowSet.delete(sector);
          doubleSet.delete(sector);
        }
        continue;
      }

      if (GLOBAL_CLEAR_RE.test(text)) {
        yellowSet.clear();
        doubleSet.clear();
        continue;
      }

      const doubleMatch = text.match(DOUBLE_YELLOW_SECTOR_RE);
      if (doubleMatch) {
        for (const sector of parseSectorList(doubleMatch[1])) {
          doubleSet.add(sector);
          yellowSet.delete(sector);
        }
        continue;
      }

      const yellowMatch = text.match(YELLOW_SECTOR_RE);
      if (yellowMatch) {
        for (const sector of parseSectorList(yellowMatch[1])) {
          yellowSet.add(sector);
          doubleSet.delete(sector);
        }
      }
    }
  }

  const parsedYellow = Array.from(yellowSet).sort((a, b) => a - b);
  const parsedDouble = Array.from(doubleSet).sort((a, b) => a - b);

  const cleanBackendYellow = sanitizeSectors(backendYellow);
  const cleanBackendDouble = sanitizeSectors(backendDoubleYellow);

  if (cleanBackendYellow.length > 0 || cleanBackendDouble.length > 0) {
    const resolvedDouble = Array.isArray(backendDoubleYellow)
      ? cleanBackendDouble
      : parsedDouble;
    const resolvedDoubleSet = new Set(resolvedDouble);
    const rawYellow = Array.isArray(backendYellow) ? cleanBackendYellow : parsedYellow;
    const resolvedYellow = rawYellow.filter((sector) => !resolvedDoubleSet.has(sector));
    return {
      yellowSectors: resolvedYellow,
      doubleYellowSectors: resolvedDouble,
    };
  }

  return {
    yellowSectors: parsedYellow,
    doubleYellowSectors: parsedDouble,
  };
}

/**
 * Formats active yellow / double-yellow sector numbers into a concise broadcast
 * subtitle such as `'SECTOR 14'` or `'SECTORS 14 · 15'`.
 */
export function formatYellowSectorSubtitle(
  yellowSectors: readonly number[],
  doubleYellowSectors: readonly number[],
): string | null {
  const combined = sanitizeSectors([...yellowSectors, ...doubleYellowSectors]);
  if (combined.length === 0) return null;
  if (combined.length === 1) return `SECTOR ${combined[0]}`;
  return `SECTORS ${combined.join(' · ')}`;
}

function buildStateFromKind(
  kind: TrackFlagKind,
  overrides: Partial<Pick<TrackFlagState, 'label' | 'shortLabel' | 'subtitle' | 'yellowSectors' | 'doubleYellowSectors' | 'pillClass'>> = {},
): TrackFlagState {
  const spec = FLAG_VISUAL_SPECS[kind];
  return {
    kind,
    label: overrides.label ?? spec.label,
    shortLabel: overrides.shortLabel ?? spec.shortLabel,
    subtitle: overrides.subtitle ?? null,
    isAlert: spec.isAlert,
    yellowSectors: overrides.yellowSectors ?? [],
    doubleYellowSectors: overrides.doubleYellowSectors ?? [],
    accentHex: spec.accentHex,
    pillClass: overrides.pillClass ?? spec.pillClass,
    bannerClass: spec.bannerClass,
    pulse: spec.pulse,
  };
}

/**
 * Single source of truth resolving the active F1 track flag state from live timing
 * data, session pause state, and an optional preview-only override.
 */
export function resolveTrackFlagState(
  data: LiveTimingData,
  pauseState: LiveSessionPauseState,
  previewOverride?: TrackFlagKind | null,
): TrackFlagState {
  if (previewOverride) {
    if (previewOverride === 'yellow' || previewOverride === 'double_yellow') {
      const sectors = extractActiveYellowSectors(
        data.messages,
        data.yellow_sectors,
        data.double_yellow_sectors,
      );
      return buildStateFromKind(previewOverride, {
        yellowSectors: sectors.yellowSectors,
        doubleYellowSectors: sectors.doubleYellowSectors,
        subtitle: formatYellowSectorSubtitle(
          sectors.yellowSectors,
          sectors.doubleYellowSectors,
        ),
      });
    }
    if (previewOverride === 'red') {
      return buildStateFromKind('red', {
        subtitle: pauseState.detailLabel || null,
      });
    }
    if (previewOverride === 'paused') {
      return buildStateFromKind('paused', {
        label: pauseState.badgeLabel || 'SESSION PAUSED',
        subtitle: pauseState.detailLabel || null,
      });
    }
    return buildStateFromKind(previewOverride);
  }

  if (data.session_state === 'finished') {
    return buildStateFromKind('chequered');
  }

  if (data.status === 'unavailable_subscription') {
    return buildStateFromKind('offline', {
      label: 'FEED UNAVAILABLE',
      shortLabel: 'UNAVAILABLE',
      pillClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    });
  }

  if (!data.isLiveSession) {
    return buildStateFromKind('offline');
  }

  const rawStatusKind = classifyTrackStatusKind(data.trackStatus);
  const pauseLooksRed =
    pauseState.isPaused && /\bRED\b/.test((pauseState.badgeLabel || '').toUpperCase());

  if (rawStatusKind === 'red' || pauseLooksRed) {
    return buildStateFromKind('red', {
      subtitle: pauseState.detailLabel || null,
    });
  }

  if (pauseState.isPaused) {
    return buildStateFromKind('paused', {
      label: pauseState.badgeLabel || 'SESSION PAUSED',
      subtitle: pauseState.detailLabel || null,
    });
  }

  if (rawStatusKind === 'vsc_ending' || rawStatusKind === 'vsc' || rawStatusKind === 'sc') {
    return buildStateFromKind(rawStatusKind);
  }

  if (rawStatusKind === 'chequered') {
    return buildStateFromKind('chequered');
  }

  const rawTrimmed = (data.trackStatus || '').trim();
  const isExplicitGreen =
    rawTrimmed.length > 0 && rawStatusKind === 'green';

  if (rawStatusKind === 'double_yellow' || rawStatusKind === 'yellow' || !isExplicitGreen) {
    const sectors = extractActiveYellowSectors(
      data.messages,
      data.yellow_sectors,
      data.double_yellow_sectors,
    );
    const hasDouble =
      rawStatusKind === 'double_yellow' || sectors.doubleYellowSectors.length > 0;
    const hasYellow =
      rawStatusKind === 'yellow' || sectors.yellowSectors.length > 0;

    if (hasDouble) {
      return buildStateFromKind('double_yellow', {
        yellowSectors: sectors.yellowSectors,
        doubleYellowSectors: sectors.doubleYellowSectors,
        subtitle: formatYellowSectorSubtitle(
          sectors.yellowSectors,
          sectors.doubleYellowSectors,
        ),
      });
    }

    if (hasYellow) {
      return buildStateFromKind('yellow', {
        yellowSectors: sectors.yellowSectors,
        doubleYellowSectors: sectors.doubleYellowSectors,
        subtitle: formatYellowSectorSubtitle(
          sectors.yellowSectors,
          sectors.doubleYellowSectors,
        ),
      });
    }
  }

  return buildStateFromKind('green');
}

/**
 * Classifies a Race Control footer message into a color-coded broadcast badge.
 */
export function classifyRaceControlBadge(
  msg?: LiveTimingMessage | string | null,
): RaceControlBadge {
  const text = (typeof msg === 'string' ? msg : msg?.msg || '').trim();
  const msgType = typeof msg === 'object' && msg !== null ? (msg.type || '').toLowerCase() : '';

  if (!text) {
    return {
      label: 'RC',
      badgeClass: 'border-white/20 bg-white/10 text-white/80',
    };
  }

  if (RC_RED_RE.test(text)) {
    return {
      label: 'RED',
      badgeClass: 'border-red-400/80 bg-red-600 text-white',
    };
  }

  if (RC_VSC_RE.test(text)) {
    return {
      label: 'VSC',
      badgeClass: 'border-amber-300/80 bg-amber-400 text-neutral-950',
    };
  }

  if (RC_SC_RE.test(text)) {
    return {
      label: 'SC',
      badgeClass: 'border-orange-300/80 bg-amber-500 text-neutral-950',
    };
  }

  if (RC_DOUBLE_YELLOW_RE.test(text)) {
    return {
      label: 'DBL YEL',
      badgeClass: 'border-yellow-200 bg-yellow-400 text-neutral-950',
    };
  }

  if (RC_YELLOW_RE.test(text)) {
    return {
      label: 'YELLOW',
      badgeClass: 'border-yellow-400/75 bg-yellow-400/20 text-yellow-200',
    };
  }

  if (RC_CHEQUERED_RE.test(text)) {
    return {
      label: 'FINISH',
      badgeClass: 'border-white/55 bg-white/20 text-white',
    };
  }

  if (RC_GREEN_RE.test(text)) {
    return {
      label: 'GREEN',
      badgeClass: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
    };
  }

  if (RC_FIA_RE.test(text)) {
    return {
      label: 'FIA',
      badgeClass: 'border-sky-400/55 bg-sky-500/20 text-sky-200',
    };
  }

  if (RC_PIT_RE.test(text) || msgType === 'pit') {
    return {
      label: 'PIT',
      badgeClass: 'border-purple-400/50 bg-purple-500/20 text-purple-200',
    };
  }

  return {
    label: 'RC',
    badgeClass: 'border-white/20 bg-white/10 text-white/80',
  };
}
