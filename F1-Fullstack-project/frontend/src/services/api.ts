// ---------------------------------------------------------------------------
// Payload types mirroring the FastF1 backend responses.
// ---------------------------------------------------------------------------

import { API_URL } from '../config';
import type {
  DashboardData,
  DashboardDriverStanding,
  DashboardTeamStanding,
  DriverProfile,
  DriverProgressionEntry,
  DriverStatsInfo,
  DriverTeammateInfo,
  GridRow,
  IncidentDetail,
  NumericString,
  Race,
  RaceControlMessage,
  RaceSummary,
  SectorMatrixEntry,
  SessionResultEntry,
  SessionResultRow,
  SpeedTrapEntry,
  TelemetryFlatPoint,
  TeamProgressionEntry,
  TeamProfile,
  TyreStrategyEntry,
  WeatherSample,
} from '../types/f1';

/** `/api/driver/{year}/{driver_id}` response body. */
export interface DriverProfilePayload {
  name: string;
  id: string;
  abbreviation?: string;
  driver_number?: NumericString;
  team: string;
  position?: NumericString;
  points?: NumericString;
  wins?: NumericString;
  podiums?: NumericString;
  poles?: NumericString;
  best_finish?: NumericString | null;
  avg_finish?: NumericString | null;
  dnfs?: NumericString;
  dnss?: NumericString;
  race_dnfs?: NumericString;
  sprint_dnfs?: NumericString;
  race_dnss?: NumericString;
  sprint_dnss?: NumericString;
  dnf_details?: IncidentDetail[];
  dns_details?: IncidentDetail[];
  progression?: DriverProgressionEntry[];
  teammate?: DriverTeammateInfo | null;
}

export type {
  DashboardData,
  DashboardDriverStanding,
  DashboardTeamStanding,
  DriverProgressionEntry,
  DriverTeammateInfo,
  RaceSummary,
};

/** `/api/races/{year}` response body. */
export interface RacesPayload {
  races?: Race[];
  [key: string]: unknown;
}

/** `/api/race/{year}/{round}` response body. */
export interface RaceDetailsPayload {
  status?: string;
  message?: string;
  available_tabs?: string[];
  race_info?: {
    name?: string;
    circuit?: string;
    location?: string;
    country?: string;
    date?: string;
    round?: NumericString;
  };
  race_winner?: { full_name?: string; team_name?: string; [key: string]: unknown } | null;
  pole_position?: { full_name?: string; team_name?: string; time?: string; [key: string]: unknown } | null;
  fastest_lap?: {
    full_name?: string;
    driver?: string;
    lap_number?: NumericString;
    lap_time?: string;
    time?: string;
    [key: string]: unknown;
  } | null;
  results?: SessionResultRow[];
  qualifying_results?: SessionResultRow[];
  sprint_results?: SessionResultRow[];
  sprint_qualifying_results?: SessionResultRow[];
  practice1_results?: SessionResultRow[];
  practice2_results?: SessionResultRow[];
  practice3_results?: SessionResultRow[];
  starting_grid?: GridRow[];
  sprint_grid?: GridRow[];
  tyre_strategy?: TyreStrategyEntry[];
  speed_traps?: SpeedTrapEntry[];
  sector_matrix?: SectorMatrixEntry[];
  weather_info?: WeatherSample[];
  race_control_messages?: RaceControlMessage[];
  lap_chart?: Record<string, unknown>[];
  gap_chart?: Record<string, unknown>[];
  lap_times_chart?: Record<string, unknown>[];
  [key: string]: unknown;
}

/** `/api/championship/{year}` response body. */
export interface ChampionshipPayload {
  drivers?: DriverProfile[];
  teams?: TeamProfile[];
  session_results?: SessionResultEntry[];
  [key: string]: unknown;
}

/** `/api/team/{year}/{team_id}` response body. */
export interface TeamProfilePayload {
  id?: string;
  name?: string;
  position?: NumericString;
  points?: NumericString;
  wins?: NumericString;
  podiums?: NumericString;
  points_last_race?: NumericString;
  dnfs?: NumericString;
  dnss?: NumericString;
  race_dnfs?: NumericString;
  sprint_dnfs?: NumericString;
  race_dnss?: NumericString;
  sprint_dnss?: NumericString;
  dnf_details?: IncidentDetail[];
  dns_details?: IncidentDetail[];
  drivers?: DriverProfile[];
  progression?: TeamProgressionEntry[];
  [key: string]: unknown;
}

/** `/api/telemetry/{year}/{round}?drivers=...` response body. */
export interface TelemetryComparePayload {
  telemetry?: TelemetryFlatPoint[];
  drivers?: string[];
  driver_info?: Record<string, DriverStatsInfo>;
  unavailable_drivers?: string[];
  unavailable_reasons?: Record<string, string>;
  [key: string]: unknown;
}

/** Error envelope returned by the FastF1 backend on failure. */
export interface ApiErrorPayload {
  error?: string;
  [key: string]: unknown;
}

/**
 * Shape returned by every endpoint: either the success payload or the
 * `{ error: "..." }` envelope. Callers that only handle the success case can
 * narrow with `if (isApiError(data)) throw ...`.
 */
export type ApiResult<T> = T | ApiErrorPayload;

/** Narrow an API result to the success payload, throwing on the error envelope. */
export function isApiError<T>(payload: ApiResult<T>): payload is ApiErrorPayload {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    typeof (payload as ApiErrorPayload).error === 'string'
  );
}

interface FetchJsonOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Fetch one endpoint and narrow the JSON body to `T`. */
async function fetchJson<T>(
  path: string,
  fallbackMessage: string,
  options: FetchJsonOptions = {},
): Promise<T> {
  const { timeoutMs = 45000, signal } = options;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}${path}`, { signal: controller.signal });
    if (!response.ok) throw new Error(fallbackMessage);
    const payload: unknown = await response.json();
    if (isApiError(payload)) throw new Error(payload.error ?? fallbackMessage);
    return payload as T;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

// ---------------------------------------------------------------------------
// Fetch functions
// ---------------------------------------------------------------------------

const encodeSegment = (value: number | string): string => encodeURIComponent(String(value));

export const fetchDashboardData = async (year: number, signal?: AbortSignal): Promise<DashboardData> =>
  fetchJson<DashboardData>(`/api/dashboard/${encodeSegment(year)}`, 'Failed to fetch dashboard data', { signal });

export const fetchAllRaces = async (year: number, signal?: AbortSignal): Promise<RacesPayload> =>
  fetchJson<RacesPayload>(`/api/races/${encodeSegment(year)}`, 'Failed to fetch races', { timeoutMs: 20000, signal });

export const fetchRaceDetails = async (
  year: number,
  round: number | string,
  signal?: AbortSignal,
): Promise<RaceDetailsPayload> =>
  fetchJson<RaceDetailsPayload>(
    `/api/race/${encodeSegment(year)}/${encodeSegment(round)}`,
    'Failed to fetch race details',
    { timeoutMs: 60000, signal },
  );

export const fetchChampionship = async (year: number, signal?: AbortSignal): Promise<ChampionshipPayload> =>
  fetchJson<ChampionshipPayload>(`/api/championship/${encodeSegment(year)}`, 'Failed to fetch championship standings', { signal });

export const fetchStandings = async (year: number, signal?: AbortSignal): Promise<ChampionshipPayload> =>
  fetchJson<ChampionshipPayload>(`/api/standings/${encodeSegment(year)}`, 'Failed to fetch championship standings', { signal });

export const fetchDriverProfile = async (
  year: number,
  id: string,
  signal?: AbortSignal,
): Promise<DriverProfilePayload> =>
  fetchJson<DriverProfilePayload>(
    `/api/driver/${encodeSegment(year)}/${encodeSegment(id)}`,
    'Failed to fetch driver profile',
    { signal },
  );

export const fetchTeamProfile = async (
  year: number,
  id: string,
  signal?: AbortSignal,
): Promise<TeamProfilePayload> =>
  fetchJson<TeamProfilePayload>(
    `/api/team/${encodeSegment(year)}/${encodeSegment(id)}`,
    'Failed to fetch team profile',
    { signal },
  );

export const fetchTelemetryCompare = async (
  year: number,
  round: number | string,
  drivers: string,
  signal?: AbortSignal,
): Promise<TelemetryComparePayload> =>
  fetchJson<TelemetryComparePayload>(
    `/api/telemetry/${encodeSegment(year)}/${encodeSegment(round)}?drivers=${encodeURIComponent(drivers)}`,
    'Failed to fetch telemetry',
    { timeoutMs: 60000, signal },
  );
