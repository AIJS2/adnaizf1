import asyncio
import os
import tempfile
import unittest
from unittest.mock import patch

os.environ.setdefault("ENVIRONMENT", "test")

from fastapi.testclient import TestClient  # noqa: E402

import config.cache as cache_mod  # noqa: E402
import main  # noqa: E402
from config.cache import (  # noqa: E402
    _get_cache_lock,
    fetch_with_coalescing,
    get_advanced_cache_swr,
)
from routers.telemetry import (  # noqa: E402
    _canonicalize_driver_order,
    _restore_driver_order,
)


class SingleFlightCoalescingTests(unittest.IsolatedAsyncioTestCase):
    """
    Verifies that fetch_with_coalescing and get_advanced_cache_swr coalesce
    concurrent requests and write real disk cache entries without deadlocking.
    """

    async def test_concurrent_requests_coalesce_and_persist_without_deadlock(self):
        call_count = 0

        async def slow_fetch():
            nonlocal call_count
            call_count += 1
            await asyncio.sleep(0.03)
            return {"season": 2026, "coalesced": True}

        with tempfile.TemporaryDirectory() as tmpdir, patch(
            "config.cache._CACHE_DIR", tmpdir
        ):
            test_key = "test_coalesce_concurrent_race_data.json"
            tasks = [
                asyncio.create_task(fetch_with_coalescing(test_key, slow_fetch))
                for _ in range(10)
            ]
            results = await asyncio.wait_for(asyncio.gather(*tasks), timeout=5.0)

            self.assertEqual(len(results), 10)
            for res in results:
                self.assertEqual(res, {"season": 2026, "coalesced": True})
            self.assertEqual(call_count, 1)

            # Subsequent call must serve from disk without calling slow_fetch
            cached_res = await fetch_with_coalescing(test_key, slow_fetch)
            self.assertEqual(cached_res, {"season": 2026, "coalesced": True})
            self.assertEqual(call_count, 1)

    async def test_swr_cold_miss_persists_without_deadlock_and_skips_errors(self):
        calls = 0

        async def ok_fetch():
            nonlocal calls
            calls += 1
            return {"year": 2026, "ok": True}

        async def err_fetch():
            return {"error": "Upstream outage"}

        with tempfile.TemporaryDirectory() as tmpdir, patch(
            "config.cache._CACHE_DIR", tmpdir
        ):
            payload, state = await asyncio.wait_for(
                get_advanced_cache_swr("swr_test.json", ok_fetch), timeout=5.0
            )
            self.assertEqual(payload, {"year": 2026, "ok": True})
            self.assertEqual(state, "fresh")
            self.assertEqual(calls, 1)

            err_payload, err_state = await asyncio.wait_for(
                get_advanced_cache_swr("swr_err.json", err_fetch), timeout=5.0
            )
            self.assertEqual(err_payload, {"error": "Upstream outage"})
            self.assertEqual(err_state, "cold")

    async def test_cache_hit_bypasses_fetch_immediately(self):
        call_count = 0

        async def dummy_fetch():
            nonlocal call_count
            call_count += 1
            return {"hit": False}

        with patch("config.cache.get_advanced_cache", return_value={"hit": True}):
            res = await fetch_with_coalescing("hit_key.json", dummy_fetch)
            self.assertEqual(res, {"hit": True})
            self.assertEqual(call_count, 0)

    async def test_skip_initial_read_and_non_destructive_lock_eviction(self):
        with tempfile.TemporaryDirectory() as tmpdir, patch(
            "config.cache._CACHE_DIR", tmpdir
        ):
            read_calls = 0
            orig_get = cache_mod.get_advanced_cache

            def tracked_get(*args, **kwargs):
                nonlocal read_calls
                read_calls += 1
                return orig_get(*args, **kwargs)

            async def compute_once():
                return {"drivers": ["VER"], "telemetry": [{"distance": 0}]}

            with patch("config.cache.get_advanced_cache", side_effect=tracked_get):
                await fetch_with_coalescing(
                    "default_read_key.json",
                    compute_once,
                    skip_initial_read=False,
                )
                self.assertEqual(read_calls, 2)

                read_calls = 0
                result = await fetch_with_coalescing(
                    "skip_initial_read_key.json",
                    compute_once,
                    skip_initial_read=True,
                )
            self.assertEqual(result["drivers"], ["VER"])
            self.assertEqual(read_calls, 1)

        saved_locks = dict(cache_mod._cache_locks)
        try:
            cache_mod._cache_locks.clear()
            active_lock = await _get_cache_lock("in_flight_active.json")
            await active_lock.acquire()
            try:
                for idx in range(2055):
                    await _get_cache_lock(f"unlocked_entry_{idx}.json")
                same_active_lock = await _get_cache_lock("in_flight_active.json")
                self.assertIs(same_active_lock, active_lock)
                self.assertTrue(same_active_lock.locked())
                self.assertLess(len(cache_mod._cache_locks), 2056)
            finally:
                active_lock.release()
        finally:
            cache_mod._cache_locks.clear()
            cache_mod._cache_locks.update(saved_locks)

    async def test_canonical_multi_driver_telemetry_cache_key_and_order_restoration(self):
        self.assertEqual(
            _canonicalize_driver_order(["VER", "NOR", "LEC"]),
            ["VER", "LEC", "NOR"],
        )
        restored = _restore_driver_order(
            {"drivers": ["VER", "LEC", "NOR"], "telemetry": [{"distance": 10}]},
            ["VER", "NOR", "LEC"],
        )
        self.assertEqual(restored["drivers"], ["VER", "NOR", "LEC"])

        compute_calls = 0

        def fake_process(year, rnd, drivers, lap):
            nonlocal compute_calls
            compute_calls += 1
            return {
                "drivers": list(drivers),
                "driver_info": {d: {"code": d} for d in drivers},
                "telemetry": [{"distance": 0}],
                "unavailable_drivers": [],
                "unavailable_reasons": {},
            }

        with (
            tempfile.TemporaryDirectory() as tmpdir,
            patch("config.cache._CACHE_DIR", tmpdir),
            patch(
                "routers.telemetry.process_telemetry_compare",
                side_effect=fake_process,
            ),
            TestClient(main.app) as client,
        ):
            r1 = client.get("/api/telemetry/2026/1?drivers=VER,NOR,LEC")
            r2 = client.get("/api/telemetry/2026/1?drivers=VER,LEC,NOR")
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(compute_calls, 1)
            self.assertEqual(r1.json()["drivers"], ["VER", "NOR", "LEC"])
            self.assertEqual(r2.json()["drivers"], ["VER", "LEC", "NOR"])


if __name__ == "__main__":
    unittest.main()
