"""Smooth X/Y coordinates with a closed parametric spline (scipy)."""

from __future__ import annotations

import logging

import numpy as np
import pandas as pd
from scipy.interpolate import splev, splprep

logger = logging.getLogger(__name__)

_MIN_WAYPOINTS_FOR_SPLINE = 10
_SPLINE_OUTPUT_POINTS = 500


def _unique_waypoints(
    x: pd.Series, y: pd.Series, distance: pd.Series | None = None
) -> tuple[np.ndarray, np.ndarray]:
    """Drop NaNs and consecutive duplicate X/Y pairs and return numpy arrays."""
    del distance  # Preserved in signature for backward compatibility
    xf_vals = x.values.astype(float, copy=False)
    yf_vals = y.values.astype(float, copy=False)

    ux: list[float] = []
    uy: list[float] = []
    prev_x: float | None = None
    prev_y: float | None = None

    for cx, cy in zip(xf_vals, yf_vals, strict=False):
        if np.isnan(cx) or np.isnan(cy) or np.isinf(cx) or np.isinf(cy):
            continue
        if prev_x is None or cx != prev_x or cy != prev_y:
            ux.append(float(cx))
            uy.append(float(cy))
            prev_x, prev_y = float(cx), float(cy)

    return np.array(ux, dtype=float), np.array(uy, dtype=float)


def smooth_curve(
    x: pd.Series,
    y: pd.Series,
    distance: pd.Series | None = None,
    n_points: int = _SPLINE_OUTPUT_POINTS,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (smooth_x, smooth_y) of length *n_points* for a closed circuit."""
    ux, uy = _unique_waypoints(x, y, distance)
    n = len(ux)

    if n < 3:
        return np.zeros(n_points), np.zeros(n_points)

    if n < _MIN_WAYPOINTS_FOR_SPLINE:
        t = np.linspace(0.0, 1.0, n_points, endpoint=False)
        xs = np.interp(
            t, np.linspace(0, 1, n, endpoint=False), np.concatenate([ux, ux[:1]])
        )
        ys = np.interp(
            t, np.linspace(0, 1, n, endpoint=False), np.concatenate([uy, uy[:1]])
        )
        return xs, ys

    try:
        tck, _ = splprep([ux, uy], s=0, per=True)
        t_eval = np.linspace(0.0, 1.0, n_points, endpoint=False)
        sx, sy = splev(t_eval, tck)
        return sx, sy
    except Exception as e:  # noqa: BLE001
        logger.warning(
            "Spline smoothing failed (%s); falling back to linear interpolation.", e
        )
        t = np.linspace(0.0, 1.0, n_points, endpoint=False)
        xs = np.interp(
            t, np.linspace(0, 1, n, endpoint=False), np.concatenate([ux, ux[:1]])
        )
        ys = np.interp(
            t, np.linspace(0, 1, n, endpoint=False), np.concatenate([uy, uy[:1]])
        )
        return xs, ys


def apply_smoothed_position(
    frame: pd.DataFrame,
    n_points: int = _SPLINE_OUTPUT_POINTS,
) -> pd.DataFrame:
    """Replace X/Y in *frame* with a smooth spline of the unique waypoints."""
    del n_points  # Preserved in signature for backward compatibility
    if frame is None or frame.empty:
        return frame
    if not {"X", "Y"}.issubset(frame.columns):
        return frame

    dist = frame["Distance"] if "Distance" in frame.columns else None
    ux, uy = _unique_waypoints(frame["X"], frame["Y"], dist)
    n = len(ux)
    out = frame.copy()
    if n < 3:
        return out

    if dist is not None and dist.notna().any():
        d = dist.fillna(0.0).values.astype(float)
        d_min, d_max = float(d.min()), float(d.max())
        frac = (d - d_min) / (d_max - d_min + 1e-9)
        frac = np.clip(frac, 0.0, 1.0)
    else:
        frac = np.linspace(0.0, 1.0, len(out), endpoint=False)

    if n >= _MIN_WAYPOINTS_FOR_SPLINE:
        try:
            tck, _ = splprep([ux, uy], s=0, per=True)
            eval_u = np.clip(frac, 0.0, 0.999999)
            sx, sy = splev(eval_u, tck)
            out["X"] = sx
            out["Y"] = sy
            return out
        except Exception as e:  # noqa: BLE001
            logger.warning(
                "Spline smoothing failed (%s); falling back to linear interpolation.",
                e,
            )

    t_nodes = np.linspace(0.0, 1.0, n, endpoint=False)
    out["X"] = np.interp(frac, t_nodes, np.concatenate([ux, ux[:1]]))
    out["Y"] = np.interp(frac, t_nodes, np.concatenate([uy, uy[:1]]))
    return out
