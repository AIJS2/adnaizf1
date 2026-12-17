"""Team radio endpoint with OpenF1 paywall backoff and SignalR fallback."""

from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import urllib.parse

import httpx
from fastapi import APIRouter, Query, Request

from config.limiter import limiter
from services import openf1_service
from services.livetiming_service import get_cached_radio

router = APIRouter(prefix="/api/team_radio", tags=["Team Radio"])

logger = logging.getLogger(__name__)

OPENF1_TEAM_RADIO_URL = "https://api.openf1.org/v1/team_radio"
OPENF1_SESSIONS_URL = "https://api.openf1.org/v1/sessions"
OPENF1_TIMEOUT_SECONDS = 4.0
RADIO_MICROCACHE_TTL_SECONDS = 12.0

UNAVAILABLE_WARNING = (
    "Real-time team radio requires a paid OpenF1 subscription while a session "
    "is live."
)

_http_client: Optional[httpx.AsyncClient] = None
_radio_microcache_guard = threading.Lock()
_radio_microcache: dict[tuple[str, Optional[int]], tuple[float, Dict[str, Any]]] = {}
_radio_inflight_locks: dict[tuple[int, str, Optional[int]], asyncio.Lock] = {}


def _microcache_enabled() -> bool:
    if os.environ.get("RADIO_MICROCACHE_FORCE", "").lower() == "true":
        return True
    return os.environ.get("ENVIRONMENT", "development").lower() not in (
        "test",
        "testing",
    )


def clear_radio_microcache() -> None:
    with _radio_microcache_guard:
        _radio_microcache.clear()


def _get_radio_inflight_lock(
    session_key_str: str, driver_number: Optional[int]
) -> asyncio.Lock:
    loop_id = id(asyncio.get_running_loop())
    lock_key = (loop_id, session_key_str, driver_number)
    with _radio_microcache_guard:
        lock = _radio_inflight_locks.get(lock_key)
        if lock is None:
            if len(_radio_inflight_locks) > 256:
                evictable = [
                    k for k, lk in _radio_inflight_locks.items() if not lk.locked()
                ][:128]
                for k in evictable:
                    _radio_inflight_locks.pop(k, None)
            lock = asyncio.Lock()
            _radio_inflight_locks[lock_key] = lock
        return lock


def _get_radio_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(3.5, connect=2.0),
            headers=openf1_service.DEFAULT_HEADERS,
        )
    return _http_client


async def close_radio_client() -> None:
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
    _http_client = None


def _parse_utc_datetime(raw: Any) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _unavailable_response(session_used: Any, detail: str = "") -> Dict[str, Any]:
    return {
        "status": "unavailable_subscription",
        "source": "openf1",
        "session_used": session_used,
        "warning": UNAVAILABLE_WARNING,
        "detail": detail or "OpenF1 live-session subscription required.",
        "fallback": False,
        "data": [],
    }


_ALLOWED_RECORDING_HOSTS = ("livetiming.formula1.com", "openf1.org")


def _is_allowed_recording_url(url: Any) -> bool:
    """Permit only HTTPS Formula 1 / OpenF1 media URLs without embedded credentials."""
    if not isinstance(url, str):
        return False
    raw = url.strip()
    if not raw:
        return False
    try:
        parsed = urllib.parse.urlparse(raw)
        _ = parsed.port
    except ValueError:
        return False
    hostname = (parsed.hostname or "").rstrip(".").lower()
    if (
        parsed.scheme != "https"
        or parsed.username is not None
        or parsed.password is not None
        or not hostname
    ):
        return False
    return any(
        hostname == allowed or hostname.endswith(f".{allowed}")
        for allowed in _ALLOWED_RECORDING_HOSTS
    )


def _sanitize_radio_items(items: Any) -> List[Dict[str, Any]]:
    if not isinstance(items, list):
        return []
    sanitized: List[Dict[str, Any]] = []
    for raw_item in items:
        if not isinstance(raw_item, dict):
            continue
        cleaned = dict(raw_item)
        recording_url = cleaned.get("recording_url")
        if recording_url is not None and not _is_allowed_recording_url(recording_url):
            cleaned["recording_url"] = ""
        sanitized.append(cleaned)
    return sanitized


def _cached_radio_response(
    session_used: Any,
    driver_number: Optional[int] = None,
    reason: str = "",
) -> Optional[Dict[str, Any]]:
    """Return the last SignalR radio capture set when matching the requested session."""
    cached = get_cached_radio()
    cached_session_key = cached.get("session_key")
    if str(session_used) not in ("latest", "previous") and (
        cached_session_key is None or str(cached_session_key) != str(session_used)
    ):
        return None

    data = list(cached.get("data") or [])
    if driver_number is not None:
        data = [
            item
            for item in data
            if str(item.get("driver_number")) == str(driver_number)
        ]
    if not data:
        return None

    return {
        "status": "success",
        "source": "signalr_cache",
        "session_used": session_used,
        "session_title": cached.get("session_title") or "",
        "warning": reason
        or "OpenF1 is unavailable; using the latest SignalR radio captures.",
        "fallback": True,
        "data": _sanitize_radio_items(data),
    }


def _is_paywall(status_code: int) -> bool:
    return status_code in (401, 403)


async def _resolve_previous_session(client: httpx.AsyncClient) -> Optional[str]:
    """OpenF1 session key of the latest completed session, or 'latest'."""
    try:
        now = datetime.now(timezone.utc)
        response = await client.get(
            OPENF1_SESSIONS_URL, params={"year": now.year}
        )
        if _is_paywall(response.status_code):
            openf1_service.note_paywall(response.status_code, response.text)
            return None
        if response.status_code != 200:
            return None

        sessions = response.json()
        if not isinstance(sessions, list):
            return None

        past_sessions = []
        for session in sessions:
            date_end = _parse_utc_datetime(session.get("date_end"))
            if date_end is not None and date_end < now:
                past_sessions.append(session)

        if past_sessions:
            key = past_sessions[-1].get("session_key")
            return str(key) if key is not None else "latest"
        return "latest"
    except (httpx.HTTPError, ValueError) as e:
        logger.warning(
            "OpenF1 session lookup for team_radio failed: %s: %s",
            type(e).__name__,
            e,
        )
        return None


async def _latest_session_has_ended(client: httpx.AsyncClient) -> Optional[bool]:
    """True when OpenF1's latest session has already finished."""
    try:
        response = await client.get(
            OPENF1_SESSIONS_URL, params={"session_key": "latest"}
        )
        if _is_paywall(response.status_code):
            openf1_service.note_paywall(response.status_code, response.text)
            return None
        if response.status_code != 200:
            return None

        sessions = response.json()
        if not isinstance(sessions, list) or not sessions:
            return None

        date_end = _parse_utc_datetime(sessions[0].get("date_end"))
        if date_end is None:
            return False
        return datetime.now(timezone.utc) > date_end
    except (httpx.HTTPError, ValueError) as e:
        logger.warning(
            "OpenF1 latest-session check for team_radio failed: %s: %s",
            type(e).__name__,
            e,
        )
        return None


async def _fetch_openf1(params: Dict[str, Any]) -> Dict[str, Any]:
    """Fetch radio rows from OpenF1 using a pooled client and bounded timeout."""
    client = _get_radio_client()
    query_params = dict(params)

    if query_params.get("session_key") == "previous":
        resolved = await _resolve_previous_session(client)
        if resolved is None and not openf1_service.paywall_active():
            raise httpx.ConnectError("OpenF1 session lookup failed")
        query_params["session_key"] = resolved or "latest"

    if openf1_service.paywall_active():
        return {
            "status": "unavailable_subscription",
            "source": "openf1",
            "session_used": query_params.get("session_key"),
            "detail": "OpenF1 live-session subscription required.",
            "data": [],
        }

    if query_params.get("session_key") == "latest":
        ended = await _latest_session_has_ended(client)
        if openf1_service.paywall_active():
            return {
                "status": "unavailable_subscription",
                "source": "openf1",
                "session_used": query_params.get("session_key"),
                "detail": "OpenF1 live-session subscription required.",
                "data": [],
            }
        if ended is True:
            return {
                "status": "success",
                "source": "empty",
                "session_used": "latest",
                "warning": "No live session currently running.",
                "data": [],
            }
        if ended is None:
            raise httpx.ConnectError("OpenF1 latest-session check failed")

    response = await client.get(OPENF1_TEAM_RADIO_URL, params=query_params)
    if _is_paywall(response.status_code):
        openf1_service.note_paywall(response.status_code, response.text)
        return {
            "status": "unavailable_subscription",
            "source": "openf1",
            "session_used": query_params.get("session_key"),
            "detail": "OpenF1 live-session subscription required.",
            "data": [],
        }

    response.raise_for_status()
    data = response.json()

    return {
        "status": "success",
        "source": "openf1",
        "session_used": query_params.get("session_key"),
        "data": _sanitize_radio_items(data),
    }


def _empty_response(session_used: Any, warning: str) -> Dict[str, Any]:
    return {
        "status": "success",
        "source": "empty",
        "session_used": session_used,
        "warning": warning,
        "fallback": False,
        "data": [],
    }


@router.get("")
@limiter.limit("60/minute")
async def get_team_radio(
    request: Request,
    driver_number: Optional[int] = Query(
        None, ge=1, le=99, description="Driver number to filter by"
    ),
    session_key: Optional[str] = Query(
        None,
        min_length=1,
        max_length=32,
        pattern=r"^(latest|previous|[0-9]+)$",
        description="Session key to filter by (e.g. 9158, 'latest', or 'previous')",
    ),
) -> Dict[str, Any]:
    """Fetch team radio communications from OpenF1 with a SignalR fallback."""
    params: Dict[str, Any] = {}
    if driver_number is not None:
        params["driver_number"] = driver_number
    session_key_norm = session_key or "latest"
    params["session_key"] = session_key_norm
    cache_key = (session_key_norm, driver_number)

    if openf1_service.paywall_active():
        cached = _cached_radio_response(
            session_key_norm,
            driver_number,
            "OpenF1 live-session paywall is active; using the latest SignalR radio captures.",
        )
        if cached:
            return cached
        return _unavailable_response(session_key_norm)

    if _microcache_enabled():
        with _radio_microcache_guard:
            entry = _radio_microcache.get(cache_key)
            if entry is not None and (time.monotonic() - entry[0]) < RADIO_MICROCACHE_TTL_SECONDS:
                return dict(entry[1])

    inflight_lock = _get_radio_inflight_lock(session_key_norm, driver_number)
    async with inflight_lock:
        if _microcache_enabled():
            with _radio_microcache_guard:
                entry = _radio_microcache.get(cache_key)
                if entry is not None and (time.monotonic() - entry[0]) < RADIO_MICROCACHE_TTL_SECONDS:
                    return dict(entry[1])

        try:
            result = await asyncio.wait_for(
                _fetch_openf1(params),
                timeout=OPENF1_TIMEOUT_SECONDS,
            )
        except (asyncio.TimeoutError, httpx.RequestError, httpx.HTTPStatusError, ValueError) as e:
            logger.warning(
                "OpenF1 team_radio request failed: %s: %s. Trying SignalR cache.",
                type(e).__name__,
                e,
            )
            cached = _cached_radio_response(
                params.get("session_key"),
                driver_number,
                f"OpenF1 request failed ({type(e).__name__}); using the latest SignalR radio captures.",
            )
            if cached:
                return cached
            return _empty_response(
                params.get("session_key"),
                "External API offline or returned error.",
            )
        except Exception as e:  # noqa: BLE001
            logger.exception("Unexpected team_radio failure: %s", e)
            cached = _cached_radio_response(
                params.get("session_key"),
                driver_number,
                "OpenF1 request failed; using the latest SignalR radio captures.",
            )
            if cached:
                return cached
            return _empty_response(
                params.get("session_key"),
                "External API offline or returned error.",
            )

        if result.get("status") == "unavailable_subscription":
            session_used = result.get("session_used") or params.get("session_key")
            cached = _cached_radio_response(
                session_used,
                driver_number,
                "OpenF1 live-session paywall is active; using the latest SignalR radio captures.",
            )
            if cached:
                return cached
            return _unavailable_response(session_used)

        if _microcache_enabled() and result.get("status") == "success":
            with _radio_microcache_guard:
                if len(_radio_microcache) > 128:
                    _radio_microcache.clear()
                _radio_microcache[cache_key] = (time.monotonic(), dict(result))

        return result
