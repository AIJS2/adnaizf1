export interface Race {
  id: string;
  name: string;
  circuit: string;
  date: string;
  round: number;
  season: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'Upcoming' | 'Ongoing' | 'Finished' | string;
  location?: string;
  country?: string;
  /** True when the event runs a Sprint session (from the FastF1 schedule). */
  is_sprint?: boolean;
  /** Optional resolved circuit outline vector from backend `/api/races/{year}`. */
  circuit_svg?: LiveTimingCircuit | null;
  /** `null` until the race is classified; `"Data not available"` when the session load failed. */
  winner?: string | null;
  winner_team?: string | null;
}

export interface DriverProfile {
  driverId: string;
  number: number;
  code: string;
  firstName: string;
  lastName: string;
  name?: string;
  team: string;
  teamColor: string;
  countryCode?: string;
  points?: number;
  position?: number;
  wins?: number;
  podiums?: number;
  countback?: number[];
  points_share?: number;
  points_last_race?: number;
  dnfs?: number;
  dnss?: number;
  id?: string;
  abbreviation?: string;
  driver_number?: number;
}

export interface SectorTimeData {
  time: string;
  color: 'purple' | 'green' | 'yellow' | 'neutral' | '';
}

export interface LiveTimingStint {
  tyre: string;
  compound?: string;
  laps: number;
  new?: boolean;
  start_laps?: number;
}

export interface LiveTimingCarTelemetry {
  speed: number;
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  drs: boolean;
}

export interface LiveTimingClock {
  utc?: string;
  remaining: string;
  extrapolating?: boolean;
}

export interface LiveTimingLine {
  position: string | number;
  driver: string;
  full_name?: string;
  driver_name?: string;
  team: string;
  team_color?: string | null;
  grid_pos?: number | null;
  pos_change?: number | null;
  laps_completed?: number | null;
  status?: string;
  gap: string;
  interval: string;
  catching?: boolean;
  lastLap?: string;
  last_lap?: string;
  lap_color?: string;
  best_lap?: string;
  best_lap_color?: string;
  speed_trap?: number | null;
  sector1?: string;
  s1?: string;
  s1_color?: string;
  s1_segments?: string[];
  sector2?: string;
  s2?: string;
  s2_color?: string;
  s2_segments?: string[];
  sector3?: string;
  s3?: string;
  s3_color?: string;
  s3_segments?: string[];
  pits: number;
  tyre?: string;
  tyre_compound?: string;
  tyre_age: number;
  tyre_new?: boolean | null;
  start_laps?: number;
  stints?: LiveTimingStint[];
  telemetry?: LiveTimingCarTelemetry | null;
  retired?: boolean;
  knocked_out?: boolean;
  cutoff?: boolean;
  racing_number?: string;
  /** Gap to the leader in seconds, when the feed provides a numeric gap. */
  gap_seconds?: number | null;
  /** 0-1 position along the real circuit outline (leader = 0). */
  progress?: number;
}


export interface LiveTimingWeather {
  air: string;
  track: string;
  humidity: string;
  rain: string;
  rainfall?: boolean;
  wind_speed?: string;
  wind_kph?: string;
  wind_direction?: string;
  pressure?: string;
}

export interface LiveTimingMessage {
  time: string;
  msg: string;
  type?: string;
}

export interface LiveTimingRadioItem {
  session_key?: number | string | null;
  meeting_key?: number | string | null;
  date: string;
  driver_number: number;
  recording_url: string;
}

/** Real circuit outline resolved from SignalR SessionInfo by the backend. */
export interface LiveTimingCircuit {
  key: string;
  name: string;
  location?: string;
  country?: string;
  layout?: string;
  viewBox: string;
  path: string;
}

/** Compact or full record of the last completed session, sent with no_session. */
export interface LiveTimingLastSession {
  session_title: string;
  session_state?: LiveTimingSessionState | string;
  session_status?: string;
  archive_status?: string;
  qualifying_part?: number | null;
  circuit?: LiveTimingCircuit | null;
  track_status?: string;
  trackStatus?: string;
  lap?: number | null;
  total_laps?: number | null;
  clock?: LiveTimingClock;
  leader?: string;
  leader_team?: string;
  finished_at?: string;
  lines?: LiveTimingLine[];
  weather?: LiveTimingWeather;
  messages?: LiveTimingMessage[];
  radio?: LiveTimingRadioItem[];
}

export type LiveTimingSessionState = 'live' | 'finished' | 'no_session';

/** Wire status values sent by `/ws/livetiming`. */
export type LiveTimingStatus = 'live' | 'no_session' | 'unavailable_subscription';

export interface LiveTimingData {
  lines: LiveTimingLine[];
  trackStatus: string;
  yellow_sectors?: number[];
  double_yellow_sectors?: number[];
  weather: LiveTimingWeather;
  messages: LiveTimingMessage[];
  radio?: LiveTimingRadioItem[];
  status?: LiveTimingStatus | string;
  reason?: string;
  isLiveSession?: boolean;
  session_state?: LiveTimingSessionState | string;
  session_paused?: boolean;
  pause_reason?: string | null;
  pause_detail?: string | null;
  session_title?: string;
  session_status?: string;
  archive_status?: string;
  qualifying_part?: number | null;
  circuit?: LiveTimingCircuit | null;
  lap?: number | null;
  total_laps?: number | null;
  clock?: LiveTimingClock;
  last_session?: LiveTimingLastSession | null;
}

export interface TelemetryDataPoint {
  x?: number;
  y?: number;
  distance: number;
  dominant_driver?: string;
  speed?: Record<string, number>;
  throttle?: Record<string, number>;
  brake?: Record<string, number>;
  gear?: Record<string, number>;
  rpm?: Record<string, number>;
  [key: string]: unknown; // fallback for dynamic driver data
}

export interface TeamDriverInfo {
  team: string;
  color?: string;
  name?: string;
  lap_number?: number | null;
  lap_time?: string | null;
  compound?: string;
}

export interface TelemetryFlatPoint {
  distance: number;
  [key: string]: string | number | undefined;
}

export interface DriverStatsInfo {
  team: string;
  name?: string;
  lap_number?: number | null;
  lap_time?: string;
  compound?: string;
  max_speed?: number;
  avg_speed?: number;
}

export interface TelemetryResponse {
  telemetry: TelemetryFlatPoint[];
  drivers: string[];
  driver_info: Record<string, DriverStatsInfo>;
  source?: string;
  unavailable_drivers?: string[];
  unavailable_reasons?: Record<string, string>;
  /** Present on the FastF1 error envelope instead of the fields above. */
  error?: string;
  /** FastAPI validation errors also arrive under `detail`. */
  detail?: string;
  [key: string]: unknown;
}

export interface TeamProfile { 
  id: string; 
  name: string; 
  position?: number; 
  points?: number; 
  wins?: number; 
  podiums?: number; 
  countback?: number[];
  points_last_race?: number; 
  drivers?: DriverProfile[];
  progression?: TeamProgressionEntry[];
}

/**
 * A driver/team entry inside the race `results` array.
 * Only the fields consumed by the race chart components are declared;
 * extra FastF1 payload fields are permitted via the index signature.
 */
export interface RaceResultEntry {
  full_name?: string;
  abbreviation?: string;
  team_name?: string;
  [key: string]: unknown;
}

/**
 * A single row of the per-driver race series charts (lap chart, gap chart,
 * lap times chart). `lap` is the X axis; every other key is a driver
 * abbreviation mapped to that driver's value for the lap.
 */
export interface RaceSeriesPoint {
  lap: number | string;
  [driverAbbr: string]: number | string | null | undefined;
}

/**
 * A single row of the championship session-results payload.
 * `Points` arrives as a numeric string from FastF1, hence parseFloat() at
 * every call site.
 */
export interface SessionResultEntry {
  RoundNumber: number;
  Points?: NumericString;
  FullName?: string;
  TeamName?: string;
  [key: string]: unknown;
}

/** A value that may arrive as a JSON number or a numeric string. */
export type NumericString = string | number;

// ---------------------------------------------------------------------------
// `/api/race/{year}/{round}` payload shapes
// ---------------------------------------------------------------------------

/** One row of the practice/qualifying/sprint-qualifying result tables. */
export interface SessionResultRow {
  position: NumericString;
  driver_number: NumericString;
  full_name: string;
  team_name: string;
  abbreviation?: string;
  time: string | null;
  status?: string;
  q1?: string | null;
  q2?: string | null;
  q3?: string | null;
  laps?: NumericString;
  points?: NumericString;
  gap_to_leader?: string | null;
  interval?: string | null;
}

/**
 * One row of the starting-grid table. `grid_position` is read either directly
 * or through the `posKey` prop (a dynamic key), so the index signature keeps
 * that lookup legal while the reserved keys keep their exact types.
 */
export interface GridRow extends SessionResultRow {
  grid_position?: NumericString;
  [gridKey: string]: unknown;
}

/** One stint inside a driver's `tyre_strategy` entry. */
export interface TyreStint {
  stint: NumericString;
  compound: string;
  start_lap: NumericString;
  end_lap: NumericString;
  laps: NumericString;
}

/** One driver's entry in the `tyre_strategy` array. */
export interface TyreStrategyEntry {
  driver: string;
  full_name?: string;
  team_name: string;
  driver_number?: NumericString;
  position: NumericString;
  /** "DNF" / "DNS" / "DSQ" for a car with no classification position. */
  status?: string;
  total_laps?: NumericString;
  stints?: TyreStint[];
  pit_laps?: NumericString[];
}

/** One driver's entry in the `speed_traps` array. */
export interface SpeedTrapEntry {
  driver: string;
  full_name?: string;
  team_name: string;
  driver_number?: NumericString;
  speed: number;
  position: NumericString;
  rank?: NumericString;
}

/**
 * One driver's entry in the `sector_matrix` array. `s1`/`s2`/`s3` hold the
 * formatted best-sector times and the matching `*_purple` flags mark session
 * bests; `${sector}_purple` is read with a template key, so the index
 * signature keeps that lookup legal.
 */
export interface SectorMatrixEntry {
  driver: string;
  full_name?: string;
  team_name: string;
  driver_number?: NumericString;
  position: NumericString;
  s1: string;
  s1_purple?: boolean;
  s2: string;
  s2_purple?: boolean;
  s3: string;
  s3_purple?: boolean;
  ideal_lap?: string;
  actual_lap?: string;
  potential_gain?: number;
  top_speed?: number;
  [sectorKey: string]: unknown;
}

/** One row of the `weather_info` array. */
export interface WeatherSample {
  time_offset: number;
  air_temp: number;
  track_temp: number;
  humidity: number;
  rainfall: boolean;
}

/** One FIA race-control message rendered by RaceControlMessages. */
export interface RaceControlMessage {
  time?: string;
  category?: string;
  flag?: string;
  message: string;
  [key: string]: unknown;
}

/** The `race_control_messages` payload plus the session status flag. */
export interface RaceControlFeed {
  messages?: RaceControlMessage[];
  status?: string;
}

/** Payload accepted by every `RaceTables` table component. */
export interface RaceTableProps {
  data?: SessionResultRow[];
}

/** Payload accepted by `GridTable`. */
export interface GridTableProps {
  data?: GridRow[];
  posKey?: string;
}

/** Payload accepted by `TyreStrategyTable`. */
export interface TyreStrategyTableProps {
  tyreData?: TyreStrategyEntry[];
}

/** Payload accepted by `SpeedSectorsTable`. */
export interface SpeedSectorsTableProps {
  speedTraps?: SpeedTrapEntry[];
  sectorMatrix?: SectorMatrixEntry[];
}

/** Payload accepted by `WeatherChart`. */
export interface WeatherChartProps {
  weatherData?: WeatherSample[];
}

// ---------------------------------------------------------------------------
// `/api/dashboard/{year}` payload shapes
// ---------------------------------------------------------------------------

/**
 * One entry of the `race_analytics` array - the single source of truth for the
 * race-calendar payload. `RaceAnalyticsCard`'s former local `RaceSummary` and
 * the dashboard response type both consume this, so the calendar card and the
 * page can no longer disagree about the shape.
 *
 * `round` accepts a numeric string because it is interpolated into a route
 * path, and `winner` is `null` for any race the backend has not classified yet.
 */
export interface RaceSummary {
  round: number | string;
  name: string;
  date: string;
  location?: string;
  status: string;
  winner?: string | null;
}

/** `/api/dashboard/{year}` → driver standings row. */
export interface DashboardDriverStanding {
  name: string;
  team: string;
  points: NumericString;
  position?: number;
  wins?: number;
  podiums?: number;
  countback?: number[];
  points_last_race?: NumericString;
}

/** `/api/dashboard/{year}` → team standings row. */
export interface DashboardTeamStanding {
  name: string;
  points: NumericString;
  position?: number;
  wins?: number;
  podiums?: number;
  countback?: number[];
  points_last_race?: NumericString;
}

/** `/api/dashboard/{year}` → the `next_race_event` object (null when the season is over). */
export interface NextRaceEvent {
  name: string;
  date: string;
}

/** `/api/dashboard/{year}` response body. */
export interface DashboardData {
  year: number;
  status?: string;
  message?: string;
  last_race_name?: string;
  total_races?: number;
  driver_standings?: DashboardDriverStanding[];
  team_standings?: DashboardTeamStanding[];
  race_analytics?: RaceSummary[];
  next_race_event?: NextRaceEvent | null;
}

/** The `teammate` sub-object of a driver profile, when one exists. */
export interface DriverTeammateInfo {
  name: string;
  id?: string;
  abbreviation?: string;
  driver_number?: NumericString;
  points?: NumericString;
  position?: NumericString;
  race_h2h?: { driver_ahead: number; teammate_ahead: number };
  quali_h2h?: { driver_ahead: number; teammate_ahead: number };
}

/**
 * One race-by-race entry of a team profile's `progression` array
 * (`Backend/services/profiles_service.py`, process_team_profile).
 */
export interface TeamProgressionEntry {
  round: number;
  race_name: string;
  location?: string;
  points: number;
  cumulative_points: number;
}

/** One race-by-race entry of a driver profile's `progression` array. */
export interface DriverProgressionEntry {
  round: number;
  race_name?: string;
  location?: string;
  position: NumericString;
  grid_position?: NumericString;
  status?: string;
  points?: NumericString;
  race_points?: NumericString;
  sprint_points?: NumericString;
  sprint_position?: NumericString | null;
  sprint_status?: string | null;
  cumulative_points?: NumericString;
  teammate_position?: NumericString;
  teammate_points?: NumericString;
}

/**
 * One entry of a driver/team profile's `dnf_details` / `dns_details` arrays
 * (`Backend/services/profiles_service.py`). Covers both Grand Prix (`R`) and
 * Sprint sessions.
 */
export interface IncidentDetail {
  round: number;
  race_name: string;
  location?: string;
  session_type: 'Race' | 'Sprint' | string;
  status?: string;
  grid?: number;
  position_text: 'DNF' | 'DNS' | string;
  driver_name?: string;
  driver_abbreviation?: string;
}

