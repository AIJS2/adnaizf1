"""Regression tests for Backend bugs identified during the Graphify codebase audit."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
import sys
import unittest
import warnings
from unittest.mock import patch

from fastapi.testclient import TestClient
import pandas as pd

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["SENTRY_DSN"] = ""
os.environ["API_KEY"] = "test-api-key"
os.environ.setdefault("ENVIRONMENT", "test")

import main  # noqa: E402
from routers.dashboard import _is_stale_dashboard_cache  # noqa: E402
from routers.races import _is_stale_races_cache  # noqa: E402
from services import (  # noqa: E402
    championship_service,
    openf1_lap_fallback,
    openf1_service,
    race_details_service,
)
from services.fastf1_safe import (  # noqa: E402
    classify_event_status,
    format_utc_iso,
    session_has_started,
)
from services.signalr_parsers import TEAM_LOOKUP  # noqa: E402


class AuditBugfixesTests(unittest.TestCase):
    def setUp(self) -> None:
        openf1_service.clear_sessions_cache()

    def tearDown(self) -> None:
        openf1_service.clear_sessions_cache()

    def test_format_utc_iso_and_classify_event_status_for_night_race(self) -> None:
        ts = pd.Timestamp("2026-11-22T04:00:00")
        self.assertEqual(format_utc_iso(ts), "2026-11-22T04:00:00Z")
        self.assertIsNone(format_utc_iso(None))
        self.assertIsNone(format_utc_iso("   "))

        vegas = {
            "RoundNumber": 21,
            "EventName": "Las Vegas Grand Prix",
            "EventDate": pd.Timestamp("2026-11-22"),
            "Session1": "Practice 1",
            "Session1DateUtc": pd.Timestamp("2026-11-20T00:30:00Z"),
            "Session4": "Qualifying",
            "Session4DateUtc": pd.Timestamp("2026-11-21T04:00:00Z"),
            "Session5": "Race",
            "Session5DateUtc": pd.Timestamp("2026-11-22T04:00:00Z"),
        }

        self.assertEqual(
            classify_event_status(vegas, pd.Timestamp("2026-11-19T23:59:00Z")),
            "Upcoming",
        )
        # Saturday UTC after Qualifying: Race EventDate is tomorrow, still Ongoing!
        self.assertEqual(
            classify_event_status(vegas, pd.Timestamp("2026-11-21T06:00:00Z")),
            "Ongoing",
        )
        # During the Race window
        self.assertEqual(
            classify_event_status(vegas, pd.Timestamp("2026-11-22T05:00:00Z")),
            "Ongoing",
        )
        # 3h+ after Race start -> Finished even on same UTC calendar day
        self.assertEqual(
            classify_event_status(vegas, pd.Timestamp("2026-11-22T07:05:00Z")),
            "Finished",
        )

        self.assertTrue(
            session_has_started(vegas, "Q", pd.Timestamp("2026-11-21T06:00:00Z"))
        )
        self.assertFalse(
            session_has_started(vegas, "R", pd.Timestamp("2026-11-21T06:00:00Z"))
        )
        self.assertTrue(session_has_started({"RoundNumber": 1}, "R"))

    def test_openf1_get_sessions_ttl_cache_and_clear(self) -> None:
        sample = [{"session_key": 11416, "session_name": "Qualifying"}]
        with patch("services.openf1_service._get", return_value=sample) as mock_get:
            first = openf1_service.get_sessions(2026)
            second = openf1_service.get_sessions(2026)
            self.assertEqual(first, sample)
            self.assertEqual(second, sample)
            self.assertEqual(mock_get.call_count, 1)

            openf1_service.clear_sessions_cache()
            third = openf1_service.get_sessions(2026)
            self.assertEqual(third, sample)
            self.assertEqual(mock_get.call_count, 2)

    def test_build_qualifying_rows_parses_segments_and_lap_counts(self) -> None:
        drivers = [
            {
                "driver_number": 12,
                "full_name": "Andrea Kimi ANTONELLI",
                "team_name": "Mercedes",
                "name_acronym": "ANT",
            },
            {
                "driver_number": 63,
                "full_name": "George RUSSELL",
                "team_name": "Mercedes",
                "name_acronym": "RUS",
            },
        ]
        results_with_laps = [
            {"driver_number": 63, "position": 2, "duration": [95.0, 94.5, 94.12], "number_of_laps": 18},
            {"driver_number": 12, "position": 1, "duration": [94.684, 95.086, 93.893], "number_of_laps": 20},
        ]
        with (
            patch("services.openf1_lap_fallback.openf1_service.get_session_result", return_value=results_with_laps),
            patch("services.openf1_lap_fallback.openf1_service.get_drivers", return_value=drivers),
            patch("services.openf1_lap_fallback.openf1_service.get_laps") as mock_laps,
            patch("services.openf1_lap_fallback._pause"),
        ):
            rows = openf1_lap_fallback.build_qualifying_rows(11416)

        mock_laps.assert_not_called()
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["position"], 1)
        self.assertEqual(rows[0]["full_name"], "Andrea Kimi Antonelli")
        self.assertEqual(rows[0]["q1"], "1:34.684")
        self.assertEqual(rows[0]["q2"], "1:35.086")
        self.assertEqual(rows[0]["q3"], "1:33.893")
        self.assertEqual(rows[0]["time"], "1:33.893")
        self.assertEqual(rows[0]["laps"], 20)

        # Empty durations must return [] so caller can fall back to fastest-lap rows
        empty_results = [{"driver_number": 12, "position": 1, "duration": [None, None, None], "number_of_laps": 1}]
        with (
            patch("services.openf1_lap_fallback.openf1_service.get_session_result", return_value=empty_results),
            patch("services.openf1_lap_fallback.openf1_service.get_drivers", return_value=drivers),
            patch("services.openf1_lap_fallback._pause"),
        ):
            self.assertEqual(openf1_lap_fallback.build_qualifying_rows(11416), [])

    def test_race_details_qualifying_fallback_skips_unstarted_race_and_non_sprint(self) -> None:
        self.assertFalse(
            race_details_service.qualifying_results_are_usable(
                [{"position": 1, "full_name": "Driver", "q1": "", "q2": "-", "q3": "No Time", "time": ""}]
            )
        )
        self.assertTrue(
            race_details_service.qualifying_results_are_usable(
                [{"position": 1, "full_name": "Driver", "q1": "1:33.893", "q2": "", "q3": "", "time": "1:33.893"}]
            )
        )

        # Conventional weekend: FP1 + Q already started, Race is far in future
        past_fp1 = pd.Timestamp.now(tz="UTC") - timedelta(hours=30)
        past_q = pd.Timestamp.now(tz="UTC") - timedelta(hours=2)
        future_race = pd.Timestamp.now(tz="UTC") + timedelta(hours=18)

        schedule_df = pd.DataFrame(
            [
                {
                    "RoundNumber": 21,
                    "EventName": "Las Vegas Grand Prix",
                    "Location": "Las Vegas",
                    "Country": "United States",
                    "OfficialEventName": "FORMULA 1 LAS VEGAS GRAND PRIX 2026",
                    "EventDate": future_race.normalize(),
                    "Session1": "Practice 1",
                    "Session1DateUtc": past_fp1,
                    "Session4": "Qualifying",
                    "Session4DateUtc": past_q,
                    "Session5": "Race",
                    "Session5DateUtc": future_race,
                }
            ]
        )

        queried_codes: list[str] = []

        def fake_key(_year, _rnd, code, circuit=None):
            queried_codes.append(code)
            return 11416 if code == "Q" else None

        qual_rows = [
            {
                "position": 1,
                "driver_number": 12,
                "full_name": "Andrea Kimi Antonelli",
                "team_name": "Mercedes",
                "q1": "1:34.684",
                "q2": "1:35.086",
                "q3": "1:33.893",
                "time": "1:33.893",
                "laps": 20,
            }
        ]

        with (
            patch("services.race_details_service.load_event_schedule", return_value=schedule_df),
            patch("services.race_details_service.load_session_safe", return_value=None),
            patch("services.race_details_service.openf1_service.session_key_for", side_effect=fake_key),
            patch("services.race_details_service.openf1_lap_fallback.build_fastest_lap_rows", return_value=[]),
            patch("services.race_details_service.openf1_lap_fallback.build_qualifying_rows", return_value=qual_rows),
        ):
            payload = race_details_service._compute_race_details(2026, 21)

        self.assertEqual(payload["status"], "Ongoing")
        self.assertIn("Qualifying", payload["available_tabs"])
        self.assertEqual(payload["pole_position"], {"full_name": "Andrea Kimi Antonelli", "time": "1:33.893"})
        self.assertEqual(len(payload["qualifying_results"]), 1)
        self.assertTrue(payload["date"].endswith("Z"))
        self.assertTrue(payload["fp1_date"].endswith("Z"))
        self.assertTrue(payload["quali_date"].endswith("Z"))
        self.assertIn("Q", queried_codes)
        self.assertNotIn("R", queried_codes)
        self.assertNotIn("SQ", queried_codes)

    def test_stale_cache_helpers_invalidate_ongoing_and_started_fp1(self) -> None:
        current_year = datetime.now(timezone.utc).year
        past_8h = (datetime.now(timezone.utc) - timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M:%SZ")
        future_24h = (datetime.now(timezone.utc) + timedelta(hours=24)).strftime("%Y-%m-%dT%H:%M:%SZ")
        started_fp1 = (datetime.now(timezone.utc) - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")

        self.assertTrue(
            _is_stale_races_cache([{"round": 21, "status": "Ongoing", "date": past_8h}], current_year)
        )
        self.assertTrue(
            _is_stale_races_cache(
                [{"round": 21, "status": "Upcoming", "date": future_24h, "fp1_date": started_fp1}],
                current_year,
            )
        )
        self.assertTrue(
            _is_stale_dashboard_cache(
                {"race_analytics": [{"round": 21, "status": "Ongoing", "date": past_8h}]},
                current_year,
            )
        )

    def test_championship_service_computes_poles_and_completed_rounds(self) -> None:
        past_fp1 = pd.Timestamp.now(tz="UTC") - timedelta(days=10)
        past_q1 = pd.Timestamp.now(tz="UTC") - timedelta(days=9)
        past_r1 = pd.Timestamp.now(tz="UTC") - timedelta(days=8)
        now_fp1 = pd.Timestamp.now(tz="UTC") - timedelta(hours=20)
        now_q2 = pd.Timestamp.now(tz="UTC") - timedelta(hours=2)
        future_r2 = pd.Timestamp.now(tz="UTC") + timedelta(hours=20)

        sched = pd.DataFrame(
            [
                {
                    "RoundNumber": 1,
                    "EventName": "Australian Grand Prix",
                    "Location": "Melbourne",
                    "EventFormat": "conventional",
                    "EventDate": past_r1.normalize(),
                    "Session1": "Practice 1",
                    "Session1DateUtc": past_fp1,
                    "Session4": "Qualifying",
                    "Session4DateUtc": past_q1,
                    "Session5": "Race",
                    "Session5DateUtc": past_r1,
                },
                {
                    "RoundNumber": 2,
                    "EventName": "Las Vegas Grand Prix",
                    "Location": "Las Vegas",
                    "EventFormat": "conventional",
                    "EventDate": future_r2.normalize(),
                    "Session1": "Practice 1",
                    "Session1DateUtc": now_fp1,
                    "Session4": "Qualifying",
                    "Session4DateUtc": now_q2,
                    "Session5": "Race",
                    "Session5DateUtc": future_r2,
                },
            ]
        )

        class DummySess:
            def __init__(self, rows):
                self.results = pd.DataFrame(rows)

        r1_q = DummySess(
            [
                {"FirstName": "George", "LastName": "Russell", "TeamName": "Mercedes", "Abbreviation": "RUS", "DriverNumber": 63, "Position": 1, "Points": 0, "Status": "", "ClassifiedPosition": "1", "GridPosition": 1},
                {"FirstName": "Max", "LastName": "Verstappen", "TeamName": "Red Bull Racing", "Abbreviation": "VER", "DriverNumber": 3, "Position": 2, "Points": 0, "Status": "", "ClassifiedPosition": "2", "GridPosition": 2},
            ]
        )
        r1_r = DummySess(
            [
                {"FirstName": "George", "LastName": "Russell", "TeamName": "Mercedes", "Abbreviation": "RUS", "DriverNumber": 63, "Position": 1, "Points": 25, "Status": "Finished", "ClassifiedPosition": "1", "GridPosition": 1},
                {"FirstName": "Max", "LastName": "Verstappen", "TeamName": "Red Bull Racing", "Abbreviation": "VER", "DriverNumber": 3, "Position": 2, "Points": 18, "Status": "Finished", "ClassifiedPosition": "2", "GridPosition": 2},
            ]
        )
        r2_q = DummySess(
            [
                {"FirstName": "George", "LastName": "Russell", "TeamName": "Mercedes", "Abbreviation": "RUS", "DriverNumber": 63, "Position": 1, "Points": 0, "Status": "", "ClassifiedPosition": "1", "GridPosition": 1},
            ]
        )

        def fake_load(_y, rnd, stype, **_kw):
            if rnd == 1 and stype == "R":
                return r1_r
            if rnd == 1 and stype == "Q":
                return r1_q
            if rnd == 2 and stype == "Q":
                return r2_q
            raise AssertionError(f"Unexpected load_session_safe({rnd}, {stype})")

        with (
            patch("services.championship_service.load_event_schedule", return_value=sched),
            patch("services.championship_service.load_session_safe", side_effect=fake_load),
        ):
            champ = championship_service.compute_fastf1_championship(2026)

        # Round 2 Race has not happened, so total_completed_rounds must be 1, not 2
        self.assertEqual(champ["total_completed_rounds"], 1)
        by_driver = {d["name"]: d for d in champ["drivers"]}
        self.assertEqual(by_driver["George Russell"]["poles"], 2)
        self.assertEqual(by_driver["George Russell"]["points_last_race"], 25.0)
        self.assertEqual(by_driver["Max Verstappen"]["poles"], 0)
        self.assertEqual(by_driver["Max Verstappen"]["points_last_race"], 18.0)

    def test_profile_slug_spaces_openapi_unique_and_team_lookup(self) -> None:
        client = TestClient(main.app)
        sample_champ = {
            "year": 2026,
            "drivers": [
                {
                    "id": "george_russell",
                    "name": "George Russell",
                    "abbreviation": "RUS",
                    "driver_number": 63,
                    "team": "Mercedes",
                    "position": 1,
                    "points": 25.0,
                    "wins": 1,
                    "podiums": 1,
                    "poles": 1,
                }
            ],
            "teams": [
                {
                    "id": "red_bull_racing",
                    "name": "Red Bull Racing",
                    "position": 1,
                    "points": 25.0,
                    "wins": 1,
                    "podiums": 1,
                }
            ],
            "session_results": [],
        }

        with patch("routers.profiles.load_championship_standings", return_value=sample_champ):
            drv_res = client.get("/api/driver/2026/George%20Russell")
            team_res = client.get("/api/team/2026/Red%20Bull%20Racing")
        self.assertEqual(drv_res.status_code, 200)
        self.assertEqual(drv_res.json()["name"], "George Russell")
        self.assertEqual(team_res.status_code, 200)
        self.assertEqual(team_res.json()["name"], "Red Bull Racing")

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            main.app.openapi_schema = None
            schema = main.app.openapi()
        dup_warnings = [w for w in caught if "Duplicate Operation ID" in str(w.message)]
        self.assertEqual(dup_warnings, [])
        ops = schema["paths"]["/api/clear_cache/{year}"]
        self.assertNotIn("get", ops)
        op_ids = {ops[m]["operationId"] for m in ("post", "delete")}
        self.assertEqual(len(op_ids), 2)

        self.assertEqual(TEAM_LOOKUP["6"], "Red Bull Racing")
        self.assertEqual(TEAM_LOOKUP["41"], "Racing Bulls")
        self.assertEqual(TEAM_LOOKUP["50"], "Haas F1 Team")
        self.assertEqual(TEAM_LOOKUP["51"], "Haas F1 Team")
        self.assertNotIn("61", TEAM_LOOKUP)


if __name__ == "__main__":
    unittest.main()
