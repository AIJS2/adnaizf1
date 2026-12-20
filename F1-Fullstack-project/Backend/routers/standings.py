import asyncio
import os

from fastapi import APIRouter, Path, Request

from config.cache import fetch_with_coalescing, get_advanced_cache, is_cacheable_payload
from config.limiter import limiter
from routers.championship import (
    _is_stale_championship_cache,
    load_championship_standings,
)
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.standings_db import (
    get_championship_from_db,
    get_constructor_standings_from_db,
    get_driver_standings_from_db,
)

router = APIRouter(prefix="/api/standings", tags=["standings"])


def _cacheable(payload) -> bool:
    """Only cache successful payloads with non-empty standings or pre-season status."""
    if not is_cacheable_payload(payload):
        return False
    if isinstance(payload, dict) and payload.get("source") == "fallback":
        return bool(payload.get("drivers") or payload.get("teams"))
    return True


def _is_standings_older_than_championship(cache_file: str, year: int) -> bool:
    """Bypass standings cache when championship cache is stale or updated more recently."""
    from config.cache import _read_cache_with_timestamp, get_championship_cache_filename

    _, standings_ts = _read_cache_with_timestamp(cache_file)
    champ_payload, champ_ts = _read_cache_with_timestamp(
        get_championship_cache_filename(year)
    )
    if _is_stale_championship_cache(champ_payload, year):
        return True
    return (
        standings_ts is not None
        and champ_ts is not None
        and (champ_ts - standings_ts) > 1.0
    )


@router.get("/{year}")
@limiter.limit("100/minute")
async def get_all_standings(
    request: Request, year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON)
):
    """Fetch complete F1 standings (Drivers & Constructors), coalesced and cached."""
    cache_file = f"standings_all_{year}.json"
    cached = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached and not await asyncio.to_thread(
        _is_standings_older_than_championship, cache_file, year
    ):
        return cached

    use_sqlite_primary = os.getenv("USE_SQLITE_STANDINGS", "").lower() == "true"

    async def _fetch():
        if use_sqlite_primary:
            db_data = await asyncio.to_thread(get_championship_from_db, year)
            if db_data:
                return db_data
        champ = await load_championship_standings(year)
        if isinstance(champ, dict) and (
            champ.get("drivers") or champ.get("teams") or champ.get("status") == "pre_season"
        ):
            return champ
        db_fallback = await asyncio.to_thread(get_championship_from_db, year)
        return db_fallback or champ

    return await fetch_with_coalescing(
        cache_file,
        _fetch,
        should_cache=_cacheable,
        skip_initial_read=True,
        force_recompute=bool(cached),
    )


@router.get("/drivers/{year}")
@limiter.limit("100/minute")
async def get_driver_standings(
    request: Request, year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON)
):
    """Fetch Driver Championship standings (cached & coalesced)."""
    cache_file = f"standings_drivers_{year}.json"
    cached = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached and not await asyncio.to_thread(
        _is_standings_older_than_championship, cache_file, year
    ):
        return cached

    use_sqlite_primary = os.getenv("USE_SQLITE_STANDINGS", "").lower() == "true"

    async def _fetch():
        if use_sqlite_primary:
            drivers = await asyncio.to_thread(get_driver_standings_from_db, year)
            if drivers:
                return {"year": year, "drivers": drivers, "source": "sqlite_database"}

        champ = await load_championship_standings(year)
        drivers_list = champ.get("drivers", []) if isinstance(champ, dict) else []
        if drivers_list:
            return {"year": year, "drivers": drivers_list, "source": "fastf1"}

        db_drivers = await asyncio.to_thread(get_driver_standings_from_db, year)
        if db_drivers:
            return {"year": year, "drivers": db_drivers, "source": "sqlite_database"}
        return {"year": year, "drivers": drivers_list, "source": "fallback"}

    return await fetch_with_coalescing(
        cache_file,
        _fetch,
        should_cache=_cacheable,
        skip_initial_read=True,
        force_recompute=bool(cached),
    )


@router.get("/constructors/{year}")
@limiter.limit("100/minute")
async def get_constructor_standings(
    request: Request, year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON)
):
    """Fetch Constructors Championship standings (cached & coalesced)."""
    cache_file = f"standings_constructors_{year}.json"
    cached = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached and not await asyncio.to_thread(
        _is_standings_older_than_championship, cache_file, year
    ):
        return cached

    use_sqlite_primary = os.getenv("USE_SQLITE_STANDINGS", "").lower() == "true"

    async def _fetch():
        if use_sqlite_primary:
            teams = await asyncio.to_thread(get_constructor_standings_from_db, year)
            if teams:
                return {"year": year, "teams": teams, "source": "sqlite_database"}

        champ = await load_championship_standings(year)
        teams_list = champ.get("teams", []) if isinstance(champ, dict) else []
        if teams_list:
            return {"year": year, "teams": teams_list, "source": "fastf1"}

        db_teams = await asyncio.to_thread(get_constructor_standings_from_db, year)
        if db_teams:
            return {"year": year, "teams": db_teams, "source": "sqlite_database"}
        return {"year": year, "teams": teams_list, "source": "fallback"}

    return await fetch_with_coalescing(
        cache_file,
        _fetch,
        should_cache=_cacheable,
        skip_initial_read=True,
        force_recompute=bool(cached),
    )
