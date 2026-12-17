"""Lap telemetry built from OpenF1 when F1's timing archive has no car data.

Why this exists
---------------
FastF1 reads F1's official timing archive. For most 2026 rounds that archive
carries lap times for only a handful of sessions, and no per-car channels at
all. OpenF1 keeps `car_data` (speed/throttle/brake/gear/DRS) and `location`
(x/y) for those same sessions, so the Lap Telemetry tab can still draw real
traces instead of greeting every round with an empty state.

OpenF1 has no distance channel, so distance is integrated from speed at the
sample rate. Both channels come from the same F1 feed and are sampled several
times per second, which is exactly the resolution the charts need.

The frames built here use FastF1's column names (`Speed`, `Throttle`, `Brake`,
`nGear`, `DRS`, `Distance`, `Time`, `X`, `Y`) so the existing assembly code in
`telemetry_service` can consume either source unchanged.

Contract
--------
`collect()` returns None only when OpenF1 has no session for the round (the
caller then reports the honest "no telemetry anywhere" message). Otherwise it
returns frames plus per-driver reasons, so one driver's missing lap never hides
another driver's data.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import numpy as np

import pandas as pd

from config.cache import _CACHE_DIR, get_races_cache_filename
from services import openf1_service
from services.fastf1_safe import load_event_schedule
from services.spline_smooth import apply_smoothed_position
from services.canonical_circuits import interpolate_canonical_coords

logger = logging.getLogger(__name__)

# OpenF1 allows 3 requests/second. Spacing calls avoids the 429 retries that
# would otherwise dominate a 10-driver comparison.
_MIN_REQUEST_SPACING = 0.4
_throttle_lock = threading.Lock()
_last_request_at = 0.0


def _throttle() -> None:
    """Keep consecutive OpenF1 calls below the 3 req/s limit without sleeping under the lock."""
    global _last_request_at
    with _throttle_lock:
        now = time.monotonic()
        target = max(now, _last_request_at + _MIN_REQUEST_SPACING)
        _last_request_at = target
        wait = target - now
    if wait > 0:
        time.sleep(wait)


def _naive_utc(raw: Any) -> Optional[datetime]:
    """Parse an OpenF1 timestamp into a naive UTC datetime.

    OpenF1 timestamps arrive either naive or with a `+00:00` offset; the
    `date>` / `date<` filters accept the naive form without URL-encoding
    surprises.
    """
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%S.%f")


_CANONICAL_ROUND_LOCATIONS: dict[int, dict[int, str]] = {
    2026: {
        1: "Melbourne",
        2: "Shanghai",
        3: "Suzuka",
        4: "Miami Gardens",
        5: "Montréal",
        6: "Monte Carlo",
        7: "Barcelona",
        8: "Spielberg",
        9: "Silverstone",
        10: "Spa-Francorchamps",
        11: "Budapest",
        12: "Zandvoort",
        13: "Monza",
        14: "Madrid",
        15: "Baku",
        16: "Sakhir",
        17: "Marina Bay",
        18: "Austin",
        19: "Mexico City",
        20: "São Paulo",
        21: "Las Vegas",
        22: "Lusail",
        23: "Yas Marina",
    },
}


def _circuit_from_races_cache(year: int, round_number: int) -> Optional[str]:
    """Read round location from cached all_races_cache_{year}.json when schedule fails."""
    cache_path = os.path.join(_CACHE_DIR, get_races_cache_filename(year))
    if not os.path.exists(cache_path):
        return None
    try:
        with open(cache_path, "r", encoding="utf-8") as handle:
            raw = json.load(handle)
    except Exception:  # noqa: BLE001
        return None

    if isinstance(raw, dict) and "_payload" in raw:
        raw = raw["_payload"]
    races = raw.get("races") if isinstance(raw, dict) else raw
    if not isinstance(races, list):
        return None

    for race in races:
        if not isinstance(race, dict):
            continue
        try:
            if int(race.get("round", -1)) != int(round_number):
                continue
        except (TypeError, ValueError):
            continue
        for field in ("location", "circuit", "name", "race_name"):
            val = str(race.get(field) or "").strip()
            if val:
                return val
    return None


def resolve_circuit_for_round(year: int, round_number: int) -> Optional[str]:
    """The schedule's circuit name, which disambiguates OpenF1's 'Race' sessions."""
    schedule = load_event_schedule(year)
    if (
        schedule is not None
        and not getattr(schedule, "empty", True)
        and "RoundNumber" in schedule.columns
    ):
        rows = schedule[schedule["RoundNumber"] == round_number]
        if not rows.empty:
            location = rows.iloc[0].get("Location")
            if pd.notna(location) and str(location).strip():
                return str(location).strip()

    cached_loc = _circuit_from_races_cache(year, round_number)
    if cached_loc:
        return cached_loc

    return _CANONICAL_ROUND_LOCATIONS.get(int(year), {}).get(int(round_number))


_circuit_for_round = resolve_circuit_for_round


def _format_lap_time(seconds: float) -> str:
    minutes, rest = divmod(float(seconds), 60)
    return f"{int(minutes)}:{rest:06.3f}"


def _positive_float(raw: Any) -> Optional[float]:
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        if val > 0:
            return val
    return None


def _lap_int(raw: Any) -> Optional[int]:
    if raw is None or isinstance(raw, bool):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def _pick_lap(driver_laps: list[dict[str, Any]], lap: Optional[int]):
    """The requested lap, or the fastest clean lap when none was requested.

    For explicit manual laps (`lap is not None`), standing-start Lap 1 and
    other untimed laps are matched even when `lap_duration` or `date_start`
    is missing in OpenF1 `/v1/laps`; `_resolve_lap_window` derives the window.
    """
    if lap is not None:
        matched = [
            row for row in driver_laps if _lap_int(row.get("lap_number")) == int(lap)
        ]
        if not matched:
            return None
        for row in matched:
            if _positive_float(row.get("lap_duration")) and row.get("date_start"):
                return row
        return matched[0]

    timed = [
        row
        for row in driver_laps
        if _positive_float(row.get("lap_duration")) and row.get("date_start")
    ]
    if not timed:
        return None
    # A pit-out lap is never the fastest, but exclude it explicitly so a
    # red-flagged session cannot pick one by accident.
    clean = [row for row in timed if not row.get("is_pit_out_lap")] or timed
    return min(clean, key=lambda row: float(row["lap_duration"]))


def _resolve_lap_window(
    target: dict[str, Any],
    driver_laps: list[dict[str, Any]],
) -> tuple[Optional[datetime], Optional[datetime], Optional[float]]:
    """Resolve `(start, end, lap_duration)` for a lap row, handling untimed Lap 1."""
    start = _naive_utc(target.get("date_start"))
    lap_dur = _positive_float(target.get("lap_duration"))

    sector_vals = [
        val
        for key in ("duration_sector_1", "duration_sector_2", "duration_sector_3")
        if (val := _positive_float(target.get(key))) is not None
    ]
    full_sector_sum = sum(sector_vals) if len(sector_vals) == 3 else None
    any_sector_sum = sum(sector_vals) if sector_vals else None

    target_lap_no = _lap_int(target.get("lap_number"))
    next_lap_start: Optional[datetime] = None
    if target_lap_no is not None:
        for row in driver_laps:
            if _lap_int(row.get("lap_number")) == target_lap_no + 1:
                candidate = _naive_utc(row.get("date_start"))
                if candidate is not None:
                    next_lap_start = candidate
                    break

    if start is not None:
        if lap_dur is not None:
            return start, start + timedelta(seconds=lap_dur), lap_dur
        if next_lap_start is not None and next_lap_start > start:
            derived = (next_lap_start - start).total_seconds()
            if derived > 0:
                return start, next_lap_start, derived
        if any_sector_sum is not None:
            return start, start + timedelta(seconds=any_sector_sum), any_sector_sum
        return None, None, None

    # Standing-start Lap 1 (or untimed lap) with missing date_start: anchor end
    # on lap (N + 1)'s date_start and walk back by lap_duration / sectors / 95s.
    if next_lap_start is not None:
        fallback_dur = (
            lap_dur
            or full_sector_sum
            or (any_sector_sum if any_sector_sum and any_sector_sum >= 45.0 else None)
            or 95.0
        )
        return (
            next_lap_start - timedelta(seconds=fallback_dur),
            next_lap_start,
            fallback_dur,
        )

    return None, None, None


def _compound_for(
    stints: list[dict[str, Any]],
    driver_number: Any,
    lap_number: Any,
) -> str:
    if lap_number is None:
        return "UNKNOWN"
    try:
        lap_value = int(lap_number)
    except (TypeError, ValueError):
        return "UNKNOWN"
    for stint in stints:
        if stint.get("driver_number") != driver_number:
            continue
        try:
            first = int(stint.get("lap_start"))
            last = int(stint.get("lap_end"))
        except (TypeError, ValueError):
            continue
        if first <= lap_value <= last:
            return str(stint.get("compound") or "UNKNOWN").upper()
    return "UNKNOWN"


def _frame_from_rows(
    car_rows: list[dict[str, Any]],
    location_rows: list[dict[str, Any]],
    round_number: Optional[int] = None,
    circuit: Optional[str] = None,
    lap_start: Optional[datetime] = None,
    lap_duration: Optional[float] = None,
) -> Optional[pd.DataFrame]:
    """Turn OpenF1 samples into the FastF1-shaped car-channel frame."""
    car = pd.DataFrame(car_rows or [])
    required = {"date", "speed", "throttle", "brake", "n_gear"}
    if car.empty or not required.issubset(car.columns):
        return None

    car = car.copy()
    car["ts"] = pd.to_datetime(car["date"], utc=True, errors="coerce")
    car = car.dropna(subset=["ts", "speed"]).sort_values("ts")
    if car.empty:
        return None

    rpm_series = (
        pd.to_numeric(car["rpm"], errors="coerce")
        if "rpm" in car.columns
        else pd.Series(np.nan, index=car.index, dtype=float)
    )

    frame = pd.DataFrame(
        {
            "ts": car["ts"],
            "Speed": pd.to_numeric(car["speed"], errors="coerce"),
            "Throttle": pd.to_numeric(car["throttle"], errors="coerce"),
            "Brake": pd.to_numeric(car["brake"], errors="coerce"),
            "nGear": pd.to_numeric(car["n_gear"], errors="coerce"),
            "DRS": pd.to_numeric(car.get("drs"), errors="coerce"),
            "RPM": rpm_series,
        }
    )
    frame = frame.dropna(subset=["Speed"]).reset_index(drop=True)
    if frame.empty:
        return None

    # X/Y live in a separate stream and are sampled faster than car data.
    # Nearest-sample matching within 2s mirrors FastF1's position merge.
    if location_rows:
        loc = pd.DataFrame(location_rows)
        if {"date", "x", "y"}.issubset(loc.columns):
            loc = loc.copy()
            loc["ts"] = pd.to_datetime(loc["date"], utc=True, errors="coerce")
            loc = loc.dropna(subset=["ts", "x", "y"]).sort_values("ts")
            if not loc.empty:
                loc = loc.rename(columns={"x": "X", "y": "Y"})
                frame = pd.merge_asof(
                    frame,
                    loc[["ts", "X", "Y"]],
                    on="ts",
                    direction="nearest",
                    tolerance=pd.Timedelta("2s"),
                )

    if lap_start is not None:
        start_ts = pd.Timestamp(lap_start)
        if start_ts.tzinfo is None:
            start_ts = start_ts.tz_localize("UTC")
        else:
            start_ts = start_ts.tz_convert("UTC")
        frame["Time"] = frame["ts"] - start_ts
        lead_dt = float(np.clip(frame["Time"].iloc[0].total_seconds(), 0.0, 2.0))
    else:
        frame["Time"] = frame["ts"] - frame["ts"].iloc[0]
        lead_dt = 0.0

    # OpenF1 has no Distance channel: integrate speed over time INCLUDING the
    # leading gap (lap_start -> first sample) and trailing gap (last sample ->
    # lap_end) so drivers whose telemetry ticks land at different sub-second
    # phases stay aligned to true track meters.
    elapsed = frame["Time"].dt.total_seconds()
    step = elapsed.diff().fillna(0.0).clip(lower=0.0, upper=2.0)
    previous_speed = frame["Speed"].shift(1).fillna(frame["Speed"])
    speed_vals = frame["Speed"].clip(lower=0.0)
    prev_vals = previous_speed.clip(lower=0.0)
    seg_dist = ((speed_vals + prev_vals) / 2.0 / 3.6 * step).cumsum()
    d0 = (float(speed_vals.iloc[0]) / 3.6) * lead_dt
    frame["Distance"] = d0 + seg_dist

    tail_dt = 0.0
    if lap_duration is not None and float(lap_duration) > 0:
        last_elapsed = float(elapsed.iloc[-1])
        tail_dt = float(np.clip(float(lap_duration) - last_elapsed, 0.0, 2.0))
        frame.attrs["lap_duration"] = float(lap_duration)

    total_lap_dist = float(frame["Distance"].iloc[-1]) + (float(speed_vals.iloc[-1]) / 3.6) * tail_dt
    frame.attrs["lap_total_distance"] = float(total_lap_dist)

    # The merge_asof nearest-step leaves X/Y as repeated values (not NaN),
    # so a plain .interpolate() call has nothing to fill. Use canonical circuit
    # geometry (or a closed parametric B-spline) to produce a smooth circuit outline.
    if {"X", "Y"}.issubset(frame.columns) and "Distance" in frame.columns:
        if round_number and total_lap_dist > 0:
            dist = frame["Distance"].values.astype(float, copy=False)
            norm_d = np.clip(dist / total_lap_dist, 0.0, 1.0)
            coords = interpolate_canonical_coords(
                round_number, norm_d, location=circuit
            )
            if coords is not None:
                frame["X"] = coords[0]
                frame["Y"] = coords[1]
                return frame
        frame = apply_smoothed_position(frame)

    return frame


def collect(
    year: int,
    round_number: int,
    abbreviations: list[str],
    lap: Optional[int] = None,
) -> Optional[dict[str, Any]]:
    """Build car-channel frames for `abbreviations` from OpenF1.

    Returns None when OpenF1 has no race session for this round, otherwise a
    dict with:
      - `frames`: [(abbreviation, driver_info, DataFrame), ...]
      - `missing`: {abbreviation: reason} for drivers that have no usable data
      - `no_laps`: set of abbreviations with no timed lap at all
      - `session_key`: the resolved OpenF1 session key
    """
    circuit = _circuit_for_round(year, round_number)
    _throttle()
    session_key = openf1_service.session_key_for(
        year,
        round_number,
        "R",
        circuit=circuit,
    )
    if session_key is None:
        logger.info("OpenF1 has no race session for %s round %s", year, round_number)
        return None

    _throttle()
    all_laps = openf1_service.get_laps(session_key)
    if not all_laps:
        reason = "OpenF1 has no lap data for this race."
        return {
            "frames": [],
            "missing": {abbr: reason for abbr in abbreviations},
            "no_laps": set(),
            "session_key": session_key,
        }

    _throttle()
    roster_rows = openf1_service.get_drivers(session_key) or []
    roster: dict[str, dict[str, Any]] = {}
    for row in roster_rows:
        acronym = str(row.get("name_acronym") or "").upper()
        if acronym:
            roster[acronym] = row

    _throttle()
    stints = openf1_service.get_stints(session_key) or []

    laps_by_driver: dict[Any, list[dict[str, Any]]] = defaultdict(list)
    for row in all_laps:
        laps_by_driver[row.get("driver_number")].append(row)

    frames: list[tuple[str, dict[str, Any], pd.DataFrame]] = []
    missing: dict[str, str] = {}
    no_laps: set[str] = set()

    for abbreviation in abbreviations:
        drv = abbreviation.upper()
        entry = roster.get(drv)
        if entry is None:
            missing[drv] = "OpenF1 has no entry for this driver in this race."
            continue

        number = entry.get("driver_number")
        driver_laps = laps_by_driver.get(number, [])
        target = _pick_lap(driver_laps, lap)
        if target is None:
            no_laps.add(drv)
            continue

        start, end, lap_dur = _resolve_lap_window(target, driver_laps)
        if start is None or end is None or lap_dur is None:
            no_laps.add(drv)
            continue

        _throttle()
        car_rows = openf1_service.get_car_data(
            session_key,
            number,
            _iso(start),
            _iso(end),
        )
        if not car_rows:
            missing[drv] = "OpenF1 has no car telemetry for this driver's lap."
            continue

        # The track map only needs one driver's X/Y (the first valid driver's
        # positions become the map's geometry), so later drivers skip the
        # location request entirely.
        location_rows = []
        if not frames:
            _throttle()
            location_rows = (
                openf1_service.get_location(
                    session_key,
                    number,
                    _iso(start),
                    _iso(end),
                )
                or []
            )

        frame = _frame_from_rows(
            car_rows,
            location_rows,
            round_number=round_number,
            circuit=circuit,
            lap_start=start,
            lap_duration=lap_dur,
        )
        if frame is None or frame.empty or len(frame) < 5:
            missing[drv] = "OpenF1 has no car telemetry for this driver's lap."
            continue

        moving = frame.loc[frame["Speed"] > 30, "Speed"]
        min_speed = (
            round(float(moving.min()), 1)
            if not moving.empty
            else round(float(frame["Speed"].min()), 1)
        )
        raw_lap_no = target.get("lap_number")
        try:
            lap_no = int(raw_lap_no) if raw_lap_no is not None else None
        except (TypeError, ValueError):
            lap_no = None
        frames.append(
            (
                drv,
                {
                    "name": str(entry.get("full_name") or drv).title(),
                    "team": entry.get("team_name") or "",
                    "lap_number": lap_no,
                    "lap_time": _format_lap_time(lap_dur),
                    "compound": _compound_for(
                        stints,
                        number,
                        raw_lap_no,
                    ),
                    "max_speed": round(float(frame["Speed"].max()), 1),
                    "min_speed": min_speed,
                    "avg_speed": round(float(frame["Speed"].mean()), 1),
                },
                frame,
            )
        )

    return {
        "frames": frames,
        "missing": missing,
        "no_laps": no_laps,
        "session_key": session_key,
    }


def _status_label(result: dict[str, Any]) -> str:
    """The telemetry picker's status vocabulary, matching FastF1's wording."""
    if result.get("dns"):
        return "Did not start"
    if result.get("dsq"):
        return "Disqualified"
    if result.get("dnf"):
        return "DNF"
    return "Finished"


def driver_options(year: int, round_number: int) -> list[dict[str, Any]]:
    """OpenF1's entry list, used when FastF1 has no results frame at all."""
    _throttle()
    session_key = openf1_service.session_key_for(
        year,
        round_number,
        "R",
        circuit=_circuit_for_round(year, round_number),
    )
    if session_key is None:
        return []

    _throttle()
    roster = openf1_service.get_drivers(session_key) or []
    if not roster:
        return []

    _throttle()
    results = openf1_service.get_session_result(session_key) or []
    by_number = {
        row.get("driver_number"): row
        for row in results
        if row.get("driver_number") is not None
    }

    options = []
    for row in roster:
        acronym = str(row.get("name_acronym") or "").upper()
        if not acronym:
            continue
        result = by_number.get(row.get("driver_number"), {})
        options.append(
            {
                "abbreviation": acronym,
                "full_name": str(row.get("full_name") or acronym).title(),
                "team_name": row.get("team_name") or "",
                "status": _status_label(result),
            }
        )
    return options
