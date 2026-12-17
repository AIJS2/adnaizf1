"""WebSocket and previous-session endpoints for Formula 1 Live Timing."""

from __future__ import annotations

import asyncio
from collections import deque
from datetime import timedelta
import json
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any
import urllib.parse

import pandas as pd
import requests
from fastapi import APIRouter, Request, Response, WebSocket, WebSocketDisconnect
from websockets.exceptions import (
    ConnectionClosed,
    InvalidHandshake,
    InvalidStatus,
    WebSocketException,
)
from websockets.sync.client import connect as ws_connect

from config.limiter import limiter, resolve_client_ip
from services.fastf1_safe import clean_nans, load_event_schedule
from services.livetiming_service import LiveTimingState
from services.signalr_parsers import format_weather

logger = logging.getLogger(__name__)
router = APIRouter()

_state = LiveTimingState()
_state.is_live = False
_connected_clients: set[WebSocket] = set()
_client_ip_counts: dict[str, int] = {}
_client_ips: dict[WebSocket, str] = {}
_clients_lock = threading.Lock()
_signalr_thread: threading.Thread | None = None
_signalr_running = False
_signalr_lifecycle_lock = threading.Lock()
_signalr_stop_event = threading.Event()
_signalr_connected = False
_signalr_auth_failed = False
_signalr_last_error = ""
_signalr_error_logged = False
_state_session_key: Any = None
_broadcast_task: asyncio.Task | None = None
_init_locks_guard = threading.Lock()
_init_locks: dict[int, asyncio.Lock] = {}


def _get_init_lock() -> asyncio.Lock:
    loop_id = id(asyncio.get_running_loop())
    with _init_locks_guard:
        lock = _init_locks.get(loop_id)
        if lock is None:
            if len(_init_locks) > 32:
                _init_locks.clear()
            lock = asyncio.Lock()
            _init_locks[loop_id] = lock
        return lock

_schedule_cache: tuple[int, float, pd.DataFrame] | None = None
_SCHEDULE_CACHE_TTL = 3600.0

_schedule_lock = threading.Lock()
_schedule_loading = False

_static_session_cache: tuple[float, bool] | None = None
_STATIC_SESSION_TTL = 30.0
_static_session_lock = threading.Lock()

_hydration_lock = threading.Lock()
_hydration_done_event = threading.Event()
_hydration_done_event.set()
_hydration_in_progress = False
_last_hydration_attempt = 0.0
_HYDRATION_RETRY_COOLDOWN = 60.0
_async_hydration_locks: dict[int, asyncio.Lock] = {}

_SIGNALR_IDLE_GRACE_SECONDS = 60.0
_signalr_idle_lock = threading.Lock()
_signalr_idle_timer: threading.Timer | None = None

STATUS_LIVE = "live"
STATUS_NO_SESSION = "no_session"
STATUS_UNAVAILABLE = "unavailable_subscription"

_LIVE_DATA_WAIT_SECONDS = 8.0
_LIVE_RECHECK_SECONDS = 15.0
_WS_SEND_TIMEOUT_SECONDS = 3.0
MAX_WS_CLIENTS = 100
MAX_WS_PER_IP = 5
_MAX_SIGNALR_FRAME_BYTES = 16 * 1024 * 1024

_SESSION_INFO_STATIC_URL = "https://livetiming.formula1.com/static/SessionInfo.json"
_NEGOTIATE_URL = "https://livetiming.formula1.com/signalrcore/negotiate"
_CONNECTION_URL = "wss://livetiming.formula1.com/signalrcore"
_RECORD_SEPARATOR = "\x1e"
_SIGNALR_USER_AGENT = "BestHTTP"

_TOPICS = [
    "Heartbeat",
    "DriverList",
    "ExtrapolatedClock",
    "RaceControlMessages",
    "SessionInfo",
    "SessionStatus",
    "ArchiveStatus",
    "TeamRadio",
    "TimingAppData",
    "TimingStats",
    "TrackStatus",
    "WeatherData",
    "SessionData",
    "TimingData",
    "TopThree",
    "LapCount",
    "Position.z",
    "CarData.z",
]


def _is_test_environment() -> bool:
    return os.getenv("ENVIRONMENT", "development").lower() in ("test", "testing")


def _get_cached_schedule(year: int) -> pd.DataFrame | None:
    global _schedule_cache
    now = time.monotonic()
    if _schedule_cache is not None:
        c_year, c_time, c_df = _schedule_cache
        if c_year == year and (now - c_time) < _SCHEDULE_CACHE_TTL:
            return c_df

    try:
        df = load_event_schedule(year, include_testing=False)
    except Exception as e:
        logger.warning(f"Failed to load schedule from FastF1 for {year}: {e}")
        df = None

    if df is not None and not df.empty:
        _schedule_cache = (year, now, df)
        return df

    fallback_file = (
        Path(__file__).resolve().parent.parent / "cache" / f"all_races_cache_{year}.json"
    )
    if fallback_file.exists():
        try:
            with open(fallback_file, "r", encoding="utf-8") as f:
                raw = json.load(f)
            if isinstance(raw, dict) and "_payload" in raw:
                raw = raw["_payload"]
            races = raw.get("races") if isinstance(raw, dict) else raw
            races = races or []
            if races:
                records = []
                for r in races:
                    records.append(
                        {
                            "RoundNumber": r.get("round"),
                            "Country": r.get("country"),
                            "Location": r.get("location"),
                            "OfficialEventName": r.get("name"),
                            "EventName": r.get("name"),
                            "EventDate": r.get("date"),
                            "Session1": "Practice 1",
                            "Session1DateUtc": r.get("fp1_date"),
                            "Session2": "Practice 2",
                            "Session2DateUtc": r.get("fp2_date") or r.get("sprint_quali_date"),
                            "Session3": "Practice 3",
                            "Session3DateUtc": r.get("fp3_date") or r.get("sprint_date"),
                            "Session4": "Qualifying",
                            "Session4DateUtc": r.get("quali_date"),
                            "Session5": "Race",
                            "Session5DateUtc": r.get("date"),
                        }
                    )
                df = pd.DataFrame(records)
                _schedule_cache = (year, now, df)
                logger.info(
                    f"Loaded {year} schedule fallback from local cache file ({len(df)} races)"
                )
                return df
        except Exception as e:
            logger.warning(f"Failed to parse fallback cache file for {year}: {e}")

    if _schedule_cache is not None and _schedule_cache[0] == year:
        logger.warning(f"Keeping stale {year} schedule after upstream refresh failure")
        _schedule_cache = (year, now, _schedule_cache[2])
        return _schedule_cache[2]

    return None


def _load_schedule_in_background(year: int) -> None:
    global _schedule_loading
    try:
        df = _get_cached_schedule(year)
        if df is None:
            logger.warning(f"Schedule for {year} currently unavailable from all sources.")
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Warning loading the {year} schedule: {e}")
    finally:
        with _schedule_lock:
            _schedule_loading = False


def _check_f1_static_session_live() -> bool | None:
    """Query official F1 SessionInfo.json (30s cache) to detect active sessions."""
    global _static_session_cache
    if _is_test_environment():
        return None

    now = time.monotonic()
    with _static_session_lock:
        if (
            _static_session_cache is not None
            and (now - _static_session_cache[0]) < _STATIC_SESSION_TTL
        ):
            return _static_session_cache[1]

    resp = None
    try:
        resp = requests.get(
            _SESSION_INFO_STATIC_URL,
            headers={"User-Agent": _SIGNALR_USER_AGENT},
            timeout=4,
            allow_redirects=False,
        )
        if resp.status_code != 200:
            return None
        info = json.loads(resp.content.decode("utf-8-sig"))
        if not isinstance(info, dict):
            return None

        session_status = str(info.get("SessionStatus") or "").strip().lower()
        archive = info.get("ArchiveStatus")
        archive_status = (
            str(archive.get("Status") or "").strip().lower()
            if isinstance(archive, dict)
            else ""
        )
        session_kind = f"{info.get('Type') or ''} {info.get('Name') or ''}".lower()
        is_qualifying_kind = "qualifying" in session_kind or "shootout" in session_kind
        hard_finished = {"finalised", "finalized", "ends", "aborted"}

        if (
            archive_status == "complete"
            or session_status in hard_finished
            or (session_status == "finished" and not is_qualifying_kind)
        ):
            is_live = False
        elif session_status in {"started", "active", "green", "suspended"}:
            is_live = True
        else:
            start_raw = info.get("StartDate")
            gmt_offset = str(info.get("GmtOffset") or "+00:00").strip()
            if start_raw:
                offset_suffix = (
                    gmt_offset
                    if gmt_offset.startswith(("+", "-"))
                    else f"+{gmt_offset}"
                )
                # Trim fractional seconds if needed and parse with offset
                if len(offset_suffix.split(":")) == 3:
                    offset_suffix = ":".join(offset_suffix.split(":")[:2])
                start_dt = pd.to_datetime(f"{start_raw}{offset_suffix}", utc=True)
                now_utc = pd.to_datetime("now", utc=True)
                is_live = (start_dt - timedelta(minutes=20)) <= now_utc <= (
                    start_dt + timedelta(hours=5)
                )
            else:
                is_live = False

        with _static_session_lock:
            _static_session_cache = (now, is_live)
        return is_live
    except Exception as exc:  # noqa: BLE001
        logger.debug("Static SessionInfo check skipped: %s", exc)
        return None
    finally:
        if resp is not None:
            close_fn = getattr(resp, "close", None)
            if callable(close_fn):
                close_fn()


def _check_live_session() -> bool:
    """Return True when an F1 session is currently in progress."""
    global _schedule_loading

    static_live = _check_f1_static_session_live()
    if static_live is not None:
        return static_live

    try:
        now_utc = pd.to_datetime("now", utc=True)
        year = now_utc.year

        cached = _schedule_cache
        current_year = cached is not None and cached[0] == year
        fresh = current_year and (time.monotonic() - cached[1]) < _SCHEDULE_CACHE_TTL
        if not fresh:
            with _schedule_lock:
                if not _schedule_loading:
                    _schedule_loading = True
                    threading.Thread(
                        target=_load_schedule_in_background,
                        args=(year,),
                        daemon=True,
                    ).start()
            if not current_year:
                return True
            schedule = cached[2]
        else:
            schedule = cached[2]

        if schedule is None:
            return False

        for _, event in schedule.iterrows():
            for i in range(1, 6):
                col = f"Session{i}DateUtc"
                if col in event and pd.notna(event[col]):
                    raw_val = str(event[col]).strip()
                    start = pd.to_datetime(event[col], utc=True)
                    pre_start = start - timedelta(minutes=20)
                    window_hours = 28 if len(raw_val) <= 10 else 4
                    end = start + timedelta(hours=window_hours)
                    if pre_start <= now_utc <= end:
                        return True
    except Exception as e:
        logger.error(f"Error checking live session: {e}")
    return False


def _note_signalr_failure(message: str, *, auth: bool = False) -> None:
    global _signalr_auth_failed, _signalr_last_error, _signalr_error_logged

    _signalr_last_error = message
    if auth:
        _signalr_auth_failed = True

    if not _signalr_error_logged:
        logger.warning("F1 live timing feed unavailable: %s", message)
        _signalr_error_logged = True
    else:
        logger.debug("F1 live timing feed still unavailable: %s", message)


def _negotiate_signalr() -> tuple[str, dict[str, str]]:
    """Negotiate SignalR Core v1 token and AWS sticky-session cookies."""
    headers: dict[str, str] = {"User-Agent": _SIGNALR_USER_AGENT}
    ws_url = _CONNECTION_URL
    session = None
    try:
        session = requests.Session()
        session.headers.update(
            {
                "User-Agent": _SIGNALR_USER_AGENT,
                "Accept-Encoding": "gzip, identity",
            }
        )
        response = session.post(
            f"{_NEGOTIATE_URL}?negotiateVersion=1",
            timeout=10,
            allow_redirects=False,
        )
        if response.status_code in (401, 403):
            _note_signalr_failure(
                f"negotiate rejected with HTTP {response.status_code}",
                auth=True,
            )
            return ws_url, headers
        if response.status_code >= 400:
            _note_signalr_failure(
                f"negotiate returned HTTP {response.status_code}"
            )
            return ws_url, headers

        payload = response.json()
        token = (
            str(payload.get("connectionToken") or "").strip()
            if isinstance(payload, dict)
            else ""
        )
        if token:
            encoded_token = urllib.parse.quote(token, safe="")
            ws_url = f"{_CONNECTION_URL}?id={encoded_token}"

        cookie_items = list(session.cookies.items())
        if cookie_items:
            headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookie_items)
    except (requests.RequestException, ValueError) as e:
        _note_signalr_failure(f"negotiate failed: {type(e).__name__}: {e}")
    finally:
        if session is not None:
            close_fn = getattr(session, "close", None)
            if callable(close_fn):
                close_fn()
    return ws_url, headers


def _negotiate_headers() -> dict[str, str]:
    """Backwards-compatible helper returning negotiated SignalR headers."""
    _, headers = _negotiate_signalr()
    return headers


def _handle_signalr_record(record: str, target_state: LiveTimingState | None = None) -> None:
    global _state_session_key

    state_obj = target_state or _state
    if not record.strip():
        return
    try:
        message = json.loads(record)
    except json.JSONDecodeError as e:
        logger.debug("Discarding malformed SignalR record: %s", e)
        return
    if not isinstance(message, dict):
        return

    message_type = message.get("type")

    if message_type == 3:
        result = message.get("result")
        if isinstance(result, dict):
            if state_obj is _state:
                session_info = result.get("SessionInfo")
                incoming_key = (
                    session_info.get("Key") if isinstance(session_info, dict) else None
                )
                previous_key = _state_session_key or _state.session_info.get("Key")
                if (
                    incoming_key is not None
                    and previous_key is not None
                    and incoming_key != previous_key
                ):
                    _state.reset()
                if incoming_key is not None:
                    _state_session_key = incoming_key

            state_obj.update_batch(result)
            if state_obj is _state and _state.timing_data and _connected_clients:
                _state.is_live = True
    elif message_type == 1 and message.get("target") == "feed":
        arguments = message.get("arguments") or []
        if len(arguments) >= 2 and isinstance(arguments[0], str):
            state_obj.update(arguments[0], arguments[1])
    elif message_type == 7:
        logger.warning(
            "F1 SignalR closed the connection: %s",
            message.get("error") or "no reason supplied",
        )


def _consume_signalr(
    raw: str | bytes, target_state: LiveTimingState | None = None
) -> None:
    text = raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw
    for record in text.split(_RECORD_SEPARATOR):
        _handle_signalr_record(record, target_state=target_state)


def _fetch_latest_session_snapshot_sync() -> dict[str, Any] | None:
    """Perform a single short-lived SignalR snapshot pull for the previous session."""
    if _is_test_environment():
        return None
    temp_state = LiveTimingState()
    temp_state.is_live = False
    ws_url, headers = _negotiate_signalr()
    try:
        with ws_connect(
            ws_url,
            additional_headers=headers,
            open_timeout=10,
            close_timeout=3,
            max_size=_MAX_SIGNALR_FRAME_BYTES,
        ) as connection:
            connection.send(
                json.dumps({"protocol": "json", "version": 1}) + _RECORD_SEPARATOR
            )
            connection.recv(timeout=8)
            connection.send(
                json.dumps(
                    {
                        "type": 1,
                        "invocationId": "1",
                        "target": "Subscribe",
                        "arguments": [_TOPICS],
                    }
                )
                + _RECORD_SEPARATOR
            )
            deadline = time.monotonic() + 8.0
            while time.monotonic() < deadline and not temp_state.timing_data:
                remaining = deadline - time.monotonic()
                try:
                    raw = connection.recv(timeout=max(0.1, min(2.0, remaining)))
                except TimeoutError:
                    # A quiet gap is normal between SignalR frames; keep waiting
                    # until the overall deadline instead of aborting hydration.
                    continue
                _consume_signalr(raw, target_state=temp_state)
    except Exception as exc:  # noqa: BLE001
        logger.debug("One-shot previous-session SignalR hydration failed: %s", exc)
        return None

    if not temp_state.timing_data:
        return None
    snap = temp_state.snapshot()
    last_sess = temp_state.last_session_snapshot()
    if last_sess and last_sess.get("lines"):
        _state.store_last_session(last_sess)
        return last_sess
    if snap.get("lines"):
        fallback_last = {
            "session_title": snap.get("session_title") or "",
            "session_state": "finished",
            "session_status": snap.get("session_status") or "",
            "archive_status": snap.get("archive_status") or "",
            "circuit": snap.get("circuit"),
            "track_status": snap.get("trackStatus") or "FINISH",
            "trackStatus": snap.get("trackStatus") or "FINISH",
            "lap": snap.get("lap"),
            "total_laps": snap.get("total_laps"),
            "clock": snap.get("clock") or {},
            "leader": snap["lines"][0].get("driver", ""),
            "leader_team": snap["lines"][0].get("team", ""),
            "lines": snap["lines"],
            "weather": snap.get("weather") or format_weather({}),
            "messages": snap.get("messages") or [],
            "radio": snap.get("radio") or [],
        }
        _state.store_last_session(fallback_last)
        return fallback_last
    return None


def _hydrate_previous_session_coalesced_sync() -> dict[str, Any] | None:
    """Single-flight, cooldown-bounded previous-session SignalR hydration."""
    global _hydration_in_progress, _last_hydration_attempt
    if _is_test_environment():
        return None

    existing = _state.last_session_snapshot()
    if existing and existing.get("lines"):
        return existing

    wait_for_inflight = False
    now = time.monotonic()
    with _hydration_lock:
        existing = _state.last_session_snapshot()
        if existing and existing.get("lines"):
            return existing
        if _hydration_in_progress:
            wait_for_inflight = True
        elif (
            _last_hydration_attempt > 0.0
            and (now - _last_hydration_attempt) < _HYDRATION_RETRY_COOLDOWN
        ):
            return existing
        else:
            _hydration_in_progress = True
            _last_hydration_attempt = now
            _hydration_done_event.clear()

    if wait_for_inflight:
        _hydration_done_event.wait(timeout=20.0)
        return _state.last_session_snapshot()

    try:
        hydrated = _fetch_latest_session_snapshot_sync()
        return hydrated or _state.last_session_snapshot()
    finally:
        with _hydration_lock:
            _hydration_in_progress = False
            _hydration_done_event.set()


def _ensure_previous_session_hydrated_bg() -> None:
    """Trigger non-blocking background hydration when last_session is cold."""
    if _is_test_environment():
        return
    if _state.last_session is not None:
        return
    now = time.monotonic()
    with _hydration_lock:
        if _hydration_in_progress or (
            _last_hydration_attempt > 0.0
            and (now - _last_hydration_attempt) < _HYDRATION_RETRY_COOLDOWN
        ):
            return

    threading.Thread(
        target=_hydrate_previous_session_coalesced_sync, daemon=True
    ).start()


def _start_signalr() -> None:
    global _signalr_connected, _signalr_auth_failed, _signalr_error_logged

    backoff = 2.0
    while _signalr_running and not _signalr_stop_event.is_set():
        ws_url, headers = _negotiate_signalr()

        try:
            with ws_connect(
                ws_url,
                additional_headers=headers,
                open_timeout=15,
                close_timeout=5,
                max_size=_MAX_SIGNALR_FRAME_BYTES,
            ) as connection:
                connection.send(
                    json.dumps({"protocol": "json", "version": 1})
                    + _RECORD_SEPARATOR
                )
                handshake = connection.recv(timeout=15)
                handshake_text = (
                    handshake.decode("utf-8", errors="replace")
                    if isinstance(handshake, bytes)
                    else handshake
                )
                handshake_record = next(
                    (
                        record
                        for record in handshake_text.split(_RECORD_SEPARATOR)
                        if record.strip()
                    ),
                    "",
                )
                if handshake_record:
                    handshake_data = json.loads(handshake_record)
                    if isinstance(handshake_data, dict) and handshake_data.get("error"):
                        raise RuntimeError(
                            f"SignalR handshake failed: {handshake_data['error']}"
                        )

                connection.send(
                    json.dumps(
                        {
                            "type": 1,
                            "invocationId": "1",
                            "target": "Subscribe",
                            "arguments": [_TOPICS],
                        }
                    )
                    + _RECORD_SEPARATOR
                )

                _signalr_connected = True
                _signalr_auth_failed = False
                _signalr_error_logged = False
                backoff = 2.0
                logger.info("Connected to F1 Live Timing SignalR (anonymous)")

                while _signalr_running and not _signalr_stop_event.is_set():
                    try:
                        raw = connection.recv(timeout=1.0)
                    except TimeoutError:
                        continue
                    _consume_signalr(raw)
        except InvalidStatus as e:
            status_code = getattr(getattr(e, "response", None), "status_code", None)
            _note_signalr_failure(
                f"websocket handshake rejected with HTTP {status_code}",
                auth=status_code in (401, 403),
            )
        except (ConnectionClosed, InvalidHandshake, WebSocketException) as e:
            _note_signalr_failure(f"{type(e).__name__}: {e}")
        except (OSError, RuntimeError, ValueError) as e:
            _note_signalr_failure(f"{type(e).__name__}: {e}")
        except Exception as e:  # noqa: BLE001
            _note_signalr_failure(f"{type(e).__name__}: {e}")
        finally:
            _signalr_connected = False

        if _signalr_running and not _signalr_stop_event.is_set():
            logger.debug("SignalR reconnecting in %.1fs...", backoff)
            if _signalr_stop_event.wait(timeout=backoff):
                break
            backoff = min(backoff * 1.5, 30.0)


def _ensure_signalr() -> None:
    global _signalr_thread, _signalr_running, _signalr_error_logged

    with _signalr_lifecycle_lock:
        _signalr_running = True
        _signalr_stop_event.clear()
        if _signalr_thread is not None and _signalr_thread.is_alive():
            return
        _signalr_error_logged = False
        _signalr_thread = threading.Thread(target=_start_signalr, daemon=True)
        _signalr_thread.start()


def _stop_signalr() -> None:
    global _signalr_running

    _cancel_signalr_stop()
    with _signalr_lifecycle_lock:
        was_running = _signalr_running
        _signalr_running = False
        _signalr_stop_event.set()
    if was_running:
        logger.info("SignalR worker stopped")


def shutdown_livetiming() -> None:
    """Stop SignalR worker and pending timers on FastAPI shutdown."""
    _stop_signalr()


def _cancel_signalr_stop() -> None:
    global _signalr_idle_timer

    with _signalr_idle_lock:
        if _signalr_idle_timer is not None:
            _signalr_idle_timer.cancel()
            _signalr_idle_timer = None


def _schedule_signalr_stop() -> None:
    global _signalr_idle_timer

    with _signalr_idle_lock:
        if _signalr_idle_timer is not None:
            _signalr_idle_timer.cancel()
        timer = threading.Timer(_SIGNALR_IDLE_GRACE_SECONDS, _stop_signalr)
        timer.daemon = True
        _signalr_idle_timer = timer
        timer.start()


def _empty_snapshot(status: str, reason: str | None = None) -> dict:
    payload: dict[str, Any] = {
        "type": "TimingData",
        "status": status,
        "is_live_session": False,
        "session_state": STATUS_NO_SESSION if status == STATUS_NO_SESSION else "live",
        "session_paused": False,
        "pause_reason": None,
        "pause_detail": None,
        "session_title": "",
        "qualifying_part": None,
        "circuit": None,
        "lap": None,
        "total_laps": None,
        "clock": {"utc": "", "remaining": "", "extrapolating": False},
        "lines": [],
        "trackStatus": "GREEN",
        "yellow_sectors": [],
        "double_yellow_sectors": [],
        "weather": format_weather({}),
        "messages": [],
        "radio": [],
    }
    if status == STATUS_NO_SESSION:
        payload["last_session"] = _state.last_session_snapshot()
    if reason:
        payload["reason"] = reason
    return payload


def _live_payload() -> dict:
    payload = _state.snapshot()
    payload["status"] = STATUS_LIVE
    return clean_nans(payload)


def _serialize_payload_sync(status: str) -> str:
    if status == STATUS_LIVE:
        payload = _live_payload()
    else:
        reason = None
        if status == STATUS_UNAVAILABLE:
            reason = "auth" if _signalr_auth_failed else "no_data"
        payload = clean_nans(_empty_snapshot(status, reason))
    return json.dumps(payload, allow_nan=False)


async def _broadcast_loop(initial_status: str) -> None:
    status = initial_status
    last_check = time.monotonic()

    def _set_status(new_status: str) -> None:
        nonlocal status
        if new_status == status:
            return
        status = new_status
        if new_status == STATUS_LIVE:
            _state.is_live = True
            logger.info("Live session detected - switching WS feed to live mode")
        elif new_status == STATUS_UNAVAILABLE:
            _state.is_live = False
            logger.info(
                "Live session in schedule but no SignalR data - reporting unavailable_subscription"
            )
        else:
            _state.is_live = False
            _state.reset()
            logger.info("No live session - broadcasting empty feed")

    while _connected_clients:
        if status == STATUS_UNAVAILABLE and _state.timing_data:
            _set_status(STATUS_LIVE)

        now = time.monotonic()
        if now - last_check >= _LIVE_RECHECK_SECONDS:
            last_check = now
            detected = await asyncio.to_thread(_check_live_session)
            if detected:
                if status != STATUS_LIVE:
                    await asyncio.to_thread(_ensure_signalr)
                    wait_steps = max(1, int(_LIVE_DATA_WAIT_SECONDS / 0.25))
                    for _ in range(wait_steps):
                        if _state.timing_data or _signalr_auth_failed:
                            break
                        await asyncio.sleep(0.25)
                    if _state.timing_data:
                        _set_status(STATUS_LIVE)
                    else:
                        _set_status(STATUS_UNAVAILABLE)
            elif status != STATUS_NO_SESSION:
                _set_status(STATUS_NO_SESSION)
                await asyncio.to_thread(_stop_signalr)

        msg_bytes = await asyncio.to_thread(_serialize_payload_sync, status)
        clients = list(_connected_clients)
        if clients:
            results = await asyncio.gather(
                *[
                    asyncio.wait_for(
                        ws.send_text(msg_bytes), timeout=_WS_SEND_TIMEOUT_SECONDS
                    )
                    for ws in clients
                ],
                return_exceptions=True,
            )
            disconnected = {
                ws
                for ws, res in zip(clients, results, strict=False)
                if isinstance(res, Exception)
            }
            if disconnected:
                for dead_ws in disconnected:
                    _unregister_ws_client(dead_ws)

        if not _connected_clients:
            break

        await asyncio.sleep(2.0)


def _get_allowed_ws_origins(is_prod: bool = False) -> set[str]:
    raw = os.environ.get("ALLOWED_ORIGINS") or os.environ.get("CORS_ORIGINS") or ""
    extra = {o.strip().rstrip("/") for o in raw.split(",") if o.strip()}
    if is_prod:
        return extra
    return {
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost",
        "http://127.0.0.1",
        "http://testserver",
        "https://testserver",
        "testserver",
        *extra,
    }


def _is_allowed_ws_origin(websocket: WebSocket) -> bool:
    raw_origin = (websocket.headers.get("origin") or "").strip().rstrip("/")
    env = os.getenv("ENVIRONMENT", "development").lower()
    is_prod = env == "production"
    if not raw_origin:
        return not is_prod
    try:
        parsed = urllib.parse.urlparse(raw_origin)
        _ = parsed.port
    except ValueError:
        return False
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.netloc
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.params
        or parsed.query
        or parsed.fragment
    ):
        return False
    normalized = f"{parsed.scheme}://{parsed.netloc}".lower()
    allowed = {item.lower() for item in _get_allowed_ws_origins(is_prod=is_prod)}
    if normalized in allowed:
        return True
    if not is_prod and parsed.hostname.lower() in ("localhost", "127.0.0.1"):
        return True
    return False


def _ws_client_ip(websocket: WebSocket) -> str:
    client = getattr(websocket, "client", None)
    peer = str(getattr(client, "host", None) or "unknown")
    return resolve_client_ip(peer, websocket.headers)


def _try_register_ws_client(
    websocket: WebSocket, client_ip: str, *, enforce_ip_limit: bool
) -> bool:
    with _clients_lock:
        if len(_connected_clients) >= MAX_WS_CLIENTS:
            return False
        if enforce_ip_limit and _client_ip_counts.get(client_ip, 0) >= MAX_WS_PER_IP:
            return False
        _connected_clients.add(websocket)
        _client_ips[websocket] = client_ip
        _client_ip_counts[client_ip] = _client_ip_counts.get(client_ip, 0) + 1
        return True


def _unregister_ws_client(websocket: WebSocket) -> None:
    with _clients_lock:
        _connected_clients.discard(websocket)
        client_ip = _client_ips.pop(websocket, None)
        if client_ip is not None:
            remaining_for_ip = _client_ip_counts.get(client_ip, 1) - 1
            if remaining_for_ip <= 0:
                _client_ip_counts.pop(client_ip, None)
            else:
                _client_ip_counts[client_ip] = remaining_for_ip


@router.websocket("/ws/livetiming")
async def websocket_livetiming(websocket: WebSocket) -> None:
    global _broadcast_task

    if not _is_allowed_ws_origin(websocket):
        await websocket.close(code=1008, reason="Origin not allowed")
        return

    client_ip = _ws_client_ip(websocket)
    is_test = _is_test_environment()
    if not _try_register_ws_client(
        websocket, client_ip, enforce_ip_limit=not is_test
    ):
        await websocket.close(code=1013, reason="Try Again Later")
        return

    try:
        await websocket.accept()
    except Exception:
        _unregister_ws_client(websocket)
        raise

    _cancel_signalr_stop()

    need_signalr_wait = False
    async with _get_init_lock():
        if _broadcast_task is None or _broadcast_task.done():
            is_live = await asyncio.to_thread(_check_live_session)
            if is_live:
                feed_alive = (
                    _signalr_thread is not None and _signalr_thread.is_alive()
                )
                if not feed_alive:
                    _state.reset()
                _state.is_live = True
                await asyncio.to_thread(_ensure_signalr)
                need_signalr_wait = True
            else:
                _state.is_live = False
                _state.reset()
                _ensure_previous_session_hydrated_bg()
                _broadcast_task = asyncio.create_task(
                    _broadcast_loop(STATUS_NO_SESSION)
                )

    if need_signalr_wait:
        deadline = time.monotonic() + _LIVE_DATA_WAIT_SECONDS
        while time.monotonic() < deadline and not _state.timing_data:
            await asyncio.sleep(0.25)

        async with _get_init_lock():
            if _broadcast_task is None or _broadcast_task.done():
                if _state.timing_data:
                    status = STATUS_LIVE
                    _state.is_live = True
                else:
                    status = STATUS_UNAVAILABLE
                    _state.is_live = False
                    logger.info(
                        "Live session in schedule but no SignalR data after %.0fs - reporting unavailable_subscription",
                        _LIVE_DATA_WAIT_SECONDS,
                    )
                _broadcast_task = asyncio.create_task(_broadcast_loop(status))

    inbound_timestamps: deque[float] = deque()
    try:
        while True:
            msg = await websocket.receive_text()
            if len(msg) > 1024:
                await websocket.close(code=1009, reason="Message Too Big")
                break
            now = time.monotonic()
            while inbound_timestamps and (now - inbound_timestamps[0]) > 10.0:
                inbound_timestamps.popleft()
            if len(inbound_timestamps) >= 30:
                await websocket.close(code=1008, reason="Rate limit exceeded")
                break
            inbound_timestamps.append(now)
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        _unregister_ws_client(websocket)
        logger.info("Client disconnected from Live Timing")
        if not _connected_clients:
            _schedule_signalr_stop()


def _get_async_hydration_lock() -> asyncio.Lock:
    loop_id = id(asyncio.get_running_loop())
    with _hydration_lock:
        lock = _async_hydration_locks.get(loop_id)
        if lock is None:
            if len(_async_hydration_locks) > 32:
                _async_hydration_locks.clear()
            lock = asyncio.Lock()
            _async_hydration_locks[loop_id] = lock
        return lock


@router.get("/api/livetiming/snapshot")
@limiter.limit("60/minute")
async def get_livetiming_snapshot(
    request: Request,
    response: Response,
) -> dict[str, Any]:
    """HTTP snapshot of the live timing feed (fallback when WS is unavailable)."""
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    if _state.is_live and _state.timing_data:
        return await asyncio.to_thread(_live_payload)
    _ensure_previous_session_hydrated_bg()
    return clean_nans(_empty_snapshot(STATUS_NO_SESSION))


@router.get("/api/livetiming/previous")
@limiter.limit("60/minute")
async def get_previous_livetiming(
    request: Request,
    response: Response,
) -> dict[str, Any]:
    """Return the last completed F1 session snapshot captured from SignalR."""
    existing = await asyncio.to_thread(_state.last_session_snapshot)
    if existing and existing.get("lines"):
        return clean_nans(existing)

    if not _is_test_environment():
        async with _get_async_hydration_lock():
            rechecked = await asyncio.to_thread(_state.last_session_snapshot)
            if rechecked and rechecked.get("lines"):
                return clean_nans(rechecked)
            hydrated = await asyncio.to_thread(_hydrate_previous_session_coalesced_sync)
            if hydrated and hydrated.get("lines"):
                return clean_nans(hydrated)

    snapshot = await asyncio.to_thread(_state.last_session_snapshot)
    if snapshot:
        if not snapshot.get("lines"):
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        return clean_nans(snapshot)
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return {
        "session_title": "",
        "session_state": "no_session",
        "circuit": None,
        "lap": None,
        "total_laps": None,
        "clock": {"utc": "", "remaining": "", "extrapolating": False},
        "lines": [],
        "weather": format_weather({}),
        "messages": [],
        "radio": [],
    }
