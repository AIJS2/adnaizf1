import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getDriverColor, getTeamColor } from '../data/teamData';
import { normalizeIsoUtc, parseRaceDate } from './data';
import { countdownTarget } from './nextRace';
import OverlayLivePage from '../pages/OverlayLivePage';
import RaceDetailPage from '../pages/RaceDetailPage';
import GhostRacePage from '../pages/GhostRacePage';
import type ChampionshipWormType from '../components/ChampionshipWorm';

const MockWormCanvas = ({
  chartData,
  lines,
}: {
  chartData: Array<Record<string, unknown>>;
  lines: Array<{ key: string; name: string }>;
}) => (
  <div
    data-testid="worm-canvas-mock"
    data-points={JSON.stringify(chartData)}
    data-lines={JSON.stringify(lines)}
  />
);

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public url: string) {
    MockWebSocket.instances.push(this);
  }

  close() {}
  send() {}
  emitOpen() {
    this.onopen?.();
  }
  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

function withQuery(ui: React.ReactElement, initialEntry = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Graphify audit bugfixes', () => {
  const origFetch = globalThis.fetch;
  const origWs = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.WebSocket = origWs;
    vi.unstubAllGlobals();
  });

  it('resolves team & driver colors accurately without substring collisions', () => {
    expect(getTeamColor('Haas Ferrari')).toBe('#B6BABD');
    expect(getTeamColor('Turbo Team')).toBe('#888888');
    expect(getTeamColor('RB')).toBe('#6692FF');
    expect(getDriverColor('CAM')).toBe('#B6BABD');
  });

  it('normalizes naive ISO timestamps to UTC consistently across helpers', () => {
    expect(normalizeIsoUtc('2026-11-22T04:00:00')).toBe('2026-11-22T04:00:00Z');
    expect(normalizeIsoUtc('2026-11-22T04:00:00+02:00')).toBe('2026-11-22T04:00:00+02:00');
    expect(parseRaceDate('2026-11-22T04:00:00')?.toISOString()).toBe('2026-11-22T04:00:00.000Z');
    expect(countdownTarget('2026-11-22T04:00:00')).toBe('2026-11-22T04:00:00Z');
  });

  it('renders Q-part label, OUT LAP, KO badge, and cutoff divider on OverlayLivePage', async () => {
    // @ts-expect-error mock WebSocket
    globalThis.WebSocket = MockWebSocket;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ year: 2026, race_analytics: [], next_race_event: null }),
    })) as unknown as typeof fetch;

    withQuery(<OverlayLivePage />, '/overlay/live');
    await waitFor(() => {
      expect(MockWebSocket.instances.length).toBeGreaterThan(0);
    });

    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.emitOpen();
      ws.emitMessage({
        type: 'TimingData',
        is_live_session: true,
        session_state: 'live',
        session_title: 'Las Vegas Grand Prix - Qualifying',
        qualifying_part: 2,
        track_status: 'GREEN',
        weather: { air: '15°C', track: '19°C', humidity: '40%', rain: 'DRY' },
        messages: [],
        lines: [
          {
            position: 10,
            driver: 'RUS',
            team: 'Mercedes',
            status: 'PIT OUT',
            cutoff: true,
            gap: '1:34.500',
            interval: '',
            pits: 1,
            tyre: 'S',
            tyre_age: 1,
          },
          {
            position: 11,
            driver: 'LAW',
            team: 'Racing Bulls',
            status: '',
            knocked_out: true,
            gap: '1:34.700',
            interval: '+0.200',
            pits: 2,
            tyre: 'S',
            tyre_age: 2,
          },
        ],
      });
    });

    expect(screen.getAllByText('Q2').length).toBeGreaterThan(0);
    expect(screen.getByText('OUT LAP')).toBeInTheDocument();
    expect(screen.getByText('KO')).toBeInTheDocument();
    const rusRow = screen.getByText('RUS').closest('div.grid');
    expect(rusRow?.className).toContain('border-b-red-500/80');
  });

  let ChampionshipWorm: typeof ChampionshipWormType;

  beforeAll(async () => {
    vi.resetModules();
    vi.doMock('../components/ChampionshipWormCanvas', () => ({
      default: MockWormCanvas,
    }));
    ChampionshipWorm = (await import('../components/ChampionshipWorm')).default;
  });

  afterAll(() => {
    vi.doUnmock('../components/ChampionshipWormCanvas');
    vi.resetModules();
  });

  it('filters out Qualifying rows and resolves team aliases in ChampionshipWorm', async () => {
    render(
      <ChampionshipWorm
        drivers={[{ driverId: 'ver', number: 3, code: 'VER', firstName: 'Max', lastName: 'Verstappen', name: 'Max Verstappen', abbreviation: 'VER', team: 'Red Bull', teamColor: '#3671C6' }]}
        teams={[{ id: 'red_bull', name: 'Red Bull' }]}
        sessionResults={[
          { RoundNumber: 1, FullName: 'Max Verstappen', Abbreviation: 'VER', TeamName: 'Red Bull Racing', Points: 25, SessionType: 'R' },
          { RoundNumber: 2, FullName: 'Max Verstappen', Abbreviation: 'VER', TeamName: 'Red Bull Racing', Points: 0, SessionType: 'Q' },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('worm-canvas-mock')).toBeInTheDocument();
    });

    const driverCanvas = screen.getByTestId('worm-canvas-mock');
    const driverPoints = JSON.parse(driverCanvas.getAttribute('data-points') || '[]');
    // Only Round 1 ('R') should be present; Round 2 ('Q') must be excluded
    expect(driverPoints).toHaveLength(1);
    expect(driverPoints[0].round).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /Constructors/i }));
    await waitFor(() => {
      const updated = JSON.parse(screen.getByTestId('worm-canvas-mock').getAttribute('data-points') || '[]');
      expect(updated[0]['Red Bull']).toBe(25);
    });
  });

  it('preserves user-selected tab across background refetches and formats date on RaceDetailPage', async () => {
    let callCount = 0;
    const makePayload = () => ({
      race_info: {
        name: 'Las Vegas Grand Prix',
        circuit: 'Las Vegas Strip Circuit',
        location: 'Las Vegas',
        country: 'United States',
        date: '2026-11-22T04:00:00Z',
        round: 21,
      },
      status: 'Ongoing',
      available_tabs: ['Practice 1', 'Qualifying', 'Race'],
      results: [{ position: 1, abbreviation: 'RUS', full_name: 'George Russell', team_name: 'Mercedes', status: 'Finished', points: 25, laps: 50, time: '1:25:00.000' }],
      qualifying_results: [{ position: 1, abbreviation: 'ANT', full_name: 'Kimi Antonelli', team_name: 'Mercedes', q1: '1:34.684', q2: '1:35.086', q3: '1:33.893', time: '1:33.893', laps: 20 }],
      practice1_results: [{ position: 1, full_name: 'Max Verstappen', team_name: 'Red Bull Racing', time: '1:35.100', laps: 15 }],
      weather_info: [],
      _poll: callCount,
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/races/')) {
        return { ok: true, json: async () => [{ round: 21, name: 'Las Vegas Grand Prix', date: '2026-11-22' }] };
      }
      callCount += 1;
      return { ok: true, json: async () => makePayload() };
    }) as unknown as typeof fetch;

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/race/2026/21']}>
          <Routes>
            <Route path="/race/:year/:round" element={<RaceDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Las Vegas Grand Prix')).toBeInTheDocument();
    });
    // Raw ISO timestamp must not leak directly into the header
    expect(screen.queryByText('2026-11-22T04:00:00Z')).not.toBeInTheDocument();

    // Switch to Practice 1 tab and trigger background refetch
    fireEvent.click(screen.getByRole('button', { name: 'Practice 1' }));
    await waitFor(() => {
      expect(screen.getByText('1:35.100')).toBeInTheDocument();
    });

    await act(async () => {
      await client.invalidateQueries({ queryKey: ['raceDetail', '2026', '21'] });
    });

    await waitFor(() => {
      expect(callCount).toBeGreaterThanOrEqual(2);
    });
    // Practice 1 tab must still be active after refetch
    expect(screen.getByText('1:35.100')).toBeInTheDocument();
  });

  it('unwraps {races} envelope, picks latest Finished round, and separates teammate colors on GhostRacePage', async () => {
    const year = new Date().getFullYear();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(`/api/races/${year}`)) {
        return {
          ok: true,
          json: async () => ({
            races: [
              { round: 19, name: 'Mexican GP', status: 'Finished', date: `${year}-10-25` },
              { round: 20, name: 'Brazilian GP', status: 'Finished', date: `${year}-11-08` },
              { round: 21, name: 'Las Vegas GP', status: 'Ongoing', date: `${year}-11-22` },
            ],
          }),
        };
      }
      return { ok: true, json: async () => [] };
    }) as unknown as typeof fetch;

    withQuery(<GhostRacePage />, '/ghost-race');

    await waitFor(() => {
      const select = screen.getByLabelText('Circuit / Grand Prix') as HTMLSelectElement;
      expect(select.value).toBe('20');
    });

    // Teammate preset: LEC vs HAM must render distinct SVG dot colors in DOM
    fireEvent.click(screen.getByRole('button', { name: /LEC vs HAM/i }));
    await waitFor(() => {
      const lecText = screen
        .getAllByText('LEC')
        .find((el) => el.tagName.toLowerCase() === 'text');
      const hamText = screen
        .getAllByText('HAM')
        .find((el) => el.tagName.toLowerCase() === 'text');
      expect(lecText).toBeTruthy();
      expect(hamText).toBeTruthy();
      const lecFill = lecText?.closest('g')?.querySelector('circle')?.getAttribute('fill');
      const hamFill = hamText?.closest('g')?.querySelector('circle')?.getAttribute('fill');
      expect(lecFill).toBeTruthy();
      expect(hamFill).toBeTruthy();
      expect(hamFill).not.toBe(lecFill);
    });
  });
});
