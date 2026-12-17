import React, { useState } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { buildWebSocketUrl, normalizeApiUrl } from '../config';
import { GlobalErrorBoundary, RouteErrorBoundary } from '../ErrorBoundary';
import { useLiveTimingFeed } from '../hooks/useLiveTimingFeed';
import {
  MAX_BINGO_LABEL_LENGTH,
  MAX_BINGO_VARIANT,
  customCardKey,
  loadCustomCard,
  loadCustomEvents,
  loadMarks,
  loadVariant,
  saveVariant,
  storageKey,
} from '../utils/bingo';
import { formatRaceDay, parseRaceDate } from '../utils/data';
import TeamRadioSection, { isAllowedRadioUrl } from '../components/dashboard/TeamRadioSection';
import BingoPage from '../pages/BingoPage';

describe('config.ts URL normalization & WebSocket builder', () => {
  it('normalizes valid HTTP(S) and relative subpath URLs while rejecting unsafe schemes', () => {
    expect(normalizeApiUrl('  http://localhost:8000///  ')).toBe('http://127.0.0.1:8000');
    expect(normalizeApiUrl('https://api.example.com/v1/')).toBe('https://api.example.com/v1');
    expect(normalizeApiUrl('/backend/')).toBe('/backend');
    expect(normalizeApiUrl('')).toBe('');

    expect(normalizeApiUrl('//evil.example.com', 'http://127.0.0.1:8000')).toBe(
      'http://127.0.0.1:8000',
    );
    expect(normalizeApiUrl('javascript:alert(1)', 'http://127.0.0.1:8000')).toBe(
      'http://127.0.0.1:8000',
    );
    expect(normalizeApiUrl('ftp://files.example.com', '')).toBe('');
  });

  it('builds ws: and wss: URLs across same-origin, relative proxy, and full API base URLs', () => {
    expect(buildWebSocketUrl('/ws/livetiming', '', 'https://f1.example.com')).toBe(
      'wss://f1.example.com/ws/livetiming',
    );
    expect(buildWebSocketUrl('ws/livetiming', '/backend/', 'http://127.0.0.1:5173')).toBe(
      'ws://127.0.0.1:5173/backend/ws/livetiming',
    );
    expect(
      buildWebSocketUrl('/ws/livetiming', 'https://api.f1.example.com/subpath/', 'http://localhost'),
    ).toBe('wss://api.f1.example.com/subpath/ws/livetiming');
  });
});

describe('ErrorBoundary isolation & recovery', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('contains route crashes inside RouteErrorBoundary and resets via Retry View or resetKey change', () => {
    function FlakyView({ crash }: { crash: boolean }) {
      if (crash) {
        throw new Error('Telemetry canvas exploded');
      }
      return <div data-testid="healthy-route">Telemetry Ready</div>;
    }

    function Harness() {
      const [crash, setCrash] = useState(true);
      const [routeKey, setRouteKey] = useState('/race/2026/1');
      return (
        <div>
          <nav data-testid="pit-wall-nav">Pit Wall Sidebar</nav>
          <button type="button" onClick={() => setCrash(false)}>
            Fix Underlying State
          </button>
          <button
            type="button"
            onClick={() => {
              setCrash(false);
              setRouteKey('/dashboard');
            }}
          >
            Navigate Away
          </button>
          <RouteErrorBoundary resetKey={routeKey}>
            <FlakyView crash={crash} />
          </RouteErrorBoundary>
        </div>
      );
    }

    const { unmount } = render(<Harness />);
    expect(screen.getByTestId('pit-wall-nav')).toBeInTheDocument();
    expect(
      screen.getByText(/Yellow flag: this view encountered an error/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Fix Underlying State' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry View' }));
    expect(screen.getByTestId('healthy-route')).toHaveTextContent('Telemetry Ready');
    unmount();

    render(<Harness />);
    expect(
      screen.getByText(/Yellow flag: this view encountered an error/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Navigate Away' }));
    expect(screen.getByTestId('healthy-route')).toHaveTextContent('Telemetry Ready');
  });

  it('renders GlobalErrorBoundary fallback when an uncaught root error occurs', () => {
    function FatalChild(): React.ReactElement {
      throw new Error('Root crash');
    }

    render(
      <GlobalErrorBoundary>
        <FatalChild />
      </GlobalErrorBoundary>,
    );
    expect(screen.getByText(/Red flag: the app stopped/i)).toBeInTheDocument();
  });
});

class MockWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  emitJson(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  serverClose(code: number, reason = '') {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
}

describe('useLiveTimingFeed batching & close-code handling', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-08T05:00:00Z'));
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('batches rapid live frames within 80ms, backs off 30s on 1013, and stops reconnecting on 1008', () => {
    const { result, unmount } = renderHook(() => useLiveTimingFeed());
    expect(result.current.connectionStatus).toBe('connecting');
    expect(MockWebSocket.instances).toHaveLength(1);

    const ws1 = MockWebSocket.instances[0];
    act(() => {
      ws1.open();
    });
    expect(result.current.connectionStatus).toBe('connected');

    // First live frame renders immediately because lastRenderTime starts at 0
    act(() => {
      ws1.emitJson({ type: 'TimingData', status: 'live', lap: 10, trackStatus: 'GREEN' });
    });
    expect(result.current.data.lap).toBe(10);

    // Two rapid frames 10ms later coalesce into the 80ms batch timer
    act(() => {
      vi.advanceTimersByTime(10);
      ws1.emitJson({ type: 'TimingData', status: 'live', lap: 11 });
      ws1.emitJson({ type: 'TimingData', status: 'live', lap: 12, trackStatus: 'SC' });
    });
    expect(result.current.data.lap).toBe(10);

    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(result.current.data.lap).toBe(12);
    expect(result.current.data.trackStatus).toBe('SC');

    // Transient disconnect (1006) schedules a 3000ms reconnect without setting gaveUp
    act(() => {
      ws1.serverClose(1006, 'Abnormal closure');
    });
    expect(result.current.connectionStatus).toBe('lost');
    expect(result.current.gaveUp).toBe(false);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(MockWebSocket.instances).toHaveLength(2);

    // Capacity rejection (1013 "Try Again Later") keeps gaveUp = false and backs off 30s
    const ws2 = MockWebSocket.instances[1];
    act(() => {
      ws2.serverClose(1013, 'Try Again Later');
    });
    expect(result.current.connectionStatus).toBe('lost');
    expect(result.current.gaveUp).toBe(false);

    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(MockWebSocket.instances).toHaveLength(2);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(MockWebSocket.instances).toHaveLength(3);

    // Policy rejection (1008) sets gaveUp = true and never reconnects
    const ws3 = MockWebSocket.instances[2];
    act(() => {
      ws3.serverClose(1008, 'Origin not allowed');
    });
    expect(result.current.connectionStatus).toBe('lost');
    expect(result.current.gaveUp).toBe(true);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(MockWebSocket.instances).toHaveLength(3);
    unmount();
  });

  it('falls back to polling GET /api/livetiming/snapshot after 2 failed initial WS connects and stops when WS opens', async () => {
    const snapshotMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({
        type: 'TimingData',
        status: 'no_session',
        is_live_session: false,
        session_state: 'no_session',
        trackStatus: 'GREEN',
        session_title: 'Australian Grand Prix',
      }),
    }));
    vi.stubGlobal('fetch', snapshotMock);

    const { result, unmount } = renderHook(() => useLiveTimingFeed());
    expect(MockWebSocket.instances).toHaveLength(1);

    // 1st failed initial WS connect -> attempt becomes 1, no HTTP poll yet
    act(() => {
      MockWebSocket.instances[0].serverClose(1006, 'WS upgrade blocked');
    });
    expect(snapshotMock).not.toHaveBeenCalled();
    expect(result.current.connectionStatus).toBe('lost');

    // Advance 3000ms to spawn 2nd WS attempt
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(MockWebSocket.instances).toHaveLength(2);

    // 2nd failed initial WS connect -> attempt becomes 2, triggers immediate snapshot fetch
    await act(async () => {
      MockWebSocket.instances[1].serverClose(1006, 'WS upgrade blocked');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(snapshotMock).toHaveBeenCalledTimes(1);
    expect(String(snapshotMock.mock.calls[0][0])).toContain('/api/livetiming/snapshot');
    expect(result.current.connectionStatus).toBe('connected');
    expect(result.current.data.session_title).toBe('Australian Grand Prix');

    // Background 3rd WS retry failing while snapshot is connected should not flash 'lost'
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(MockWebSocket.instances).toHaveLength(3);
    act(() => {
      MockWebSocket.instances[2].serverClose(1006, 'Still blocked');
    });
    expect(result.current.connectionStatus).toBe('connected');

    // At 10_000ms after polling started (4_000ms more), the interval fires a 2nd snapshot fetch
    await act(async () => {
      vi.advanceTimersByTime(4000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(snapshotMock).toHaveBeenCalledTimes(2);

    // Once a later WS opens, polling stops cleanly
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(MockWebSocket.instances).toHaveLength(4);
    act(() => {
      MockWebSocket.instances[3].open();
    });
    expect(result.current.connectionStatus).toBe('connected');

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(snapshotMock).toHaveBeenCalledTimes(2);
    unmount();
  });
});

describe('bingo.ts localStorage hardening & BingoPage WAI-ARIA grid', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('sanitizes malformed weights, oversized labels, non-integer marks, and out-of-range variants', () => {
    const longLabel = 'X'.repeat(MAX_BINGO_LABEL_LENGTH + 45);
    window.localStorage.setItem(
      'f1-bingo:custom-events',
      JSON.stringify([
        { id: 'ok-1', label: `  ${longLabel}  `, weight: 'rare' },
        { id: 'bad-weight', label: 'Invalid tier', weight: 'mythic' },
        { id: '', label: 'Empty id', weight: 'common' },
        null,
      ]),
    );
    const events = loadCustomEvents();
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('ok-1');
    expect(events[0].weight).toBe('rare');
    expect(events[0].label).toHaveLength(MAX_BINGO_LABEL_LENGTH);

    const cells = Array.from({ length: 9 }, (_, idx) =>
      idx === 0
        ? { id: 'c1', label: longLabel, weight: 'likely' }
        : idx === 1
          ? { id: 'c2', label: 'Spoofed', weight: 'invalid-weight' }
          : null,
    );
    window.localStorage.setItem(customCardKey(2026, 1, 3), JSON.stringify(cells));
    const loadedCard = loadCustomCard(2026, 1, 3);
    expect(loadedCard[0]?.label).toHaveLength(MAX_BINGO_LABEL_LENGTH);
    expect(loadedCard[1]).toBeNull();

    window.localStorage.setItem(
      storageKey(2026, 1, 0, 5),
      JSON.stringify([0, 12, 24, -1, 25, 3.5, '4', null]),
    );
    expect([...loadMarks(2026, 1, 0, 5)]).toEqual([0, 12, 24]);

    saveVariant(2026, 1, 999_999);
    expect(loadVariant(2026, 1)).toBe(MAX_BINGO_VARIANT);

    window.localStorage.setItem('f1-bingo:variant:2026-1', '-12');
    expect(loadVariant(2026, 1)).toBe(0);
  });

  it('renders BingoPage with valid grid > row > gridcell > button[aria-pressed] hierarchy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [
          {
            round: 1,
            name: 'Australian Grand Prix',
            race_name: 'Australian Grand Prix',
            circuit: 'Albert Park',
            date: '2026-03-08',
            status: 'Upcoming',
          },
        ],
      })),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/bingo']}>
          <BingoPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const raceMatches = await screen.findAllByText(/Australian Grand Prix/i);
    expect(raceMatches.length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1, name: /Race-Day Bingo/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Bingo Card For/i)).toHaveAttribute('id', 'bingo-race');

    const grid = screen.getByRole('grid', { name: /Race-day bingo card/i });
    const rows = within(grid).getAllByRole('row');
    expect(rows).toHaveLength(5);
    const gridcells = within(grid).getAllByRole('gridcell');
    expect(gridcells).toHaveLength(25);

    const firstSquareBtn = screen.getByTestId('bingo-cell-0');
    expect(firstSquareBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(firstSquareBtn);
    await waitFor(() => {
      expect(screen.getByTestId('bingo-cell-0')).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(screen.getByRole('button', { name: /Clear marked squares/i }));
    await waitFor(() => {
      expect(screen.getByTestId('bingo-cell-0')).toHaveAttribute('aria-pressed', 'false');
    });

    vi.unstubAllGlobals();
  });
});

describe('TeamRadioSection URL allowlist & safe race date helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enforces strict HTTPS F1/OpenF1 host allowlist and same-origin /api/ proxy rules', () => {
    expect(
      isAllowedRadioUrl(
        'https://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3',
      ),
    ).toBe(true);
    expect(isAllowedRadioUrl('https://media.formula1.com/clip.mp3')).toBe(true);
    expect(isAllowedRadioUrl('https://api.openf1.org/v1/audio.mp3')).toBe(true);
    expect(isAllowedRadioUrl('/api/radio/proxy.mp3')).toBe(true);

    expect(
      isAllowedRadioUrl(
        'http://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3',
      ),
    ).toBe(false);
    expect(isAllowedRadioUrl('https://evil-formula1.com/clip.mp3')).toBe(false);
    expect(isAllowedRadioUrl('https://user:pass@livetiming.formula1.com/clip.mp3')).toBe(false);
    expect(isAllowedRadioUrl('//livetiming.formula1.com/clip.mp3')).toBe(false);
    expect(isAllowedRadioUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedRadioUrl('/api/../../etc/passwd')).toBe(false);
  });

  it('filters out untrusted live radio URLs before rendering audio elements', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <TeamRadioSection
          liveStatus="live"
          connectionStatus="connected"
          liveRadio={[
            {
              driver_number: 4,
              date: '2026-03-08T05:10:00Z',
              recording_url:
                'https://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3',
            },
            {
              driver_number: 16,
              date: '2026-03-08T05:11:00Z',
              recording_url: 'https://attacker.example.com/malicious.mp3',
            },
          ]}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Lando Norris')).toBeInTheDocument();
    });
    const audioEls = container.querySelectorAll('audio');
    expect(audioEls).toHaveLength(2);
    expect(audioEls[0]).toHaveAttribute('preload', 'none');
    expect(audioEls[0].getAttribute('src')).toBe(
      'https://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3',
    );
    expect(audioEls[1]).toHaveAttribute('preload', 'none');
    expect(audioEls[1].getAttribute('src')).toBeNull();
    const playButtons = screen.getAllByRole('button', { name: 'Play team radio' });
    expect(playButtons[0]).not.toBeDisabled();
    expect(playButtons[1]).toBeDisabled();
  });

  it('parses YYYY-MM-DD and full ISO timestamps without producing Invalid Date', () => {
    const dayOnly = parseRaceDate('2026-03-08');
    expect(dayOnly).not.toBeNull();
    expect(dayOnly?.getFullYear()).toBe(2026);
    expect(dayOnly?.getMonth()).toBe(2);
    expect(dayOnly?.getDate()).toBe(8);

    const fullIso = parseRaceDate('2026-03-08T04:00:00Z');
    expect(fullIso).not.toBeNull();
    expect(formatRaceDay('2026-03-08T04:00:00Z')).not.toContain('Invalid');
    expect(formatRaceDay('not-a-real-date')).toBe('-');
    expect(formatRaceDay(null)).toBe('-');
  });
});
