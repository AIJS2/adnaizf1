from datetime import datetime, timezone
import os
import sys
import time
import unittest
from unittest.mock import patch

import pandas as pd

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
os.environ["SENTRY_DSN"] = ""
os.environ["API_KEY"] = "test-api-key"
os.environ.setdefault("ENVIRONMENT", "test")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from routers.race_details import _is_expired_upcoming_cache  # noqa: E402
from services.race_details_service import _race_status  # noqa: E402


class RaceDetailsSwrTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(main.app)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()

    def test_expired_upcoming_cache_bypasses_swr_and_recomputes_synchronously(self):
        stale_upcoming = {
            "race_info": {
                "round": 20,
                "name": "São Paulo Grand Prix",
                "location": "São Paulo",
                "country": "Brazil",
                "date": "2026-11-08T17:00:00",
            },
            "date": "2026-11-08T17:00:00",
            "status": "Upcoming",
            "results": None,
            "available_tabs": [],
        }
        recomputed_completed = {
            "race_info": {
                "round": 20,
                "name": "São Paulo Grand Prix",
                "location": "São Paulo",
                "country": "Brazil",
                "date": "2026-11-08T17:00:00",
            },
            "date": "2026-11-08T17:00:00",
            "status": "Completed",
            "results": [{"position": 1, "full_name": "Lando Norris"}],
            "available_tabs": ["Race"],
        }

        with (
            patch(
                "routers.race_details.get_advanced_cache_with_meta",
                return_value={"data": stale_upcoming, "mtime": time.time() - 60},
            ),
            patch(
                "routers.race_details._compute_race_details_locked",
                return_value=recomputed_completed,
            ) as compute_mock,
            patch(
                "routers.race_details._schedule_background_refresh",
            ) as bg_mock,
        ):
            response = self.client.get("/api/race/2026/20")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "Completed")
        self.assertEqual(payload["_cache_state"], "fresh")
        self.assertEqual(payload["results"][0]["full_name"], "Lando Norris")
        compute_mock.assert_called_once()
        bg_mock.assert_not_called()

    def test_future_upcoming_cache_serves_fresh_without_recompute(self):
        future_upcoming = {
            "race_info": {
                "round": 21,
                "name": "Las Vegas Grand Prix",
                "location": "Las Vegas",
                "country": "United States",
                "date": "2099-11-22T04:00:00",
            },
            "date": "2099-11-22T04:00:00",
            "status": "Upcoming",
            "results": None,
            "available_tabs": [],
        }

        with (
            patch(
                "routers.race_details.get_advanced_cache_with_meta",
                return_value={"data": future_upcoming, "mtime": time.time()},
            ),
            patch("routers.race_details._compute_race_details_locked") as compute_mock,
        ):
            response = self.client.get("/api/race/2026/21")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "Upcoming")
        self.assertEqual(payload["_cache_state"], "fresh")
        compute_mock.assert_not_called()

    def test_same_day_upcoming_cache_bypasses_pre_race_and_throttles_recent_recheck(self):
        now_utc = datetime(2026, 11, 8, 17, 10, tzinfo=timezone.utc)
        payload = {
            "status": "Upcoming",
            "race_info": {"date": "2026-11-08T17:00:00"},
        }

        pre_race_mtime = datetime(2026, 11, 8, 16, 55, tzinfo=timezone.utc).timestamp()
        fresh_recheck_mtime = datetime(2026, 11, 8, 17, 9, 30, tzinfo=timezone.utc).timestamp()
        stale_recheck_mtime = datetime(2026, 11, 8, 17, 8, 0, tzinfo=timezone.utc).timestamp()

        self.assertTrue(_is_expired_upcoming_cache(payload, pre_race_mtime, now_utc=now_utc))
        self.assertFalse(_is_expired_upcoming_cache(payload, fresh_recheck_mtime, now_utc=now_utc))
        self.assertTrue(_is_expired_upcoming_cache(payload, stale_recheck_mtime, now_utc=now_utc))

    def test_upcoming_weekend_started_triggers_fast_revalidation(self):
        weekend_started_upcoming = {
            "race_info": {
                "round": 21,
                "name": "Las Vegas Grand Prix",
                "location": "Las Vegas",
                "country": "United States",
                "date": "2099-11-22T04:00:00",
                "fp1_date": "2020-11-20T00:30:00",
            },
            "date": "2099-11-22T04:00:00",
            "fp1_date": "2020-11-20T00:30:00",
            "status": "Upcoming",
            "results": None,
            "available_tabs": [],
        }

        with (
            patch(
                "routers.race_details.get_advanced_cache_with_meta",
                return_value={
                    "data": weekend_started_upcoming,
                    "mtime": time.time() - 120,
                },
            ),
            patch(
                "routers.race_details._schedule_background_refresh",
                return_value=True,
            ) as bg_mock,
            patch("routers.race_details._compute_race_details_locked") as compute_mock,
        ):
            response = self.client.get("/api/race/2026/21")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["_cache_state"], "revalidating")
        bg_mock.assert_called_once()
        compute_mock.assert_not_called()

    def test_race_status_returns_ongoing_when_friday_or_saturday_tabs_exist(self):
        with patch(
            "services.race_details_service.pd.Timestamp",
            wraps=pd.Timestamp,
        ) as timestamp:
            timestamp.now.return_value = pd.Timestamp("2026-11-20T22:00:00", tz="UTC")
            self.assertEqual(
                _race_status(
                    {"date": "2026-11-22T04:00:00"},
                    None,
                    ["Practice 1", "Qualifying"],
                ),
                "Ongoing",
            )
            self.assertEqual(
                _race_status({"date": "2026-11-22T04:00:00"}, None, []),
                "Upcoming",
            )


if __name__ == "__main__":
    unittest.main()
