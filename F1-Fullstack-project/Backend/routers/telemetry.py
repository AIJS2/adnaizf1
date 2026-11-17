import asyncio
import logging
import re
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Path, Query, Request

from config.cache import fetch_with_coalescing, get_advanced_cache
from config.limiter import limiter
from services.fastf1_safe import MAX_ROUND, MAX_SEASON, MIN_SEASON
from services.telemetry_service import (
    get_telemetry_drivers_list,
    process_telemetry_compare,
)

router = APIRouter()

MAX_TELEMETRY_DRIVERS = 10
DRIVER_CODE_RE = re.compile(r"^[A-Za-z]{3}$")


def _cacheable_telemetry(payload: Any) -> bool:
    return isinstance(payload, dict) and bool(payload.get("telemetry"))


@router.get("/api/telemetry/{year}/{round_number}")
@limiter.limit("100/minute")
async def get_telemetry_compare(
    request: Request,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    round_number: int = Path(..., ge=1, le=MAX_ROUND),
    drivers: str = Query("VER,NOR", max_length=60),
    lap: Optional[int] = Query(None, ge=1, le=100),
):
    raw_tokens = [d.strip() for d in drivers.split(",") if d.strip()]
    if any(not DRIVER_CODE_RE.fullmatch(token) for token in raw_tokens):
        raise HTTPException(
            status_code=422,
            detail="Invalid driver code; each driver must be a 3-letter abbreviation.",
        )

    driver_list = list(dict.fromkeys(token.upper() for token in raw_tokens))[
        :MAX_TELEMETRY_DRIVERS
    ]

    if not driver_list:
        return {
            "drivers": [],
            "driver_info": {},
            "telemetry": [],
            "unavailable_drivers": [],
            "unavailable_reasons": {},
            "message": "No drivers were selected for comparison.",
        }

    cache_file = (
        f"telemetry_v2_{year}_{round_number}_{'_'.join(driver_list)}_lap{lap}.json"
    )
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file, 24)
    if cached_data:
        logging.info("[Telemetry] Serving cached payload.")
        return cached_data

    async def _compute():
        return await asyncio.to_thread(
            process_telemetry_compare, year, round_number, driver_list, lap
        )

    try:
        return await fetch_with_coalescing(
            cache_file,
            _compute,
            hours=24,
            should_cache=_cacheable_telemetry,
        )
    except Exception as e:
        logging.error(f"Error processing telemetry: {e}", exc_info=True)
        return {
            "drivers": [],
            "driver_info": {},
            "telemetry": [],
            "unavailable_drivers": driver_list,
            "unavailable_reasons": {
                d: "Telemetry could not be processed for this session."
                for d in driver_list
            },
        }


@router.get("/api/telemetry-drivers/{year}/{round_number}")
@limiter.limit("200/minute")
async def get_telemetry_drivers(
    request: Request,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    round_number: int = Path(..., ge=1, le=MAX_ROUND),
):
    cache_file = f"telemetry_drivers_{year}_{round_number}.json"
    cached = await asyncio.to_thread(get_advanced_cache, cache_file, 24)
    if cached:
        return cached

    async def _compute():
        return await asyncio.to_thread(get_telemetry_drivers_list, year, round_number)

    try:
        res = await fetch_with_coalescing(
            cache_file,
            _compute,
            hours=24,
            should_cache=lambda val: isinstance(val, list) and len(val) > 0,
        )
        return res or []
    except Exception as e:
        logging.error(f"Error getting telemetry drivers: {e}", exc_info=True)
        return []
