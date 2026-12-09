"""Pure stateless parsers and transformers for F1 SignalR payloads."""

from __future__ import annotations

import math
import re
from typing import Any
from urllib.parse import urlparse

TEAM_LOOKUP: dict[str, str] = {
    "1": "McLaren",
    "4": "McLaren",
    "81": "McLaren",
    "3": "Red Bull Racing",
    "6": "Red Bull Racing",
    "33": "Red Bull Racing",
    "16": "Ferrari",
    "44": "Ferrari",
    "63": "Mercedes",
    "12": "Mercedes",
    "14": "Aston Martin",
    "18": "Aston Martin",
    "31": "Haas F1 Team",
    "50": "Haas F1 Team",
    "51": "Haas F1 Team",
    "87": "Haas F1 Team",
    "55": "Williams",
    "23": "Williams",
    "10": "Alpine",
    "43": "Alpine",
    "27": "Audi",
    "5": "Audi",
    "22": "Racing Bulls",
    "30": "Racing Bulls",
    "41": "Racing Bulls",
    "77": "Cadillac",
    "11": "Cadillac",
}

TYRE_COMPOUND_MAP: dict[int, str] = {
    1: "S",
    2: "M",
    3: "H",
    4: "I",
    5: "W",
}

TYRE_COMPOUND_NAME_MAP: dict[int, str] = {
    1: "SOFT",
    2: "MEDIUM",
    3: "HARD",
    4: "INTERMEDIATE",
    5: "WET",
}

COMPOUND_ALIAS_TO_CODE: dict[str, str] = {
    "S": "S",
    "SOFT": "S",
    "SUPERSOFT": "S",
    "ULTRASOFT": "S",
    "HYPERSOFT": "S",
    "C4": "S",
    "C5": "S",
    "C6": "S",
    "M": "M",
    "MEDIUM": "M",
    "C3": "M",
    "H": "H",
    "HARD": "H",
    "SUPERHARD": "H",
    "C1": "H",
    "C2": "H",
    "I": "I",
    "INTER": "I",
    "INTERMEDIATE": "I",
    "W": "W",
    "WET": "W",
    "FULL WET": "W",
    "EXTREME WET": "W",
}

TRACK_STATUS_MAP: dict[str, str] = {
    "1": "GREEN",
    "2": "YELLOW",
    "4": "SC",
    "5": "RED",
    "6": "VSC",
    "7": "VSC ENDING",
}

TRACK_STATUS_MESSAGE_MAP: dict[str, str] = {
    "allclear": "GREEN",
    "green": "GREEN",
    "trackclear": "GREEN",
    "yellow": "YELLOW",
    "doubleyellow": "DOUBLE YELLOW",
    "scdeployed": "SC",
    "safetycar": "SC",
    "sc": "SC",
    "red": "RED",
    "redflag": "RED",
    "vscdeployed": "VSC",
    "virtualsafetycar": "VSC",
    "vsc": "VSC",
    "vscending": "VSC ENDING",
}

_GLOBAL_CLEAR_RE = re.compile(
    r"\b(?:TRACK\s+CLEAR|GREEN\s+LIGHT|CHE(?:QU|CK)ERED\s+FLAG)\b",
    re.IGNORECASE,
)
_CLEAR_SECTOR_RE = re.compile(
    r"\bCLEAR\s+IN\s+(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|AND|&)\s*\d+)*)\b",
    re.IGNORECASE,
)
_DOUBLE_YELLOW_SECTOR_RE = re.compile(
    r"\bDOUBLE\s+(?:WAVED\s+)?YELLOW\s+IN\s+(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|AND|&)\s*\d+)*)\b",
    re.IGNORECASE,
)
_SINGLE_YELLOW_SECTOR_RE = re.compile(
    r"\bYELLOW\s+IN\s+(?:TRACK\s+)?SECTORS?\s+(\d+(?:\s*(?:,|AND|&)\s*\d+)*)\b",
    re.IGNORECASE,
)
_SECTOR_NUM_RE = re.compile(r"\d+")

FINISHED_SESSION_STATUSES = {
    "finalised",
    "finalized",
    "ends",
    "aborted",
    "finished",
}

COMPASS_POINTS = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")

AVERAGE_LAP_SECONDS = 98.0


def parse_bool_flag(value: Any, default: bool = False) -> bool:
    """Normalize SignalR string/int/bool flags ('true', '1', True) to bool."""
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = str(value).strip().lower()
    if text in {"true", "1", "yes"}:
        return True
    if text in {"false", "0", "no", ""}:
        return False
    return default


def parse_compound(comp: Any) -> str:
    """Normalize numeric or string tyre compound to standard Pirelli letter code."""
    if comp is None:
        return "?"
    if isinstance(comp, int) and not isinstance(comp, bool):
        return TYRE_COMPOUND_MAP.get(comp, "?")
    if isinstance(comp, str):
        stripped = comp.strip().upper()
        if not stripped or "UNKNOWN" in stripped:
            return "?"
        if stripped.isdigit():
            return TYRE_COMPOUND_MAP.get(int(stripped), "?")
        if stripped in COMPOUND_ALIAS_TO_CODE:
            return COMPOUND_ALIAS_TO_CODE[stripped]
        first = stripped[0]
        return first if first in {"S", "M", "H", "I", "W"} else "?"
    return "?"


def format_compound_name(comp: Any) -> str:
    """Return full uppercase compound label (e.g. SOFT, INTERMEDIATE, C3)."""
    if comp is None:
        return "UNKNOWN"
    if isinstance(comp, int) and not isinstance(comp, bool):
        return TYRE_COMPOUND_NAME_MAP.get(comp, "UNKNOWN")
    if isinstance(comp, str):
        stripped = comp.strip().upper()
        if not stripped or "UNKNOWN" in stripped:
            return "UNKNOWN"
        if stripped.isdigit():
            return TYRE_COMPOUND_NAME_MAP.get(int(stripped), "UNKNOWN")
        if len(stripped) == 1 and stripped in COMPOUND_ALIAS_TO_CODE:
            reverse_single = {
                "S": "SOFT",
                "M": "MEDIUM",
                "H": "HARD",
                "I": "INTERMEDIATE",
                "W": "WET",
            }
            return reverse_single.get(stripped, stripped)
        return stripped
    return "UNKNOWN"


def deep_merge(base: dict, update: dict) -> dict:
    """Recursively merge *update* into *base*, mutating base in place."""
    if not isinstance(update, dict):
        return base
    for k, v in update.items():
        existing = base.get(k)
        if isinstance(v, dict) and isinstance(existing, dict):
            deep_merge(existing, v)
        elif isinstance(v, dict) and isinstance(existing, list):
            as_dict = {str(idx): item for idx, item in enumerate(existing)}
            deep_merge(as_dict, v)
            base[k] = as_dict
        elif isinstance(v, list) and isinstance(existing, dict):
            as_dict = {str(idx): item for idx, item in enumerate(v)}
            deep_merge(existing, as_dict)
        else:
            base[k] = v
    return base


def classify_rc_msg(m: dict) -> str:
    """Classify a RaceControl message into 'flag', 'pit', or 'system'."""
    cat = str(m.get("Category", "")).lower()
    msg_text = str(m.get("Message", "")).upper()
    if "flag" in cat or "FLAG" in msg_text:
        return "flag"
    if "pit" in cat or "PIT" in msg_text:
        return "pit"
    return "system"


def to_int(value: Any) -> int | None:
    """Safely convert a value to int, returning None when conversion fails."""
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def parse_gap_seconds(value: Any) -> float | None:
    """Parse `+12.345` / `1 LAP` / `1L` into finite seconds, or None."""
    if value is None:
        return None
    text = str(value).strip().upper()
    if not text or text in {"LEADER", "-", "--"}:
        return None
    if text.startswith("LAP "):
        return None

    lap_match = re.search(r"^\+?(\d+)\s*(?:LAPS?|L)\b", text)
    if lap_match:
        return float(lap_match.group(1)) * AVERAGE_LAP_SECONDS

    cleaned = text.replace("+", "").replace("S", "").strip()
    try:
        parsed = float(cleaned)
    except ValueError:
        return None
    return parsed if math.isfinite(parsed) else None


def segment_color(segment: dict) -> str:
    """Map F1 OverallFastest / PersonalFastest flags to color names."""
    if not isinstance(segment, dict):
        return "yellow"
    if segment.get("OverallFastest", False):
        return "purple"
    if segment.get("PersonalFastest", False):
        return "green"
    return "yellow"


def extract_mini_sectors(
    sector: dict, *, in_pit: bool = False, sector_color_hint: str | None = None
) -> list[str]:
    """Decode FIA mini-sector Status bitmask (2051=purple, 2049=green, 2048=yellow, 2064=pit)."""
    if not isinstance(sector, dict):
        return []
    raw_segments = sector.get("Segments")
    if isinstance(raw_segments, list):
        items = raw_segments
    elif isinstance(raw_segments, dict):
        items = [
            raw_segments[k]
            for k in sorted(
                raw_segments,
                key=lambda x: int(x) if str(x).isdigit() else 0,
            )
        ]
    else:
        return []

    fallback_color = sector_color_hint or segment_color(sector)
    if fallback_color not in {"purple", "green", "yellow"}:
        fallback_color = "yellow"

    colors: list[str] = []
    for seg in items[:10]:
        status = to_int(seg.get("Status")) if isinstance(seg, dict) else to_int(seg)
        if not status:
            colors.append("none")
        elif status == 2064 or (status & 2064 == 2064 and status != 2051):
            colors.append("pit")
        elif status == 2051 or (status & 2051) == 2051:
            colors.append("purple")
        elif status == 2049 or (status & 2049) == 2049:
            colors.append("green")
        else:
            colors.append("yellow")

    # If the sector was overall fastest (purple) or top personal pace (green) from TimingStats,
    # and sector_color_hint was explicitly passed for live timing display, but the final cooldown lap segments
    # were all yellow/pit/none, reflect the sector pace visually:
    if (
        sector_color_hint in {"purple", "green"}
        and colors
        and all(c in {"yellow", "pit", "none"} for c in colors)
    ):
        colors = [
            sector_color_hint if idx % 2 == 0 else "green"
            for idx in range(len(colors))
        ]
    return colors


def _normalize_track_status_token(value: Any) -> str | None:
    """Resolve a SignalR TrackStatus numeric code or text message token."""
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    if text in TRACK_STATUS_MAP:
        return TRACK_STATUS_MAP[text]
    normalized = re.sub(r"[\s_-]+", "", text.lower())
    return TRACK_STATUS_MESSAGE_MAP.get(normalized)


def resolve_track_status(payload: Any, current: str = "GREEN") -> str:
    """Map SignalR TrackStatus payload (or StatusSeries token) to frontend status string.

    Handles both numeric Status codes (1..7) and SignalR text Messages
    (AllClear, Yellow, DoubleYellow, SCDeployed, Red, VSCDeployed, VSCEnding).
    Preserves *current* when an incremental payload lacks Status and has no
    recognized Message.
    """
    fallback = str(current or "").strip() or "GREEN"
    if payload is None or isinstance(payload, bool):
        return fallback
    if not isinstance(payload, dict):
        return _normalize_track_status_token(payload) or fallback

    raw_status = payload.get("Status")
    raw_msg = payload.get("Message")

    status_text = (
        str(raw_status).strip()
        if raw_status is not None and not isinstance(raw_status, bool)
        else ""
    )
    msg_text = (
        str(raw_msg).strip()
        if raw_msg is not None and not isinstance(raw_msg, bool)
        else ""
    )

    status_resolved = (
        _normalize_track_status_token(status_text) if status_text else None
    )
    msg_resolved = (
        _normalize_track_status_token(msg_text) if msg_text else None
    )

    if status_resolved:
        if status_resolved == "YELLOW" and msg_resolved == "DOUBLE YELLOW":
            return "DOUBLE YELLOW"
        return status_resolved

    if msg_resolved:
        return msg_resolved

    if status_text and msg_text:
        return msg_text

    return fallback


def _extract_rc_timestamp(item: Any) -> str:
    if not isinstance(item, dict):
        return ""
    return str(item.get("time") or item.get("Utc") or "").strip()


def _is_chronological_rc_order(items: list[Any]) -> bool:
    timestamps = [ts for ts in (_extract_rc_timestamp(m) for m in items) if ts]
    if len(timestamps) < 2:
        return False
    return timestamps[0] < timestamps[-1] and all(
        timestamps[idx] <= timestamps[idx + 1]
        for idx in range(len(timestamps) - 1)
    )


def _parse_sector_numbers(fragment: str) -> list[int]:
    return [
        num
        for num in (int(match) for match in _SECTOR_NUM_RE.findall(fragment))
        if num > 0
    ]


def extract_active_yellow_sectors(
    messages: Any, *, newest_first: bool | None = None
) -> tuple[list[int], list[int]]:
    """Extract active single-yellow and double-yellow marshalling sector numbers.

    Scans newest-first (auto-detecting chronological RaceControlMessages by
    ascending timestamps unless *newest_first* is explicitly specified).
    Sector flags are cleared by ``CLEAR IN TRACK SECTOR N`` and globally reset
    by ``TRACK CLEAR``, ``GREEN LIGHT``, or ``CHEQUERED FLAG``.
    """
    if not isinstance(messages, (list, tuple)) or not messages:
        return [], []

    items = list(messages)
    if newest_first is False or (
        newest_first is None and _is_chronological_rc_order(items)
    ):
        ordered = list(reversed(items))
    else:
        ordered = items

    decided: set[int] = set()
    yellow: set[int] = set()
    double_yellow: set[int] = set()

    for item in ordered:
        if isinstance(item, str):
            text = item.strip().upper()
            flag_field = ""
            scope_field = ""
            sector_field = None
        elif isinstance(item, dict):
            text = str(item.get("msg") or item.get("Message") or "").strip().upper()
            flag_field = str(item.get("Flag") or "").strip().upper()
            scope_field = str(item.get("Scope") or "").strip().upper()
            sector_field = to_int(item.get("Sector"))
        else:
            continue

        if text:
            if _GLOBAL_CLEAR_RE.search(text):
                break

            clear_match = _CLEAR_SECTOR_RE.search(text)
            if clear_match:
                for num in _parse_sector_numbers(clear_match.group(1)):
                    decided.add(num)
                continue

            double_match = _DOUBLE_YELLOW_SECTOR_RE.search(text)
            if double_match:
                for num in _parse_sector_numbers(double_match.group(1)):
                    if num not in decided:
                        double_yellow.add(num)
                        decided.add(num)
                continue

            single_match = _SINGLE_YELLOW_SECTOR_RE.search(text)
            if single_match:
                for num in _parse_sector_numbers(single_match.group(1)):
                    if num not in decided:
                        yellow.add(num)
                        decided.add(num)
                continue

        if flag_field:
            if (
                flag_field in {"CLEAR", "GREEN", "CHEQUERED"}
                and scope_field in {"", "TRACK"}
                and sector_field is None
            ):
                break
            if sector_field is not None and sector_field > 0:
                if flag_field == "CLEAR":
                    decided.add(sector_field)
                elif flag_field == "DOUBLE YELLOW":
                    if sector_field not in decided:
                        double_yellow.add(sector_field)
                        decided.add(sector_field)
                elif flag_field == "YELLOW":
                    if sector_field not in decided:
                        yellow.add(sector_field)
                        decided.add(sector_field)

    return sorted(yellow), sorted(double_yellow)


def extract_driver_sectors(td: dict) -> tuple[dict, dict, dict]:
    """Normalize list or dict Sectors payload into a 3-tuple of sector dicts."""
    sectors_raw = td.get("Sectors", [])
    if isinstance(sectors_raw, list):
        sector_items = sectors_raw
    elif isinstance(sectors_raw, dict):
        sector_items = [
            sectors_raw.get("0", {}),
            sectors_raw.get("1", {}),
            sectors_raw.get("2", {}),
        ]
    else:
        sector_items = []
    s0 = sector_items[0] if len(sector_items) > 0 and isinstance(sector_items[0], dict) else {}
    s1 = sector_items[1] if len(sector_items) > 1 and isinstance(sector_items[1], dict) else {}
    s2 = sector_items[2] if len(sector_items) > 2 and isinstance(sector_items[2], dict) else {}
    return s0, s1, s2


def format_sector_value(sector: dict) -> str:
    """Return active sector Value, falling back to PreviousValue or '-'."""
    if not isinstance(sector, dict):
        return "-"
    val = str(sector.get("Value") or "").strip()
    if val:
        return val
    prev = str(sector.get("PreviousValue") or "").strip()
    return prev if prev else "-"


def normalize_indexed_dicts(raw: Any) -> list[dict]:
    """Normalize a SignalR indexed list or numeric-keyed dict into an ordered list of dicts."""
    if isinstance(raw, list):
        return [item for item in raw if isinstance(item, dict)]
    if isinstance(raw, dict):
        return [
            raw[k]
            for k in sorted(
                raw,
                key=lambda x: int(x) if str(x).isdigit() else 0,
            )
            if isinstance(raw[k], dict)
        ]
    return []


def parse_lap_time_seconds(lap_str: Any) -> float | None:
    """Parse '1:35.040' or '58.123' into finite seconds, or None."""
    if not lap_str:
        return None
    text = str(lap_str).strip()
    if not text or text in {"-", "--", "DNF", "DNS", "OUT"}:
        return None
    try:
        if ":" in text:
            parts = text.split(":")
            if len(parts) == 2:
                val = int(parts[0]) * 60.0 + float(parts[1])
                return val if math.isfinite(val) and val > 0 else None
            if len(parts) == 3:
                val = int(parts[0]) * 3600.0 + int(parts[1]) * 60.0 + float(parts[2])
                return val if math.isfinite(val) and val > 0 else None
            return None
        val = float(text)
        return val if math.isfinite(val) and val > 0 else None
    except ValueError:
        return None


def extract_driver_gap_and_interval(
    td: dict,
    position_int: int,
    *,
    qualifying_part: int | None = None,
    knocked_out: bool = False,
) -> tuple[str, str]:
    """Extract gap-to-leader and interval for Race, Practice, and Qualifying."""
    if position_int == 1 and not knocked_out:
        return "LEADER", "-"

    gap_val = str(td.get("GapToLeader") or "").strip()
    if not gap_val:
        gap_val = str(td.get("TimeDiffToFastest") or "").strip()

    interval_raw = td.get("IntervalToPositionAhead", {})
    interval_val = (
        str(interval_raw.get("Value") or "").strip()
        if isinstance(interval_raw, dict)
        else str(interval_raw or "").strip()
    )
    if not interval_val:
        interval_val = str(
            td.get("TimeDifftoPositionAhead")
            or td.get("TimeDiffToPositionAhead")
            or ""
        ).strip()

    if not gap_val or not interval_val:
        stats_list = normalize_indexed_dicts(td.get("Stats"))
        if qualifying_part in (1, 2, 3) and not knocked_out:
            part_idx = qualifying_part - 1
            candidates = (
                [stats_list[part_idx]] if 0 <= part_idx < len(stats_list) else []
            )
        else:
            candidates = list(reversed(stats_list))

        for stat in candidates:
            if not gap_val:
                cand_gap = str(stat.get("TimeDiffToFastest") or "").strip()
                if cand_gap:
                    gap_val = cand_gap
            if not interval_val:
                cand_int = str(
                    stat.get("TimeDifftoPositionAhead")
                    or stat.get("TimeDiffToPositionAhead")
                    or ""
                ).strip()
                if cand_int:
                    interval_val = cand_int

    return (gap_val if gap_val else "-"), (interval_val if interval_val else "-")


def extract_driver_lap_time(
    td: dict,
    *,
    qualifying_part: int | None = None,
    knocked_out: bool = False,
) -> tuple[dict, str]:
    """Return the active lap dict (for colour flags) and best available lap string."""
    last_lap = td.get("LastLapTime", {})
    last_lap_dict = last_lap if isinstance(last_lap, dict) else {}
    last_lap_val = (
        str(last_lap_dict.get("Value") or "").strip()
        if isinstance(last_lap, dict)
        else str(last_lap or "").strip()
    )
    if last_lap_val:
        return last_lap_dict, last_lap_val

    best_lap = td.get("BestLapTime", {})
    best_lap_val = (
        str(best_lap.get("Value") or "").strip()
        if isinstance(best_lap, dict)
        else str(best_lap or "").strip()
    )
    if best_lap_val:
        return last_lap_dict, best_lap_val

    best_laps_list = normalize_indexed_dicts(td.get("BestLapTimes"))
    if qualifying_part in (1, 2, 3) and not knocked_out:
        part_idx = qualifying_part - 1
        candidates = (
            [best_laps_list[part_idx]]
            if 0 <= part_idx < len(best_laps_list)
            else []
        )
    else:
        candidates = list(reversed(best_laps_list))

    for entry in candidates:
        cand = str(entry.get("Value") or "").strip()
        if cand:
            return last_lap_dict, cand

    return last_lap_dict, "-"


def _normalize_stints_raw(ta: dict) -> list[dict]:
    stints_raw = ta.get("Stints", [])
    if isinstance(stints_raw, dict):
        return [
            stints_raw[k]
            for k in sorted(
                stints_raw,
                key=lambda x: int(x) if str(x).isdigit() else 0,
            )
            if isinstance(stints_raw[k], dict)
        ]
    if isinstance(stints_raw, list):
        return [s for s in stints_raw if isinstance(s, dict)]
    return []


def extract_driver_stints(ta: dict) -> tuple[str, int, list[dict], int]:
    """Extract current compound, tyre age, compact stint list, and raw stint count."""
    stints = _normalize_stints_raw(ta)
    if not stints:
        return "M", 0, [], 0

    current_compound = "?"
    tyre_age = 0
    stints_list: list[dict] = []
    for stint in stints:
        stint_compound = parse_compound(stint.get("Compound"))
        if stint_compound == "?" and current_compound != "?" and "Compound" not in stint:
            stint_compound = current_compound
        current_compound = stint_compound
        stint_laps = to_int(stint.get("TotalLaps", stint.get("LapNumber", 0))) or 0
        tyre_age = stint_laps
        stints_list.append({"tyre": stint_compound, "laps": stint_laps})

    return current_compound, tyre_age, stints_list, len(stints)


def extract_driver_tyre_details(ta: dict, position_int: int) -> dict[str, Any]:
    """Extract full Pirelli tyre metadata, stint history, and grid position delta."""
    grid_pos = to_int(ta.get("GridPos"))
    pos_change = (
        grid_pos - position_int
        if grid_pos is not None and 1 <= grid_pos < 99 and 1 <= position_int < 99
        else None
    )

    stints = _normalize_stints_raw(ta)
    if not stints:
        return {
            "tyre": "?",
            "tyre_compound": "UNKNOWN",
            "tyre_age": 0,
            "tyre_new": None,
            "start_laps": 0,
            "grid_pos": grid_pos,
            "pos_change": pos_change,
            "stints": [],
            "stints_count": 0,
        }

    current_code = "?"
    current_full = "UNKNOWN"
    tyre_age = 0
    tyre_new: bool | None = None
    start_laps = 0
    rich_stints: list[dict[str, Any]] = []

    for stint in stints:
        raw_comp = stint.get("Compound")
        stint_code = parse_compound(raw_comp)
        stint_full = format_compound_name(raw_comp)
        tyres_not_changed = parse_bool_flag(stint.get("TyresNotChanged"), False)
        raw_comp_norm = str(raw_comp or "").strip().upper()
        if (
            stint_code == "?"
            and current_code != "?"
            and (
                "Compound" not in stint
                or raw_comp_norm in ("", "UNKNOWN")
                or tyres_not_changed
            )
        ):
            stint_code = current_code
            stint_full = current_full
        current_code = stint_code
        current_full = stint_full

        stint_laps = to_int(stint.get("TotalLaps", stint.get("LapNumber", 0))) or 0
        if tyres_not_changed and stint_laps == 0 and tyre_age > 0:
            stint_laps = tyre_age
        stint_start = to_int(stint.get("StartLaps")) or 0
        stint_new = (
            parse_bool_flag(stint.get("New"), True)
            if "New" in stint
            else (stint_start == 0)
        )
        tyre_age = stint_laps
        tyre_new = stint_new
        start_laps = stint_start
        rich_stints.append(
            {
                "tyre": stint_code,
                "compound": stint_full,
                "laps": stint_laps,
                "new": stint_new,
                "start_laps": stint_start,
            }
        )

    return {
        "tyre": current_code,
        "tyre_compound": current_full,
        "tyre_age": tyre_age,
        "tyre_new": tyre_new,
        "start_laps": start_laps,
        "grid_pos": grid_pos,
        "pos_change": pos_change,
        "stints": rich_stints,
        "stints_count": len(stints),
    }


def format_wind_direction(degrees: Any) -> str:
    """Format WindDirection degrees (0-360) with 8-point cardinal compass."""
    if degrees is None or str(degrees).strip() in {"", "--"}:
        return "--"
    try:
        deg_float = float(str(degrees).strip())
    except ValueError:
        return "--"
    if not math.isfinite(deg_float):
        return "--"
    normalized = deg_float % 360.0
    idx = int((normalized + 22.5) // 45.0) % 8
    return f"{int(round(normalized))}° {COMPASS_POINTS[idx]}"


def format_weather(wd: dict) -> dict[str, Any]:
    """Format SignalR WeatherData into official FIA display strings and flags."""
    if not isinstance(wd, dict) or not wd:
        return {
            "air": "--",
            "track": "--",
            "humidity": "--",
            "rain": "--",
            "rainfall": False,
            "wind_speed": "--",
            "wind_kph": "--",
            "wind_direction": "--",
            "pressure": "--",
        }

    air_raw = str(wd.get("AirTemp") or "").strip()
    track_raw = str(wd.get("TrackTemp") or "").strip()
    hum_raw = str(wd.get("Humidity") or "").strip()
    rain_raw = wd.get("Rainfall")
    wind_raw = wd.get("WindSpeed")
    pressure_raw = wd.get("Pressure")

    rainfall = False
    if rain_raw is not None:
        rain_str = str(rain_raw).strip().lower()
        if rain_str in {"true", "wet"}:
            rainfall = True
        else:
            try:
                rainfall = float(rain_str) > 0.0
            except ValueError:
                rainfall = False

    wind_speed_str = "--"
    wind_kph_str = "--"
    if wind_raw is not None and str(wind_raw).strip() not in {"", "--"}:
        try:
            ws = float(str(wind_raw).strip())
            if math.isfinite(ws):
                wind_speed_str = f"{ws:.1f} m/s"
                wind_kph_str = f"{ws * 3.6:.1f} km/h"
        except ValueError:
            pass

    pressure_str = "--"
    if pressure_raw is not None and str(pressure_raw).strip() not in {"", "--"}:
        try:
            pr = float(str(pressure_raw).strip())
            if math.isfinite(pr):
                pressure_str = f"{pr:.1f} hPa"
        except ValueError:
            pass

    return {
        "air": f"{air_raw}°C" if air_raw and air_raw != "--" else "--",
        "track": f"{track_raw}°C" if track_raw and track_raw != "--" else "--",
        "humidity": f"{hum_raw}%" if hum_raw and hum_raw != "--" else "--",
        "rain": "WET" if rainfall else "DRY",
        "rainfall": rainfall,
        "wind_speed": wind_speed_str,
        "wind_kph": wind_kph_str,
        "wind_direction": format_wind_direction(wd.get("WindDirection")),
        "pressure": pressure_str,
    }


def format_extrapolated_clock(clock: dict) -> dict[str, Any]:
    """Normalize SignalR ExtrapolatedClock topic for live countdown rendering."""
    if not isinstance(clock, dict) or not clock:
        return {"utc": "", "remaining": "", "extrapolating": False}
    return {
        "utc": str(clock.get("Utc") or "").strip(),
        "remaining": str(clock.get("Remaining") or "").strip(),
        "extrapolating": parse_bool_flag(clock.get("Extrapolating"), False),
    }


_SAFE_RADIO_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_./-]+$")


def _sanitize_radio_url(raw_path: str, session_path: str) -> str | None:
    path = raw_path.strip().lstrip("/")
    if not path or "\\" in path or ".." in path.split("/"):
        return None
    if raw_path.strip().lower().startswith(("http://", "https://")):
        parsed = urlparse(raw_path.strip())
        if (
            parsed.scheme != "https"
            or parsed.hostname != "livetiming.formula1.com"
            or not parsed.path.startswith("/static/")
            or ".." in parsed.path.split("/")
        ):
            return None
        return raw_path.strip()
    if not session_path or ".." in session_path.split("/") or not _SAFE_RADIO_SEGMENT_RE.fullmatch(session_path):
        return None
    if not _SAFE_RADIO_SEGMENT_RE.fullmatch(path):
        return None
    return f"https://livetiming.formula1.com/static/{session_path}/{path}"


def build_radio_entries(
    team_radio: list[dict], session_info: dict
) -> tuple[str, Any, Any, list[dict]]:
    """Build playable static F1 team-radio entries from relative capture paths."""
    session_path = str(session_info.get("Path") or "").strip().strip("/")
    meeting = session_info.get("Meeting") or {}
    meeting_key = meeting.get("Key") if isinstance(meeting, dict) else None
    session_key = session_info.get("Key")
    radio: list[dict] = []
    for capture in team_radio:
        raw_path = str(capture.get("Path") or "")
        url = _sanitize_radio_url(raw_path, session_path)
        if not url:
            continue
        number = capture.get("RacingNumber")
        radio.append(
            {
                "session_key": session_key,
                "meeting_key": meeting_key,
                "date": capture.get("Utc") or "",
                "driver_number": int(number) if str(number).isdigit() else 0,
                "recording_url": url,
            }
        )
    return session_path, session_key, meeting_key, radio
