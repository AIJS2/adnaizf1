import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import LiveTimingPage from './pages/LiveTimingPage';

const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const MOCK_DASHBOARD = {
  year: 2026,
  status: 'active',
  race_analytics: [
    {
      round: 1,
      name: 'Bahrain Grand Prix',
      date: futureDate,
      winner: null,
      top_drivers: [],
    },
  ],
  next_race_event: {
    name: 'Bahrain Grand Prix - Race',
    date: futureDate,
    round: 1,
  },
};

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public url: string) {
    MockWebSocket.instances.push(this);
  }

  close() { }
  send() { }

  emitOpen() {
    this.onopen?.();
  }

  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

function renderLiveTiming(entry = '/live-timing') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <LiveTimingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LiveTimingPage empty state & countdown integration', () => {
  const origFetch = globalThis.fetch;
  const origWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    // @ts-expect-error mock websocket
    globalThis.WebSocket = MockWebSocket;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => MOCK_DASHBOARD,
      text: async () => JSON.stringify(MOCK_DASHBOARD),
    })) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.WebSocket = origWebSocket;
  });

  it('renders "No Live Session Data" and the integrated HeroCountdown centerpiece when there is no live data', async () => {
    renderLiveTiming();

    expect(screen.getByText(/No Live Session Data/i)).toBeInTheDocument();
    expect(screen.getByText(/Timing appears here only while an F1 session is running/i)).toBeInTheDocument();

    await waitFor(() => {
      // The next-round name appears in the countdown and in the track-map
      // preview overlay, so more than one matching node is expected.
      expect(screen.getAllByText(/Bahrain Grand Prix/i).length).toBeGreaterThan(0);
    });

    expect(screen.getByText(/LIGHTS OUT COUNTDOWN/i)).toBeInTheDocument();
  });

  it('shows the paywall message when the backend reports unavailable_subscription', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'unavailable_subscription',
        is_live_session: false,
        lines: [],
        trackStatus: 'GREEN',
        weather: { air: '--', track: '--', humidity: '--', rain: '--' },
        messages: [],
        radio: [],
        reason: 'auth',
      });
    });

    // The timing table and the team-radio panel both show the heading.
    expect(
      screen.getAllByRole('heading', { name: /LIVE TIMING UNAVAILABLE/i }).length,
    ).toBeGreaterThanOrEqual(2);
    // The timing table and the team-radio panel share the same explanation.
    expect(
      screen.getAllByText(/Real-time timing requires a paid data feed/i).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText(/never simulates telemetry/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Live race control is unavailable/i),
    ).toBeInTheDocument();
  });

  it('renders the finished-session badge, session title, chequered flag and real circuit map', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'finished',
        session_title: 'United States Grand Prix - Race',
        circuit: {
          key: 'austin',
          name: 'Circuit of the Americas',
          location: 'Austin',
          country: 'USA',
          viewBox: '0 0 500 500',
          path: 'M 10 10 L 100 10 L 100 100 Z',
        },
        lap: 56,
        total_laps: 56,
        lines: [
          {
            position: 1,
            driver: 'VER',
            team: 'Red Bull Racing',
            status: 'TRACK',
            gap: 'LEADER',
            interval: '-',
            lastLap: '1:38.000',
            lap_color: 'yellow',
            sector1: '-',
            s1_color: 'yellow',
            sector2: '-',
            s2_color: 'yellow',
            sector3: '-',
            s3_color: 'yellow',
            pits: 0,
            tyre: 'M',
            tyre_age: 5,
            progress: 0,
            gap_seconds: 0,
          },
          {
            position: 2,
            driver: 'NOR',
            team: 'McLaren',
            status: 'TRACK',
            gap: '+12.345',
            interval: '+12.345',
            lastLap: '1:38.500',
            lap_color: 'yellow',
            sector1: '-',
            s1_color: 'yellow',
            sector2: '-',
            s2_color: 'yellow',
            sector3: '-',
            s3_color: 'yellow',
            pits: 0,
            tyre: 'H',
            tyre_age: 8,
            progress: 0.126,
            gap_seconds: 12.345,
          },
        ],
        trackStatus: 'GREEN',
        weather: { air: '25°C', track: '30°C', humidity: '40%', rain: '0%' },
        messages: [],
        radio: [],
      });
    });

    expect(
      screen.getByText('SESSION FINISHED · FINAL CLASSIFICATION'),
    ).toBeInTheDocument();
    expect(screen.getByText('United States Grand Prix • Race')).toBeInTheDocument();
    expect(
      screen.getByText('CHEQUERED FLAG (SESSION ENDED)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/CIRCUIT OF THE AMERICAS · TRACK MAP/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId('circuit-track-map')).toBeInTheDocument();
    expect(screen.queryByText(/TRACK MAP SIMULATION/i)).not.toBeInTheDocument();
  });

  it('shows the last completed session and archive/simulator links when no session is active', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'no_session',
        session_state: 'no_session',
        is_live_session: false,
        last_session: {
          session_title: 'Singapore Grand Prix - Race',
          circuit: {
            key: 'marina-bay',
            name: 'Marina Bay Street Circuit',
            location: 'Marina Bay',
            country: 'Singapore',
            viewBox: '0 0 500 500',
            path: 'M 0 0 L 10 10',
          },
          lap: 62,
          total_laps: 62,
          leader: 'VER',
        },
        lines: [],
        trackStatus: 'GREEN',
        weather: { air: '--', track: '--', humidity: '--', rain: '--' },
        messages: [],
        radio: [],
      });
    });

    expect(screen.getByText('Last Completed Session')).toBeInTheDocument();
    expect(screen.getByText('Singapore Grand Prix - Race')).toBeInTheDocument();
    expect(screen.getByText('NO SESSION')).toBeInTheDocument();
    expect(screen.queryByText('GREEN')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /View Race Archive/i }),
    ).toHaveAttribute('href', '/races');
    expect(
      screen.getByRole('link', { name: /Open Simulator/i }),
    ).toHaveAttribute('href', '/simulator');
  });

  it('renders previous race telemetry when clicking Previous Race and switches back to Live', () => {
    renderLiveTiming();

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        session_title: 'Australian Grand Prix - Free Practice 1',
        session_state: 'no_session',
        status: 'live',
        is_live_session: false,
        circuit: null,
        lap: null,
        total_laps: null,
        last_session: {
          session_title: 'United States Grand Prix - Race',
          session_state: 'finished',
          circuit: {
            key: 'cota',
            name: 'Circuit of the Americas',
            location: 'Austin',
            country: 'USA',
            viewBox: '0 0 500 500',
            path: 'M 10 10 L 50 50',
          },
          lap: 56,
          total_laps: 56,
          leader: 'ANT',
          leader_team: 'Mercedes',
          lines: [
            {
              position: 1,
              driver: 'ANT',
              driver_name: 'Kimi Antonelli',
              team: 'Mercedes',
              interval: 'LEADER',
              gap: 'LEADER',
              best_lap: '1:37.234',
              last_lap: '1:38.100',
              s1: '25.100',
              s2: '38.200',
              s3: '33.934',
              s1_color: 'purple',
              s2_color: 'green',
              s3_color: 'yellow',
              tyre_compound: 'HARD',
              tyre_age: 18,
              pits: 1,
            },
            {
              position: 2,
              driver: 'VER',
              driver_name: 'Max Verstappen',
              team: 'Red Bull Racing',
              interval: '+1.450',
              gap: '+1.450',
              best_lap: '1:37.500',
              last_lap: '1:38.300',
              s1: '25.300',
              s2: '38.100',
              s3: '34.100',
              s1_color: 'green',
              s2_color: 'purple',
              s3_color: 'yellow',
              tyre_compound: 'HARD',
              tyre_age: 19,
              pits: 1,
            },
          ],
          trackStatus: 'FINISH',
          weather: { air: '22.9°C', track: '37.8°C', humidity: '31%', rain: '0%' },
          messages: [{ time: '16:45', msg: 'CHEQUERED FLAG', type: 'flag' }],
          radio: [],
        },
        lines: [],
        trackStatus: 'NO SESSION',
        weather: { air: '--', track: '--', humidity: '--', rain: '--' },
        messages: [],
        radio: [],
      });
    });

    // In live mode without active session, empty state is visible
    expect(screen.getByText('No Live Session Data')).toBeInTheDocument();
    expect(screen.queryByText('Kimi Antonelli')).not.toBeInTheDocument();

    // Click the "Previous" toggle button
    const prevButtons = screen.getAllByRole('button', { name: /Previous/i });
    expect(prevButtons.length).toBeGreaterThan(0);
    act(() => {
      fireEvent.click(prevButtons[0]);
    });

    // Classification table, tyre strategy, driver rows, weather and status are now rendered
    expect(screen.getAllByText('ANT').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('VER').length).toBeGreaterThanOrEqual(2);

    // The timing table must grow with the field instead of trapping drivers in
    // a nested vertical scroller; only horizontal overflow is allowed.
    const timingScroll = screen.getByTestId('timing-table-scroll');
    expect(timingScroll.className).toContain('overflow-x-auto');
    expect(timingScroll.className).not.toContain('max-h');
    expect(timingScroll.className).not.toContain('overflow-y');

    expect(screen.getByText('22.9°C')).toBeInTheDocument();
    expect(screen.getByText('37.8°C')).toBeInTheDocument();
    expect(screen.getAllByText(/CHEQUERED FLAG/i).length).toBeGreaterThanOrEqual(2);

    // Click "Live Race" toggle button to switch back
    const liveButtons = screen.getAllByRole('button', { name: /Live Race/i });
    act(() => {
      fireEvent.click(liveButtons[0]);
    });

    // Returns to live empty state
    expect(screen.getByText('No Live Session Data')).toBeInTheDocument();
    expect(screen.queryByText('ANT')).not.toBeInTheDocument();
  });

  it('activates and controls Live Simulation Mode properly', () => {
    renderLiveTiming();

    // Verify simulation toggle button exists
    const simButton = screen.getByTestId('toggle-simulation');
    expect(simButton).toBeInTheDocument();

    // Toggle simulation mode
    act(() => {
      fireEvent.click(simButton);
    });

    // Check header badge and simulation engine bar
    expect(screen.getByText(/PIT WALL LIVE SIMULATOR/i)).toBeInTheDocument();
    expect(screen.getByText(/LIVE SIMULATION ENGINE/i)).toBeInTheDocument();

    // Verify drivers grid is populated in simulation mode
    expect(screen.getAllByText('VER').length).toBeGreaterThan(0);
    expect(screen.getAllByText('NOR').length).toBeGreaterThan(0);

    // Verify control buttons: Pause, SC, Rain, Speed
    const pauseBtn = screen.getByRole('button', { name: /Pause/i });
    expect(pauseBtn).toBeInTheDocument();

    const scBtn = screen.getByRole('button', { name: /SC OFF/i });
    expect(scBtn).toBeInTheDocument();

    // Toggle SC
    act(() => {
      fireEvent.click(scBtn);
    });
    expect(screen.getByRole('button', { name: /SC ON/i })).toBeInTheDocument();

    // Toggle Rain
    const rainBtn = screen.getByRole('button', { name: /Rain OFF/i });
    act(() => {
      fireEvent.click(rainBtn);
    });
    expect(screen.getByRole('button', { name: /Rain ON/i })).toBeInTheDocument();
  });

  it('activates simulation mode immediately when URL query has ?sim=1', () => {
    renderLiveTiming('/live-timing?sim=1');
    expect(screen.getByText(/PIT WALL LIVE SIMULATOR/i)).toBeInTheDocument();
    expect(screen.getByText(/LIVE SIMULATION ENGINE/i)).toBeInTheDocument();
  });

  it('renders full official F1 live parity: session clock, wind/pressure weather, best lap, speed trap, mini-sectors, and real stint history', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_title: 'São Paulo Grand Prix - Race',
        lap: 24,
        total_laps: 71,
        clock: {
          utc: new Date().toISOString(),
          remaining: '01:12:45',
          extrapolating: false,
        },
        lines: [
          {
            position: 1,
            driver: 'NOR',
            full_name: 'Lando NORRIS',
            racing_number: '1',
            team: 'McLaren',
            team_color: '#F47600',
            grid_pos: 3,
            pos_change: 2,
            status: 'TRACK',
            gap: 'LEADER',
            interval: '-',
            best_lap: '1:12.104',
            best_lap_color: 'purple',
            lastLap: '1:12.104',
            lap_color: 'purple',
            speed_trap: 328,
            sector1: '18.412',
            s1_color: 'purple',
            s1_segments: ['purple', 'green'],
            sector2: '35.190',
            s2_color: 'green',
            s2_segments: ['green', 'yellow'],
            sector3: '18.502',
            s3_color: 'yellow',
            s3_segments: ['yellow'],
            pits: 1,
            tyre: 'S',
            tyre_compound: 'SOFT',
            tyre_age: 8,
            tyre_new: true,
            stints: [
              { tyre: 'I', compound: 'INTERMEDIATE', laps: 16, new: true },
              { tyre: 'S', compound: 'SOFT', laps: 8, new: true },
            ],
          },
        ],
        trackStatus: 'GREEN',
        weather: {
          air: '15.6°C',
          track: '22.2°C',
          humidity: '90.1%',
          rain: 'DRY',
          rainfall: false,
          wind_speed: '3.0 m/s',
          wind_kph: '10.8 km/h',
          wind_direction: '181° S',
          pressure: '930.0 hPa',
        },
        messages: [
          { time: '2026-11-08T18:10:00Z', msg: 'DRS ENABLED', type: 'system' },
        ],
        radio: [],
      });
    });

    expect(screen.getByText('01:12:45')).toBeInTheDocument();
    expect(screen.getByText('15.6°C')).toBeInTheDocument();
    expect(screen.getByText('22.2°C')).toBeInTheDocument();
    expect(screen.getByText('90.1%')).toBeInTheDocument();
    expect(screen.getByText('DRY')).toBeInTheDocument();
    expect(screen.getByText(/3\.0 m\/s/i)).toBeInTheDocument();
    expect(screen.getByText(/181° S/i)).toBeInTheDocument();
    expect(screen.getByText('930.0 hPa')).toBeInTheDocument();
    expect(screen.getByText('328')).toBeInTheDocument();
    expect(screen.getAllByText('1:12.104').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('NEW').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('stint-history-NOR')).toBeInTheDocument();
    expect(screen.getAllByTestId('mini-sector-bar').length).toBeGreaterThanOrEqual(2);
  });

  it('supports timing tower search, quick filters, Focus density toggle, and Live World Championship Impact', async () => {
    const mockChamp = {
      drivers: [
        { id: 'kimi_antonelli', name: 'Andrea Kimi Antonelli', abbreviation: 'ANT', team: 'Mercedes', points: 300, wins: 7 },
        { id: 'lando_norris', name: 'Lando Norris', abbreviation: 'NOR', team: 'McLaren', points: 290, wins: 4 },
        { id: 'max_verstappen', name: 'Max Verstappen', abbreviation: 'VER', team: 'Red Bull Racing', points: 280, wins: 3 },
      ],
      teams: [
        { id: 'mercedes', name: 'Mercedes', points: 500, wins: 9 },
        { id: 'mclaren', name: 'McLaren', points: 480, wins: 6 },
      ],
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes('/api/championship/') ? mockChamp : MOCK_DASHBOARD;
      return {
        ok: true,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    renderLiveTiming('/live-timing?sim=1');

    // Live World Championship Impact panel is visible in simulation mode with WDC/WCC toggle
    await waitFor(() => {
      expect(screen.getByTestId('live-championship-impact')).toBeInTheDocument();
      expect(screen.getByText('Championship Live Impact')).toBeInTheDocument();
    });

    const impactPanel = screen.getByTestId('live-championship-impact');
    expect(impactPanel).toHaveTextContent(/Lando Norris/i);
    expect(impactPanel).toHaveTextContent(/\+25/);

    // Switch impact view to WCC
    const wccButton = screen.getByRole('button', { name: /^WCC$/i });
    fireEvent.click(wccButton);
    expect(impactPanel).toHaveTextContent(/Mercedes/i);
    expect(impactPanel).toHaveTextContent(/McLaren/i);

    // Search filters timing table to Ferrari / Leclerc
    const searchInput = screen.getByRole('searchbox', { name: /Filter drivers or teams/i });
    fireEvent.change(searchInput, { target: { value: 'LEC' } });
    expect(screen.getByText(/1 \/ 22 cars shown/i)).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: '' } });

    // Top 10 quick filter narrows to 10 cars
    fireEvent.click(screen.getByRole('button', { name: /^Top 10$/i }));
    expect(screen.getByText(/10 \/ 22 cars shown/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^All \(22\)$/i }));

    // Focus density hides S1/S2/S3 & ST columns; Full Sectors restores them
    expect(screen.getByRole('columnheader', { name: /^S1$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Focus$/i }));
    expect(screen.queryByRole('columnheader', { name: /^S1$/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Full Sectors$/i }));
    expect(screen.getByRole('columnheader', { name: /^S1$/i })).toBeInTheDocument();
  });

  it('renders OT Overtake Mode badge instead of DRS when interval is under 1.0s', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_title: 'Australian Grand Prix - Race',
        lap: 12,
        total_laps: 58,
        lines: [
          {
            position: 1,
            driver: 'ANT',
            team: 'Mercedes',
            status: 'TRACK',
            gap: 'LEADER',
            interval: '-',
            lastLap: '1:21.100',
            pits: 0,
            tyre: 'M',
            tyre_age: 12,
          },
          {
            position: 2,
            driver: 'VER',
            team: 'Red Bull Racing',
            status: 'TRACK',
            gap: '+0.640',
            interval: '+0.640',
            lastLap: '1:20.950',
            pits: 0,
            tyre: 'M',
            tyre_age: 12,
          },
        ],
        trackStatus: 'GREEN',
        weather: { air: '21°C', track: '29°C', humidity: '50%', rain: 'DRY' },
        messages: [],
        radio: [],
      });
    });

    const otBadge = screen.getByTitle('Within 1.0s Overtake Mode Window');
    expect(otBadge).toHaveTextContent('OT');
    expect(screen.queryByText(/^DRS$/)).not.toBeInTheDocument();
  });

  it('supports Title Pulse KPI, collapsible Track & Weather deck, and contender click-to-focus', async () => {
    const mockChamp = {
      drivers: [
        { id: 'kimi_antonelli', name: 'Andrea Kimi Antonelli', abbreviation: 'ANT', team: 'Mercedes', points: 300, wins: 7 },
        { id: 'lando_norris', name: 'Lando Norris', abbreviation: 'NOR', team: 'McLaren', points: 290, wins: 4 },
      ],
      teams: [
        { id: 'mercedes', name: 'Mercedes', points: 500, wins: 9 },
        { id: 'mclaren', name: 'McLaren', points: 480, wins: 6 },
      ],
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes('/api/championship/') ? mockChamp : MOCK_DASHBOARD;
      return {
        ok: true,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    renderLiveTiming('/live-timing?sim=1');

    // Title Pulse KPI replaces redundant Track Surface card in Deck 1
    await waitFor(() => {
      expect(screen.getByTestId('live-title-pulse')).toBeInTheDocument();
    });
    expect(screen.getByTestId('live-title-pulse')).toHaveTextContent(/Title Pulse/i);

    // Collapsible Track & Weather deck toggle hides and restores Deck 2
    const trackToggle = screen.getByTestId('toggle-track-deck');
    expect(trackToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Weather & Surface/i)).toBeInTheDocument();
    fireEvent.click(trackToggle);
    expect(trackToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Weather & Surface/i)).not.toBeInTheDocument();
    fireEvent.click(trackToggle);
    expect(screen.getByText(/Weather & Surface/i)).toBeInTheDocument();

    // Clicking a contender focuses Timing Tower to that car and Clear focus restores grid
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Andrea Kimi Antonelli/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Andrea Kimi Antonelli/i }));
    expect(screen.getByText(/1 \/ 22 cars shown/i)).toBeInTheDocument();

    const clearFocusBtn = screen.getByRole('button', { name: /Clear focus \(ANT\)/i });
    fireEvent.click(clearFocusBtn);
    expect(screen.getByText(/22 \/ 22 cars shown/i)).toBeInTheDocument();
  });

  it('displays qualifying break status and pauses live track motion between Q1 and Q2', () => {
    renderLiveTiming();
    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_status: 'Finished',
        session_title: 'Abu Dhabi Grand Prix - Qualifying',
        qualifying_part: 1,
        clock: {
          utc: '2026-12-05T14:20:00Z',
          remaining: '00:00:00',
          extrapolating: false,
        },
        circuit: {
          key: 'yas-marina',
          name: 'Yas Marina Circuit',
          location: 'Abu Dhabi',
          country: 'UAE',
          viewBox: '0 0 500 500',
          path: 'M 10 10 L 100 10 L 100 100 Z',
        },
        lines: [
          {
            position: 1,
            driver: 'HAD',
            team: 'Red Bull Racing',
            status: 'PIT',
            gap: 'LEADER',
            interval: '-',
            best_lap: '1:23.100',
            lastLap: '1:23.100',
            pits: 1,
            tyre: 'S',
            tyre_age: 3,
            progress: 0.99,
          },
          {
            position: 16,
            driver: 'BOR',
            team: 'Audi',
            status: 'KO',
            knocked_out: true,
            gap: '+0.932',
            interval: '+0.120',
            best_lap: '1:24.032',
            lastLap: '1:24.032',
            pits: 2,
            tyre: 'S',
            tyre_age: 6,
            progress: 0,
          },
        ],
        trackStatus: 'GREEN',
        weather: { air: '25°C', track: '28°C', humidity: '68%', rain: 'DRY' },
        messages: [{ time: '2026-12-05T14:21:00', msg: 'Q2 WILL START AT 18:27', type: 'system' }],
        radio: [],
      });
    });

    expect(screen.getAllByText('Q1 → Q2 BREAK').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('pitwall-track-status-banner')).toHaveTextContent(
      'Q2 WILL START AT 18:27',
    );
    expect(screen.queryByText('LIVE SIGNAL DETECTED')).not.toBeInTheDocument();
    expect(screen.queryByTestId('driver-marker-HAD')).not.toBeInTheDocument();
    expect(screen.queryByTestId('driver-marker-BOR')).not.toBeInTheDocument();
  });
});
