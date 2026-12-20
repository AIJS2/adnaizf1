"""Offline unit tests for stale-cache auto-invalidation across F1 routers."""

from datetime import datetime, timedelta, timezone
import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("ENVIRONMENT", "test")

from main import app


class StaleCacheInvalidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)
        self.current_year = datetime.now(timezone.utc).year
        self.past_iso = (datetime.now(timezone.utc) - timedelta(days=2)).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        self.future_iso = (datetime.now(timezone.utc) + timedelta(days=5)).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )

    def test_races_cache_stale_upcoming_triggers_recompute(self) -> None:
        stale_races = [
            {
                "round": 1,
                "name": "Australian Grand Prix",
                "status": "Upcoming",
                "date": self.past_iso,
            }
        ]
        recomputed = [
            {
                "round": 1,
                "name": "Australian Grand Prix",
                "status": "Finished",
                "date": self.past_iso,
                "winner": "Lando Norris",
            }
        ]

        with (
            patch("routers.races.get_advanced_cache", return_value=stale_races),
            patch(
                "routers.races.compute_fastf1_all_races", return_value=recomputed
            ) as mock_compute,
            patch("config.cache._write_cache_sync"),
        ):
            res = self.client.get(f"/api/races/{self.current_year}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()[0]["status"], "Finished")
        mock_compute.assert_called_once_with(self.current_year)

    def test_races_cache_fresh_past_season_and_minimal_mock_do_not_recompute(self) -> None:
        fresh_races = [
            {
                "round": 21,
                "name": "Las Vegas Grand Prix",
                "status": "Upcoming",
                "date": self.future_iso,
            }
        ]
        minimal_races = [{"round": 1, "name": "Mock Grand Prix"}]
        past_season_races = [
            {
                "round": 1,
                "name": "Bahrain Grand Prix",
                "status": "Upcoming",
                "date": self.past_iso,
            }
        ]

        for target_year, cached_payload in (
            (self.current_year, fresh_races),
            (self.current_year, minimal_races),
            (self.current_year - 1, past_season_races),
        ):
            with self.subTest(year=target_year, payload=cached_payload):
                with (
                    patch("routers.races.get_advanced_cache", return_value=cached_payload),
                    patch("routers.races.compute_fastf1_all_races") as mock_compute,
                ):
                    res = self.client.get(f"/api/races/{target_year}")
                self.assertEqual(res.status_code, 200)
                mock_compute.assert_not_called()

    def test_dashboard_cache_stale_next_event_or_upcoming_analytic_triggers_recompute(
        self,
    ) -> None:
        stale_by_next_event = {
            "year": self.current_year,
            "status": "active",
            "race_analytics": [],
            "next_race_event": {"round": 10, "name": "Past GP - Race", "date": self.past_iso},
            "driver_standings": [],
            "team_standings": [],
        }
        stale_by_analytic = {
            "year": self.current_year,
            "status": "active",
            "race_analytics": [
                {"round": 10, "name": "Past GP", "status": "Upcoming", "date": self.past_iso}
            ],
            "next_race_event": {"round": 11, "name": "Next GP - Race", "date": self.future_iso},
            "driver_standings": [],
            "team_standings": [],
        }
        fresh_recomputed = {
            "year": self.current_year,
            "status": "active",
            "race_analytics": [
                {"round": 10, "name": "Past GP", "status": "Finished", "date": self.past_iso}
            ],
            "next_race_event": {"round": 11, "name": "Next GP - Race", "date": self.future_iso},
            "driver_standings": [],
            "team_standings": [],
        }

        for cached in (stale_by_next_event, stale_by_analytic):
            with (
                patch("routers.dashboard.get_advanced_cache", return_value=cached),
                patch(
                    "routers.dashboard.compute_fastf1_dashboard",
                    return_value=fresh_recomputed,
                ) as mock_compute,
                patch(
                    "routers.dashboard.apply_f1_official_standings",
                    new=AsyncMock(return_value=fresh_recomputed),
                ),
                patch("config.cache._write_cache_sync"),
            ):
                res = self.client.get(f"/api/dashboard/{self.current_year}")
            self.assertEqual(res.status_code, 200)
            mock_compute.assert_called_once_with(self.current_year)

    def test_dashboard_cache_fresh_and_minimal_mock_do_not_recompute(self) -> None:
        fresh_dash = {
            "year": self.current_year,
            "status": "active",
            "race_analytics": [
                {"round": 11, "name": "Future GP", "status": "Upcoming", "date": self.future_iso}
            ],
            "next_race_event": {"round": 11, "name": "Future GP - Race", "date": self.future_iso},
            "driver_standings": [],
            "team_standings": [],
        }
        minimal_dash = {
            "year": self.current_year,
            "status": "active",
            "race_analytics": [],
            "next_race_event": None,
            "driver_standings": [],
            "team_standings": [],
        }

        for cached in (fresh_dash, minimal_dash):
            with (
                patch("routers.dashboard.get_advanced_cache", return_value=cached),
                patch("routers.dashboard._reconcile_cached_dashboard", side_effect=lambda p, _y: p),
                patch("routers.dashboard.compute_fastf1_dashboard") as mock_compute,
            ):
                res = self.client.get(f"/api/dashboard/{self.current_year}")
            self.assertEqual(res.status_code, 200)
            mock_compute.assert_not_called()

    def test_championship_cache_lagging_behind_races_cache_triggers_recompute(self) -> None:
        lagging_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Lando Norris", "points": 25}],
            "teams": [{"name": "McLaren", "points": 25}],
            "session_results": [{"round": 1, "race_name": "Australian Grand Prix"}],
        }
        newer_races_cache = [
            {"round": 1, "status": "Finished"},
            {"round": 2, "status": "Completed"},
        ]
        recomputed_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Lando Norris", "points": 50}],
            "teams": [{"name": "McLaren", "points": 50}],
            "session_results": [{"round": 1}, {"round": 2}],
        }

        with (
            patch("routers.championship.get_advanced_cache", return_value=lagging_champ),
            patch("config.cache._read_cache", return_value=newer_races_cache),
            patch(
                "routers.championship.compute_fastf1_championship",
                return_value=recomputed_champ,
            ) as mock_compute,
            patch(
                "routers.championship.apply_f1_official_standings",
                new=AsyncMock(return_value=recomputed_champ),
            ),
            patch("config.cache._write_cache_sync"),
        ):
            res = self.client.get(f"/api/championship/{self.current_year}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["drivers"][0]["points"], 50)
        mock_compute.assert_called_once_with(self.current_year)

    def test_championship_cache_minimal_or_synced_does_not_recompute(self) -> None:
        minimal_champ = {
            "year": self.current_year,
            "drivers": [],
            "teams": [],
            "session_results": [],
        }
        synced_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Lando Norris", "points": 50}],
            "teams": [{"name": "McLaren", "points": 50}],
            "session_results": [{"round": 1}, {"round": 2}],
        }
        races_cache = [
            {"round": 1, "status": "Finished"},
            {"round": 2, "status": "Completed"},
            {"round": 3, "status": "Upcoming"},
        ]

        for cached in (minimal_champ, synced_champ):
            with (
                patch("routers.championship.get_advanced_cache", return_value=cached),
                patch("config.cache._read_cache", return_value=races_cache),
                patch("routers.championship.compute_fastf1_championship") as mock_compute,
            ):
                res = self.client.get(f"/api/championship/{self.current_year}")
            self.assertEqual(res.status_code, 200)
            mock_compute.assert_not_called()

    def test_standings_cache_older_than_championship_recomputes(self) -> None:
        stale_standings = {"year": self.current_year, "drivers": [{"name": "Old"}], "teams": []}
        fresh_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Fresh Leader"}],
            "teams": [{"name": "Fresh Team"}],
        }

        def fake_ts(key: str):
            if "championship_cache" in key:
                return (fresh_champ, 200.0)
            return (stale_standings, 100.0)

        for path in (
            f"/api/standings/{self.current_year}",
            f"/api/standings/drivers/{self.current_year}",
            f"/api/standings/constructors/{self.current_year}",
        ):
            with (
                patch("routers.standings.get_advanced_cache", return_value=stale_standings),
                patch("config.cache._read_cache_with_timestamp", side_effect=fake_ts),
                patch(
                    "routers.standings.load_championship_standings",
                    new=AsyncMock(return_value=fresh_champ),
                ) as mock_loader,
                patch("config.cache._write_cache_sync"),
            ):
                res = self.client.get(path)
            self.assertEqual(res.status_code, 200)
            mock_loader.assert_awaited_once_with(self.current_year)

    def test_standings_cache_missing_timestamp_or_newer_serves_cache(self) -> None:
        cached_standings = {"year": self.current_year, "drivers": [{"name": "Cached"}], "teams": []}

        for fake_ts in (
            lambda _k: (None, None),
            lambda k: (cached_standings, 250.0) if "standings_" in k else ({}, 200.0),
        ):
            with (
                patch("routers.standings.get_advanced_cache", return_value=cached_standings),
                patch("config.cache._read_cache_with_timestamp", side_effect=fake_ts),
                patch("routers.standings.load_championship_standings") as mock_loader,
            ):
                res = self.client.get(f"/api/standings/{self.current_year}")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json()["drivers"][0]["name"], "Cached")
            mock_loader.assert_not_called()

    def test_pascal_case_round_number_invalidates_championship_and_standings(self) -> None:
        lagging_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Lando Norris", "points": 25}],
            "teams": [{"name": "McLaren", "points": 25}],
            "session_results": [{"RoundNumber": 1, "EventName": "Australian Grand Prix"}],
        }
        newer_races_cache = [
            {"round": 1, "status": "Finished"},
            {"round": 2, "status": "Finished"},
        ]
        recomputed_champ = {
            "year": self.current_year,
            "drivers": [{"name": "Lando Norris", "points": 50}],
            "teams": [{"name": "McLaren", "points": 50}],
            "session_results": [{"RoundNumber": 1}, {"RoundNumber": 2}],
        }

        with (
            patch("routers.championship.get_advanced_cache", return_value=lagging_champ),
            patch("config.cache._read_cache", return_value=newer_races_cache),
            patch(
                "routers.championship.compute_fastf1_championship",
                return_value=recomputed_champ,
            ) as mock_compute,
            patch(
                "routers.championship.apply_f1_official_standings",
                new=AsyncMock(return_value=recomputed_champ),
            ),
            patch("config.cache._write_cache_sync"),
        ):
            res = self.client.get(f"/api/championship/{self.current_year}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["drivers"][0]["points"], 50)
        mock_compute.assert_called_once_with(self.current_year)

        stale_standings = {"year": self.current_year, "drivers": [{"name": "Old"}], "teams": []}

        def fake_ts(key: str):
            if "championship_cache" in key:
                return (lagging_champ, 100.0)
            return (stale_standings, 200.0)

        with (
            patch("routers.standings.get_advanced_cache", return_value=stale_standings),
            patch("config.cache._read_cache_with_timestamp", side_effect=fake_ts),
            patch("config.cache._read_cache", return_value=newer_races_cache),
            patch(
                "routers.standings.load_championship_standings",
                new=AsyncMock(return_value=recomputed_champ),
            ) as mock_loader,
            patch("config.cache._write_cache_sync"),
        ):
            res = self.client.get(f"/api/standings/{self.current_year}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["drivers"][0]["points"], 50)
        mock_loader.assert_awaited_once_with(self.current_year)


if __name__ == "__main__":
    unittest.main()
