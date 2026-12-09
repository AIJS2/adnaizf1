import logging
import os
import re
import sys
from typing import Any
from loguru import logger

_SENSITIVE_QUERY_RE = re.compile(
    r"([?&](?:api_?key|token|access_token|refresh_token|secret|password|passwd|auth)=)[^&\s\"']+",
    re.IGNORECASE,
)
_SENSITIVE_HEADER_RE = re.compile(
    r"((?:x-api-key|authorization|cookie|set-cookie)\s*[:=]\s*(?:bearer\s+)?)[^\s,;\"']+",
    re.IGNORECASE,
)
_CREDENTIAL_URI_RE = re.compile(
    r"((?:rediss?|postgres(?:ql)?|mysql|amqp|https?)://[^/\s:@]*:)[^@\s]+(@)",
    re.IGNORECASE,
)
_SENSITIVE_HEADER_KEYS = frozenset(
    {"authorization", "x-api-key", "cookie", "set-cookie", "proxy-authorization"}
)


def redact_sensitive_text(text: str) -> str:
    """Mask tokens, API keys, cookies, and credential URIs before log persistence."""
    if not text:
        return text
    scrubbed = _SENSITIVE_QUERY_RE.sub(r"\1[REDACTED]", text)
    scrubbed = _SENSITIVE_HEADER_RE.sub(r"\1[REDACTED]", scrubbed)
    scrubbed = _CREDENTIAL_URI_RE.sub(r"\1[REDACTED]\2", scrubbed)
    return scrubbed


def _scrub_log_record(record: dict[str, Any]) -> None:
    msg = record.get("message")
    if isinstance(msg, str):
        record["message"] = redact_sensitive_text(msg)


def _scrub_sentry_event(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any]:
    request_data = event.get("request")
    if isinstance(request_data, dict):
        headers = request_data.get("headers")
        if isinstance(headers, dict):
            request_data["headers"] = {
                k: ("[REDACTED]" if str(k).lower() in _SENSITIVE_HEADER_KEYS else v)
                for k, v in headers.items()
            }
        query_string = request_data.get("query_string")
        if isinstance(query_string, str):
            request_data["query_string"] = redact_sensitive_text(f"?{query_string}").lstrip("?")
        url = request_data.get("url")
        if isinstance(url, str):
            request_data["url"] = redact_sensitive_text(url)
    return event

try:
    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.loguru import LoguruIntegration

    HAS_SENTRY = True
except ImportError:
    HAS_SENTRY = False

_THIS_FILE = os.path.normcase(os.path.abspath(__file__))
_LOGGING_FILE = os.path.normcase(os.path.abspath(logging.__file__))


class InterceptHandler(logging.Handler):
    """Forward standard-library logging records to Loguru with accurate caller frames."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            level = logger.level(record.levelname).name
        except ValueError:
            level = record.levelno

        frame = sys._getframe(1)
        depth = 1
        while frame:
            filename = os.path.normcase(os.path.abspath(frame.f_code.co_filename))
            if filename in (_LOGGING_FILE, _THIS_FILE):
                frame = frame.f_back
                depth += 1
            else:
                break

        logger.opt(depth=depth, exception=record.exc_info).log(
            level, record.getMessage()
        )


def _safe_sample_rate(env_name: str, default: float) -> float:
    raw = (os.getenv(env_name) or "").strip()
    if not raw:
        return default
    try:
        val = float(raw)
    except ValueError:
        return default
    return max(0.0, min(1.0, val))


def setup_observability() -> None:
    from dotenv import load_dotenv

    pre_env = os.getenv("ENVIRONMENT", "").strip().lower()
    if pre_env not in ("test", "testing"):
        load_dotenv(encoding="utf-8-sig")

    env = os.getenv("ENVIRONMENT", "development").strip().lower()
    is_test = env in ("test", "testing")

    logger.remove()
    logger.configure(patcher=_scrub_log_record)

    log_format = (
        "<green>{time:YYYY-MM-DD HH:mm:ss.SSS}</green> | "
        "<level>{level: <8}</level> | "
        "<cyan>{name}</cyan>:<cyan>{function}</cyan>:<cyan>{line}</cyan> - "
        "<level>{message}</level>"
    )

    logger.add(sys.stderr, format=log_format, level="INFO", colorize=True)

    if not is_test:
        log_dir = (os.getenv("LOG_DIR") or "logs").strip() or "logs"
        try:
            os.makedirs(log_dir, exist_ok=True)
            logger.add(
                os.path.join(log_dir, "app.log"),
                rotation="10 MB",
                retention=5,
                compression="zip",
                level="INFO",
                serialize=True,
                enqueue=True,
            )
        except OSError as exc:
            logger.warning(
                f"File logging unavailable at '{log_dir}/app.log' ({exc}); continuing with stderr only."
            )

    logging.basicConfig(handlers=[InterceptHandler()], level=0, force=True)

    for _log in ["uvicorn", "uvicorn.access", "uvicorn.error", "fastapi"]:
        _logger = logging.getLogger(_log)
        _logger.handlers = [InterceptHandler()]
        _logger.propagate = False

    sentry_dsn = (os.getenv("SENTRY_DSN") or "").strip()

    if not HAS_SENTRY:
        logger.info("sentry-sdk is not installed. Sentry error tracking is disabled.")
        return

    if (
        not sentry_dsn
        or sentry_dsn.lower() in ("none", "your_sentry_dsn_here")
        or is_test
    ):
        logger.info(
            "Sentry error tracking is disabled (test mode or no SENTRY_DSN provided)."
        )
        return

    traces_rate = _safe_sample_rate("SENTRY_TRACES_SAMPLE_RATE", 0.2)
    profiles_rate = _safe_sample_rate("SENTRY_PROFILES_SAMPLE_RATE", 0.1)

    try:
        sentry_sdk.init(
            dsn=sentry_dsn,
            integrations=[
                FastApiIntegration(),
                LoguruIntegration(),
            ],
            traces_sample_rate=traces_rate,
            profiles_sample_rate=profiles_rate,
            environment=env,
            send_default_pii=False,
            before_send=_scrub_sentry_event,
        )
        logger.info("Sentry initialized successfully.")
    except Exception as e:
        logger.warning(f"Failed to initialize Sentry: {e}")
