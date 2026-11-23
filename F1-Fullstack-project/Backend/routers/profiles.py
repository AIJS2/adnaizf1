import asyncio
from fastapi import APIRouter, Path, Request, Response

from config.limiter import limiter
from routers.championship import load_championship_standings
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.profiles_service import process_driver_profile, process_team_profile

router = APIRouter()

SLUG_PATTERN = r"^[A-Za-z0-9_\-\s\u00C0-\u024F]+$"
_NO_STORE = "no-cache, no-store, must-revalidate"


def _season_has_no_standings(champ_data) -> bool:
    """True when the championship payload carries no standings at all."""
    if not isinstance(champ_data, dict):
        return True
    if champ_data.get("error"):
        return True
    return not champ_data.get("drivers") and not champ_data.get("teams")


@router.get("/api/driver/{year}/{driver_id}")
@limiter.limit("200/minute")
async def get_driver_profile(
    request: Request,
    response: Response,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    driver_id: str = Path(..., min_length=1, max_length=64, pattern=SLUG_PATTERN),
):
    champ_data = await load_championship_standings(year)
    if _season_has_no_standings(champ_data):
        response.headers["Cache-Control"] = _NO_STORE
        return {"error": f"Driver '{driver_id}' not found in {year} season."}

    result = await asyncio.to_thread(process_driver_profile, champ_data, year, driver_id)
    if isinstance(result, dict) and "error" in result:
        response.headers["Cache-Control"] = _NO_STORE
    return result


@router.get("/api/team/{year}/{team_id}")
@limiter.limit("200/minute")
async def get_team_profile(
    request: Request,
    response: Response,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
    team_id: str = Path(..., min_length=1, max_length=64, pattern=SLUG_PATTERN),
):
    champ_data = await load_championship_standings(year)
    if _season_has_no_standings(champ_data):
        response.headers["Cache-Control"] = _NO_STORE
        return {"error": f"Team '{team_id}' not found in {year} season."}

    result = await asyncio.to_thread(process_team_profile, champ_data, year, team_id)
    if isinstance(result, dict) and "error" in result:
        response.headers["Cache-Control"] = _NO_STORE
    return result
