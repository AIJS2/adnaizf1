"""
Service layer that parses raw F1 SignalR messages into the structured
format expected by the LiveTimingPage frontend component.
"""

from __future__ import annotations

import base64
import json
import logging
import math
import re
import threading
import zlib
from datetime import datetime, timezone
from typing import Any

import numpy as np

from services import canonical_circuits, circuit_map_service
from services.signalr_parsers import (
    AVERAGE_LAP_SECONDS,
    FINISHED_SESSION_STATUSES,
    TEAM_LOOKUP,
    build_radio_entries,
    classify_rc_msg,
    deep_merge,
    extract_active_yellow_sectors,
    extract_driver_gap_and_interval,
    extract_driver_lap_time,
    extract_driver_sectors,
    extract_driver_tyre_details,
    extract_mini_sectors,
    format_extrapolated_clock,
    format_sector_value,
    format_weather,
    normalize_indexed_dicts,
    parse_bool_flag,
    parse_gap_seconds,
    parse_lap_time_seconds,
    resolve_track_status,
    segment_color,
    to_int,
)

logger = logging.getLogger(__name__)

_HEX_COLOR_RE = re.compile(r"^[0-9A-Fa-f]{6}$")
_NEXT_SEGMENT_RE = re.compile(
    r"\b(?:S?Q[123]|SESSION)\s+WILL\s+(?:START|RESUME)\s+AT\s+\d{1,2}:\d{2}\b",
    re.IGNORECASE,
)
_MAX_COMPRESSED_B64_CHARS = 2 * 1024 * 1024
_MAX_DECOMPRESSED_BYTES = 8 * 1024 * 1024

# Last non-empty radio capture published by any LiveTimingState instance.
# Team radio is intentionally kept across ``reset()`` so the REST fallback can
# still answer when OpenF1 is paywalled or unreachable after a session ends.
_radio_cache_lock = threading.Lock()
_radio_cache: dict[str, Any] = {}


class LiveTimingState:
    """
    Accumulates incremental SignalR updates and produces a full snapshot
    in the shape the frontend expects.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.driver_list: dict[str, dict] = {}  # keyed by racing number str
        self.timing_data: dict[str, dict] = {}  # keyed by racing number str
        self.timing_stats: dict[str, dict] = {}
        self.timing_app_data: dict[str, dict] = {}
        self.weather_data: dict[str, Any] = {}
        self.extrapolated_clock: dict[str, Any] = {}
        self.track_status: str = "GREEN"
        self.session_info: dict[str, Any] = {}
        self.session_status: str = ""
        self.session_started: str = ""
        self.archive_status: str = ""
        self.qualifying_part: int | None = None
        self.last_session: dict[str, Any] | None = None
        self.race_control_messages: list[dict] = []
        # Composite (Utc|Message) keys already buffered, so SignalR retries
        # that re-send the whole list cannot duplicate entries.
        self._race_control_keys: set[str] = set()
        self.lap_count: dict[str, Any] = {}
        self.team_radio: list[dict] = []
        self._team_radio_keys: set[str] = set()
        self.position_data: dict[str, dict] = {}
        self.car_data: dict[str, dict] = {}
        self.is_live: bool = True

    # ------------------------------------------------------------------
    # Ingest helpers - called when a SignalR message arrives
    # ------------------------------------------------------------------

    def reset(self) -> None:
        """Drop all accumulated data when a session is no longer live.

        Without this, a backend that stays up across race weekends would keep
        serving the previous session's drivers and timing rows. Only called
        when the schedule says no session is active; reconnects during a live
        session keep the accumulated state.
        """
        with self._lock:
            if self.session_info and self.timing_data and self._is_finished_locked():
                self.last_session = self._build_last_session_locked()

            self.driver_list.clear()
            self.timing_data.clear()
            self.timing_stats.clear()
            self.timing_app_data.clear()
            self.weather_data.clear()
            self.extrapolated_clock.clear()
            self.track_status = "GREEN"
            self.session_info.clear()
            self.session_status = ""
            self.session_started = ""
            self.archive_status = ""
            self.qualifying_part = None
            self.race_control_messages.clear()
            self._race_control_keys.clear()
            self.lap_count.clear()
            self.team_radio.clear()
            self._team_radio_keys.clear()
            self.position_data.clear()
            self.car_data.clear()
            self.is_live = False

    def store_last_session(self, session_payload: dict[str, Any]) -> None:
        """Store a hydrated last-session snapshot thread-safely."""
        if not isinstance(session_payload, dict) or not session_payload.get("lines"):
            return
        with self._lock:
            self.last_session = dict(session_payload)

    def update(self, topic: str, payload: Any) -> None:
        """Route an incoming SignalR topic+payload to the right handler under lock."""
        handler = self._get_topic_handler(topic)
        if handler:
            try:
                with self._lock:
                    handler(payload)
            except Exception:
                logger.exception(f"Error handling topic {topic}")

    def update_batch(self, result: dict[str, Any]) -> None:
        """Ingest a full SignalR initial snapshot atomically under lock."""
        if not isinstance(result, dict):
            return
        ordered_topics = [
            "SessionInfo",
            "SessionData",
            "ExtrapolatedClock",
            "DriverList",
            "WeatherData",
            "TrackStatus",
            "SessionStatus",
            "ArchiveStatus",
            "LapCount",
            "TimingStats",
            "TimingAppData",
            "RaceControlMessages",
            "TeamRadio",
            "Position.z",
            "CarData.z",
            "TimingData",
        ]
        seen = set(ordered_topics)
        extra_topics = [t for t in result.keys() if t not in seen]

        with self._lock:
            for topic in ordered_topics + extra_topics:
                if topic not in result:
                    continue
                handler = self._get_topic_handler(topic)
                if handler:
                    try:
                        handler(result[topic])
                    except Exception:
                        logger.exception(f"Error handling topic {topic}")

            if self.session_info and self.timing_data and self._is_finished_locked():
                self.last_session = self._build_last_session_locked()

    def _get_topic_handler(self, topic: str):
        return {
            "TimingData": self._handle_timing_data,
            "TimingStats": self._handle_timing_stats,
            "TimingAppData": self._handle_timing_app_data,
            "DriverList": self._handle_driver_list,
            "WeatherData": self._handle_weather,
            "ExtrapolatedClock": self._handle_extrapolated_clock,
            "TrackStatus": self._handle_track_status,
            "SessionInfo": self._handle_session_info,
            "SessionData": self._handle_session_data,
            "SessionStatus": self._handle_session_status,
            "ArchiveStatus": self._handle_archive_status,
            "RaceControlMessages": self._handle_race_control,
            "LapCount": self._handle_lap_count,
            "TeamRadio": self._handle_team_radio,
            "Position": self._handle_position,
            "Position.z": self._handle_position,
            "CarData": self._handle_car_data,
            "CarData.z": self._handle_car_data,
        }.get(topic)

    def _deep_merge(self, base: dict, update: dict) -> dict:
        """Recursively merge *update* into *base*, mutating base in place."""
        return deep_merge(base, update)

    # ---- topic handlers ----

    def _handle_timing_data(self, payload: Any) -> None:
        if not isinstance(payload, dict):
            return
        lines = payload.get("Lines", payload)
        if isinstance(lines, dict):
            for num, info in lines.items():
                if str(num).startswith("_") or not isinstance(info, dict):
                    continue
                if num not in self.timing_data:
                    self.timing_data[num] = {}
                self._deep_merge(self.timing_data[num], info)

    def _handle_timing_stats(self, payload: Any) -> None:
        if not isinstance(payload, dict):
            return
        lines = payload.get("Lines", payload)
        if isinstance(lines, dict):
            for num, info in lines.items():
                if str(num).startswith("_") or not isinstance(info, dict):
                    continue
                if num not in self.timing_stats:
                    self.timing_stats[num] = {}
                self._deep_merge(self.timing_stats[num], info)

    def _handle_timing_app_data(self, payload: Any) -> None:
        if not isinstance(payload, dict):
            return
        lines = payload.get("Lines", payload)
        if isinstance(lines, dict):
            for num, info in lines.items():
                if str(num).startswith("_") or not isinstance(info, dict):
                    continue
                if num not in self.timing_app_data:
                    self.timing_app_data[num] = {}
                self._deep_merge(self.timing_app_data[num], info)

    def _handle_driver_list(self, payload: Any) -> None:
        if isinstance(payload, dict):
            for num, info in payload.items():
                if str(num).startswith("_") or not isinstance(info, dict):
                    continue
                if num not in self.driver_list:
                    self.driver_list[num] = {}
                self._deep_merge(self.driver_list[num], info)

    def _handle_weather(self, payload: Any) -> None:
        if isinstance(payload, dict):
            self._deep_merge(self.weather_data, payload)

    def _handle_extrapolated_clock(self, payload: Any) -> None:
        if isinstance(payload, dict):
            self._deep_merge(self.extrapolated_clock, payload)

    def _handle_track_status(self, payload: Any) -> None:
        if isinstance(payload, dict):
            self.track_status = resolve_track_status(
                payload, current=self.track_status
            )

    def _handle_session_info(self, payload: Any) -> None:
        if isinstance(payload, dict):
            self._deep_merge(self.session_info, payload)
            archive = payload.get("ArchiveStatus")
            if isinstance(archive, dict) and archive.get("Status"):
                self.archive_status = str(archive.get("Status"))

    def _handle_session_data(self, payload: Any) -> None:
        if not isinstance(payload, dict):
            return
        for entry in normalize_indexed_dicts(payload.get("Series")):
            if "QualifyingPart" in entry:
                part = to_int(entry.get("QualifyingPart"))
                if part in (1, 2, 3):
                    self.qualifying_part = part
        for entry in normalize_indexed_dicts(payload.get("StatusSeries")):
            sess_status = str(entry.get("SessionStatus") or "").strip()
            if sess_status:
                self.session_status = sess_status
                self.session_started = ""
            if "TrackStatus" in entry:
                self.track_status = resolve_track_status(
                    entry.get("TrackStatus"), current=self.track_status
                )

    def _handle_session_status(self, payload: Any) -> None:
        if isinstance(payload, dict):
            status = str(payload.get("Status", "") or "")
            if status:
                self.session_status = status
            if "Started" in payload:
                self.session_started = str(payload.get("Started") or "")
            elif status:
                self.session_started = ""

    def _handle_archive_status(self, payload: Any) -> None:
        if isinstance(payload, dict):
            status = payload.get("Status")
            if status:
                self.archive_status = str(status)

    def _handle_race_control(self, payload: Any) -> None:
        if not isinstance(payload, dict):
            return
        msgs = payload.get("Messages", [])
        if isinstance(msgs, dict):
            entries = [
                msgs[k]
                for k in sorted(
                    msgs,
                    key=lambda x: int(x) if str(x).isdigit() else 0,
                )
            ]
        elif isinstance(msgs, list):
            entries = msgs
        else:
            entries = []

        # SignalR sends initial Messages oldest-first (index 0 .. N-1).
        # Reverse incoming entries before prepending and sort newest-first so
        # late-session flags (such as CHEQUERED FLAG at index 200+) are kept.
        fresh: list[dict] = []
        for m in reversed(entries):
            if not isinstance(m, dict):
                continue
            utc = str(
                m.get("Utc")
                or datetime.now(timezone.utc).strftime("%H:%M:%S")
            )
            text = str(m.get("Message") or "")
            key = f"{utc}|{text}"
            if key in self._race_control_keys:
                continue
            self._race_control_keys.add(key)
            fresh.append(
                {
                    "time": utc,
                    "msg": text,
                    "type": self._classify_rc_msg(m),
                }
            )

        if fresh:
            combined = fresh + self.race_control_messages
            combined.sort(key=lambda item: str(item.get("time") or ""), reverse=True)
            self.race_control_messages = combined[:50]
            self._race_control_keys = {
                f"{m['time']}|{m['msg']}" for m in self.race_control_messages
            }

    def _handle_lap_count(self, payload: Any) -> None:
        if isinstance(payload, dict):
            self._deep_merge(self.lap_count, payload)

    @staticmethod
    def _decode_compressed_payload(payload: Any) -> Any:
        if isinstance(payload, str):
            if len(payload) > _MAX_COMPRESSED_B64_CHARS:
                logger.warning(
                    "Dropping oversized compressed SignalR payload (%d chars)",
                    len(payload),
                )
                return None
            try:
                compressed = base64.b64decode(payload)
                decompressor = zlib.decompressobj(-zlib.MAX_WBITS)
                raw = decompressor.decompress(
                    compressed, _MAX_DECOMPRESSED_BYTES + 1
                )
                if (
                    len(raw) > _MAX_DECOMPRESSED_BYTES
                    or decompressor.unconsumed_tail
                ):
                    logger.warning(
                        "Dropping SignalR payload exceeding %d decompressed bytes",
                        _MAX_DECOMPRESSED_BYTES,
                    )
                    return None
                raw += decompressor.flush(1024)
                if len(raw) > _MAX_DECOMPRESSED_BYTES:
                    return None
                return json.loads(raw.decode("utf-8"))
            except Exception:
                return None
        return payload

    def _handle_position(self, payload: Any) -> None:
        decoded = self._decode_compressed_payload(payload)
        if not isinstance(decoded, dict):
            return
        frames = decoded.get("Position")
        if isinstance(frames, list) and frames:
            latest = frames[-1]
            entries = latest.get("Entries") if isinstance(latest, dict) else None
            if isinstance(entries, dict):
                for num, pos in entries.items():
                    if isinstance(pos, dict):
                        self.position_data[str(num)] = pos
        elif isinstance(decoded.get("Entries"), dict):
            for num, pos in decoded["Entries"].items():
                if isinstance(pos, dict):
                    self.position_data[str(num)] = pos

    def _handle_car_data(self, payload: Any) -> None:
        decoded = self._decode_compressed_payload(payload)
        if not isinstance(decoded, dict):
            return
        entries = decoded.get("Entries")
        if isinstance(entries, list) and entries:
            latest = entries[-1]
            cars = latest.get("Cars") if isinstance(latest, dict) else None
            if isinstance(cars, dict):
                for num, car in cars.items():
                    channels = car.get("Channels") if isinstance(car, dict) else None
                    if isinstance(channels, dict):
                        self.car_data[str(num)] = channels

    def _handle_team_radio(self, payload: Any) -> None:
        """Accumulate real team-radio captures from the F1 SignalR feed."""
        if not isinstance(payload, dict):
            return
        captures = payload.get("Captures")
        if isinstance(captures, dict):
            captures = list(captures.values())
        if not isinstance(captures, list):
            return

        fresh: list[dict] = []
        for cap in captures:
            if not isinstance(cap, dict):
                continue
            path = str(cap.get("Path") or "")
            utc = str(cap.get("Utc") or "")
            num = str(cap.get("RacingNumber") or "")
            if not path:
                continue
            key = f"{utc}|{path}|{num}"
            if key in self._team_radio_keys:
                continue
            self._team_radio_keys.add(key)
            fresh.append({"Utc": utc, "RacingNumber": num, "Path": path})

        if fresh:
            self.team_radio = sorted(
                fresh + self.team_radio,
                key=lambda c: c.get("Utc", ""),
                reverse=True,
            )[:50]
            self._team_radio_keys = {
                f"{c['Utc']}|{c['Path']}|{c['RacingNumber']}"
                for c in self.team_radio
            }

    @staticmethod
    def _classify_rc_msg(m: dict) -> str:
        return classify_rc_msg(m)

    # ------------------------------------------------------------------
    # Session metadata / finish detection
    # ------------------------------------------------------------------

    @staticmethod
    def _to_int(value: Any) -> int | None:
        return to_int(value)

    def _session_title_locked(self) -> str:
        meeting = self.session_info.get("Meeting") or {}
        if not isinstance(meeting, dict):
            meeting = {}
        meeting_name = str(meeting.get("Name") or "").strip()
        session_name = str(
            self.session_info.get("Name") or self.session_info.get("Type") or ""
        ).strip()
        if meeting_name and session_name:
            return f"{meeting_name} - {session_name}"
        return meeting_name or session_name

    def _circuit_locked(self) -> dict[str, Any] | None:
        return circuit_map_service.resolve_circuit(self.session_info)

    def _lap_values_locked(self) -> tuple[int | None, int | None]:
        return (
            self._to_int(self.lap_count.get("CurrentLap")),
            self._to_int(self.lap_count.get("TotalLaps")),
        )

    def _is_finished_locked(self) -> bool:
        """True once the feed has finalised the session or shown the flag."""
        session_info_status = str(
            self.session_info.get("SessionStatus") or ""
        ).strip().lower()
        status = str(self.session_status or "").strip().lower()
        started = str(self.session_started or "").strip().lower()
        archive = str(self.archive_status or "").strip().lower()

        hard_finished = {"finalised", "finalized", "aborted", "ends"}
        if (
            archive == "complete"
            or session_info_status in hard_finished
            or status in hard_finished
            or started in hard_finished
        ):
            return True

        live_active = {"started", "active", "green"}
        if status in live_active or started in live_active:
            return False

        session_kind = (
            f"{self.session_info.get('Type') or ''} "
            f"{self.session_info.get('Name') or ''}"
        ).lower()
        is_qualifying = any(
            tok in session_kind for tok in ("qualifying", "shootout")
        )
        if is_qualifying:
            if self.qualifying_part in (1, 2):
                return False
            return (
                status == "finished"
                or started == "finished"
                or session_info_status == "finished"
            )

        if (
            session_info_status in FINISHED_SESSION_STATUSES
            or status in FINISHED_SESSION_STATUSES
            or started in FINISHED_SESSION_STATUSES
        ):
            return True

        return any(
            "CHEQUERED FLAG" in str(message.get("msg") or "").upper()
            for message in self.race_control_messages
        )

    def _is_qualifying_session_locked(self) -> bool:
        session_kind = (
            f"{self.session_info.get('Type') or ''} "
            f"{self.session_info.get('Name') or ''}"
        ).lower()
        return any(tok in session_kind for tok in ("qualifying", "shootout"))

    def _pause_state_locked(
        self,
        session_state: str,
        clock: dict[str, Any],
        lines: list[dict[str, Any]],
    ) -> tuple[bool, str | None, str | None]:
        """Detect qualifying inter-segment breaks, red flags, and inactive holds."""
        if session_state != "live":
            return False, None, None

        session_kind = (
            f"{self.session_info.get('Type') or ''} "
            f"{self.session_info.get('Name') or ''}"
        ).lower()
        is_qualifying = self._is_qualifying_session_locked()
        is_sprint = "sprint" in session_kind
        q_prefix = "SQ" if is_sprint else "Q"

        status_lower = str(self.session_status or "").strip().lower()
        info_status_lower = str(
            self.session_info.get("SessionStatus") or ""
        ).strip().lower()
        effective_status = status_lower or info_status_lower
        track_upper = str(self.track_status or "").strip().upper()

        has_active_track_car = any(
            str(line.get("status") or "").upper() in {"TRACK", "PIT OUT"}
            for line in lines
        )
        clock_remaining = str(clock.get("remaining") or "").strip()
        clock_extrapolating = bool(clock.get("extrapolating"))
        clock_zero = clock_remaining in {"00:00:00", "0:00:00", "00:00"}
        has_part_lap = any(
            not line.get("knocked_out")
            and not line.get("retired")
            and str(line.get("best_lap") or "-") not in {"", "-"}
            for line in lines
        )

        next_start_msg: str | None = None
        for rc in self.race_control_messages:
            text = str(rc.get("msg") or "").strip()
            upper = text.upper()
            if "GREEN LIGHT" in upper:
                break
            if _NEXT_SEGMENT_RE.search(text):
                next_start_msg = text
                break

        if effective_status == "suspended" or "RED" in track_upper:
            return (
                True,
                "RED FLAG · SESSION SUSPENDED",
                next_start_msg or "Session suspended by Race Control",
            )

        if is_qualifying and not has_active_track_car and not clock_extrapolating:
            qualifying_stopped = (
                effective_status in {"inactive", "finished"}
                or bool(clock_remaining)
                or next_start_msg is not None
            )
            if qualifying_stopped:
                if self.qualifying_part == 1:
                    if (
                        effective_status == "finished"
                        or clock_zero
                        or has_part_lap
                        or next_start_msg is not None
                    ):
                        label = f"{q_prefix}1 → {q_prefix}2 BREAK"
                    else:
                        label = f"AWAITING {q_prefix}1 START"
                elif self.qualifying_part == 2:
                    if has_part_lap and (
                        effective_status == "finished"
                        or clock_zero
                        or next_start_msg is not None
                    ):
                        label = f"{q_prefix}2 → {q_prefix}3 BREAK"
                    else:
                        label = f"{q_prefix}1 → {q_prefix}2 BREAK"
                elif self.qualifying_part == 3:
                    label = f"{q_prefix}2 → {q_prefix}3 BREAK"
                else:
                    label = f"AWAITING {q_prefix}1 START"
                return (
                    True,
                    label,
                    next_start_msg or "All cars in pit lane · awaiting next segment",
                )

        if (
            effective_status == "inactive"
            and not has_active_track_car
            and not clock_extrapolating
        ):
            return (
                True,
                "SESSION PAUSED",
                next_start_msg or "Waiting for session to start",
            )

        return False, None, None

    def _session_state_locked(self) -> str:
        if self._is_finished_locked():
            return "finished"
        if self.timing_data or self.session_info:
            return "live"
        return "no_session"

    def _build_last_session_locked(
        self, snap: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        if snap is None:
            snap = self._build_snapshot_locked()
        leader_num: str | None = None
        for num, timing in self.timing_data.items():
            if str(timing.get("Position")) == "1":
                leader_num = num
                break
        leader = self.driver_list.get(leader_num or "", {})
        first_line = snap["lines"][0] if snap.get("lines") else {}

        return {
            "session_title": snap["session_title"],
            "session_state": "finished",
            "session_status": snap["session_status"],
            "archive_status": snap["archive_status"],
            "qualifying_part": snap.get("qualifying_part"),
            "circuit": snap["circuit"],
            "track_status": self.track_status,
            "trackStatus": self.track_status,
            "lap": snap["lap"],
            "total_laps": snap["total_laps"],
            "clock": dict(snap.get("clock") or {}),
            "leader": leader.get("Tla") or first_line.get("driver") or "",
            "leader_team": (
                leader.get("TeamName") or first_line.get("team") or ""
            ),
            "finished_at": datetime.now(timezone.utc).isoformat(),
            "lines": [dict(line) for line in snap.get("lines", [])],
            "weather": dict(snap.get("weather") or {}),
            "messages": [dict(msg) for msg in snap.get("messages", [])],
            "radio": [dict(r) for r in snap.get("radio", [])],
        }

    def last_session_snapshot(self) -> dict[str, Any] | None:
        with self._lock:
            if not self.last_session:
                return None
            snapshot = dict(self.last_session)
            if snapshot.get("circuit"):
                snapshot["circuit"] = dict(snapshot["circuit"])
            if isinstance(snapshot.get("clock"), dict):
                snapshot["clock"] = dict(snapshot["clock"])
            if isinstance(snapshot.get("lines"), list):
                snapshot["lines"] = [dict(line) for line in snapshot["lines"]]
            if isinstance(snapshot.get("weather"), dict):
                snapshot["weather"] = dict(snapshot["weather"])
            if isinstance(snapshot.get("messages"), list):
                snapshot["messages"] = [
                    dict(msg) for msg in snapshot["messages"]
                ]
            if isinstance(snapshot.get("radio"), list):
                snapshot["radio"] = [dict(r) for r in snapshot["radio"]]
            return snapshot

    @staticmethod
    def _parse_gap_seconds(value: Any) -> float | None:
        return parse_gap_seconds(value)

    @staticmethod
    def _extract_best_lap_and_speed(
        td: dict,
        ts: dict,
        *,
        qualifying_part: int | None = None,
        knocked_out: bool = False,
    ) -> tuple[str, str, int | None]:
        best_td = td.get("BestLapTime")
        best_td_dict = best_td if isinstance(best_td, dict) else {}
        best_val = (
            str(best_td_dict.get("Value") or "").strip()
            if isinstance(best_td, dict)
            else str(best_td or "").strip()
        )

        pb_ts = ts.get("PersonalBestLapTime")
        pb_ts_dict = pb_ts if isinstance(pb_ts, dict) else {}
        pb_pos = to_int(pb_ts_dict.get("Position"))

        if not best_val:
            best_laps_list = normalize_indexed_dicts(td.get("BestLapTimes"))
            if qualifying_part in (1, 2, 3) and not knocked_out:
                part_idx = qualifying_part - 1
                if 0 <= part_idx < len(best_laps_list):
                    best_val = str(
                        best_laps_list[part_idx].get("Value") or ""
                    ).strip()
            elif knocked_out:
                for entry in reversed(best_laps_list):
                    cand = str(entry.get("Value") or "").strip()
                    if cand:
                        best_val = cand
                        break
            if not best_val and (
                qualifying_part in (None, 1) or knocked_out
            ):
                best_val = str(pb_ts_dict.get("Value") or "").strip()

        if not best_val:
            best_color = "neutral"
        elif best_td_dict.get("OverallFastest") or (
            qualifying_part in (None, 1) and not knocked_out and pb_pos == 1
        ):
            best_color = "purple"
        elif best_td_dict.get("PersonalFastest") or best_val:
            best_color = "green"
        else:
            best_color = "neutral"

        speeds = td.get("Speeds") if isinstance(td.get("Speeds"), dict) else {}
        st_live = speeds.get("ST") if isinstance(speeds.get("ST"), dict) else {}
        speed_trap = to_int(st_live.get("Value"))
        best_speeds = (
            ts.get("BestSpeeds")
            if isinstance(ts.get("BestSpeeds"), dict)
            else {}
        )
        st_best = (
            best_speeds.get("ST")
            if isinstance(best_speeds.get("ST"), dict)
            else {}
        )
        best_st_val = to_int(st_best.get("Value"))
        if speed_trap is None:
            speed_trap = best_st_val
        elif best_st_val is not None and speed_trap < 260 and best_st_val > speed_trap:
            speed_trap = best_st_val
        if speed_trap is None:
            for alt_key in ("FL", "I1", "I2"):
                alt_live = speeds.get(alt_key) if isinstance(speeds.get(alt_key), dict) else {}
                alt_best = best_speeds.get(alt_key) if isinstance(best_speeds.get(alt_key), dict) else {}
                cand = to_int(alt_live.get("Value")) or to_int(alt_best.get("Value"))
                if cand is not None:
                    speed_trap = cand
                    break

        return (best_val if best_val else "-"), best_color, speed_trap

    @staticmethod
    def _extract_car_telemetry(channels: dict | None) -> dict[str, Any] | None:
        if not isinstance(channels, dict) or not channels:
            return None
        rpm = to_int(channels.get("0"))
        speed = to_int(channels.get("2"))
        gear = to_int(channels.get("3"))
        throttle = to_int(channels.get("4"))
        brake = to_int(channels.get("5"))
        drs_raw = to_int(channels.get("45"))
        if speed is None and rpm is None and gear is None:
            return None
        return {
            "speed": speed or 0,
            "rpm": rpm or 0,
            "gear": gear or 0,
            "throttle": throttle or 0,
            "brake": brake or 0,
            "drs": bool(drs_raw is not None and drs_raw >= 10),
        }

    # ------------------------------------------------------------------
    # Snapshot builder - produces the dict the frontend expects
    # ------------------------------------------------------------------

    def snapshot(self) -> dict:
        """
        Build a full TimingData payload matching the frontend contract.
        Thread-safe under self._lock.
        """
        with self._lock:
            snap = self._build_snapshot_locked()
            if (
                snap["session_state"] == "finished"
                and snap["lines"]
                and self.session_info
            ):
                self.last_session = self._build_last_session_locked(snap)
            return snap

    def _build_snapshot_locked(self) -> dict[str, Any]:
        session_title = self._session_title_locked()
        circuit = self._circuit_locked()
        lap, total_laps = self._lap_values_locked()
        session_state = self._session_state_locked()
        clock = format_extrapolated_clock(self.extrapolated_clock)

        lines: list[dict] = []
        driver_keys = list(self.timing_data.keys())

        for num in driver_keys:
            td = self.timing_data.get(num, {})
            dl = self.driver_list.get(num, {})
            ta = self.timing_app_data.get(num, {})
            ts = self.timing_stats.get(num, {})

            abbr = dl.get("Tla", dl.get("RacingNumber", num))
            full_name = str(
                dl.get("FullName") or dl.get("BroadcastName") or ""
            ).strip()
            team = dl.get("TeamName", TEAM_LOOKUP.get(str(num), "Unknown"))
            raw_colour = str(dl.get("TeamColour") or "").strip().lstrip("#")
            team_color = (
                f"#{raw_colour.upper()}"
                if _HEX_COLOR_RE.match(raw_colour)
                else None
            )

            position = td.get("Position", td.get("Line", 0))
            position_int = (
                int(position) if str(position).isdigit() else 99
            )

            s0, s1, s2 = extract_driver_sectors(td)
            tyre_info = extract_driver_tyre_details(ta, position_int)
            current_compound = (
                tyre_info["tyre"]
                if tyre_info["stints_count"] > 0
                else "M"
            )

            stint_based_pits = max(0, tyre_info["stints_count"] - 1)
            pits_raw = td.get("NumberOfPitStops")
            if pits_raw is not None and str(pits_raw).isdigit():
                pits = max(int(str(pits_raw)), stint_based_pits)
            else:
                pits = stint_based_pits

            retired = bool(
                td.get("Retired", False)
                or td.get("Stopped", False)
            )
            knocked_out = bool(td.get("KnockedOut", False))
            cutoff = bool(td.get("Cutoff", False))
            in_pit = bool(td.get("InPit", False))
            pit_out = bool(td.get("PitOut", False))
            status = (
                "OUT"
                if retired
                else (
                    "KO"
                    if knocked_out
                    else (
                        "PIT"
                        if in_pit
                        else ("PIT OUT" if pit_out else "TRACK")
                    )
                )
            )

            gap_to_leader, interval_val = extract_driver_gap_and_interval(
                td,
                position_int,
                qualifying_part=self.qualifying_part,
                knocked_out=knocked_out,
            )
            interval_obj = td.get("IntervalToPositionAhead")
            catching = (
                parse_bool_flag(interval_obj.get("Catching"), False)
                if isinstance(interval_obj, dict)
                else False
            )

            gap_seconds = self._parse_gap_seconds(gap_to_leader)
            if gap_seconds is None and position_int > 1:
                gap_seconds = self._parse_gap_seconds(interval_val)
            if position_int == 1 and not knocked_out:
                gap_seconds = 0.0

            last_lap_dict, last_lap_value = extract_driver_lap_time(
                td,
                qualifying_part=self.qualifying_part,
                knocked_out=knocked_out,
            )
            best_lap, best_lap_color, speed_trap = (
                self._extract_best_lap_and_speed(
                    td,
                    ts,
                    qualifying_part=self.qualifying_part,
                    knocked_out=knocked_out,
                )
            )
            if (
                self.qualifying_part in (2, 3)
                and not knocked_out
                and position_int == 1
                and best_lap == "-"
            ):
                gap_to_leader = "-"
            laps_completed = to_int(td.get("NumberOfLaps"))
            car_telemetry = self._extract_car_telemetry(
                self.car_data.get(str(num))
            )

            if retired:
                if not laps_completed and best_lap == "-":
                    gap_to_leader = "DNS"
                    interval_val = "-"
                else:
                    gap_to_leader = "DNF"
                    interval_val = f"{laps_completed}L" if laps_completed else "-"

            s1_val = format_sector_value(s0)
            s2_val = format_sector_value(s1)
            s3_val = format_sector_value(s2)
            s1_color = self._segment_color(s0) if s1_val != "-" else "neutral"
            s2_color = self._segment_color(s1) if s2_val != "-" else "neutral"
            s3_color = self._segment_color(s2) if s3_val != "-" else "neutral"
            lap_color = self._segment_color(last_lap_dict) if last_lap_value != "-" else "neutral"

            # When a session is finished and final-lap sectors were slow cool-down/wet laps,
            # use TimingStats.BestSectors values & positions if available so the classification
            # table shows each driver's representative race sector times and colors
            best_sectors_raw = ts.get("BestSectors")
            if isinstance(best_sectors_raw, dict):
                best_sectors_list = [
                    best_sectors_raw.get("0", {}),
                    best_sectors_raw.get("1", {}),
                    best_sectors_raw.get("2", {}),
                ]
            elif isinstance(best_sectors_raw, list):
                best_sectors_list = best_sectors_raw
            else:
                best_sectors_list = []

            if len(best_sectors_list) >= 3:
                if session_state == "finished":
                    bs0 = str(best_sectors_list[0].get("Value") or "").strip() if isinstance(best_sectors_list[0], dict) else ""
                    bs1 = str(best_sectors_list[1].get("Value") or "").strip() if isinstance(best_sectors_list[1], dict) else ""
                    bs2 = str(best_sectors_list[2].get("Value") or "").strip() if isinstance(best_sectors_list[2], dict) else ""
                    if bs0:
                        s1_val = bs0
                    if bs1:
                        s2_val = bs1
                    if bs2:
                        s3_val = bs2
                for idx_sec, cur_col in enumerate((s1_color, s2_color, s3_color)):
                    if cur_col == "yellow" and isinstance(best_sectors_list[idx_sec], dict):
                        b_pos = to_int(best_sectors_list[idx_sec].get("Position"))
                        if b_pos == 1:
                            if idx_sec == 0:
                                s1_color = "purple"
                            elif idx_sec == 1:
                                s2_color = "purple"
                            else:
                                s3_color = "purple"
                        elif b_pos is not None and 2 <= b_pos <= 6:
                            if idx_sec == 0:
                                s1_color = "green"
                            elif idx_sec == 1:
                                s2_color = "green"
                            else:
                                s3_color = "green"

            lines.append(
                {
                    "driver": abbr,
                    "full_name": full_name,
                    "racing_number": str(num),
                    "team": team,
                    "team_color": team_color,
                    "position": position_int,
                    "grid_pos": tyre_info["grid_pos"],
                    "pos_change": tyre_info["pos_change"],
                    "laps_completed": laps_completed,
                    "gap": gap_to_leader,
                    "interval": interval_val,
                    "catching": catching,
                    "lastLap": last_lap_value,
                    "best_lap": best_lap,
                    "best_lap_color": best_lap_color,
                    "speed_trap": speed_trap,
                    "lap_time_num": 0,
                    "bestLapNum": 0,
                    "sector1": s1_val,
                    "sector2": s2_val,
                    "sector3": s3_val,
                    "s1_num": 0,
                    "s2_num": 0,
                    "s3_num": 0,
                    "s1_color": s1_color,
                    "s2_color": s2_color,
                    "s3_color": s3_color,
                    "s1_segments": extract_mini_sectors(s0, in_pit=in_pit, sector_color_hint=s1_color),
                    "s2_segments": extract_mini_sectors(s1, in_pit=in_pit, sector_color_hint=s2_color),
                    "s3_segments": extract_mini_sectors(s2, in_pit=in_pit, sector_color_hint=s3_color),
                    "lap_color": lap_color,
                    "tyre": current_compound if (laps_completed or best_lap != "-" or not retired) else "-",
                    "tyre_compound": tyre_info["tyre_compound"],
                    "tyre_age": tyre_info["tyre_age"],
                    "tyre_new": tyre_info["tyre_new"],
                    "start_laps": tyre_info["start_laps"],
                    "pits": pits,
                    "status": status,
                    "retired": retired,
                    "knocked_out": knocked_out,
                    "cutoff": cutoff,
                    "gap_seconds": gap_seconds,
                    "progress": 0.0,
                    "stints": tyre_info["stints"],
                    "telemetry": car_telemetry,
                }
            )

        lines.sort(key=lambda x: x["position"])
        if self.qualifying_part in (2, 3):
            best_idx: int | None = None
            best_sec: float | None = None
            for idx, line in enumerate(lines):
                if line.get("knocked_out") or line.get("retired"):
                    continue
                sec = parse_lap_time_seconds(line.get("best_lap"))
                if sec is not None and (best_sec is None or sec < best_sec):
                    best_sec = sec
                    best_idx = idx
            if best_idx is not None:
                lines[best_idx]["best_lap_color"] = "purple"
        canonical = canonical_circuits.get_canonical_circuit(
            circuit.get("key") if isinstance(circuit, dict) else None,
            country=circuit.get("country") if isinstance(circuit, dict) else None,
            location=circuit.get("location") if isinstance(circuit, dict) else None,
        )
        can_xs = canonical.get("x") if isinstance(canonical, dict) else None
        can_ys = canonical.get("y") if isinstance(canonical, dict) else None
        can_ds = canonical.get("norm_distance") if isinstance(canonical, dict) else None
        can_rot = float(canonical.get("rotation", 0.0)) if isinstance(canonical, dict) else 0.0
        has_can_track = (
            isinstance(can_xs, list)
            and isinstance(can_ys, list)
            and isinstance(can_ds, list)
            and len(can_xs) == len(can_ys) == len(can_ds)
            and len(can_xs) > 3
        )
        if has_can_track:
            can_x_arr = np.asarray(can_xs, dtype=np.float64)
            can_y_arr = np.asarray(can_ys, dtype=np.float64)
            can_d_arr = np.asarray(can_ds, dtype=np.float64)
            rad = math.radians(can_rot)
            cos_a, sin_a = math.cos(rad), math.sin(rad)
        else:
            can_x_arr = can_y_arr = can_d_arr = None
            cos_a = sin_a = 0.0

        running_gap = 0.0
        pit_index = 0
        assigned_track_leader = False
        leader_gap_offset = 0.0
        for index, line in enumerate(lines):
            status_val = str(line.get("status") or "").upper()
            gap_seconds = line.get("gap_seconds")
            interval_sec = self._parse_gap_seconds(line.get("interval"))

            if (
                line.get("retired")
                or line.get("knocked_out")
                or status_val in {"OUT", "KO"}
            ):
                line["progress"] = 0.0
                continue

            if status_val == "PIT":
                line["progress"] = round(max(0.90, 0.99 - pit_index * 0.005), 4)
                pit_index += 1
            elif not assigned_track_leader:
                assigned_track_leader = True
                if line["position"] == 1:
                    line["gap_seconds"] = 0.0
                    leader_gap_offset = 0.0
                else:
                    leader_gap_offset = (
                        float(gap_seconds) if gap_seconds is not None else 0.0
                    )
                line["progress"] = 0.0
                running_gap = 0.0
            elif gap_seconds is not None:
                rel_gap = max(0.0, float(gap_seconds) - leader_gap_offset)
                if rel_gap >= AVERAGE_LAP_SECONDS:
                    if interval_sec is not None and 0 < interval_sec < AVERAGE_LAP_SECONDS:
                        running_gap += float(interval_sec)
                    else:
                        running_gap += 3.2
                    sub_lap = (running_gap % (AVERAGE_LAP_SECONDS * 0.92)) / AVERAGE_LAP_SECONDS
                    line["progress"] = round(min(max(sub_lap, 0.05), 0.96), 4)
                else:
                    running_gap = rel_gap
                    line["progress"] = min(
                        max(rel_gap, 0.5) / AVERAGE_LAP_SECONDS,
                        0.9,
                    )
            else:
                if interval_sec is not None and 0 < interval_sec < AVERAGE_LAP_SECONDS:
                    running_gap += float(interval_sec)
                    line["progress"] = min(
                        max(running_gap % AVERAGE_LAP_SECONDS, 0.5) / AVERAGE_LAP_SECONDS,
                        0.94,
                    )
                else:
                    line["progress"] = min(0.04 + index * 0.012, 0.9)

            rnum = line.get("racing_number")
            pos_entry = self.position_data.get(str(rnum)) if rnum else None
            if (
                has_can_track
                and isinstance(pos_entry, dict)
                and can_x_arr is not None
                and can_y_arr is not None
                and can_d_arr is not None
            ):
                px = pos_entry.get("X")
                py = pos_entry.get("Y")
                if isinstance(px, (int, float)) and isinstance(py, (int, float)) and (px != 0 or py != 0):
                    rx = float(px) * cos_a - float(py) * sin_a
                    ry = -(float(px) * sin_a + float(py) * cos_a)
                    dx = can_x_arr - rx
                    dy = can_y_arr - ry
                    best_i = int(np.argmin(dx * dx + dy * dy))
                    line["progress"] = float(can_d_arr[best_i])

        session_paused, pause_reason, pause_detail = self._pause_state_locked(
            session_state, clock, lines
        )

        weather = format_weather(self.weather_data)

        _, session_key, meeting_key, radio = build_radio_entries(
            self.team_radio, self.session_info
        )

        if radio:
            _publish_radio_cache(
                {
                    "session_title": session_title,
                    "session_key": session_key,
                    "meeting_key": meeting_key,
                    "data": radio,
                }
            )

        track_upper = str(self.track_status or "").strip().upper()
        is_track_clear = track_upper in {
            "",
            "GREEN",
            "ALL CLEAR",
            "ALLCLEAR",
            "CLEAR",
        }
        if is_track_clear or session_state == "finished":
            yellow_sectors: list[int] = []
            double_yellow_sectors: list[int] = []
        else:
            yellow_sectors, double_yellow_sectors = extract_active_yellow_sectors(
                self.race_control_messages, newest_first=True
            )

        return {
            "type": "TimingData",
            "is_live_session": self.is_live,
            "session_state": session_state,
            "session_paused": session_paused,
            "pause_reason": pause_reason,
            "pause_detail": pause_detail,
            "session_title": session_title,
            "session_status": self.session_status,
            "archive_status": self.archive_status,
            "qualifying_part": self.qualifying_part,
            "circuit": circuit,
            "lap": lap,
            "total_laps": total_laps,
            "clock": clock,
            "lines": lines,
            "trackStatus": self.track_status,
            "yellow_sectors": yellow_sectors,
            "double_yellow_sectors": double_yellow_sectors,
            "weather": weather,
            "messages": list(self.race_control_messages[:40]),
            "radio": radio,
        }

    @staticmethod
    def _segment_color(segment: dict) -> str:
        """Map F1 OverallFastest / PersonalFastest flags to color names."""
        return segment_color(segment)


def _publish_radio_cache(payload: dict[str, Any]) -> None:
    """Remember the latest playable SignalR radio clips for the REST fallback."""
    data = payload.get("data") or []
    if not data:
        return
    with _radio_cache_lock:
        _radio_cache.clear()
        _radio_cache.update(
            {
                "session_title": payload.get("session_title") or "",
                "session_key": payload.get("session_key"),
                "meeting_key": payload.get("meeting_key"),
                "data": [dict(item) for item in data],
            }
        )


def get_cached_radio() -> dict[str, Any]:
    """Return the last non-empty SignalR radio capture set (never raises)."""
    with _radio_cache_lock:
        if not _radio_cache:
            return {"session_title": "", "data": []}
        return {
            "session_title": _radio_cache.get("session_title") or "",
            "session_key": _radio_cache.get("session_key"),
            "meeting_key": _radio_cache.get("meeting_key"),
            "data": [dict(item) for item in _radio_cache.get("data") or []],
        }


def clear_radio_cache() -> None:
    """Drop the cached radio captures (used by tests and cache resets)."""
    with _radio_cache_lock:
        _radio_cache.clear()
