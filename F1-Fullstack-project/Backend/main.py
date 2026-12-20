from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
import os
import re
import secrets
import sys
import asyncio

from config.observability import setup_observability

setup_observability()

if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.middleware.gzip import GZipMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from starlette.exceptions import HTTPException as StarletteHTTPException  # noqa: E402
from slowapi import _rate_limit_exceeded_handler  # noqa: E402
from slowapi.errors import RateLimitExceeded  # noqa: E402
from slowapi.middleware import SlowAPIMiddleware  # noqa: E402

from config.cache import redis_status  # noqa: E402
from config.limiter import limiter  # noqa: E402

_is_production = os.getenv("ENVIRONMENT", "development").lower() == "production"
_SEASON_YEAR_RE = re.compile(r"/((?:19|20)\d{2})(?:/|$)")

_DEV_CONNECT_ORIGINS = (
    ""
    if _is_production
    else " http://127.0.0.1:8000 ws://127.0.0.1:8000 http://localhost:8000 ws://localhost:8000 ws://localhost:5173 ws://127.0.0.1:5173"
)

_CSP_CONNECT_ORIGINS = os.getenv(
    "CSP_CONNECT_ORIGINS",
    "https://adnaiz.xyz https://adnaizf1-api.micromanager9.workers.dev wss://adnaizf1-api.micromanager9.workers.dev",
).strip()

CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "font-src 'self' data:; "
    "img-src 'self' data: blob: https://server.arcgisonline.com; "
    "media-src 'self' https://livetiming.formula1.com data: blob:; "
    f"connect-src 'self' {_CSP_CONNECT_ORIGINS} https://api.openf1.org https://livetiming.formula1.com https://*.ingest.sentry.io{_DEV_CONNECT_ORIGINS}; "
    "object-src 'none'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self';"
)

SECURITY_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Content-Security-Policy": CSP_POLICY,
}
if _is_production:
    SECURITY_HEADERS["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"


from routers.championship import router as championship_router  # noqa: E402
from routers.dashboard import router as dashboard_router  # noqa: E402
from routers.livetiming import router as livetiming_router, shutdown_livetiming  # noqa: E402
from routers.profiles import router as profiles_router  # noqa: E402
from routers.race_details import router as race_details_router  # noqa: E402
from routers.races import router as races_router  # noqa: E402
from routers.standings import router as standings_router  # noqa: E402
from routers.system import router as system_router  # noqa: E402
from routers.team_radio import close_radio_client, router as team_radio_router  # noqa: E402
from routers.telemetry import router as telemetry_router  # noqa: E402
from services.openf1_service import close_client as close_openf1_client  # noqa: E402
from services.scraper import close_scraper_client  # noqa: E402


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    yield
    await close_radio_client()
    await close_scraper_client()
    await asyncio.to_thread(shutdown_livetiming)
    await asyncio.to_thread(close_openf1_client)


app = FastAPI(
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
    lifespan=_lifespan,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(SlowAPIMiddleware)


@app.middleware("http")
async def enforce_edge_proxy_secret(request: Request, call_next):
    if os.getenv("REQUIRE_EDGE_PROXY_SECRET", "").strip().lower() == "true":
        edge_secret = os.getenv("EDGE_PROXY_SECRET", "").strip()
        if (
            edge_secret
            and request.method != "OPTIONS"
            and request.url.path not in ("/", "/health")
        ):
            provided = request.headers.get("X-Edge-Proxy-Secret", "")
            if not provided or not secrets.compare_digest(provided, edge_secret):
                return JSONResponse(
                    {"error": "Direct origin access forbidden."},
                    status_code=403,
                    headers=dict(SECURITY_HEADERS),
                )
    return await call_next(request)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    for header_name, header_value in SECURITY_HEADERS.items():
        response.headers.setdefault(header_name, header_value)
    return response


@app.middleware("http")
async def add_cache_control_headers(request: Request, call_next):
    response = await call_next(request)
    if "cache-control" not in response.headers:
        path = request.url.path
        if (
            path.startswith("/health")
            or "/team_radio" in path
            or "/ws" in path
            or "/clear_cache" in path
        ):
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        elif request.method in ("GET", "HEAD") and response.status_code == 200:
            match = _SEASON_YEAR_RE.search(path)
            current_year = datetime.now(timezone.utc).year
            if match and int(match.group(1)) < current_year:
                response.headers["Cache-Control"] = (
                    "public, max-age=86400, stale-while-revalidate=3600"
                )
            elif path.startswith("/api/"):
                response.headers["Cache-Control"] = (
                    "public, max-age=60, stale-while-revalidate=300"
                )
    return response


_raw_origins = os.environ.get("ALLOWED_ORIGINS") or os.environ.get("CORS_ORIGINS") or ""
_extra_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]
_dev_origins = (
    []
    if _is_production
    else [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ]
)

origins = list(
    dict.fromkeys(
        [
            *_dev_origins,
            *_extra_origins,
        ]
    )
)

if "*" in origins:
    raise RuntimeError(
        "Wildcard CORS origin '*' is forbidden. List explicit origins instead."
    )

_allow_credentials = (
    os.environ.get("CORS_ALLOW_CREDENTIALS", "false").strip().lower() == "true"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=_allow_credentials,
    allow_methods=["GET", "HEAD", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Accept", "Accept-Language", "Content-Type", "X-API-Key"],
)


@app.get("/health")
@app.head("/health", include_in_schema=False)
async def health() -> dict:
    redis_state = await asyncio.to_thread(redis_status)
    return {
        "status": "ok" if redis_state["connected"] else "degraded",
        "cache": redis_state,
    }


@app.get("/")
async def root() -> dict:
    if _is_production:
        return {
            "app": "Analyziz F1 API",
            "status": "online",
            "health": "/health",
        }
    return {
        "app": "Analyziz F1 API",
        "status": "online",
        "docs": "/docs",
        "health": "/health",
        "frontend": "http://localhost:5173",
    }


async def _unhandled_exception_handler(request: Request, exc: Exception):
    logging.error(
        f"Unhandled exception on {request.method} {request.url.path}: {exc}",
        exc_info=True,
    )
    return JSONResponse(
        status_code=500,
        content={"error": "An unexpected server error occurred. Please try again."},
        headers=dict(SECURITY_HEADERS),
    )


async def _http_exception_handler(request: Request, exc: StarletteHTTPException):
    """Keep HTTP errors machine-readable for the frontend's error states."""
    merged_headers = {**SECURITY_HEADERS, **(exc.headers or {})}
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": exc.detail},
        headers=merged_headers,
    )


async def _validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"error": "Invalid request parameters.", "detail": exc.errors()},
        headers=dict(SECURITY_HEADERS),
    )


app.add_exception_handler(Exception, _unhandled_exception_handler)
app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
app.add_exception_handler(RequestValidationError, _validation_exception_handler)

app.include_router(dashboard_router)
app.include_router(races_router)
app.include_router(race_details_router)
app.include_router(telemetry_router)
app.include_router(championship_router)
app.include_router(standings_router)
app.include_router(profiles_router)
app.include_router(system_router)
app.include_router(livetiming_router)
app.include_router(team_radio_router)
