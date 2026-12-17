from __future__ import annotations

import functools
import ipaddress
import logging
import os
import secrets
from typing import Mapping

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

logger = logging.getLogger(__name__)

_IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost", "testclient"})


@functools.lru_cache(maxsize=16)
def _parse_trusted_networks(raw: str) -> tuple[_IPNetwork, ...]:
    networks: list[_IPNetwork] = []
    for entry in raw.split(","):
        token = entry.strip()
        if not token:
            continue
        try:
            networks.append(ipaddress.ip_network(token, strict=False))
        except ValueError:
            logger.warning("Ignoring invalid TRUSTED_PROXIES entry: %r", token)
    return tuple(networks)


def _normalize_valid_ip(value: str) -> str | None:
    candidate = value.strip()
    if not candidate or len(candidate) > 64:
        return None
    try:
        addr = ipaddress.ip_address(candidate)
    except ValueError:
        return None
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return str(addr.ipv4_mapped)
    return str(addr)


def _ip_in_networks(ip_str: str, networks: tuple[_IPNetwork, ...]) -> bool:
    norm = _normalize_valid_ip(ip_str)
    if norm is None:
        return False
    addr = ipaddress.ip_address(norm)
    return any(addr in net for net in networks)


def resolve_client_ip(peer: str, headers: Mapping[str, str]) -> str:
    """Resolve client IP from reverse-proxy headers only when peer is a trusted proxy."""
    peer_clean = (peer or "").strip() or "unknown"
    is_prod = os.getenv("ENVIRONMENT", "development").strip().lower() == "production"
    raw_trusted = os.getenv("TRUSTED_PROXIES", "").strip()
    trusted_nets = _parse_trusted_networks(raw_trusted)

    if trusted_nets:
        if not _ip_in_networks(peer_clean, trusted_nets):
            return _normalize_valid_ip(peer_clean) or peer_clean
    else:
        if is_prod or peer_clean not in _LOOPBACK_HOSTS:
            return _normalize_valid_ip(peer_clean) or peer_clean

    edge_secret = os.getenv("EDGE_PROXY_SECRET", "").strip()
    if edge_secret:
        provided_secret = (
            headers.get("X-Edge-Proxy-Secret")
            or headers.get("x-edge-proxy-secret")
            or ""
        ).strip()
        if provided_secret and secrets.compare_digest(
            provided_secret.encode("utf-8"), edge_secret.encode("utf-8")
        ):
            edge_ip = _normalize_valid_ip(
                headers.get("X-Client-IP") or headers.get("x-client-ip") or ""
            )
            if edge_ip:
                return edge_ip

    forwarded_for = (headers.get("X-Forwarded-For") or headers.get("x-forwarded-for") or "").strip()
    if forwarded_for:
        hops = [h.strip() for h in forwarded_for.split(",") if h.strip()]
        if trusted_nets:
            # Walk right-to-left and pick the rightmost untrusted valid IP to prevent XFF spoofing.
            last_valid: str | None = None
            for hop in reversed(hops):
                valid_hop = _normalize_valid_ip(hop)
                if valid_hop is None:
                    continue
                last_valid = valid_hop
                if not _ip_in_networks(valid_hop, trusted_nets):
                    return valid_hop
            if last_valid:
                return last_valid
        else:
            for hop in hops:
                valid_hop = _normalize_valid_ip(hop)
                if valid_hop is not None:
                    return valid_hop

    real_ip = _normalize_valid_ip(headers.get("X-Real-IP") or headers.get("x-real-ip") or "")
    if real_ip:
        return real_ip

    return _normalize_valid_ip(peer_clean) or peer_clean


def get_real_client_ip(request: Request) -> str:
    """Resolve client IP from reverse-proxy headers only when peer is trusted."""
    peer = get_remote_address(request)
    return resolve_client_ip(peer, request.headers)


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
