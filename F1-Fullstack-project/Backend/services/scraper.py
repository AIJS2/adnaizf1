import asyncio
import json
import logging
import os
import tempfile
import time
import unicodedata
from typing import Optional

import httpx
from bs4 import BeautifulSoup

from services.championship_service import standings_sort_key

SCRAPE_CACHE_TTL_HOURS = int(os.environ.get("F1_SCRAPE_CACHE_TTL_HOURS", "24"))
_MAX_SCRAPE_HTML_CHARS = 2_000_000
_ALLOWED_SCRAPER_HOSTS = frozenset({"www.formula1.com", "formula1.com"})
_SCRAPER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
}
_scraper_client: Optional[httpx.AsyncClient] = None


async def _validate_scraper_redirect(response: httpx.Response) -> None:
    if response.is_redirect and "location" in response.headers:
        next_url = response.url.join(response.headers["location"])
        host = (next_url.host or "").rstrip(".").lower()
        if next_url.scheme != "https" or host not in _ALLOWED_SCRAPER_HOSTS:
            raise httpx.UnsupportedProtocol(
                f"Blocked redirect to untrusted host: {host or 'unknown'}"
            )


async def _read_bounded_html(
    client: httpx.AsyncClient, url: str, max_bytes: int = _MAX_SCRAPE_HTML_CHARS
) -> str:
    async with client.stream("GET", url) as resp:
        resp.raise_for_status()
        chunks: list[bytes] = []
        total = 0
        async for chunk in resp.aiter_bytes():
            total += len(chunk)
            if total > max_bytes:
                raise ValueError(f"Scraped HTML exceeds {max_bytes} bytes safety cap")
            chunks.append(chunk)
        return b"".join(chunks).decode(resp.encoding or "utf-8", errors="replace")


def _get_scraper_client() -> httpx.AsyncClient:
    global _scraper_client
    if _scraper_client is None or _scraper_client.is_closed:
        _scraper_client = httpx.AsyncClient(
            timeout=10.0,
            follow_redirects=True,
            max_redirects=5,
            headers=_SCRAPER_HEADERS,
            event_hooks={"response": [_validate_scraper_redirect]},
        )
    return _scraper_client


async def close_scraper_client() -> None:
    global _scraper_client
    if _scraper_client is not None and not _scraper_client.is_closed:
        await _scraper_client.aclose()
    _scraper_client = None

FALLBACK_DIR = os.environ.get(
    "F1_SCRAPE_FALLBACK_DIR",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache"),
)

# Explicit list of FIA driver abbreviations across 2018-2027 seasons.
KNOWN_DRIVER_ABBREVIATIONS = frozenset(
    {
        "AIT",
        "ALB",
        "ALO",
        "ANT",
        "ARO",
        "BEA",
        "BOR",
        "BOT",
        "BRO",
        "CAM",
        "COL",
        "DEV",
        "DOO",
        "DRU",
        "ERI",
        "FIT",
        "GAS",
        "GIO",
        "GRO",
        "HAD",
        "HAM",
        "HAR",
        "HIR",
        "HUL",
        "KUB",
        "KVY",
        "LAT",
        "LAW",
        "LEC",
        "LIN",
        "MAG",
        "MAZ",
        "MSC",
        "NOR",
        "OCO",
        "PER",
        "PIA",
        "POU",
        "RAI",
        "RIC",
        "RUS",
        "SAI",
        "SAR",
        "SCH",
        "SHW",
        "SIR",
        "STR",
        "TSU",
        "VAN",
        "VER",
        "VET",
        "ZHO",
    }
)

_DRIVER_NAME_ALIASES = {
    "kimi antonelli": "andrea kimi antonelli",
    "andrea kimi antonelli": "andrea kimi antonelli",
    "guanyu zhou": "zhou guanyu",
}

_TEAM_NAME_ALIASES = {
    "red bull": "red bull racing",
    "red bull racing honda rbpt": "red bull racing",
    "oracle red bull racing": "red bull racing",
    "rb": "racing bulls",
    "rb honda rbpt": "racing bulls",
    "rb f1 team": "racing bulls",
    "visa cash app rb": "racing bulls",
    "racing bulls f1 team": "racing bulls",
    "alphatauri": "alphatauri",
    "scuderia alphatauri": "alphatauri",
    "haas": "haas f1 team",
    "moneygram haas f1 team": "haas f1 team",
    "alpine": "alpine f1 team",
    "alpine renault": "alpine f1 team",
    "bwt alpine f1 team": "alpine f1 team",
    "kick sauber": "sauber",
    "stake f1 team kick sauber": "sauber",
    "alfa romeo": "alfa romeo",
    "alfa romeo ferrari": "alfa romeo",
    "aston martin aramco": "aston martin",
    "aston martin aramco mercedes": "aston martin",
    "williams racing": "williams",
    "williams mercedes": "williams",
    "mclaren mercedes": "mclaren",
    "mclaren formula 1 team": "mclaren",
    "scuderia ferrari": "ferrari",
    "mercedes amg petronas": "mercedes",
    "cadillac": "cadillac f1 team",
    "cadillac formula 1 team": "cadillac f1 team",
    "audi": "audi",
    "audi f1 team": "audi",
    "audi revolut f1 team": "audi",
}


def _normalize_key(value: str, aliases: dict[str, str]) -> str:
    folded = (
        unicodedata.normalize("NFKD", str(value or ""))
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    cleaned = " ".join(
        "".join(ch if ch.isalnum() else " " for ch in folded.lower()).split()
    )
    return aliases.get(cleaned, cleaned)


def strip_driver_abbreviation(raw_name: str) -> str:
    """Remove a trailing driver abbreviation, but only a real one."""
    if len(raw_name) <= 3:
        return raw_name
    suffix = raw_name[-3:]
    if suffix.isupper() and suffix in KNOWN_DRIVER_ABBREVIATIONS:
        return raw_name[:-3].strip()
    return raw_name


def _coerce_valid_year(year: object) -> Optional[int]:
    if isinstance(year, bool):
        return None
    try:
        year_int = int(year)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return year_int if 1950 <= year_int <= 2100 else None


def _fallback_candidates(year: int):
    """Paths to probe for the on-disk fallback snapshot, best-first."""
    year_int = _coerce_valid_year(year)
    if year_int is None:
        return []
    filename = f"f1_official_standings_{year_int}.json"
    return [
        os.path.join(FALLBACK_DIR, filename),
        os.path.join(os.getcwd(), "Backend", "cache", filename),
        filename,
    ]


def _load_fallback(year: int, *, allow_stale: bool = False):
    """Load the fallback snapshot if present (and fresh unless allow_stale=True)."""
    for path in _fallback_candidates(year):
        try:
            if not os.path.exists(path):
                continue
            age_hours = (time.time() - os.path.getmtime(path)) / 3600.0
            if not allow_stale and age_hours > SCRAPE_CACHE_TTL_HOURS:
                logging.warning(
                    f"Fallback snapshot {path} is stale ({age_hours:.1f}h > "
                    f"{SCRAPE_CACHE_TTL_HOURS}h); ignoring."
                )
                continue
            with open(path, "r", encoding="utf-8") as f:
                official = json.load(f)
            logging.info(
                f"Using fallback standings from {path} ({age_hours:.1f}h old)."
            )
            return official.get("teams", {}), official.get("drivers", {})
        except Exception as e:
            logging.warning(f"Could not read fallback snapshot {path}: {e}")
    return None, None


def _write_fallback(year: int, teams: dict, drivers: dict) -> None:
    """Persist a fresh non-empty scrape atomically."""
    if not teams or not drivers:
        return
    tmp_path: Optional[str] = None
    try:
        os.makedirs(FALLBACK_DIR, exist_ok=True)
        path = os.path.join(FALLBACK_DIR, f"f1_official_standings_{year}.json")
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=FALLBACK_DIR,
            prefix=f".f1_official_standings_{year}.",
            suffix=".tmp",
            delete=False,
        ) as tmp_file:
            tmp_path = tmp_file.name
            json.dump({"year": year, "teams": teams, "drivers": drivers}, tmp_file)
        os.replace(tmp_path, path)
        logging.info(f"Wrote fallback standings snapshot to {path}")
    except Exception as e:
        logging.warning(f"Could not write fallback standings snapshot: {e}")
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _parse_scraped_tables(teams_html: str, drivers_html: str) -> tuple[dict, dict]:
    official_teams: dict[str, float] = {}
    official_drivers: dict[str, float] = {}

    soup_teams = BeautifulSoup(teams_html, "html.parser")
    table_teams = soup_teams.find("table")
    if table_teams:
        for row in table_teams.find_all("tr")[1:]:
            cols = row.find_all(["th", "td"])
            if len(cols) >= 3:
                t_name = cols[1].text.strip()
                try:
                    t_points = float(cols[2].text.strip())
                except ValueError:
                    continue
                official_teams[t_name] = t_points

    soup_drv = BeautifulSoup(drivers_html, "html.parser")
    table_drv = soup_drv.find("table")
    if table_drv:
        for row in table_drv.find_all("tr")[1:]:
            cols = row.find_all(["th", "td"])
            if len(cols) >= 5:
                d_name = cols[1].text.strip().replace("\xa0", " ")
                d_name = strip_driver_abbreviation(d_name)
                try:
                    d_points = float(cols[4].text.strip())
                except ValueError:
                    continue
                official_drivers[d_name] = d_points

    return official_teams, official_drivers


async def apply_f1_official_standings(data: dict) -> dict:
    year = _coerce_valid_year(data.get("year"))
    if year is None:
        return data

    official_drivers: dict[str, float] = {}
    official_teams: dict[str, float] = {}

    cached_teams, cached_drivers = await asyncio.to_thread(_load_fallback, year)
    if cached_teams and cached_drivers:
        official_teams = cached_teams
        official_drivers = cached_drivers
    else:
        try:
            client = _get_scraper_client()
            teams_html, drv_html = await asyncio.gather(
                _read_bounded_html(
                    client, f"https://www.formula1.com/en/results/{year}/team"
                ),
                _read_bounded_html(
                    client, f"https://www.formula1.com/en/results/{year}/drivers"
                ),
            )

            official_teams, official_drivers = await asyncio.to_thread(
                _parse_scraped_tables, teams_html, drv_html
            )

            if official_teams and official_drivers:
                logging.info(
                    f"Live Scrape F1.com Success! Drivers: {len(official_drivers)}, Teams: {len(official_teams)}"
                )
                await asyncio.to_thread(
                    _write_fallback, year, official_teams, official_drivers
                )
            else:
                logging.warning(
                    f"Live Scrape F1.com returned empty tables for {year}; checking stale fallback."
                )
                fallback_teams, fallback_drivers = await asyncio.to_thread(
                    lambda: _load_fallback(year, allow_stale=True)
                )
                if fallback_teams or fallback_drivers:
                    official_teams = fallback_teams or official_teams
                    official_drivers = fallback_drivers or official_drivers

        except Exception as e:
            logging.error(
                f"Live Scrape failed for {year}, trying local fallback. Error: {e}",
                exc_info=True,
            )
            fallback_teams, fallback_drivers = await asyncio.to_thread(
                lambda: _load_fallback(year, allow_stale=True)
            )
            if fallback_teams is not None or fallback_drivers is not None:
                official_teams = fallback_teams or official_teams
                official_drivers = fallback_drivers or official_drivers
            else:
                logging.error(
                    f"No usable fallback standings for {year} in any of: "
                    f"{_fallback_candidates(year)}"
                )

    if not official_teams and not official_drivers:
        data["standings_source"] = "fastf1"
        return data

    norm_teams = {
        _normalize_key(k, _TEAM_NAME_ALIASES): v for k, v in official_teams.items()
    }
    norm_drivers = {
        _normalize_key(strip_driver_abbreviation(k), _DRIVER_NAME_ALIASES): v
        for k, v in official_drivers.items()
    }

    def _lookup_team_points(name: str) -> Optional[float]:
        if name in official_teams:
            return official_teams[name]
        return norm_teams.get(_normalize_key(name, _TEAM_NAME_ALIASES))

    def _lookup_driver_points(name: str) -> Optional[float]:
        if name in official_drivers:
            return official_drivers[name]
        return norm_drivers.get(
            _normalize_key(strip_driver_abbreviation(name), _DRIVER_NAME_ALIASES)
        )

    applied = False

    try:
        if "team_standings" in data:
            for t in data["team_standings"]:
                pts = _lookup_team_points(t["name"])
                if pts is not None:
                    t["points"] = round(float(pts), 2)
                    applied = True
            data["team_standings"] = sorted(
                data["team_standings"],
                key=standings_sort_key,
                reverse=True,
            )
            for i, t in enumerate(data["team_standings"]):
                t["position"] = i + 1

        if "driver_standings" in data:
            for d in data["driver_standings"]:
                pts = _lookup_driver_points(d["name"])
                if pts is not None:
                    d["points"] = round(float(pts), 2)
                    applied = True
            data["driver_standings"] = sorted(
                data["driver_standings"],
                key=standings_sort_key,
                reverse=True,
            )
            for i, d in enumerate(data["driver_standings"]):
                d["position"] = i + 1

        if "teams" in data:
            for t in data["teams"]:
                pts = _lookup_team_points(t["name"])
                if pts is not None:
                    t["points"] = round(float(pts), 2)
                    applied = True
            data["teams"] = sorted(
                data["teams"],
                key=standings_sort_key,
                reverse=True,
            )
            for i, t in enumerate(data["teams"]):
                t["position"] = i + 1

        if "drivers" in data:
            for d in data["drivers"]:
                pts = _lookup_driver_points(d["name"])
                if pts is not None:
                    d["points"] = round(float(pts), 2)
                    applied = True
            data["drivers"] = sorted(
                data["drivers"],
                key=standings_sort_key,
                reverse=True,
            )
            for i, d in enumerate(data["drivers"]):
                d["position"] = i + 1

    except Exception as e:
        logging.error(f"Failed to apply official standings: {e}", exc_info=True)
        applied = False

    data["standings_source"] = "fastf1+official_overlay" if applied else "fastf1"
    return data
