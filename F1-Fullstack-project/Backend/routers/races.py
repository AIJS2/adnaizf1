import asyncio
import logging

from fastapi import APIRouter, Path, Request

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


@router.get("/api/races/{year}")
@limiter.limit("200/minute")
async def get_all_races_for_year(
    request: Request, year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON)
):
    cache_file = get_races_cache_filename(year)
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached_data:
        logging.info(f"[Races] Serving data from cache for {year}.")
        return sanitize_races_list(cached_data)

    async def _compute_races():
        return await asyncio.to_thread(compute_fastf1_all_races, year)

    res = await fetch_with_coalescing(
        cache_file, _compute_races, skip_initial_read=True
    )
    if not res:
        res = await asyncio.to_thread(_read_cache, cache_file)
    logging.info(f"[Races] Computation complete for {year}.")
    return sanitize_races_list(res or [])
