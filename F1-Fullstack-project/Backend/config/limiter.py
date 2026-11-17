from __future__ import annotations

import logging
import os

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

logger = logging.getLogger(__name__)

_TRUSTED_PROXIES = frozenset(
    p.strip() for p in os.getenv("TRUSTED_PROXIES", "").split(",") if p.strip()
)


def get_real_client_ip(request: Request) -> str:
    """Resolve client IP from reverse-proxy headers only when peer is trusted."""
    peer = get_remote_address(request)
    is_prod = os.getenv("ENVIRONMENT", "development").lower() == "production"

    if _TRUSTED_PROXIES:
        if peer not in _TRUSTED_PROXIES:
            return peer
    elif is_prod:
        return peer

    real_ip = request.headers.get("X-Real-IP", "").strip()
    if real_ip:
        return real_ip
    forwarded_for = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    return peer


_raw_redis_url = os.getenv("REDIS_URL", "").strip()
_env = os.getenv("ENVIRONMENT", "development").lower()
_use_redis = (
    _env not in ("test", "testing")
    and _raw_redis_url.lower() not in ("", "none", "disabled", "false")
    and _raw_redis_url.startswith(("redis://", "rediss://", "unix://"))
)

_storage_uri = _raw_redis_url if _use_redis else "memory://"
if not _use_redis and _env not in ("test", "testing"):
    logger.warning(
        "REDIS_URL not set or disabled - rate limiting using in-memory storage. "
        "Set REDIS_URL in multi-worker production deployments."
    )

_STORAGE_OPTIONS = (
    {
        "socket_connect_timeout": float(os.getenv("REDIS_CONNECT_TIMEOUT", "1")),
        "socket_timeout": float(os.getenv("REDIS_SOCKET_TIMEOUT", "1")),
        "socket_keepalive": True,
        "health_check_interval": 30,
        "max_connections": int(os.getenv("REDIS_MAX_CONNECTIONS", "50")),
    }
    if _use_redis
    else {}
)

limiter = Limiter(
    key_func=get_real_client_ip,
    default_limits=[os.getenv("DEFAULT_RATE_LIMIT", "200/minute")],
    storage_uri=_storage_uri,
    storage_options=_STORAGE_OPTIONS,  # type: ignore[arg-type]
    in_memory_fallback_enabled=True,
    enabled=True,
)
