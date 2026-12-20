"""Security regression and hardening tests for the F1 Analytics backend."""

from __future__ import annotations

import os
import tempfile
import time
import unittest
from typing import cast
from unittest.mock import patch

os.environ["SENTRY_DSN"] = ""
os.environ["API_KEY"] = "test-api-key"
os.environ.setdefault("ENVIRONMENT", "test")

from fastapi import HTTPException, Request  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from starlette.websockets import WebSocketDisconnect  # noqa: E402

import main  # noqa: E402
import routers.livetiming as livetiming  # noqa: E402
from config.cache import _normalize_cache_key, clear_cache_by_prefix  # noqa: E402
from config.limiter import get_real_client_ip  # noqa: E402
from services.canonical_circuits import get_canonical_circuit  # noqa: E402
from services.signalr_parsers import build_radio_entries  # noqa: E402
from services.standings_db import get_sqlite_conn  # noqa: E402
from utils.auth import require_api_key  # noqa: E402

RACE_DETAILS = {
    "race_info": {"name": "Test Grand Prix", "location": "Test City"},
    "status": "Completed",
    "results": [{"position": 1, "driver": "Test Driver"}],
    "fastest_lap": {"driver": "Test Driver", "time": "1:00.000"},
    "tyre_strategy": [{"driver": "Test Driver", "compound": "SOFT"}],
    "available_tabs": ["results"],
    "last_updated": "2026-03-08T15:00:00",
}

CHAMPIONSHIP = {
    "year": 2026,
    "teams": [
        {"id": "red_bull", "name": "Red Bull", "points": 100.0},
        {"id": "cadillac_f1_team", "name": "Cadillac F1 Team", "points": 0.0},
    ],
    "drivers": [
        {
            "id": "andrea_kimi_antonelli",
            "name": "Andrea Kimi Antonelli",
            "abbreviation": "ANT",
            "team": "Mercedes",
            "points": 50.0,
        },
        {
            "id": "sergio_pérez",
            "name": "Sergio Pérez",
            "abbreviation": "PER",
            "team": "Cadillac F1 Team",
            "points": 0.0,
        },
        {
            "id": "nico_hülkenberg",
            "name": "Nico Hülkenberg",
            "abbreviation": "HUL",
            "team": "Audi",
            "points": 18.0,
        },
    ],
    "session_results": [],
}


class SecurityHardeningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(main.app)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()

    def test_out_of_bounds_year_returns_422(self):
        for path in (
            "/api/races/2099",
            "/api/races/1950",
            "/api/dashboard/2099",
            "/api/championship/2099",
            "/api/standings/2099",
            "/api/standings/drivers/2099",
            "/api/standings/constructors/2099",
            "/api/race/2099/1",
            "/api/telemetry/2099/1",
            "/api/telemetry-drivers/2099/1",
            "/api/driver/2099/kimi_antonelli",
            "/api/team/2099/red_bull",
        ):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 422)

    def test_out_of_bounds_round_and_lap_return_422(self):
        self.assertEqual(self.client.get("/api/race/2026/0").status_code, 422)
        self.assertEqual(self.client.get("/api/race/2026/26").status_code, 422)
        self.assertEqual(
            self.client.get("/api/telemetry/2026/99").status_code, 422
        )
        self.assertEqual(
            self.client.get(
                "/api/telemetry/2026/1?drivers=VER,NOR&lap=101"
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.get(
                "/api/telemetry/2026/1?drivers=VER,NOR&lap=0"
            ).status_code,
            422,
        )

    def test_invalid_driver_and_profile_slugs_return_422(self):
        self.assertEqual(
            self.client.get(
                "/api/telemetry/2026/1?drivers=INVALID_CODE"
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.get(
                "/api/driver/2026/bad$slug!"
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.get(
                "/api/team/2026/bad$slug!"
            ).status_code,
            422,
        )

    def test_valid_driver_and_team_slugs_succeed(self):
        with patch(
            "routers.championship.get_advanced_cache",
            return_value=CHAMPIONSHIP,
        ):
            driver_slug = self.client.get("/api/driver/2026/kimi_antonelli")
            driver_code = self.client.get("/api/driver/2026/ANT")
            perez_accent = self.client.get("/api/driver/2026/sergio_pérez")
            perez_ascii = self.client.get("/api/driver/2026/sergio_perez")
            hulk_ascii = self.client.get("/api/driver/2026/nico_hulkenberg")
            team_slug = self.client.get("/api/team/2026/red_bull")
            team_alias = self.client.get("/api/team/2026/red_bull_racing")

        self.assertEqual(driver_slug.status_code, 200)
        self.assertEqual(driver_slug.json()["name"], "Andrea Kimi Antonelli")
        self.assertEqual(driver_code.status_code, 200)
        self.assertEqual(driver_code.json()["abbreviation"], "ANT")
        self.assertEqual(perez_accent.status_code, 200)
        self.assertEqual(perez_accent.json()["name"], "Sergio Pérez")
        self.assertEqual(perez_ascii.status_code, 200)
        self.assertEqual(perez_ascii.json()["name"], "Sergio Pérez")
        self.assertEqual(hulk_ascii.status_code, 200)
        self.assertEqual(hulk_ascii.json()["name"], "Nico Hülkenberg")
        self.assertEqual(team_slug.status_code, 200)
        self.assertEqual(team_slug.json()["name"], "Red Bull")
        self.assertEqual(team_alias.status_code, 200)
        self.assertEqual(team_alias.json()["name"], "Red Bull")

    def test_race_details_refresh_requires_valid_api_key(self):
        with patch(
            "routers.race_details.get_advanced_cache_with_meta",
            return_value={"data": RACE_DETAILS, "mtime": time.time()},
        ), patch("routers.race_details._run_background_revalidation"):
            public_resp = self.client.get("/api/race/2026/1")
            self.assertEqual(public_resp.status_code, 200)
            self.assertEqual(public_resp.json()["_cache_state"], "fresh")

            no_key_resp = self.client.get("/api/race/2026/1?refresh=true")
            self.assertEqual(no_key_resp.status_code, 401)
            self.assertEqual(no_key_resp.json(), {"error": "Missing API Key"})

            wrong_key_resp = self.client.get(
                "/api/race/2026/1?refresh=true",
                headers={"X-API-Key": "wrong-key"},
            )
            self.assertEqual(wrong_key_resp.status_code, 401)

            with self.assertRaises(HTTPException) as unicode_exc:
                require_api_key("kunci-ñ-é-🔑")
            self.assertEqual(unicode_exc.exception.status_code, 401)

            with patch.dict(
                os.environ, {"API_KEY": "your_admin_api_key_here"}, clear=False
            ):
                placeholder_resp = self.client.get(
                    "/api/race/2026/1?refresh=true",
                    headers={"X-API-Key": "your_admin_api_key_here"},
                )
                self.assertEqual(placeholder_resp.status_code, 503)

            with patch.dict(
                os.environ,
                {"API_KEY": "replace_with_random_32_byte_hex_secret"},
                clear=False,
            ):
                env_example_resp = self.client.get(
                    "/api/race/2026/1?refresh=true",
                    headers={"X-API-Key": "replace_with_random_32_byte_hex_secret"},
                )
                self.assertEqual(env_example_resp.status_code, 503)

            with patch.dict(os.environ, {"API_KEY": "short"}, clear=False):
                short_resp = self.client.get(
                    "/api/race/2026/1?refresh=true",
                    headers={"X-API-Key": "short"},
                )
                self.assertEqual(short_resp.status_code, 503)

            valid_key_resp = self.client.get(
                "/api/race/2026/1?refresh=true",
                headers={"X-API-Key": "test-api-key"},
            )
            self.assertEqual(valid_key_resp.status_code, 200)
            self.assertEqual(
                valid_key_resp.json()["_cache_state"], "revalidating"
            )

    def test_security_headers_and_csp_directives_present(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers.get("x-content-type-options"), "nosniff"
        )
        self.assertEqual(response.headers.get("x-frame-options"), "DENY")
        self.assertEqual(
            response.headers.get("referrer-policy"),
            "strict-origin-when-cross-origin",
        )
        self.assertEqual(
            response.headers.get("permissions-policy"),
            "geolocation=(), microphone=(), camera=()",
        )
        self.assertEqual(
            response.headers.get("cross-origin-opener-policy"),
            "same-origin",
        )
        csp = response.headers.get("content-security-policy", "")
        self.assertIn("script-src 'self';", csp)
        self.assertIn("object-src 'none';", csp)
        self.assertIn(
            "media-src 'self' https://livetiming.formula1.com data: blob:;",
            csp,
        )
        self.assertIn(
            "connect-src 'self' https://adnaiz.xyz https://adnaizf1-api.micromanager9.workers.dev wss://adnaizf1-api.micromanager9.workers.dev https://api.openf1.org https://livetiming.formula1.com",
            csp,
        )
        self.assertNotIn(" ws: ", csp)
        self.assertNotIn(" wss: ", csp)
        self.assertIn(
            "img-src 'self' data: blob: https://server.arcgisonline.com;", csp
        )
        self.assertIn("style-src 'self' 'unsafe-inline';", csp)
        self.assertIn("font-src 'self' data:;", csp)

    def test_rate_limiter_extracts_real_ip_and_forwarded_for(self):
        class DummyClient:
            def __init__(self, host: str = "127.0.0.1"):
                self.host = host

        class DummyRequest:
            def __init__(self, headers: dict[str, str], host: str = "127.0.0.1"):
                self.headers = headers
                self.client = DummyClient(host)

        def make_req(headers: dict[str, str], host: str = "127.0.0.1") -> Request:
            return cast(Request, DummyRequest(headers, host))

        self.assertEqual(
            get_real_client_ip(make_req({"X-Real-IP": "203.0.113.10"})),
            "203.0.113.10",
        )
        self.assertEqual(
            get_real_client_ip(
                make_req(
                    {"X-Forwarded-For": "198.51.100.7, 10.0.0.1"}
                )
            ),
            "198.51.100.7",
        )
        self.assertEqual(
            get_real_client_ip(make_req({})),
            "127.0.0.1",
        )
        with patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=False):
            self.assertEqual(
                get_real_client_ip(
                    make_req({"X-Forwarded-For": "1.2.3.4"}, host="203.0.113.99")
                ),
                "203.0.113.99",
            )
        # Untrusted external peer cannot spoof X-Forwarded-For even in development
        self.assertEqual(
            get_real_client_ip(
                make_req({"X-Forwarded-For": "1.2.3.4"}, host="203.0.113.99")
            ),
            "203.0.113.99",
        )
        # Malformed X-Real-IP / X-Forwarded-For strings fall back safely to peer
        self.assertEqual(
            get_real_client_ip(
                make_req({"X-Real-IP": "spoofed-bucket\n", "X-Forwarded-For": "not-an-ip"})
            ),
            "127.0.0.1",
        )
        # CIDR TRUSTED_PROXIES matches Docker bridge proxy and picks rightmost untrusted hop
        with patch.dict(
            os.environ,
            {
                "ENVIRONMENT": "production",
                "TRUSTED_PROXIES": "127.0.0.1,172.16.0.0/12,10.0.0.0/8",
            },
            clear=False,
        ):
            self.assertEqual(
                get_real_client_ip(
                    make_req(
                        {"X-Forwarded-For": "1.1.1.1, 198.51.100.42, 172.18.0.4"},
                        host="172.18.0.4",
                    )
                ),
                "198.51.100.42",
            )
            self.assertEqual(
                get_real_client_ip(
                    make_req({"X-Real-IP": "1.1.1.1"}, host="203.0.113.55")
                ),
                "203.0.113.55",
            )

    def test_websocket_connection_limit_and_origin_validation(self):
        # 1. Rejects when MAX_WS_CLIENTS is reached with 1013 Try Again Later
        sentinel_clients = {object() for _ in range(livetiming.MAX_WS_CLIENTS)}
        with patch.object(
            livetiming, "_connected_clients", set(sentinel_clients)
        ):
            with self.assertRaises(WebSocketDisconnect) as ctx:
                with self.client.websocket_connect("/ws/livetiming") as ws:
                    ws.receive_json()
            self.assertEqual(ctx.exception.code, 1013)

        # 2. Rejects untrusted Origin with 1008
        with self.assertRaises(WebSocketDisconnect) as ctx:
            with self.client.websocket_connect(
                "/ws/livetiming",
                headers={"Origin": "https://evil.example.com"},
            ) as ws:
                ws.receive_json()
        self.assertEqual(ctx.exception.code, 1008)

        # 3. Allows localhost:5173 Origin
        with patch("routers.livetiming._check_live_session", return_value=False):
            with self.client.websocket_connect(
                "/ws/livetiming",
                headers={"Origin": "http://localhost:5173"},
            ) as ws:
                payload = ws.receive_json()
        self.assertEqual(payload["status"], "no_session")

    def test_websocket_per_ip_limit_and_disconnect_cleanup(self):
        with (
            patch("routers.livetiming._is_test_environment", return_value=False),
            patch("routers.livetiming._check_live_session", return_value=False),
            patch("routers.livetiming._ensure_previous_session_hydrated_bg"),
            patch("routers.livetiming._ws_client_ip", return_value="198.51.100.88"),
        ):
            with patch.dict(
                livetiming._client_ip_counts,
                {"198.51.100.88": livetiming.MAX_WS_PER_IP},
                clear=False,
            ):
                with self.assertRaises(WebSocketDisconnect) as ctx:
                    with self.client.websocket_connect("/ws/livetiming") as ws:
                        ws.receive_json()
                self.assertEqual(ctx.exception.code, 1013)

            livetiming._client_ip_counts.pop("198.51.100.88", None)
            with self.client.websocket_connect("/ws/livetiming") as ws:
                payload = ws.receive_json()
                self.assertEqual(payload["status"], "no_session")
                self.assertEqual(
                    livetiming._client_ip_counts.get("198.51.100.88"), 1
                )
            self.assertNotIn("198.51.100.88", livetiming._client_ip_counts)

    def test_path_traversal_and_storage_injection_rejected(self):
        self.assertEqual(_normalize_cache_key("../../secret.json"), "secret.json")
        for bad_key in ("", "..", "../..", "....", "/"):
            with self.subTest(bad_key=bad_key):
                with self.assertRaises(ValueError):
                    _normalize_cache_key(bad_key)

        with tempfile.TemporaryDirectory() as tmpdir, patch(
            "config.cache._CACHE_DIR", tmpdir
        ):
            keep_file = os.path.join(tmpdir, "dashboard_cache_2026.json")
            with open(keep_file, "w", encoding="utf-8") as fh:
                fh.write('{"ok": true}')
            removed = clear_cache_by_prefix(["..", "/", "\\", "..."])
            self.assertEqual(removed, 0)
            self.assertTrue(os.path.exists(keep_file))

        self.assertIsNone(get_canonical_circuit("../../etc/passwd"))

        with patch.dict(
            os.environ, {"DATABASE_URL": "file:../../outside.db"}, clear=False
        ):
            self.assertIsNone(get_sqlite_conn())
        with patch.dict(
            os.environ,
            {"DATABASE_URL": "C:/Windows/System32/drivers/etc/hosts"},
            clear=False,
        ):
            self.assertIsNone(get_sqlite_conn())

    def test_signalr_radio_url_origin_allowlist(self):
        session_info = {
            "Path": "2026/2026-03-08_Australian_Grand_Prix/2026-03-08_Race/",
            "Key": 9001,
            "Meeting": {"Key": 1200},
        }
        captures = [
            {"Utc": "2026-03-08T05:10:00Z", "RacingNumber": "1", "Path": "TeamRadio/VER_01.mp3"},
            {
                "Utc": "2026-03-08T05:11:00Z",
                "RacingNumber": "4",
                "Path": "https://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3",
            },
            {
                "Utc": "2026-03-08T05:12:00Z",
                "RacingNumber": "16",
                "Path": "http://livetiming.formula1.com/static/2026/Race/TeamRadio/LEC_01.mp3",
            },
            {
                "Utc": "2026-03-08T05:13:00Z",
                "RacingNumber": "44",
                "Path": "https://evil.example.com/static/2026/Race/TeamRadio/HAM_01.mp3",
            },
            {
                "Utc": "2026-03-08T05:14:00Z",
                "RacingNumber": "63",
                "Path": "../../etc/passwd",
            },
        ]
        _, _, _, radio = build_radio_entries(captures, session_info)
        self.assertEqual(len(radio), 2)
        self.assertEqual(
            radio[0]["recording_url"],
            "https://livetiming.formula1.com/static/2026/2026-03-08_Australian_Grand_Prix/2026-03-08_Race/TeamRadio/VER_01.mp3",
        )
        self.assertEqual(
            radio[1]["recording_url"],
            "https://livetiming.formula1.com/static/2026/Race/TeamRadio/NOR_01.mp3",
        )

    def test_production_redaction_and_error_envelope_no_store_headers(self):
        with (
            patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=False),
            patch.object(main, "_is_production", True),
        ):
            health_resp = self.client.get("/health")
            self.assertEqual(health_resp.status_code, 200)
            self.assertNotIn("url", health_resp.json().get("cache", {}))

            root_resp = self.client.get("/")
            self.assertEqual(root_resp.status_code, 200)
            self.assertNotIn("docs", root_resp.json())
            self.assertNotIn("frontend", root_resp.json())

        with patch(
            "routers.championship.load_championship_standings",
            return_value={"error": "Upstream outage"},
        ):
            champ_err = self.client.get("/api/championship/2026")
            self.assertEqual(champ_err.status_code, 200)
            self.assertIn(
                "no-store", champ_err.headers.get("cache-control", "").lower()
            )

        with (
            patch("routers.dashboard.get_advanced_cache", return_value=None),
            patch("config.cache.get_advanced_cache", return_value=None),
            patch("routers.dashboard._read_cache", return_value=None),
            patch(
                "routers.dashboard.compute_fastf1_dashboard",
                return_value={"error": "Upstream outage"},
            ),
        ):
            dash_err = self.client.get("/api/dashboard/2026")
            self.assertEqual(dash_err.status_code, 200)
            self.assertIn(
                "no-store", dash_err.headers.get("cache-control", "").lower()
            )

    def test_ws_origin_strict_parsing_blocks_spoofs(self):
        from types import SimpleNamespace

        for bad_origin in (
            "http://localhost:5173.evil.com",
            "http://localhost:5173@evil.com",
            "http://localhost.evil.com:5173",
            "javascript://localhost:5173",
            "http://localhost:5173/path",
        ):
            ws = SimpleNamespace(headers={"origin": bad_origin})
            self.assertFalse(
                livetiming._is_allowed_ws_origin(cast(livetiming.WebSocket, ws)),
                f"Expected origin {bad_origin!r} to be rejected",
            )

        for good_origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            ws = SimpleNamespace(headers={"origin": good_origin})
            self.assertTrue(
                livetiming._is_allowed_ws_origin(cast(livetiming.WebSocket, ws)),
                f"Expected origin {good_origin!r} to be allowed in non-prod",
            )

    def test_ws_inbound_rate_limit_closes_excessive_frames(self):
        with (
            patch("routers.livetiming._check_live_session", return_value=False),
            patch("routers.livetiming._ensure_previous_session_hydrated_bg"),
        ):
            with self.client.websocket_connect(
                "/ws/livetiming", headers={"origin": "http://localhost:5173"}
            ) as ws:
                # Consume initial snapshot before testing inbound rate guard
                _ = ws.receive_json()
                with self.assertRaises(WebSocketDisconnect) as ctx:
                    for _ in range(35):
                        ws.send_text("ping")
                        time.sleep(0.002)
                    # Trigger receive on server-initiated close frame
                    ws.receive_text()
                self.assertEqual(ctx.exception.code, 1008)

    def test_team_radio_recording_url_allowlist_sanitizes_untrusted_links(self):
        import routers.team_radio as team_radio

        sanitized = team_radio._sanitize_radio_items(
            [
                {
                    "driver_number": 1,
                    "recording_url": "https://livetiming.formula1.com/static/radio.mp3",
                },
                {
                    "driver_number": 4,
                    "recording_url": "https://api.openf1.org/static/clip.mp3",
                },
                {
                    "driver_number": 16,
                    "recording_url": "javascript:alert(1)",
                },
                {
                    "driver_number": 44,
                    "recording_url": "http://livetiming.formula1.com/insecure.mp3",
                },
                {
                    "driver_number": 63,
                    "recording_url": "https://user:pass@livetiming.formula1.com/a.mp3",
                },
                {
                    "driver_number": 55,
                    "recording_url": "https://evil.example/a.mp3",
                },
            ]
        )
        self.assertEqual(len(sanitized), 6)
        self.assertEqual(
            sanitized[0]["recording_url"],
            "https://livetiming.formula1.com/static/radio.mp3",
        )
        self.assertEqual(
            sanitized[1]["recording_url"],
            "https://api.openf1.org/static/clip.mp3",
        )
        for idx in (2, 3, 4, 5):
            self.assertEqual(sanitized[idx]["recording_url"], "")

    def test_nginx_ws_headers_and_docker_compose_hardening(self):
        from pathlib import Path

        project_root = Path(__file__).resolve().parents[2]
        nginx_text = (project_root / "frontend" / "nginx.conf").read_text(
            encoding="utf-8"
        )
        ws_section = nginx_text.split("location /ws/", 1)[1].split("location ^~ /assets/", 1)[0]
        for expected in (
            "proxy_hide_header X-Powered-By;",
            "proxy_hide_header Server;",
            "X-Content-Type-Options",
            "X-Frame-Options",
            "Referrer-Policy",
            "Permissions-Policy",
            "Cross-Origin-Opener-Policy",
            "Content-Security-Policy",
        ):
            self.assertIn(expected, ws_section)

        for nginx_rule in (
            "set_real_ip_from 127.0.0.1;",
            "real_ip_header X-Forwarded-For;",
            "real_ip_recursive on;",
            "limit_req_zone $binary_remote_addr zone=f1_api_limit:10m",
            "limit_req_status 429;",
            "location ~ /\\.(?!well-known(?:/|$))",
            "wss://adnaizf1-api.micromanager9.workers.dev",
        ):
            self.assertIn(nginx_rule, nginx_text)
        self.assertNotIn(" ws: wss: ", nginx_text)

        compose_text = (project_root / "docker-compose.yml").read_text(encoding="utf-8")
        self.assertEqual(compose_text.count("cap_drop:"), 3)
        self.assertGreaterEqual(compose_text.count("pids_limit:"), 3)
        self.assertIn("${FRONTEND_BIND_HOST:-127.0.0.1}:5173:80", compose_text)
        self.assertIn("CORS_ORIGINS=${CORS_ORIGINS:-https://adnaiz.xyz}", compose_text)
        self.assertIn("ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-https://adnaiz.xyz}", compose_text)

    def test_observability_log_and_sentry_scrubber(self):
        from config.observability import _scrub_sentry_event, redact_sensitive_text

        raw_log = (
            "GET /api/race/2026/1?api_key=supersecret&refresh=true "
            "X-API-Key: my-admin-key Authorization: Bearer eyJhbGciOi "
            "redis://:redispass@redis:6379/0"
        )
        scrubbed = redact_sensitive_text(raw_log)
        for secret in ("supersecret", "my-admin-key", "eyJhbGciOi", "redispass"):
            self.assertNotIn(secret, scrubbed)
        self.assertIn("refresh=true", scrubbed)

        event = {
            "request": {
                "url": "https://adnaiz.xyz/api/test?token=abc123",
                "query_string": "token=abc123&year=2026",
                "headers": {
                    "X-API-Key": "secret-key",
                    "Authorization": "Bearer secret-jwt",
                    "Accept": "application/json",
                },
            }
        }
        cleaned = _scrub_sentry_event(event, {})
        self.assertEqual(cleaned["request"]["headers"]["X-API-Key"], "[REDACTED]")
        self.assertEqual(cleaned["request"]["headers"]["Authorization"], "[REDACTED]")
        self.assertEqual(cleaned["request"]["headers"]["Accept"], "application/json")
        self.assertNotIn("abc123", cleaned["request"]["url"])
        self.assertNotIn("abc123", cleaned["request"]["query_string"])

    def test_audit_vuln_regressions(self):
        import asyncio
        from pathlib import Path
        import httpx
        from config import cache as cache_mod
        from routers import system as system_router
        from routers import telemetry as telemetry_router
        from services import openf1_service, scraper, telemetry_service

        # 1. Nginx limits ?refresh=true cache bypass strictly to /api/race/{year}/{round}
        project_root = Path(__file__).resolve().parents[2]
        nginx_text = (project_root / "frontend" / "nginx.conf").read_text(encoding="utf-8")
        self.assertIn("location ~ ^/api/race/[0-9]+/[0-9]+$", nginx_text)
        api_generic = nginx_text.split("location /api/ {", 1)[1].split("location /ws/", 1)[0]
        self.assertIn("set $skip_cache 0;", api_generic)
        self.assertNotIn("set $skip_cache $authenticated_refresh;", api_generic)

        # 2. Telemetry cap = 5, telemetry_v3_ purged by clear_cache, and disk LRU cap works
        self.assertEqual(telemetry_router.MAX_TELEMETRY_DRIVERS, 5)
        self.assertEqual(livetiming.MAX_WS_PER_IP, 5)
        with (
            tempfile.TemporaryDirectory() as tmpdir,
            patch.object(cache_mod, "_CACHE_DIR", tmpdir),
            patch.object(cache_mod, "_MAX_TELEMETRY_DISK_FILES", 2),
            patch.object(cache_mod, "_get_redis", return_value=None),
        ):
            for idx in range(4):
                cache_mod._write_cache_sync(
                    f"telemetry_v3_2026_1_VER_NOR_lap{idx + 1}.json",
                    {"telemetry": [idx]},
                )
            remaining = [f for f in os.listdir(tmpdir) if f.startswith("telemetry_v3_")]
            self.assertLessEqual(len(remaining), 2)

            cleared = asyncio.run(system_router._clear_cache_impl(2026, include_telemetry=True))
            self.assertIn("Cleared telemetry", " ".join(cleared["messages"]))
            self.assertEqual(
                [f for f in os.listdir(tmpdir) if f.startswith("telemetry_v3_")], []
            )

        # 3. Atomic _write_fastf1_gap writes valid JSON without leaving temp files
        with tempfile.TemporaryDirectory() as tmpdir, patch.object(
            telemetry_service, "_FASTF1_GAP_DIR", tmpdir
        ):
            telemetry_service._write_fastf1_gap(2026, 2, {"VER": "Finished"})
            marker = telemetry_service._read_fastf1_gap(2026, 2)
            self.assertIsNotNone(marker)
            self.assertEqual(marker["statuses"]["VER"], "Finished")
            self.assertEqual([f for f in os.listdir(tmpdir) if f.endswith(".tmp")], [])

        # 4. Redirect allowlists reject untrusted hosts / non-HTTPS targets
        bad_openf1 = httpx.Response(
            302,
            headers={"location": "http://169.254.169.254/latest/meta-data/"},
            request=httpx.Request("GET", "https://api.openf1.org/v1/sessions"),
        )
        with self.assertRaises(httpx.UnsupportedProtocol):
            openf1_service._validate_openf1_redirect(bad_openf1)

        bad_scraper = httpx.Response(
            302,
            headers={"location": "http://redis:6379/"},
            request=httpx.Request("GET", "https://www.formula1.com/en/results/2026/team"),
        )
        with self.assertRaises(httpx.UnsupportedProtocol):
            asyncio.run(scraper._validate_scraper_redirect(bad_scraper))

        # 5. HTTPException handler preserves standard Allow header on 405 alongside security headers
        resp_405 = self.client.get("/api/clear_cache/2026")
        self.assertEqual(resp_405.status_code, 405)
        self.assertIn("allow", {k.lower() for k in resp_405.headers.keys()})
        self.assertEqual(resp_405.headers.get("cross-origin-opener-policy"), "same-origin")

        # 6. OpenF1 whole-word circuit matching prevents "Spain" -> "Spa" and Sprint index bugs
        self.assertNotIn("spa", openf1_service._circuit_needles("Spain"))
        self.assertNotIn("spa", openf1_service._circuit_needles("Spanish Grand Prix"))
        self.assertIn("spa francorchamps", openf1_service._circuit_needles("Spa"))
        fake_sprints = [
            {"session_name": "Sprint", "session_key": 101, "location": "Shanghai", "circuit_short_name": "Shanghai", "date_start": "2026-03-14T03:00:00Z"},
            {"session_name": "Sprint", "session_key": 102, "location": "Miami", "circuit_short_name": "Miami", "date_start": "2026-05-02T16:00:00Z"},
        ]
        with patch.object(openf1_service, "get_sessions", return_value=fake_sprints):
            self.assertIsNone(openf1_service.session_key_for(2026, 2, "S", circuit="UnknownCircuit"))
            self.assertIsNone(openf1_service.session_key_for(2026, 2, "S", circuit=None))
            self.assertEqual(openf1_service.session_key_for(2026, 4, "S", circuit="Miami Gardens"), 102)

        # 7. X-Forwarded-For takes precedence over spoofed X-Real-IP, and X-Edge-Proxy-Secret authenticates X-Client-IP
        from config.limiter import resolve_client_ip
        with patch.dict(
            os.environ,
            {"ENVIRONMENT": "production", "TRUSTED_PROXIES": "127.0.0.1,10.0.0.0/8", "EDGE_PROXY_SECRET": "edge-secret-test"},
            clear=False,
        ):
            self.assertEqual(
                resolve_client_ip("10.0.0.5", {"X-Real-IP": "1.1.1.1", "X-Forwarded-For": "198.51.100.7, 10.0.0.2"}),
                "198.51.100.7",
            )
            self.assertEqual(
                resolve_client_ip("10.0.0.5", {"X-Edge-Proxy-Secret": "edge-secret-test", "X-Client-IP": "203.0.113.42", "X-Forwarded-For": "198.51.100.7"}),
                "203.0.113.42",
            )

        # 8. HEAD /health succeeds and empty /api/livetiming/previous is not cached
        head_resp = self.client.head("/health")
        self.assertEqual(head_resp.status_code, 200)
        with patch.object(livetiming._state, "last_session_snapshot", return_value=None):
            prev_resp = self.client.get("/api/livetiming/previous")
            self.assertEqual(prev_resp.status_code, 200)
            self.assertEqual(prev_resp.headers.get("cache-control"), "no-cache, no-store, must-revalidate")

    def test_optional_edge_proxy_secret_origin_guard(self):
        with patch.dict(
            os.environ,
            {
                "REQUIRE_EDGE_PROXY_SECRET": "true",
                "EDGE_PROXY_SECRET": "test-edge-secret",
            },
            clear=False,
        ):
            health_resp = self.client.get("/health")
            self.assertEqual(health_resp.status_code, 200)

            blocked_resp = self.client.get("/api/races/2026")
            self.assertEqual(blocked_resp.status_code, 403)
            self.assertEqual(
                blocked_resp.json().get("error"),
                "Direct origin access forbidden.",
            )

            wrong_resp = self.client.get(
                "/api/races/2026",
                headers={"X-Edge-Proxy-Secret": "wrong-secret"},
            )
            self.assertEqual(wrong_resp.status_code, 403)

            with patch.object(livetiming._state, "last_session_snapshot", return_value=None):
                allowed_resp = self.client.get(
                    "/api/livetiming/previous",
                    headers={"X-Edge-Proxy-Secret": "test-edge-secret"},
                )
            self.assertEqual(allowed_resp.status_code, 200)


if __name__ == "__main__":
    unittest.main()
