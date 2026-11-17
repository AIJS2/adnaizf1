"""Shared FastF1 access helpers, HTTP timeout guards, and payload sanitizers."""

from __future__ import annotations

import functools
import logging
import math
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
    _patch_fastf1_http_timeouts()
    global _CACHE_ENSURE_DONE
    if _CACHE_ENSURE_DONE:
        return
    try:
        from config.cache import _FASTF1_CACHE_DIR

        fastf1.Cache.enable_cache(_FASTF1_CACHE_DIR)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Could not enable the FastF1 cache: {e}")
    _CACHE_ENSURE_DONE = True


def load_session_safe(
    year: int, round_number: int, session_type: str, **load_kwargs: Any
) -> Optional[Any]:
    """Build and load a FastF1 session, or return None on failure."""
    _ensure_fastf1_cache()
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
    """Load and sanitize a season schedule, returning None when FastF1 fails."""
    _ensure_fastf1_cache()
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
