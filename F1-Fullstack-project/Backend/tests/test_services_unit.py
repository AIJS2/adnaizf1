"""Direct unit tests for Backend services refactored during Graphify audit.

Covers:
- services.signalr_parsers (stateless SignalR payload parsers & normalisers)
- services.fastf1_safe (build_empty_season, clean_nans, is_valid_year, safe_getattr)
- services.championship_service (_empty_season, is_dns_status, is_dnf_classified, compute_fastf1_championship)
- services.dashboard_service (_empty_season, _find_next_session, compute_fastf1_dashboard)
"""

from __future__ import annotations

from datetime import datetime, timezone
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import pandas as pd

os.environ["SENTRY_DSN"] = ""
os.environ["API_KEY"] = "test-api-key"
os.environ.setdefault("ENVIRONMENT", "test")

from services import championship_service, dashboard_service  # noqa: E402
from services.fastf1_safe import (  # noqa: E402
    build_empty_season,
    clean_nans,
    is_valid_year,
    safe_getattr,
)
from services.signalr_parsers import (  # noqa: E402
    AVERAGE_LAP_SECONDS,
    build_radio_entries,
    classify_rc_msg,
    deep_merge,
    extract_driver_sectors,
    extract_driver_stints,
    extract_driver_tyre_details,
    extract_mini_sectors,
    format_extrapolated_clock,
    format_weather,
    format_wind_direction,
    parse_compound,
    parse_gap_seconds,
    resolve_track_status,
    segment_color,
    to_int,
)


class SignalrParsersTests(unittest.TestCase):
    def test_parse_compound_handles_ints_digits_and_strings(self):
        self.assertEqual(parse_compound(1), "S")
        self.assertEqual(parse_compound("2"), "M")
        self.assertEqual(parse_compound("HARD"), "H")
        self.assertEqual(parse_compound("INTERMEDIATE"), "I")
        self.assertEqual(parse_compound("WET"), "W")
        self.assertEqual(parse_compound("C1"), "H")
        self.assertEqual(parse_compound("C3"), "M")
        self.assertEqual(parse_compound("C5"), "S")
        self.assertEqual(parse_compound(None), "?")
        self.assertEqual(parse_compound(""), "?")
        self.assertEqual(parse_compound("UNKNOWN"), "?")
        self.assertEqual(parse_compound("TEST_UNKNOWN"), "?")

    def test_deep_merge_recursively_merges_dicts_and_ignores_non_dicts(self):
        base = {"a": {"x": 1, "y": 2}, "b": 10}
        deep_merge(base, {"a": {"y": 99, "z": 3}, "c": 4})
        self.assertEqual(base, {"a": {"x": 1, "y": 99, "z": 3}, "b": 10, "c": 4})
        self.assertEqual(deep_merge(base, True), base)  # type: ignore[arg-type]

        # SignalR initial snapshot sends Stints as a list, then deltas as a dict
        stint_state: dict = {
            "Stints": [
                {"Compound": "INTERMEDIATE", "TotalLaps": 28},
                {"Compound": "INTERMEDIATE", "TotalLaps": 37},
            ]
        }
        deep_merge(stint_state, {"Stints": {"1": {"TotalLaps": 38}}})
        compound, age, stints_list, count = extract_driver_stints(stint_state)
        self.assertEqual(compound, "I")
        self.assertEqual(age, 38)
        self.assertEqual(count, 2)
        self.assertEqual(
            stints_list,
            [{"tyre": "I", "laps": 28}, {"tyre": "I", "laps": 38}],
        )

    def test_classify_rc_msg_detects_flag_pit_and_system(self):
        self.assertEqual(classify_rc_msg({"Category": "Flag", "Message": "YELLOW"}), "flag")
        self.assertEqual(classify_rc_msg({"Category": "Other", "Message": "RED FLAG"}), "flag")
        self.assertEqual(classify_rc_msg({"Category": "Other", "Message": "PIT LANE OPEN"}), "pit")
        self.assertEqual(classify_rc_msg({"Category": "Drs", "Message": "DRS ENABLED"}), "system")

    def test_parse_gap_seconds_handles_leaders_laps_and_numeric_gaps(self):
        self.assertIsNone(parse_gap_seconds(None))
        self.assertIsNone(parse_gap_seconds("LEADER"))
        self.assertIsNone(parse_gap_seconds("LAP 42"))
        self.assertAlmostEqual(parse_gap_seconds("+3.456") or 0.0, 3.456)
        self.assertAlmostEqual(parse_gap_seconds("2 LAPS") or 0.0, 2 * AVERAGE_LAP_SECONDS)
        self.assertAlmostEqual(parse_gap_seconds("1L") or 0.0, 1 * AVERAGE_LAP_SECONDS)
        self.assertAlmostEqual(parse_gap_seconds("2L") or 0.0, 2 * AVERAGE_LAP_SECONDS)

    def test_segment_color_and_track_status_mapping(self):
        self.assertEqual(segment_color({"OverallFastest": True}), "purple")
        self.assertEqual(segment_color({"PersonalFastest": True}), "green")
        self.assertEqual(segment_color({"Value": "30.1"}), "yellow")
        self.assertEqual(resolve_track_status({"Status": "4"}), "SC")
        self.assertEqual(resolve_track_status({"Status": "99", "Message": "CLEAR"}), "CLEAR")

    def test_extract_driver_sectors_and_stints_support_dict_and_list_shapes(self):
        s0, s1, s2 = extract_driver_sectors(
            {"Sectors": {"0": {"Value": "28.1"}, "2": {"Value": "31.0"}}}
        )
        self.assertEqual(s0.get("Value"), "28.1")
        self.assertEqual(s1, {})
        self.assertEqual(s2.get("Value"), "31.0")

        compound, age, stints_list, count = extract_driver_stints(
            {
                "Stints": {
                    "1": {"Compound": "3", "TotalLaps": "14"},
                    "0": {"Compound": 1, "TotalLaps": 8},
                }
            }
        )
        self.assertEqual(compound, "H")
        self.assertEqual(age, 14)
        self.assertEqual(count, 2)
        self.assertEqual(
            stints_list,
            [{"tyre": "S", "laps": 8}, {"tyre": "H", "laps": 14}],
        )

    def test_format_weather_and_build_radio_entries(self):
        empty_weather = format_weather({})
        self.assertEqual(empty_weather["air"], "--")
        self.assertEqual(empty_weather["rain"], "--")
        self.assertFalse(empty_weather["rainfall"])
        self.assertEqual(empty_weather["wind_speed"], "--")
        self.assertEqual(empty_weather["pressure"], "--")

        weather = format_weather(
            {
                "AirTemp": "15.6",
                "TrackTemp": "22.2",
                "Humidity": "90.1",
                "Rainfall": "0",
                "WindSpeed": "3.0",
                "WindDirection": "181",
                "Pressure": "930.0",
            }
        )
        self.assertEqual(weather["air"], "15.6°C")
        self.assertEqual(weather["track"], "22.2°C")
        self.assertEqual(weather["humidity"], "90.1%")
        self.assertEqual(weather["rain"], "DRY")
        self.assertFalse(weather["rainfall"])
        self.assertEqual(weather["wind_speed"], "3.0 m/s")
        self.assertEqual(weather["wind_kph"], "10.8 km/h")
        self.assertEqual(weather["wind_direction"], "181° S")
        self.assertEqual(weather["pressure"], "930.0 hPa")

        wet_weather = format_weather({"AirTemp": "18.0", "Rainfall": "1"})
        self.assertEqual(wet_weather["rain"], "WET")
        self.assertTrue(wet_weather["rainfall"])
        self.assertEqual(format_wind_direction("45"), "45° NE")

        path, skey, mkey, radio = build_radio_entries(
            [{"Utc": "2026-05-01T14:00:00Z", "RacingNumber": "4", "Path": "TeamRadio/NOR.mp3"}],
            {"Key": 100, "Path": "2026/Miami/Race", "Meeting": {"Key": 50}},
        )
        self.assertEqual(path, "2026/Miami/Race")
        self.assertEqual(skey, 100)
        self.assertEqual(mkey, 50)
        self.assertEqual(len(radio), 1)
        self.assertEqual(radio[0]["driver_number"], 4)
        self.assertEqual(
            radio[0]["recording_url"],
            "https://livetiming.formula1.com/static/2026/Miami/Race/TeamRadio/NOR.mp3",
        )
        self.assertEqual(to_int("44"), 44)
        self.assertIsNone(to_int("invalid"))

    def test_tyre_details_mini_sectors_and_clock_parsers(self):
        details = extract_driver_tyre_details(
            {
                "GridPos": "4",
                "Stints": [
                    {"Compound": "INTERMEDIATE", "New": "true", "TotalLaps": 16, "StartLaps": 0},
                    {"Compound": "SOFT", "New": "false", "TotalLaps": 12, "StartLaps": 3},
                ],
            },
            position_int=1,
        )
        self.assertEqual(details["tyre"], "S")
        self.assertEqual(details["tyre_compound"], "SOFT")
        self.assertEqual(details["tyre_age"], 12)
        self.assertFalse(details["tyre_new"])
        self.assertEqual(details["start_laps"], 3)
        self.assertEqual(details["grid_pos"], 4)
        self.assertEqual(details["pos_change"], 3)
        self.assertEqual(len(details["stints"]), 2)
        self.assertTrue(details["stints"][0]["new"])
        self.assertEqual(details["stints"][0]["compound"], "INTERMEDIATE")

        segs = extract_mini_sectors(
            {
                "Segments": [
                    {"Status": 2051},
                    {"Status": 2049},
                    {"Status": 2048},
                    {"Status": 2064},
                    {"Status": 0},
                ]
            }
        )
        self.assertEqual(segs, ["purple", "green", "yellow", "pit", "none"])

        clock = format_extrapolated_clock(
            {"Utc": "2026-11-08T18:00:00Z", "Remaining": "00:41:12", "Extrapolating": True}
        )
        self.assertEqual(clock["remaining"], "00:41:12")
        self.assertTrue(clock["extrapolating"])


class Fastf1SafeAndSeasonServicesTests(unittest.TestCase):
    def test_build_empty_season_and_clean_nans_shared_helpers(self):
        env = build_empty_season(2026, "No data yet", teams=[], drivers=[])
        self.assertEqual(
            env,
            {
                "year": 2026,
                "status": "pre_season",
                "message": "No data yet",
                "teams": [],
                "drivers": [],
            },
        )
        dirty = {
            "a": float("nan"),
            "inf": float("inf"),
            "ninf": float("-inf"),
            "b": (1, pd.NA, {"c": pd.NaT, "d": "ok"}),
        }
        self.assertEqual(
            clean_nans(dirty),
            {"a": None, "inf": None, "ninf": None, "b": [1, None, {"c": None, "d": "ok"}]},
        )
        self.assertTrue(is_valid_year(2026))
        self.assertFalse(is_valid_year(True))
        self.assertFalse(is_valid_year(1940))

    def test_championship_service_predicates_and_pre_season_fallback(self):
        self.assertTrue(championship_service.is_dns_status("Did not start"))
        self.assertFalse(championship_service.is_dnf_classified("R", "Did not start"))
        self.assertTrue(championship_service.is_dnf_classified("R", "Engine"))

        invalid_year_resp = championship_service.compute_fastf1_championship(1900)
        self.assertEqual(invalid_year_resp["status"], "pre_season")
        self.assertEqual(invalid_year_resp["drivers"], [])

        with patch("services.championship_service.load_event_schedule", return_value=None):
            no_sched_resp = championship_service.compute_fastf1_championship(2026)
        self.assertEqual(no_sched_resp["status"], "pre_season")
        self.assertEqual(no_sched_resp["teams"], [])

    def test_dashboard_service_next_session_and_pre_season_fallback(self):
        invalid_dash = dashboard_service.compute_fastf1_dashboard(1899)
        self.assertEqual(invalid_dash["status"], "pre_season")
        self.assertEqual(invalid_dash["total_races"], 0)

        schedule = pd.DataFrame(
            [
                {
                    "RoundNumber": 1,
                    "EventName": "Australian Grand Prix",
                    "Location": "Melbourne",
                    "Country": "Australia",
                    "EventDate": pd.Timestamp("2026-03-15"),
                    "Session1": "Practice 1",
                    "Session1DateUtc": pd.Timestamp("2026-03-13T01:30:00Z"),
                    "Session5": "Race",
                    "Session5DateUtc": pd.Timestamp("2026-03-15T04:00:00Z"),
                }
            ]
        )
        next_sess = dashboard_service._find_next_session(
            schedule, pd.Timestamp("2026-03-14T00:00:00Z")
        )
        self.assertIsNotNone(next_sess)
        assert next_sess is not None
        self.assertEqual(next_sess["name"], "Australian Grand Prix - Race")
        self.assertEqual(next_sess["round"], 1)
        self.assertIsNone(safe_getattr(object(), "missing_attr"))

    def test_fia_countback_tiebreakers_and_reconciliation(self):
        df_race = pd.DataFrame(
            [
                # Driver A & B tie on 14 pts, 0 wins; A has three P8s, B has two P8s
                {"FullName": "Driver A", "TeamName": "Team X", "Position": 8, "ClassifiedPosition": "8"},
                {"FullName": "Driver A", "TeamName": "Team X", "Position": 8, "ClassifiedPosition": "8"},
                {"FullName": "Driver A", "TeamName": "Team X", "Position": 8, "ClassifiedPosition": "8"},
                {"FullName": "Driver A", "TeamName": "Team X", "Position": 18, "ClassifiedPosition": "R"},
                {"FullName": "Driver B", "TeamName": "Team Y", "Position": 8, "ClassifiedPosition": "8"},
                {"FullName": "Driver B", "TeamName": "Team Y", "Position": 8, "ClassifiedPosition": "8"},
                {"FullName": "Driver B", "TeamName": "Team Y", "Position": 9, "ClassifiedPosition": "9"},
                # Driver C has a classified P18, Driver A had an unclassified DNF ('R') at Position 18
                {"FullName": "Driver C", "TeamName": "Team Z", "Position": 18, "ClassifiedPosition": "18"},
            ]
        )
        cb = championship_service.build_countback_map(df_race, "FullName")
        self.assertEqual(cb["Driver A"], [0, 0, 0, 0, 0, 0, 0, 3])
        self.assertEqual(cb["Driver B"], [0, 0, 0, 0, 0, 0, 0, 2, 1])
        # Unclassified 'R' must be excluded from countback; classified '18' is kept
        self.assertEqual(len(cb["Driver A"]), 8)
        self.assertEqual(cb["Driver C"][17], 1)

        entries = [
            {"name": "Driver B", "points": 14.0, "wins": 0, "podiums": 0, "countback": cb["Driver B"]},
            {"name": "Driver A", "points": 14.0, "wins": 0, "podiums": 0, "countback": cb["Driver A"]},
        ]
        ranked = sorted(entries, key=championship_service.standings_sort_key, reverse=True)
        self.assertEqual([e["name"] for e in ranked], ["Driver A", "Driver B"])

        # Wins still break ties when legacy payloads lack countback
        legacy = [
            {"name": "Zero Wins", "points": 50.0, "wins": 0, "countback": [0, 2]},
            {"name": "Two Wins", "points": 50.0, "wins": 2},
        ]
        ranked_legacy = sorted(legacy, key=championship_service.standings_sort_key, reverse=True)
        self.assertEqual(ranked_legacy[0]["name"], "Two Wins")

        # Legacy championship payload gets backfilled countback & FIA-accurate ordering
        reconciled = championship_service.ensure_championship_countback(
            {
                "year": 2026,
                "drivers": [
                    {"name": "Driver B", "points": 14.0, "wins": 0, "podiums": 0, "position": 1},
                    {"name": "Driver A", "points": 14.0, "wins": 0, "podiums": 0, "position": 2},
                ],
                "teams": [
                    {"name": "Team Y", "points": 14.0, "wins": 0, "podiums": 0, "position": 1},
                    {"name": "Team X", "points": 14.0, "wins": 0, "podiums": 0, "position": 2},
                ],
                "session_results": [
                    {"SessionType": "R", "FullName": "Driver A", "TeamName": "Team X", "Position": 8, "ClassifiedPosition": "8"},
                    {"SessionType": "R", "FullName": "Driver A", "TeamName": "Team X", "Position": 8, "ClassifiedPosition": "8"},
                    {"SessionType": "R", "FullName": "Driver B", "TeamName": "Team Y", "Position": 8, "ClassifiedPosition": "8"},
                    {"SessionType": "R", "FullName": "Driver B", "TeamName": "Team Y", "Position": 9, "ClassifiedPosition": "9"},
                ],
            }
        )
        self.assertEqual(reconciled["drivers"][0]["name"], "Driver A")
        self.assertEqual(reconciled["drivers"][0]["position"], 1)
        self.assertEqual(reconciled["drivers"][0]["countback"], [0, 0, 0, 0, 0, 0, 0, 2])
        self.assertEqual(reconciled["teams"][0]["name"], "Team X")
        self.assertEqual(reconciled["teams"][0]["position"], 1)

    def test_dashboard_standings_parity_includes_wins_podiums_and_countback(self):
        class DummySession:
            def __init__(self, rows):
                self.results = pd.DataFrame(rows)

        r1 = DummySession(
            [
                {"FirstName": "Lando", "LastName": "Norris", "TeamName": "McLaren", "Points": 18.0, "Position": 2, "ClassifiedPosition": "2"},
                {"FirstName": "Charles", "LastName": "Leclerc", "TeamName": "Ferrari", "Points": 15.0, "Position": 3, "ClassifiedPosition": "3"},
                {"FirstName": "Oscar", "LastName": "Piastri", "TeamName": "McLaren", "Points": 25.0, "Position": 1, "ClassifiedPosition": "1"},
            ]
        )
        r2 = DummySession(
            [
                {"FirstName": "Charles", "LastName": "Leclerc", "TeamName": "Ferrari", "Points": 25.0, "Position": 1, "ClassifiedPosition": "1"},
                {"FirstName": "Lando", "LastName": "Norris", "TeamName": "McLaren", "Points": 12.5, "Position": 4, "ClassifiedPosition": "4"},
                {"FirstName": "Oscar", "LastName": "Piastri", "TeamName": "McLaren", "Points": 15.0, "Position": 3, "ClassifiedPosition": "3"},
            ]
        )
        # Leclerc: 15 + 25 = 40 pts (1 win, 2 podiums, countback [1, 0, 1])
        # Piastri: 25 + 15 = 40 pts (1 win, 2 podiums, countback [1, 0, 1])
        # Norris: 18 + 12.5 = 30.5 pts (0 wins, 1 podium, countback [0, 1, 0, 1])
        races_df = pd.DataFrame(
            [
                {"RoundNumber": 1, "EventName": "Race 1", "EventFormat": "conventional"},
                {"RoundNumber": 2, "EventName": "Race 2", "EventFormat": "conventional"},
            ]
        )

        def fake_load(_year, rnd, stype, **_kw):
            self.assertEqual(stype, "R")
            return r1 if rnd == 1 else r2

        with patch("services.dashboard_service.load_session_safe", side_effect=fake_load):
            teams, drivers = dashboard_service._build_driver_standings(races_df, 2, 2026)

        self.assertIsNotNone(teams)
        self.assertIsNotNone(drivers)
        assert teams is not None and drivers is not None
        self.assertEqual(teams[0]["name"], "McLaren")
        self.assertEqual(teams[0]["points"], 70.5)
        self.assertEqual(teams[0]["wins"], 1)
        self.assertEqual(teams[0]["podiums"], 3)
        self.assertEqual(teams[0]["position"], 1)
        self.assertEqual(teams[0]["countback"], [1, 1, 1, 1])

        by_driver = {d["name"]: d for d in drivers}
        self.assertEqual(by_driver["Lando Norris"]["points"], 30.5)
        self.assertEqual(by_driver["Lando Norris"]["wins"], 0)
        self.assertEqual(by_driver["Lando Norris"]["podiums"], 1)
        self.assertEqual(by_driver["Lando Norris"]["countback"], [0, 1, 0, 1])
        self.assertEqual(by_driver["Charles Leclerc"]["wins"], 1)
        self.assertEqual(by_driver["Charles Leclerc"]["podiums"], 2)
        self.assertEqual(by_driver["Charles Leclerc"]["countback"], [1, 0, 1])

    def test_2027_driver_abbreviations_and_dynamic_default_years(self):
        from scripts import generate_circuit_corners, seed_standings
        from services import scraper, standings_db

        # Verify all 22 confirmed 2027 driver TLAs are present in KNOWN_DRIVER_ABBREVIATIONS
        expected_2027_tlas = {
            "VER", "HAD",
            "RUS", "ANT",
            "LEC", "HAM",
            "NOR", "PIA",
            "ALO", "STR",
            "GAS", "COL",
            "ALB", "SAI",
            "LAW", "LIN",
            "BEA", "CAM",
            "HUL", "BOR",
            "PER", "BOT",
        }
        self.assertTrue(expected_2027_tlas.issubset(scraper.KNOWN_DRIVER_ABBREVIATIONS))
        self.assertEqual(
            scraper.strip_driver_abbreviation("Rafael CâmaraCAM"),
            "Rafael Câmara",
        )

        # Verify standings_db & seed_standings resolve default year dynamically (UTC)
        class FakeDatetime2027:
            @classmethod
            def now(cls, tz=None):
                return datetime(2027, 3, 1, 10, 0, tzinfo=tz or timezone.utc)

        with (
            patch("services.standings_db.datetime", FakeDatetime2027),
            patch(
                "services.standings_db.get_driver_standings_from_db",
                return_value=[{"name": "Andrea Kimi Antonelli"}],
            ) as mock_drv,
            patch(
                "services.standings_db.get_constructor_standings_from_db",
                return_value=[{"name": "Mercedes"}],
            ) as mock_con,
        ):
            champ = standings_db.get_championship_from_db()
        self.assertIsNotNone(champ)
        assert champ is not None
        self.assertEqual(champ["year"], 2027)
        mock_drv.assert_called_once_with(2027)
        mock_con.assert_called_once_with(2027)

        with tempfile.TemporaryDirectory() as tmpdir:
            cache_2027 = Path(tmpdir) / "championship_cache_2027.json"
            cache_2027.write_text(
                '{"year": 2027, "teams": [{"name": "Mercedes"}], "drivers": []}',
                encoding="utf-8",
            )
            with (
                patch("scripts.seed_standings.datetime", FakeDatetime2027),
                patch.dict(os.environ, {"F1_CACHE_DIR": tmpdir}, clear=False),
            ):
                loaded = seed_standings.load_seed_payload()
            self.assertIsNotNone(loaded)
            assert loaded is not None
            self.assertEqual(loaded["year"], 2027)

        # Verify generate_circuit_corners probes 2027 first
        probed_years: list[int] = []

        def fake_request(_key: int, year: int):
            probed_years.append(year)
            return {"corners": [{"number": 1, "length": 100}]} if year == 2027 else None

        with patch.object(generate_circuit_corners, "_request_json", side_effect=fake_request):
            payload = generate_circuit_corners.fetch_circuit(147)
        self.assertIsNotNone(payload)
        self.assertEqual(probed_years, [2027])


if __name__ == "__main__":
    unittest.main()
