import logging
import os
import sys
from loguru import logger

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


def setup_observability() -> None:
    from dotenv import load_dotenv

    load_dotenv()
    env = os.getenv("ENVIRONMENT", "development").lower()
    is_test = env in ("test", "testing")

    logger.remove()

    log_format = (
        "<green>{time:YYYY-MM-DD HH:mm:ss.SSS}</green> | "
        "<level>{level: <8}</level> | "
        "<cyan>{name}</cyan>:<cyan>{function}</cyan>:<cyan>{line}</cyan> - "
        "<level>{message}</level>"
    )

    logger.add(sys.stderr, format=log_format, level="INFO", colorize=True)

    os.makedirs("logs", exist_ok=True)
    logger.add(
        "logs/app.log",
        rotation="10 MB",
        retention=5,
        compression="zip",
        level="INFO",
        serialize=True,
        enqueue=not is_test,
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

    traces_rate = float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.2"))
    profiles_rate = float(os.getenv("SENTRY_PROFILES_SAMPLE_RATE", "0.1"))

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
        )
        logger.info("Sentry initialized successfully.")
    except Exception as e:
        logger.warning(f"Failed to initialize Sentry: {e}")
