import asyncio
import inspect
import json
import logging
import math
import os
import re
import tempfile
import threading
import time
from typing import Any, Callable, List, Optional

import fastf1
import redis

_locks_guard = threading.Lock()
_cache_locks: dict[tuple[int, str], asyncio.Lock] = {}
_SAFE_KEY_CHARS_RE = re.compile(r"[^A-Za-z0-9_.-]")


def _normalize_cache_key(key: str) -> str:
    raw_base = os.path.basename(str(key or "").replace("\\", "/"))
    sanitized = _SAFE_KEY_CHARS_RE.sub("_", raw_base).lstrip(".")
    if sanitized.lower().endswith(".json"):
        stem = sanitized[:-5].strip("._-")
    else:
        stem = sanitized.strip("._-")
    if not stem:
        raise ValueError(f"Invalid empty or traversal cache key: {key!r}")
    return f"{stem[:180]}.json"


def get_dashboard_cache_filename(year: int) -> str:
    return f"dashboard_cache_{year}.json"


def get_championship_cache_filename(year: int) -> str:
    return f"championship_cache_{year}.json"


def get_races_cache_filename(year: int) -> str:
    return f"all_races_cache_{year}.json"


def is_cacheable_payload(payload: Any) -> bool:
    """Reject None, transient error envelopes, and upstream-unavailable sentinels."""
    if payload is None:
        return False
    if isinstance(payload, dict):
        if payload.get("error"):
            return False
        if payload.get("status") == "unavailable":
            return False
    if isinstance(payload, list) and len(payload) == 0:
        return False
    return True


def _sanitize_json_value(obj: Any) -> Any:
    """Ensure NaN/Inf/numpy scalars never produce non-standard JSON in cache."""
    if isinstance(obj, dict):
        return {str(k): _sanitize_json_value(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize_json_value(v) for v in obj]
    if hasattr(obj, "item") and callable(obj.item):
        try:
            obj = obj.item()
        except Exception:
            pass
    if isinstance(obj, float) and not math.isfinite(obj):
        return None
    return obj


async def _get_cache_lock(key: str) -> asyncio.Lock:
    """Return an event-loop-scoped asyncio.Lock for a canonicalized cache key."""
    loop_id = id(asyncio.get_running_loop())
    norm_key = _normalize_cache_key(key)
    lock_id = (loop_id, norm_key)
    with _locks_guard:
        lock = _cache_locks.get(lock_id)
        if lock is None:
            if len(_cache_locks) > 2048:
                evictable = [
                    k for k, lk in _cache_locks.items() if not lk.locked()
                ][:1024]
                for k in evictable:
                    _cache_locks.pop(k, None)
            lock = asyncio.Lock()
            _cache_locks[lock_id] = lock
        return lock


# Resolve the FastF1 on-disk cache relative to the package, not the process CWD.
_CACHE_DIR = os.environ.get(
    "F1_CACHE_DIR",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cache"),
)
os.makedirs(_CACHE_DIR, exist_ok=True)

# Dedicated sub-folder for FastF1's internal HTTP/session cache so it never
# collides with JSON cache files or %TEMP%\fastf1 on Windows.
_FASTF1_CACHE_DIR = os.path.join(_CACHE_DIR, "fastf1")
os.makedirs(_FASTF1_CACHE_DIR, exist_ok=True)

fastf1.Cache.enable_cache(_FASTF1_CACHE_DIR)
os.environ.setdefault("FASTF1_CACHE", _FASTF1_CACHE_DIR)

CACHE_DURATION_HOURS = int(os.environ.get("CACHE_DURATION_HOURS", str(24 * 7)))

SWR_SOFT_TTL_SECONDS = int(os.environ.get("SWR_SOFT_TTL_SECONDS", str(15 * 60)))
SWR_HARD_TTL_SECONDS = int(os.environ.get("SWR_HARD_TTL_SECONDS", str(24 * 3600)))

REDIS_URL = os.environ.get("REDIS_URL", "").strip()
_DISABLED_REDIS_VALUES = {"", "none", "disabled", "false"}

_REDIS_RETRY_COOLDOWN_SECONDS = 30.0

redis_client: Optional["redis.Redis"] = None
_redis_last_failure: float = 0.0


def _redis_enabled() -> bool:
    if os.environ.get("ENVIRONMENT", "").lower() in ("test", "testing"):
        return False
    return REDIS_URL.lower() not in _DISABLED_REDIS_VALUES


def _safe_redis_url() -> str:
    """Redis URL with any password stripped, safe for logs and /health."""
    if not _redis_enabled():
        return "disabled"
    return REDIS_URL.split("@")[-1] if "@" in REDIS_URL else REDIS_URL


def _build_client() -> Optional["redis.Redis"]:
    """Create a pooled Redis client, or None when Redis is unconfigured or unreachable."""
    if not _redis_enabled():
        return None
    try:
        pool = redis.ConnectionPool.from_url(
            REDIS_URL,
            decode_responses=True,
            socket_timeout=2,
            socket_connect_timeout=2,
            retry_on_timeout=True,
            health_check_interval=30,
        )
        client = redis.Redis(connection_pool=pool)
        client.ping()
        logging.info(f"Connected to Redis cache at {_safe_redis_url()}")
        return client
    except Exception as e:
        logging.warning(f"Failed to connect to Redis at {_safe_redis_url()}: {e}")
        return None


def _get_redis() -> Optional["redis.Redis"]:
    """Return a usable Redis client, re-initializing lazily after cooldown."""
    global redis_client, _redis_last_failure

    if not _redis_enabled():
        return None

    if redis_client is not None:
        return redis_client

    now = time.monotonic()
    if _redis_last_failure and (now - _redis_last_failure) < _REDIS_RETRY_COOLDOWN_SECONDS:
        return None

    redis_client = _build_client()
    if redis_client is None:
        _redis_last_failure = now
    return redis_client


def _invalidate_redis() -> None:
    """Drop the client after a runtime error so the next call reconnects."""
    global redis_client, _redis_last_failure
    redis_client = None
    _redis_last_failure = time.monotonic()


def redis_status() -> dict:
    """Connection state for the /health endpoint."""
    client = _get_redis()
    connected = False
    if client is not None:
        try:
            client.ping()
            connected = True
        except Exception:
            _invalidate_redis()
    is_prod = os.environ.get("ENVIRONMENT", "").strip().lower() == "production"
    backend_name = "redis" if (_redis_enabled() and connected) else "file"
    if is_prod:
        return {
            "connected": connected,
            "backend": backend_name,
        }
    return {
        "connected": connected,
        "backend": backend_name,
        "url": _safe_redis_url()
        if _redis_enabled()
        else "disabled (in-memory/file cache fallback)",
    }


redis_client = _build_client()
if redis_client is None:
    _redis_last_failure = time.monotonic()

_refresh_in_flight: set[str] = set()
_refreshes_guard = threading.Lock()
# asyncio keeps only weak references to tasks; hold strong refs so a pending
# SWR refresh cannot be garbage-collected mid-flight (which would leave its key
# stuck in _refresh_in_flight and block every future revalidation).
_background_tasks: set[asyncio.Task] = set()


def _get_file_cache_path(key: str) -> str:
    return os.path.join(_CACHE_DIR, _normalize_cache_key(key))


def _unwrap_cache_entry(raw: Any, fallback_mtime: float = 0.0) -> tuple[Any, float]:
    """Unwrap metadata envelope while staying backward-compatible with bare JSON."""
    if isinstance(raw, dict) and "_payload" in raw and "_cached_at" in raw:
        try:
            cached_at = float(raw["_cached_at"])
        except (TypeError, ValueError):
            cached_at = fallback_mtime
        return raw["_payload"], cached_at
    return raw, fallback_mtime


def _read_cache_with_timestamp(key: str) -> tuple[Optional[Any], float]:
    """Read from Redis then file fallback, returning (payload, cached_at_epoch)."""
    norm_key = _normalize_cache_key(key)
    client = _get_redis()
    if client is not None:
        try:
            cached_data = client.get(norm_key)
            if not cached_data and key != norm_key:
                cached_data = client.get(key)
            if cached_data:
                parsed = json.loads(cached_data)
                payload, cached_at = _unwrap_cache_entry(parsed, 0.0)
                if cached_at <= 0.0:
                    try:
                        filepath = _get_file_cache_path(norm_key)
                        if os.path.exists(filepath):
                            cached_at = os.path.getmtime(filepath)
                    except OSError:
                        pass
                return payload, cached_at
        except Exception as e:
            logging.warning(f"Error reading from Redis cache for key '{norm_key}': {e}")
            _invalidate_redis()

    try:
        filepath = _get_file_cache_path(norm_key)
        if os.path.exists(filepath):
            file_mtime = os.path.getmtime(filepath)
            with open(filepath, "r", encoding="utf-8") as f:
                parsed = json.load(f)
            return _unwrap_cache_entry(parsed, file_mtime)
    except Exception as e:
        logging.warning(f"Error reading from file cache for key '{norm_key}': {e}")

    return None, 0.0


def _read_cache(key: str) -> Optional[Any]:
    """Read from Redis or file fallback without age enforcement (stale fallback only)."""
    payload, _ = _read_cache_with_timestamp(key)
    return payload


def get_advanced_cache(key: str, hours: int = CACHE_DURATION_HOURS) -> Optional[Any]:
    """Retrieve data from Redis or local disk cache while enforcing TTL."""
    norm_key = _normalize_cache_key(key)
    max_age = int(hours) * 3600
    client = _get_redis()
    if client is not None:
        try:
            cached_data = client.get(norm_key)
            if not cached_data and key != norm_key:
                cached_data = client.get(key)
            if cached_data:
                parsed = json.loads(cached_data)
                payload, cached_at = _unwrap_cache_entry(parsed, 0.0)
                if cached_at > 0 and (time.time() - cached_at) > max_age:
                    return None
                return payload
        except Exception as e:
            logging.warning(f"Error reading from Redis cache for key '{norm_key}': {e}")
            _invalidate_redis()

    try:
        filepath = _get_file_cache_path(norm_key)
        if os.path.exists(filepath):
            file_mtime = os.path.getmtime(filepath)
            with open(filepath, "r", encoding="utf-8") as f:
                parsed = json.load(f)
            payload, cached_at = _unwrap_cache_entry(parsed, file_mtime)
            effective_mtime = cached_at if cached_at > 0 else file_mtime
            if (time.time() - effective_mtime) > max_age:
                return None
            return payload
    except Exception as e:
        logging.warning(f"Error reading from file cache for key '{norm_key}': {e}")

    return None


def get_advanced_cache_with_meta(key: str) -> Optional[dict]:
    """Retrieve cached data and its creation/modification epoch without dropping stale entries."""
    payload, cached_at = _read_cache_with_timestamp(key)
    if payload is None:
        return None
    return {"data": payload, "mtime": cached_at}


_MAX_TELEMETRY_DISK_FILES = max(
    10, int(os.environ.get("MAX_TELEMETRY_DISK_FILES", "300"))
)
_TELEMETRY_DISK_PREFIXES = ("telemetry_v3_", "telemetry_v2_")
_prune_guard = threading.Lock()


def _prune_telemetry_disk_cache() -> None:
    """Evict oldest telemetry JSON files when disk cache exceeds the configured cap."""
    with _prune_guard:
        try:
            entries: list[tuple[float, str]] = []
            for name in os.listdir(_CACHE_DIR):
                if name.endswith(".json") and name.startswith(_TELEMETRY_DISK_PREFIXES):
                    full = os.path.join(_CACHE_DIR, name)
                    try:
                        entries.append((os.path.getmtime(full), full))
                    except OSError:
                        continue
            excess = len(entries) - _MAX_TELEMETRY_DISK_FILES
            if excess <= 0:
                return
            entries.sort(key=lambda item: item[0])
            for _, stale_path in entries[:excess]:
                try:
                    os.remove(stale_path)
                except OSError:
                    pass
        except OSError:
            pass


def _write_cache_sync(key: str, data: Any, hours: int = CACHE_DURATION_HOURS) -> None:
    """Synchronous Redis + atomic tempfile persistence."""
    norm_key = _normalize_cache_key(key)
    safe_data = _sanitize_json_value(data)
    envelope = {"_cached_at": time.time(), "_payload": safe_data}
    serialized = json.dumps(envelope, allow_nan=False)

    client = _get_redis()
    if client is not None:
        try:
            ttl_seconds = max(1, int(hours * 3600))
            client.setex(norm_key, ttl_seconds, serialized)
        except Exception as e:
            logging.warning(f"Error writing to Redis cache for key '{norm_key}': {e}")
            _invalidate_redis()

    tmp_path: Optional[str] = None
    try:
        os.makedirs(_CACHE_DIR, exist_ok=True)
        filepath = _get_file_cache_path(norm_key)
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=_CACHE_DIR,
            prefix=f".{norm_key}.",
            suffix=".tmp",
            delete=False,
        ) as tmp_file:
            tmp_path = tmp_file.name
            tmp_file.write(serialized)
        os.replace(tmp_path, filepath)
        if norm_key.startswith(_TELEMETRY_DISK_PREFIXES):
            _prune_telemetry_disk_cache()
    except Exception as e:
        logging.warning(f"Error writing to file cache for key '{norm_key}': {e}")
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


async def _write_advanced_cache_unlocked(
    key: str, data: Any, hours: int = CACHE_DURATION_HOURS
) -> None:
    """Persist cache without acquiring the per-key lock (caller already holds it)."""
    await asyncio.to_thread(_write_cache_sync, key, data, hours)


async def set_advanced_cache_async(
    key: str, data: Any, hours: int = CACHE_DURATION_HOURS
) -> None:
    """Async cache write guarded by the per-key lock."""
    lock = await _get_cache_lock(key)
    async with lock:
        await _write_advanced_cache_unlocked(key, data, hours=hours)


def set_advanced_cache(key: str, data: Any, hours: int = CACHE_DURATION_HOURS) -> None:
    """Store data in Redis cache with an expiration and persist atomically to disk."""
    _write_cache_sync(key, data, hours=hours)


async def get_advanced_cache_swr(
    key: str,
    fetch: Any,
    soft_ttl: int = SWR_SOFT_TTL_SECONDS,
    hard_ttl: int = SWR_HARD_TTL_SECONDS,
    hours: int = CACHE_DURATION_HOURS,
    should_cache: Callable[[Any], bool] = is_cacheable_payload,
) -> tuple[Any, str]:
    """Stale-While-Revalidate cache read with non-deadlocking single-flight cold miss."""
    norm_key = _normalize_cache_key(key)
    data = await asyncio.to_thread(get_advanced_cache_with_meta, norm_key)
    payload = data.get("data") if isinstance(data, dict) else None
    mtime = data.get("mtime", 0.0) if isinstance(data, dict) else 0.0

    if payload is not None and mtime > 0:
        age = time.time() - mtime
        if age <= hard_ttl:
            if age <= soft_ttl:
                return payload, "fresh"

            with _refreshes_guard:
                should_refresh = norm_key not in _refresh_in_flight
                if should_refresh:
                    _refresh_in_flight.add(norm_key)
            if should_refresh:
                task = asyncio.create_task(
                    _background_refresh(norm_key, fetch, hours, should_cache)
                )
                _background_tasks.add(task)
                task.add_done_callback(_background_tasks.discard)
            return payload, "revalidating"

    lock = await _get_cache_lock(norm_key)
    async with lock:
        rechecked = await asyncio.to_thread(get_advanced_cache_with_meta, norm_key)
        rechecked_payload = rechecked.get("data") if isinstance(rechecked, dict) else None
        rechecked_mtime = rechecked.get("mtime", 0.0) if isinstance(rechecked, dict) else 0.0
        if (
            rechecked_payload is not None
            and rechecked_mtime > 0
            and (time.time() - rechecked_mtime) <= hard_ttl
        ):
            return rechecked_payload, "fresh"

        result = await fetch()
        if should_cache(result):
            await _write_advanced_cache_unlocked(norm_key, result, hours=hours)
            return result, "fresh"
        return result, "cold"


async def fetch_with_coalescing(
    key: str,
    fetch: Any,
    hours: int = CACHE_DURATION_HOURS,
    should_cache: Callable[[Any], bool] = is_cacheable_payload,
    skip_initial_read: bool = False,
    force_recompute: bool = False,
) -> Any:
    """Single-flight coalesced fetch that guards against cache stampedes."""
    norm_key = _normalize_cache_key(key)
    if not skip_initial_read and not force_recompute:
        cached = await asyncio.to_thread(get_advanced_cache, norm_key, hours)
        if cached is not None:
            return cached

    lock = await _get_cache_lock(norm_key)
    async with lock:
        if not force_recompute:
            cached = await asyncio.to_thread(get_advanced_cache, norm_key, hours)
            if cached is not None:
                return cached

        if inspect.iscoroutinefunction(fetch):
            result = await fetch()
        elif callable(fetch):
            result = await asyncio.to_thread(fetch)
        else:
            result = fetch

        if should_cache(result):
            await _write_advanced_cache_unlocked(norm_key, result, hours=hours)
        return result


async def _background_refresh(
    key: str,
    fetch: Any,
    hours: int = CACHE_DURATION_HOURS,
    should_cache: Callable[[Any], bool] = is_cacheable_payload,
) -> None:
    """Background SWR revalidation; failure keeps the stale copy in place."""
    norm_key = _normalize_cache_key(key)
    lock = await _get_cache_lock(norm_key)
    try:
        async with lock:
            result = await fetch()
            if should_cache(result):
                await _write_advanced_cache_unlocked(norm_key, result, hours=hours)
                logging.info(f"[SWR] background revalidation complete for '{norm_key}'")
    except Exception as e:
        logging.warning(f"[SWR] background revalidation failed for '{norm_key}': {e}")
    finally:
        with _refreshes_guard:
            _refresh_in_flight.discard(norm_key)


def clear_advanced_cache(keys: Optional[List[str]] = None) -> None:
    """Clear specific keys or flush both Redis and disk cache."""
    norm_keys = [_normalize_cache_key(k) for k in keys] if keys else None
    client = _get_redis()
    if client is not None:
        try:
            if norm_keys:
                delete_targets = list(dict.fromkeys([*norm_keys, *(keys or [])]))
                client.delete(*delete_targets)
                logging.info(f"Cleared Redis cache keys: {norm_keys}")
            else:
                client.flushdb()
                logging.info("Flushed all Redis cache")
        except Exception as e:
            logging.error(f"Failed to clear Redis cache: {e}")
            _invalidate_redis()

    try:
        if norm_keys:
            for k in norm_keys:
                fpath = _get_file_cache_path(k)
                if os.path.exists(fpath):
                    os.remove(fpath)
        else:
            for fname in os.listdir(_CACHE_DIR):
                if fname.endswith(".json"):
                    try:
                        os.remove(os.path.join(_CACHE_DIR, fname))
                    except OSError:
                        pass
    except Exception as e:
        logging.error(f"Failed to clear file cache: {e}")


def clear_cache_by_prefix(prefixes: List[str]) -> int:
    """Delete disk-cache files and Redis keys whose basename starts with any of `prefixes`."""
    safe_prefixes = [
        cleaned
        for raw_p in prefixes
        if (cleaned := _SAFE_KEY_CHARS_RE.sub("", str(raw_p)).lstrip("."))
    ]
    if not safe_prefixes:
        return 0

    removed = 0
    try:
        for name in os.listdir(_CACHE_DIR):
            if name.endswith(".json") and any(name.startswith(p) for p in safe_prefixes):
                try:
                    os.remove(os.path.join(_CACHE_DIR, name))
                    removed += 1
                except OSError:
                    pass
    except OSError as e:
        logging.error(f"Failed to list cache dir for prefix purge: {e}")

    client = _get_redis()
    if client is not None:
        try:
            for p in safe_prefixes:
                for pattern in (f"{p}*", f"cache/{p}*"):
                    for key in client.scan_iter(match=pattern):
                        client.delete(key)
        except Exception as e:
            logging.error(f"Failed to clear Redis cache for prefixes {safe_prefixes}: {e}")
            _invalidate_redis()

    return removed
