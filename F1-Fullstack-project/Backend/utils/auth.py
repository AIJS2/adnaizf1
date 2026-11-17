import os
import secrets
from fastapi import Header, HTTPException, status

_PLACEHOLDER_API_KEYS = frozenset(
    {
        "your_admin_api_key_here",
        "changeme",
        "none",
        "null",
        "disabled",
    }
)


def require_api_key(x_api_key: str | None = Header(default=None, alias="X-API-Key")) -> None:
    expected_key = os.environ.get("API_KEY", "").strip()
    if not expected_key or expected_key.lower() in _PLACEHOLDER_API_KEYS:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="API_KEY environment variable not configured",
        )
    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing API Key",
        )
    if not secrets.compare_digest(
        x_api_key.encode("utf-8"), expected_key.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API Key",
        )
