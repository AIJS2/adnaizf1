"""Canonical circuit geometry service with thread-safe in-memory caching."""

from __future__ import annotations

import json
import logging
from pathlib import Path
import re
import threading
import unicodedata
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "circuits"
_SAFE_STEM_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

_CACHE_LOCK = threading.Lock()
_MAX_CIRCUIT_CACHE_ENTRIES = 256
_CIRCUIT_CACHE: dict[str, dict[str, Any] | None] = {}
_ALL_CIRCUITS: list[dict[str, Any]] | None = None
_ROUND_CIRCUITS: list[dict[str, Any]] | None = None


def _copy_circuit(data: dict[str, Any] | None) -> dict[str, Any] | None:
    return dict(data) if isinstance(data, dict) else None


def _store_circuit_cache(
    key: str, data: dict[str, Any] | None
) -> dict[str, Any] | None:
    stored = _copy_circuit(data)
    with _CACHE_LOCK:
        if key not in _CIRCUIT_CACHE and len(_CIRCUIT_CACHE) >= _MAX_CIRCUIT_CACHE_ENTRIES:
            oldest_key = next(iter(_CIRCUIT_CACHE))
            _CIRCUIT_CACHE.pop(oldest_key, None)
        _CIRCUIT_CACHE[key] = stored
    return _copy_circuit(stored)

_ALIAS_MAP = {
    "interlagos": "sao paulo",
    "abu dhabi": "yas marina",
    "yas marina": "yas marina",
    "catalunya": "barcelona",
    "montmelo": "barcelona",
    "cota": "austin",
    "americas": "austin",
    "usa": "united states",
    "uae": "united arab emirates",
    "uk": "great britain",
    "algarve": "portimao",
    "portuguese": "portugal",
    "istanbul park": "istanbul",
    "turkiye": "turkey",
    "turkish": "turkey",
    "madring": "madrid",
    "ifema": "madrid",
}


def _norm(value: str | int | None) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch)).lower()
    return " ".join("".join(ch if ch.isalnum() else " " for ch in text).split())


def _load_json(path: Path) -> dict[str, Any] | None:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception as exc:
        logger.warning("Failed to read canonical circuit data from %s: %s", path, exc)
        return None


def _load_catalog() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    global _ALL_CIRCUITS, _ROUND_CIRCUITS
    with _CACHE_LOCK:
        if _ALL_CIRCUITS is not None and _ROUND_CIRCUITS is not None:
            return _ALL_CIRCUITS, _ROUND_CIRCUITS

        all_items: list[dict[str, Any]] = []
        round_items: list[dict[str, Any]] = []
        if DATA_DIR.exists():
            for file in sorted(DATA_DIR.glob("**/*.json")):
                data = _load_json(file)
                if data is not None:
                    all_items.append(data)
                    if file.parent == DATA_DIR and file.stem.isdigit():
                        round_items.append(data)

        _ALL_CIRCUITS = all_items
        _ROUND_CIRCUITS = round_items
        return all_items, round_items


def get_canonical_circuit(
    identifier: int | str | None,
    country: str | None = None,
    location: str | None = None,
) -> dict[str, Any] | None:
    """Load canonical geometry by contextual location/country first, then round/key."""
    if not DATA_DIR.exists():
        return None

    loc_term = _ALIAS_MAP.get(_norm(location), _norm(location))
    cty_term = _ALIAS_MAP.get(_norm(country), _norm(country))
    id_term = (
        _ALIAS_MAP.get(_norm(identifier), _norm(identifier))
        if identifier is not None and not str(identifier).strip().isdigit()
        else ""
    )

    context_key = f"context:{cty_term}:{loc_term}:{id_term}"
    if loc_term or cty_term or id_term:
        with _CACHE_LOCK:
            if context_key in _CIRCUIT_CACHE:
                return _copy_circuit(_CIRCUIT_CACHE[context_key])

        candidates, _ = _load_catalog()

        for term in (loc_term, id_term):
            if not term or len(term) < 3:
                continue
            for data in candidates:
                loc = _norm(data.get("location"))
                name = _norm(data.get("circuit_name"))
                if (
                    term == loc
                    or term == name
                    or f" {term} " in f" {loc} "
                    or f" {term} " in f" {name} "
                ):
                    return _store_circuit_cache(context_key, data)

        if cty_term:
            country_matches = [
                data for data in candidates if cty_term == _norm(data.get("country"))
            ]
            # Deduplicate identical circuits stored under both root and by_key/
            unique_locations = {_norm(d.get("location")) for d in country_matches}
            if country_matches and len(unique_locations) == 1:
                return _store_circuit_cache(context_key, country_matches[0])

    if identifier is not None:
        id_key = f"id:{str(identifier).strip()}"
        with _CACHE_LOCK:
            if id_key in _CIRCUIT_CACHE:
                return _copy_circuit(_CIRCUIT_CACHE[id_key])

        stem = str(identifier).strip()
        if _SAFE_STEM_RE.fullmatch(stem):
            resolved_root = DATA_DIR.resolve()
            for candidate in (
                DATA_DIR / f"{stem}.json",
                DATA_DIR / "by_key" / f"{stem}.json",
            ):
                resolved_cand = candidate.resolve()
                if not resolved_cand.is_relative_to(resolved_root):
                    continue
                if resolved_cand.exists():
                    data = _load_json(resolved_cand)
                    if data is not None:
                        return _store_circuit_cache(id_key, data)

    _, round_candidates = _load_catalog()

    for term in (loc_term, id_term):
        if not term or len(term) < 3:
            continue
        for data in round_candidates:
            loc = _norm(data.get("location", ""))
            nm = _norm(data.get("circuit_name", ""))
            if (
                term == loc
                or term == nm
                or f" {term} " in f" {loc} "
                or f" {term} " in f" {nm} "
            ):
                return _copy_circuit(data)

    for term in (cty_term, loc_term, id_term):
        if not term or len(term) < 3:
            continue
        for data in round_candidates:
            cty = _norm(data.get("country", ""))
            loc = _norm(data.get("location", ""))
            nm = _norm(data.get("circuit_name", ""))
            if (
                term == cty
                or f" {term} " in f" {cty} "
                or f" {term} " in f" {loc} "
                or f" {term} " in f" {nm} "
            ):
                return _copy_circuit(data)

    return None


def interpolate_canonical_coords(
    identifier: int | str | None,
    norm_distances: np.ndarray | list[float],
    country: str | None = None,
    location: str | None = None,
) -> tuple[np.ndarray, np.ndarray] | None:
    """Interpolate (X, Y) coordinates along canonical circuit geometry."""
    circuit = get_canonical_circuit(identifier, country=country, location=location)
    if not circuit:
        return None

    ref_norms = np.array(circuit["norm_distance"], dtype=float)
    ref_x = np.array(circuit["x"], dtype=float)
    ref_y = np.array(circuit["y"], dtype=float)

    query_norms = np.asarray(norm_distances, dtype=float)
    query_norms = np.clip(query_norms, 0.0, 1.0)

    interp_x = np.interp(query_norms, ref_norms, ref_x)
    interp_y = np.interp(query_norms, ref_norms, ref_y)

    return interp_x, interp_y
