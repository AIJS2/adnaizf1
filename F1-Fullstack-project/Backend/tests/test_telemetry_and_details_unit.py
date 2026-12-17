"""
Unit tests for Wave 2 Backend God Nodes and core services:
- services.race_details_service (_compute_race_details, _empty_race_payload, _get_fallback_upcoming_race, get_race_details)
- services.telemetry_service (process_telemetry_compare, _sanitize_driver_codes, _canonical_circuit_xy)
- services.openf1_telemetry (collect, driver_options, _frame_from_rows)
- services.openf1_lap_fallback (build_race_blocks, build_starting_grid, build_fastest_lap_rows)
- services.profiles_service (_normalize_slug, process_driver_profile, process_team_profile)
- services.races_service (_is_sprint_event, compute_fastf1_all_races)
- services.canonical_circuits (get_canonical_circuit, interpolate_canonical_coords)
- services.spline_smooth (_unique_waypoints, smooth_curve)
- services.standings_db (get_driver_standings_from_db, get_constructor_standings_from_db)
- services.scraper (strip_driver_abbreviation, _fallback_candidates)
"""

import json
import logging
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from fastapi import HTTPException
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["SENTRY_DSN"] = ""
os.environ.setdefault("ENVIRONMENT", "test")

from config.observability import InterceptHandler, setup_observability
from utils.auth import require_api_key
from services.canonical_circuits import (
    get_canonical_circuit,
    interpolate_canonical_coords,
)
from services.openf1_lap_fallback import (
    build_fastest_lap_rows,
    build_race_blocks,
    build_starting_grid,
)
from services.openf1_telemetry import (
    _frame_from_rows,
    collect,
    driver_options,
)
from services.profiles_service import (
    _normalize_slug,
    process_driver_profile,
    process_team_profile,
)
from services.race_details_service import (
    _compute_race_details,
    _empty_race_payload,
    _format_points,
    _get_fallback_upcoming_race,
    _race_status,
    compute_fastf1_race_details,
)
from services.races_service import (
    _is_sprint_event,
    compute_fastf1_all_races,
)
from services.scraper import (
    _fallback_candidates,
    strip_driver_abbreviation,
)
from services.spline_smooth import (
    _unique_waypoints,
    smooth_curve,
)
from services.standings_db import (
    get_constructor_standings_from_db,
    get_driver_standings_from_db,
)
from datetime import datetime, timezone
from services.telemetry_service import (
    _assemble_payload,
    _build_empty_payload,
    _no_lap_reason,
    _prepare_driver_trace,
    _sanitize_car_channels,
    get_telemetry_drivers_list,
    process_telemetry_compare,
)


class TestWave2BackendServicesUnit(unittest.TestCase):
    # --- race_details_service ---

    def test_empty_race_payload_and_fallback_upcoming(self):
        payload = _empty_race_payload(
            {"race_name": "Japanese Grand Prix", "circuit": "Suzuka", "date": "2026-03-29"},
            status="Upcoming",
            message="Preview",
            round_number=3,
        )
        self.assertEqual(payload["race_name"], "Japanese Grand Prix")
        self.assertEqual(payload["status"], "Upcoming")
        self.assertIsNone(payload["results"])

        with patch(
            "services.race_details_service._read_cache",
            return_value=[
                {"round": 3, "name": "Japanese Grand Prix", "date": "2099-03-29"},
                {"round": 1, "name": "Australian Grand Prix", "date": "2020-03-08"},
            ],
        ):
            fb_future = _get_fallback_upcoming_race(2026, 3)
            self.assertIsNotNone(fb_future)
            self.assertEqual(fb_future["status"], "Upcoming")

            fb_past = _get_fallback_upcoming_race(2026, 1)
            self.assertIsNotNone(fb_past)
            self.assertEqual(fb_past["status"], "Completed")

    def test_race_status_uses_calendar_when_upstream_has_no_results(self):
        with patch(
            "services.race_details_service.pd.Timestamp",
            wraps=pd.Timestamp,
        ) as timestamp:
            timestamp.now.return_value = pd.Timestamp("2026-11-11", tz="UTC")
            self.assertEqual(
                _race_status({"date": "2026-11-09"}, None, []),
                "Completed",
            )

        self.assertEqual(
            _race_status({"date": "2099-11-09"}, None, []),
            "Upcoming",
        )

    def test_compute_race_details_invalid_year_and_get_race_details(self):
        data = compute_fastf1_race_details(1940, 1)
        self.assertIn("error", data)

        with patch("services.race_details_service.load_event_schedule", return_value=None), patch(
            "services.race_details_service._get_fallback_upcoming_race",
            return_value=_empty_race_payload(
                {"race_name": "Australian Grand Prix", "circuit": "Albert Park", "date": "2026-03-08"},
                status="Upcoming",
                message="Preview",
                round_number=1,
            ),
        ):
            res = compute_fastf1_race_details(2026, 1)
            self.assertEqual(res["status"], "Upcoming")
            raw = _compute_race_details(2026, 1)
            self.assertEqual(raw["status"], "Upcoming")

    # --- telemetry_service ---

    def test_sanitize_driver_codes_and_process_telemetry_compare_validation(self):
        self.assertIn("Did not start", _no_lap_reason("Did not start", 0))
        empty = _build_empty_payload("No telemetry", ["VER", "NOR"])
        self.assertEqual(empty["drivers"], [])
        self.assertEqual(empty["telemetry"], [])

        # Out-of-range year returns empty telemetry payload or empty list
        out_year = process_telemetry_compare(1940, 1, ["VER", "NOR"])
        self.assertEqual(out_year["drivers"], [])
        self.assertEqual(out_year["unavailable_drivers"], ["VER", "NOR"])
        self.assertEqual(get_telemetry_drivers_list(1940, 1), [])

        # Out-of-range round returns empty telemetry payload without network fetch
        no_drv = process_telemetry_compare(2026, 99, ["VER", "NOR"])
        self.assertEqual(no_drv["drivers"], [])
        self.assertEqual(no_drv["telemetry"], [])

        # Duplicate driver codes are deduplicated at entry
        dup_drv = process_telemetry_compare(1940, 1, ["VER", "VER", "nor"])
        self.assertEqual(dup_drv["unavailable_drivers"], ["VER", "NOR"])

    def test_telemetry_single_flight_shares_concurrent_computation(self):
        calls = 0

        def compute(*_args):
            nonlocal calls
            calls += 1
            time.sleep(0.2)
            return {"drivers": ["VER"], "telemetry": [{"distance": 0}]}

        with patch(
            "services.telemetry_service._process_telemetry_compare",
            side_effect=compute,
        ):
            with ThreadPoolExecutor(max_workers=4) as executor:
                results = list(
                    executor.map(
                        lambda _index: process_telemetry_compare(
                            2026, 1, ["VER"], None
                        ),
                        range(4),
                    )
                )

        self.assertEqual(calls, 1)
        self.assertEqual(results, [results[0]] * 4)
        self.assertIsNot(results[0], results[1])

    # --- openf1_telemetry ---

    def test_openf1_telemetry_frame_and_collect_no_session(self):
        car_rows = [
            {"date": "2026-03-08T05:00:00Z", "speed": 250, "throttle": 100, "brake": 0, "n_gear": 7, "drs": 12},
            {"date": "2026-03-08T05:00:01Z", "speed": 280, "throttle": 100, "brake": 0, "n_gear": 8, "drs": 12},
        ]
        loc_rows = [
            {"date": "2026-03-08T05:00:00Z", "x": 100.0, "y": 200.0},
            {"date": "2026-03-08T05:00:01Z", "x": 150.0, "y": 250.0},
        ]
        frame = _frame_from_rows(car_rows, loc_rows, round_number=None)
        self.assertIsNotNone(frame)
        self.assertIn("Distance", frame.columns)
        self.assertEqual(len(frame), 2)

        with (
            patch("services.openf1_telemetry.openf1_service.session_key_for", return_value=None),
            patch("services.openf1_telemetry._circuit_for_round", return_value="Melbourne"),
            patch("services.openf1_telemetry._throttle"),
        ):
            self.assertIsNone(collect(2026, 99, ["VER", "NOR"]))
            self.assertEqual(driver_options(2026, 99), [])

    # --- openf1_lap_fallback ---

    def test_openf1_lap_fallback_builders(self):
        self.assertEqual(build_fastest_lap_rows(None), [])
        self.assertEqual(build_starting_grid(None), [])
        self.assertEqual(build_race_blocks(None, {}), {})

        mock_drivers = [
            {"driver_number": 1, "full_name": "Max Verstappen", "team_name": "Red Bull Racing", "name_acronym": "VER"},
            {"driver_number": 4, "full_name": "Lando Norris", "team_name": "McLaren", "name_acronym": "NOR"},
        ]
        mock_laps = [
            {"driver_number": 1, "lap_number": 1, "lap_duration": 82.5, "is_pit_out_lap": False},
            {"driver_number": 4, "lap_number": 1, "lap_duration": 81.9, "is_pit_out_lap": False},
        ]
        with patch("services.openf1_lap_fallback.openf1_service.get_drivers", return_value=mock_drivers), patch(
            "services.openf1_lap_fallback.openf1_service.get_laps", return_value=mock_laps
        ), patch("services.openf1_lap_fallback._pause"):
            fl_rows = build_fastest_lap_rows(9999)
            self.assertEqual(len(fl_rows), 2)
            self.assertEqual(fl_rows[0]["driver_number"], 4)
            self.assertEqual(fl_rows[0]["position"], 1)

    # --- profiles_service ---

    def test_profiles_service_driver_and_team(self):
        self.assertEqual(_normalize_slug("Sergio Pérez-Test"), "sergio_perez_test")
        champ_data = {
            "drivers": [
                {
                    "id": "max_verstappen",
                    "name": "Max Verstappen",
                    "abbreviation": "VER",
                    "driver_number": 1,
                    "team": "Red Bull Racing",
                    "position": 1,
                    "points": 25.0,
                    "wins": 1,
                    "podiums": 1,
                    "poles": 1,
                },
                {
                    "id": "liam_lawson",
                    "name": "Liam Lawson",
                    "abbreviation": "LAW",
                    "driver_number": 30,
                    "team": "Red Bull Racing",
                    "position": 8,
                    "points": 4.0,
                    "wins": 0,
                    "podiums": 0,
                    "poles": 0,
                },
            ],
            "teams": [
                {
                    "id": "red_bull",
                    "name": "Red Bull Racing",
                    "position": 1,
                    "points": 29.0,
                    "wins": 1,
                    "podiums": 1,
                }
            ],
            "session_results": [],
        }
        drv = process_driver_profile(champ_data, 2026, "VER")
        self.assertEqual(drv["name"], "Max Verstappen")
        self.assertEqual(drv["teammate"]["abbreviation"], "LAW")

        team = process_team_profile(champ_data, 2026, "red-bull-racing")
        self.assertEqual(team["name"], "Red Bull Racing")
        self.assertEqual(len(team["drivers"]), 2)

    # --- races_service ---

    def test_races_service_sprint_and_invalid_year(self):
        self.assertTrue(_is_sprint_event({"EventFormat": "sprint_qualifying"}))
        self.assertFalse(_is_sprint_event({"EventFormat": "conventional", "Session1": "Practice 1"}))
        self.assertEqual(compute_fastf1_all_races(1940), [])

    # --- canonical_circuits & spline_smooth ---

    def test_canonical_circuits_and_spline_smooth(self):
        circuit = get_canonical_circuit(1)
        if circuit is not None:
            self.assertIn("x", circuit)
            interp = interpolate_canonical_coords(1, [0.0, 0.5, 1.0])
            self.assertIsNotNone(interp)
            self.assertEqual(len(interp[0]), 3)

    def test_canonical_context_overrides_conflicting_round_number(self):
        circuit = get_canonical_circuit(1, location="Sakhir", country="Bahrain")
        self.assertIsNotNone(circuit)
        self.assertEqual(circuit["location"], "Sakhir")
        self.assertEqual(circuit["country"], "Bahrain")

        t = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        x = pd.Series(np.cos(t) * 100.0)
        y = pd.Series(np.sin(t) * 100.0)
        ux, uy = _unique_waypoints(x, y)
        self.assertEqual(len(ux), 20)
        sx, sy = smooth_curve(x, y, n_points=50)
        self.assertEqual(len(sx), 50)
        self.assertEqual(len(sy), 50)

    # --- standings_db & scraper ---

    def test_standings_db_and_scraper_helpers(self):
        self.assertEqual(strip_driver_abbreviation("Kimi AntonelliANT"), "Kimi Antonelli")
        self.assertEqual(strip_driver_abbreviation("Max VERSTAPPEN"), "Max VERSTAPPEN")
        candidates = _fallback_candidates(2026)
        self.assertTrue(any("f1_official_standings_2026.json" in c for c in candidates))

        with patch("services.standings_db.get_sqlite_conn", return_value=None):
            self.assertEqual(get_driver_standings_from_db(2026), [])
            self.assertEqual(get_constructor_standings_from_db(2026), [])

    # --- auth & observability ---

    def test_auth_and_observability_helpers(self):
        with patch.dict(os.environ, {"API_KEY": ""}, clear=False):
            with self.assertRaises(HTTPException) as ctx_unconfigured:
                require_api_key(None)
            self.assertEqual(ctx_unconfigured.exception.status_code, 503)

        with patch.dict(os.environ, {"API_KEY": "secret-f1-key"}, clear=False):
            with self.assertRaises(HTTPException) as ctx_missing:
                require_api_key(None)
            self.assertEqual(ctx_missing.exception.status_code, 401)

            require_api_key("secret-f1-key")
            with self.assertRaises(HTTPException) as ctx_invalid:
                require_api_key("wrong-key")
            self.assertEqual(ctx_invalid.exception.status_code, 401)

        handler = InterceptHandler()
        record = logging.LogRecord(
            name="test", level=logging.INFO, pathname=__file__, lineno=1, msg="hello", args=(), exc_info=None
        )
        handler.emit(record)
        self.assertTrue(callable(setup_observability))

    def test_fia_half_points_warm_cache_driver_codes_and_seed_standings_roundtrip(self):
        from scripts.seed_standings import init_schema, seed_data
        from services.standings_db import get_sqlite_conn
        from warm_cache import _extract_driver_codes

        self.assertEqual(_format_points(25.0), 25)
        self.assertIsInstance(_format_points(25.0), int)
        self.assertEqual(_format_points(12.5), 12.5)
        self.assertEqual(_format_points(0.5), 0.5)
        self.assertEqual(_format_points(None), 0)
        self.assertEqual(_format_points(float("nan")), 0)

        self.assertEqual(
            _extract_driver_codes(
                [
                    {"abbreviation": "ver", "name": "Max Verstappen"},
                    {"driver": "NOR"},
                    "lec",
                    {"abbreviation": "VER"},
                ]
            ),
            ["VER", "NOR", "LEC"],
        )

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            db_file = tmp_path / "seeded_test.db"
            cache_file = tmp_path / "championship_cache_2026.json"
            wrapped_payload = {
                "_meta": {"cached_at": "2026-03-08T15:00:00Z"},
                "_payload": {
                    "year": 2026,
                    "teams": [
                        {
                            "id": "mclaren",
                            "name": "McLaren",
                            "position": 1,
                            "points": 43.5,
                            "wins": 1,
                            "podiums": 2,
                        }
                    ],
                    "drivers": [
                        {
                            "id": "lando_norris",
                            "name": "Lando Norris",
                            "abbreviation": "NOR",
                            "driver_number": 4,
                            "team": "McLaren",
                            "position": 1,
                            "points": 25.5,
                            "wins": 1,
                            "podiums": 1,
                        }
                    ],
                },
            }
            cache_file.write_text(json.dumps(wrapped_payload), encoding="utf-8")

            conn = sqlite3.connect(db_file)
            try:
                init_schema(conn)
                self.assertTrue(seed_data(conn, cache_file=cache_file, year=2026))

                empty_cache = tmp_path / "empty_cache.json"
                empty_cache.write_text(
                    json.dumps({"_payload": {"year": 2026, "teams": [], "drivers": []}}),
                    encoding="utf-8",
                )
                self.assertFalse(seed_data(conn, cache_file=empty_cache, year=2026))
            finally:
                conn.close()

            with patch.dict(
                os.environ,
                {"DATABASE_URL": str(db_file), "F1_CACHE_DIR": str(tmp_path)},
                clear=False,
            ):
                drivers = get_driver_standings_from_db(2026)
                teams = get_constructor_standings_from_db(2026)
                self.assertEqual(len(drivers), 1)
                self.assertEqual(drivers[0]["abbreviation"], "NOR")
                self.assertEqual(drivers[0]["points"], 25.5)
                self.assertEqual(len(teams), 1)
                self.assertEqual(teams[0]["name"], "McLaren")
                self.assertEqual(teams[0]["points"], 43.5)

                ro_conn = get_sqlite_conn()
                self.assertIsNotNone(ro_conn)
                try:
                    with self.assertRaises(sqlite3.OperationalError):
                        ro_conn.execute("DELETE FROM standings")
                finally:
                    ro_conn.close()

    def test_circuit_resolver_sponsor_safety_madrid_svg_tabs_and_openf1_names(self):
        from services.circuit_map_service import resolve_circuit
        from services.openf1_service import normalize_driver_name
        from services.race_details_service import (
            order_available_tabs,
            sanitize_race_details_payload,
        )
        from services.races_service import sanitize_races_list

        # 1. R01 Melbourne with "Qatar Airways" sponsor in OfficialEventName must resolve to Melbourne
        melbourne = resolve_circuit(
            {
                "Meeting": {"Location": "Melbourne", "Name": "Australian Grand Prix"},
                "Circuit": {"Name": "FORMULA 1 QATAR AIRWAYS AUSTRALIAN GRAND PRIX 2026"},
            }
        )
        self.assertIsNotNone(melbourne)
        assert melbourne is not None
        self.assertEqual(melbourne["key"], "melbourne")
        self.assertIn("Melbourne", melbourne["name"])

        # Even if Location is missing, sponsor stripping prevents Qatar Airways -> Lusail
        melbourne_no_loc = resolve_circuit(
            {"Circuit": {"Name": "FORMULA 1 QATAR AIRWAYS AUSTRALIAN GRAND PRIX 2026"}}
        )
        self.assertIsNotNone(melbourne_no_loc)
        assert melbourne_no_loc is not None
        self.assertEqual(melbourne_no_loc["key"], "melbourne")

        # 2. R14 Madrid Circuit resolves with real SVG outline
        madrid = resolve_circuit(
            {
                "Meeting": {"Location": "Madrid", "Name": "Spanish Grand Prix"},
                "Circuit": {"ShortName": "Madrid"},
            }
        )
        self.assertIsNotNone(madrid)
        assert madrid is not None
        self.assertEqual(madrid["key"], "madrid")
        self.assertEqual(madrid["name"], "Madrid Circuit")
        self.assertTrue(str(madrid.get("path") or "").startswith("M"))

        # 3. Canonical tab ordering (Dutch GP Sprint weekend with late OpenF1 fallback tabs)
        scrambled = [
            "Qualifying",
            "Sprint Grid",
            "Sprint",
            "Starting Grid",
            "Race",
            "Tyre Strategy",
            "Speed & Sectors",
            "Lap Chart",
            "Race Progression",
            "Lap Times",
            "Practice 1",
            "Sprint Qualifying",
            "Race",
        ]
        self.assertEqual(
            order_available_tabs(scrambled),
            [
                "Practice 1",
                "Sprint Qualifying",
                "Sprint Grid",
                "Sprint",
                "Qualifying",
                "Starting Grid",
                "Race",
                "Lap Chart",
                "Race Progression",
                "Lap Times",
                "Tyre Strategy",
                "Speed & Sectors",
            ],
        )

        # 4. OpenF1 ALL-CAPS surname normalization
        self.assertEqual(normalize_driver_name("Charles LECLERC"), "Charles Leclerc")
        self.assertEqual(normalize_driver_name("Andrea Kimi ANTONELLI"), "Andrea Kimi Antonelli")
        self.assertEqual(normalize_driver_name("Nyck DE VRIES"), "Nyck de Vries")
        self.assertEqual(normalize_driver_name("Pato O'WARD"), "Pato O'Ward")
        self.assertEqual(normalize_driver_name("Max Verstappen"), "Max Verstappen")

        # 5. Cache sanitizers repair stale R01 Lusail & R14 missing SVG + Dutch GP tabs/names
        repaired_races = sanitize_races_list(
            [
                {
                    "round": 1,
                    "name": "Australian Grand Prix",
                    "location": "Melbourne",
                    "circuit": "Lusail International Circuit",
                    "circuit_svg": {"key": "lusail", "name": "Lusail International Circuit"},
                    "circuit_path": "old",
                },
                {
                    "round": 14,
                    "name": "Spanish Grand Prix",
                    "location": "Madrid",
                    "circuit": "Madrid",
                    "circuit_svg": None,
                    "circuit_path": None,
                },
            ]
        )
        self.assertEqual(repaired_races[0]["circuit_svg"]["key"], "melbourne")
        self.assertEqual(repaired_races[1]["circuit_svg"]["key"], "madrid")
        self.assertTrue(bool(repaired_races[1]["circuit_path"]))

        repaired_detail = sanitize_race_details_payload(
            {
                "round": 12,
                "name": "Dutch Grand Prix",
                "location": "Zandvoort",
                "circuit": "Circuit Park Zandvoort",
                "circuit_svg": {"key": "zandvoort"},
                "race_info": {"location": "Zandvoort", "name": "Dutch Grand Prix"},
                "available_tabs": ["Race", "Lap Times", "Practice 1", "Sprint Qualifying"],
                "fastest_lap": {"full_name": "Charles LECLERC", "time": "1:13.201"},
                "results": [{"full_name": "Lando NORRIS", "position": 1}],
            }
        )
        self.assertEqual(
            repaired_detail["available_tabs"],
            ["Practice 1", "Sprint Qualifying", "Race", "Lap Times"],
        )
        self.assertEqual(repaired_detail["fastest_lap"]["full_name"], "Charles Leclerc")
        self.assertEqual(repaired_detail["results"][0]["full_name"], "Lando Norris")

    def test_openf1_lead_tail_and_telemetry_resampling_eliminates_ffill_spikes(self):
        # 1. _frame_from_rows with lap_start & lap_duration includes lead & tail distance and RPM
        car_rows = [
            {"date": "2026-10-25T20:00:00.500Z", "speed": 288, "throttle": 100, "brake": 0, "n_gear": 8, "rpm": 11500},
            {"date": "2026-10-25T20:00:01.000Z", "speed": 288, "throttle": 100, "brake": 0, "n_gear": 8, "rpm": 11600},
            {"date": "2026-10-25T20:00:01.500Z", "speed": 180, "throttle": 0, "brake": 100, "n_gear": 5, "rpm": 9800},
        ]
        lap_start = datetime(2026, 10, 25, 20, 0, 0, tzinfo=timezone.utc)
        frame = _frame_from_rows(
            car_rows,
            [],
            round_number=None,
            lap_start=lap_start,
            lap_duration=2.0,
        )
        self.assertIsNotNone(frame)
        # Lead 0.5s @ 288 km/h (80 m/s) = 40 m at sample 0
        self.assertAlmostEqual(float(frame["Distance"].iloc[0]), 40.0, places=2)
        # Tail 0.5s @ 180 km/h (50 m/s) = 25 m beyond sample -1 (80+32.5+40 = 137.5 total)
        expected_total = 40.0 + 40.0 + 32.5 + 25.0
        self.assertAlmostEqual(float(frame.attrs["lap_total_distance"]), expected_total, places=2)
        self.assertEqual(float(frame["RPM"].iloc[0]), 11500.0)

        # 2. _sanitize_car_channels strips FIA 104 fault sentinels from Throttle & Brake
        dirty = pd.DataFrame({
            "Speed": [300.0, 305.0, 310.0],
            "Throttle": [100.0, 104.0, 100.0],
            "Brake": [0.0, 104.0, 0.0],
            "nGear": [8, 8, 8],
        })
        cleaned = _sanitize_car_channels(dirty)
        self.assertLessEqual(float(cleaned["Throttle"].max()), 100.0)
        self.assertEqual(float(cleaned["Brake"].max()), 0.0)

        # 3. _assemble_payload resamples offset drivers onto a uniform 10m grid without ffill freeze or brake bleed
        # Driver A sampled at t=0.05..2.05 (10 ticks), Driver B sampled at t=0.75..2.75 with 10m/s faster straight then slower finish
        n_ticks = 21
        t_a = np.linspace(0.05, 1.95, n_ticks)
        t_b = np.linspace(0.15, 2.10, n_ticks)
        spd_a = np.full(n_ticks, 72.0)  # 20 m/s -> 40m over 2.0s
        spd_b = np.full(n_ticks, 72.0)
        # Sharp braking in the middle of the 40m segment
        brk_a = np.zeros(n_ticks)
        thr_a = np.full(n_ticks, 100.0)
        brk_a[8:12] = 100.0
        thr_a[8:12] = 0.0

        df_a = pd.DataFrame({
            "Time": pd.to_timedelta(t_a, unit="s"),
            "Distance": t_a * 20.0,
            "Speed": spd_a,
            "Throttle": thr_a,
            "Brake": brk_a,
            "nGear": np.full(n_ticks, 4),
            "DRSActive": np.zeros(n_ticks),
            "RPM": np.full(n_ticks, 11000.0),
        })
        df_a.attrs["lap_total_distance"] = 40.0
        df_a.attrs["lap_duration"] = 2.0

        df_b = pd.DataFrame({
            "Time": pd.to_timedelta(t_b, unit="s"),
            "Distance": t_b * (40.0 / 2.2),
            "Speed": spd_b,
            "Throttle": np.full(n_ticks, 100.0),
            "Brake": np.zeros(n_ticks),
            "nGear": np.full(n_ticks, 4),
            "DRSActive": np.zeros(n_ticks),
            "RPM": np.full(n_ticks, 10900.0),
        })
        df_b.attrs["lap_total_distance"] = 40.0
        df_b.attrs["lap_duration"] = 2.2

        traces = {
            "VER": _prepare_driver_trace(df_a, lap_duration=2.0),
            "NOR": _prepare_driver_trace(df_b, lap_duration=2.2),
        }
        info = {
            "VER": {"team": "Red Bull", "lap_time": "0:02.000", "lap_number": 5},
            "NOR": {"team": "McLaren", "lap_time": "0:02.200", "lap_number": 7},
        }
        payload = _assemble_payload(info, traces, {}, ["VER", "NOR"], round_number=None, source="openf1")
        self.assertEqual(payload["source"], "openf1")
        pts = payload["telemetry"]
        self.assertGreaterEqual(len(pts), 4)
        self.assertEqual(pts[0]["delta_NOR"], 0.0)
        self.assertAlmostEqual(pts[-1]["delta_NOR"], 0.2, places=2)
        for pt in pts:
            self.assertIn("time_VER", pt)
            self.assertIn("rpm_VER", pt)
            if pt["brake_VER"] == 1:
                self.assertEqual(pt["throttle_VER"], 0.0)

    def test_openf1_session_key_for_aliases_and_round_fallback(self):
        from services import openf1_service

        mock_sessions = [
            {
                "session_key": 9001,
                "session_name": "Race",
                "session_type": "Testing",
                "meeting_name": "Pre-Season Testing",
                "location": "Sakhir",
                "circuit_short_name": "Sakhir",
                "date_start": "2026-02-20T07:00:00+00:00",
            },
            {
                "session_key": 11234,
                "session_name": "Race",
                "session_type": "Race",
                "location": "Melbourne",
                "circuit_short_name": "Melbourne",
                "date_start": "2026-03-08T04:00:00+00:00",
            },
            {
                "session_key": 11412,
                "session_name": "Race",
                "session_type": "Race",
                "location": "São Paulo",
                "circuit_short_name": "Interlagos",
                "date_start": "2026-11-08T17:00:00+00:00",
            },
            {
                "session_key": 11436,
                "session_name": "Race",
                "session_type": "Race",
                "location": "Yas Marina",
                "circuit_short_name": "Yas Marina Circuit",
                "date_start": "2026-12-06T13:00:00+00:00",
            },
        ]
        with patch("services.openf1_service.get_sessions", return_value=mock_sessions):
            # Alias matching across location / circuit short name / accents
            self.assertEqual(
                openf1_service.session_key_for(2026, 1, "R", circuit="Albert Park"),
                11234,
            )
            self.assertEqual(
                openf1_service.session_key_for(2026, 20, "R", circuit="Sao Paulo"),
                11412,
            )
            self.assertEqual(
                openf1_service.session_key_for(2026, 23, "R", circuit="Yas Island"),
                11436,
            )
            # Chronological round_number - 1 fallback over non-testing sessions
            self.assertEqual(
                openf1_service.session_key_for(2026, 1, "R", circuit=None),
                11234,
            )
            self.assertEqual(
                openf1_service.session_key_for(2026, 3, "R", circuit="Unknown Circuit"),
                11436,
            )
            self.assertIsNone(
                openf1_service.session_key_for(2026, 99, "R", circuit=None)
            )

    def test_openf1_manual_lap1_untimed_derives_window_and_collects_telemetry(self):
        from services import openf1_telemetry

        laps = [
            # Standing-start Lap 1 with both date_start and lap_duration null
            {
                "driver_number": 1,
                "lap_number": 1,
                "date_start": None,
                "lap_duration": None,
                "duration_sector_1": None,
                "duration_sector_2": None,
                "duration_sector_3": None,
                "is_pit_out_lap": False,
            },
            {
                "driver_number": 1,
                "lap_number": 2,
                "date_start": "2026-03-08T04:05:00.000000+00:00",
                "lap_duration": 85.0,
                "is_pit_out_lap": False,
            },
            # Standing-start Lap 1 with date_start present but lap_duration null
            {
                "driver_number": 4,
                "lap_number": 1,
                "date_start": "2026-03-08T04:03:20.000000+00:00",
                "lap_duration": None,
                "duration_sector_1": 39.0,
                "duration_sector_2": 19.0,
                "duration_sector_3": 38.0,
                "is_pit_out_lap": False,
            },
            {
                "driver_number": 4,
                "lap_number": 2,
                "date_start": "2026-03-08T04:04:58.000000+00:00",
                "lap_duration": 84.5,
                "is_pit_out_lap": False,
            },
        ]
        roster = [
            {"driver_number": 1, "name_acronym": "VER", "full_name": "Max VERSTAPPEN", "team_name": "Red Bull Racing"},
            {"driver_number": 4, "name_acronym": "NOR", "full_name": "Lando NORRIS", "team_name": "McLaren"},
        ]

        # Fastest mode (lap=None) still picks timed Lap 2
        fastest_ver = openf1_telemetry._pick_lap([r for r in laps if r["driver_number"] == 1], None)
        self.assertIsNotNone(fastest_ver)
        self.assertEqual(fastest_ver["lap_number"], 2)

        def fake_car_data(_key, _drv_num, start, _end):
            base = pd.Timestamp(start, tz="UTC")
            return [
                {
                    "date": (base + pd.Timedelta(seconds=i * 5)).isoformat(),
                    "speed": 200 + i * 10,
                    "throttle": 100,
                    "brake": 0,
                    "n_gear": 6,
                    "drs": 0,
                    "rpm": 11000,
                }
                for i in range(6)
            ]

        with (
            patch("services.openf1_telemetry.load_event_schedule", return_value=None),
            patch("services.openf1_telemetry.openf1_service.session_key_for", return_value=11234),
            patch("services.openf1_telemetry.openf1_service.get_laps", return_value=laps),
            patch("services.openf1_telemetry.openf1_service.get_drivers", return_value=roster),
            patch("services.openf1_telemetry.openf1_service.get_stints", return_value=[]),
            patch("services.openf1_telemetry.openf1_service.get_car_data", side_effect=fake_car_data),
            patch("services.openf1_telemetry.openf1_service.get_location", return_value=[]),
            patch("services.openf1_telemetry._throttle"),
        ):
            res = openf1_telemetry.collect(2026, 1, ["VER", "NOR"], lap=1)
            self.assertIsNotNone(res)
            assert res is not None
            self.assertEqual([abbr for abbr, _, _ in res["frames"]], ["VER", "NOR"])
            self.assertEqual(res["frames"][0][1]["lap_number"], 1)
            self.assertEqual(res["frames"][0][1]["lap_time"], "1:35.000")
            self.assertEqual(res["frames"][1][1]["lap_number"], 1)
            self.assertEqual(res["frames"][1][1]["lap_time"], "1:38.000")
            self.assertEqual(res["no_laps"], set())


if __name__ == "__main__":
    unittest.main()
