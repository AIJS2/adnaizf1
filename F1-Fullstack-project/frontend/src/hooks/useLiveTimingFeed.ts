import { useEffect, useState } from 'react';
import { API_URL, webSocketUrl } from '../config';
import type { LiveTimingData } from '../types/f1';

export type LiveTimingConnectionStatus = 'connecting' | 'connected' | 'lost';

export interface LiveTimingFeed {
  data: LiveTimingData;
  connectionStatus: LiveTimingConnectionStatus;
  /** True when the server rejected the connection for a non-transient reason. */
  gaveUp: boolean;
}

function parseSectorNumbers(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((value): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0);
}

const EMPTY_DATA: LiveTimingData = {
  lines: [],
  trackStatus: 'GREEN',
  weather: {
    air: '--',
    track: '--',
    humidity: '--',
    rain: '--',
    rainfall: false,
    wind_speed: '--',
    wind_kph: '--',
    wind_direction: '--',
    pressure: '--',
  },
  messages: [],
  radio: [],
  status: 'no_session',
  isLiveSession: false,
  session_state: 'no_session',
  session_paused: false,
  pause_reason: null,
  pause_detail: null,
  session_title: '',
  qualifying_part: null,
  circuit: null,
  lap: null,
  total_laps: null,
  clock: { utc: '', remaining: '', extrapolating: false },
  last_session: null,
};

/**
 * Owns the `/ws/livetiming` connection for both the Pit Wall page and the
 * stream overlay. Keeping the batching + watchdog logic here means the two
 * surfaces cannot drift apart, and the overlay can be mounted on its own
 * without pulling in the whole dashboard.
 */
export function useLiveTimingFeed(): LiveTimingFeed {
  const [data, setData] = useState<LiveTimingData>(EMPTY_DATA);
  const [connectionStatus, setConnectionStatus] =
    useState<LiveTimingConnectionStatus>('connecting');
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let batchTimer: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let pollAbort: AbortController | null = null;
    let disposed = false;
    let attempt = 0;
    let hasEverOpened = false;
    let snapshotConnected = false;
    let lastMessageAt = Date.now();
    let lastRenderTime = 0;
    let pendingBatch: Record<string, unknown> | null = null;

    const STALL_TIMEOUT_MS = 20000;
    const SNAPSHOT_POLL_INTERVAL_MS = 10_000;

    const applyDataUpdate = (msg: Record<string, unknown>) => {
      setData((prev) => ({
        lines: (msg.lines as typeof prev.lines) ?? prev.lines,
        trackStatus:
          (msg.trackStatus as typeof prev.trackStatus) ??
          (msg.track_status as typeof prev.trackStatus) ??
          prev.trackStatus,
        yellow_sectors:
          'yellow_sectors' in msg
            ? parseSectorNumbers(msg.yellow_sectors)
            : prev.yellow_sectors,
        double_yellow_sectors:
          'double_yellow_sectors' in msg
            ? parseSectorNumbers(msg.double_yellow_sectors)
            : prev.double_yellow_sectors,
        weather: (msg.weather as typeof prev.weather) ?? prev.weather,
        messages: (msg.messages as typeof prev.messages) ?? prev.messages,
        radio: (msg.radio as typeof prev.radio) ?? prev.radio,
        status: (msg.status as typeof prev.status) ?? prev.status,
        reason: (msg.reason as typeof prev.reason) ?? prev.reason,
        isLiveSession: (msg.is_live_session as typeof prev.isLiveSession) ?? prev.isLiveSession,
        session_state:
          'session_state' in msg
            ? (msg.session_state as typeof prev.session_state)
            : prev.session_state,
        session_paused:
          'session_paused' in msg
            ? Boolean(msg.session_paused)
            : prev.session_paused,
        pause_reason:
          'pause_reason' in msg
            ? (msg.pause_reason as typeof prev.pause_reason)
            : prev.pause_reason,
        pause_detail:
          'pause_detail' in msg
            ? (msg.pause_detail as typeof prev.pause_detail)
            : prev.pause_detail,
        session_title:
          'session_title' in msg
            ? (msg.session_title as typeof prev.session_title)
            : prev.session_title,
        session_status:
          'session_status' in msg
            ? (msg.session_status as typeof prev.session_status)
            : prev.session_status,
        archive_status:
          'archive_status' in msg
            ? (msg.archive_status as typeof prev.archive_status)
            : prev.archive_status,
        qualifying_part:
          'qualifying_part' in msg
            ? (msg.qualifying_part as typeof prev.qualifying_part)
            : prev.qualifying_part,
        circuit: 'circuit' in msg ? (msg.circuit as typeof prev.circuit) : prev.circuit,
        lap: 'lap' in msg ? (msg.lap as typeof prev.lap) : prev.lap,
        total_laps:
          'total_laps' in msg ? (msg.total_laps as typeof prev.total_laps) : prev.total_laps,
        clock: 'clock' in msg ? (msg.clock as typeof prev.clock) : prev.clock,
        last_session:
          'last_session' in msg ? (msg.last_session as typeof prev.last_session) : prev.last_session,
      }));
      lastRenderTime = Date.now();
    };

    const stopSnapshotPolling = () => {
      if (pollTimer !== undefined) {
        clearInterval(pollTimer);
        pollTimer = undefined;
      }
      if (pollAbort) {
        pollAbort.abort();
        pollAbort = null;
      }
    };

    const fetchSnapshot = () => {
      if (disposed || hasEverOpened || typeof globalThis.fetch !== 'function') return;
      if (pollAbort) {
        pollAbort.abort();
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      pollAbort = controller;

      const snapshotUrl = `${API_URL}/api/livetiming/snapshot`;
      let fetchPromise: Promise<Response | undefined>;
      try {
        fetchPromise = Promise.resolve(
          controller
            ? globalThis.fetch(snapshotUrl, { signal: controller.signal, cache: 'no-store' })
            : globalThis.fetch(snapshotUrl),
        );
      } catch {
        return;
      }

      void fetchPromise
        .then((res) => {
          if (disposed || hasEverOpened || !res || !res.ok || typeof res.json !== 'function') {
            return undefined;
          }
          return Promise.resolve(res.json());
        })
        .then((msg) => {
          if (disposed || hasEverOpened || !msg || typeof msg !== 'object') return;
          const payload = msg as Record<string, unknown>;
          if (payload.type === 'TimingData') {
            snapshotConnected = true;
            applyDataUpdate(payload);
            setConnectionStatus('connected');
          }
        })
        .catch(() => {
          // Ignore transient network/abort errors; next poll tick or WS reconnect will retry.
        });
    };

    const startSnapshotPolling = () => {
      if (
        disposed ||
        hasEverOpened ||
        pollTimer !== undefined ||
        typeof globalThis.fetch !== 'function'
      ) {
        return;
      }
      fetchSnapshot();
      pollTimer = setInterval(fetchSnapshot, SNAPSHOT_POLL_INTERVAL_MS);
    };

    const connect = () => {
      if (disposed) return;
      if (ws) {
        ws.onclose = null;
        ws.close();
        ws = null;
      }

      if (!snapshotConnected) {
        setConnectionStatus((prev) => (prev === 'connected' ? 'lost' : 'connecting'));
      }
      const wsUrl = webSocketUrl('/ws/livetiming');

      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        hasEverOpened = true;
        snapshotConnected = false;
        attempt = 0;
        lastMessageAt = Date.now();
        stopSnapshotPolling();
        setConnectionStatus('connected');
      };

      ws.onmessage = (event: MessageEvent) => {
        lastMessageAt = Date.now();
        try {
          const msg = JSON.parse(event.data);
          if (msg && msg.type === 'TimingData') {
            const now = Date.now();
            const isCriticalState = msg.status && msg.status !== 'live';
            if (isCriticalState || now - lastRenderTime >= 80) {
              if (batchTimer) {
                clearTimeout(batchTimer);
                batchTimer = undefined;
              }
              pendingBatch = null;
              applyDataUpdate(msg);
            } else {
              pendingBatch = msg;
              if (!batchTimer) {
                batchTimer = setTimeout(() => {
                  batchTimer = undefined;
                  if (!disposed && pendingBatch) {
                    applyDataUpdate(pendingBatch);
                    pendingBatch = null;
                  }
                }, 80);
              }
            }
          }
        } catch (err) {
          console.error('Failed to parse Live Timing WebSocket payload:', err);
        }
      };

      ws.onclose = (event: CloseEvent) => {
        if (disposed) return;
        if (event.code === 1008) {
          // Policy violation (origin rejected / rate limited): retrying won't help.
          snapshotConnected = false;
          stopSnapshotPolling();
          setConnectionStatus('lost');
          setGaveUp(true);
          return;
        }
        if (!snapshotConnected) {
          setConnectionStatus('lost');
        }
        // 1013 "Try Again Later" means the server is momentarily full; back off
        // to the maximum delay instead of giving up, so a stream overlay recovers
        // on its own once a slot frees up.
        const delay =
          event.code === 1013 ? 30000 : Math.min(3000 * 2 ** attempt, 30000);
        attempt += 1;
        if (!hasEverOpened && attempt >= 2 && typeof globalThis.fetch === 'function') {
          startSnapshotPolling();
        }
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();
    const watchdog = setInterval(() => {
      if (disposed || !ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastMessageAt > STALL_TIMEOUT_MS) {
        ws.close();
      }
    }, 5000);

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      if (batchTimer) clearTimeout(batchTimer);
      stopSnapshotPolling();
      clearInterval(watchdog);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, []);

  return { data, connectionStatus, gaveUp };
}
