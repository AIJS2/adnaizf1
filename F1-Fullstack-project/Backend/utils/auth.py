import logging
import os
import secrets
from fastapi import Header, HTTPException, status

logger = logging.getLogger(__name__)

_PLACEHOLDER_API_KEYS = frozenset(
    {
        "your_admin_api_key_here",
        "replace_with_random_32_byte_hex_secret",
        "changeme",
        "change_me",
        "password",
        "admin",
        "secret",
        "default",
        "none",
        "null",
        "disabled",
    }
)
_PLACEHOLDER_PREFIXES = ("replace_with", "your_")
_MIN_KEY_LEN_DEFAULT = 12
_MIN_KEY_LEN_PRODUCTION = 24
_MAX_HEADER_KEY_LEN = 512


def _is_weak_or_placeholder_key(key: str) -> bool:
    if not key:
        return True
    lowered = key.lower()
    if lowered in _PLACEHOLDER_API_KEYS or lowered.startswith(_PLACEHOLDER_PREFIXES):
        return True
    is_prod = os.environ.get("ENVIRONMENT", "development").strip().lower() == "production"
    min_len = _MIN_KEY_LEN_PRODUCTION if is_prod else _MIN_KEY_LEN_DEFAULT
    return len(key) < min_len


def require_api_key(x_api_key: str | None = Header(default=None, alias="X-API-Key")) -> None:
    expected_key = os.environ.get("API_KEY", "").strip()
    if _is_weak_or_placeholder_key(expected_key):
        logger.warning("Admin endpoint rejected: API_KEY is not configured or is weak.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin operations are currently unavailable.",
        )
    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing API Key",
        )
    cleaned_header = x_api_key.strip()
    if not cleaned_header or len(cleaned_header) > _MAX_HEADER_KEY_LEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API Key",
        )
    if not secrets.compare_digest(
        cleaned_header.encode("utf-8"), expected_key.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API Key",
        )
