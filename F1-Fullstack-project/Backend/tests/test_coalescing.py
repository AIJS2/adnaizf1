import asyncio
import os
import tempfile
import unittest
from unittest.mock import patch

os.environ.setdefault("ENVIRONMENT", "test")

from config.cache import fetch_with_coalescing, get_advanced_cache_swr  # noqa: E402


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
