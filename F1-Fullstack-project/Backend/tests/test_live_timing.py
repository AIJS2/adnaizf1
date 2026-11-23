"""Contract tests for the live-timing feed and OpenF1 paywall handling.

These run offline: SignalR is never started, OpenF1 HTTP calls are faked, and
the WebSocket broadcast loop is replaced with a deterministic one-shot sender.
"""

from __future__ import annotations

import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
import time
import unittest
from unittest.mock import patch
import zlib

import httpx

os.environ["SENTRY_DSN"] = ""
os.environ["API_KEY"] = "test-api-key"
os.environ.setdefault("ENVIRONMENT", "test")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
import routers.livetiming as livetiming  # noqa: E402
from services import circuit_map_service, openf1_service  # noqa: E402
from services.livetiming_service import (  # noqa: E402
    LiveTimingState,
    clear_radio_cache,
    get_cached_radio,
)

SESSION_PATH = (
    "2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race"
)
RADIO_PATH = "TeamRadio/NOR_1_20261025_161122.mp3"


class LiveTimingStateTests(unittest.TestCase):
    def test_snapshot_parses_real_signalr_shapes(self):
        state = LiveTimingState()
        state.update(
            "SessionInfo",
            {
                "Key": 9999,
                "Path": SESSION_PATH,
                "Meeting": {"Key": 1234},
            },
        )
        state.update(
            "DriverList",
            {
                "1": {
                    "RacingNumber": "1",
                    "Tla": "NOR",
                    "TeamName": "McLaren",
                    "_kf": True,
                },
                "_kf": True,
            },
        )
        state.update(
            "TimingData",
            {
                "Lines": {
                    "1": {
                        "Position": "1",
                        "GapToLeader": "LAP 5",
                        "IntervalToPositionAhead": {"Value": ""},
                        "LastLapTime": {
                            "Value": "1:30.000",
                            "OverallFastest": True,
                        },
                        "Sectors": [
                            {"Value": "30.000", "PersonalFastest": True},
                            {"Value": "30.100"},
                            {"Value": "29.900", "OverallFastest": True},
                        ],
                        "NumberOfPitStops": "0",
                        "InPit": False,
                    }
                }
            },
        )
        state.update(
            "TimingAppData",
            {
                "Lines": {
                    "1": {
                        "Stints": [
                            {"Compound": "2", "TotalLaps": 5},
                        ]
                    }
                }
            },
        )
        state.update(
            "WeatherData",
            {
                "AirTemp": "25.0",
                "TrackTemp": "30.0",
                "Humidity": "40.0",
                "Rainfall": "0",
            },
        )
        state.update("TrackStatus", {"Status": "1"})
        state.update(
            "RaceControlMessages",
            {
                "Messages": [
                    {
                        "Utc": "20:00:00",
                        "Category": "Flag",
                        "Message": "GREEN LIGHT",
                    }
                ]
            },
        )
        state.update(
            "TeamRadio",
            {
                "Captures": [
                    {
                        "Utc": "2026-10-25T16:11:22Z",
                        "RacingNumber": "1",
                        "Path": RADIO_PATH,
                    }
                ]
            },
        )

        snapshot = state.snapshot()

        self.assertEqual(snapshot["type"], "TimingData")
        self.assertTrue(snapshot["is_live_session"])
        self.assertEqual(len(snapshot["lines"]), 1)
        line = snapshot["lines"][0]
        self.assertEqual(line["driver"], "NOR")
        self.assertEqual(line["team"], "McLaren")
        self.assertEqual(line["position"], 1)
        self.assertEqual(line["gap"], "LEADER")
        self.assertEqual(line["interval"], "-")
        self.assertEqual(line["lastLap"], "1:30.000")
        self.assertEqual(line["sector1"], "30.000")
        self.assertEqual(line["s1_color"], "green")
        self.assertEqual(line["s2_color"], "yellow")
        self.assertEqual(line["s3_color"], "purple")
        self.assertEqual(line["lap_color"], "purple")
        self.assertEqual(line["tyre"], "M")
        self.assertEqual(line["tyre_age"], 5)
        self.assertEqual(line["pits"], 0)
        self.assertEqual(snapshot["weather"]["air"], "25.0°C")
        self.assertEqual(snapshot["messages"][0]["msg"], "GREEN LIGHT")
        self.assertEqual(len(snapshot["radio"]), 1)
        self.assertEqual(snapshot["radio"][0]["driver_number"], 1)
        self.assertTrue(
            snapshot["radio"][0]["recording_url"].endswith(
                f"{SESSION_PATH}/{RADIO_PATH}"
            )
        )

    def test_reset_drops_previous_session_data(self):
        state = LiveTimingState()
        state.update("DriverList", {"1": {"Tla": "NOR"}})
        state.update("TimingData", {"Lines": {"1": {"Position": "1"}}})
        state.reset()

        snapshot = state.snapshot()
        self.assertFalse(snapshot["is_live_session"])
        self.assertEqual(snapshot["lines"], [])
        self.assertEqual(snapshot["radio"], [])


class LiveTimingStatusTests(unittest.TestCase):
    def test_empty_snapshot_distinguishes_no_session_from_paywall(self):
        no_session = livetiming._empty_snapshot(livetiming.STATUS_NO_SESSION)
        unavailable = livetiming._empty_snapshot(
            livetiming.STATUS_UNAVAILABLE, "auth"
        )

        self.assertEqual(no_session["status"], "no_session")
        self.assertNotIn("reason", no_session)
        self.assertEqual(unavailable["status"], "unavailable_subscription")
        self.assertEqual(unavailable["reason"], "auth")
        self.assertEqual(unavailable["lines"], [])
        self.assertEqual(unavailable["radio"], [])

    def test_websocket_reports_unavailable_when_signalr_has_no_data(self):
        async def one_shot_broadcast(initial_status):
            payload = livetiming._empty_snapshot(initial_status, "no_data")
            for websocket in list(livetiming._connected_clients):
                await websocket.send_json(payload)

        livetiming._connected_clients.clear()
        livetiming._broadcast_task = None

        with (
            patch("routers.livetiming._check_live_session", return_value=True),
            patch("routers.livetiming._ensure_signalr"),
            patch("routers.livetiming._LIVE_DATA_WAIT_SECONDS", 0.0),
            patch("routers.livetiming._broadcast_loop", one_shot_broadcast),
        ):
            with TestClient(main.app).websocket_connect(
                "/ws/livetiming"
            ) as websocket:
                payload = websocket.receive_json()

        self.assertEqual(payload["type"], "TimingData")
        self.assertEqual(payload["status"], "unavailable_subscription")
        self.assertFalse(payload["is_live_session"])
        self.assertEqual(payload["lines"], [])
        self.assertEqual(payload["radio"], [])


class FinishedSessionTests(unittest.TestCase):
    def _seed_finished_race(self, state: LiveTimingState) -> None:
        state.update(
            "SessionInfo",
            {
                "Key": 11396,
                "Name": "Race",
                "Type": "Race",
                "Path": SESSION_PATH,
                "SessionStatus": "Finalised",
                "ArchiveStatus": {"Status": "Complete"},
                "Meeting": {
                    "Key": 1297,
                    "Name": "United States Grand Prix",
                    "Location": "Austin",
                    "Country": {"Code": "USA", "Name": "United States"},
                    "Circuit": {"Key": 9, "ShortName": "Austin"},
                },
            },
        )
        state.update("SessionStatus", {"Status": "Ends", "Started": "Finished"})
        state.update(
            "TimingData",
            {
                "Lines": {
                    "1": {
                        "Position": "1",
                        "GapToLeader": "LAP 56",
                        "LastLapTime": {"Value": "1:38.000"},
                    },
                    "4": {
                        "Position": "2",
                        "GapToLeader": "+12.345",
                        "LastLapTime": {"Value": "1:38.500"},
                    },
                }
            },
        )
        state.update("LapCount", {"CurrentLap": 56, "TotalLaps": 56})
        # A stint's own lap count must not overwrite the session distance.
        state.update(
            "TimingAppData",
            {"Lines": {"1": {"Stints": [{"Compound": "2", "TotalLaps": 14}]}}},
        )

    def test_snapshot_reports_finished_session_circuit_and_progress(self):
        state = LiveTimingState()
        self._seed_finished_race(state)

        snapshot = state.snapshot()

        self.assertEqual(snapshot["session_state"], "finished")
        self.assertEqual(
            snapshot["session_title"], "United States Grand Prix - Race"
        )
        self.assertEqual(snapshot["session_status"], "Ends")
        self.assertEqual(snapshot["archive_status"], "Complete")
        self.assertEqual(snapshot["lap"], 56)
        self.assertEqual(snapshot["total_laps"], 56)

        circuit = snapshot["circuit"]
        self.assertIsNotNone(circuit)
        self.assertEqual(circuit["key"], "austin")
        self.assertEqual(circuit["name"], "Circuit of the Americas")
        self.assertTrue(circuit["path"].startswith("M"))
        self.assertEqual(circuit["viewBox"], "0 0 500 500")

        leader, second = snapshot["lines"]
        self.assertEqual(leader["progress"], 0.0)
        self.assertGreater(second["progress"], 0.0)
        self.assertLess(second["progress"], 1.0)
        self.assertAlmostEqual(second["gap_seconds"], 12.345, places=3)
        self.assertNotEqual(leader["progress"], second["progress"])

    def test_chequered_flag_marks_the_session_finished(self):
        state = LiveTimingState()
        state.update(
            "SessionInfo",
            {
                "Name": "Race",
                "Meeting": {
                    "Name": "United States Grand Prix",
                    "Location": "Austin",
                    "Circuit": {"ShortName": "Austin"},
                },
            },
        )
        state.update(
            "TimingData",
            {"Lines": {"1": {"Position": "1", "GapToLeader": "LAP 56"}}},
        )
        state.update(
            "RaceControlMessages",
            {
                "Messages": [
                    {
                        "Utc": "21:30:00",
                        "Category": "Flag",
                        "Message": "CHEQUERED FLAG",
                    }
                ]
            },
        )

        snapshot = state.snapshot()

        self.assertEqual(snapshot["session_state"], "finished")
        self.assertEqual(snapshot["messages"][0]["msg"], "CHEQUERED FLAG")

    def test_started_session_stays_live(self):
        state = LiveTimingState()
        state.update(
            "SessionInfo",
            {
                "Name": "Race",
                "SessionStatus": "Started",
                "Meeting": {
                    "Name": "United States Grand Prix",
                    "Location": "Austin",
                    "Circuit": {"ShortName": "Austin"},
                },
            },
        )
        state.update("SessionStatus", {"Status": "Started"})
        state.update(
            "TimingData",
            {"Lines": {"1": {"Position": "1", "GapToLeader": "LAP 5"}}},
        )

        self.assertEqual(state.snapshot()["session_state"], "live")

    def test_reset_preserves_full_previous_session_telemetry(self):
        state = LiveTimingState()
        self._seed_finished_race(state)
        state.update(
            "DriverList",
            {
                "1": {"Tla": "VER", "TeamName": "Red Bull Racing"},
                "4": {"Tla": "NOR", "TeamName": "McLaren"},
            },
        )
        state.update("WeatherData", {"AirTemp": "27.0", "TrackTemp": "35.0"})
        state.reset()

        last_session = state.last_session_snapshot()
        self.assertIsNotNone(last_session)
        assert last_session is not None
        self.assertEqual(
            last_session["session_title"], "United States Grand Prix - Race"
        )
        self.assertEqual(last_session["leader"], "VER")
        self.assertEqual(len(last_session["lines"]), 2)
        self.assertEqual(last_session["lines"][0]["driver"], "VER")
        self.assertEqual(last_session["lines"][1]["driver"], "NOR")
        self.assertEqual(last_session["weather"]["air"], "27.0°C")
        self.assertEqual(last_session["circuit"]["key"], "austin")


class CircuitMapTests(unittest.TestCase):
    def test_resolves_austin_from_signalr_session_info(self):
        circuit = circuit_map_service.resolve_circuit(
            {
                "Meeting": {
                    "Name": "United States Grand Prix",
                    "Location": "Austin",
                    "Circuit": {"ShortName": "Austin"},
                }
            }
        )

        self.assertIsNotNone(circuit)
        assert circuit is not None
        self.assertEqual(circuit["key"], "austin")
        self.assertEqual(circuit["name"], "Circuit of the Americas")

    def test_resolves_melbourne_and_marina_bay(self):
        melbourne = circuit_map_service.resolve_circuit(
            {
                "Meeting": {
                    "Name": "Australian Grand Prix",
                    "Location": "Melbourne",
                    "Circuit": {"ShortName": "Melbourne"},
                }
            }
        )
        marina_bay = circuit_map_service.resolve_circuit(
            {
                "Meeting": {
                    "Name": "Singapore Grand Prix",
                    "Location": "Marina Bay",
                    "Circuit": {"ShortName": "Marina Bay"},
                }
            }
        )

        self.assertIsNotNone(melbourne)
        self.assertIsNotNone(marina_bay)
        assert melbourne is not None
        assert marina_bay is not None
        self.assertEqual(melbourne["key"], "melbourne")
        self.assertEqual(marina_bay["key"], "marina-bay")

    def test_unknown_circuit_returns_none_instead_of_fake_oval(self):
        self.assertIsNone(
            circuit_map_service.resolve_circuit(
                {"Meeting": {"Name": "Unknown Grand Prix", "Location": "Nowhere"}}
            )
        )


class TeamRadioFallbackTests(unittest.TestCase):
    def setUp(self):
        openf1_service.clear_paywall()
        clear_radio_cache()

    def tearDown(self):
        openf1_service.clear_paywall()
        clear_radio_cache()

    def _seed_radio(self) -> None:
        state = LiveTimingState()
        state.update(
            "SessionInfo",
            {
                "Key": 11396,
                "Name": "Race",
                "Path": SESSION_PATH,
                "Meeting": {
                    "Name": "United States Grand Prix",
                    "Location": "Austin",
                    "Circuit": {"ShortName": "Austin"},
                },
            },
        )
        state.update(
            "TeamRadio",
            {
                "Captures": [
                    {
                        "Utc": "2026-10-25T16:11:22Z",
                        "RacingNumber": "1",
                        "Path": RADIO_PATH,
                    }
                ]
            },
        )
        state.snapshot()

    def test_snapshot_publishes_playable_signalr_radio_cache(self):
        self._seed_radio()

        cached = get_cached_radio()
        self.assertIsNotNone(cached)
        assert cached is not None

        self.assertEqual(cached["session_title"], "United States Grand Prix - Race")
        self.assertEqual(len(cached["data"]), 1)
        self.assertTrue(cached["data"][0]["recording_url"].endswith(RADIO_PATH))

    def test_previous_tab_falls_back_to_signalr_during_paywall(self):
        self._seed_radio()

        with patch(
            "services.openf1_service.paywall_active", return_value=True
        ):
            response = TestClient(main.app).get(
                "/api/team_radio?session_key=previous"
            )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertEqual(payload["source"], "signalr_cache")
        self.assertTrue(payload["fallback"])
        self.assertEqual(len(payload["data"]), 1)
        self.assertTrue(payload["data"][0]["recording_url"].endswith(RADIO_PATH))

    def test_previous_tab_falls_back_when_openf1_times_out(self):
        self._seed_radio()

        with (
            patch(
                "services.openf1_service.paywall_active", return_value=False
            ),
            patch(
                "routers.team_radio._fetch_openf1",
                side_effect=httpx.ConnectTimeout("OpenF1 timed out"),
            ),
        ):
            response = TestClient(main.app).get(
                "/api/team_radio?session_key=previous"
            )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "success")
        self.assertEqual(payload["source"], "signalr_cache")
        self.assertEqual(len(payload["data"]), 1)

    def test_team_radio_timeout_is_at_most_four_seconds(self):
        from routers import team_radio

        self.assertLessEqual(team_radio.OPENF1_TIMEOUT_SECONDS, 4.0)


class OpenF1PaywallTests(unittest.TestCase):
    def setUp(self):
        openf1_service.clear_paywall()
        clear_radio_cache()

    def tearDown(self):
        openf1_service.clear_paywall()
        clear_radio_cache()

    def test_note_paywall_logs_only_first_failure_in_streak(self):
        with self.assertLogs("services.openf1_service", level="WARNING") as logs:
            first = openf1_service.note_paywall(
                401, '{"detail": "live session paywall"}'
            )
            second = openf1_service.note_paywall(
                401, '{"detail": "live session paywall"}'
            )

        self.assertTrue(first)
        self.assertFalse(second)
        self.assertEqual(len(logs.output), 1)
        self.assertTrue(openf1_service.paywall_active())
        self.assertIn("live session paywall", openf1_service.paywall_detail())

    def test_note_paywall_without_a_body_still_logs_once(self):
        with self.assertLogs("services.openf1_service", level="WARNING") as logs:
            first = openf1_service.note_paywall(401)
            second = openf1_service.note_paywall(401)

        self.assertTrue(first)
        self.assertFalse(second)
        self.assertEqual(len(logs.output), 1)
        self.assertEqual(openf1_service.paywall_detail(), "HTTP 401")

    def test_get_short_circuits_while_paywall_is_cached(self):
        response = httpx.Response(
            401,
            json={"detail": "Live F1 session in progress."},
            request=httpx.Request("GET", "https://api.openf1.org/v1/sessions"),
        )

        class FakeClient:
            def __init__(self):
                self.calls = 0

            def get(self, path, params=None):
                self.calls += 1
                return response

        fake = FakeClient()
        with patch("services.openf1_service._get_client", return_value=fake):
            first = openf1_service._get("/sessions", params={"year": 2026})
            second = openf1_service._get("/sessions", params={"year": 2026})

        self.assertIsNone(first)
        self.assertIsNone(second)
        self.assertEqual(fake.calls, 1)
        self.assertTrue(openf1_service.paywall_active())

    def test_team_radio_returns_unavailable_subscription_during_paywall(self):
        with patch(
            "services.openf1_service.paywall_active", return_value=True
        ):
            response = TestClient(main.app).get("/api/team_radio")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "unavailable_subscription")
        self.assertEqual(payload["data"], [])
        self.assertIn("paid", payload["warning"].lower())


class ScheduleGateTests(unittest.TestCase):
    def test_cold_schedule_does_not_block_the_first_frame(self):
        """A slow FastF1 load must not stall the WebSocket handshake."""
        with (
            patch.object(livetiming, "_schedule_cache", None),
            patch.object(livetiming, "_schedule_loading", False),
            patch.object(livetiming, "_get_cached_schedule") as get_schedule,
            patch("routers.livetiming.threading.Thread") as thread_cls,
        ):
            started = time.monotonic()
            is_live = livetiming._check_live_session()
            elapsed = time.monotonic() - started

        self.assertTrue(is_live)
        self.assertLess(elapsed, 1.0)
        get_schedule.assert_not_called()
        thread_cls.return_value.start.assert_called_once()

    def test_qualifying_stats_and_previous_sectors_populate_gaps_and_laps(self):
        """Qualifying/Practice payloads use Stats/BestLapTimes/PreviousValue and must not label P2+ as LEADER."""
        state = LiveTimingState()
        state.update(
            "DriverList",
            {
                "4": {"Tla": "NOR", "TeamName": "McLaren"},
                "12": {"Tla": "ANT", "TeamName": "Mercedes"},
                "3": {"Tla": "VER", "TeamName": "Red Bull Racing"},
            },
        )
        state.update(
            "TimingData",
            {
                "Lines": {
                    "4": {
                        "Position": "1",
                        "LastLapTime": {"Value": "1:42.810"},
                        "Sectors": [
                            {"Value": "23.139"},
                            {"Value": "49.632"},
                            {"Value": "30.039"},
                        ],
                    },
                    "12": {
                        "Position": "2",
                        "Stats": [
                            {"TimeDiffToFastest": "+1.290", "TimeDifftoPositionAhead": "+0.108"},
                            {"TimeDiffToFastest": "+0.625", "TimeDifftoPositionAhead": "+0.421"},
                        ],
                        "LastLapTime": {"Value": "1:51.194"},
                        "Sectors": [
                            {"Value": "23.417"},
                            {"Value": "51.571"},
                            {"Value": "36.206"},
                        ],
                    },
                    "3": {
                        "Position": "16",
                        "Stats": [
                            {"TimeDiffToFastest": "+0.299", "TimeDifftoPositionAhead": "+0.032"},
                            {"TimeDiffToFastest": "", "TimeDifftoPositionAhead": ""},
                        ],
                        "BestLapTimes": [
                            {"Value": "1:31.238", "Lap": 6},
                            {"Value": ""},
                        ],
                        "LastLapTime": {"Value": ""},
                        "BestLapTime": {"Value": ""},
                        "Sectors": [
                            {"Value": "", "PreviousValue": "23.579"},
                            {"Value": "", "PreviousValue": "49.943"},
                            {"Value": "", "PreviousValue": "31.301"},
                        ],
                    },
                }
            },
        )

        snap = state.snapshot()
        lines = {row["driver"]: row for row in snap["lines"]}

        self.assertEqual(lines["NOR"]["gap"], "LEADER")
        self.assertEqual(lines["NOR"]["interval"], "-")

        self.assertEqual(lines["ANT"]["gap"], "+0.625")
        self.assertEqual(lines["ANT"]["interval"], "+0.421")

        self.assertEqual(lines["VER"]["gap"], "+0.299")
        self.assertEqual(lines["VER"]["interval"], "+0.032")
        self.assertEqual(lines["VER"]["lastLap"], "1:31.238")
        self.assertEqual(lines["VER"]["sector1"], "23.579")
        self.assertEqual(lines["VER"]["sector2"], "49.943")
        self.assertEqual(lines["VER"]["sector3"], "31.301")


class SignalRHandshakeAndFullParityTests(unittest.TestCase):
    def test_negotiate_signalr_uses_post_v1_token_and_both_aws_cookies(self):
        class FakeResponse:
            status_code = 200

            def json(self):
                return {"connectionToken": "tok+en/123=", "connectionId": "abc"}

        class FakeSession:
            def __init__(self):
                self.headers = {}
                self.cookies = {
                    "AWSALB": "alb-val",
                    "AWSALBCORS": "albcors-val",
                }
                self.called_url = ""

            def post(self, url, timeout=10):
                self.called_url = url
                return FakeResponse()

        fake_session = FakeSession()
        with patch("routers.livetiming.requests.Session", return_value=fake_session):
            ws_url, headers = livetiming._negotiate_signalr()

        self.assertIn("negotiateVersion=1", fake_session.called_url)
        self.assertEqual(
            ws_url,
            "wss://livetiming.formula1.com/signalrcore?id=tok%2Ben%2F123%3D",
        )
        self.assertEqual(headers.get("User-Agent"), "BestHTTP")
        self.assertIn("AWSALB=alb-val", headers.get("Cookie", ""))
        self.assertIn("AWSALBCORS=albcors-val", headers.get("Cookie", ""))

    def test_full_f1_parity_clock_team_colour_speeds_segments_and_rc_order(self):
        state = LiveTimingState()
        state.update_batch(
            {
                "SessionInfo": {
                    "Key": 11400,
                    "Name": "Race",
                    "Type": "Race",
                    "Path": SESSION_PATH,
                    "SessionStatus": "Started",
                    "Meeting": {
                        "Key": 1300,
                        "Name": "São Paulo Grand Prix",
                        "Location": "São Paulo",
                        "Circuit": {"ShortName": "Interlagos"},
                    },
                },
                "ExtrapolatedClock": {
                    "Utc": "2026-11-08T18:10:00Z",
                    "Remaining": "01:12:45",
                    "Extrapolating": True,
                },
                "DriverList": {
                    "1": {
                        "RacingNumber": "1",
                        "Tla": "NOR",
                        "FullName": "Lando NORRIS",
                        "TeamName": "McLaren",
                        "TeamColour": "F47600",
                    }
                },
                "TimingStats": {
                    "Lines": {
                        "1": {
                            "PersonalBestLapTime": {"Value": "1:12.104", "Position": 1},
                            "BestSpeeds": {"ST": {"Value": "331", "Position": 1}},
                        }
                    }
                },
                "TimingAppData": {
                    "Lines": {
                        "1": {
                            "GridPos": "3",
                            "Stints": [
                                {"Compound": "INTERMEDIATE", "New": "true", "TotalLaps": 16, "StartLaps": 0},
                                {"Compound": "SOFT", "New": "true", "TotalLaps": 8, "StartLaps": 0},
                            ],
                        }
                    }
                },
                "TimingData": {
                    "Lines": {
                        "1": {
                            "Position": "1",
                            "NumberOfLaps": 24,
                            "GapToLeader": "LAP 24",
                            "IntervalToPositionAhead": {"Value": "", "Catching": False},
                            "LastLapTime": {"Value": "1:12.104", "OverallFastest": True},
                            "BestLapTime": {"Value": "1:12.104"},
                            "Speeds": {"ST": {"Value": "328"}},
                            "Sectors": [
                                {
                                    "Value": "18.412",
                                    "OverallFastest": True,
                                    "Segments": [{"Status": 2051}, {"Status": 2049}],
                                },
                                {
                                    "Value": "35.190",
                                    "PersonalFastest": True,
                                    "Segments": [{"Status": 2049}, {"Status": 2048}],
                                },
                                {
                                    "Value": "18.502",
                                    "Segments": [{"Status": 2048}],
                                },
                            ],
                        }
                    }
                },
                "RaceControlMessages": {
                    "Messages": [
                        {
                            "Utc": f"2026-11-08T17:{i // 60:02d}:{i % 60:02d}Z",
                            "Category": "Other",
                            "Message": f"EVENT {i}",
                        }
                        for i in range(45)
                    ]
                    + [
                        {
                            "Utc": "2026-11-08T18:59:59Z",
                            "Category": "Flag",
                            "Message": "CHEQUERED FLAG",
                        }
                    ]
                },
            }
        )

        snap = state.snapshot()
        self.assertEqual(snap["clock"]["remaining"], "01:12:45")
        self.assertTrue(snap["clock"]["extrapolating"])
        # Latest message (index 45 = CHEQUERED FLAG) must be first, not dropped!
        self.assertEqual(snap["messages"][0]["msg"], "CHEQUERED FLAG")
        self.assertEqual(snap["session_state"], "finished")

        row = snap["lines"][0]
        self.assertEqual(row["driver"], "NOR")
        self.assertEqual(row["full_name"], "Lando NORRIS")
        self.assertEqual(row["team_color"], "#F47600")
        self.assertEqual(row["best_lap"], "1:12.104")
        self.assertEqual(row["best_lap_color"], "purple")
        self.assertEqual(row["speed_trap"], 328)
        self.assertEqual(row["laps_completed"], 24)
        self.assertEqual(row["tyre"], "S")
        self.assertEqual(row["tyre_compound"], "SOFT")
        self.assertTrue(row["tyre_new"])
        self.assertEqual(row["grid_pos"], 3)
        self.assertEqual(row["pos_change"], 2)
        self.assertEqual(row["s1_segments"], ["purple", "green"])
        self.assertEqual(row["s2_segments"], ["green", "yellow"])
        self.assertEqual(len(row["stints"]), 2)
        self.assertEqual(row["stints"][0]["compound"], "INTERMEDIATE")

    def test_static_session_info_decodes_utf8_bom_and_detects_finished(self):
        class FakeBomResponse:
            status_code = 200
            content = (
                b"\xef\xbb\xbf"
                b'{"SessionStatus": "Finalised", "ArchiveStatus": {"Status": "Complete"}}'
            )

        livetiming._static_session_cache = None
        with (
            patch("routers.livetiming._is_test_environment", return_value=False),
            patch("routers.livetiming.requests.get", return_value=FakeBomResponse()),
        ):
            is_live = livetiming._check_f1_static_session_live()
        livetiming._static_session_cache = None
        self.assertFalse(is_live)

    def test_compressed_payload_zlib_bomb_and_size_guards(self):
        def encode_raw_deflate(raw_bytes: bytes) -> str:
            comp = zlib.compressobj(level=6, wbits=-zlib.MAX_WBITS)
            packed = comp.compress(raw_bytes) + comp.flush()
            return base64.b64encode(packed).decode("ascii")

        valid_b64 = encode_raw_deflate(
            json.dumps({"Entries": {"1": {"X": 100, "Y": 200}}}).encode("utf-8")
        )
        decoded = LiveTimingState._decode_compressed_payload(valid_b64)
        self.assertEqual(decoded, {"Entries": {"1": {"X": 100, "Y": 200}}})

        with patch("services.livetiming_service._MAX_COMPRESSED_B64_CHARS", 32):
            self.assertIsNone(
                LiveTimingState._decode_compressed_payload("A" * 64)
            )

        bomb_b64 = encode_raw_deflate(b"{" + (b" " * 4096) + b"}")
        with patch("services.livetiming_service._MAX_DECOMPRESSED_BYTES", 1024):
            self.assertIsNone(
                LiveTimingState._decode_compressed_payload(bomb_b64)
            )

    def test_previous_livetiming_coalesces_hydration_and_respects_cooldown(self):
        calls = 0

        def slow_empty_fetch():
            nonlocal calls
            calls += 1
            time.sleep(0.05)
            return None

        saved_last = livetiming._state.last_session
        saved_attempt = livetiming._last_hydration_attempt
        try:
            livetiming._state.last_session = None
            livetiming._last_hydration_attempt = 0.0
            with (
                patch("routers.livetiming._is_test_environment", return_value=False),
                patch(
                    "routers.livetiming._fetch_latest_session_snapshot_sync",
                    side_effect=slow_empty_fetch,
                ),
            ):
                with ThreadPoolExecutor(max_workers=4) as pool:
                    results = list(
                        pool.map(
                            lambda _: livetiming._hydrate_previous_session_coalesced_sync(),
                            range(4),
                        )
                    )
                self.assertEqual(len(results), 4)
                self.assertEqual(calls, 1)

                # Immediate follow-up within _HYDRATION_RETRY_COOLDOWN must not re-fetch
                livetiming._hydrate_previous_session_coalesced_sync()
                self.assertEqual(calls, 1)
        finally:
            livetiming._state.last_session = saved_last
            livetiming._last_hydration_attempt = saved_attempt

    def test_static_session_info_inactive_generating_within_window_is_live(self):
        import pandas as pd

        now_utc = pd.Timestamp.now("UTC")
        start_iso = now_utc.strftime("%Y-%m-%dT%H:%M:%S")

        class FakeStaticResponse:
            def __init__(self, body: dict):
                self.status_code = 200
                self.content = json.dumps(body).encode("utf-8")

        payload_inactive = {
            "Type": "Qualifying",
            "Name": "Qualifying",
            "SessionStatus": "Inactive",
            "ArchiveStatus": {"Status": "Generating"},
            "StartDate": start_iso,
            "GmtOffset": "+00:00:00",
        }
        payload_q_break = dict(payload_inactive, SessionStatus="Finished")
        payload_complete = dict(
            payload_inactive,
            SessionStatus="Finalised",
            ArchiveStatus={"Status": "Complete"},
        )

        livetiming._static_session_cache = None
        try:
            with patch("routers.livetiming._is_test_environment", return_value=False):
                with patch(
                    "routers.livetiming.requests.get",
                    return_value=FakeStaticResponse(payload_inactive),
                ):
                    self.assertTrue(livetiming._check_f1_static_session_live())

                livetiming._static_session_cache = None
                with patch(
                    "routers.livetiming.requests.get",
                    return_value=FakeStaticResponse(payload_q_break),
                ):
                    self.assertTrue(livetiming._check_f1_static_session_live())

                livetiming._static_session_cache = None
                with patch(
                    "routers.livetiming.requests.get",
                    return_value=FakeStaticResponse(payload_complete),
                ):
                    self.assertFalse(livetiming._check_f1_static_session_live())
        finally:
            livetiming._static_session_cache = None

    def test_qualifying_q2_handles_knocked_out_pit_out_unknown_tyre_and_active_blank_laps(self):
        state = LiveTimingState()
        state.update_batch(
            {
                "SessionInfo": {
                    "Key": 11416,
                    "Type": "Qualifying",
                    "Name": "Qualifying",
                    "SessionStatus": "Started",
                    "ArchiveStatus": {"Status": "Generating"},
                    "Meeting": {"Name": "Las Vegas Grand Prix", "Location": "Las Vegas"},
                },
                "SessionData": {
                    "Series": [
                        {"QualifyingPart": 0},
                        {"QualifyingPart": 1},
                        {"QualifyingPart": 2},
                    ]
                },
                "SessionStatus": {"Status": "Finished", "Started": "Finished"},
                "RaceControlMessages": {
                    "Messages": [
                        {
                            "Utc": "2026-11-21T04:18:00",
                            "Category": "Flag",
                            "Message": "CHEQUERED FLAG",
                        }
                    ]
                },
                "DriverList": {
                    "16": {"RacingNumber": "16", "Tla": "LEC", "TeamName": "Ferrari"},
                    "1": {"RacingNumber": "1", "Tla": "NOR", "TeamName": "McLaren"},
                    "11": {"RacingNumber": "11", "Tla": "PER", "TeamName": "Cadillac"},
                },
                "TimingStats": {
                    "Lines": {
                        "16": {"PersonalBestLapTime": {"Value": "1:35.040", "Position": 1}},
                        "1": {"PersonalBestLapTime": {"Value": "1:35.109", "Position": 2}},
                        "11": {"PersonalBestLapTime": {"Value": "1:37.383", "Position": 18}},
                    }
                },
                "TimingAppData": {
                    "Lines": {
                        "16": {
                            "Stints": [
                                {"Compound": "SOFT", "New": "true", "TotalLaps": 5, "StartLaps": 0},
                                {"Compound": "UNKNOWN", "New": "false", "TyresNotChanged": "1", "TotalLaps": 0},
                            ]
                        },
                        "1": {"Stints": [{"Compound": "SOFT", "TotalLaps": 2}]},
                        "11": {"Stints": [{"Compound": "SOFT", "TotalLaps": 7}]},
                    }
                },
                "TimingData": {
                    "Lines": {
                        "16": {
                            "Position": "1",
                            "KnockedOut": False,
                            "Cutoff": False,
                            "InPit": False,
                            "PitOut": True,
                            "BestLapTime": {"Value": ""},
                            "BestLapTimes": [{"Value": "1:35.040", "Lap": 5}, {"Value": ""}, {}],
                            "Stats": [
                                {"TimeDiffToFastest": "+0.376", "TimeDifftoPositionAhead": "+0.356"},
                                {"TimeDiffToFastest": "", "TimeDifftoPositionAhead": ""},
                            ],
                        },
                        "1": {
                            "Position": "2",
                            "KnockedOut": False,
                            "Cutoff": True,
                            "InPit": False,
                            "PitOut": False,
                            "BestLapTime": {"Value": ""},
                            "BestLapTimes": [{"Value": "1:35.109", "Lap": 5}, {"Value": "1:34.200", "Lap": 8}, {}],
                            "Stats": [
                                {"TimeDiffToFastest": "+0.445", "TimeDifftoPositionAhead": "+0.069"},
                                {"TimeDiffToFastest": "", "TimeDifftoPositionAhead": ""},
                            ],
                        },
                        "11": {
                            "Position": "18",
                            "KnockedOut": True,
                            "Cutoff": False,
                            "InPit": True,
                            "PitOut": False,
                            "NumberOfLaps": 11,
                            "BestLapTime": {"Value": "1:37.383", "Lap": 8},
                            "BestLapTimes": [{"Value": "1:37.383", "Lap": 8}, {}, {}],
                            "Stats": [
                                {"TimeDiffToFastest": "+2.719", "TimeDifftoPositionAhead": "+1.163"},
                                {"TimeDiffToFastest": "", "TimeDifftoPositionAhead": ""},
                            ],
                        },
                    }
                },
            }
        )

        snap = state.snapshot()
        self.assertEqual(snap["session_state"], "live")
        self.assertEqual(snap["qualifying_part"], 2)

        by_drv = {row["driver"]: row for row in snap["lines"]}
        self.assertEqual(by_drv["LEC"]["status"], "PIT OUT")
        self.assertFalse(by_drv["LEC"]["retired"])
        self.assertEqual(by_drv["LEC"]["best_lap"], "-")
        self.assertEqual(by_drv["LEC"]["best_lap_color"], "neutral")
        self.assertEqual(by_drv["LEC"]["gap"], "-")
        self.assertEqual(by_drv["LEC"]["tyre"], "S")
        self.assertEqual(by_drv["LEC"]["tyre_age"], 5)

        self.assertEqual(by_drv["NOR"]["best_lap"], "1:34.200")
        self.assertEqual(by_drv["NOR"]["best_lap_color"], "purple")
        self.assertTrue(by_drv["NOR"]["cutoff"])

        self.assertEqual(by_drv["PER"]["status"], "KO")
        self.assertTrue(by_drv["PER"]["knocked_out"])
        self.assertFalse(by_drv["PER"]["retired"])
        self.assertEqual(by_drv["PER"]["gap"], "+2.719")
        self.assertEqual(by_drv["PER"]["interval"], "+1.163")
        self.assertEqual(by_drv["PER"]["best_lap"], "1:37.383")


if __name__ == "__main__":
    unittest.main()
