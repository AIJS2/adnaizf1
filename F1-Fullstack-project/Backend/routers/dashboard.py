import asyncio
import logging
from typing import Any

from fastapi import APIRouter, Path, Request, Response

from config.cache import (
    _read_cache,
    fetch_with_coalescing,
    get_advanced_cache,
    get_dashboard_cache_filename,
    is_cacheable_payload,
)
from config.limiter import limiter
from services.dashboard_service import compute_fastf1_dashboard
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.scraper import apply_f1_official_standings

router = APIRouter()


@router.get("/api/dashboard/{year}")
@limiter.limit("100/minute")
async def get_dashboard_data(
    request: Request,
    response: Response,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
):
    cache_file = get_dashboard_cache_filename(year)
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached_data:
        logging.info("[Dashboard] Serving data from cache.")
        return cached_data

    async def _compute_dashboard():
        final_data = await asyncio.to_thread(compute_fastf1_dashboard, year)
        if isinstance(final_data, dict) and (
            "error" in final_data or final_data.get("status") == "unavailable"
        ):
            stale = await asyncio.to_thread(_read_cache, cache_file)
            if stale:
                logging.warning(
                    f"[Dashboard] Upstream unavailable for {year}; serving stale cache."
                )
                return {**stale, "_stale_fallback": True}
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
        _compute_dashboard,
        should_cache=_should_cache,
        skip_initial_read=True,
    )
    if isinstance(result, dict) and "_stale_fallback" in result:
        cleaned = dict(result)
        cleaned.pop("_stale_fallback", None)
        return cleaned
    if isinstance(result, dict) and (
        "error" in result or result.get("status") == "unavailable"
    ):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return result
