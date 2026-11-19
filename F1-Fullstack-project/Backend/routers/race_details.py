import asyncio
from datetime import datetime, timezone
import logging
import threading
import time
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Header, Path, Request, Response

from config.cache import _get_cache_lock, get_advanced_cache_with_meta
from config.limiter import limiter
from services.fastf1_safe import MAX_ROUND, MAX_SEASON, MIN_SEASON
from services.race_details_service import (
    compute_fastf1_race_details,
    sanitize_race_details_payload,
)
from utils.auth import require_api_key

router = APIRouter()

_active_refreshes: set[str] = set()
_active_refreshes_lock = threading.Lock()
_compute_locks: dict[str, threading.Lock] = {}


def _parse_utc_timestamp(raw: object) -> Optional[datetime]:
    """Parse an ISO date/datetime string into a timezone-aware UTC datetime."""
    if not isinstance(raw, str):
        return None
    s = raw.strip()
    if not s:
        return None
    is_date_only = len(s) == 10 and "T" not in s and " " not in s
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if is_date_only or dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _extract_race_datetime_utc(cached_data: dict) -> Optional[datetime]:
    """Extract the scheduled Grand Prix UTC timestamp from cached race data."""
    race_info = cached_data.get("race_info")
    raw = (
        race_info.get("date") if isinstance(race_info, dict) else None
    ) or cached_data.get("date")
    return _parse_utc_timestamp(raw)


def _is_expired_upcoming_cache(
    cached_data: dict,
    cache_mtime: float = 0.0,
    now_utc: Optional[datetime] = None,
) -> bool:
    """Return True when a cached 'Upcoming' race payload is already past its race start."""
    if cached_data.get("status") != "Upcoming":
        return False
    race_dt = _extract_race_datetime_utc(cached_data)
    if race_dt is None:
        return False
    current = now_utc or datetime.now(timezone.utc)
    if current < race_dt:
        return False
    if race_dt.date() < current.date():
        return True
    if cache_mtime <= 0 or cache_mtime < race_dt.timestamp():
        return True
    return (current.timestamp() - cache_mtime) > 60


def _is_upcoming_weekend_started(
    cached_data: dict, now_utc: Optional[datetime] = None
) -> bool:
    """Return True when any scheduled session of an 'Upcoming' weekend has started."""
    if cached_data.get("status") != "Upcoming":
        return False
    current = now_utc or datetime.now(timezone.utc)
    session_keys = ("fp1_date", "fp2_date", "fp3_date", "sprint_date", "quali_date", "date")
    candidates: list[object] = [cached_data.get(k) for k in session_keys]
    race_info = cached_data.get("race_info")
    if isinstance(race_info, dict):
        candidates.extend(race_info.get(k) for k in session_keys)
    timetable = cached_data.get("weekend_timetable")
    if isinstance(timetable, list):
        candidates.extend(
            item.get("date_utc") for item in timetable if isinstance(item, dict)
        )
    for val in candidates:
        ts = _parse_utc_timestamp(val)
        if ts is not None and ts <= current:
            return True
    return False


def _get_compute_lock(refresh_key: str) -> threading.Lock:
    with _active_refreshes_lock:
        lock = _compute_locks.get(refresh_key)
        if lock is None:
            if len(_compute_locks) > 256:
                evictable = [
                    k for k, lk in _compute_locks.items() if not lk.locked()
                ][:128]
                for k in evictable:
                    _compute_locks.pop(k, None)
            lock = threading.Lock()
            _compute_locks[refresh_key] = lock
        return lock


def _compute_race_details_locked(
    year: int, round_number: int, cache_file: str, refresh_key: str
):
    with _get_compute_lock(refresh_key):
        return compute_fastf1_race_details(year, round_number, cache_file)


def _run_background_revalidation(
    year: int, round_number: int, cache_file: str, refresh_key: str
) -> None:
    try:
        logging.info(
            f"[SWR Background] Starting revalidation for {year} Round {round_number}..."
        )
        _compute_race_details_locked(year, round_number, cache_file, refresh_key)
        logging.info(
            f"[SWR Background] Revalidation complete for {year} Round {round_number}."
        )
    except Exception as e:
        logging.error(
            f"[SWR Background] Error revalidating {year}-{round_number}: {e}",
            exc_info=True,
        )
    finally:
        with _active_refreshes_lock:
            _active_refreshes.discard(refresh_key)


def _schedule_background_refresh(
    background_tasks: BackgroundTasks,
    year: int,
    round_number: int,
    cache_file: str,
    refresh_key: str,
) -> bool:
    with _active_refreshes_lock:
        if refresh_key in _active_refreshes:
            return False
        _active_refreshes.add(refresh_key)
    background_tasks.add_task(
        _run_background_revalidation,
        year,
        round_number,
        cache_file,
        refresh_key,
    )
    return True


@router.get("/api/race/{year}/{round_number}")
@limiter.limit("100/minute")
async def get_race_details(
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    round_number: int = Path(..., ge=1, le=MAX_ROUND),
    refresh: bool = False,
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
):
    if refresh:
        require_api_key(x_api_key)

    cache_file = f"race_detail_cache_{year}_{round_number}.json"
    refresh_key = f"{year}_{round_number}"

    cached_meta = await asyncio.to_thread(get_advanced_cache_with_meta, cache_file)
    cached_data = cached_meta.get("data") if cached_meta else None
    cache_mtime = cached_meta.get("mtime", 0.0) if cached_meta else 0.0

    if isinstance(cached_data, dict) and "race_info" in cached_data and not refresh:
        if _is_expired_upcoming_cache(cached_data, cache_mtime):
            logging.info(
                f"[SWR Bypass] Cached payload for {year}-{round_number} is still 'Upcoming' past race date; recomputing synchronously."
            )
        else:
            status = cached_data.get("status")
            now = time.time()
            age_seconds = now - cache_mtime if cache_mtime > 0 else 0

            has_lap_data = bool(cached_data.get("fastest_lap")) and bool(
                cached_data.get("tyre_strategy")
            )
            is_completed = status == "Completed" and bool(cached_data.get("results"))
            is_upcoming = status == "Upcoming"
            weekend_started = is_upcoming and _is_upcoming_weekend_started(cached_data)
            ttl_seconds = 86400 if (is_completed and has_lap_data) else 600
            is_stale = (
                cache_mtime <= 0
                or age_seconds > ttl_seconds
                or (status == "Ongoing" and age_seconds > 60)
                or (weekend_started and age_seconds > 60)
                or (
                    not is_upcoming
                    and not cached_data.get("results")
                    and age_seconds > 300
                )
            )

            if is_stale:
                if _schedule_background_refresh(
                    background_tasks, year, round_number, cache_file, refresh_key
                ):
                    logging.info(
                        f"[SWR] Serving stale cache ({round(age_seconds)}s) & triggering background refresh: {year}-{round_number}"
                    )

                response_copy = sanitize_race_details_payload(cached_data)
                response_copy["_cache_state"] = "revalidating"
                return response_copy

            response_copy = sanitize_race_details_payload(cached_data)
            response_copy["_cache_state"] = "fresh"
            return response_copy

    if isinstance(cached_data, dict) and "race_info" in cached_data and refresh:
        if _schedule_background_refresh(
            background_tasks, year, round_number, cache_file, refresh_key
        ):
            logging.info(
                f"[SWR Refresh] Serving cache & triggering background refresh: {year}-{round_number}"
            )

        response_copy = sanitize_race_details_payload(cached_data)
        response_copy["_cache_state"] = "revalidating"
        return response_copy

    lock = await _get_cache_lock(cache_file)
    async with lock:
        rechecked = await asyncio.to_thread(get_advanced_cache_with_meta, cache_file)
        rechecked_data = rechecked.get("data") if rechecked else None
        rechecked_mtime = rechecked.get("mtime", 0.0) if rechecked else 0.0
        if (
            isinstance(rechecked_data, dict)
            and "race_info" in rechecked_data
            and not refresh
            and not _is_expired_upcoming_cache(rechecked_data, rechecked_mtime)
        ):
            response_copy = sanitize_race_details_payload(rechecked_data)
            response_copy["_cache_state"] = "fresh"
            return response_copy

        logging.info(f"Cold start: computing race details {year}-{round_number}...")
        final_data = await asyncio.to_thread(
            _compute_race_details_locked, year, round_number, cache_file, refresh_key
        )

    if isinstance(final_data, dict) and (
        "error" in final_data or final_data.get("status") == "unavailable"
    ):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        return final_data

    final_data_copy = dict(final_data)
    final_data_copy["_cache_state"] = "fresh"
    return final_data_copy
