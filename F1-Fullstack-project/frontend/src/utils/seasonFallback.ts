import {
  fetchChampionship,
  fetchDriverProfile,
  fetchStandings,
  fetchTeamProfile,
  type ChampionshipPayload,
  type DriverProfilePayload,
  type TeamProfilePayload,
} from '../services/api';

const MIN_FALLBACK_YEAR = 1950;

export interface SeasonFallbackMeta {
  /** Resolved season year whose data is being returned. */
  year: number;
  /** Season year originally requested by the caller. */
  requestedYear: number;
  /** True when the requested season had no data yet and fell back to `year - 1`. */
  isFallbackSeason: boolean;
}

export type ChampionshipWithFallback = ChampionshipPayload & SeasonFallbackMeta;
export type StandingsWithFallback = ChampionshipWithFallback & { source: string };
export type DriverProfileWithFallback = DriverProfilePayload & SeasonFallbackMeta;
export type TeamProfileWithFallback = TeamProfilePayload & SeasonFallbackMeta;

export function isEmptyOrPreSeasonChampionship(payload?: ChampionshipPayload | null): boolean {
  if (!payload || typeof payload !== 'object') return true;
  const status = typeof payload.status === 'string' ? payload.status.trim().toLowerCase() : '';
  if (status === 'pre_season') return true;
  const hasDrivers = Array.isArray(payload.drivers) && payload.drivers.length > 0;
  const hasTeams = Array.isArray(payload.teams) && payload.teams.length > 0;
  return !hasDrivers && !hasTeams;
}

function resolvePayloadYear(payload: ChampionshipPayload, fallbackYear: number): number {
  const raw = payload.year;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= MIN_FALLBACK_YEAR) {
    return raw;
  }
  return fallbackYear;
}

/**
 * Fetch championship standings for `year`, transparently falling back to
 * `year - 1` during pre-season / off-season when `year` returns empty
 * standings, `status === 'pre_season'`, or fails before Round 1.
 */
export async function fetchChampionshipWithFallback(
  year: number,
  signal?: AbortSignal,
  fetcher: typeof fetchChampionship = fetchChampionship,
): Promise<ChampionshipWithFallback> {
  let primaryPayload: ChampionshipPayload | null = null;
  let primaryError: unknown = null;

  try {
    const primary = await fetcher(year, signal);
    if (!isEmptyOrPreSeasonChampionship(primary)) {
      return {
        ...primary,
        year: resolvePayloadYear(primary, year),
        requestedYear: year,
        isFallbackSeason: false,
      };
    }
    primaryPayload = primary;
  } catch (err) {
    if (signal?.aborted) throw err;
    primaryError = err;
  }

  const fallbackYear = year - 1;
  if (fallbackYear >= MIN_FALLBACK_YEAR) {
    try {
      const fallback = await fetcher(fallbackYear, signal);
      if (!isEmptyOrPreSeasonChampionship(fallback)) {
        return {
          ...fallback,
          year: resolvePayloadYear(fallback, fallbackYear),
          requestedYear: year,
          isFallbackSeason: true,
        };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  if (primaryPayload) {
    return {
      ...primaryPayload,
      year: resolvePayloadYear(primaryPayload, year),
      requestedYear: year,
      isFallbackSeason: false,
    };
  }

  throw primaryError instanceof Error
    ? primaryError
    : new Error('Failed to fetch championship standings');
}

/**
 * Fetch standings from `/api/standings/{year}` with cache fallback to
 * `/api/championship/{year}` and pre-season fallback to `year - 1`.
 */
export async function fetchStandingsWithFallback(
  year: number,
  signal?: AbortSignal,
  standingsFetcher: typeof fetchStandings = fetchStandings,
  championshipFetcher: typeof fetchChampionship = fetchChampionship,
): Promise<StandingsWithFallback> {
  let primaryPayload: ChampionshipPayload | null = null;
  let primaryError: unknown = null;

  try {
    const standings = await standingsFetcher(year, signal);
    if (!isEmptyOrPreSeasonChampionship(standings)) {
      return {
        ...standings,
        source:
          typeof standings.source === 'string' && standings.source
            ? standings.source
            : 'sqlite_database',
        year: resolvePayloadYear(standings, year),
        requestedYear: year,
        isFallbackSeason: false,
      };
    }
    primaryPayload = standings;
  } catch (err) {
    if (signal?.aborted) throw err;
    primaryError = err;
  }

  try {
    const champ = await championshipFetcher(year, signal);
    if (!isEmptyOrPreSeasonChampionship(champ)) {
      return {
        ...champ,
        source: 'cache_fallback',
        year: resolvePayloadYear(champ, year),
        requestedYear: year,
        isFallbackSeason: false,
      };
    }
    if (!primaryPayload) primaryPayload = champ;
  } catch (err) {
    if (signal?.aborted) throw err;
    if (!primaryError) primaryError = err;
  }

  const fallbackYear = year - 1;
  if (fallbackYear >= MIN_FALLBACK_YEAR) {
    try {
      const prevStandings = await standingsFetcher(fallbackYear, signal);
      if (!isEmptyOrPreSeasonChampionship(prevStandings)) {
        return {
          ...prevStandings,
          source:
            typeof prevStandings.source === 'string' && prevStandings.source
              ? prevStandings.source
              : 'sqlite_database',
          year: resolvePayloadYear(prevStandings, fallbackYear),
          requestedYear: year,
          isFallbackSeason: true,
        };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }

    try {
      const prevChamp = await championshipFetcher(fallbackYear, signal);
      if (!isEmptyOrPreSeasonChampionship(prevChamp)) {
        return {
          ...prevChamp,
          source: 'cache_fallback',
          year: resolvePayloadYear(prevChamp, fallbackYear),
          requestedYear: year,
          isFallbackSeason: true,
        };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  if (primaryPayload) {
    return {
      ...primaryPayload,
      source:
        typeof primaryPayload.source === 'string' && primaryPayload.source
          ? primaryPayload.source
          : 'sqlite_database',
      year: resolvePayloadYear(primaryPayload, year),
      requestedYear: year,
      isFallbackSeason: false,
    };
  }

  throw primaryError instanceof Error
    ? primaryError
    : new Error('Failed to fetch championship standings');
}

/**
 * Fetch a driver profile for `year`, falling back to `year - 1` when the
 * requested season is in pre-season / has no profile data yet.
 */
export async function fetchDriverProfileWithFallback(
  year: number,
  id: string,
  signal?: AbortSignal,
  fetcher: typeof fetchDriverProfile = fetchDriverProfile,
): Promise<DriverProfileWithFallback> {
  let primaryError: unknown = null;

  try {
    const primary = await fetcher(year, id, signal);
    if (primary && typeof primary.name === 'string' && primary.name.trim().length > 0) {
      return {
        ...primary,
        year,
        requestedYear: year,
        isFallbackSeason: false,
      };
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    primaryError = err;
  }

  const fallbackYear = year - 1;
  if (fallbackYear >= MIN_FALLBACK_YEAR) {
    try {
      const fallback = await fetcher(fallbackYear, id, signal);
      if (fallback && typeof fallback.name === 'string' && fallback.name.trim().length > 0) {
        return {
          ...fallback,
          year: fallbackYear,
          requestedYear: year,
          isFallbackSeason: true,
        };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  throw primaryError instanceof Error
    ? primaryError
    : new Error(`Failed to fetch driver profile for '${id}'`);
}

/**
 * Fetch a constructor profile for `year`, falling back to `year - 1` when the
 * requested season is in pre-season / has no profile data yet.
 */
export async function fetchTeamProfileWithFallback(
  year: number,
  id: string,
  signal?: AbortSignal,
  fetcher: typeof fetchTeamProfile = fetchTeamProfile,
): Promise<TeamProfileWithFallback> {
  let primaryError: unknown = null;

  try {
    const primary = await fetcher(year, id, signal);
    if (primary && typeof primary.name === 'string' && primary.name.trim().length > 0) {
      return {
        ...primary,
        year,
        requestedYear: year,
        isFallbackSeason: false,
      };
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    primaryError = err;
  }

  const fallbackYear = year - 1;
  if (fallbackYear >= MIN_FALLBACK_YEAR) {
    try {
      const fallback = await fetcher(fallbackYear, id, signal);
      if (fallback && typeof fallback.name === 'string' && fallback.name.trim().length > 0) {
        return {
          ...fallback,
          year: fallbackYear,
          requestedYear: year,
          isFallbackSeason: true,
        };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  throw primaryError instanceof Error
    ? primaryError
    : new Error(`Failed to fetch team profile for '${id}'`);
}
