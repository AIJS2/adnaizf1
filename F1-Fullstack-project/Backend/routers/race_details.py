import asyncio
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
        status = cached_data.get("status")
        now = time.time()
        age_seconds = now - cache_mtime if cache_mtime > 0 else 0

        has_lap_data = bool(cached_data.get("fastest_lap")) and bool(
            cached_data.get("tyre_strategy")
        )
        is_completed = status == "Completed" and bool(cached_data.get("results"))
        is_upcoming = status == "Upcoming"
        ttl_seconds = 86400 if (is_completed and has_lap_data) else 600
        is_stale = (
            cache_mtime <= 0
            or age_seconds > ttl_seconds
            or (status == "Ongoing" and age_seconds > 60)
            or (not is_upcoming and not cached_data.get("results") and age_seconds > 300)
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
        if isinstance(rechecked_data, dict) and "race_info" in rechecked_data and not refresh:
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
