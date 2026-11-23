"""Shared FastF1 access helpers, HTTP timeout guards, and payload sanitizers."""

from __future__ import annotations

import functools
import logging
import math
import threading
from datetime import datetime, timezone
from typing import Any, Optional

import fastf1
import numpy as np
import pandas as pd
from fastf1.core import DataNotLoadedError

logger = logging.getLogger(__name__)

MIN_SEASON = 2018
MAX_SEASON = max(2026, datetime.now(timezone.utc).year + 1)
MAX_ROUND = 25


def safe_getattr(obj: Any, name: str, default: Any = None) -> Any:
    """Read `obj.name`, returning `default` when the value is unloaded."""
    try:
        value = getattr(obj, name)
    except DataNotLoadedError:
        return default
    except Exception as e:  # noqa: BLE001 - defensive: never crash on a probe
        logger.warning(f"safe_getattr({name}) failed: {type(e).__name__}: {e}")
        return default
    if value is None:
        return default
    return value


def has_rows(obj: Any, name: str) -> bool:
    """True when `obj.name` is loaded and non-empty."""
    value = safe_getattr(obj, name)
    if value is None:
        return False
    try:
        return not value.empty
    except AttributeError:
        try:
            return len(value) > 0
        except TypeError:
            return bool(value)


# Upstream ships one corrupt event in the 2026 schedule: round 16 is the
# Bahrain Grand Prix, whose Location reads "Kuala Lumpur" and OfficialEventName
# "... IN MALAYSIA 2026". Normalize once here for all schedule consumers.
_CORRUPT_EVENT_FIXES: tuple[dict[str, str], ...] = (
    {
        "name_contains": "bahrain grand prix",
        "location_contains": "kuala lumpur",
        "EventName": "Bahrain Grand Prix",
        "Location": "Sakhir",
        "Country": "Bahrain",
        "official_name_strip": r"(?i)\s+in\s+malaysia",
    },
)


def sanitize_event_schedule(schedule: Any) -> Any:
    """Fix known-corrupt event metadata on a FastF1 schedule frame."""
    if schedule is None or getattr(schedule, "empty", True):
        return schedule

    for fix in _CORRUPT_EVENT_FIXES:
        try:
            rows = schedule["EventName"].astype(str).str.lower().str.contains(
                fix["name_contains"], na=False
            ) & schedule["Location"].astype(str).str.lower().str.contains(
                fix["location_contains"], na=False
            )
            if not rows.any():
                continue
            for column in ("EventName", "Location", "Country"):
                if column in schedule.columns:
                    schedule.loc[rows, column] = fix[column]
            if "OfficialEventName" in schedule.columns and fix.get(
                "official_name_strip"
            ):
                schedule.loc[rows, "OfficialEventName"] = (
                    schedule.loc[rows, "OfficialEventName"]
                    .astype(str)
                    .str.replace(fix["official_name_strip"], "", regex=True)
                )
            logger.warning(
                "Sanitised corrupt event metadata for round(s) %s: location "
                "'%s' -> '%s', event '%s'.",
                schedule.loc[rows, "RoundNumber"].tolist(),
                fix["location_contains"],
                fix["Location"],
                fix["EventName"],
            )
        except Exception as e:  # noqa: BLE001
            logger.warning(f"Could not sanitise schedule metadata: {e}")
    return schedule


_CACHE_ENSURE_DONE = False
_FASTF1_HTTP_TIMEOUT = (10, 30)
_HTTP_TIMEOUTS_PATCHED = False
_fastf1_init_lock = threading.Lock()
_fastf1_locks_guard = threading.Lock()
_session_load_locks: dict[tuple[int, int, str], threading.Lock] = {}
_schedule_load_locks: dict[tuple[int, bool], threading.Lock] = {}


def _get_session_load_lock(
    year: int, round_number: int, session_type: str
) -> threading.Lock:
    key = (int(year), int(round_number), str(session_type).upper())
    with _fastf1_locks_guard:
        lock = _session_load_locks.get(key)
        if lock is None:
            if len(_session_load_locks) > 512:
                evictable = [
                    k for k, lk in _session_load_locks.items() if not lk.locked()
                ][:256]
                for k in evictable:
                    _session_load_locks.pop(k, None)
            lock = threading.Lock()
            _session_load_locks[key] = lock
        return lock


def _get_schedule_load_lock(year: int, include_testing: bool) -> threading.Lock:
    key = (int(year), bool(include_testing))
    with _fastf1_locks_guard:
        lock = _schedule_load_locks.get(key)
        if lock is None:
            if len(_schedule_load_locks) > 128:
                evictable = [
                    k for k, lk in _schedule_load_locks.items() if not lk.locked()
                ][:64]
                for k in evictable:
                    _schedule_load_locks.pop(k, None)
            lock = threading.Lock()
            _schedule_load_locks[key] = lock
        return lock


def _patch_fastf1_http_timeouts() -> None:
    """Give FastF1's `requests_get`/`requests_post` a bounded HTTP timeout."""
    global _HTTP_TIMEOUTS_PATCHED
    if _HTTP_TIMEOUTS_PATCHED:
        return
    try:
        import fastf1.req

        for name in ("requests_get", "requests_post"):
            original = fastf1.req.Cache.__dict__[name].__func__

            @functools.wraps(original)
            def patched(cls, url, _original=original, **kwargs):
                kwargs.setdefault("timeout", _FASTF1_HTTP_TIMEOUT)
                return _original(cls, url, **kwargs)

            setattr(fastf1.req.Cache, name, classmethod(patched))
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Could not add FastF1 HTTP timeouts: {type(e).__name__}: {e}")
    _HTTP_TIMEOUTS_PATCHED = True


def _ensure_fastf1_cache() -> None:
    """Point FastF1 at the app's cache dir even when `config.cache` wasn't imported first."""
    global _CACHE_ENSURE_DONE
    if _CACHE_ENSURE_DONE and _HTTP_TIMEOUTS_PATCHED:
        return
    with _fastf1_init_lock:
        _patch_fastf1_http_timeouts()
        if _CACHE_ENSURE_DONE:
            return
        try:
            from config.cache import _FASTF1_CACHE_DIR

            fastf1.Cache.enable_cache(_FASTF1_CACHE_DIR)
        except Exception as e:  # noqa: BLE001
            logger.warning(f"Could not enable the FastF1 cache: {e}")
        _CACHE_ENSURE_DONE = True


def event_has_sprint(race: Any) -> bool:
    """Return True when a schedule row runs a Sprint session.

    Defaults to True when the row omits both `EventFormat` and `Session1..5`
    columns so minimal synthetic test fixtures continue probing Sprint.
    """
    if race is None:
        return False
    fmt_raw = race.get("EventFormat") if hasattr(race, "get") else None
    fmt_str = "" if fmt_raw is None or (isinstance(fmt_raw, float) and math.isnan(fmt_raw)) else str(fmt_raw).strip().lower()
    session_names: list[str] = []
    if hasattr(race, "get"):
        for i in range(1, 6):
            val = race.get(f"Session{i}")
            if val is not None:
                try:
                    if pd.isna(val):
                        continue
                except (TypeError, ValueError):
                    pass
                s = str(val).strip().lower()
                if s:
                    session_names.append(s)

    if not fmt_str and not session_names:
        return True
    if "sprint" in fmt_str:
        return True
    return any("sprint" in name for name in session_names)


def load_session_safe(
    year: int, round_number: int, session_type: str, **load_kwargs: Any
) -> Optional[Any]:
    """Build and load a FastF1 session under a per-(year, round, type) lock."""
    _ensure_fastf1_cache()
    session_lock = _get_session_load_lock(year, round_number, session_type)
    with session_lock:
        try:
            session = fastf1.get_session(year, round_number, session_type)
        except ValueError as e:
            logger.info(f"Session {year}/{round_number}/{session_type} not available: {e}")
            return None
        except Exception as e:  # noqa: BLE001
            logger.warning(
                f"get_session({year}, {round_number}, {session_type}) failed: "
                f"{type(e).__name__}: {e}"
            )
            return None

        try:
            session.load(**load_kwargs)
        except Exception as e:  # noqa: BLE001
            logger.warning(
                f"load({year}, {round_number}, {session_type}) "
                f"{dict(load_kwargs)} failed: {type(e).__name__}: {e}"
            )
        return session


def load_event_schedule(year: int, include_testing: bool = False):
    """Load and sanitize a season schedule under a per-year lock."""
    _ensure_fastf1_cache()
    try:
        sched_lock = _get_schedule_load_lock(int(year), include_testing)
    except (TypeError, ValueError):
        sched_lock = _fastf1_init_lock
    with sched_lock:
        try:
            schedule = fastf1.get_event_schedule(year, include_testing=include_testing)
        except Exception as e:  # noqa: BLE001
            logger.warning(f"get_event_schedule({year}) failed: {type(e).__name__}: {e}")
            return None
        return sanitize_event_schedule(schedule)


def is_valid_year(year: Any) -> bool:
    """True when `year` is an integer within the Formula 1 championship era."""
    if isinstance(year, bool) or not isinstance(year, int):
        return False
    return 1950 <= year <= 2100


def build_empty_season(
    year: int,
    message: str,
    status: str = "pre_season",
    **defaults: Any,
) -> dict:
    """Construct a standard pre-season or unavailable-season response envelope."""
    return {
        "year": year,
        "status": status,
        "message": message,
        **defaults,
    }


def clean_nans(obj: Any) -> Any:
    """Recursively convert NaN, NaT, +-Inf, and numpy scalars into JSON-safe values."""
    if isinstance(obj, list):
        return [clean_nans(i) for i in obj]
    if isinstance(obj, tuple):
        return [clean_nans(i) for i in obj]
    if isinstance(obj, dict):
        return {k: clean_nans(v) for k, v in obj.items()}
    if isinstance(obj, np.generic):
        obj = obj.item()
    if isinstance(obj, float):
        return None if not math.isfinite(obj) else obj
    try:
        if pd.isna(obj):
            return None
    except (TypeError, ValueError):
        pass
    return obj


def _event_field(event: Any, key: str, default: Any = None) -> Any:
    if event is None:
        return default
    if hasattr(event, "get"):
        try:
            val = event.get(key, default)
            return val
        except Exception:
            pass
    try:
        return event[key]
    except Exception:
        return default


def format_utc_iso(value: Any) -> Optional[str]:
    """Normalize a date/timestamp value to an ISO-8601 UTC string ending in 'Z'."""
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, str) and not value.strip():
        return None
    ts = pd.to_datetime(value, utc=True, errors="coerce")
    if pd.isna(ts):
        return None
    return ts.isoformat().replace("+00:00", "Z")


def classify_event_status(
    event: Any, now_utc: Optional[pd.Timestamp] = None
) -> str:
    """Classify an F1 event as Upcoming, Ongoing, or Finished in UTC.

    Uses Session1..Session5 UTC timestamps (with a 3h race window) so night
    races whose UTC race date is tomorrow (e.g. Las Vegas) or finished earlier
    today transition accurately instead of following calendar day boundaries.
    """
    now = (
        pd.to_datetime(now_utc, utc=True)
        if now_utc is not None
        else pd.Timestamp.now(tz="UTC")
    )
    session_times: list[pd.Timestamp] = []
    race_start: Optional[pd.Timestamp] = None

    for i in range(1, 6):
        s_name = str(_event_field(event, f"Session{i}", "") or "").strip().lower()
        raw_ts = _event_field(event, f"Session{i}DateUtc", None)
        if raw_ts is None or (isinstance(raw_ts, str) and not raw_ts.strip()):
            continue
        parsed = pd.to_datetime(raw_ts, utc=True, errors="coerce")
        if pd.isna(parsed):
            continue
        session_times.append(parsed)
        if s_name == "race" or (i == 5 and race_start is None):
            race_start = parsed

    # Also support dict payloads that already unpacked fp1_date / quali_date / sprint_date
    for key in ("fp1_date", "fp2_date", "fp3_date", "quali_date", "sprint_date"):
        raw_ts = _event_field(event, key, None)
        if raw_ts is not None and not (isinstance(raw_ts, str) and not raw_ts.strip()):
            parsed = pd.to_datetime(raw_ts, utc=True, errors="coerce")
            if pd.notna(parsed):
                session_times.append(parsed)

    weekend_start = min(session_times) if session_times else None

    if race_start is not None:
        race_end = race_start + pd.Timedelta(hours=3)
        if now >= race_end:
            return "Finished"
        if weekend_start is not None and now >= weekend_start:
            return "Ongoing"
        if now >= race_start:
            return "Ongoing"
        return "Upcoming"

    # Fallback when no Session*DateUtc exists (e.g. legacy or minimal schedule rows)
    raw_event_date = _event_field(event, "EventDate", None) or _event_field(event, "date", None)
    event_ts = (
        pd.to_datetime(raw_event_date, utc=True, errors="coerce")
        if raw_event_date is not None
        else pd.NaT
    )
    if pd.isna(event_ts):
        return "Upcoming"

    today = now.normalize()
    event_day = event_ts.normalize()
    if weekend_start is not None and now >= weekend_start and event_day >= today:
        return "Ongoing"
    if event_day < today:
        return "Finished"
    if event_day == today:
        return "Ongoing"
    return "Upcoming"


_SESSION_CODE_TO_NAMES: dict[str, tuple[str, ...]] = {
    "R": ("race",),
    "Q": ("qualifying",),
    "S": ("sprint",),
    "Sprint": ("sprint",),
    "SQ": ("sprint qualifying", "sprint shootout"),
    "FP1": ("practice 1", "fp1"),
    "FP2": ("practice 2", "fp2"),
    "FP3": ("practice 3", "fp3"),
}


def session_has_started(
    event: Any, session_code: str, now_utc: Optional[pd.Timestamp] = None
) -> bool:
    """True unless the schedule explicitly places this session in the future."""
    wanted = _SESSION_CODE_TO_NAMES.get(session_code, ())
    if not wanted:
        return True
    now = (
        pd.to_datetime(now_utc, utc=True)
        if now_utc is not None
        else pd.Timestamp.now(tz="UTC")
    )
    for i in range(1, 6):
        s_name = str(_event_field(event, f"Session{i}", "") or "").strip().lower()
        if s_name in wanted:
            raw_ts = _event_field(event, f"Session{i}DateUtc", None) or _event_field(
                event, f"Session{i}Date", None
            )
            if raw_ts is None or (isinstance(raw_ts, str) and not raw_ts.strip()):
                return True
            parsed = pd.to_datetime(raw_ts, utc=True, errors="coerce")
            if pd.isna(parsed):
                return True
            return bool(parsed <= now)
    return True
