# Major UI/UX Overhaul Plan (`UI_OVERHAUL_TASKS.md`)

> **Branch:** `auto-cleanup-ui-overhaul`  
> **Design Direction:** **F1 Pit Wall / FIA Broadcast Telemetry Console**  
> **Core Palette & Typography:** Deep Carbon Tarmac (`#08090d`), Obsidian Panel (`#0b0d13`), Graphite Surface (`#12161f`), Kerb Red (`#e10600`), Telemetry Cyan (`#00f0ff`), FIA Semantic Flags (Green `#22c55e`, Yellow `#eab308`, Purple Sector `#c084fc`), Titillium Web with strict global `tabular-nums` for zero-jitter numeric scanning.

---

## I. Design System Foundation, Layout Chrome & Feedback States

- [x] **Task 01:** Upgrade `frontend/src/index.css` with F1 Pit Wall Broadcast design tokens (`--color-obsidian`, `--color-graphite`, `--color-telemetry-cyan`), reusable `.pit-panel`, `.pit-panel-interactive`, `.pit-kicker`, `.pit-shimmer`, `.pit-grid-bg`, and `.telemetry-readout` classes, and refined scrollbar & focus-ring treatments
- [x] **Task 02:** Upgrade `F1AmbientBackground.tsx` and `Layout.tsx` (`PageFallback` & `TopRacingLine`) with subtle carbon telemetry grid geometry, dual-axis kerb vignette, and a Bento-matched racing shimmer skeleton
- [ ] **Task 03:** Overhaul `Sidebar.tsx` and `MobileHeader` into a categorized Pit Wall Mission Control console (`TELEMETRY & TIMING`, `CHAMPIONSHIP`, `STRATEGY & LABS` groups, live telemetry pulse indicator, and refined `Ctrl K` search trigger)
- [ ] **Task 04:** Redesign `ErrorState.tsx`, `EmptyState.tsx`, and `NotFoundPage.tsx` with FIA Race Control diagnostic styling, skewed kerb status bars, and high-contrast recovery actions
- [ ] **Task 05:** Upgrade `HeroCountdown.tsx` and `CountdownTimer.tsx` into FIA Start-Gantry digital chronometers with top kerb accent bars, colon separators, and live/race-day broadcast badges

---

## II. Entry Console, Bento Pit Wall Dashboard & Command Palette

- [ ] **Task 06:** Overhaul `LandingPage.tsx` into an F1 Pit Wall Entry Console with a realistic 5-pod FIA Start Gantry housing, live season status ribbon, and categorized Bento telemetry module cards
- [ ] **Task 07:** Overhaul `DashboardPage.tsx` Season Pulse KPI strip and Next Grand Prix Hero Bento Hub with telemetry HUD readouts, circuit spec badges, and integrated track-map mode controls
- [ ] **Task 08:** Upgrade `DashboardPage.tsx` Title Fight Duel & Last Race Podium Bento panels plus `DriverStandingsList.tsx`, `TeamCard.tsx`, and `RaceAnalyticsCard.tsx` with constructor livery rails and gap-to-leader delta pills
- [ ] **Task 09:** Polish `CommandPalette.tsx` modal with a Pit Wall HUD header, category filter pills (`All`, `Pages`, `Drivers`, `Teams`, `Circuits`), constructor color accents, and keyboard navigation hints

---

## III. Official F1 TV Live Timing Tower, Circuit Map & Team Radio

- [ ] **Task 10:** Overhaul `LiveTimingPage.tsx` Control Header, Session Clock & Track Status Flag Banner, and Weather Telemetry strip with dynamic FIA flag theming (`GREEN`, `YELLOW`, `SC`, `VSC`, `RED`) and atmospheric telemetry pods
- [ ] **Task 11:** Redesign `LiveTimingPage.tsx` Broadcast Timing Tower with F1 TV column hierarchy, Pirelli compound badges (`S`/`M`/`H`/`I`/`W`), purple/green/yellow mini-sector capsules, and mobile scroll affordances
- [ ] **Task 12:** Upgrade `LiveCircuitMap.tsx` and `LiveTimingPage.tsx` Race Control feed & Tyre Stint drawers with high-contrast HUD overlays and color-coded FIA flag message cards
- [ ] **Task 13:** Enhance `TeamRadioSection.tsx` and `OverlayLivePage.tsx` with animated audio visualizer bars, constructor-tinted driver badges, interactive seek scrubbing, and broadcast stream overlay polish

---

## IV. Race Weekend Hub, Classification Tables & Synchronized Telemetry

- [ ] **Task 14:** Overhaul `RacesPage.tsx` Season Calendar header, progress gauge, sticky status filter bar, and `RaceCard` Bento grid with round number badges, circuit watermarks, and winner constructor strips
- [ ] **Task 15:** Redesign `RaceDetailPage.tsx` weekend hero header, round switcher, and grouped `Session Classification` vs `Telemetry & Strategy` tab rails with summary KPI cards (`RaceMiniComponents.tsx`)
- [ ] **Task 16:** Upgrade `RaceTables.tsx` (`RaceResultTable`, `QualifyingResultTable`, `PracticeResultTable`, `SprintResultTable`, `GridTable`, `TyreStrategyTable`, `SpeedSectorsTable`) with sticky mobile driver columns, podium badges, and purple sector highlights
- [ ] **Task 17:** Overhaul `TelemetryTab.tsx`, `TrackDominationMap.tsx`, `SpeedChart.tsx`, `ThrottleChart.tsx`, and `TimeDeltaChart.tsx` with a Pit Wall Engineering Console header, refined `LapRuler`, and synchronized telemetry chart frames
- [ ] **Task 18:** Upgrade `LapChart.tsx`, `GapChart.tsx`, `LapTimesChart.tsx`, `WeatherChart.tsx`, and `RaceControlMessages.tsx` with unified Pit Wall toolbars, driver quick-filter pills, and high-contrast dark tooltips

---

## V. Championship Analytics, H2H Comparator, Profiles & Strategy Labs

- [ ] **Task 19:** Overhaul `StatsPage.tsx` and `ChampionshipWorm.tsx` with a Championship Control Header, upgraded Top-3 `PodiumCard` showcase, sortable standings table with points-share bars, and refined Worm chart controls
- [ ] **Task 20:** Overhaul `DriversPage.tsx` and `TeamsPage.tsx` into high-density Championship Grid directories with quick-filter summary pills, constructor number plates, and dominance progress bars
- [ ] **Task 21:** Upgrade `DriverProfilePage.tsx` and `TeamProfilePage.tsx` with constructor-liveried hero telemetry banners, interactive DNF/DNS incident breakdown triggers, teammate H2H duel bars, and progression charts
- [ ] **Task 22:** Overhaul `ComparePage.tsx` and `DriverRadarChart.tsx` with a broadcast VS Duel Header, head-to-head advantage bars, sprint-aware battle log table, and polished PNG export card framing
- [ ] **Task 23:** Overhaul `SimulatorPage.tsx` into a Pit Wall Strategy & Title Math Console with clinching/elimination banners, podium & Sprint selector cards, and live-updating championship delta standings
- [ ] **Task 24:** Overhaul `GhostRacePage.tsx`, `BingoPage.tsx`, `GuidePage.tsx`, and `SiteFooter.tsx` with a 60fps Virtual Telemetry Replay HUD, Watch-Party Bingo console polish, and cohesive Pit Wall documentation styling
- [ ] **Task 25:** Execute full cross-page UI/UX & accessibility verification suite (`tsc --noEmit`, `eslint .`, `vitest run`, `vite build`) and expand frontend component tests for new Pit Wall UI patterns
