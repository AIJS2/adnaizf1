#!/usr/bin/env python3
"""Download official 2026 F1 driver cutouts and constructor car renders into frontend/public/assets."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DRIVERS_DIR = ROOT / "frontend" / "public" / "assets" / "drivers"
DRIVERS_FRONT_DIR = ROOT / "frontend" / "public" / "assets" / "drivers-front"
DRIVERS_LEFT_DIR = ROOT / "frontend" / "public" / "assets" / "drivers-left"
DRIVERS_HEADSHOT_DIR = ROOT / "frontend" / "public" / "assets" / "drivers-headshot"
CARS_DIR = ROOT / "frontend" / "public" / "assets" / "cars"

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36"

DRIVER_ASSET_MAP: dict[str, tuple[str, str]] = {
    "ANT": ("mercedes", "andant01"),
    "RUS": ("mercedes", "georus01"),
    "LEC": ("ferrari", "chalec01"),
    "HAM": ("ferrari", "lewham01"),
    "VER": ("redbullracing", "maxver01"),
    "HAD": ("redbullracing", "isahad01"),
    "NOR": ("mclaren", "lannor01"),
    "PIA": ("mclaren", "oscpia01"),
    "ALO": ("astonmartin", "feralo01"),
    "STR": ("astonmartin", "lanstr01"),
    "GAS": ("alpine", "piegas01"),
    "COL": ("alpine", "fracol01"),
    "ALB": ("williams", "alealb01"),
    "SAI": ("williams", "carsai01"),
    "LAW": ("racingbulls", "lialaw01"),
    "LIN": ("racingbulls", "arvlin01"),
    "TSU": ("racingbulls", "yuktsu01"),
    "BEA": ("haasf1team", "olibea01"),
    "CAM": ("haasf1team", "rafcam01"),
    "OCO": ("haasf1team", "estoco01"),
    "HIR": ("haasf1team", "ryohir01"),
    "HUL": ("audi", "nichul01"),
    "BOR": ("audi", "gabbor01"),
    "PER": ("cadillac", "serper01"),
    "BOT": ("cadillac", "valbot01"),
}

CAR_ASSET_MAP: dict[str, str] = {
    "mercedes": "mercedes",
    "ferrari": "ferrari",
    "red-bull": "redbullracing",
    "mclaren": "mclaren",
    "aston-martin": "astonmartin",
    "alpine": "alpine",
    "williams": "williams",
    "racing-bulls": "racingbulls",
    "haas": "haasf1team",
    "audi": "audi",
    "cadillac": "cadillac",
}


def _is_valid_webp(data: bytes) -> bool:
    return len(data) > 2048 and data[:4] == b"RIFF" and b"WEBP" in data[:16]


def _download_webp(url: str, dest: Path, force: bool = False) -> tuple[bool, int]:
    if not force and dest.exists():
        existing = dest.read_bytes()
        if _is_valid_webp(existing):
            return False, len(existing)

    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as resp:
        if resp.status != 200:
            raise RuntimeError(f"HTTP {resp.status} for {url}")
        data = resp.read()

    if not _is_valid_webp(data):
        raise RuntimeError(f"Invalid WebP payload ({len(data)} bytes) for {url}")

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return True, len(data)


def _download_with_fallback(urls: list[str], dest: Path, force: bool = False) -> tuple[bool, int]:
    last_exc: Exception | None = None
    for url in urls:
        try:
            return _download_webp(url, dest, force=force)
        except (urllib.error.URLError, RuntimeError, OSError) as exc:
            last_exc = exc
    assert last_exc is not None
    raise last_exc


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="Re-download existing valid WebP assets")
    args = parser.parse_args(argv)

    failures: list[str] = []
    downloaded = 0
    skipped = 0
    total_bytes = 0

    for code, (team_slug, driver_id) in DRIVER_ASSET_MAP.items():
        base_path = f"v1740000001/common/f1/2026/{team_slug}/{driver_id}/2026{team_slug}{driver_id}"
        specs = [
            (
                "right",
                [f"https://media.formula1.com/image/upload/c_lfill,w_640/q_auto/{base_path}right.webp"],
                DRIVERS_DIR / f"{code}.webp",
            ),
            (
                "front",
                [
                    f"https://media.formula1.com/image/upload/c_lfill,w_640/q_auto/{base_path}front.webp",
                    f"https://media.formula1.com/image/upload/c_lfill,w_640/q_auto/{base_path}right.webp",
                ],
                DRIVERS_FRONT_DIR / f"{code}.webp",
            ),
            (
                "left",
                [
                    f"https://media.formula1.com/image/upload/c_lfill,w_640/q_auto/{base_path}left.webp",
                    f"https://media.formula1.com/image/upload/c_lfill,w_640/q_auto/{base_path}right.webp",
                ],
                DRIVERS_LEFT_DIR / f"{code}.webp",
            ),
            (
                "headshot",
                [
                    f"https://media.formula1.com/image/upload/c_fill,w_256,h_256,g_face/q_auto/{base_path}front.webp",
                    f"https://media.formula1.com/image/upload/c_fill,w_256,h_256,g_face/q_auto/{base_path}right.webp",
                ],
                DRIVERS_HEADSHOT_DIR / f"{code}.webp",
            ),
        ]
        for label, urls, dest in specs:
            try:
                changed, size = _download_with_fallback(urls, dest, force=args.force)
                total_bytes += size
                if changed:
                    downloaded += 1
                else:
                    skipped += 1
            except (urllib.error.URLError, RuntimeError, OSError) as exc:
                failures.append(f"driver {code} ({label}): {exc}")

    for team_key, team_slug in CAR_ASSET_MAP.items():
        url = (
            f"https://media.formula1.com/image/upload/c_lfill,w_740/q_auto/"
            f"v1740000001/common/f1/2026/{team_slug}/"
            f"2026{team_slug}carright.webp"
        )
        dest = CARS_DIR / f"{team_key}.webp"
        try:
            changed, size = _download_webp(url, dest, force=args.force)
            total_bytes += size
            if changed:
                downloaded += 1
            else:
                skipped += 1
        except (urllib.error.URLError, RuntimeError, OSError) as exc:
            failures.append(f"car {team_key}: {exc}")

    print(
        f"ASSETS_DONE drivers={len(DRIVER_ASSET_MAP)} cars={len(CAR_ASSET_MAP)} "
        f"downloaded={downloaded} skipped={skipped} total_kb={total_bytes // 1024} "
        f"failures={len(failures)}"
    )
    if failures:
        for item in failures:
            print(f"ERROR: {item}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
