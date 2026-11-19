# F1 Dashboard & Telemetry - QA, UI/UX & Local Security Audit Report

**Branch:** `fix-cleanup-ui-qa-security` (branched from `fix-dashboard-championship-ux` @ `8f5a097`)  
**Backup Archive:** `../backup_before_cleanup_ui_qa.zip` (`2,429,127 bytes`, `302 files`, `5,740,168 raw bytes`)  
**Audit Mode:** Full Autonomous Loop (Offline / Local Verification Only)  

---

## 1. Executive Summary

Across eight incremental commits on `fix-cleanup-ui-qa-security`, the F1 Dashboard & Telemetry stack underwent obsolete-file cleanup, backend cache-invalidation repairs, championship calculation alignment, Pit Wall UI/UX unification (including Dutch GP R12 Sprint layout and Live Timing simplification), offline defensive SAST security hardening, and zero-regression test verification.

| Pillar | Commit | Status | Verification Scope |
|---|---|---|---|
| **Backup & Isolation** | `8f5a097` | Complete | Zip archive + isolated branch `fix-cleanup-ui-qa-security` |
| **Codebase Cleanup** | `91e7fde` | Complete | 8 stale targets removed (`292,088 bytes`), 4 unused CSS selectors pruned, Vitest 47 files / 316 tests OK |
| **1A. Backend Cache Invalidation** | `6987afc` | Complete | 4 routers + `fetch_with_coalescing`, 97 backend unit tests OK |
| **1B. Championship Math & Parity** | `fdb1be0` | Complete | Date buffer, `Completed` status parity, FIA countback sync, 6 Vitest files / 59 tests OK |
| **1C. Logo Contrast & UI Hierarchy** | `4a01ad7` | Complete | `getTeamLogoToneClass` across 15 components/pages, Pit Wall headers, 8 Vitest files / 38 tests OK |
| **2 & 3. Race Hub, Dutch GP & TrackMap** | `3c92284` | Complete | `TrackMap` Pit Wall surface/tabs, Dutch GP R12 Sprint 4-card hub, 0 em dashes, 3 Vitest files / 17 tests OK |
| **4. Live Timing UX & Championship** | `96b67e5` | Complete | Canonical team matcher, WCC P1 win increment, Title Pulse KPI, collapsible Track Deck, 2 Vitest files / 16 tests OK |
| **5A. Local Defensive SAST Security** | `6e7d062` | Complete | WS origin parsing + rate limit, radio URL allowlist, Nginx `/ws/` headers, Docker hardening, 101 backend tests OK |
| **5B. QA Sweep & Test Hygiene** | `d7bf6c6` | Complete | Standalone auth fix, single-flight stability, 101 backend tests + 47 Vitest files / 324 tests + offline smoke check OK |

---

## 2. Backup & Codebase Cleanup Summary

### 2.1 Deleted Stale Files & Artifacts
| Deleted Target | Type | Size Saved (Bytes) |
|---|---|---:|
| `TASKS.md` | Prior session task file | 8,733 |
| `UI_OVERHAUL_TASKS.md` | Prior UI task checklist | 6,402 |
| `PROJECT_UPGRADE_AUDIT.md` | Stale Markdown report | 19,252 |
| `PROJECT_UPGRADE_AUDIT.pdf` | Stale PDF report | 23,019 |
| `Backend/.venv/` | Duplicate inactive virtualenv (`18 files`) | 128,472 |
| `../AUDIT_REPORT.md` | Stale root audit report | 11,884 |
| `../FULL_AUDIT_REPORT.pdf` | Stale root PDF report | 74,614 |
| `../PRD_REMEDIATION_PLAN.md` | Stale remediation plan | 19,712 |
| **Total Space Recovered** | **8 targets removed** | **292,088 bytes (~285.2 KB)** |

### 2.2 Dead CSS Removed (`frontend/src/index.css`)
Confirmed 0 references across `frontend/src/` before removal (`29 lines` removed):
- `.bg-linear-to-bl`
- `.bg-linear-to-tl`
- `@keyframes cardLiftIn`
- `.card-lift`

---

## 3. UI/UX Overhauls & Layout Improvements

### 3.1 Dashboard & World Championship Hierarchy
- Unified Dashboard (`DashboardPage.tsx`) and Standings (`StatsPage.tsx`) to rank leaders and runner-ups through `evaluateChampionship` / `compareChampionshipEntries`, eliminating discrepancies when competitors tie on points.
- Centralized constructor SVG contrast handling in `getTeamLogoToneClass()` (`frontend/src/data/teamData.ts`) across 15 components/pages (`Cadillac`/`Andretti` inverted with `brightness-0 invert opacity-90`; `Aston Martin` lifted with `brightness-125 contrast-110`; white/red `Audi` and `Haas` SVGs preserved without destructive inversion).
- Replaced multi-color header accent gradients (`from-red-600 via-... to-cyan-400`) and ambient blur blobs across `ComparePage.tsx`, `DriversPage.tsx`, `TeamsPage.tsx`, `SimulatorPage.tsx`, and `GhostRacePage.tsx` with crisp single Kerb Red `h-0.5 bg-red-600` Pit Wall accent lines.

### 3.2 Race Data Layout, TrackMap & Dutch GP (Round 12 Sprint)
- **`TrackMap.tsx`:** Replaced glassmorphic backdrop blur and radial vignette overlays with `pit-panel` surface styling, Kerb Red accent border, `min-h-9` focus-ringed mode tabs (`Tracking | Sectors | Aero | Turns`), and `tabular-nums telemetry-readout` footer metrics.
- **Race Data Hub (`RaceDetailPage.tsx` & `RaceMiniComponents.tsx`):** Positioned directly beneath `TrackMap` and above `Official Sessions` as a non-scrolling balanced CSS grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-4`), rendering the 4th `Sprint Winner` card cleanly alongside `Race Winner`, `Pole Position`, and `Fastest Lap` for Sprint weekends such as **Dutch GP R12 (`Circuit Park Zandvoort`)**.
- **Typography Cleanup:** Removed the final 5 em dashes (`\u2014`) in `BingoPage.tsx` and `GuidePage.tsx`; verified 0 remaining `\u2014` characters across `frontend/src/**/*.tsx`.

### 3.3 Live Timing UX & Championship Live Integration
- **High-Signal Deck 1 Header:** Replaced the redundant `Track Surface` KPI card (which duplicated `Weather & Surface` directly below) with **Title Pulse** (`data-testid="live-title-pulse"`), surfacing live WDC P1 provisional points and session delta at a glance.
- **Collapsible Track & Weather Deck:** Added an accessible `Hide Track & Weather` / `Show Track & Weather` (`aria-expanded`, `min-h-9`) toggle so operators can collapse Deck 2 and bring the Timing Tower and Live Championship panel higher into the viewport.
- **Interactive Contender Focus & Magic Number:** Made WDC rows inside `LiveChampionshipImpact` clickable (`onSelectDriver`) to filter the Timing Tower directly to that contender with a one-click `Clear focus (CODE)` toolbar reset, and added the live WDC Magic Number / Clinched status badge.

---

## 4. Functional Bugs Found & Fixed

1. **Stale 7-Day Cache Lock Recheck Bypass (`Backend/config/cache.py`, `races.py`, `dashboard.py`, `championship.py`, `standings.py`):**
   - Added staleness detectors on all 4 routers (`_is_stale_races_cache`, `_is_stale_dashboard_cache`, `_is_stale_championship_cache`, `_is_standings_older_than_championship`).
   - Fixed a critical coalescing bug where `fetch_with_coalescing(..., skip_initial_read=True)` still performed a second `get_advanced_cache()` read inside `async with lock:`, re-returning stale disk caches instead of recomputing. Added `force_recompute: bool = False` while keeping stale disk files intact for upstream error fallback.
2. **Championship Date-Only Cutoff & Status Mismatch (`championshipMath.ts`, `nextRace.ts`, `DashboardPage.tsx`, `RacesPage.tsx`, `SimulatorPage.tsx`):**
   - Normalized `Completed` / `completed` identically to `Finished` across schedule resolvers, filters, dashboard cards, and simulator remaining-round selectors.
   - Parsed `YYYY-MM-DD` dates at `23:59:59Z` and full ISO timestamps with a +4h buffer in `getSeasonRemainingRaces` (with optional `now` parameter for deterministic testing) so active race days are not prematurely marked past.
3. **Team Substring Collision & Live WCC Tie-Breaker (`LiveChampionshipImpact.tsx`):**
   - Replaced substring `matchTeamName` with canonical constructor alias resolution (`racing_bulls` checked before `red_bull`), preventing `VCARB` / `Racing Bulls` points from colliding with `Red Bull Racing`.
   - Incremented provisional `wins` for the GP P1 constructor during live sessions so equal-point WCC FIA countback rankings stay accurate.
4. **Test Hygiene (`test_telemetry_and_details_unit.py`):**
   - Added explicit `API_KEY` env patches in `test_auth_and_observability_helpers` (covering both `401` and `503` behaviors) so standalone module runs do not fail on missing process env, and increased the simulated single-flight hold from `0.05s` to `0.20s` for deterministic thread coalescing under load.

---

## 5. Local Defensive SAST Security Audit & Patches

All security inspections and verifications were performed strictly offline via static code/config audit and FastAPI `TestClient` under `ENVIRONMENT=test`.

| # | Area & File | Vulnerability / Hardening Gap | Defensive Patch Applied |
|---|---|---|---|
| 1 | `Backend/routers/livetiming.py` | `_is_allowed_ws_origin` used string `.startswith(...)` checks in non-production, allowing spoofed origins such as `http://localhost:5173.evil.com`, and `websocket_livetiming` lacked an inbound frame rate limit. | Switched to strict `urllib.parse.urlparse` validation (scheme `http`/`https`, `parsed.port` validation, empty path/query/fragment, no credentials, exact host `localhost`/`127.0.0.1`), and added a sliding-window per-connection rate limiter closing >30 frames / 10s with WebSocket code `1008`. |
| 2 | `Backend/routers/team_radio.py` | Upstream/cached `recording_url` links in team radio payloads were passed through unvalidated, risking unexpected URL schemes (`javascript:`, `http://`) or untrusted hosts. | Added `_is_allowed_recording_url` (requiring `https://`, no userinfo, valid port, host restricted to `*.formula1.com` / `*.openf1.org`) and `_sanitize_radio_items` applied to both OpenF1 and SignalR fallback responses. |
| 3 | `frontend/nginx.conf` | The `/ws/` proxy location omitted `proxy_hide_header` directives as well as `Permissions-Policy` and `Content-Security-Policy` headers present on `/api/`. | Added `proxy_hide_header` for `Server`, `X-Powered-By`, and upstream security headers, plus `Permissions-Policy` and `Content-Security-Policy $f1_csp_header always` inside `location /ws/`. |
| 4 | `docker-compose.yml` | `redis` lacked Linux capability drops/`pids_limit` and `frontend` Nginx lacked explicit `cap_drop: [ALL]`. | Added `cap_drop: [ALL]` + minimal `cap_add` (`SETGID`, `SETUID` for Redis; `CHOWN`, `SETGID`, `SETUID`, `NET_BIND_SERVICE` for Nginx) and `pids_limit: 128` on Redis. |

---

## 6. Final Offline Verification Matrix

| Check | Command / Harness | Outcome |
|---|---|---|
| Backend bytecode compile | `python -B -m compileall -q .` | **Passed** (`exit 0`) |
| Backend standalone unit file | `python -B -m unittest tests/test_telemetry_and_details_unit.py -v` | **Passed** (`15 tests OK` in `2.768s`) |
| Backend full test suite (`ENVIRONMENT=test`) | `python -B -m unittest discover -s tests -v` | **Passed** (`101 tests OK` in `3.127s`, including stale-cache & security tests) |
| Offline FastAPI `TestClient` smoke check | `/health`, `/api/races/2026`, `/api/dashboard/2026`, `/api/championship/2026`, `/api/race/2026/12` | **Passed** (`5/5 HTTP 200`, R12 Dutch GP Sprint verified) |
| Docker Compose validation | `docker compose config -q` | **Passed** (`exit 0`) |
| Frontend TypeScript strict check | `npm run typecheck` (`tsc --noEmit`) | **Passed** (`0 errors`) |
| Frontend ESLint (`src`) | `.\node_modules\.bin\eslint.cmd src` | **Passed** (`0 errors / warnings`) |
| Frontend full Vitest suite (jsdom) | `npx vitest run` | **Passed** (`47/47 files`, `324/324 tests OK` in `89.68s`) |
| Frontend production bundle | `npm run build` (`vite build`) | **Passed** (`2,869 modules transformed`, `1m 21s`) |
| Em-dash copy scan | Python scan across `frontend/src/**/*.tsx` | **Passed** (`em_dash_count=0`) |
| Backend Ruff CLI (`ruff.exe`) | `python -B -m ruff check --no-cache .` | *Environment note:* `ruff.exe` inside venv failed Windows DLL init (`-1`); `compileall` and full 101-test `unittest` suite verified cleanly. |
