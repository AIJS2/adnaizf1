import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RaceDetailPage from '../RaceDetailPage';

const COMPLETED_RACE_FIXTURE = {
  race_info: {
    name: 'Japanese Grand Prix',
    circuit: 'Suzuka Circuit',
    location: 'Suzuka',
    country: 'Japan',
    date: '2026-04-05',
    round: 3,
  },
  status: 'Finished',
  available_tabs: ['Qualifying', 'Race'],
  race_winner: {
    full_name: 'Lando Norris',
    team_name: 'McLaren',
  },
  pole_position: {
    full_name: 'Max Verstappen',
    team_name: 'Red Bull Racing',
  },
  fastest_lap: {
    full_name: 'Lando Norris',
    lap_number: 44,
    lap_time: '1:30.983',
    time: '1:30.983',
  },
  results: [
    {
      position: 1,
      abbreviation: 'NOR',
      full_name: 'Lando Norris',
      team_name: 'McLaren',
      grid_position: 2,
      time: '1:28:12.000',
      status: 'Finished',
      points: 25,
      laps: 53,
    },
  ],
  qualifying_results: [
    {
      position: 1,
      abbreviation: 'VER',
      full_name: 'Max Verstappen',
      team_name: 'Red Bull Racing',
      q1: '1:29.500',
      q2: '1:29.100',
      q3: '1:28.877',
    },
  ],
  tyre_strategy: [
    {
      driver: 'NOR',
      position: 1,
      team: 'McLaren',
      stints: [
        { compound: 'MEDIUM', start_lap: 1, end_lap: 22, total_laps: 22 },
        { compound: 'HARD', start_lap: 23, end_lap: 53, total_laps: 31 },
      ],
    },
  ],
  weather_info: [],
};

const SCHEDULE_FIXTURE = [
  { round: 3, name: 'Japanese Grand Prix', location: 'Suzuka', country: 'Japan', date: '2026-04-05' },
  { round: 21, name: 'Las Vegas Grand Prix', location: 'Las Vegas', country: 'United States', date: '2099-11-21' },
];

function renderRaceDetailPage(initialEntry = '/race/2026/3') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/race/:year/:round" element={<RaceDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RaceDetailPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders completed race summary cards, fastest lap time, and switches tabs via click & keyboard', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => SCHEDULE_FIXTURE };
        }
        return { ok: true, json: async () => COMPLETED_RACE_FIXTURE };
      }),
    );

    renderRaceDetailPage('/race/2026/3');

    await waitFor(() => {
      expect(screen.getByText('Japanese Grand Prix')).toBeInTheDocument();
    });

    expect(screen.getAllByText('Lando Norris').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Max Verstappen').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1:30.983').length).toBeGreaterThan(0);

    const qualifyingBtn = screen.getByRole('button', { name: /Qualifying/i });
    fireEvent.click(qualifyingBtn);
    const activePanel = document.getElementById('race-active-panel') as HTMLElement;
    expect(within(activePanel).getByText('1:28.877')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /^Race$/i })).toBeInTheDocument();
  });

  it('renders upcoming race weekend preview when status is Upcoming', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => SCHEDULE_FIXTURE };
        }
        return {
          ok: true,
          json: async () => ({
            race_info: {
              name: 'Las Vegas Grand Prix',
              circuit: 'Las Vegas Strip Circuit',
              location: 'Las Vegas',
              country: 'United States',
              date: '2099-11-21',
              round: 21,
            },
            status: 'Upcoming',
            available_tabs: [],
            message: 'This race weekend has not started yet.',
          }),
        };
      }),
    );

    renderRaceDetailPage('/race/2026/21');

    await waitFor(() => {
      expect(screen.getByText('Las Vegas Grand Prix')).toBeInTheDocument();
    });
    expect(screen.getByText('Upcoming Race Weekend')).toBeInTheDocument();
    expect(screen.getByText('This race weekend has not started yet.')).toBeInTheDocument();
  });

  it('positions the race summary hub below TrackMap and above non-scrolling wrapped session/telemetry groups (Dutch GP Sprint)', async () => {
    const dutchGpSprintFixture = {
      race_info: {
        name: 'Dutch Grand Prix',
        circuit: 'Circuit Zandvoort',
        location: 'Zandvoort',
        country: 'Netherlands',
        date: '2026-08-23',
        round: 12,
      },
      status: 'Finished',
      available_tabs: [
        'Practice 1',
        'Sprint Qualifying',
        'Sprint',
        'Qualifying',
        'Race',
        'Tyre Strategy',
        'Speed & Sectors',
      ],
      race_winner: { full_name: 'Andrea Kimi Antonelli', team_name: 'Mercedes' },
      pole_position: { full_name: 'George Russell', team_name: 'Mercedes' },
      fastest_lap: { full_name: 'Charles Leclerc', lap_number: 58, lap_time: '1:12.400' },
      results: [
        {
          position: 1,
          abbreviation: 'ANT',
          full_name: 'Andrea Kimi Antonelli',
          team_name: 'Mercedes',
          time: '1:31:00.000',
          status: 'Finished',
          points: 25,
          laps: 72,
        },
      ],
      qualifying_results: [
        {
          position: 1,
          abbreviation: 'RUS',
          full_name: 'George Russell',
          team_name: 'Mercedes',
          q3: '1:09.812',
        },
      ],
      sprint_results: [
        {
          position: 1,
          abbreviation: 'VER',
          full_name: 'Max Verstappen',
          team_name: 'Red Bull Racing',
          time: '27:10.123',
          points: 8,
          laps: 24,
        },
      ],
      speed_traps: [{ driver: 'VER', team_name: 'Red Bull Racing', speed: 325 }],
      tyre_strategy: [
        {
          driver: 'ANT',
          position: 1,
          stints: [{ compound: 'MEDIUM', laps: 30, start_lap: 1, end_lap: 30, stint: 1 }],
        },
      ],
      weather_info: [],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => SCHEDULE_FIXTURE };
        }
        return { ok: true, json: async () => dutchGpSprintFixture };
      }),
    );

    renderRaceDetailPage('/race/2026/12');

    await waitFor(() => {
      expect(screen.getByText('Dutch Grand Prix')).toBeInTheDocument();
    });

    // Sprint weekend indicator & 4th Sprint Winner card
    expect(screen.getByText('Sprint Weekend')).toBeInTheDocument();
    expect(screen.getByText('Sprint Winner')).toBeInTheDocument();
    expect(screen.getByText('Max Verstappen')).toBeInTheDocument();
    expect(screen.getByText('Charles Leclerc')).toBeInTheDocument();

    // Exact layout hierarchy: TrackMap -> Race Summary Hub -> Navigation Console
    const trackMap = screen.getByTestId('circuit-layout-card');
    const summaryHub = screen.getByTestId('race-summary-hub');
    const tabsNav = document.querySelector('[data-race-tabs="true"]') as HTMLElement;
    expect(tabsNav).not.toBeNull();
    expect(trackMap.compareDocumentPosition(summaryHub) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summaryHub.compareDocumentPosition(tabsNav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Non-scrolling wrapped groups (zero overflow-x-auto slider)
    const sessionsGroup = screen.getByRole('group', { name: 'Official Sessions' });
    const telemetryGroup = screen.getByRole('group', { name: 'Analysis and Telemetry' });
    expect(sessionsGroup.className).toContain('flex-wrap');
    expect(sessionsGroup.className).not.toContain('overflow-x-auto');
    expect(telemetryGroup.className).toContain('flex-wrap');
    expect(telemetryGroup.className).not.toContain('overflow-x-auto');

    // Speed & Sectors button is fully visible and switches cleanly
    const speedBtn = screen.getByRole('button', { name: 'Speed & Sectors' });
    fireEvent.click(speedBtn);
    expect(screen.getByText('Top Speeds')).toBeInTheDocument();
  });

  it('renders syncing state with schedule winner when stale Upcoming payload contradicts finished schedule', async () => {
    const scheduleWithSaoPaulo = [
      ...SCHEDULE_FIXTURE,
      {
        round: 20,
        name: 'São Paulo Grand Prix',
        location: 'São Paulo',
        country: 'Brazil',
        date: '2026-11-08',
        status: 'Finished',
        winner: 'Lando Norris',
        winner_team: 'McLaren',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => scheduleWithSaoPaulo };
        }
        return {
          ok: true,
          json: async () => ({
            race_info: {
              name: 'São Paulo Grand Prix',
              circuit: 'Autódromo José Carlos Pace',
              location: 'São Paulo',
              country: 'Brazil',
              date: '2026-11-08T17:00:00',
              round: 20,
            },
            status: 'Upcoming',
            _cache_state: 'revalidating',
            available_tabs: [],
            message: 'This race weekend has not started yet.',
          }),
        };
      }),
    );

    renderRaceDetailPage('/race/2026/20');

    await waitFor(() => {
      expect(screen.getByText('Syncing Session Telemetry')).toBeInTheDocument();
    });

    expect(screen.getByText(/Lando Norris/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refresh Telemetry/i })).toBeInTheDocument();
    expect(screen.getByText('R20 · SYNCING')).toBeInTheDocument();
    expect(screen.queryByText('Upcoming Race Weekend')).not.toBeInTheDocument();
  });

  it('renders syncing state when Upcoming payload has a past race date even without schedule winner', async () => {
    const scheduleWithoutWinner = [
      ...SCHEDULE_FIXTURE,
      {
        round: 20,
        name: 'São Paulo Grand Prix',
        location: 'São Paulo',
        country: 'Brazil',
        date: '2020-11-08',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => scheduleWithoutWinner };
        }
        return {
          ok: true,
          json: async () => ({
            race_info: {
              name: 'São Paulo Grand Prix',
              circuit: 'Autódromo José Carlos Pace',
              location: 'São Paulo',
              country: 'Brazil',
              date: '2020-11-08T17:00:00',
              round: 20,
            },
            status: 'Upcoming',
            available_tabs: [],
            message: 'This race weekend has not started yet.',
          }),
        };
      }),
    );

    renderRaceDetailPage('/race/2026/20');

    await waitFor(() => {
      expect(screen.getByText('Syncing Session Telemetry')).toBeInTheDocument();
    });

    expect(screen.queryByText('Upcoming Race Weekend')).not.toBeInTheDocument();
  });

  it('renders emerald status pill for Completed status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => SCHEDULE_FIXTURE };
        }
        return {
          ok: true,
          json: async () => ({
            ...COMPLETED_RACE_FIXTURE,
            status: 'Completed',
            race_info: {
              ...COMPLETED_RACE_FIXTURE.race_info,
              round: 20,
              name: 'São Paulo Grand Prix',
            },
          }),
        };
      }),
    );

    renderRaceDetailPage('/race/2026/20');

    await waitFor(() => {
      expect(screen.getByText('São Paulo Grand Prix')).toBeInTheDocument();
    });

    const badge = screen.getByText('R20 · COMPLETED');
    expect(badge.className).toContain('text-emerald-400');
  });

  it('renders balanced 4-card Race Summary Hub for Dutch GP R12 Sprint with Completed status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/races/2026')) {
          return { ok: true, json: async () => SCHEDULE_FIXTURE };
        }
        return {
          ok: true,
          json: async () => ({
            race_info: {
              name: 'Dutch Grand Prix',
              circuit: 'Circuit Park Zandvoort',
              location: 'Zandvoort',
              country: 'Netherlands',
              date: '2026-08-23T13:00:00',
              round: 12,
            },
            status: 'Completed',
            available_tabs: ['Practice 1', 'Sprint Qualifying', 'Sprint', 'Qualifying', 'Race'],
            race_winner: { full_name: 'Lando Norris', team_name: 'McLaren', time: '2:04:44.859' },
            pole_position: { full_name: 'Lando Norris', team_name: 'McLaren', time: '1:11.163' },
            fastest_lap: { full_name: 'Charles Leclerc', team_name: 'Ferrari', lap_number: 60, lap_time: '1:14.230' },
            results: [
              { position: 1, abbreviation: 'NOR', full_name: 'Lando Norris', team_name: 'McLaren', time: '2:04:44.859', status: 'Finished', points: 25, laps: 72 },
            ],
            sprint_results: [
              { position: 1, abbreviation: 'RUS', full_name: 'George Russell', team_name: 'Mercedes', time: '30:25.318', status: 'Finished', points: 8, laps: 24 },
            ],
            weather_info: [],
          }),
        };
      }),
    );

    renderRaceDetailPage('/race/2026/12');

    await waitFor(() => {
      expect(screen.getByText('Dutch Grand Prix')).toBeInTheDocument();
    });

    expect(screen.getByText('R12 · COMPLETED').className).toContain('text-emerald-400');
    const summaryHub = screen.getByTestId('race-summary-hub');
    const grid = summaryHub.querySelector('.grid') as HTMLElement;
    expect(grid.className).toContain('xl:grid-cols-4');
    expect(within(summaryHub).getByText('Race Winner')).toBeInTheDocument();
    expect(within(summaryHub).getByText('Pole Position')).toBeInTheDocument();
    expect(within(summaryHub).getByText('Fastest Lap')).toBeInTheDocument();
    expect(within(summaryHub).getByText('Sprint Winner')).toBeInTheDocument();
    expect(within(summaryHub).getByText('George Russell')).toBeInTheDocument();
    expect(within(summaryHub).getByText('30:25.318')).toBeInTheDocument();
  });
});
