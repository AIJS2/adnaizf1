"""Contract tests for the live-timing feed and OpenF1 paywall handling.

These run offline: SignalR is never started, OpenF1 HTTP calls are faked, and
the WebSocket broadcast loop is replaced with a deterministic one-shot sender.
"""

from __future__ import annotations

import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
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
from services import canonical_circuits, circuit_map_service, openf1_service  # noqa: E402
from services.livetiming_service import (  # noqa: E402
    LiveTimingState,
    clear_radio_cache,
    get_cached_radio,
)
from services.signalr_parsers import (  # noqa: E402
    TEAM_LOOKUP,
    extract_active_yellow_sectors,
    resolve_track_status,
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

    def test_resolves_2027_portimao_istanbul_and_all_24_venues(self):
        for alias in (
            "portimao",
            "Portimão",
            "Algarve",
            "Portuguese Grand Prix",
            "Portugal",
            "Autódromo Internacional do Algarve",
        ):
            portimao = circuit_map_service.resolve_circuit({"Meeting": {"Name": alias}})
            self.assertIsNotNone(portimao, f"Expected Portimão match for {alias!r}")
            assert portimao is not None
            self.assertEqual(portimao["key"], "portimao")
            self.assertEqual(portimao["circuitKey"], 147)
            self.assertEqual(portimao["viewBox"], "0 0 500 500")
            self.assertTrue(str(portimao["path"]).startswith("M"))

        for alias in (
            "istanbul",
            "Istanbul Park",
            "Turkish Grand Prix",
            "Turkey",
            "Türkiye",
            "Intercity Istanbul Park",
        ):
            istanbul = circuit_map_service.resolve_circuit({"Meeting": {"Name": alias}})
            self.assertIsNotNone(istanbul, f"Expected Istanbul match for {alias!r}")
            assert istanbul is not None
            self.assertEqual(istanbul["key"], "istanbul")
            self.assertEqual(istanbul["circuitKey"], 59)
            self.assertEqual(istanbul["viewBox"], "0 0 500 500")
            self.assertTrue(str(istanbul["path"]).startswith("M"))

        venues_2027 = [
            ("bahrain", {"Meeting": {"Name": "Bahrain Grand Prix", "Location": "Sakhir", "Circuit": {"ShortName": "Sakhir"}}}),
            ("jeddah", {"Meeting": {"Name": "Saudi Arabian Grand Prix", "Location": "Jeddah", "Circuit": {"ShortName": "Jeddah"}}}),
            ("melbourne", {"Meeting": {"Name": "Australian Grand Prix", "Location": "Melbourne", "Circuit": {"ShortName": "Melbourne"}}}),
            ("suzuka", {"Meeting": {"Name": "Japanese Grand Prix", "Location": "Suzuka", "Circuit": {"ShortName": "Suzuka"}}}),
            ("shanghai", {"Meeting": {"Name": "Chinese Grand Prix", "Location": "Shanghai", "Circuit": {"ShortName": "Shanghai"}}}),
            ("miami", {"Meeting": {"Name": "Miami Grand Prix", "Location": "Miami", "Circuit": {"ShortName": "Miami"}}}),
            ("montreal", {"Meeting": {"Name": "Canadian Grand Prix", "Location": "Montréal", "Circuit": {"ShortName": "Montreal"}}}),
            ("monaco", {"Meeting": {"Name": "Monaco Grand Prix", "Location": "Monaco", "Circuit": {"ShortName": "Monte Carlo"}}}),
            ("portimao", {"Meeting": {"Name": "Portuguese Grand Prix", "Location": "Portimão", "Circuit": {"ShortName": "Portimao"}}}),
            ("silverstone", {"Meeting": {"Name": "British Grand Prix", "Location": "Silverstone", "Circuit": {"ShortName": "Silverstone"}}}),
            ("spielberg", {"Meeting": {"Name": "Austrian Grand Prix", "Location": "Spielberg", "Circuit": {"ShortName": "Spielberg"}}}),
            ("spa-francorchamps", {"Meeting": {"Name": "Belgian Grand Prix", "Location": "Spa-Francorchamps", "Circuit": {"ShortName": "Spa-Francorchamps"}}}),
            ("hungaroring", {"Meeting": {"Name": "Hungarian Grand Prix", "Location": "Budapest", "Circuit": {"ShortName": "Hungaroring"}}}),
            ("monza", {"Meeting": {"Name": "Italian Grand Prix", "Location": "Monza", "Circuit": {"ShortName": "Monza"}}}),
            ("madrid", {"Meeting": {"Name": "Spanish Grand Prix", "Location": "Madrid", "Circuit": {"ShortName": "IFEMA Madring"}}}),
            ("baku", {"Meeting": {"Name": "Azerbaijan Grand Prix", "Location": "Baku", "Circuit": {"ShortName": "Baku"}}}),
            ("istanbul", {"Meeting": {"Name": "Turkish Grand Prix", "Location": "Istanbul", "Circuit": {"ShortName": "Istanbul Park"}}}),
            ("marina-bay", {"Meeting": {"Name": "Singapore Grand Prix", "Location": "Marina Bay", "Circuit": {"ShortName": "Marina Bay"}}}),
            ("austin", {"Meeting": {"Name": "United States Grand Prix", "Location": "Austin", "Circuit": {"ShortName": "Austin"}}}),
            ("mexico-city", {"Meeting": {"Name": "Mexico City Grand Prix", "Location": "Mexico City", "Circuit": {"ShortName": "Mexico City"}}}),
            ("interlagos", {"Meeting": {"Name": "São Paulo Grand Prix", "Location": "São Paulo", "Circuit": {"ShortName": "Interlagos"}}}),
            ("las-vegas", {"Meeting": {"Name": "Las Vegas Grand Prix", "Location": "Las Vegas", "Circuit": {"ShortName": "Las Vegas"}}}),
            ("lusail", {"Meeting": {"Name": "Qatar Grand Prix", "Location": "Lusail", "Circuit": {"ShortName": "Lusail"}}}),
            ("yas-marina", {"Meeting": {"Name": "Abu Dhabi Grand Prix", "Location": "Yas Island", "Circuit": {"ShortName": "Yas Marina Circuit"}}}),
        ]
        self.assertEqual(len(venues_2027), 24)
        for expected_key, session_info in venues_2027:
            resolved = circuit_map_service.resolve_circuit(session_info)
            self.assertIsNotNone(resolved, f"2027 venue {expected_key} returned None")
            assert resolved is not None
            self.assertEqual(resolved["key"], expected_key)
            self.assertTrue(str(resolved["path"]).startswith("M"))

        # Canonical geometry lookup resolves 2027 round 9 (Portimão) & round 17 (Istanbul) without colliding with 2026 rounds
        can_portimao = canonical_circuits.get_canonical_circuit(
            9, location="Portimão", country="Portugal"
        )
        self.assertIsNotNone(can_portimao)
        assert can_portimao is not None
        self.assertEqual(can_portimao["circuit_key"], 147)
        self.assertEqual(can_portimao["location"], "Portimão")

        can_istanbul = canonical_circuits.get_canonical_circuit(
            17, location="Istanbul", country="Türkiye"
        )
        self.assertIsNotNone(can_istanbul)
        assert can_istanbul is not None
        self.assertEqual(can_istanbul["circuit_key"], 59)
        self.assertEqual(can_istanbul["location"], "Istanbul")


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

    def test_openf1_status_probes_current_utc_year_with_preseason_fallback(self):
        class FakeDatetime2027:
            @classmethod
            def now(cls, tz=None):
                return datetime(2027, 1, 15, 12, 0, tzinfo=tz or timezone.utc)

        # In-season: current year has sessions -> single call, no fallback needed
        with (
            patch("services.openf1_service.datetime", FakeDatetime2027),
            patch(
                "services.openf1_service.get_sessions",
                return_value=[{"session_key": 20001}],
            ) as mock_sessions,
        ):
            status = openf1_service.openf1_status()
        self.assertTrue(status["connected"])
        self.assertFalse(status["paywalled"])
        mock_sessions.assert_called_once_with(2027)

        # Pre-season: current year empty -> gracefully falls back to current_year - 1
        with (
            patch("services.openf1_service.datetime", FakeDatetime2027),
            patch(
                "services.openf1_service.get_sessions",
                side_effect=lambda yr: [] if yr == 2027 else [{"session_key": 11430}],
            ) as mock_sessions,
        ):
            status = openf1_service.openf1_status()
        self.assertTrue(status["connected"])
        self.assertEqual(
            [c.args[0] for c in mock_sessions.call_args_list], [2027, 2026]
        )

        # Pre-season 404 (None) -> gracefully falls back to current_year - 1
        with (
            patch("services.openf1_service.datetime", FakeDatetime2027),
            patch(
                "services.openf1_service.get_sessions",
                side_effect=lambda yr: None if yr == 2027 else [{"session_key": 11430}],
            ) as mock_sessions,
        ):
            status = openf1_service.openf1_status()
        self.assertTrue(status["connected"])
        self.assertEqual(
            [c.args[0] for c in mock_sessions.call_args_list], [2027, 2026]
        )

        # Paywall triggered during current year probe -> does NOT retry previous year
        def paywall_on_probe(yr: int):
            openf1_service.note_paywall(401, '{"detail": "live paywall"}')
            return None

        with (
            patch("services.openf1_service.datetime", FakeDatetime2027),
            patch(
                "services.openf1_service.get_sessions",
                side_effect=paywall_on_probe,
            ) as mock_sessions,
        ):
            status = openf1_service.openf1_status()
        self.assertFalse(status["connected"])
        self.assertTrue(status["paywalled"])
        mock_sessions.assert_called_once_with(2027)

    def test_2027_car_numbers_team_lookup_and_live_state_fallback(self):
        expected = {
            "50": "Haas F1 Team",
            "51": "Haas F1 Team",
            "87": "Haas F1 Team",
            "4": "McLaren",
            "1": "McLaren",
            "12": "Mercedes",
            "3": "Red Bull Racing",
            "6": "Red Bull Racing",
            "41": "Racing Bulls",
            "30": "Racing Bulls",
            "11": "Cadillac",
            "77": "Cadillac",
            "5": "Audi",
            "27": "Audi",
            "10": "Alpine",
            "43": "Alpine",
        }
        for number, team in expected.items():
            self.assertEqual(TEAM_LOOKUP.get(number), team)

        # Verify LiveTimingState falls back to TEAM_LOOKUP when TeamName is omitted
        state = LiveTimingState()
        state.update(
            "DriverList",
            {
                "12": {"RacingNumber": "12", "Tla": "ANT"},
                "4": {"RacingNumber": "4", "Tla": "NOR"},
                "50": {"RacingNumber": "50", "Tla": "CAM"},
                "51": {"RacingNumber": "51", "Tla": "CAM"},
            },
        )
        state.update(
            "TimingData",
            {
                "Lines": {
                    "12": {"Position": "1", "GapToLeader": "LAP 10"},
                    "4": {"Position": "2", "GapToLeader": "+1.200"},
                    "50": {"Position": "3", "GapToLeader": "+5.000"},
                    "51": {"Position": "4", "GapToLeader": "+6.100"},
                }
            },
        )
        snap = state.snapshot()
        by_num = {row["racing_number"]: row for row in snap["lines"]}
        self.assertEqual(by_num["12"]["team"], "Mercedes")
        self.assertEqual(by_num["4"]["team"], "McLaren")
        self.assertEqual(by_num["50"]["team"], "Haas F1 Team")
        self.assertEqual(by_num["51"]["team"], "Haas F1 Team")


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

            def post(self, url, timeout=10, allow_redirects=True):
                self.called_url = url
                self.allow_redirects = allow_redirects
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

    def test_qualifying_break_marks_paused_and_parks_pit_and_ko_cars(self):
        state = LiveTimingState()
        state.update_batch(
            {
                "SessionInfo": {
                    "Key": 11430,
                    "Type": "Qualifying",
                    "Name": "Qualifying",
                    "SessionStatus": "Inactive",
                    "ArchiveStatus": {"Status": "Generating"},
                    "Meeting": {"Name": "Abu Dhabi Grand Prix", "Location": "Yas Marina"},
                },
                "SessionData": {
                    "Series": [{"QualifyingPart": 1}, {"QualifyingPart": 2}],
                    "StatusSeries": [
                        {"Utc": "2026-12-05T14:40:00Z", "SessionStatus": "Started"},
                        {"Utc": "2026-12-05T14:48:00Z", "SessionStatus": "Finished"},
                    ],
                },
                "SessionStatus": {"Status": "Finished", "Started": "Finished"},
                "ExtrapolatedClock": {
                    "Utc": "2026-12-05T14:48:00Z",
                    "Remaining": "00:00:00",
                    "Extrapolating": False,
                },
                "TrackStatus": {"Status": "1"},
                "RaceControlMessages": {
                    "Messages": [
                        {
                            "Utc": "2026-12-05T14:48:01",
                            "Category": "Flag",
                            "Message": "CHEQUERED FLAG",
                        },
                        {
                            "Utc": "2026-12-05T14:50:28",
                            "Category": "Other",
                            "Message": "Q3 WILL START AT 18:54",
                        },
                    ]
                },
                "DriverList": {
                    "6": {"RacingNumber": "6", "Tla": "HAD", "TeamName": "Red Bull Racing"},
                    "3": {"RacingNumber": "3", "Tla": "VER", "TeamName": "Red Bull Racing"},
                    "10": {"RacingNumber": "10", "Tla": "GAS", "TeamName": "Alpine"},
                },
                "TimingData": {
                    "Lines": {
                        "6": {
                            "Position": "1",
                            "InPit": True,
                            "KnockedOut": False,
                            "BestLapTimes": [{"Value": "1:23.100"}, {"Value": "1:22.400"}, {}],
                        },
                        "3": {
                            "Position": "2",
                            "InPit": True,
                            "KnockedOut": False,
                            "BestLapTimes": [{"Value": "1:23.200"}, {"Value": "1:22.550"}, {}],
                            "Stats": [{}, {"TimeDiffToFastest": "+0.150"}],
                        },
                        "10": {
                            "Position": "11",
                            "InPit": True,
                            "KnockedOut": True,
                            "BestLapTimes": [{"Value": "1:23.900"}, {"Value": "1:23.459"}, {}],
                            "Stats": [{}, {"TimeDiffToFastest": "+1.059"}],
                        },
                    }
                },
            }
        )

        snap = state.snapshot()
        self.assertEqual(snap["session_state"], "live")
        self.assertTrue(snap["session_paused"])
        self.assertEqual(snap["pause_reason"], "Q2 → Q3 BREAK")
        self.assertEqual(snap["pause_detail"], "Q3 WILL START AT 18:54")

        by_drv = {row["driver"]: row for row in snap["lines"]}
        self.assertEqual(by_drv["HAD"]["status"], "PIT")
        self.assertAlmostEqual(by_drv["HAD"]["progress"], 0.99, places=4)
        self.assertAlmostEqual(by_drv["VER"]["progress"], 0.985, places=4)
        self.assertEqual(by_drv["GAS"]["status"], "KO")
        self.assertEqual(by_drv["GAS"]["progress"], 0.0)

        # Q3 starts: green light clears pause and on-track car becomes track reference while P1 remains in PIT
        state.update("SessionData", {"Series": [{"QualifyingPart": 3}]})
        state.update("SessionStatus", {"Status": "Started"})
        state.update(
            "ExtrapolatedClock",
            {
                "Utc": "2026-12-05T14:54:00Z",
                "Remaining": "00:12:00",
                "Extrapolating": True,
            },
        )
        state.update(
            "RaceControlMessages",
            {
                "Messages": [
                    {
                        "Utc": "2026-12-05T14:54:00",
                        "Category": "Flag",
                        "Message": "GREEN LIGHT - PIT EXIT OPEN",
                    }
                ]
            },
        )
        state.update("TimingData", {"Lines": {"3": {"InPit": False, "PitOut": False}}})

        q3_snap = state.snapshot()
        self.assertEqual(q3_snap["session_state"], "live")
        self.assertFalse(q3_snap["session_paused"])
        self.assertIsNone(q3_snap["pause_reason"])

        q3_drv = {row["driver"]: row for row in q3_snap["lines"]}
        self.assertAlmostEqual(q3_drv["HAD"]["progress"], 0.99, places=4)
        self.assertEqual(q3_drv["VER"]["status"], "TRACK")
        self.assertEqual(q3_drv["VER"]["progress"], 0.0)
        self.assertEqual(q3_drv["GAS"]["progress"], 0.0)

    def test_red_flag_marks_session_paused(self):
        state = LiveTimingState()
        state.update_batch(
            {
                "SessionInfo": {
                    "Key": 11431,
                    "Type": "Qualifying",
                    "Name": "Qualifying",
                    "SessionStatus": "Suspended",
                    "Meeting": {"Name": "Abu Dhabi Grand Prix", "Location": "Yas Marina"},
                },
                "SessionStatus": {"Status": "Suspended"},
                "TrackStatus": {"Status": "5"},
                "DriverList": {"6": {"RacingNumber": "6", "Tla": "HAD", "TeamName": "Red Bull Racing"}},
                "TimingData": {"Lines": {"6": {"Position": "1", "InPit": True}}},
            }
        )

        snap = state.snapshot()
        self.assertEqual(snap["session_state"], "live")
        self.assertTrue(snap["session_paused"])
        self.assertEqual(snap["pause_reason"], "RED FLAG · SESSION SUSPENDED")


class TrackStatusAndYellowSectorTests(unittest.TestCase):
    def test_resolve_track_status_codes_text_and_incremental_payloads(self):
        # Numeric codes (str and int)
        self.assertEqual(resolve_track_status({"Status": "1"}), "GREEN")
        self.assertEqual(resolve_track_status({"Status": 2}), "YELLOW")
        self.assertEqual(resolve_track_status({"Status": "4"}), "SC")
        self.assertEqual(resolve_track_status({"Status": "5"}), "RED")
        self.assertEqual(resolve_track_status({"Status": 6}), "VSC")
        self.assertEqual(resolve_track_status({"Status": "7"}), "VSC ENDING")
        self.assertEqual(
            resolve_track_status({"Status": "2", "Message": "DoubleYellow"}),
            "DOUBLE YELLOW",
        )

        # SignalR text Messages without Status
        self.assertEqual(resolve_track_status({"Message": "AllClear"}, current="SC"), "GREEN")
        self.assertEqual(resolve_track_status({"Message": "Yellow"}), "YELLOW")
        self.assertEqual(resolve_track_status({"Message": "DoubleYellow"}), "DOUBLE YELLOW")
        self.assertEqual(resolve_track_status({"Message": "SCDeployed"}), "SC")
        self.assertEqual(resolve_track_status({"Message": "Red"}), "RED")
        self.assertEqual(resolve_track_status({"Message": "VSCDeployed"}), "VSC")
        self.assertEqual(resolve_track_status({"Message": "VSCEnding"}), "VSC ENDING")

        # Incremental payloads lacking Status & recognized Message must not reset to GREEN
        self.assertEqual(resolve_track_status({}, current="SC"), "SC")
        self.assertEqual(resolve_track_status({"_kf": True}, current="VSC"), "VSC")
        self.assertEqual(resolve_track_status({"Message": ""}, current="YELLOW"), "YELLOW")
        self.assertEqual(
            resolve_track_status({"Message": "UnrecognizedUpdate"}, current="RED"),
            "RED",
        )
        self.assertEqual(
            resolve_track_status({"Status": None, "Message": "Noise"}, current="VSC ENDING"),
            "VSC ENDING",
        )
        # Explicit unknown Status + Message keeps legacy fallback behavior
        self.assertEqual(
            resolve_track_status({"Status": "99", "Message": "CLEAR"}),
            "CLEAR",
        )

    def test_live_timing_state_preserves_track_status_across_incremental_updates(self):
        state = LiveTimingState()
        state.update("TrackStatus", {"Message": "VSCDeployed"})
        self.assertEqual(state.snapshot()["trackStatus"], "VSC")

        state.update("TrackStatus", {"_kf": True})
        self.assertEqual(state.snapshot()["trackStatus"], "VSC")

        state.update("TrackStatus", {"Message": "UnknownText"})
        self.assertEqual(state.snapshot()["trackStatus"], "VSC")

        state.update("TrackStatus", {"Message": "VSCEnding"})
        self.assertEqual(state.snapshot()["trackStatus"], "VSC ENDING")

        state.update("TrackStatus", {"Message": "AllClear"})
        self.assertEqual(state.snapshot()["trackStatus"], "GREEN")

    def test_session_data_status_series_updates_track_status_with_batch_precedence(self):
        # StatusSeries alone updates track_status and ignores unrecognized values
        state = LiveTimingState()
        state.update(
            "SessionData",
            {
                "StatusSeries": [
                    {"Utc": "2026-12-06T13:00:00Z", "SessionStatus": "Started"},
                    {"Utc": "2026-12-06T13:05:00Z", "TrackStatus": "Yellow"},
                    {"Utc": "2026-12-06T13:06:00Z", "TrackStatus": "SCDeployed"},
                    {"Utc": "2026-12-06T13:07:00Z", "TrackStatus": "UnrecognizedStatus"},
                ]
            },
        )
        self.assertEqual(state.snapshot()["trackStatus"], "SC")

        # Incremental numeric-keyed StatusSeries dict
        state.update(
            "SessionData",
            {
                "StatusSeries": {
                    "4": {"Utc": "2026-12-06T13:10:00Z", "TrackStatus": "VSCDeployed"},
                    "5": {"Utc": "2026-12-06T13:12:00Z", "TrackStatus": "VSCEnding"},
                }
            },
        )
        self.assertEqual(state.snapshot()["trackStatus"], "VSC ENDING")

        # In update_batch, TrackStatus runs after SessionData and overrides StatusSeries
        batch_state = LiveTimingState()
        batch_state.update_batch(
            {
                "SessionData": {
                    "StatusSeries": [
                        {"Utc": "2026-12-06T13:00:00Z", "TrackStatus": "SCDeployed"},
                    ]
                },
                "TrackStatus": {"Status": "1", "Message": "AllClear"},
            }
        )
        self.assertEqual(batch_state.snapshot()["trackStatus"], "GREEN")

        # Empty/incremental TrackStatus after SessionData keeps StatusSeries value
        batch_keep = LiveTimingState()
        batch_keep.update_batch(
            {
                "SessionData": {
                    "StatusSeries": [
                        {"Utc": "2026-12-06T13:00:00Z", "TrackStatus": "Red"},
                    ]
                },
                "TrackStatus": {"_kf": True},
            }
        )
        self.assertEqual(batch_keep.snapshot()["trackStatus"], "RED")

    def test_extract_active_yellow_sectors_extraction_and_clearing(self):
        # Newest-first messages: sector 14 single yellow, sector 15 double yellow, sector 9 cleared
        newest_first = [
            {"time": "2026-12-06T13:10:20Z", "msg": "CLEAR IN TRACK SECTOR 9"},
            {"time": "2026-12-06T13:10:15Z", "msg": "DOUBLE YELLOW IN TRACK SECTOR 15"},
            {"time": "2026-12-06T13:10:10Z", "msg": "YELLOW IN TRACK SECTOR 14"},
            {"time": "2026-12-06T13:10:05Z", "msg": "YELLOW IN TRACK SECTOR 9"},
        ]
        self.assertEqual(extract_active_yellow_sectors(newest_first), ([14], [15]))

        # Chronological (oldest-first) messages with ascending timestamps auto-detected
        chronological = list(reversed(newest_first))
        self.assertEqual(extract_active_yellow_sectors(chronological), ([14], [15]))

        # Upgrade from single yellow to double yellow in the same sector
        upgraded = [
            {"time": "2026-12-06T13:11:10Z", "msg": "DOUBLE YELLOW IN TRACK SECTOR 14"},
            {"time": "2026-12-06T13:11:00Z", "msg": "YELLOW IN TRACK SECTOR 14"},
        ]
        self.assertEqual(extract_active_yellow_sectors(upgraded), ([], [14]))

        # Downgrade from double yellow to single yellow in the same sector
        downgraded = [
            {"time": "2026-12-06T13:12:10Z", "msg": "YELLOW IN TRACK SECTOR 14"},
            {"time": "2026-12-06T13:12:00Z", "msg": "DOUBLE YELLOW IN TRACK SECTOR 14"},
        ]
        self.assertEqual(extract_active_yellow_sectors(downgraded), ([14], []))

        # TRACK CLEAR clears earlier sectors, while later sectors stay active
        after_track_clear = [
            {"time": "2026-12-06T13:15:30Z", "msg": "YELLOW IN TRACK SECTOR 3"},
            {"time": "2026-12-06T13:15:10Z", "msg": "TRACK CLEAR"},
            {"time": "2026-12-06T13:14:50Z", "msg": "DOUBLE YELLOW IN TRACK SECTOR 15"},
            {"time": "2026-12-06T13:14:40Z", "msg": "YELLOW IN TRACK SECTOR 14"},
        ]
        self.assertEqual(extract_active_yellow_sectors(after_track_clear), ([3], []))

        # GREEN LIGHT and CHEQUERED FLAG clear all prior yellow sectors
        green_cleared = [
            {"time": "2026-12-06T13:20:00Z", "msg": "GREEN LIGHT - PIT EXIT OPEN"},
            {"time": "2026-12-06T13:19:30Z", "msg": "DOUBLE YELLOW IN TRACK SECTOR 15"},
        ]
        self.assertEqual(extract_active_yellow_sectors(green_cleared), ([], []))

        chequered_cleared = [
            {"time": "2026-12-06T14:30:00Z", "msg": "CHEQUERED FLAG"},
            {"time": "2026-12-06T14:29:40Z", "msg": "YELLOW IN TRACK SECTOR 14"},
        ]
        self.assertEqual(extract_active_yellow_sectors(chequered_cleared), ([], []))

    def test_snapshot_and_empty_snapshot_yellow_sectors(self):
        empty = livetiming._empty_snapshot(livetiming.STATUS_NO_SESSION)
        self.assertEqual(empty["yellow_sectors"], [])
        self.assertEqual(empty["double_yellow_sectors"], [])

        state = LiveTimingState()
        state.update("SessionInfo", {"Name": "Race", "SessionStatus": "Started"})
        state.update("SessionStatus", {"Status": "Started"})
        state.update("TimingData", {"Lines": {"1": {"Position": "1"}}})
        state.update("TrackStatus", {"Status": "2", "Message": "Yellow"})
        state.update(
            "RaceControlMessages",
            {
                "Messages": [
                    {
                        "Utc": "2026-12-06T13:10:00Z",
                        "Category": "Flag",
                        "Message": "YELLOW IN TRACK SECTOR 9",
                    },
                    {
                        "Utc": "2026-12-06T13:10:05Z",
                        "Category": "Flag",
                        "Message": "YELLOW IN TRACK SECTOR 14",
                    },
                    {
                        "Utc": "2026-12-06T13:10:10Z",
                        "Category": "Flag",
                        "Message": "DOUBLE YELLOW IN TRACK SECTOR 15",
                    },
                    {
                        "Utc": "2026-12-06T13:10:15Z",
                        "Category": "Flag",
                        "Message": "CLEAR IN TRACK SECTOR 9",
                    },
                ]
            },
        )

        yellow_snap = state.snapshot()
        self.assertEqual(yellow_snap["trackStatus"], "YELLOW")
        self.assertEqual(yellow_snap["yellow_sectors"], [14])
        self.assertEqual(yellow_snap["double_yellow_sectors"], [15])

        # Once TrackStatus returns to GREEN/AllClear, yellow sectors must be empty
        state.update("TrackStatus", {"Status": "1", "Message": "AllClear"})
        green_snap = state.snapshot()
        self.assertEqual(green_snap["trackStatus"], "GREEN")
        self.assertEqual(green_snap["yellow_sectors"], [])
        self.assertEqual(green_snap["double_yellow_sectors"], [])

    def test_livetiming_snapshot_endpoint_returns_timing_data_and_no_store_header(self):
        original_live = livetiming._state.is_live
        livetiming._state.reset()
        livetiming._state.is_live = False
        try:
            with patch(
                "routers.livetiming._ensure_previous_session_hydrated_bg"
            ) as mock_hydrate:
                response = TestClient(main.app).get("/api/livetiming/snapshot")

            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                response.headers.get("cache-control"),
                "no-cache, no-store, must-revalidate",
            )
            payload = response.json()
            self.assertEqual(payload["type"], "TimingData")
            self.assertEqual(payload["status"], livetiming.STATUS_NO_SESSION)
            self.assertFalse(payload["is_live_session"])
            self.assertEqual(payload["session_state"], livetiming.STATUS_NO_SESSION)
            self.assertIn("lines", payload)
            self.assertIn("trackStatus", payload)
            self.assertIn("weather", payload)
            self.assertIn("messages", payload)
            self.assertIn("radio", payload)
            self.assertIn("clock", payload)
            self.assertIn("last_session", payload)
            mock_hydrate.assert_called_once()
        finally:
            livetiming._state.is_live = original_live


if __name__ == "__main__":
    unittest.main()
