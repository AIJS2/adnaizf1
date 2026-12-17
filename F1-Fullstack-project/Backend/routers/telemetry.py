import asyncio
import logging
import re
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response

from config.cache import fetch_with_coalescing, get_advanced_cache
from config.limiter import limiter
from services.fastf1_safe import MAX_ROUND, MAX_SEASON, MIN_SEASON
from services.telemetry_service import (
    get_telemetry_drivers_list,
    process_telemetry_compare,
)

router = APIRouter()

MAX_TELEMETRY_DRIVERS = 5
_NO_STORE = "no-cache, no-store, must-revalidate"
DRIVER_CODE_RE = re.compile(r"^[A-Za-z]{3}$")


def _cacheable_telemetry(payload: Any) -> bool:
    return isinstance(payload, dict) and bool(payload.get("telemetry"))


def _canonicalize_driver_order(driver_list: list[str]) -> list[str]:
    """Keep driver_list[0] as delta reference while sorting comparison drivers."""
    if len(driver_list) <= 2:
        return list(driver_list)
    return [driver_list[0], *sorted(driver_list[1:])]


def _restore_driver_order(payload: Any, requested: list[str]) -> Any:
    if not isinstance(payload, dict) or "drivers" not in payload:
        return payload
    present = payload.get("drivers")
    if not isinstance(present, list) or len(present) <= 2:
        return payload
    present_set = set(present)
    ordered = [d for d in requested if d in present_set]
    for d in present:
        if d not in ordered:
            ordered.append(d)
    if ordered == present:
        return payload
    out = dict(payload)
    out["drivers"] = ordered
    return out


@router.get("/api/telemetry/{year}/{round_number}")
@limiter.limit("30/minute")
async def get_telemetry_compare(
    request: Request,
    response: Response,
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

    cache_drivers = _canonicalize_driver_order(driver_list)
    cache_file = (
        f"telemetry_v3_{year}_{round_number}_{'_'.join(cache_drivers)}_lap{lap}.json"
    )
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file, 24)
    if cached_data:
        logging.info("[Telemetry] Serving cached payload.")
        return _restore_driver_order(cached_data, driver_list)

    async def _compute():
        return await asyncio.to_thread(
            process_telemetry_compare, year, round_number, cache_drivers, lap
        )

    try:
        res = await fetch_with_coalescing(
            cache_file,
            _compute,
            hours=24,
            should_cache=_cacheable_telemetry,
            skip_initial_read=True,
        )
        if not _cacheable_telemetry(res):
            # Empty/partial result: don't let the browser or nginx pin it for
            # a day (past seasons otherwise get max-age=86400 from main.py).
            response.headers["Cache-Control"] = _NO_STORE
        return _restore_driver_order(res, driver_list)
    except Exception as e:
        logging.error(f"Error processing telemetry: {e}", exc_info=True)
        response.headers["Cache-Control"] = _NO_STORE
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
    response: Response,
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
            skip_initial_read=True,
        )
        if not res:
            response.headers["Cache-Control"] = _NO_STORE
        return res or []
    except Exception as e:
        logging.error(f"Error getting telemetry drivers: {e}", exc_info=True)
        response.headers["Cache-Control"] = _NO_STORE
        return []
