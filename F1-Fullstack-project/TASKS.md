# Autonomous Upgrade, Optimization & Local Security Audit Plan (`TASKS.md`)

> **Branch:** `auto-upgrade-session`  
> **Scope & Safety Boundary:** Static source-code security analysis, defensive patching, architectural modernization, performance optimization, and strictly local/offline verification (`127.0.0.1` / `localhost` / isolated test harnesses). Zero external scanning, fuzzing, or aggressive traffic against third-party or public endpoints.

---

## A. Local Security Audit, Vulnerability Remediation & Hardening (OWASP Top 10)

- [x] **Task 01:** Redact hardcoded third-party API credentials in `opencode.json` using environment variable placeholders and enforce ignore rules in `.gitignore` and `.dockerignore`
- [x] **Task 02:** Harden `setup_observability()` with BOM-safe `.env` loading (`utf-8-sig`), test-mode isolation, and resilient `stderr` fallback when `logs/app.log` is locked or read-only
- [x] **Task 03:** Fix CIDR subnet matching (`ipaddress.ip_network`) for `TRUSTED_PROXIES` and enforce strict IP validation against `X-Real-IP` / `X-Forwarded-For` spoofing in `Backend/config/limiter.py`
- [x] **Task 04:** Harden `require_api_key` in `Backend/utils/auth.py` to block `.env.example` placeholder secrets (`replace_with_*`) and enforce minimum entropy/length bounds
- [x] **Task 05:** Fix WebSocket `/ws/livetiming` per-IP connection tracking behind trusted reverse proxies, close pre-accept slot race, and clean up IP counters on dead-socket eviction
- [x] **Task 06:** Bound SignalR client WebSocket frame sizes (`max_size`) and replace unbounded `zlib.decompress` with `max_length`-guarded decompression in `livetiming_service.py`
- [x] **Task 07:** Patch path traversal, SQLite write exposure, cache-key/glob injection, and unvalidated SignalR `recording_url` origins across `canonical_circuits.py`, `standings_db.py`, `cache.py`, `scraper.py`, and `signalr_parsers.py`
- [x] **Task 08:** Tighten FastAPI production CORS policy, redact internal infrastructure URLs on `/health` and `/`, sanitize upstream OpenF1 error reflections, and prevent HTTP 200 error payload caching (`Cache-Control: no-store`)
- [x] **Task 09:** Harden `frontend/nginx.conf` (`?refresh=true` API-key gate, canonical `proxy_cache_key`, unified CSP with Sentry & Esri allowlists, WebSocket headers) and harden `Dockerfile` / `docker-compose.yml` runtime isolation
- [x] **Task 10:** Harden frontend `VITE_API_URL` & `webSocketUrl()` resolution in `config.ts`, mask production stack traces in `GlobalErrorBoundary`, add `noopener noreferrer` in `SiteFooter`, sanitize `ComparePage` download filenames, and clean up `index.html`
- [x] **Task 11:** Enforce strict HTTPS origin allowlisting (`isAllowedRadioUrl`), `preload="none"`, unmount audio cleanup, and single-active-clip playback in `TeamRadioSection.tsx`
- [x] **Task 12:** Harden `localStorage` schema validation (`weight` enum, integer marks, variant caps) and custom label `maxLength` bounds in `utils/bingo.ts` and `BingoPage.tsx`

---

## B. Backend Reliability, Performance & Data Integrity Upgrades

- [ ] **Task 13:** Coalesce `GET /api/livetiming/previous` SignalR snapshot hydration behind an async single-flight lock + cooldown and properly close `requests.Session` contexts
- [ ] **Task 14:** Fix destructive `_cache_locks.clear()` eviction in `config/cache.py`, canonicalize multi-driver telemetry cache keys, and eliminate redundant pre-coalescing cache reads across routers
- [ ] **Task 15:** Upgrade `services/scraper.py` to cache-first fallback lookup with a pooled lifecycle-managed `httpx.AsyncClient` + response size cap, and add short-TTL single-flight microcaching to `/api/team_radio`
- [ ] **Task 16:** Add fine-grained per-session locking in `fastf1_safe.py` and skip unnecessary non-Sprint session loads in `championship_service.py` and `dashboard_service.py`
- [ ] **Task 17:** Add per-socket send timeouts in LiveTiming broadcast loop, thread-safe SignalR start/stop lifecycle with `threading.Event`, cached canonical SVG geometry, and vectorized NumPy car projection
- [ ] **Task 18:** Coordinate background SWR revalidation in `routers/race_details.py` under per-key cache locks, vectorize `telemetry_service._assemble_payload`, and bound `canonical_circuits` cache with defensive copies
- [ ] **Task 19:** Fix `TypeError` crash in `warm_cache.py` telemetry warmer (`list[dict]` handling) and fix destructive `scripts/seed_standings.py` `_payload` envelope unwrapping with atomic SQLite transactions
- [ ] **Task 20:** Preserve FIA half-points in `race_details_service.py`, guard `tests_chaos_probe.py` for CLI-only execution, align `pyproject.toml`, and enforce strict offline `ENVIRONMENT="test"` isolation across backend tests

---

## C. Frontend Performance, Bundle Optimization & Modern Architecture

- [ ] **Task 21:** Extract `WeatherChart` from `RaceTables.tsx` and lazy-load `WeatherChart` (`RaceDetailPage`) and `ChampionshipWorm` (`StatsPage`) plus disable production sourcemaps in `vite.config.js`
- [ ] **Task 22:** Propagate `AbortSignal` across TanStack Query callers, convert `CommandPalette` to lazy `enabled: isOpen` query, migrate `DriversPage` & `TeamsPage` to shared React Query cache, and add `AbortController` cleanup to `TelemetryTab` & `DashboardPage`
- [ ] **Task 23:** Memoize `TrackDominationMap` polylines & pre-joined SVG point strings, memoize `TelemetryTab` driver styles, wrap heavy telemetry charts in `React.memo`, and throttle `setActiveDistance` via `requestAnimationFrame`
- [ ] **Task 24:** Decouple static circuit SVG geometry from the 60fps replay loop in `GhostRacePage.tsx`, cache path length & start/finish normal in `LiveCircuitMap.tsx`, and stabilize timestamp dependencies in `CountdownTimer.tsx`
- [ ] **Task 25:** Optimize oversized constructor SVG assets (`haas.svg`, `mercedes-star.svg`, `aston-martin.svg`) and add `loading="lazy" decoding="async"` to non-hero card images

---

## D. UX, Accessibility (WCAG 2.2 AA), Type Safety & Comprehensive Verification Suites

- [ ] **Task 26:** Scope `RaceDetailPage` arrow-key tab navigation to tab bars (fixing `CornerDetailCard` & table scroll collision), fix WAI-ARIA `grid`/`row`/`gridcell` structure in `BingoPage`, and complete `tablist`/`tabpanel` & `aria-pressed` semantics
- [ ] **Task 27:** Add route-scoped `RouteErrorBoundary` inside `Layout.tsx` to preserve Pit Wall navigation on view errors, fix duplicate `key={0}` rows & add `<th scope="col">` in `RaceTables.tsx`, and fix translucent pill contrast
- [ ] **Task 28:** Replace unsound `as unknown as DriverProfile` casts in `SimulatorPage.tsx`, type `RaceDetailsPayload` in `services/api.ts`, fix ISO date `"Invalid Date"` formatting via shared `parseRaceDate()`, and add `useDocumentTitle()` to all remaining routes
- [ ] **Task 29:** Expand backend local security & regression unit test suites (`test_security.py`, `test_live_timing.py`, `test_coalescing.py`, `test_telemetry_and_details_unit.py`) covering all patched vulnerabilities and edge cases
- [ ] **Task 30:** Add frontend unit & integration test suites covering `config.ts`, `ErrorBoundary.tsx`, `useLiveTimingFeed.ts`, `BingoPage` / `bingo.ts` storage hardening, and `TeamRadioSection` URL allowlisting
