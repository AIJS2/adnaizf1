// ============================================================================
// Guards for payloads that may legitimately be empty or partially missing.
// ============================================================================

/**
 * Build the `/driver/:slug` route parameter from a full name. Returns `''` when
 * the name is missing so the caller can suppress the `<Link>` rather than
 * linking to `/driver/undefined`.
 */
export function driverSlug(fullName?: string | null): string {
  if (!fullName || typeof fullName !== 'string') return '';
  return fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

/** Build the `/team/:slug` route parameter from a team name. */
export function teamSlug(teamName?: string | null): string {
  if (!teamName || typeof teamName !== 'string') return '';
  return teamName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

/** True when the value is a usable, non-empty array. */
export function hasItems<T>(value?: T[] | null): value is T[] {
  return Array.isArray(value) && value.length > 0;
}

/**
 * Coerce a backend numeric field (JSON number or numeric string) to a number.
 * Non-numeric and missing values fall back to `fallback`, so charts never
 * receive NaN and tables never render "NaN".
 */
export function toNumber(value: unknown, fallback: number = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Float-safe FIA points rounding (2 decimal places), normalizing `-0` to `0`.
 * Preserves half-points (e.g. 12.5, 0.5) without binary floating-point drift.
 */
export function roundPoints(value: unknown, fallback: number = 0): number {
  const num = toNumber(value, fallback);
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Format championship points for display while preserving FIA half-points
 * (`390` -> `"390"`, `12.5` -> `"12.5"`, `12.50` -> `"12.5"`).
 */
export function formatPoints(value: unknown, fallback: string = '0'): string {
  const raw = toNumber(value, NaN);
  if (!Number.isFinite(raw)) return fallback;
  const rounded = roundPoints(raw);
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded);
}

/**
 * Format seconds as m:ss.mmm. Returns a hyphen for 0/NaN rather than a
 * meaningless "0:00.000".
 */
export function formatLapTime(seconds?: number | string | null): string {
  const value = toNumber(seconds, NaN);
  if (!Number.isFinite(value) || value <= 0) return '-';
  const m = Math.floor(value / 60);
  const s = Math.floor(value % 60);
  const ms = Math.floor((value % 1) * 1000);
  return `${m}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

/**
 * Max of an array of numbers, with a safe fallback.
 * `Math.max(...[])` is -Infinity, which silently breaks every chart domain
 * built from it when the payload is empty.
 */
export function safeMax(values: number[], fallback: number = 0): number {
  const finite = values.filter((v) => Number.isFinite(v));
  return finite.length ? Math.max(...finite) : fallback;
}

/**
 * Ensure naive ISO-8601 timestamps without a timezone offset (e.g.
 * "2026-11-22T04:00:00") are explicitly interpreted as UTC by appending "Z".
 */
export function normalizeIsoUtc(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)) {
    return `${trimmed}Z`;
  }
  return trimmed;
}

/**
 * Parse either a date-only string ("YYYY-MM-DD") or a full ISO timestamp
 * ("2026-03-08T04:00:00Z") without producing "Invalid Date". Date-only strings
 * are anchored to local midnight so the local calendar day never shifts.
 */
export function parseRaceDate(raw?: string | Date | null): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const localDay = new Date(`${trimmed}T00:00:00`);
    return Number.isNaN(localDay.getTime()) ? null : localDay;
  }
  const parsed = new Date(normalizeIsoUtc(trimmed));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Format a race date safely, returning '-' when missing or unparseable. */
export function formatRaceDay(
  raw?: string | Date | null,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
): string {
  const d = parseRaceDate(raw);
  return d ? d.toLocaleDateString('en-US', options) : '-';
}

