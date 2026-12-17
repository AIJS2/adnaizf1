import asyncio
import logging

from fastapi import APIRouter, Path, Request, Response

from config.cache import (
    _read_cache,
    fetch_with_coalescing,
    get_advanced_cache,
    get_races_cache_filename,
)
from config.limiter import limiter
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.races_service import compute_fastf1_all_races, sanitize_races_list

router = APIRouter()


def _parse_race_date_utc(raw: object):
    from datetime import datetime, timezone

    if not isinstance(raw, str):
        return None
    s = raw.strip()
    if not s:
        return None
    try:
        if len(s) == 10 and s[4] == "-" and s[7] == "-":
            return datetime.fromisoformat(f"{s}T23:59:59+00:00")
        iso = s.replace(" ", "T")
        if iso.endswith("Z"):
            iso = f"{iso[:-1]}+00:00"
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _is_stale_races_cache(cached_data: object, year: int) -> bool:
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    if year != now.year:
        return False
    races = cached_data.get("races") if isinstance(cached_data, dict) else cached_data
    if not isinstance(races, list):
        return False
    cutoff = now - timedelta(hours=6)
    for race in races:
        if not isinstance(race, dict):
            continue
        status = str(race.get("status") or "").strip().lower()
        if status not in ("upcoming", "scheduled", "ongoing"):
            continue
        if status in ("upcoming", "scheduled"):
            fp1_dt = _parse_race_date_utc(race.get("fp1_date"))
            if fp1_dt is not None and fp1_dt <= now:
                return True
        dt = _parse_race_date_utc(race.get("date"))
        if dt is not None and dt < cutoff:
            return True
    return False


@router.get("/api/races/{year}")
@limiter.limit("200/minute")
async def get_all_races_for_year(
    request: Request, response: Response, year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON)
):
    cache_file = get_races_cache_filename(year)
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached_data and not _is_stale_races_cache(cached_data, year):
        logging.info(f"[Races] Serving data from cache for {year}.")
        return sanitize_races_list(cached_data)
    if cached_data:
        logging.info(f"[Races] Stale cache detected for {year}; recomputing.")

    async def _compute_races():
        return await asyncio.to_thread(compute_fastf1_all_races, year)

    res = await fetch_with_coalescing(
        cache_file,
        _compute_races,
        skip_initial_read=True,
        force_recompute=bool(cached_data),
    )
    if not res:
        res = await asyncio.to_thread(_read_cache, cache_file)
    logging.info(f"[Races] Computation complete for {year}.")
    if not res:
        # Upstream failed and no stale copy exists: an empty calendar must not
        # be cached by the browser/nginx (past seasons would pin it for 24h).
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return sanitize_races_list(res or [])
