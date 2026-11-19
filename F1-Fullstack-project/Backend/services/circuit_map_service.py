"""Resolve the active circuit's real SVG outline from SignalR ``SessionInfo``.

The outlines are factual circuit geometry bundled from the MIT-licensed
``MisterSix2295/f1-circuits-svg`` project.  Only the single outline path is
kept, in ``Backend/data/circuit_paths.json``; the JSON also records the source
and licence so the attribution travels with the data.

The resolver deliberately returns ``None`` for an unknown circuit.  Drawing a
generic oval would present an invented track as if it were the real one, which
is exactly the problem this module exists to remove.
"""

from __future__ import annotations

import json
import logging
import threading
import unicodedata
from pathlib import Path
from typing import Any, Optional

logger = logging.getLogger(__name__)

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "circuit_paths.json"

_lock = threading.Lock()
_circuits: Optional[dict[str, dict]] = None
_alias_index: Optional[dict[str, str]] = None
_resolved_cache: dict[str, dict[str, Any]] = {}


def _normalize(value: Any) -> str:
    """Lowercase, strip accents and punctuation, and collapse whitespace."""
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower()
    cleaned = "".join(ch if ch.isalnum() else " " for ch in text)
    return " ".join(cleaned.split())


def _load() -> tuple[dict[str, dict], dict[str, str]]:
    global _circuits, _alias_index

    with _lock:
        if _circuits is not None and _alias_index is not None:
            return _circuits, _alias_index

        circuits: dict[str, dict] = {}
        aliases: dict[str, str] = {}
        try:
            raw = json.loads(_DATA_PATH.read_text(encoding="utf-8"))
            payload = raw.get("circuits") if isinstance(raw, dict) else None
            if isinstance(payload, dict):
                for key, circuit in payload.items():
                    if not isinstance(circuit, dict):
                        continue
                    circuits[str(key)] = circuit
                    names = {
                        key,
                        circuit.get("name"),
                        circuit.get("location"),
                        circuit.get("country"),
                        circuit.get("layout"),
                    }
                    names.update(circuit.get("aliases") or [])
                    for name in names:
                        normalized = _normalize(name)
                        if normalized:
                            aliases.setdefault(normalized, str(key))
        except (OSError, ValueError):
            logger.exception("Could not load bundled circuit paths from %s", _DATA_PATH)

        _circuits = circuits
        _alias_index = aliases
        return _circuits, _alias_index


_SPONSOR_PHRASES = (
    "qatar airways",
    "etihad airways",
    "gulf air",
    "singapore airlines",
    "crypto com",
    "msc cruises",
    "tag heuer",
    "louis vuitton",
    "aramco",
    "heineken",
    "lenovo",
    "pirelli",
    "rolex",
)


def _strip_sponsors(normalized: str) -> str:
    """Remove title-sponsor brand phrases that contain misleading country names."""
    padded = f" {normalized} "
    for phrase in _SPONSOR_PHRASES:
        padded = padded.replace(f" {phrase} ", " ")
    return " ".join(padded.split())


def _candidates(session_info: dict[str, Any]) -> list[str]:
    """Most-specific-first physical circuit identifiers from SignalR / schedule metadata."""
    if not isinstance(session_info, dict):
        return []

    meeting = session_info.get("Meeting") or {}
    if not isinstance(meeting, dict):
        meeting = {}
    circuit = meeting.get("Circuit") or session_info.get("Circuit") or {}
    if not isinstance(circuit, dict):
        circuit = {}

    # Physical ShortName and Meeting.Location precede Circuit.Name / Meeting.Name
    # because OfficialEventName strings carry title sponsors (e.g. "Qatar Airways
    # Australian Grand Prix") that must never override the real host location.
    return [
        circuit.get("ShortName"),
        meeting.get("Location"),
        circuit.get("Name"),
        meeting.get("Name"),
        session_info.get("Name"),
    ]


def _apply_canonical_svg_geometry(circuit: dict[str, Any]) -> dict[str, Any]:
    """Replace path/viewBox with canonical MultiViewer geometry when available.

    In canonical circuits (``Backend/data/circuits/*.json``), index ``0``
    (``norm_distance == 0.0``) is guaranteed to sit on the true Start/Finish
    line and aligns 100% with corner distance fractions and live car progress.
    """
    try:
        from services.canonical_circuits import get_canonical_circuit

        canonical = get_canonical_circuit(
            circuit.get("key"),
            country=circuit.get("country"),
            location=circuit.get("location") or circuit.get("name"),
        )
        if not canonical:
            return circuit
        xs = canonical.get("x") or []
        ys = canonical.get("y") or []
        if len(xs) < 3 or len(xs) != len(ys):
            return circuit

        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        width = max(max_x - min_x, 1.0)
        height = max(max_y - min_y, 1.0)
        span = max(width, height)
        scale = 450.0 / span
        offset_x = 25.0 + ((span - width) * scale) / 2.0
        offset_y = 25.0 + ((span - height) * scale) / 2.0

        parts = [
            f"{'M' if idx == 0 else 'L'} {offset_x + (x - min_x) * scale:.1f} {offset_y + (y - min_y) * scale:.1f}"
            for idx, (x, y) in enumerate(zip(xs, ys, strict=False))
        ]
        parts.append("Z")
        circuit["viewBox"] = "0 0 500 500"
        circuit["path"] = " ".join(parts)
        if canonical.get("round") is not None:
            circuit["round"] = canonical["round"]
        if canonical.get("circuit_key") is not None:
            circuit["circuitKey"] = canonical["circuit_key"]
        if canonical.get("rotation") is not None:
            circuit["rotation"] = canonical["rotation"]
    except Exception:
        logger.debug("Canonical SVG geometry fallback skipped", exc_info=True)
    return circuit


def _resolve_by_key(
    circuit_key: str, circuits: dict[str, dict]
) -> dict[str, Any]:
    with _lock:
        cached = _resolved_cache.get(circuit_key)
        if cached is not None:
            return dict(cached)

    circuit = dict(circuits[circuit_key])
    circuit["key"] = circuit_key
    resolved = _apply_canonical_svg_geometry(circuit)

    with _lock:
        if len(_resolved_cache) > 128:
            _resolved_cache.clear()
        _resolved_cache[circuit_key] = dict(resolved)
    return dict(resolved)


def resolve_circuit(session_info: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Return the bundled outline for the circuit in *session_info*.

    ``SessionInfo.Meeting.Circuit.ShortName`` is the best identifier (for
    example ``"Austin"``); location and meeting name are fallbacks because the
    feed sometimes omits the short name.  The result includes ``key``,
    ``name``, ``location``, ``country``, ``layout``, ``viewBox`` and ``path``.
    """
    circuits, aliases = _load()
    if not circuits or not aliases:
        return None

    for candidate in _candidates(session_info):
        normalized = _normalize(candidate)
        if not normalized:
            continue

        exact = aliases.get(normalized)
        if exact:
            return _resolve_by_key(exact, circuits)

        # Match whole aliases inside a longer string ("United States Grand
        # Prix" -> "united states"), preferring the most specific alias after
        # stripping misleading title-sponsor phrases like "Qatar Airways".
        cleaned = _strip_sponsors(normalized) or normalized
        padded = f" {cleaned} "
        matches = [
            alias
            for alias in aliases
            if f" {alias} " in padded
        ]
        if matches:
            best = max(matches, key=len)
            return _resolve_by_key(aliases[best], circuits)

    return None
