"""Chaos / edge-case probe harness for the F1 backend.

Runs the FastAPI app through TestClient against deliberately hostile
parameters and reports anything that is NOT a graceful JSON result.
Guarded under `if __name__ == "__main__":` so test runners never trigger
sweeps or `sys.exit()` at import time.
"""

from __future__ import annotations

import json
import os
import sys
import traceback
from typing import Iterable


def main() -> int:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    os.environ.setdefault("ENVIRONMENT", "test")
    os.environ.setdefault("SENTRY_DSN", "")
    os.environ.setdefault("REDIS_URL", "")
    os.environ.setdefault("API_KEY", "probe-local-test-api-key-12345")

    from fastapi.testclient import TestClient
    import main as app_module

    failures: list[tuple[str, str]] = []
    notes: list[str] = []

    with TestClient(app_module.app, raise_server_exceptions=False) as client:

        def probe(
            label: str,
            url: str,
            allowed_statuses: Iterable[int] = (200,),
        ) -> None:
            """Hit *url* and flag 5xx / non-JSON / unexpected status codes."""
            allowed = set(allowed_statuses)
            try:
                r = client.get(url, follow_redirects=True)
            except Exception as e:  # noqa: BLE001
                failures.append((label, f"EXCEPTION {type(e).__name__}: {e}"))
                return
            if r.status_code >= 500:
                failures.append((label, f"HTTP {r.status_code} body={r.text[:400]}"))
                return
            if r.status_code == 429:
                notes.append(f"{label}: 429 rate-limited (skipped, not a defect)")
                return
            try:
                body = r.json()
            except Exception:
                failures.append(
                    (label, f"HTTP {r.status_code} non-JSON body={r.text[:200]}")
                )
                return
            body_txt = json.dumps(body)[:300]
            notes.append(f"{label}: HTTP {r.status_code} -> {body_txt}")
            if isinstance(body, dict) and "error" in body:
                notes.append(
                    f"    ^ ERROR ENVELOPE (status {r.status_code}): {body.get('error')}"
                )
            if r.status_code not in allowed:
                failures.append(
                    (label, f"unexpected HTTP {r.status_code} body={body_txt}")
                )

        print("=" * 78)
        print("PHASE 1 - BACKEND CHAOS PROBE")
        print("=" * 78)

        for year in (2026, 2025, 2024):
            probe(f"GET /api/dashboard/{year}", f"/api/dashboard/{year}", (200,))
        for year in (1900, 3000, 9999, 0, -1):
            probe(f"GET /api/dashboard/{year}", f"/api/dashboard/{year}", (422,))

        for year in (2026, 2025, 2024):
            probe(f"GET /api/championship/{year}", f"/api/championship/{year}", (200,))
        for year in (1900, 3000, 9999, 0, -1):
            probe(f"GET /api/championship/{year}", f"/api/championship/{year}", (422,))

        for year in (2026, 2025, 2024):
            probe(f"GET /api/races/{year}", f"/api/races/{year}", (200,))
        for year in (1900, 9999):
            probe(f"GET /api/races/{year}", f"/api/races/{year}", (422,))

        for year, rnd in [(2025, 1), (2025, 24), (2025, 25), (2026, 1)]:
            probe(f"GET /api/race/{year}/{rnd}", f"/api/race/{year}/{rnd}", (200,))
        for year, rnd in [(2025, 0), (2025, -1), (2025, 9999), (2026, 30), (1900, 1), (9999, 1)]:
            probe(f"GET /api/race/{year}/{rnd}", f"/api/race/{year}/{rnd}", (422,))

        for year, did, codes in [
            (2025, "max_verstappen", (200,)),
            (2025, "VER", (200,)),
            (2025, "nobody", (200, 404)),
            (2025, "", (404, 422)),
            (2025, "ZZZ", (200, 404)),
            (2026, "max_verstappen", (200,)),
            (1900, "max_verstappen", (422,)),
            (9999, "max_verstappen", (422,)),
        ]:
            probe(f"GET /api/driver/{year}/{did}", f"/api/driver/{year}/{did}", codes)

        for year, tid, codes in [
            (2025, "red_bull_racing", (200,)),
            (2025, "nobody", (200, 404)),
            (2025, "", (404, 422)),
            (2026, "red_bull_racing", (200,)),
            (1900, "red_bull_racing", (422,)),
        ]:
            probe(f"GET /api/team/{year}/{tid}", f"/api/team/{year}/{tid}", codes)

        for year, rnd, drivers, codes in [
            (2025, 1, "VER,NOR", (200,)),
            (2025, 1, "", (200,)),
            (2025, 1, ",", (200,)),
            (2025, 1, "ZZZ,QQQ", (200,)),
            (2025, 9999, "VER", (422,)),
            (2026, 1, "VER,NOR", (200,)),
            (1900, 1, "VER", (422,)),
        ]:
            probe(
                f"GET /api/telemetry/{year}/{rnd}?drivers={drivers}",
                f"/api/telemetry/{year}/{rnd}?drivers={drivers}",
                codes,
            )

        probe("GET /api/telemetry-drivers/2025/9999", "/api/telemetry-drivers/2025/9999", (422,))
        probe("GET /api/telemetry-drivers/2025/1", "/api/telemetry-drivers/2025/1", (200,))
        probe("GET /api/telemetry-drivers/2026/1", "/api/telemetry-drivers/2026/1", (200,))

        probe("GET /health", "/health", (200,))
        probe("GET /api/clear_cache/1900", "/api/clear_cache/1900", (401, 422))
        # `/api/team_radio` is mounted in main.py (routers/team_radio.py).
        probe("GET /api/team_radio", "/api/team_radio", (200,))
        probe("GET /api/team_radio?driver_number=1", "/api/team_radio?driver_number=1", (200,))
        probe("GET /api/team_radio?session_key=previous", "/api/team_radio?session_key=previous", (200,))
        probe("GET /api/team_radio?session_key=bogus", "/api/team_radio?session_key=bogus", (422,))
        probe("GET /nonexistent", "/nonexistent", (404,))

        print("\n--- NOTES ------------------------------------------------------------")
        for n in notes:
            print(n)

        print("\n--- FAILURES --------------------------------------------------------")
        if not failures:
            print("NONE")
        else:
            for label, detail in failures:
                print(f"[FAIL] {label}\n       {detail}")

        print("\n--- WEBSOCKET ------------------------------------------------------")
        try:
            with client.websocket_connect("/ws/livetiming") as ws:
                first = ws.receive_text()
                print("first frame:", first[:300])
                ws.send_text("ping")
        except Exception as e:  # noqa: BLE001
            print("WEBSOCKET EXCEPTION:", type(e).__name__, e)
            traceback.print_exc()
            failures.append(("/ws/livetiming", f"{type(e).__name__}: {e}"))

    print("\n" + "=" * 78)
    print(f"RESULT: {len(failures)} failure(s), {len(notes)} note(s)")
    print("=" * 78)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
