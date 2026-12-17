import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OverlayLivePage from './pages/OverlayLivePage';

const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const MOCK_DASHBOARD = {
  year: 2026,
  status: 'active',
  race_analytics: [
    {
      round: 19,
      name: 'Mexico City Grand Prix',
      date: futureDate,
      winner: null,
      top_drivers: [],
    },
  ],
  next_race_event: {
    name: 'Mexico City Grand Prix - Race',
    date: futureDate,
    round: 19,
  },
};

const BASE_CIRCUIT = {
  key: 'mexico',
  name: 'Autódromo Hermanos Rodríguez',
  location: 'Mexico City',
  country: 'Mexico',
  viewBox: '0 0 500 500',
  path: 'M 10 10 L 100 10 L 100 100 L 10 100 Z',
};

const BASE_LINES = [
  {
    position: 1,
    driver: 'VER',
    team: 'Red Bull Racing',
    status: 'TRACK',
    gap: 'LEADER',
    interval: '-',
    lastLap: '1:21.000',
    lap_color: 'green',
    sector1: '-',
    s1_color: 'green',
    sector2: '-',
    s2_color: 'green',
    sector3: '-',
    s3_color: 'green',
    pits: 0,
    tyre: 'M',
    tyre_age: 6,
    progress: 0,
    gap_seconds: 0,
  },
  {
    position: 2,
    driver: 'NOR',
    team: 'McLaren',
    status: 'TRACK',
    gap: '+2.500',
    interval: '+2.500',
    lastLap: '1:21.400',
    lap_color: 'yellow',
    sector1: '-',
    s1_color: 'yellow',
    sector2: '-',
    s2_color: 'yellow',
    sector3: '-',
    s3_color: 'yellow',
    pits: 0,
    tyre: 'H',
    tyre_age: 11,
    progress: 0.18,
    gap_seconds: 2.5,
  },
];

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

function renderOverlay(entry = '/overlay/live') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <OverlayLivePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('OverlayLivePage (Lean V2 Broadcast)', () => {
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

  it('renders an honest zero-bloat standby state with next-round circuit outline and no fake weather/clock/RC chrome', async () => {
    renderOverlay();

    expect(screen.getByText(/Awaiting live session/i)).toBeInTheDocument();
    expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('NO LIVE SESSION');
    expect(screen.queryByTestId('overlay-lap-pill')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-weather-pod')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-clock-readout')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-rc-badge')).not.toBeInTheDocument();
    expect(screen.queryByText(/Monitoring race control channels/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-demo-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('toggle-overlay-sat')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('circuit-track-map')).toBeInTheDocument();
    });
    expect(screen.getByText(/Next round · Mexico City Grand Prix/i)).toBeInTheDocument();
    expect(screen.queryByTestId('overlay-flag-alert-banner')).not.toBeInTheDocument();
  });

  it('renders live timing rows, unified weather strip, and Race Control footer cleanly under GREEN', async () => {
    renderOverlay();

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_title: 'Mexico City Grand Prix - Race',
        circuit: BASE_CIRCUIT,
        lap: 12,
        total_laps: 57,
        trackStatus: 'GREEN',
        weather: { air: '24°C', track: '41°C', humidity: '38%', rain: 'DRY' },
        messages: [{ time: '20:15', msg: 'DRS ENABLED' }],
        lines: BASE_LINES,
      });
    });

    expect(screen.getByText('VER')).toBeInTheDocument();
    expect(screen.getByText('NOR')).toBeInTheDocument();
    expect(screen.getByText('LEADER')).toBeInTheDocument();
    expect(screen.getByText('+2.500')).toBeInTheDocument();
    expect(screen.getByTestId('overlay-lap-pill')).toHaveTextContent('LAP 12 / 57');
    expect(screen.getByTestId('overlay-weather-pod')).toHaveTextContent(/Air24°CTrack41°CDRY/i);
    expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('GREEN');
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('GREEN');
    expect(screen.getByText('DRS ENABLED')).toBeInTheDocument();
    expect(screen.getAllByText(/Autódromo Hermanos Rodríguez/i).length).toBeGreaterThan(0);
    expect(screen.getByTestId('circuit-track-map')).toBeInTheDocument();
    expect(screen.queryByTestId('overlay-flag-alert-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-tower-flag-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('toggle-overlay-sat')).not.toBeInTheDocument();
  });

  it('renders only the lean 5-control browser setup bar in ?preview=1 with zero demo or manual flag debug buttons', async () => {
    renderOverlay('/overlay/live?preview=1&flag=vsc&turns=1');

    expect(screen.getByTestId('overlay-preview-controls')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Live Timing/i })).toHaveAttribute(
      'href',
      '/live',
    );
    expect(screen.getByTestId('overlay-layout-preset-bar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy OBS URL/i })).toBeInTheDocument();

    // Zero demo controls, zero manual flag debug buttons, zero in-broadcast buttons, zero ?flag= override
    expect(screen.queryByTestId('preview-feed-demo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('preview-demo-play-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-demo-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-preview-flag-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-flag-alert-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('toggle-overlay-sat')).not.toBeInTheDocument();
    expect(screen.queryByTestId('toggle-overlay-turns')).not.toBeInTheDocument();
    expect(screen.queryByTestId('circuit-corner-markers')).not.toBeInTheDocument();
    expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('NO LIVE SESSION');

    await waitFor(() => {
      expect(screen.getByTestId('circuit-track-map')).toBeInTheDocument();
    });
  });

  it('renders automatic YELLOW FLAG, DOUBLE YELLOW, VSC, VSC ENDING, SAFETY CAR, and RED FLAG graphics from live telemetry', async () => {
    renderOverlay();

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    const emitFlag = (
      trackStatus: string,
      msg: string,
      extra: Record<string, unknown> = {},
    ) => {
      act(() => {
        socket.emitMessage({
          type: 'TimingData',
          status: 'live',
          is_live_session: true,
          session_state: 'live',
          session_title: 'Mexico City Grand Prix - Race',
          circuit: BASE_CIRCUIT,
          lap: 24,
          total_laps: 57,
          trackStatus,
          weather: { air: '24°C', track: '41°C', humidity: '38%', rain: '0%' },
          messages: [{ time: '20:30', msg }],
          lines: BASE_LINES,
          ...extra,
        });
      });
    };

    act(() => {
      socket.emitOpen();
    });

    emitFlag('YELLOW', 'YELLOW IN TRACK SECTOR 14', {
      yellow_sectors: [14],
      double_yellow_sectors: [],
    });
    expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('YELLOW FLAG');
    expect(screen.getByTestId('overlay-flag-alert-banner')).toHaveTextContent('SECTOR 14');
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('YELLOW');

    emitFlag('YELLOW', 'DOUBLE YELLOW IN TRACK SECTOR 15', {
      yellow_sectors: [14],
      double_yellow_sectors: [15],
    });
    await waitFor(() => {
      expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('DOUBLE YELLOW');
    });
    expect(screen.getByTestId('overlay-flag-alert-banner')).toHaveTextContent('SECTORS 14 · 15');
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('DBL YEL');

    emitFlag('VSC', 'VIRTUAL SAFETY CAR DEPLOYED');
    await waitFor(() => {
      expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent(
        'VIRTUAL SAFETY CAR',
      );
    });
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('VSC');
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'vsc');

    emitFlag('VSC ENDING', 'VIRTUAL SAFETY CAR ENDING');
    await waitFor(() => {
      expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('VSC ENDING');
    });

    emitFlag('SC', 'SAFETY CAR DEPLOYED');
    await waitFor(() => {
      expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('SAFETY CAR');
    });
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('SC');
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'sc');

    emitFlag('RED', 'RED FLAG - SESSION SUSPENDED');
    await waitFor(() => {
      expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('RED FLAG');
    });
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('RED');
    expect(screen.getByTestId('circuit-track-map')).toHaveAttribute('data-track-flag', 'red');
  });

  it('renders FIA penalty and investigation badges on drivers and FIA Race Control badge', () => {
    renderOverlay();

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_title: 'Las Vegas Grand Prix - Race',
        circuit: BASE_CIRCUIT,
        lap: 20,
        total_laps: 50,
        trackStatus: 'GREEN',
        weather: { air: '12°C', track: '14°C', humidity: '31%', rain: 'DRY' },
        messages: [
          {
            time: '2026-11-22T04:31:29',
            msg: 'FIA STEWARDS: 10 SECOND TIME PENALTY FOR CAR 44 (HAM) - LEAVING THE TRACK AND GAINING AN ADVANTAGE',
          },
          {
            time: '2026-11-22T04:29:00',
            msg: 'FIA STEWARDS: TURN 14 INCIDENT INVOLVING CAR 1 (NOR) UNDER INVESTIGATION',
          },
        ],
        lines: [
          {
            position: 1,
            driver: 'HAM',
            team: 'Ferrari',
            status: 'TRACK',
            gap: 'LEADER',
            interval: '-',
            lastLap: '1:39.000',
            pits: 0,
            tyre: 'S',
            tyre_age: 18,
            progress: 0,
          },
          {
            position: 2,
            driver: 'NOR',
            team: 'McLaren',
            status: 'TRACK',
            gap: '+1.200',
            interval: '+1.200',
            lastLap: '1:39.100',
            pits: 0,
            tyre: 'M',
            tyre_age: 1,
            progress: 0.012,
          },
        ],
      });
    });

    expect(screen.getByTestId('steward-penalty-HAM')).toHaveTextContent('+10s');
    expect(screen.getByTestId('steward-inv-NOR')).toHaveTextContent('INV');
    expect(screen.getByTestId('overlay-rc-badge')).toHaveTextContent('FIA');
  });

  it('handles qualifying Q2→Q3 break pause banner, extrapolated live clock, and pit-lane banner cleanly', async () => {
    renderOverlay('/overlay/live?preview=1');

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_paused: true,
        pause_reason: 'Q2 → Q3 BREAK',
        pause_detail: 'Q3 WILL START AT 18:54',
        session_status: 'Finished',
        session_title: 'Abu Dhabi Grand Prix - Qualifying',
        qualifying_part: 2,
        clock: {
          utc: '2026-12-05T14:48:00Z',
          remaining: '00:00:00',
          extrapolating: false,
        },
        circuit: BASE_CIRCUIT,
        trackStatus: 'GREEN',
        weather: { air: '24.9°C', track: '27.7°C', humidity: '68.9%', rain: 'DRY' },
        messages: [{ time: '2026-12-05T14:50:28', msg: 'Q3 WILL START AT 18:54' }],
        lines: [
          {
            position: 1,
            driver: 'HAD',
            team: 'Red Bull Racing',
            status: 'PIT',
            gap: '-',
            interval: '-',
            pits: 2,
            tyre: 'S',
            tyre_age: 3,
            progress: 0.99,
          },
          {
            position: 11,
            driver: 'GAS',
            team: 'Alpine',
            status: 'KO',
            knocked_out: true,
            gap: '+1.059',
            interval: '+0.100',
            pits: 2,
            tyre: 'S',
            tyre_age: 6,
            progress: 0,
          },
        ],
      });
    });

    expect(screen.getByTestId('overlay-track-status-pill')).toHaveTextContent('Q2 → Q3 BREAK');
    expect(screen.getByTestId('overlay-tower-pause-banner')).toHaveTextContent(
      'Q3 WILL START AT 18:54',
    );
    expect(screen.getByTestId('overlay-track-status-banner')).toHaveTextContent('Q2 → Q3 BREAK');
    expect(screen.queryByTestId('driver-marker-HAD')).not.toBeInTheDocument();

    const ninetySecondsAgo = new Date(Date.now() - 90 * 1000).toISOString();
    act(() => {
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_paused: false,
        session_status: 'Started',
        session_title: 'Abu Dhabi Grand Prix - Qualifying',
        qualifying_part: 3,
        clock: {
          utc: ninetySecondsAgo,
          remaining: '00:12:30',
          extrapolating: true,
        },
        circuit: BASE_CIRCUIT,
        trackStatus: 'GREEN',
        weather: { air: '24.9°C', track: '27.7°C', humidity: '68.9%', rain: 'DRY' },
        messages: [{ time: '2026-12-05T14:54:00', msg: 'GREEN LIGHT - PIT EXIT OPEN' }],
        lines: [
          {
            position: 1,
            driver: 'HAD',
            team: 'Red Bull Racing',
            status: 'PIT',
            gap: '-',
            interval: '-',
            pits: 2,
            tyre: 'S',
            tyre_age: 3,
            progress: 0.99,
          },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('overlay-clock-readout')).toHaveTextContent(
        /00:1(?:1:00|0:5[789])/,
      );
    });
    expect(screen.getByTestId('overlay-track-status-banner')).toHaveTextContent(
      'ALL CARS IN PIT LANE',
    );
  });

  it('renders all 22 live drivers cleanly inside the timing tower without redundant sub-header chrome', () => {
    renderOverlay('/overlay/live?preview=1');

    const socket = MockWebSocket.instances[0];
    expect(socket).toBeDefined();

    const twentyTwoLines = Array.from({ length: 22 }, (_, i) => ({
      position: i + 1,
      driver: `D${String(i + 1).padStart(2, '0')}`,
      team: 'Formula 1 Team',
      status: 'TRACK',
      gap: i === 0 ? 'LEADER' : `+${(i * 0.85).toFixed(3)}`,
      interval: i === 0 ? '-' : '+0.850',
      lastLap: '1:22.000',
      pits: 0,
      tyre: i % 2 === 0 ? 'M' : 'H',
      tyre_age: 10,
      progress: (i * 0.04) % 0.95,
    }));

    act(() => {
      socket.emitOpen();
      socket.emitMessage({
        type: 'TimingData',
        status: 'live',
        is_live_session: true,
        session_state: 'live',
        session_title: 'Abu Dhabi Grand Prix - Race',
        circuit: BASE_CIRCUIT,
        lap: 30,
        total_laps: 58,
        trackStatus: 'GREEN',
        weather: { air: '26°C', track: '34°C', humidity: '50%', rain: 'DRY' },
        messages: [],
        lines: twentyTwoLines,
      });
    });

    const rowsContainer = screen.getByTestId('overlay-timing-rows');
    expect(rowsContainer.children).toHaveLength(22);
    expect(screen.getByText('D01')).toBeInTheDocument();
    expect(screen.getByText('D22')).toBeInTheDocument();
    expect(screen.getByText(/22 cars on track/i)).toBeInTheDocument();
    expect(screen.queryByTestId('overlay-rc-badge')).not.toBeInTheDocument();
  });

  it('switches Full Split, Timing Tower, and Track Map layout presets and copies clean OBS URLs', async () => {
    const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    try {
      renderOverlay('/overlay/live?preview=1&sat=1');

      const copyBtn = screen.getByRole('button', { name: /Copy OBS URL/i });
      expect(screen.getByTestId('preset-layout-full')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('overlay-timing-tower')).toBeInTheDocument();
      expect(screen.getByTestId('overlay-circuit-map-panel')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(copyBtn);
      });
      expect(writeTextMock).toHaveBeenLastCalledWith(`${window.location.origin}/overlay/live?sat=1`);

      fireEvent.click(screen.getByTestId('preset-layout-tower'));
      expect(screen.getByTestId('preset-layout-tower')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('overlay-timing-tower')).toBeInTheDocument();
      expect(screen.queryByTestId('overlay-circuit-map-panel')).not.toBeInTheDocument();
      expect(screen.getByTestId('overlay-transparent-zone-guide')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(copyBtn);
      });
      expect(writeTextMock).toHaveBeenLastCalledWith(
        `${window.location.origin}/overlay/live?layout=tower`,
      );

      fireEvent.click(screen.getByTestId('preset-layout-map'));
      expect(screen.getByTestId('preset-layout-map')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByTestId('overlay-timing-tower')).not.toBeInTheDocument();
      expect(screen.getByTestId('overlay-circuit-map-panel')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(copyBtn);
      });
      expect(writeTextMock).toHaveBeenLastCalledWith(
        `${window.location.origin}/overlay/live?layout=map&sat=1`,
      );
    } finally {
      if (origClipboard) {
        Object.defineProperty(navigator, 'clipboard', origClipboard);
      } else {
        delete (navigator as unknown as Record<string, unknown>).clipboard;
      }
    }
  });

  it('renders transparent raw OBS presets without setup controls or transparent zone guides, and binds Escape only in preview', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/overlay/live?layout=tower']}>
          <Routes>
            <Route path="/overlay/live" element={<OverlayLivePage />} />
            <Route path="/live" element={<div data-testid="pit-wall-route">Pit Wall</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(document.documentElement.style.background).toBe('transparent');
    expect(document.body.style.background).toBe('transparent');
    expect(screen.getByTestId('overlay-timing-tower')).toBeInTheDocument();
    expect(screen.queryByTestId('overlay-preview-controls')).not.toBeInTheDocument();
    expect(screen.queryByTestId('overlay-transparent-zone-guide')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('pit-wall-route')).not.toBeInTheDocument();
    unmount();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/overlay/live?preview=1']}>
          <Routes>
            <Route path="/overlay/live" element={<OverlayLivePage />} />
            <Route path="/live" element={<div data-testid="pit-wall-route">Pit Wall</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('link', { name: /Back to Live Timing/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('pit-wall-route')).toBeInTheDocument();
  });
});
