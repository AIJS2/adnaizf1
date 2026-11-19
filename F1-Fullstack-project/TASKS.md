# F1 Dashboard & Telemetry — Targeted Calculation & UI/UX Overhaul Plan

> **Branch:** `fix-dashboard-championship-ux`
> **Design System:** Pit Wall / FIA Broadcast Telemetry Console ([DESIGN.md](./DESIGN.md), dark tarmac `#08090d` / obsidian `#0b0d13` / graphite `#12161f`, Kerb Red `#e10600`/`#ff6152`, Titillium Web + monospace `tabular-nums`, `antislop` + `ui-skills` discipline)
> **Archive Note:** Wave 1–2 Security, Hardening & Performance Audit (`30/30` items) was completed on prior commits. This document tracks the autonomous overhaul across the 4 targeted areas + calculation integrity.

---

## Audit Findings Summary

1. **Championship & Points Math Mismatches:**
   - `Backend/services/dashboard_service.py` and `Backend/services/scraper.py` omit driver `wins`/`podiums` in `driver_standings` and sort only by `points`, causing tie-breaker divergence from `championship_service.py`.
   - `Backend/services/championship_service.py` sorts by `(points, wins, podiums)` without full FIA countback (`P1, P2, P3, ..., P22` across Grand Prix `"R"` results).
   - `frontend/src/pages/DashboardPage.tsx` does not fetch the full `/api/races/{year}` schedule (missing Sprint flags & full remaining count), omits `wins` in `wdcEntries`/`wccEntries`, and uses `parseInt`/`Math.round` (breaking FIA half-points and causing slight math variance vs `StatsPage`/`SimulatorPage`).
2. **Backend Circuit Mapping, Tab Order & OpenF1 Normalization:**
   - `race_details_service.py` & `races_service.py` pass `OfficialEventName` as `Circuit.Name`, causing `"FORMULA 1 QATAR AIRWAYS AUSTRALIAN GRAND PRIX 2026"` (R01 Melbourne) to wrongly match `"lusail"` (`Qatar`) in cached/fresh circuit resolution.
   - Round 14 (`Spanish Grand Prix`, Madrid) exists in `Backend/data/circuits/14.json` (`Madrid Circuit`) but has no `"madrid"` entry in `Backend/data/circuit_paths.json`, leaving `circuit_svg` as `null`.
   - Dutch GP (`2026` R12 Sprint weekend) appends `Practice 1` & `Sprint Qualifying` at the end of `available_tabs` (after `Lap Times`) instead of chronological session order, and OpenF1 returns `'Charles LECLERC'` uppercase surname on `fastest_lap`.
3. **UI/UX Clutter & Layout Regressions:**
   - **Screenshot 1 (`DashboardPage`)**: Truncated leader name (`Andrea Kimi Antonelli (390 ...`) and heavy vertical duplication between the top KPI cards and full `ChampionshipClinchBanner`.
   - **Screenshot 2 (`RaceDetailPage`)**: Official Sessions and Telemetry tabs fused into a single horizontally scrolling slider (`overflow-x-auto`) with scrollbar and clipped labels (`SPI...`), plus cramped race summary layout below the circuit map.
   - **Screenshot 3 (`RacesPage`)**: Single-race months (August · Dutch GP R12) render an isolated narrow card in a 4-column grid and lack a Sprint Weekend indicator badge.
   - **Screenshot 4 (`StatsPage`)**: Full double-crown `ChampionshipClinchBanner` stacked directly above giant Drivers Championship Podium cards duplicates leader metrics; summary counters sum Drivers wins/podiums even on the Constructors tab.
   - **Area 4 (`LiveTimingPage`)**: Overloaded action buttons on empty/offline states, dense unfiltered 12-column tower, and no integrated live World Championship standings / title-impact view.
4. **Pre-existing Failing Tests on Branch Start:**
   - `src/utils/liveTimingSimulation.test.ts` (2 failures: 22-driver 2026 grid & `'GREEN'` trackStatus drift).
   - `src/__tests__/securityAndResilience.test.tsx` (1 failure: duplicate `"Australian Grand Prix"` text in `BingoPage`).
   - `src/pages/__tests__/RaceDetailPage.test.tsx` (2 failures: broken DOM hierarchy from prior unfinished refactor).

---

## Execution Checklist

- [x] **Task 1: Baseline Test Stabilization & Working-Tree Cleanup**
  - Align `liveTimingSimulation.test.ts` with 2026 22-driver grid & `'GREEN'` status; fix `BingoPage.tsx` duplicate breadcrumb text causing `securityAndResilience.test.tsx` failure; verify pre-existing backend diffs (`livetiming_service.py`, `signalr_parsers.py`) pass backend unit tests cleanly before feature work.

- [x] **Task 2: Backend Championship Countback Tie-Breakers & Dashboard Parity**
  - Upgrade `championship_service.py`, `dashboard_service.py`, and `scraper.py` to sort drivers and constructors with FIA countback (`points`, `wins`, `P2..P22` finishes in `"R"` sessions, `podiums`), include `wins` & `podiums` in `driver_standings`, refresh stale cache if needed, and add unit tests in `Backend/tests/test_services_unit.py`.

- [x] **Task 3: Backend Circuit Resolver, Madrid R14 SVG, Dutch GP Tab Order & Name Normalization**
  - Fix `circuit_map_service.py`, `races_service.py`, and `race_details_service.py` so physical `Location` / `ShortName` takes precedence over sponsor-heavy `OfficialEventName` (fixing R01 Melbourne -> Lusail); add `madrid` circuit outline in `circuit_paths.json`; sort `available_tabs` canonically for Sprint & GP weekends (Dutch GP R12); normalize OpenF1 uppercase surnames (`Charles LECLERC` -> `Charles Leclerc`); invalidate stale R01/races cache; add backend unit tests.

- [x] **Task 4: Frontend Championship Math Engine & Half-Point Formatting Parity**
  - Upgrade `utils/championshipMath.ts` (float-safe rounding, countback/wins tie-breakers, equal-points gap handling, accurate Sprint & Magic Number math) and `utils/data.ts` (`formatPoints` / `roundPoints`); connect `DashboardPage.tsx` to full season race schedule (`fetchAllRaces`) + driver/team `wins`; enrich `SimulatorPage.tsx` constructor wins/podiums simulation; remove `parseInt`/`Math.round` truncation across dashboard/stats components; expand `championshipMath.test.ts`.

- [x] **Task 5: Area 1A — Dashboard Primary Hierarchy & Pit Wall Overhaul**
  - Overhaul `DashboardPage.tsx`, `DriverStandingsList.tsx`, `TeamCard.tsx`, and `RaceAnalyticsCard.tsx` to fix Screenshot 1: eliminate truncation (`390 ...`) and double-duplication of championship KPIs + giant banner, prioritize Next GP + Countdown hero alongside a unified high-signal Title Leader Duel summary & balanced Standings/Schedule deck; verify `DashboardPage.test.tsx`.

- [x] **Task 6: Area 1B & Screenshot 4 — World Championship (`StatsPage`) & Clinch Proof Overhaul**
  - Redesign `StatsPage.tsx` and `ChampionshipClinchBanner.tsx` (plus `ChampionshipWorm.tsx` polish) to fix Screenshot 4: unify Championship Header, tab-aware Summary Metrics (Drivers vs Constructors), concise Title Status + collapsible Mathematical Proof, clean non-crowded Top-3 Podium cards, and high-contrast Gap-to-Leader Standings table; verify `StatsPage.test.tsx` & `ChampionshipClinchBanner.test.tsx`.

- [x] **Task 7: Area 2 — Race Data Layout (Below Circuit & Above Official Sessions) & Non-Scrolling Navigation**
  - Overhaul `RaceDetailPage.tsx` & `RaceMiniComponents.tsx` to fix Screenshot 2: render a proportional, multi-column **Race Data & Weekend Telemetry Hub** cleanly positioned *below* the Circuit TrackMap and *above* Official Sessions; replace the cramped `overflow-x-auto` single-strip slider with a responsive, wrapped two-group selector (`Official Sessions` and `Analysis & Telemetry`) with zero horizontal scrolling or clipped labels; fix and expand `RaceDetailPage.test.tsx`.

- [x] **Task 8: Area 3 — Dutch GP R12, Sprint Consistency, Single-Race Month Grid & 4th Visual Component Polish**
  - Overhaul `RacesPage.tsx` (Screenshot 3): transform single-race months (August · Dutch GP R12) into balanced wide Pit Wall feature cards with circuit outline & Sprint Weekend badge; polish `RaceTables.tsx` / `TyreStrategy.tsx` / race visual sections across completed GPs including Dutch GP R12 so all 4 page-flow sections render crisply and consistently; update/expand `RacesPage.test.tsx`.

- [x] **Task 9: Area 4 — Live Timing UX Overhaul & Live World Championship Integration**
  - Overhaul `LiveTimingPage.tsx` (and extract clean subcomponents where helpful): streamline mode switching, add driver/team search, quick filters (`All`, `Top 10`, `Pit/Out`, `Contenders`), and row density toggle (`Focus` vs `Full Sectors`), simplify the offline/idle centerpiece, and integrate **World Championship Live Impact** (real-time provisional WDC/WCC points delta, live title gap, contender badges in the timing tower, and live clinching status); expand `LiveTimingPage.test.tsx`.

- [x] **Task 10: Final Cross-Stack Regression Verification & Live Smoke Validation**
  - Run full frontend (`npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`), backend (`unittest`, `ruff check .`), and live API endpoint smoke checks (`/health`, `/api/dashboard/2026`, `/api/championship/2026`, `/api/races/2026`, `/api/race/2026/1`, `/api/race/2026/12`, `/api/race/2026/14`); finalize `TASKS.md` and commit.
