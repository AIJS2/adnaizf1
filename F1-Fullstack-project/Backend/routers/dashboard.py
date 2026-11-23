import asyncio
import logging
from typing import Any

from fastapi import APIRouter, Path, Request, Response

from config.cache import (
    _read_cache,
    fetch_with_coalescing,
    get_advanced_cache,
    get_championship_cache_filename,
    get_dashboard_cache_filename,
    is_cacheable_payload,
)
from config.limiter import limiter
from services.championship_service import (
    ensure_championship_countback,
    standings_sort_key,
)
from services.dashboard_service import compute_fastf1_dashboard
from services.fastf1_safe import MAX_SEASON, MIN_SEASON
from services.scraper import apply_f1_official_standings

router = APIRouter()


def _reconcile_cached_dashboard(payload: Any, year: int) -> Any:
    """Backfill wins/podiums/countback on legacy cached dashboard payloads from championship cache."""
    if not isinstance(payload, dict):
        return payload
    drivers = payload.get("driver_standings")
    teams = payload.get("team_standings")
    needs_driver_meta = isinstance(drivers, list) and any(
        isinstance(d, dict) and ("wins" not in d or "countback" not in d)
        for d in drivers
    )
    needs_team_meta = isinstance(teams, list) and any(
        isinstance(t, dict) and ("countback" not in t or "podiums" not in t)
        for t in teams
    )
    if not needs_driver_meta and not needs_team_meta:
        return payload

    champ_raw = _read_cache(get_championship_cache_filename(year))
    if not isinstance(champ_raw, dict):
        return payload
    champ = ensure_championship_countback(champ_raw)
    champ_drivers = {
        str(d.get("name", "")).strip().lower(): d
        for d in (champ.get("drivers") or [])
        if isinstance(d, dict)
    }
    champ_teams = {
        str(t.get("name", "")).strip().lower(): t
        for t in (champ.get("teams") or [])
        if isinstance(t, dict)
    }

    updated = dict(payload)
    if isinstance(drivers, list) and drivers and champ_drivers:
        merged_drivers = []
        for d in drivers:
            if not isinstance(d, dict):
                continue
            rec = dict(d)
            meta = champ_drivers.get(str(rec.get("name", "")).strip().lower())
            if meta:
                rec.setdefault("wins", int(meta.get("wins") or 0))
                rec.setdefault("podiums", int(meta.get("podiums") or 0))
                rec.setdefault("countback", list(meta.get("countback") or []))
                rec.setdefault("points_last_race", round(float(meta.get("points_last_race") or 0.0), 2))
            merged_drivers.append(rec)
        merged_drivers = sorted(merged_drivers, key=standings_sort_key, reverse=True)
        for idx, rec in enumerate(merged_drivers):
            rec["position"] = idx + 1
        updated["driver_standings"] = merged_drivers

    if isinstance(teams, list) and teams and champ_teams:
        merged_teams = []
        for t in teams:
            if not isinstance(t, dict):
                continue
            rec = dict(t)
            meta = champ_teams.get(str(rec.get("name", "")).strip().lower())
            if meta:
                rec.setdefault("wins", int(meta.get("wins") or 0))
                rec.setdefault("podiums", int(meta.get("podiums") or 0))
                rec.setdefault("countback", list(meta.get("countback") or []))
            merged_teams.append(rec)
        merged_teams = sorted(merged_teams, key=standings_sort_key, reverse=True)
        for idx, rec in enumerate(merged_teams):
            rec["position"] = idx + 1
        updated["team_standings"] = merged_teams

    return updated


def _parse_dashboard_date_utc(raw: object):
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


def _is_stale_dashboard_cache(cached_data: object, year: int) -> bool:
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    if year != now.year or not isinstance(cached_data, dict):
        return False
    cutoff = now - timedelta(hours=6)

    next_evt = cached_data.get("next_race_event")
    if isinstance(next_evt, dict):
        dt = _parse_dashboard_date_utc(next_evt.get("date"))
        if dt is not None and dt < cutoff:
            return True

    analytics = cached_data.get("race_analytics")
    if isinstance(analytics, list):
        for race in analytics:
            if not isinstance(race, dict):
                continue
            status = str(race.get("status") or "").strip().lower()
            if status not in ("upcoming", "scheduled", "ongoing"):
                continue
            dt = _parse_dashboard_date_utc(race.get("date"))
            if dt is not None and dt < cutoff:
                return True
    return False


@router.get("/api/dashboard/{year}")
@limiter.limit("100/minute")
async def get_dashboard_data(
    request: Request,
    response: Response,
    year: int = Path(..., ge=MIN_SEASON, le=MAX_SEASON),
):
    cache_file = get_dashboard_cache_filename(year)
    cached_data = await asyncio.to_thread(get_advanced_cache, cache_file)
    if cached_data and not _is_stale_dashboard_cache(cached_data, year):
        logging.info("[Dashboard] Serving data from cache.")
        return await asyncio.to_thread(_reconcile_cached_dashboard, cached_data, year)
    if cached_data:
        logging.info(f"[Dashboard] Stale cache detected for {year}; recomputing.")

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
        force_recompute=bool(cached_data),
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
