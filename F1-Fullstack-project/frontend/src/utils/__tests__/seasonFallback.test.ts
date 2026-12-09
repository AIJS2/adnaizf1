import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchChampionshipWithFallback,
  fetchDriverProfileWithFallback,
  fetchStandingsWithFallback,
  fetchTeamProfileWithFallback,
  isEmptyOrPreSeasonChampionship,
} from '../seasonFallback';
import {
  DRIVER_TEAM_COLORS,
  DRIVER_TEAM_COLORS_2026,
  TEAM_COLORS,
  TEAM_COLORS_2026,
  getDriverColor,
  getDriverPortraitUrl,
  resolveDriverCode,
} from '../../data/teamData';
import { DRIVER_BIOS, DRIVER_BIOS_2026, getDriverBio } from '../../data/driverBio';
import { SIMULATION_DRIVERS_GRID, createInitialSimulation } from '../liveTimingSimulation';
import { driverRadioData, isAllowedRadioUrl } from '../../components/dashboard/TeamRadioSection';

const MOCK_2026_CHAMPIONSHIP = {
  year: 2026,
  status: 'completed',
  drivers: [
    {
      id: 'andrea_kimi_antonelli',
      name: 'Andrea Kimi Antonelli',
      abbreviation: 'ANT',
      driver_number: 12,
      team: 'Mercedes',
      position: 1,
      points: 428,
      wins: 10,
      podiums: 17,
    },
    {
      id: 'lando_norris',
      name: 'Lando Norris',
      abbreviation: 'NOR',
      driver_number: 1,
      team: 'McLaren',
      position: 2,
      points: 374,
      wins: 5,
      podiums: 14,
    },
  ],
  teams: [
    { id: 'mercedes', name: 'Mercedes', position: 1, points: 720, wins: 13, podiums: 26 },
    { id: 'mclaren', name: 'McLaren', position: 2, points: 645, wins: 7, podiums: 21 },
  ],
  session_results: [],
};

const MOCK_2027_ACTIVE_CHAMPIONSHIP = {
  year: 2027,
  status: 'active',
  drivers: [
    {
      id: 'andrea_kimi_antonelli',
      name: 'Andrea Kimi Antonelli',
      abbreviation: 'ANT',
      driver_number: 12,
      team: 'Mercedes',
      position: 1,
      points: 25,
      wins: 1,
      podiums: 1,
    },
    {
      id: 'rafael_camara',
      name: 'Rafael Câmara',
      abbreviation: 'CAM',
      driver_number: 50,
      team: 'Haas F1 Team',
      position: 10,
      points: 1,
      wins: 0,
      podiums: 0,
    },
  ],
  teams: [
    { id: 'mercedes', name: 'Mercedes', position: 1, points: 43, wins: 1, podiums: 2 },
    { id: 'haas', name: 'Haas F1 Team', position: 7, points: 1, wins: 0, podiums: 0 },
  ],
  session_results: [],
};

describe('seasonFallback pre-season/off-season helpers', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('detects empty or pre_season championship payloads accurately', () => {
    expect(isEmptyOrPreSeasonChampionship(null)).toBe(true);
    expect(isEmptyOrPreSeasonChampionship({ status: 'pre_season', drivers: [], teams: [] })).toBe(true);
    expect(isEmptyOrPreSeasonChampionship({ drivers: [], teams: [] })).toBe(true);
    expect(
      isEmptyOrPreSeasonChampionship({
        year: 2026,
        status: 'completed',
        teams: MOCK_2026_CHAMPIONSHIP.teams,
      }),
    ).toBe(false);
  });

  it('returns an active season directly without issuing a fallback request', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => ({
      ok: true,
      json: async () => MOCK_2027_ACTIVE_CHAMPIONSHIP,
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchChampionshipWithFallback(2027);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/championship/2027');
    expect(result.year).toBe(2027);
    expect(result.requestedYear).toBe(2027);
    expect(result.isFallbackSeason).toBe(false);
    expect(result.drivers).toHaveLength(2);
  });

  it('falls back from pre_season 2027 championship to 2026 with isFallbackSeason=true', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/championship/2027')) {
        return {
          ok: true,
          json: async () => ({
            year: 2027,
            status: 'pre_season',
            drivers: [],
            teams: [],
            session_results: [],
          }),
        };
      }
      if (url.includes('/api/championship/2026')) {
        return {
          ok: true,
          json: async () => MOCK_2026_CHAMPIONSHIP,
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchChampionshipWithFallback(2027);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.year).toBe(2026);
    expect(result.requestedYear).toBe(2027);
    expect(result.isFallbackSeason).toBe(true);
    expect(result.drivers?.[0]?.abbreviation).toBe('ANT');
  });

  it('falls back to 2026 when 2027 championship returns empty arrays or fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/championship/2027')) {
        return { ok: false, status: 503, json: async () => ({ error: 'Season unavailable' }) };
      }
      return { ok: true, json: async () => MOCK_2026_CHAMPIONSHIP };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchChampionshipWithFallback(2027);

    expect(result.year).toBe(2026);
    expect(result.requestedYear).toBe(2027);
    expect(result.isFallbackSeason).toBe(true);
    expect(result.teams?.[0]?.name).toBe('Mercedes');
  });

  it('rethrows when both requested year and fallback year fail', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Backend down' }),
    })) as unknown as typeof fetch;

    await expect(fetchChampionshipWithFallback(2027)).rejects.toThrow(
      'Failed to fetch championship standings',
    );
  });

  it('falls back standings, driver profiles, and team profiles from pre-season 2027 to 2026', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/standings/2027') || url.includes('/api/championship/2027')) {
        return {
          ok: true,
          json: async () => ({ year: 2027, status: 'pre_season', drivers: [], teams: [] }),
        };
      }
      if (url.includes('/api/standings/2026')) {
        return {
          ok: true,
          json: async () => ({ ...MOCK_2026_CHAMPIONSHIP, source: 'sqlite_database' }),
        };
      }
      if (url.includes('/api/driver/2027/')) {
        return {
          ok: true,
          json: async () => ({ error: "Driver 'andrea_kimi_antonelli' not found in 2027 season." }),
        };
      }
      if (url.includes('/api/driver/2026/andrea_kimi_antonelli')) {
        return {
          ok: true,
          json: async () => ({
            id: 'andrea_kimi_antonelli',
            name: 'Andrea Kimi Antonelli',
            abbreviation: 'ANT',
            driver_number: 12,
            team: 'Mercedes',
            position: 1,
            points: 428,
          }),
        };
      }
      if (url.includes('/api/team/2027/')) {
        return {
          ok: true,
          json: async () => ({ error: "Team 'mercedes' not found in 2027 season." }),
        };
      }
      if (url.includes('/api/team/2026/mercedes')) {
        return {
          ok: true,
          json: async () => ({
            id: 'mercedes',
            name: 'Mercedes',
            position: 1,
            points: 720,
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    }) as unknown as typeof fetch;

    const standings = await fetchStandingsWithFallback(2027);
    expect(standings.year).toBe(2026);
    expect(standings.requestedYear).toBe(2027);
    expect(standings.isFallbackSeason).toBe(true);

    const driver = await fetchDriverProfileWithFallback(2027, 'andrea_kimi_antonelli');
    expect(driver.year).toBe(2026);
    expect(driver.requestedYear).toBe(2027);
    expect(driver.isFallbackSeason).toBe(true);
    expect(driver.name).toBe('Andrea Kimi Antonelli');

    const team = await fetchTeamProfileWithFallback(2027, 'mercedes');
    expect(team.year).toBe(2026);
    expect(team.requestedYear).toBe(2027);
    expect(team.isFallbackSeason).toBe(true);
    expect(team.name).toBe('Mercedes');
  });
});

describe('2027 F1 grid roster, bio, radio, and simulation data', () => {
  it('preserves backward-compatible 2026 exports alongside season-agnostic aliases', () => {
    expect(TEAM_COLORS).toBe(TEAM_COLORS_2026);
    expect(DRIVER_TEAM_COLORS).toBe(DRIVER_TEAM_COLORS_2026);
    expect(DRIVER_BIOS).toBe(DRIVER_BIOS_2026);
  });

  it('resolves all 22 confirmed 2027 drivers across team colors, bios, and portraits', () => {
    const confirmed2027Codes = [
      'VER', 'HAD',
      'RUS', 'ANT',
      'LEC', 'HAM',
      'NOR', 'PIA',
      'ALO', 'STR',
      'GAS', 'COL',
      'ALB', 'SAI',
      'LAW', 'LIN',
      'BEA', 'CAM',
      'HUL', 'BOR',
      'PER', 'BOT',
    ];

    expect(confirmed2027Codes).toHaveLength(22);
    for (const code of confirmed2027Codes) {
      expect(resolveDriverCode(code), `resolveDriverCode(${code})`).toBe(code);
      expect(DRIVER_TEAM_COLORS[code], `DRIVER_TEAM_COLORS[${code}]`).toBeDefined();
      expect(getDriverColor(code), `getDriverColor(${code})`).not.toBe('#888888');
      expect(getDriverBio(code), `getDriverBio(${code})`).not.toBeNull();
      expect(getDriverPortraitUrl(code), `getDriverPortraitUrl(${code})`).toBe(`/assets/drivers/${code}.webp`);
    }
  });

  it('reflects 2027 headline updates for ANT, NOR, and CAM', () => {
    // 2026 World Champion Andrea Kimi Antonelli keeps #12 with 1 world title
    const antBio = getDriverBio('Andrea Kimi Antonelli');
    expect(antBio?.code).toBe('ANT');
    expect(antBio?.worldTitles).toBe(1);
    expect(antBio?.number).toBe(12);
    expect(driverRadioData[12]).toMatchObject({ code: 'ANT', team: 'Mercedes' });

    // Lando Norris reverts to #4 for 2027 while keeping #1 archive mapping
    const norBio = getDriverBio('NOR');
    expect(norBio?.number).toBe(4);
    expect(norBio?.worldTitles).toBe(1);
    expect(driverRadioData[4]).toMatchObject({ code: 'NOR', team: 'McLaren' });
    expect(driverRadioData[1]).toMatchObject({ code: 'NOR', team: 'McLaren' });

    // Rafael Câmara joins Haas F1 Team (#50/#51) while #31 OCO stays archived
    expect(resolveDriverCode('Rafael Câmara')).toBe('CAM');
    expect(getDriverColor('CAM')).toBe('#B6BABD');
    expect(getDriverBio('CAM')).toMatchObject({ code: 'CAM', countryCode: 'BR', nationality: 'Brazilian' });
    expect(driverRadioData[50]).toMatchObject({ code: 'CAM', team: 'Haas F1 Team' });
    expect(driverRadioData[51]).toMatchObject({ code: 'CAM', team: 'Haas F1 Team' });
    expect(driverRadioData[31]).toMatchObject({ code: 'OCO', team: 'Haas F1 Team' });
    expect(isAllowedRadioUrl('https://livetiming.formula1.com/static/2027/radio/50_box.mp3')).toBe(true);
  });

  it('uses the 2027 22-car grid in live timing simulation', () => {
    expect(SIMULATION_DRIVERS_GRID).toHaveLength(22);

    const nor = SIMULATION_DRIVERS_GRID.find((d) => d.code === 'NOR');
    const ant = SIMULATION_DRIVERS_GRID.find((d) => d.code === 'ANT');
    const cam = SIMULATION_DRIVERS_GRID.find((d) => d.code === 'CAM');
    const oco = SIMULATION_DRIVERS_GRID.find((d) => d.code === 'OCO');

    expect(nor?.number).toBe('4');
    expect(ant?.number).toBe('12');
    expect(cam).toMatchObject({ number: '50', team: 'Haas F1 Team' });
    expect(oco).toBeUndefined();

    const sim = createInitialSimulation();
    expect(sim.lines).toHaveLength(22);
    expect(sim.session_title).toContain(String(new Date().getFullYear()));
  });
});
