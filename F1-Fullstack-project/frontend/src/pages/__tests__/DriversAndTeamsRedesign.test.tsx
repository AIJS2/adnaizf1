import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ComponentType } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getDriverPortraitUrl,
  getTeamCarUrl,
  resolveDriverCode,
  resolveTeamAssetKey,
} from '../../data/teamData';
import {
  calculateAge,
  formatBirthDate,
  formatOrdinal,
  getDriverBio,
  splitDriverName,
} from '../../data/driverBio';
import DriversPage from '../DriversPage';
import TeamsPage from '../TeamsPage';

function renderWithQuery(ui: React.ReactElement, initialEntry = '/', path?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        {path ? (
          <Routes>
            <Route path={path} element={ui} />
          </Routes>
        ) : (
          ui
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const MOCK_CHAMP = {
  year: 2026,
  total_completed_rounds: 20,
  drivers: [
    {
      id: 'max_verstappen',
      name: 'Max Verstappen',
      abbreviation: 'VER',
      driver_number: 3,
      team: 'Red Bull',
      position: 2,
      points: 279,
      wins: 3,
      podiums: 12,
    },
    {
      id: 'andrea_kimi_antonelli',
      name: 'Andrea Kimi Antonelli',
      abbreviation: 'ANT',
      driver_number: 12,
      team: 'Mercedes',
      position: 1,
      points: 390,
      wins: 9,
      podiums: 16,
    },
    {
      id: 'george_russell',
      name: 'George Russell',
      abbreviation: 'RUS',
      driver_number: 63,
      team: 'Mercedes',
      position: 3,
      points: 262,
      wins: 3,
      podiums: 8,
    },
  ],
  teams: [
    {
      id: 'mercedes',
      name: 'Mercedes',
      position: 1,
      points: 652,
      wins: 12,
      podiums: 24,
      points_last_race: 22,
    },
    {
      id: 'red_bull',
      name: 'Red Bull',
      position: 2,
      points: 415,
      wins: 3,
      podiums: 15,
      points_last_race: 33,
    },
  ],
};

const MOCK_RUSSELL_PROFILE = {
  id: 'george_russell',
  name: 'George Russell',
  abbreviation: 'RUS',
  driver_number: 63,
  team: 'Mercedes',
  position: 3,
  points: 262,
  wins: 3,
  podiums: 8,
  poles: 5,
  best_finish: 1,
  avg_finish: 4.1,
  dnfs: 3,
  dnss: 0,
  race_dnfs: 3,
  sprint_dnfs: 0,
  race_dnss: 0,
  sprint_dnss: 0,
  dnf_details: [],
  dns_details: [],
  progression: [
    {
      round: 1,
      race_name: 'Australian GP',
      location: 'Melbourne',
      grid_position: 1,
      position: 1,
      sprint_position: null,
      points: 25,
      race_points: 25,
      sprint_points: 0,
      cumulative_points: 25,
      status: 'Finished',
    },
    {
      round: 2,
      race_name: 'Chinese GP',
      location: 'Shanghai',
      grid_position: 2,
      position: 2,
      sprint_position: 1,
      points: 26,
      race_points: 18,
      sprint_points: 8,
      cumulative_points: 51,
      status: 'Finished',
    },
  ],
  teammate: {
    id: 'andrea_kimi_antonelli',
    name: 'Andrea Kimi Antonelli',
    abbreviation: 'ANT',
    driver_number: 12,
    points: 390,
    position: 1,
    race_h2h: { driver_ahead: 4, teammate_ahead: 16 },
    quali_h2h: { driver_ahead: 8, teammate_ahead: 12 },
  },
};

const MOCK_MERCEDES_TEAM = {
  id: 'mercedes',
  name: 'Mercedes',
  position: 1,
  points: 652,
  wins: 12,
  podiums: 24,
  dnfs: 3,
  dnss: 0,
  drivers: [
    {
      id: 'andrea_kimi_antonelli',
      driverId: 'andrea_kimi_antonelli',
      name: 'Andrea Kimi Antonelli',
      abbreviation: 'ANT',
      driver_number: 12,
      team: 'Mercedes',
      position: 1,
      points: 390,
      points_share: 59.8,
    },
    {
      id: 'george_russell',
      driverId: 'george_russell',
      name: 'George Russell',
      abbreviation: 'RUS',
      driver_number: 63,
      team: 'Mercedes',
      position: 3,
      points: 262,
      points_share: 40.2,
    },
  ],
  progression: [
    { round: 1, race_name: 'Australian Grand Prix', location: 'Melbourne', points: 43, cumulative_points: 43 },
  ],
};

describe('Driver & Team UI redesign + 2026 assets', () => {
  let DriverProfilePage: ComponentType;
  let TeamProfilePage: ComponentType;

  beforeAll(async () => {
    vi.doUnmock('../../services/api');
    vi.resetModules();
    DriverProfilePage = (await import('../DriverProfilePage')).default;
    TeamProfilePage = (await import('../TeamProfilePage')).default;
  }, 30000);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    vi.resetModules();
  });

  it('resolves driver portraits, team car URLs, bio metadata, and ordinals cleanly', () => {
    expect(resolveDriverCode('George Russell')).toBe('RUS');
    expect(resolveDriverCode('Nico Hülkenberg')).toBe('HUL');
    expect(resolveDriverCode('CAM')).toBe('CAM');
    expect(getDriverPortraitUrl('George Russell')).toBe('/assets/drivers/RUS.webp');
    expect(getDriverPortraitUrl('Unknown Driver')).toBeNull();

    expect(resolveTeamAssetKey('Haas Ferrari')).toBe('haas');
    expect(resolveTeamAssetKey('Oracle Red Bull Racing')).toBe('red-bull');
    expect(resolveTeamAssetKey('RB F1 Team')).toBe('racing-bulls');
    expect(getTeamCarUrl('Mercedes')).toBe('/assets/cars/mercedes.webp');

    expect(getDriverBio('RUS')?.birthDate).toBe('1998-02-15');
    expect(calculateAge('1998-02-15', new Date('2026-11-21T00:00:00Z'))).toBe(28);
    expect(formatBirthDate('1998-02-15')).toBe('15 Feb 1998');
    expect(formatOrdinal(1)).toBe('1st');
    expect(formatOrdinal(2)).toBe('2nd');
    expect(formatOrdinal(3)).toBe('3rd');
    expect(formatOrdinal(11)).toBe('11th');
    expect(splitDriverName('Andrea Kimi Antonelli')).toEqual({
      firstName: 'Andrea Kimi',
      lastName: 'Antonelli',
    });
  });

  it('renders 5-column ordered DriversPage portrait cards and handles image error fallback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => MOCK_CHAMP,
      })),
    );

    const { container } = renderWithQuery(<DriversPage />, '/drivers');
    await waitFor(() => {
      expect(screen.getByText('Andrea Kimi Antonelli')).toBeInTheDocument();
    });

    const cards = container.querySelectorAll('a[href^="/driver/"]');
    expect(cards).toHaveLength(3);
    // Input array had Verstappen (P2) first, sorted grid must place Antonelli (P1) first
    expect(cards[0].getAttribute('href')).toBe('/driver/andrea_kimi_antonelli');
    expect(cards[1].getAttribute('href')).toBe('/driver/max_verstappen');
    expect(cards[2].getAttribute('href')).toBe('/driver/george_russell');

    const img = screen.getByAltText('George Russell portrait') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/drivers/RUS.webp');
    // The first 10 grid cards are above the fold and load eagerly.
    expect(img.getAttribute('loading')).toBe('eager');
    fireEvent.error(img);
    expect(screen.queryByAltText('George Russell portrait')).not.toBeInTheDocument();
  });

  it('renders redesigned DriverProfilePage split-hero KPIs, About panel, results table, Team Car card, and Standings sidebar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/driver/')) {
          return { ok: true, status: 200, json: async () => MOCK_RUSSELL_PROFILE };
        }
        return { ok: true, status: 200, json: async () => MOCK_CHAMP };
      }),
    );

    renderWithQuery(<DriverProfilePage />, '/driver/george_russell', '/driver/:id');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'George Russell' })).toBeInTheDocument();
    });

    expect(screen.getByText('3rd')).toBeInTheDocument();
    expect(screen.getByText('after 20 rounds')).toBeInTheDocument();
    expect(screen.getByText('+1 sprint')).toBeInTheDocument();
    expect(screen.getByText('About George Russell')).toBeInTheDocument();
    expect(screen.getByText('15 Feb 1998 (28)')).toBeInTheDocument();
    expect(screen.getByText('Australian GP')).toBeInTheDocument();
    expect(screen.getByText('View team')).toBeInTheDocument();

    const carImg = screen.getByAltText('Mercedes F1 car') as HTMLImageElement;
    expect(carImg.getAttribute('src')).toBe('/assets/cars/mercedes.webp');

    expect(screen.getByRole('link', { name: /compare h2h/i })).toHaveAttribute(
      'href',
      '/compare?d1=george_russell&d2=andrea_kimi_antonelli',
    );
    expect(screen.getByRole('link', { name: /compare vs antonelli/i })).toHaveAttribute(
      'href',
      '/compare?d1=george_russell&d2=andrea_kimi_antonelli',
    );
    expect(screen.getByRole('button', { name: /share card/i })).toBeInTheDocument();
  });

  describe('TeamsPage & TeamProfilePage car renders', () => {
    beforeEach(() => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes('/api/team/')) {
            return { ok: true, status: 200, json: async () => MOCK_MERCEDES_TEAM };
          }
          return { ok: true, status: 200, json: async () => MOCK_CHAMP };
        }),
      );
    });

    it('renders TeamsPage constructor cards with F1 car renders and driver duos', async () => {
      renderWithQuery(<TeamsPage />, '/teams');
      await waitFor(() => {
        expect(screen.getByText('Mercedes')).toBeInTheDocument();
      });

      const mercCar = screen.getByAltText('Mercedes F1 car') as HTMLImageElement;
      expect(mercCar.getAttribute('src')).toBe('/assets/cars/mercedes.webp');
      expect(screen.getByText('George Russell')).toBeInTheDocument();
    });

    it('renders TeamProfilePage hero F1 car and driver cutout lineup', async () => {
      renderWithQuery(<TeamProfilePage />, '/team/mercedes', '/team/:id');
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Mercedes' })).toBeInTheDocument();
      });

      const heroCar = screen.getByAltText('Mercedes F1 car') as HTMLImageElement;
      expect(heroCar.getAttribute('src')).toBe('/assets/cars/mercedes.webp');
      expect(screen.getByAltText('George Russell portrait')).toBeInTheDocument();
    });
  });
});
