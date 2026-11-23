import asyncio

from fastapi import APIRouter, Depends, Path, Request

from config.cache import (
    clear_advanced_cache,
    clear_cache_by_prefix,
    get_championship_cache_filename,
    get_dashboard_cache_filename,
    get_races_cache_filename,
)
from config.limiter import limiter
from services.fastf1_safe import MAX_ROUND, MAX_SEASON, MIN_SEASON
from utils.auth import require_api_key

router = APIRouter()


async def _clear_cache_impl(year: int, include_telemetry: bool = False):
    keys_to_delete = [
        get_championship_cache_filename(year),
        get_dashboard_cache_filename(year),
        get_races_cache_filename(year),
        f"standings_all_{year}.json",
        f"standings_drivers_{year}.json",
        f"standings_constructors_{year}.json",
        f"f1_official_standings_{year}.json",
    ]
    for i in range(1, MAX_ROUND + 1):
        keys_to_delete.append(f"race_detail_cache_{year}_{i}.json")

    await asyncio.to_thread(clear_advanced_cache, keys_to_delete)

    messages = [
        f"Cleared championship, dashboard, standings, race schedule, and round details caches for {year}."
    ]

    if include_telemetry:
        removed = await asyncio.to_thread(
            clear_cache_by_prefix,
            [
                f"telemetry_v2_{year}_",
                f"telemetry_drivers_{year}_",
                f"fastf1_no_laps_{year}_",
            ],
        )
        messages.append(
            f"Cleared telemetry and negative-marker caches for {year} ({removed} files)."
        )

    return {"messages": messages}


@router.get("/api/clear_cache/{year}", dependencies=[Depends(require_api_key)])
@limiter.limit("50/minute")
async def clear_cache_get(
    request: Request,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    include_telemetry: bool = False,
):
    return await _clear_cache_impl(year, include_telemetry)


@router.post("/api/clear_cache/{year}", dependencies=[Depends(require_api_key)])
@limiter.limit("50/minute")
async def clear_cache_post(
    request: Request,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    include_telemetry: bool = False,
):
    return await _clear_cache_impl(year, include_telemetry)


@router.delete("/api/clear_cache/{year}", dependencies=[Depends(require_api_key)])
@limiter.limit("50/minute")
async def clear_cache_delete(
    request: Request,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    include_telemetry: bool = False,
):
    return await _clear_cache_impl(year, include_telemetry)
