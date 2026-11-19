import asyncio
import logging
import os
from typing import Any

from fastapi import APIRouter, Path, Request, Response

from config.cache import (
    _read_cache,
    fetch_with_coalescing,
    get_advanced_cache,
    get_championship_cache_filename,
    is_cacheable_payload,
)
from config.limiter import limiter
from services.championship_service import (
    compute_fastf1_championship,
    ensure_championship_countback,
)
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.scraper import apply_f1_official_standings
from services.standings_db import get_championship_from_db

router = APIRouter()


async def load_championship_standings(year: int) -> Any:
    """Shared championship loader consumed by /api/championship and /api/driver|/team."""
    cache_file = get_championship_cache_filename(year)
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached_data:
        logging.info("[Championship] Serving data from cache.")
        return ensure_championship_countback(cached_data)

    use_sqlite_primary = os.getenv("USE_SQLITE_STANDINGS", "").lower() == "true"

    async def _compute_championship():
        if use_sqlite_primary:
            db_data = await asyncio.to_thread(get_championship_from_db, year)
            if db_data:
                return db_data

        final_data = await asyncio.to_thread(compute_fastf1_championship, year)
        if isinstance(final_data, dict) and (
            "error" in final_data or final_data.get("status") == "unavailable"
        ):
            stale = await asyncio.to_thread(_read_cache, cache_file)
            if stale:
                logging.warning(
                    f"[Championship] Upstream unavailable for {year}; serving stale cache without extending TTL."
                )
                return {**stale, "_stale_fallback": True}
            db_fallback = await asyncio.to_thread(get_championship_from_db, year)
            if db_fallback:
                return db_fallback
            return final_data

        if isinstance(final_data, dict) and final_data.get("status") == "pre_season":
            return final_data

        try:
            final_data = await apply_f1_official_standings(final_data)
        except Exception as e:
            logging.error(f"Official standings overlay failed: {e}", exc_info=True)
        return final_data

    def _should_cache(payload: Any) -> bool:
        if isinstance(payload, dict) and payload.get("_stale_fallback"):
            return False
        return is_cacheable_payload(payload)

    result = await fetch_with_coalescing(
        cache_file,
        _compute_championship,
        should_cache=_should_cache,
        skip_initial_read=True,
    )
    if isinstance(result, dict) and "_stale_fallback" in result:
        cleaned = dict(result)
        cleaned.pop("_stale_fallback", None)
        return cleaned
    return result


@router.get("/api/championship/{year}")
@limiter.limit("100/minute")
async def get_championship_standings(
    request: Request,
    response: Response,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
):
    result = await load_championship_standings(year)
    if isinstance(result, dict) and (
        "error" in result or result.get("status") == "unavailable"
    ):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return result
