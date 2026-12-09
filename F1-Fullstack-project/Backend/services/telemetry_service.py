import json
import logging
import os
import tempfile
import threading
import time
from copy import deepcopy
from dataclasses import dataclass
from typing import Optional

import numpy as np
import pandas as pd

from config.cache import _CACHE_DIR
from services import openf1_telemetry
from services.fastf1_safe import (
    MAX_ROUND,
    clean_nans,
    has_rows,
    is_valid_year,
    load_event_schedule,
    load_session_safe,
    safe_getattr,
)
from services.spline_smooth import apply_smoothed_position
from services.canonical_circuits import interpolate_canonical_coords

TELEMETRY_LOAD_KWARGS = dict(telemetry=True, laps=True, weather=False, messages=False)

_FASTF1_GAP_TTL_SECONDS = 24 * 60 * 60
_FASTF1_GAP_DIR = _CACHE_DIR


@dataclass
class _TelemetryFlight:
    event: threading.Event
    result: Optional[dict] = None
    error: Optional[BaseException] = None


_telemetry_flights: dict[tuple[int, int, tuple[str, ...], Optional[int]], _TelemetryFlight] = {}
_telemetry_flights_guard = threading.Lock()


def _telemetry_flight_key(
    year: int, round_number: int, driver_list: list, lap: Optional[int]
) -> tuple[int, int, tuple[str, ...], Optional[int]]:
    return year, round_number, tuple(str(driver) for driver in driver_list), lap


def _circuit_for_round(year: int, round_number: int) -> Optional[str]:
    schedule = load_event_schedule(year)
    if schedule is None or getattr(schedule, "empty", True):
        return None
    if "RoundNumber" not in schedule.columns:
        return None
    rows = schedule[schedule["RoundNumber"] == round_number]
    if rows.empty:
        return None
    location = rows.iloc[0].get("Location")
    return str(location) if pd.notna(location) else None


def _fastf1_gap_path(year: int, round_number: int) -> str:
    return os.path.join(
        _FASTF1_GAP_DIR,
        f"fastf1_no_laps_{year}_{round_number}.json",
    )


def _read_fastf1_gap(year: int, round_number: int) -> Optional[dict]:
    """The cached "no timing archive" verdict, or None when absent/expired."""
    path = _fastf1_gap_path(year, round_number)
    try:
        if not os.path.exists(path):
            return None
        if time.time() - os.path.getmtime(path) > _FASTF1_GAP_TTL_SECONDS:
            return None
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:  # noqa: BLE001 - a broken marker must not break telemetry
        return None


def _write_fastf1_gap(year: int, round_number: int, statuses: dict) -> None:
    tmp_path: Optional[str] = None
    try:
        os.makedirs(_FASTF1_GAP_DIR, exist_ok=True)
        target = _fastf1_gap_path(year, round_number)
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=_FASTF1_GAP_DIR,
            prefix=f".fastf1_no_laps_{year}_{round_number}.",
            suffix=".tmp",
            delete=False,
        ) as handle:
            tmp_path = handle.name
            json.dump({"statuses": statuses, "saved_at": time.time()}, handle)
        os.replace(tmp_path, target)
    except Exception:  # noqa: BLE001
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _clear_fastf1_gap(year: int, round_number: int) -> None:
    try:
        os.remove(_fastf1_gap_path(year, round_number))
    except OSError:
        pass


# ---------------------------------------------------------------------------
# Concurrency lock per (year, round_number) so concurrent FastF1 session.load()
# calls cannot race on the same in-memory session object.
# ---------------------------------------------------------------------------
_session_locks: dict[tuple[int, int], threading.Lock] = {}
_session_locks_guard = threading.Lock()


def _get_session_lock(year: int, round_number: int) -> threading.Lock:
    key = (year, round_number)
    with _session_locks_guard:
        if key not in _session_locks:
            _session_locks[key] = threading.Lock()
        return _session_locks[key]


def _no_lap_reason(status: str, laps_done: Optional[int]) -> str:
    """Why a driver has no lap to analyse, in the driver's own terms.

    FastF1 keeps the classification (Status + Laps) even for sessions whose
    timing data is missing, so a DNS, a disqualification or a retirement can be
    named instead of falling back to a vague "no lap data".
    """
    normalized = (status or "").strip().lower()
    if "did not start" in normalized:
        return "Did not start this race - no lap telemetry exists for this driver."
    if "disqualif" in normalized or "excluded" in normalized:
        return "Disqualified from this race - no lap telemetry exists for this driver."
    finished = (
        not normalized
        or normalized.startswith("finished")
        or normalized.startswith("lapped")
        or normalized.startswith("+")  # lapped finishers: "+1 Lap"
    )
    if not finished:
        lap_text = f" on lap {laps_done}" if laps_done else ""
        return f"Retired{lap_text} ({status}) - no completed lap to analyse."
    return "No lap data for this driver in this session."


def _build_empty_payload(reason: str, driver_list: list) -> dict:
    """The honest payload when no telemetry could be produced."""
    return {
        "drivers": [],
        "driver_info": {},
        "telemetry": [],
        "unavailable_drivers": list(driver_list),
        "unavailable_reasons": {d: reason for d in driver_list},
    }


def _validate_lap(target_lap: Optional[pd.Series], drv: str) -> tuple:
    """Validate that a lap has a usable LapTime. Returns (lap, error_or_None)."""
    if target_lap is None:
        return None, "No lap data for this driver in this session."
    try:
        lap_time = target_lap.get("LapTime")
        if lap_time is None or pd.isna(lap_time):
            return None, "No lap data for this driver in this session."
    except Exception:
        return None, "No lap data for this driver in this session."
    return target_lap, None


def _validate_car_data(car_data: Optional[pd.DataFrame], drv: str) -> tuple:
    """Validate car data has Distance & Speed columns with real values."""
    if car_data is None or car_data.empty:
        return None, "No lap data for this driver in this session."
    required_cols = {"Distance", "Speed"}
    if not required_cols.issubset(set(car_data.columns)):
        return None, "No lap data for this driver in this session."
    if car_data["Distance"].isna().all() or car_data["Speed"].isna().all():
        return None, "No lap data for this driver in this session."
    return car_data, None


def _attach_position_data(target_lap, tel: pd.DataFrame, drv: str) -> pd.DataFrame:
    """Merge the X/Y position stream onto the car-channel timeline.

    ``get_car_data()`` has no position channels, so without this merge every
    track-map point collapsed to (0, 0) and the map rendered as a dot. The
    nearest position sample within 1s is attached to each car-data row.
    """
    if {"X", "Y"}.issubset(set(tel.columns)):
        return tel
    try:
        pos = target_lap.get_pos_data()
    except Exception as e:  # noqa: BLE001
        logging.warning(f"get_pos_data() unavailable for {drv}: {e}")
        return tel
    if (
        pos is None
        or getattr(pos, "empty", True)
        or not {"X", "Y"}.issubset(set(pos.columns))
    ):
        return tel

    try:
        merged = pd.merge_asof(
            tel.sort_values("Time"),
            pos.loc[:, ["Time", "X", "Y"]].sort_values("Time"),
            on="Time",
            direction="nearest",
            tolerance=pd.Timedelta("1s"),
        )
    except Exception as e:  # noqa: BLE001
        logging.warning(f"Position merge failed for {drv}: {e}")
        return tel
    if merged.empty:
        return tel
    # The 1 s nearest-merge leaves X/Y as a handful of repeated coordinate
    # pairs (not NaN), so a plain ffill() collapses the outline to a jagged
    # polygon.  Fit a closed parametric B-spline to the unique waypoints and
    # resample it densely so every row gets a smooth circuit position.
    return apply_smoothed_position(merged)


def _interpolate_position_by_distance(
    tel: pd.DataFrame,
    round_number: Optional[int] = None,
    location: Optional[str] = None,
) -> pd.DataFrame:
    """Return *tel* with smooth X/Y positions for a circuit outline.

    FastF1 car-channel + position merges typically yield ~100+ distinct
    coordinate samples per lap, so a linear interpolation against the
    monotonic ``Distance`` column is smooth enough.  When the source is
    OpenF1 (or a sparse archive) the raw merge leaves only a handful of
    unique waypoints with many consecutive duplicates; in that case canonical
    circuit geometry (or a closed parametric B-spline) produces the smooth
    circuit shape.

    This helper detects the sparse-duplicate case and falls back to
    canonical geometry / ``apply_smoothed_position`` automatically.
    """
    if tel is None or tel.empty:
        return tel
    if "Distance" not in tel.columns or not {"X", "Y"}.issubset(tel.columns):
        return tel

    tel = tel.copy()

    # Count how many *consecutive-duplicate-free* waypoint pairs exist.
    x_vals = tel["X"].values.astype(float, copy=False)
    y_vals = tel["Y"].values.astype(float, copy=False)
    unique_count = 1
    for i in range(1, len(x_vals)):
        if not (np.isnan(x_vals[i]) or np.isnan(y_vals[i])):
            if x_vals[i] != x_vals[i - 1] or y_vals[i] != y_vals[i - 1]:
                unique_count += 1

    if round_number:
        dist = tel["Distance"].values.astype(float, copy=False)
        d_min = np.nanmin(dist)
        d_max = np.nanmax(dist)
        if d_max > d_min:
            norm_d = (dist - d_min) / (d_max - d_min)
            canonical_coords = interpolate_canonical_coords(
                round_number, norm_d, location=location
            )
            if canonical_coords is not None:
                tel["X"] = canonical_coords[0]
                tel["Y"] = canonical_coords[1]
                return tel

    if unique_count < 150:
        # Sparse waypoint set → spline smoothing gives a smooth curve.
        return apply_smoothed_position(tel)

    # Dense enough → linear interpolation against Distance.
    for col in ("X", "Y"):
        s = tel[col]
        s_masked = s.mask(s == s.shift(1))
        tel[col] = (
            s_masked.interpolate(method="linear", limit_direction="both")
            .ffill()
            .bfill()
        )
    return tel


def _extract_lap_telemetry(
    target_lap, drv: str, location: Optional[str] = None
) -> tuple:
    """Return (frame with Speed+Distance[+X/Y], error_or_None) for one lap."""
    candidates = []

    # Primary: dedicated car-channel stream.
    try:
        car = target_lap.get_car_data()
        if car is not None and not getattr(car, "empty", True):
            if "Distance" not in car.columns:
                car = car.add_distance()
            candidates.append(_attach_position_data(target_lap, car, drv))
    except Exception as e:  # noqa: BLE001
        logging.warning(f"get_car_data() unavailable for {drv}: {e}")

    # Fallback: legacy merged stream that also carries position channels.
    try:
        legacy = target_lap.get_telemetry()
        if legacy is not None and not getattr(legacy, "empty", True):
            if "Distance" not in legacy.columns:
                legacy = legacy.add_distance()
            legacy["Distance"] = legacy["Distance"].ffill().bfill()
            candidates.append(legacy)
    except Exception as e:  # noqa: BLE001
        logging.warning(f"get_telemetry() unavailable for {drv}: {e}")

    for frame in candidates:
        validated, _err = _validate_car_data(frame, drv)
        if validated is not None:
            # Interpolate X/Y against Distance so the 10 m bins trace a
            # smooth circuit outline instead of a collapsed polygon.
            return _interpolate_position_by_distance(
                validated, location=location
            ), None
    return None, "No lap data for this driver in this session."


def _sanitize_car_channels(frame: pd.DataFrame) -> pd.DataFrame:
    """Clean FIA fault sentinels (e.g. throttle/brake=104) and out-of-range spikes."""
    df = frame.copy()

    spd = pd.to_numeric(df.get("Speed"), errors="coerce")
    spd = spd.mask((spd < 0) | (spd > 400))
    df["Speed"] = spd.interpolate(method="linear", limit_direction="both").fillna(0.0)

    if "Throttle" in df.columns:
        thr = pd.to_numeric(df["Throttle"], errors="coerce")
        thr = thr.mask((thr < 0) | (thr > 100))
        df["Throttle"] = (
            thr.interpolate(method="linear", limit_direction="both")
            .fillna(0.0)
            .clip(0.0, 100.0)
        )
    else:
        df["Throttle"] = 0.0

    if "Brake" in df.columns:
        brk = pd.to_numeric(df["Brake"], errors="coerce")
        brk = brk.mask((brk < 0) | (brk > 100))
        df["Brake"] = brk.ffill().bfill().fillna(0.0)
    else:
        df["Brake"] = 0.0

    if "nGear" in df.columns:
        gear = pd.to_numeric(df["nGear"], errors="coerce")
        gear = gear.mask((gear < 0) | (gear > 8))
        df["nGear"] = gear.ffill().bfill().fillna(1.0)
    else:
        df["nGear"] = 1.0

    if "RPM" in df.columns:
        rpm = pd.to_numeric(df["RPM"], errors="coerce")
        rpm = rpm.mask((rpm < 0) | (rpm > 20000))
        df["RPM"] = rpm.interpolate(method="linear", limit_direction="both")
    else:
        df["RPM"] = np.nan

    return df


def _prepare_driver_trace(
    frame: pd.DataFrame, lap_duration: Optional[float] = None
) -> dict:
    """Normalize a single driver's cleaned telemetry trace onto monotonic lap distance."""
    df = _sanitize_car_channels(frame)

    if "Time" in df.columns:
        if pd.api.types.is_timedelta64_dtype(df["Time"]):
            elapsed_series = df["Time"].dt.total_seconds()
        else:
            elapsed_series = pd.to_numeric(df["Time"], errors="coerce")
        df["_elapsed"] = elapsed_series.ffill().bfill().fillna(0.0)
    elif "Elapsed" in df.columns:
        df["_elapsed"] = pd.to_numeric(df["Elapsed"], errors="coerce").ffill().bfill().fillna(0.0)
    else:
        df["_elapsed"] = np.zeros(len(df), dtype=np.float64)

    if "DRSActive" in df.columns:
        df["_drs"] = pd.to_numeric(df["DRSActive"], errors="coerce").fillna(0.0)
    elif "DRS" in df.columns:
        df["_drs"] = (
            pd.to_numeric(df["DRS"], errors="coerce").isin([10, 12, 14, 1]).astype(np.float64)
        )
    else:
        df["_drs"] = 0.0

    df["Distance"] = pd.to_numeric(df["Distance"], errors="coerce")
    df = df.dropna(subset=["Distance"]).sort_values("Distance", kind="mergesort")
    if df.empty:
        raise ValueError("Telemetry frame has no valid Distance samples.")

    # Average duplicate distance rows so norm_d is strictly increasing for np.interp.
    agg_cols: dict[str, str] = {
        "Speed": "mean",
        "Throttle": "mean",
        "Brake": "max",
        "nGear": "mean",
        "_elapsed": "mean",
        "_drs": "max",
        "RPM": "mean",
    }
    if "X" in df.columns:
        agg_cols["X"] = "mean"
    if "Y" in df.columns:
        agg_cols["Y"] = "mean"

    grouped = df.groupby("Distance", as_index=False, sort=True).agg(agg_cols)

    dist = grouped["Distance"].to_numpy(dtype=np.float64)
    attr_total = frame.attrs.get("lap_total_distance")
    attr_dur = frame.attrs.get("lap_duration")

    total_dist = float(dist[-1])
    if attr_total is not None and float(attr_total) > total_dist:
        total_dist = float(attr_total)
    if total_dist <= 0.0:
        total_dist = float(max(1, len(dist)) * 10.0)

    elapsed = grouped["_elapsed"].to_numpy(dtype=np.float64)
    if len(elapsed) > 0 and elapsed[0] < 0.0:
        elapsed = elapsed - elapsed[0]
    elapsed = np.maximum.accumulate(elapsed)

    dur = float(elapsed[-1]) if len(elapsed) > 0 else 0.0
    if attr_dur is not None and float(attr_dur) > dur:
        dur = float(attr_dur)
    elif lap_duration is not None and float(lap_duration) > dur:
        dur = float(lap_duration)

    norm_d = np.clip(dist / total_dist, 0.0, 1.0)
    speed = grouped["Speed"].to_numpy(dtype=np.float64)
    throttle = grouped["Throttle"].to_numpy(dtype=np.float64)
    brake = grouped["Brake"].to_numpy(dtype=np.float64)
    gear = grouped["nGear"].to_numpy(dtype=np.float64)
    drs = grouped["_drs"].to_numpy(dtype=np.float64)
    rpm_raw = grouped["RPM"].to_numpy(dtype=np.float64)
    has_rpm = bool(np.isfinite(rpm_raw).any())
    rpm = (
        pd.Series(rpm_raw).interpolate(method="linear", limit_direction="both").fillna(0.0).to_numpy(dtype=np.float64)
        if has_rpm
        else np.zeros(len(norm_d), dtype=np.float64)
    )

    x_arr = (
        pd.to_numeric(grouped["X"], errors="coerce").interpolate(method="linear", limit_direction="both").fillna(0.0).to_numpy(dtype=np.float64)
        if "X" in grouped.columns
        else None
    )
    y_arr = (
        pd.to_numeric(grouped["Y"], errors="coerce").interpolate(method="linear", limit_direction="both").fillna(0.0).to_numpy(dtype=np.float64)
        if "Y" in grouped.columns
        else None
    )

    # Boundary anchors at norm=0.0 and norm=1.0 eliminate phase bias across drivers.
    aug_parts_n = []
    aug_parts_e = []
    aug_parts_s = []
    aug_parts_t = []
    aug_parts_r = []
    if norm_d[0] > 1e-6:
        aug_parts_n.append(np.array([0.0]))
        aug_parts_e.append(np.array([0.0]))
        aug_parts_s.append(np.array([speed[0]]))
        aug_parts_t.append(np.array([throttle[0]]))
        aug_parts_r.append(np.array([rpm[0]]))
    aug_parts_n.append(norm_d)
    aug_parts_e.append(elapsed)
    aug_parts_s.append(speed)
    aug_parts_t.append(throttle)
    aug_parts_r.append(rpm)
    if norm_d[-1] < 1.0 - 1e-6:
        aug_parts_n.append(np.array([1.0]))
        aug_parts_e.append(np.array([dur]))
        aug_parts_s.append(np.array([speed[-1]]))
        aug_parts_t.append(np.array([throttle[-1]]))
        aug_parts_r.append(np.array([rpm[-1]]))

    return {
        "total_dist": total_dist,
        "duration": dur,
        "norm_d": norm_d,
        "norm_aug": np.concatenate(aug_parts_n),
        "elapsed_aug": np.concatenate(aug_parts_e),
        "speed_aug": np.concatenate(aug_parts_s),
        "throttle_aug": np.concatenate(aug_parts_t),
        "rpm_aug": np.concatenate(aug_parts_r),
        "raw_throttle": throttle,
        "raw_brake": brake,
        "raw_gear": gear,
        "raw_drs": drs,
        "has_rpm": has_rpm,
        "x": x_arr,
        "y": y_arr,
    }


def _resample_driver_trace(trace: dict, norm_grid: np.ndarray) -> dict:
    """Interpolate continuous channels and nearest-sample discrete channels onto norm_grid."""
    norm_d = trace["norm_d"]
    norm_aug = trace["norm_aug"]

    speed = np.round(np.interp(norm_grid, norm_aug, trace["speed_aug"]), 1)
    throttle_lin = np.clip(np.interp(norm_grid, norm_aug, trace["throttle_aug"]), 0.0, 100.0)
    elapsed = np.maximum.accumulate(np.interp(norm_grid, norm_aug, trace["elapsed_aug"]))

    # Nearest-neighbor on raw samples preserves crisp brake onset/release without step ghosts.
    idx_right = np.searchsorted(norm_d, norm_grid)
    idx_left = np.clip(idx_right - 1, 0, len(norm_d) - 1)
    idx_right_clipped = np.clip(idx_right, 0, len(norm_d) - 1)
    choose_right = np.abs(norm_d[idx_right_clipped] - norm_grid) < np.abs(norm_grid - norm_d[idx_left])
    nearest = np.where(choose_right, idx_right_clipped, idx_left)

    brake = (trace["raw_brake"][nearest] > 0.0).astype(np.int64)
    gear = np.clip(np.round(trace["raw_gear"][nearest]), 1, 8).astype(np.int64)
    drs = (trace["raw_drs"][nearest] >= 0.5).astype(np.int64)

    # Kill linear-interpolation throttle bleed across braking ticks unless raw telemetry trail-braked.
    raw_thr_near = trace["raw_throttle"][nearest]
    bleed_mask = (brake == 1) & (raw_thr_near <= 5.0)
    throttle = np.round(np.clip(np.where(bleed_mask, raw_thr_near, throttle_lin), 0.0, 100.0), 1)

    out: dict = {
        "speed": speed.tolist(),
        "throttle": throttle.tolist(),
        "brake": brake.tolist(),
        "gear": gear.tolist(),
        "drs": drs.tolist(),
        "elapsed": elapsed,
        "time": np.round(elapsed, 3).tolist(),
        "has_rpm": trace["has_rpm"],
    }
    if trace["has_rpm"]:
        out["rpm"] = np.round(np.interp(norm_grid, norm_aug, trace["rpm_aug"])).astype(np.int64).tolist()
    return out


def _assemble_payload(
    driver_data: dict,
    prepared_traces: dict,
    unavailable: dict,
    driver_list: list,
    round_number: Optional[int] = None,
    location: Optional[str] = None,
    source: str = "fastf1",
) -> dict:
    """Resample every driver trace onto one shared track-distance grid."""
    if not prepared_traces or not driver_data:
        return {
            "drivers": [],
            "driver_info": {},
            "telemetry": [],
            "unavailable_drivers": list(driver_list),
            "unavailable_reasons": unavailable
            or {d: "No telemetry data for the selected drivers." for d in driver_list},
            "source": source,
        }

    valid_drivers = [d for d in driver_data.keys() if d in prepared_traces]
    if not valid_drivers:
        return {
            "drivers": [],
            "driver_info": {},
            "telemetry": [],
            "unavailable_drivers": list(driver_list),
            "unavailable_reasons": unavailable
            or {d: "No telemetry data for the selected drivers." for d in driver_list},
            "source": source,
        }

    ref_driver = valid_drivers[0]
    lap_lengths = [prepared_traces[d]["total_dist"] for d in valid_drivers if prepared_traces[d]["total_dist"] > 0]
    median_dist = float(np.median(lap_lengths)) if lap_lengths else 5000.0
    ref_total_dist = max(10, int(round(median_dist / 10.0)) * 10)
    n_rows = max(2, (ref_total_dist // 10) + 1)
    dists_arr = np.arange(n_rows, dtype=np.int64) * 10
    dists = dists_arr.tolist()
    norm_grid = dists_arr.astype(np.float64) / float(dists_arr[-1])

    canonical_coords = None
    if round_number:
        canonical_coords = interpolate_canonical_coords(
            round_number, norm_grid, location=location
        )

    if canonical_coords is not None:
        xs_list = canonical_coords[0].astype(np.float64).tolist()
        ys_list = canonical_coords[1].astype(np.float64).tolist()
    else:
        ref_trace = prepared_traces[ref_driver]
        if ref_trace["x"] is not None and ref_trace["y"] is not None:
            xs_list = np.interp(norm_grid, ref_trace["norm_d"], ref_trace["x"]).tolist()
            ys_list = np.interp(norm_grid, ref_trace["norm_d"], ref_trace["y"]).tolist()
        else:
            xs_list = [0.0] * n_rows
            ys_list = [0.0] * n_rows

    drv_channels: dict[str, dict] = {}
    for drv in valid_drivers:
        drv_channels[drv] = _resample_driver_trace(prepared_traces[drv], norm_grid)

    ref_elapsed_arr = drv_channels[ref_driver]["elapsed"]
    for drv in valid_drivers:
        if drv != ref_driver:
            drv_channels[drv]["delta"] = np.round(
                drv_channels[drv]["elapsed"] - ref_elapsed_arr, 3
            ).tolist()

    # --- Smooth Dominant Driver (Mini-Sectors) ---
    chunk_size = 250
    chunks: dict[int, dict[str, list[float]]] = {}
    for idx, dist_val in enumerate(dists):
        c_idx = dist_val // chunk_size
        bucket = chunks.get(c_idx)
        if bucket is None:
            bucket = {drv: [] for drv in valid_drivers}
            chunks[c_idx] = bucket
        for drv in valid_drivers:
            bucket[drv].append(drv_channels[drv]["speed"][idx])

    chunk_winners: dict[int, str] = {}
    for c_idx, drv_speeds in chunks.items():
        best_drv = valid_drivers[0]
        best_avg = -1.0
        for drv, speeds in drv_speeds.items():
            if speeds:
                avg = sum(speeds) / len(speeds)
                if avg > best_avg:
                    best_avg = avg
                    best_drv = drv
        chunk_winners[c_idx] = best_drv

    data_points = []
    for idx in range(n_rows):
        dist_val = dists[idx]
        pt: dict = {
            "distance": dist_val,
            "x": xs_list[idx],
            "y": ys_list[idx],
        }
        for drv in valid_drivers:
            ch = drv_channels[drv]
            pt[f"speed_{drv}"] = ch["speed"][idx]
            pt[f"throttle_{drv}"] = ch["throttle"][idx]
            pt[f"brake_{drv}"] = ch["brake"][idx]
            pt[f"gear_{drv}"] = ch["gear"][idx]
            pt[f"drs_{drv}"] = ch["drs"][idx]
            pt[f"time_{drv}"] = ch["time"][idx]
            if ch["has_rpm"]:
                pt[f"rpm_{drv}"] = ch["rpm"][idx]
            if drv != ref_driver:
                pt[f"delta_{drv}"] = ch["delta"][idx]
        pt["dominant_driver"] = chunk_winners.get(dist_val // chunk_size, valid_drivers[0])
        data_points.append(pt)

    return clean_nans(
        {
            "drivers": valid_drivers,
            "driver_info": driver_data,
            "telemetry": data_points,
            "unavailable_drivers": list(unavailable.keys()),
            "unavailable_reasons": unavailable,
            "source": source,
        }
    )


def _ingest_openf1_frames(
    collected: dict,
    driver_data: dict,
    prepared_traces: dict,
    round_number: Optional[int] = None,
    location: Optional[str] = None,
) -> dict:
    """Prepare OpenF1 telemetry frames for uniform-grid resampling."""
    failed = {}
    for drv, info, frame in collected.get("frames") or []:
        try:
            frame = frame.copy()
            if {"X", "Y"}.issubset(frame.columns):
                frame = _interpolate_position_by_distance(
                    frame, round_number=round_number, location=location
                )
            prepared_traces[drv] = _prepare_driver_trace(
                frame, lap_duration=frame.attrs.get("lap_duration")
            )
            driver_data[drv] = info
        except Exception as e:  # noqa: BLE001
            logging.warning(
                f"Unexpected error processing OpenF1 telemetry for {drv}: {e}",
                exc_info=True,
            )
            failed[drv] = "Lap telemetry could not be processed for this driver."
    return failed


def _telemetry_from_openf1(
    year: int,
    round_number: int,
    driver_list: list,
    lap,
    reason_for,
    location: Optional[str] = None,
) -> Optional[dict]:
    """Build the payload from OpenF1 when FastF1 has no lap timing."""
    try:
        collected = openf1_telemetry.collect(
            year,
            round_number,
            driver_list,
            lap=lap,
        )
    except Exception as e:  # noqa: BLE001 - a fallback must never break the page
        logging.warning(
            f"OpenF1 telemetry fallback failed for {year}/{round_number}: "
            f"{type(e).__name__}: {e}",
        )
        return None
    if collected is None:
        return None

    driver_data = {}
    prepared_traces = {}
    unavailable = dict(
        _ingest_openf1_frames(
            collected,
            driver_data,
            prepared_traces,
            round_number=round_number,
            location=location,
        )
    )

    for drv in driver_list:
        if drv in driver_data or drv in unavailable:
            continue
        reason = collected["missing"].get(drv)
        if reason is None and drv in collected["no_laps"]:
            reason = reason_for(drv)
        unavailable[drv] = reason or "No lap data for this driver in this session."

    return _assemble_payload(
        driver_data,
        prepared_traces,
        unavailable,
        driver_list,
        round_number=round_number,
        location=location,
        source="openf1",
    )


def _process_telemetry_compare(
    year: int, round_number: int, driver_list: list, lap: Optional[int] = None
):
    # Validate before spending a network round-trip on an impossible request.
    if (
        not is_valid_year(year)
        or not isinstance(round_number, int)
        or round_number < 1
        or round_number > MAX_ROUND
    ):
        return _build_empty_payload(
            f"Round {round_number} is not a valid race round for {year}.",
            driver_list,
        )
    location = _circuit_for_round(year, round_number)

    # Concurrency lock for FastF1 session.load() per (year, round_number).
    # When a previous attempt already found no lap timing, skip it: FastF1
    # does not cache failed requests, so retrying costs the same timeouts.
    gap_marker = _read_fastf1_gap(year, round_number)
    if gap_marker is not None:
        session = None
        laps = None
    else:
        lock = _get_session_lock(year, round_number)
        with lock:
            session = load_session_safe(
                year, round_number, "R", **TELEMETRY_LOAD_KWARGS
            )
        laps = safe_getattr(session, "laps") if session is not None else None

    laps_missing = session is None or laps is None or getattr(laps, "empty", True)

    # A driver with no timed lap still deserves a specific answer: "did not
    # start"/"disqualified"/"retired" beats a vague "no lap data". FastF1 keeps
    # Status + Laps for every result it can read, even when the timing data is
    # missing, so a DNS or a lap-1 retirement can be named.
    status_by_driver: dict[str, tuple[str, Optional[int]]] = {}
    if gap_marker is not None:
        for abbr, entry in (gap_marker.get("statuses") or {}).items():
            try:
                status, laps_done = entry
            except (TypeError, ValueError):
                continue
            status_by_driver[str(abbr)] = (str(status or ""), laps_done)
    else:
        results = safe_getattr(session, "results") if session is not None else None
        if results is not None and not getattr(results, "empty", True):
            for _, row in results.iterrows():
                abbr = row.get("Abbreviation")
                if pd.isna(abbr) or not abbr:
                    continue
                status = str(row.get("Status", "") or "").strip()
                raw_laps = row.get("Laps")
                try:
                    laps_done = int(raw_laps) if pd.notna(raw_laps) else None
                except (TypeError, ValueError):
                    laps_done = None
                status_by_driver[str(abbr)] = (status, laps_done)

    def no_lap_reason_for(drv: str) -> str:
        """Why `drv` has no lap to analyse, in the driver's own terms."""
        return _no_lap_reason(*status_by_driver.get(drv, ("", None)))

    # The session classification was actually read (results present). This is
    # the trustworthy signal that the archive genuinely has no laps, as opposed
    # to a get_session failure or a load() timeout that left everything empty.
    _results = safe_getattr(session, "results") if session is not None else None
    results_loaded = _results is not None and not getattr(_results, "empty", True)

    if laps_missing:
        # F1's archive has no laps for most 2026 rounds, but OpenF1 keeps
        # car_data/location for those same sessions. Only answer with the
        # honest empty payload when OpenF1 has nothing either.
        #
        # Pin the 24h "no timing archive" verdict ONLY when the session loaded
        # and its classification is readable. A load failure/timeout leaves
        # results empty too and must not be pinned, or one transient outage
        # would suppress FastF1 for a whole day.
        if gap_marker is None and results_loaded:
            _write_fastf1_gap(year, round_number, status_by_driver)
        payload = _telemetry_from_openf1(
            year,
            round_number,
            driver_list,
            lap,
            no_lap_reason_for,
            location,
        )
        if payload is not None:
            return payload
        if session is None and gap_marker is None:
            return _build_empty_payload(
                f"No race session exists for {year} round {round_number}.",
                driver_list,
            )
        return _build_empty_payload(
            "No lap telemetry is available for this race from F1's timing "
            "archive or OpenF1.",
            driver_list,
        )

    _clear_fastf1_gap(year, round_number)

    driver_data = {}
    prepared_traces = {}
    unavailable = {}
    openf1_fallback: list[str] = []
    used_fastf1 = False
    used_openf1 = False

    all_drivers_set = set(laps["Driver"]) if "Driver" in laps.columns else set()

    # ── Per-driver isolation: one driver's failure never breaks another's ──
    for drv in driver_list:
        no_lap_reason = no_lap_reason_for(drv)
        try:
            drv_laps = laps[laps["Driver"] == drv] if drv in all_drivers_set else None
            if drv_laps is None or drv_laps.empty:
                unavailable[drv] = no_lap_reason
                continue

            if lap is not None:
                lap_df = drv_laps.loc[drv_laps["LapNumber"] == lap]
                target_lap = lap_df.iloc[0] if not lap_df.empty else None
            else:
                # Fastest *valid* lap: exclude rows with NaN LapTime first.
                valid_laps = (
                    drv_laps.dropna(subset=["LapTime"])
                    if "LapTime" in drv_laps.columns
                    else drv_laps
                )
                if valid_laps.empty:
                    unavailable[drv] = no_lap_reason
                    continue
                fastest_idx = valid_laps["LapTime"].idxmin()
                target_lap = valid_laps.loc[fastest_idx]

            target_lap, err = _validate_lap(target_lap, drv)
            if err:
                unavailable[drv] = no_lap_reason
                continue

            drv_info = session.get_driver(drv)
            team = str(drv_info.get("TeamName", "")) if drv_info is not None else ""
            name = (
                f"{drv_info.get('FirstName', '')} {drv_info.get('LastName', '')}".strip()
                if drv_info is not None
                else drv
            )

            # Car channels + distance + X/Y. See _extract_lap_telemetry().
            tel, tel_err = _extract_lap_telemetry(target_lap, drv, location=location)
            if tel is None or tel_err:
                # The lap exists, so this is not a DNS/DNF story: the archive
                # simply has no car channels for it. OpenF1 sometimes does,
                # so remember the driver for the fallback pass below.
                openf1_fallback.append(drv)
                continue

            tel = tel.copy()
            tel["DRSActive"] = (
                pd.to_numeric(tel["DRS"], errors="coerce").isin([10, 12, 14, 1]).astype(np.int64)
                if "DRS" in tel.columns
                else 0
            )

            raw_lt = target_lap.get("LapTime")
            lap_dur_sec = (
                float(raw_lt.total_seconds())
                if pd.notna(raw_lt) and hasattr(raw_lt, "total_seconds")
                else None
            )
            raw_ln = target_lap.get("LapNumber")
            try:
                lap_no = int(raw_ln) if pd.notna(raw_ln) else None
            except (TypeError, ValueError):
                lap_no = None

            if {"X", "Y"}.issubset(tel.columns):
                tel = _interpolate_position_by_distance(
                    tel, round_number=round_number, location=location
                )

            trace = _prepare_driver_trace(tel, lap_duration=lap_dur_sec)
            spd_vals = trace["speed_aug"]
            moving_spd = spd_vals[spd_vals > 30]
            min_speed = (
                round(float(moving_spd.min()), 1)
                if len(moving_spd) > 0
                else round(float(spd_vals.min()), 1)
            )

            driver_data[drv] = {
                "name": name,
                "team": team,
                "lap_number": lap_no,
                "lap_time": (
                    str(target_lap["LapTime"]).split("0 days ")[-1]
                    if pd.notna(raw_lt)
                    else None
                ),
                "compound": str(target_lap.get("Compound", "UNKNOWN")),
                "max_speed": round(float(spd_vals.max()), 1),
                "min_speed": min_speed,
                "avg_speed": round(float(spd_vals.mean()), 1),
            }
            prepared_traces[drv] = trace
            used_fastf1 = True

        except Exception as e:  # noqa: BLE001
            logging.warning(
                f"Unexpected error processing {drv} at {year}/{round_number}: {e}",
                exc_info=True,
            )
            unavailable[drv] = "Lap telemetry could not be processed for this driver."
            continue

    if openf1_fallback:
        # FastF1 kept the lap times but no car channels (R17 Singapore serves
        # exactly this way). OpenF1 has the channels for those sessions, so
        # fill only those drivers. FastF1 output is never replaced.
        collected = None
        try:
            collected = openf1_telemetry.collect(
                year,
                round_number,
                openf1_fallback,
                lap=lap,
            )
        except Exception as e:  # noqa: BLE001
            logging.warning(
                f"OpenF1 car-channel fallback failed for {year}/{round_number}: "
                f"{type(e).__name__}: {e}",
            )
        if collected is not None:
            before_count = len(prepared_traces)
            failures = _ingest_openf1_frames(
                collected,
                driver_data,
                prepared_traces,
                round_number=round_number,
                location=location,
            )
            if len(prepared_traces) > before_count:
                used_openf1 = True
            for drv in openf1_fallback:
                if drv in driver_data:
                    continue
                reason = failures.get(drv) or collected["missing"].get(drv)
                if reason is None and drv in collected["no_laps"]:
                    reason = no_lap_reason_for(drv)
                unavailable[drv] = (
                    reason
                    or "Lap telemetry is not published for this driver in this session."
                )

    source = "mixed" if (used_fastf1 and used_openf1) else ("openf1" if used_openf1 else "fastf1")
    return _assemble_payload(
        driver_data,
        prepared_traces,
        unavailable,
        driver_list,
        round_number=round_number,
        location=location,
        source=source,
    )


def process_telemetry_compare(
    year: int, round_number: int, driver_list: list, lap: Optional[int] = None
):
    """Share one in-flight telemetry computation between concurrent callers."""
    driver_list = list(
        dict.fromkeys(str(d).strip().upper() for d in driver_list if str(d).strip())
    )
    key = _telemetry_flight_key(year, round_number, driver_list, lap)
    with _telemetry_flights_guard:
        flight = _telemetry_flights.get(key)
        if flight is None:
            flight = _TelemetryFlight(event=threading.Event())
            _telemetry_flights[key] = flight
            owner = True
        else:
            owner = False

    if not owner:
        flight.event.wait()
        if flight.error is not None:
            raise flight.error
        return deepcopy(flight.result)

    try:
        flight.result = _process_telemetry_compare(
            year, round_number, driver_list, lap
        )
        return deepcopy(flight.result)
    except BaseException as exc:
        flight.error = exc
        raise
    finally:
        with _telemetry_flights_guard:
            _telemetry_flights.pop(key, None)
        flight.event.set()


def get_telemetry_drivers_list(year: int, round_number: int):
    """Drivers who contested a race. Returns [] when the session has no data."""
    if (
        not is_valid_year(year)
        or not isinstance(round_number, int)
        or round_number < 1
        or round_number > MAX_ROUND
    ):
        return []

    lock = _get_session_lock(year, round_number)
    with lock:
        session = load_session_safe(
            year,
            round_number,
            "R",
            telemetry=False,
            laps=False,
            weather=False,
            messages=False,
        )
    if session is None or not has_rows(session, "results"):
        # FastF1's event/results frame can be missing for a round whose timing
        # archive is absent; OpenF1's roster still names the entrants.
        try:
            return openf1_telemetry.driver_options(year, round_number)
        except Exception as e:  # noqa: BLE001 - the picker must never break
            logging.warning(
                f"OpenF1 driver list fallback failed for {year}/{round_number}: "
                f"{type(e).__name__}: {e}",
            )
            return []

    drivers_list = []
    for _, row in safe_getattr(session, "results").iterrows():
        abbr = row.get("Abbreviation")
        if pd.notna(abbr) and abbr:
            status = row.get("Status")
            drivers_list.append(
                {
                    "abbreviation": str(abbr),
                    "full_name": f"{row.get('FirstName', '')} {row.get('LastName', '')}".strip(),
                    "team_name": row.get("TeamName", ""),
                    # Official race status ("Lapped", "Did not start", ...) so the
                    # UI can flag drivers who will never have lap telemetry.
                    "status": str(status) if pd.notna(status) else "",
                }
            )
    return drivers_list
