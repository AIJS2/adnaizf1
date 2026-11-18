"""Async CLI cache warmer for the F1 API."""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from dotenv import load_dotenv  # noqa: E402

if os.getenv("ENVIRONMENT", "").strip().lower() not in ("test", "testing"):
    load_dotenv(encoding="utf-8-sig")

from config.cache import (  # noqa: E402
    get_advanced_cache_swr,
    get_championship_cache_filename,
    get_races_cache_filename,
)
from services.championship_service import compute_fastf1_championship  # noqa: E402
from services.races_service import compute_fastf1_all_races  # noqa: E402
from services.telemetry_service import (  # noqa: E402
    get_telemetry_drivers_list,
    process_telemetry_compare,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("warm_cache")

DEFAULT_SEASON = 2026
DEFAULT_CONCURRENCY = 3
HOT_TELEMETRY_ROUNDS = [1, 2, 3]


async def _fetch_races(year: int) -> dict | list:
    async def _fetch():
        return await asyncio.to_thread(compute_fastf1_all_races, year)

    data, state = await get_advanced_cache_swr(get_races_cache_filename(year), _fetch)
    if data is None:
        return {"error": f"races warm failed ({state})"}
    return data


async def _fetch_standings(year: int) -> dict:
    async def _fetch():
        return await asyncio.to_thread(compute_fastf1_championship, year)

    data, state = await get_advanced_cache_swr(
        get_championship_cache_filename(year), _fetch
    )
    if data is None:
        return {"error": f"standings warm failed ({state})"}
    return data


def _extract_driver_codes(drivers: list) -> list[str]:
    abbrs: list[str] = []
    for entry in drivers or []:
        raw_code = (
            entry.get("abbreviation") or entry.get("driver") or entry.get("code")
            if isinstance(entry, dict)
            else entry
        )
        code = str(raw_code or "").strip().upper()
        if code and code not in abbrs:
            abbrs.append(code)
    return abbrs


async def _warm_top_telemetry(year: int, round_number: int) -> dict:
    drivers = await asyncio.to_thread(get_telemetry_drivers_list, year, round_number)
    default_pair = _extract_driver_codes(drivers)[:2]
    if not default_pair:
        log.info(f"No driver list for {year} R{round_number}; skipping telemetry warm.")
        return {"skipped": True, "year": year, "round": round_number}

    cache_file = (
        f"telemetry_v2_{year}_{round_number}_{'_'.join(default_pair)}_lapNone.json"
    )

    async def _fetch():
        return await asyncio.to_thread(
            process_telemetry_compare, year, round_number, default_pair, None
        )

    data, state = await get_advanced_cache_swr(
        cache_file,
        _fetch,
        should_cache=lambda val: isinstance(val, dict) and bool(val.get("telemetry")),
    )
    log.info(f"Telemetry warm R{round_number} pair={default_pair} state={state}")
    return data or {"error": f"telemetry warm failed ({state})"}


async def main(args: argparse.Namespace) -> None:
    year = args.year
    concurrency = args.concurrency
    log.info(f"Warming cache for season {year} (concurrency={concurrency})")

    semaphore = asyncio.Semaphore(concurrency)

    async def _bounded(coro):
        async with semaphore:
            return await coro

    results1 = await asyncio.gather(
        _bounded(_fetch_races(year)),
        _bounded(_fetch_standings(year)),
        return_exceptions=True,
    )
    for label, res in zip(["races", "standings"], results1, strict=True):
        if isinstance(res, Exception):
            log.error(f"{label} warm failed: {res}")
        else:
            log.info(f"{label} warm OK")

    hot_jobs = [_bounded(_warm_top_telemetry(year, r)) for r in HOT_TELEMETRY_ROUNDS]
    results2 = await asyncio.gather(*hot_jobs, return_exceptions=True)
    ok = sum(1 for r in results2 if not isinstance(r, Exception))
    log.info(f"Telemetry warm: {ok}/{len(hot_jobs)} hot rounds succeeded")
    log.info(f"Warm-cache run complete for {year}.")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Pre-populate the F1 API cache.")
    parser.add_argument(
        "--year",
        type=int,
        default=DEFAULT_SEASON,
        help="Season to warm (default 2026).",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=DEFAULT_CONCURRENCY,
        help="Max parallel background fetches (default 3).",
    )
    return parser


if __name__ == "__main__":
    args = build_parser().parse_args()
    asyncio.run(main(args))
