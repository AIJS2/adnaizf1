"""OpenF1 REST API access layer.

Two parts:
  1. Raw fetchers for OpenF1's endpoints (sessions, position, session_result,
     drivers), each returning None instead of raising.
  2. `fetch_classification`, which maps OpenF1's finalized classification into
     the list-of-dicts shape the app's result tables already render.

Why the fallback exists
-----------------------
FastF1 reads F1's official timing archive, which keeps `Laps` / `Time` /
`Points` empty while a session's results are not finalised (the Singapore 2026
Sprint sat that way for hours even after the stewards had ruled). OpenF1
publishes its own `session_result` that was already complete in the same
window, so it fills the gap.

The fallback is a bridge, not a replacement. FastF1 remains the primary source
and everything derived from it — tyre strategy, speed traps, sectors, lap
charts — is untouched. Only the classification rows come from OpenF1.

Contract
--------
Every function here returns `None` instead of raising, so a caller can treat
"OpenF1 unreachable" the same way it already treats "FastF1 has no data".
Use `openf1_status()` for the connection detail that `/health` can surface.
"""

from __future__ import annotations

import atexit
from datetime import datetime, timezone
import json
import logging
import re
import threading
import time
import unicodedata
from typing import Any, Optional

import httpx

logger = logging.getLogger(__name__)

_LOWERCASE_NAME_PARTICLES = frozenset(
    {"da", "de", "del", "della", "di", "la", "le", "van", "von"}
)


def _format_caps_segment(segment: str) -> str:
    if not segment:
        return segment
    if "'" in segment:
        return "'".join(part[:1].upper() + part[1:].lower() if part else "" for part in segment.split("'"))
    if "-" in segment:
        return "-".join(part[:1].upper() + part[1:].lower() if part else "" for part in segment.split("-"))
    return segment[:1].upper() + segment[1:].lower()


def normalize_driver_name(name: Any) -> str:
    """Normalize OpenF1 ALL-CAPS surnames (e.g. 'Charles LECLERC' -> 'Charles Leclerc')."""
    text = " ".join(str(name or "").strip().split())
    if not text:
        return ""
    tokens = text.split(" ")
    last_idx = len(tokens) - 1
    out: list[str] = []
    for idx, token in enumerate(tokens):
        letters = [ch for ch in token if ch.isalpha()]
        if len(letters) > 1 and all(ch.isupper() for ch in letters):
            lowered = token.lower()
            if 0 < idx < last_idx and lowered in _LOWERCASE_NAME_PARTICLES:
                out.append(lowered)
            else:
                out.append(_format_caps_segment(token))
        else:
            out.append(token)
    return " ".join(out)

# OpenF1 has no published SLA and enforces a hard 3 requests/second; exceeding
# it returns 429. Keep the timeout short so a hang cannot stall a request
# handler. The app already runs these calls in a worker thread (see
# routers/race_details.py), so a blocking client is fine — an async client
# would gain nothing without a caller change.
BASE_URL = "https://api.openf1.org/v1"
DEFAULT_TIMEOUT = httpx.Timeout(20.0, connect=5.0)

# 429 is transient, so retry it. Retry-After is honoured when present.
MAX_RETRIES = 3
RETRY_BACKOFF = 0.6
# Never trust a huge Retry-After verbatim: parking a worker thread for an hour
# (or indefinitely, on a hostile/erroneous value) starves the shared pool.
MAX_RETRY_AFTER_SECONDS = 10.0

# OpenF1's free tier is historical-only. While an F1 session is live (from
# 30 minutes before to 30 minutes after), the API answers 401/403 for every
# endpoint — including historical session keys — unless the request carries a
# paid API key. Retrying that is pointless and used to flood the logs. Cache
# the condition for 10 minutes, then probe again so the app recovers by itself
# after the session.
_PAYWALL_UNTIL = 0.0
_PAYWALL_DETAIL = ""
_PAYWALL_BACKOFF_SECONDS = 600.0


def paywall_active() -> bool:
    """True while OpenF1's live-session paywall backoff is in effect."""
    return time.monotonic() < _PAYWALL_UNTIL


def paywall_detail() -> str:
    """The upstream's 401/403 explanation, or an empty string."""
    return _PAYWALL_DETAIL


def clear_paywall() -> None:
    """End the backoff after a successful OpenF1 request."""
    global _PAYWALL_UNTIL, _PAYWALL_DETAIL
    _PAYWALL_UNTIL = 0.0
    _PAYWALL_DETAIL = ""


def _extract_paywall_detail(body: str) -> str:
    text = (body or "").strip()
    if not text:
        return ""
    try:
        data = json.loads(text)
    except ValueError:
        return text[:300]
    if isinstance(data, dict):
        detail = data.get("detail") or data.get("error") or data.get("message")
        if detail:
            return str(detail)[:300]
    return text[:300]


def note_paywall(status_code: int, body: str = "") -> bool:
    """Record a 401/403 from OpenF1 and pause further calls for a while.

    Returns True only for the first failure in a streak (or when the upstream
    message changes), so callers can log the cause once instead of on every
    request.
    """
    global _PAYWALL_UNTIL, _PAYWALL_DETAIL

    detail = _extract_paywall_detail(body)
    now = time.monotonic()
    stored_detail = detail or f"HTTP {status_code}"
    first = (now >= _PAYWALL_UNTIL) or (stored_detail != _PAYWALL_DETAIL)
    _PAYWALL_UNTIL = now + _PAYWALL_BACKOFF_SECONDS
    _PAYWALL_DETAIL = stored_detail

    if first:
        logger.warning(
            "OpenF1 live-session paywall active (HTTP %s): %s. "
            "Pausing OpenF1 calls for %d minutes.",
            status_code,
            _PAYWALL_DETAIL,
            int(_PAYWALL_BACKOFF_SECONDS / 60),
        )
    return first

# A browser-ish UA: OpenF1 sits behind a CDN that answers bare script UAs
# with a challenge page, which surfaces as a JSON decode error rather than a
# clean HTTP status.
DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    ),
    "Accept": "application/json",
}

_client: Optional[httpx.Client] = None
_client_lock = threading.Lock()

_SESSIONS_CACHE_TTL_SECONDS = 300.0
_sessions_cache: dict[int, tuple[float, list[dict[str, Any]]]] = {}
_sessions_cache_lock = threading.Lock()


def clear_sessions_cache() -> None:
    """Clear the short-lived in-process OpenF1 /sessions cache."""
    with _sessions_cache_lock:
        _sessions_cache.clear()


_ALLOWED_OPENF1_HOSTS = frozenset({"api.openf1.org", "openf1.org"})


def _validate_openf1_redirect(response: httpx.Response) -> None:
    if response.is_redirect and "location" in response.headers:
        next_url = response.url.join(response.headers["location"])
        host = (next_url.host or "").rstrip(".").lower()
        if next_url.scheme != "https" or host not in _ALLOWED_OPENF1_HOSTS:
            raise httpx.UnsupportedProtocol(
                f"Blocked OpenF1 redirect to untrusted host: {host or 'unknown'}"
            )


def _get_client() -> httpx.Client:
    """One pooled client for the process; rebuilt if the first call fails.

    Module-level reuse matters because each `httpx.Client` holds its own
    connection pool — constructing one per call throws away keep-alive and
    makes every request pay a fresh TLS handshake.
    """
    global _client
    with _client_lock:
        if _client is None:
            _client = httpx.Client(
                base_url=BASE_URL,
                timeout=DEFAULT_TIMEOUT,
                headers=DEFAULT_HEADERS,
                follow_redirects=True,
                max_redirects=5,
                event_hooks={"response": [_validate_openf1_redirect]},
            )
        return _client


def close_client() -> None:
    """Close the shared HTTP client during application/test shutdown."""
    global _client
    with _client_lock:
        client = _client
        _client = None
    clear_sessions_cache()
    if client is not None:
        client.close()


atexit.register(close_client)


def _get(path: str, params: Optional[dict[str, Any]] = None) -> Optional[Any]:
    """GET `path` and return the decoded JSON, or None on any failure.

    Returns the raw decoded value (OpenF1 hands back a bare JSON array for
    these endpoints, not an object), so callers must handle "a list" and
    "an error dict" themselves.

    Retries on 429 (rate limit) and on connection errors, since both are
    transient. A 404 is NOT retried: for `/position` it legitimately means
    "no data for this session yet". A 401/403 means the live-session paywall
    is up, so it is cached and no further calls are attempted until it lifts.
    """
    if paywall_active():
        return None

    last_error: Optional[str] = None

    for attempt in range(MAX_RETRIES):
        try:
            response = _get_client().get(path, params=params)
            if response.status_code == 429:
                last_error = "HTTP 429 rate limited"
                delay = _retry_delay(response, attempt)
                logger.info(
                    "OpenF1 %s rate limited, retrying in %.1fs (attempt %d/%d)",
                    path,
                    delay,
                    attempt + 1,
                    MAX_RETRIES,
                )
                time.sleep(delay)
                continue

            response.raise_for_status()
        except httpx.HTTPStatusError as e:
            # 401/403 during a live session is OpenF1's paywall: cache it so the
            # rest of the app stops hammering an endpoint that cannot answer.
            if e.response.status_code in (401, 403):
                note_paywall(e.response.status_code, e.response.text)
                return None
            # 5xx is transient; retry like a connection error.
            if e.response.status_code >= 500:
                last_error = f"HTTP {e.response.status_code}"
                logger.warning(
                    "OpenF1 %s -> HTTP %s, retrying (attempt %d/%d)",
                    path,
                    e.response.status_code,
                    attempt + 1,
                    MAX_RETRIES,
                )
                time.sleep(RETRY_BACKOFF * (attempt + 1))
                continue
            # Other 4xx is a permanent answer for this request.
            logger.warning(
                "OpenF1 %s -> HTTP %s: %s",
                path,
                e.response.status_code,
                e.response.text[:200],
            )
            return None
        except httpx.HTTPError as e:
            # Covers timeouts, connection resets and TLS failures.
            last_error = f"{type(e).__name__}: {e}"
            logger.warning(
                "OpenF1 %s failed (%s), retrying (attempt %d/%d)",
                path,
                last_error,
                attempt + 1,
                MAX_RETRIES,
            )
            time.sleep(RETRY_BACKOFF * (attempt + 1))
            continue

        try:
            data = response.json()
        except ValueError as e:
            # A CDN challenge page parses as HTML, so this is the symptom you
            # see when the UA is refused rather than a genuine server error.
            logger.warning(
                "OpenF1 %s returned non-JSON (status %s): %s",
                path,
                response.status_code,
                e,
            )
            return None
        clear_paywall()
        return data

    logger.warning(
        "OpenF1 %s gave up after %d attempts: %s", path, MAX_RETRIES, last_error
    )
    return None


def _retry_delay(response: httpx.Response, attempt: int) -> float:
    """Sleep length for a 429: the server's Retry-After if it sent one.

    The value is clamped so an unreasonable Retry-After cannot park a worker
    thread for minutes/hours; we still cap our total retries at MAX_RETRIES.
    """
    raw = response.headers.get("Retry-After")
    if raw:
        try:
            return max(0.0, min(float(raw), MAX_RETRY_AFTER_SECONDS))
        except ValueError:
            pass  # HTTP-date form; fall back to backoff
    return RETRY_BACKOFF * (attempt + 1)


def get_sessions(year: int) -> Optional[list[dict[str, Any]]]:
    """Every session OpenF1 has for `year`, or None if the request failed.

    Returns the list in the order the API sends it (chronological), so
    `sessions[-1]` is the most recent session of the season. Cached briefly in
    memory so multi-session OpenF1 fallbacks share one `/sessions` lookup.
    """
    now = time.monotonic()
    with _sessions_cache_lock:
        cached = _sessions_cache.get(year)
        if cached is not None and (now - cached[0]) < _SESSIONS_CACHE_TTL_SECONDS:
            return list(cached[1])

    data = _get("/sessions", params={"year": year})
    if not isinstance(data, list):
        logger.warning("OpenF1 /sessions?year=%s did not return a list", year)
        return None
    with _sessions_cache_lock:
        _sessions_cache[year] = (time.monotonic(), data)
    return list(data)


def get_latest_session(year: int, with_data: bool = True) -> Optional[dict[str, Any]]:
    """The most recent session of `year` that OpenF1 actually has data for.

    `with_data=True` walks backwards from the newest session until one returns
    a non-empty position stream. This matters because the schedule includes
    future races: sorting by `date_start` alone returns a race that has not
    happened yet (and a 404 on `/position`), which is useless as a data source.

    Set `with_data=False` for the plain "newest on the calendar" answer.
    """
    sessions = get_sessions(year)
    if not sessions:
        return None

    dated = [s for s in sessions if s.get("date_start")]
    if not dated:
        logger.warning("OpenF1 /sessions?year=%s has no dated sessions", year)
        return None

    newest_first = sorted(dated, key=lambda s: s["date_start"], reverse=True)
    if not with_data:
        return newest_first[0]

    # Walk back through the calendar. OpenF1's 2026 schedule runs to December,
    # but its position data only extends to Madrid (Sep 12) — everything after
    # that is future races that 404. Scanning the whole season costs one
    # request per session; at 3 req/sec with a throttle that is up to ~45s, so
    # prefer calling get_positions() directly when you already know the key.
    for session in newest_first:
        key = session.get("session_key")
        if key is not None and get_positions(key):
            return session
        time.sleep(0.35)  # stay under the 3 req/sec limit

    logger.info("OpenF1: no %s session has position data", year)
    return None


def get_latest_session_key(year: int, with_data: bool = True) -> Optional[int]:
    """`session_key` of the most recent session of `year`, or None."""
    session = get_latest_session(year, with_data=with_data)
    if session is None:
        return None
    return session.get("session_key")


def get_positions(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Raw position samples for `session_key`, or None.

    NOTE: this is a time-series of samples, not a classification — a driver
    appears many times, once per sample. Use `session_result` for standings.
    """
    return _get("/position", params={"session_key": session_key})


def get_session_result(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Finalized classification for `session_key`, or None.

    This is the endpoint that had data while FastF1's own results frame was
    still empty. It is fetched here so the payload shape can be compared, but
    nothing consumes it yet.
    """
    return _get("/session_result", params={"session_key": session_key})


def get_drivers(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Driver roster for `session_key` (name, team, number), or None.

    Needed to turn a `driver_number` into a displayable name, since the
    position/session_result payloads carry only the number.
    """
    return _get("/drivers", params={"session_key": session_key})


def get_laps(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Every recorded lap of `session_key`, one row per driver per lap.

    Rows carry `lap_duration`, `duration_sector_1..3`, `st_speed`/`i1_speed`/
    `i2_speed` and `date_start`, which is everything the lap-derived blocks
    in `openf1_lap_fallback` need.
    """
    return _get("/laps", params={"session_key": session_key})


def get_stints(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Tyre stints of `session_key` (compound + lap range per stint), or None."""
    return _get("/stints", params={"session_key": session_key})


def get_weather(session_key: int) -> Optional[list[dict[str, Any]]]:
    """Weather samples of `session_key` (track/air temp, humidity, rain), or None."""
    return _get("/weather", params={"session_key": session_key})


def get_car_data(
    session_key: int,
    driver_number: Optional[int] = None,
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> Optional[list[dict[str, Any]]]:
    """Car-channel samples (speed/throttle/brake/gear/DRS/rpm), or None.

    The date bounds must be sent as the strict `date>` / `date<` operators:
    OpenF1 silently matches zero rows (and answers 404) for `date>=`/`date<=`,
    which made an earlier lap-window query look like missing data.
    """
    params: dict[str, Any] = {"session_key": session_key}
    if driver_number is not None:
        params["driver_number"] = driver_number
    if start:
        params["date>"] = start
    if end:
        params["date<"] = end
    return _get("/car_data", params=params)


def get_location(
    session_key: int,
    driver_number: Optional[int] = None,
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> Optional[list[dict[str, Any]]]:
    """X/Y/Z position samples used to draw the track map, or None.

    Uses the same strict `date>` / `date<` filters as `get_car_data`.
    """
    params: dict[str, Any] = {"session_key": session_key}
    if driver_number is not None:
        params["driver_number"] = driver_number
    if start:
        params["date>"] = start
    if end:
        params["date<"] = end
    return _get("/location", params=params)


def openf1_status() -> dict[str, Any]:
    """Connection probe for the /health endpoint.

    Probes the current UTC season year with a single fallback to the previous
    season if the current season is empty or unpublished (pre-season). When the
    live-session paywall is cached, the probe is skipped entirely so /health
    stays fast and the logs stay quiet.
    """
    if paywall_active():
        return {
            "connected": False,
            "base_url": BASE_URL,
            "paywalled": True,
            "detail": paywall_detail(),
        }
    current_year = datetime.now(timezone.utc).year
    sessions = get_sessions(current_year)
    if not sessions and not paywall_active():
        fallback_sessions = get_sessions(current_year - 1)
        if fallback_sessions is not None:
            sessions = fallback_sessions
    return {
        "connected": (sessions is not None) and not paywall_active(),
        "base_url": BASE_URL,
        "paywalled": paywall_active(),
    }


# ===========================================================================
# Fallback mapping: OpenF1 classification -> the app's result-row shape
# ===========================================================================

# FastF1 session code -> OpenF1 session_name. OpenF1 has no round number, so
# resolving a session needs the circuit too (see session_key_for).
SESSION_CODE_TO_NAME = {
    "FP1": "Practice 1",
    "FP2": "Practice 2",
    "FP3": "Practice 3",
    "SQ": "Sprint Qualifying",
    "Q": "Qualifying",
    "S": "Sprint",
    "R": "Race",
}

# Sessions where `duration` is a cumulative race time (so a gap is derivable).
# Qualifying-type sessions report per-segment times instead.
RACE_LIKE_SESSION_CODES = frozenset({"S", "R"})


def _classify_position(row: dict[str, Any]) -> int:
    """A sortable finishing position.

    Retired cars arrive with `position: None`, so they are pushed to the end in
    the order the API returned them rather than dropped or sorted ahead of
    finishers.
    """
    position = row.get("position")
    if position is None:
        return 10_000
    try:
        return int(position)
    except (TypeError, ValueError):
        return 10_000


def _status_for(row: dict[str, Any]) -> str:
    """Map OpenF1's retirement flags onto the frontend's status vocabulary."""
    # DNS is the more specific answer when OpenF1 sets several flags: a driver
    # who never took the start did not retire from the race.
    if row.get("dns"):
        return "DNS"
    if row.get("dsq"):
        return "DSQ"
    if row.get("dnf"):
        return "DNF"
    return ""


def _int_or_zero(raw: Any) -> int:
    if raw is None:
        return 0
    try:
        return int(float(raw))
    except (TypeError, ValueError):
        return 0


def _format_gap(seconds: Optional[float]) -> str:
    """Seconds -> "+1:02.591", matching the FastF1 path's gap format."""
    if seconds is None or seconds <= 0:
        return ""
    minutes, rest = divmod(seconds, 60)
    if minutes >= 1:
        return f"+{int(minutes)}:{rest:06.3f}"
    return f"+{rest:.3f}s"


def fetch_classification(
    session_key: Optional[int],
    year: int,
    round_number: int,
    session_type: str,
) -> Optional[list[dict[str, Any]]]:
    """Fetch OpenF1's classification and map it to the app's result-row shape.

    Returns None when OpenF1 has no data for this session, so the caller keeps
    whatever FastF1 produced. Returns a list on success.

    `session_type` is the FastF1 code ('S', 'R', 'Q', ...). It decides whether
    a gap is derivable: race-like sessions get one from the duration field,
    qualifying sessions do not.

    Rows deliberately leave `time` empty and only fill `gap_to_leader` /
    `interval` when a gap is genuinely derivable. OpenF1's `duration` is not
    FastF1's `Time` — on race-like sessions it is a total race time, on
    qualifying sessions it is a list of per-segment times. Fabricating a
    plausible-looking race time would be worse than the honest empty string
    the frontend already renders as an "Awaiting Official Results" badge.
    """
    if session_key is None:
        return None

    rows = get_session_result(session_key)
    if not rows:
        logger.info(
            "OpenF1 has no session_result for %s/%s/%s (key=%s)",
            year,
            round_number,
            session_type,
            session_key,
        )
        return None

    # OpenF1 payloads carry only driver_number, so the roster is the only way
    # to get a displayable name and team.
    roster = {
        d.get("driver_number"): d
        for d in (get_drivers(session_key) or [])
        if d.get("driver_number") is not None
    }

    is_race_like = session_type in RACE_LIKE_SESSION_CODES

    # The leader's duration is the baseline every gap is measured against.
    leader_duration: Optional[float] = None
    if is_race_like:
        for row in rows:
            raw = row.get("duration")
            if row.get("position") == 1 and isinstance(raw, (int, float)):
                leader_duration = float(raw)
                break

    mapped: list[dict[str, Any]] = []
    prev_duration: Optional[float] = None
    for row in sorted(rows, key=_classify_position):
        info = roster.get(row.get("driver_number"), {})

        gap = ""
        interval = ""
        raw = row.get("duration")
        if is_race_like and isinstance(raw, (int, float)) and not isinstance(raw, bool):
            curr_dur = float(raw)
            if leader_duration is not None:
                gap = _format_gap(curr_dur - leader_duration)
            if row.get("position") != 1 and prev_duration is not None:
                interval = _format_gap(curr_dur - prev_duration)
            prev_duration = curr_dur
        else:
            prev_duration = None

        raw_points = row.get("points")
        if isinstance(raw_points, (int, float)) and not isinstance(raw_points, bool):
            pts_float = round(float(raw_points), 2)
            pts_val: int | float = int(pts_float) if pts_float.is_integer() else pts_float
        else:
            pts_val = _int_or_zero(raw_points)

        position = row.get("position")
        mapped.append(
            {
                "position": _classify_position(row) if position is not None else 0,
                "driver_number": _int_or_zero(row.get("driver_number")),
                "full_name": normalize_driver_name(info.get("full_name")) or "Unknown driver",
                "team_name": info.get("team_name") or "",
                "abbreviation": info.get("name_acronym", ""),
                "status": _status_for(row),
                "points": pts_val,
                "laps": _int_or_zero(row.get("number_of_laps")),
                "time": "",
                "gap_to_leader": gap,
                "interval": interval,
            }
        )

    logger.info(
        "OpenF1 fallback supplied %d rows for %s/%s/%s (key=%s)",
        len(mapped),
        year,
        round_number,
        session_type,
        session_key,
    )
    return mapped


_CIRCUIT_ALIAS_GROUPS: tuple[tuple[str, ...], ...] = (
    ("melbourne", "albert park"),
    ("yas island", "yas marina", "yas marina circuit", "abu dhabi"),
    ("sao paulo", "interlagos"),
    ("miami gardens", "miami"),
    ("imola", "emilia romagna"),
    ("monza",),
    ("silverstone",),
    ("monte carlo", "monaco"),
    ("montreal",),
    ("austin", "circuit of the americas", "cota"),
    ("mexico city", "hermanos rodriguez"),
    ("las vegas",),
    ("lusail", "losail", "qatar"),
    ("sakhir", "bahrain"),
    ("jeddah",),
    ("spielberg", "red bull ring"),
    ("budapest", "hungaroring"),
    ("zandvoort",),
    ("baku",),
    ("marina bay", "singapore"),
    ("suzuka",),
    ("shanghai",),
    ("barcelona", "catalunya", "barcelona catalunya"),
    ("spa francorchamps", "spa"),
    ("madrid", "madring"),
    ("portimao", "algarve"),
    ("istanbul", "turkey"),
)


def _normalize_circuit_text(text: Any) -> str:
    raw = str(text or "").strip()
    if not raw:
        return ""
    decomposed = unicodedata.normalize("NFKD", raw)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", ascii_only.lower()).strip()


def _contains_phrase(haystack_norm: str, phrase_norm: str) -> bool:
    if not haystack_norm or not phrase_norm:
        return False
    return f" {phrase_norm} " in f" {haystack_norm} "


def _circuit_needles(circuit: str) -> set[str]:
    needle = _normalize_circuit_text(circuit)
    if not needle:
        return set()
    needles = {needle}
    if len(needle) >= 3:
        for group in _CIRCUIT_ALIAS_GROUPS:
            if any(
                alias == needle
                or _contains_phrase(needle, alias)
                or _contains_phrase(alias, needle)
                for alias in group
            ):
                needles.update(group)
    return needles


def _is_testing_session(session: dict[str, Any]) -> bool:
    for field in ("session_type", "session_name", "meeting_name"):
        text = str(session.get(field) or "").lower()
        if "test" in text:
            return True
    return False


def session_key_for(
    year: int,
    round_number: int,
    session_type: str,
    circuit: Optional[str] = None,
) -> Optional[int]:
    """Resolve an OpenF1 `session_key` for a FastF1 session code.

    OpenF1 keys sessions by meeting (circuit), not by round number, so the
    circuit is matched first (with whole-word normalized location/circuit
    aliases). Falls back to chronological `round_number - 1` only for
    full-calendar session types when no explicit `circuit` was provided.

    Costs one request. Callers should cache the result.
    """
    wanted = SESSION_CODE_TO_NAME.get(session_type)
    if wanted is None:
        return None

    sessions = get_sessions(year)
    if not sessions:
        return None

    matches = [
        s for s in sessions if s.get("session_name") == wanted and s.get("session_key")
    ]
    if not matches:
        return None

    non_testing = [s for s in matches if not _is_testing_session(s)]
    if not non_testing:
        return None
    chronological = sorted(
        non_testing,
        key=lambda s: str(s.get("date_start") or ""),
    )

    if circuit:
        needles = _circuit_needles(circuit)
        narrowed = [
            s
            for s in chronological
            if any(
                _contains_phrase(_normalize_circuit_text(s.get("location")), n)
                or _contains_phrase(_normalize_circuit_text(s.get("circuit_short_name")), n)
                for n in needles
            )
        ]
        if len(narrowed) == 1:
            return narrowed[0]["session_key"]
        if len(narrowed) > 1:
            logger.warning(
                "OpenF1: %d '%s' sessions match circuit %r in %s",
                len(narrowed),
                wanted,
                circuit,
                year,
            )
            if isinstance(round_number, int) and 1 <= round_number <= len(chronological):
                candidate = chronological[round_number - 1]
                if candidate in narrowed:
                    return candidate["session_key"]
            return narrowed[0]["session_key"]
        if session_type in ("S", "SQ"):
            return None

    if len(chronological) == 1 and session_type not in ("S", "SQ"):
        return chronological[0]["session_key"]

    if (
        session_type not in ("S", "SQ")
        and isinstance(round_number, int)
        and 1 <= round_number <= len(chronological)
    ):
        return chronological[round_number - 1]["session_key"]

    logger.debug(
        "OpenF1: %d '%s' sessions in %s and round %s out of range",
        len(chronological),
        wanted,
        year,
        round_number,
    )
    return None


__all__ = [
    "get_sessions",
    "get_latest_session",
    "get_latest_session_key",
    "get_positions",
    "get_session_result",
    "get_drivers",
    "get_laps",
    "get_stints",
    "get_weather",
    "get_car_data",
    "get_location",
    "openf1_status",
    "paywall_active",
    "paywall_detail",
    "clear_paywall",
    "clear_sessions_cache",
    "close_client",
    "note_paywall",
    "fetch_classification",
    "session_key_for",
]
