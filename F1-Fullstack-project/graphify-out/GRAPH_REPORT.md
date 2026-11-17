# Graph Report - F1-Fullstack-project  (2026-11-18)

## Corpus Check
- 279 files · ~282,097 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 5, .example 2, .conf 1)

## Summary
- 1856 nodes · 4628 edges · 95 communities (81 shown, 14 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 160 edges (avg confidence: 0.87)
- Token cost: 2,240 input · 1,120 output

## Community Hubs (Navigation)
- Livetiming / Test Live Timing
- Championshipmath / Statspage
- Main / Errorboundary
- Fastf1 Safe / Dashboard Service
- Abu Dhabi / Australia
- Openf1 Service
- Telemetry Service / Spline Smooth
- Signalr Parsers / Test Services Unit
- Sidebar / Routetransitions
- Bingo / Bingopage
- Cache
- Main / Profiles
- Standings / Standings Db
- Api / F1
- Race Details Service / Test Telemetry And
- Generate Circuit Corners / Seed Standings
- DESIGN / Requirements
- Openf1 Lap Fallback / Test Telemetry And
- Openf1 Telemetry / Openf1 Service
- Teamdata / Alpine
- Team Radio / Openf1 Service
- Livetiming Service / Query 20261117 221013
- Data / Emptystate
- Livetiming Service / Test Live Timing
- F1 / Racecontrolmessages
- Cornerdetails / Cornerdetailcard
- Driverprofilepage / Profilesandcomparepages Test
- Cache / Dashboard
- Comparepage / Driverradarchart
- Circuitpaths / Ghostracedata
- Profiles Service / Championship Service
- Cornerlayout / Circuitcornermarkers
- Test Live Timing / Livetiming Service
- Teamradiosection / Teamradiosection Test
- Racedetailpage / Raceminicomponents
- Trackmap / Circuitvectorview
- Tsconfig
- Scraper / Dashboard
- Telemetrytab Test / Telemetrytab
- Simulatorpage Test / Animatednumber
- Livecircuitmap / Livecircuitmap Test
- Livetimingpage / Livetimingpage Test
- Test Live Timing / Limiter
- Signalr Parsers / Livetiming Service
- Package
- Package
- Telemetrychart / Speedchart
- Racetables / Racetables Pending Results
- Circuitcornermarkers Test / Circuitcorners
- Overlaylivepage / Track3d
- Livetimingsimulation / Uselivetimingsimulation
- Test Coalescing / Telemetry
- Warm Cache / Test Coalescing
- Race Details Service / Fastf1 Safe
- Package
- Nextrace / Nextrace Test
- Tyrecompound / Tyrestrategy
- Test Security
- Landingpage / App
- Racespage
- Canonical Circuits / Test Telemetry And
- Circuit Map Service
- Test Api Contract
- Docker Compose
- Race Details / Cache
- Package / Eslint Config
- Manifest
- Racespage Test
- Docker Compose
- Landingpage Test
- Signalr Parsers / Livetiming Service
- Docker Compose
- Docker Compose
- Racetables Unclassified Position / Racetables
- Livetimingcopy / Livecircuit
- Tsconfig Node
- Spline Smooth / Test Telemetry And
- Test Cache Headers
- Docker Compose
- Docker Compose
- Package
- Countdowntimer / Countdowntimer Test
- Uselivetimingfeed / Config
- Docker Compose
- Package / Vite Config
- Livetimingpage Test
- Overlaylivepage Test
- Dashboardpage Test
- Trackdata / Trackdata Test
- Test Services Unit
- Package / Setuptests
- Favicon
- Openf1 Service

## God Nodes (most connected - your core abstractions)
1. `react` - 62 edges
2. `LiveTimingState` - 56 edges
3. `lucide-react` - 47 edges
4. `vitest` - 45 edges
5. `react-router-dom` - 44 edges
6. `getDriverColor()` - 42 edges
7. `@testing-library/react` - 32 edges
8. `@tanstack/react-query` - 30 edges
9. `applyNavigationDirection()` - 29 edges
10. `_compute_race_details()` - 28 edges

## Surprising Connections (you probably didn't know these)
- `Real Pirelli Stint History Policy (R-17)` --rationale_for--> `TyreStrategy()`  [INFERRED]
  DESIGN.md → frontend/src/components/ui/TyreStrategy.tsx
- `Wave 1 Re-Audit Architectural Report` --references--> `clean_nans()`  [EXTRACTED]
  graphify-out/memory/query_20261108_111731_cc048f62_re_audit_arsitektur_adnaizf1_pasca_refactoring_wav.md → Backend/services/fastf1_safe.py
- `Semantic Motorsport Signal Colors (FIA Flags, Purple Sector, Pirelli Compounds)` --semantically_similar_to--> `getDriverColor() (frontend/src/data/teamData.ts)`  [INFERRED] [semantically similar]
  DESIGN.md → graphify-out/memory/query_20261108_092544_5494e846_explain_livetimingstate_and_getdrivercolor___blast.md
- `Frontend Quality Gates (tsc, ESLint 9, Vitest 5, Vite Build)` --semantically_similar_to--> `Wave 2 Full-Stack Test Coverage Milestone (74.3% Prod Files, 100% Pages & Runtime Backend)`  [INFERRED] [semantically similar]
  frontend/README.md → graphify-out/memory/query_20261108_115609_a6426436_audit_arsitektur_final_adnaizf1_pasca_refactoring.md
- `Graphify Audit: Live Timing SignalR & View Transitions` --references--> `LiveTimingState`  [EXTRACTED]
  graphify-out/memory/query_20261117_221013_f2a61e4b_audit_lewat_graphify_livetiming_ban_suhu_cuaca_dan.md → Backend/services/livetiming_service.py

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Official F1 SignalR Live Timing Parity Pipeline** — backend_services_livetiming_service_livetimingstate, frontend_src_pages_livetimingpage_livetimingpage, frontend_src_components_ui_tyrestrategy_tyrestrategy [INFERRED 0.85]
- **Analyziz Composite Brand Mark Lockup** — frontend_public_favicon_analyziz_kerb_favicon, frontend_public_favicon_dark_asphalt_badge, frontend_public_favicon_f1_red_kerb_slash, frontend_public_favicon_italic_a_monogram [INFERRED 0.85]
- **Analyziz Real-Time Pit-Wall Timing & Track Telemetry Stack** — backend_requirements_live_streaming_stack, graphify_out_memory_query_20261108_092544_5494e846_explain_livetimingstate_and_getdrivercolor___blast_livetimingstate, frontend_readme_charts_svg_track_geometry, design_decision_first_screens [INFERRED 0.85]

## Communities (95 total, 14 thin omitted)

### Community 0 - "Livetiming / Test Live Timing"
Cohesion: 0.06
Nodes (31): _broadcast_loop(), _cancel_signalr_stop(), _check_f1_static_session_live(), _check_live_session(), _consume_signalr(), _empty_snapshot(), _ensure_previous_session_hydrated_bg(), _worker() (+23 more)

### Community 1 - "Championshipmath / Statspage"
Cohesion: 0.08
Nodes (49): ChampionshipClinchBanner(), ChampionshipClinchBannerProps, DARK_LOGOS, TitleCardProps, TitleCoronationCard(), ChampionshipWorm(), DriverStanding, DriverStandingsList() (+41 more)

### Community 2 - "Main / Errorboundary"
Cohesion: 0.06
Nodes (32): RaceAnalyticsCardProps, ErrorStateProps, API_URL, rawApiUrl, ErrorBoundaryProps, ErrorBoundaryState, GlobalErrorBoundary, useDocumentTitle() (+24 more)

### Community 3 - "Fastf1 Safe / Dashboard Service"
Cohesion: 0.08
Nodes (20): _compute_races(), _collect_results(), compute_fastf1_championship(), _empty_championship_season(), _build_driver_standings(), _build_race_analytics(), compute_fastf1_dashboard(), _empty_dashboard_season() (+12 more)

### Community 4 - "Abu Dhabi / Australia"
Cohesion: 0.04
Nodes (24): F1 Circuit Layout Asset (Abu-Dhabi), F1 Circuit Layout Asset (Australia), F1 Circuit Layout Asset (Austria), F1 Circuit Layout Asset (Azerbaijan), F1 Circuit Layout Asset (Bahrain), F1 Circuit Layout Asset (Belgium), F1 Circuit Layout Asset (Brazil), F1 Circuit Layout Asset (Canada) (+16 more)

### Community 5 - "Openf1 Service"
Cohesion: 0.07
Nodes (22): _classify_position(), clear_paywall(), fetch_classification(), _format_gap(), _get(), get_car_data(), _get_client(), get_drivers() (+14 more)

### Community 6 - "Telemetry Service / Spline Smooth"
Cohesion: 0.07
Nodes (23): apply_smoothed_position(), _assemble_payload(), _attach_position_data(), _build_empty_payload(), _circuit_for_round(), _clear_fastf1_gap(), _extract_lap_telemetry(), _fastf1_gap_path() (+15 more)

### Community 7 - "Signalr Parsers / Test Services Unit"
Cohesion: 0.09
Nodes (15): build_radio_entries(), classify_rc_msg(), deep_merge(), extract_driver_sectors(), extract_driver_stints(), extract_driver_tyre_details(), format_compound_name(), format_extrapolated_clock() (+7 more)

### Community 8 - "Sidebar / Routetransitions"
Cohesion: 0.10
Nodes (36): Layout(), PageFallback(), TopRacingLine(), MobileHeader(), MobileHeaderProps, navItemClass(), NavLinkItem, navLinks (+28 more)

### Community 9 - "Bingo / Bingopage"
Cohesion: 0.11
Nodes (39): BingoCircuitBadge(), BINGO_CELLS, BINGO_EVENTS, BINGO_FREE_CELL, BINGO_FREE_INDEX, BINGO_SIZE, BingoEvent, BingoWeight (+31 more)

### Community 10 - "Cache"
Cohesion: 0.11
Nodes (19): _background_refresh(), _build_client(), clear_advanced_cache(), get_advanced_cache(), _get_cache_lock(), _get_file_cache_path(), _get_redis(), _invalidate_redis() (+11 more)

### Community 11 - "Main / Profiles"
Cohesion: 0.09
Nodes (14): Workspace Operating Policy (AGENTS.md), add_cache_control_headers(), add_security_headers(), health(), _http_exception_handler(), _lifespan(), root(), _unhandled_exception_handler() (+6 more)

### Community 12 - "Standings / Standings Db"
Cohesion: 0.12
Nodes (15): is_cacheable_payload(), get_championship_standings(), load_championship_standings(), _should_cache(), _cacheable(), get_all_standings(), _fetch(), get_constructor_standings() (+7 more)

### Community 13 - "Api / F1"
Cohesion: 0.12
Nodes (30): ChampionshipLine, ChampionshipPoint, ChampionshipWormProps, TeamProfilePage, TeamStatCard, ApiErrorPayload, ApiResult, ChampionshipPayload (+22 more)

### Community 14 - "Race Details Service / Test Telemetry And"
Cohesion: 0.12
Nodes (9): InterceptHandler, setup_observability(), _run_background_revalidation(), compute_fastf1_race_details(), _empty_race_payload(), _extract_race_metadata(), _get_fallback_upcoming_race(), _race_status() (+1 more)

### Community 15 - "Generate Circuit Corners / Seed Standings"
Cohesion: 0.10
Nodes (12): build_entry(), fetch_circuit(), main(), path_length(), render(), _request_json(), get_db_path(), init_schema() (+4 more)

### Community 16 - "DESIGN / Requirements"
Cohesion: 0.08
Nodes (22): Redis Caching & SlowAPI Rate Limiting Stack (redis 8.1.0, requests-cache 1.2.1, slowapi 0.1.10), FastAPI & Uvicorn ASGI Runtime Stack (fastapi 0.150.0, uvicorn 0.37.0, pydantic 2.11.10), FastF1 & Scientific Telemetry Stack (fastf1 3.7.0, pandas 2.3.3, numpy 2.3.3, scipy 1.16.2), SignalR & WebSocket Live Timing Dependencies (signalrcore 0.9.71, websockets 13.1, httpx 0.28.1), Backend Python Dependency Manifest (requirements.txt), Sentry, OpenTelemetry & Loguru Observability Stack (sentry-sdk 2.71.0, loguru 0.7.3, PyJWT 2.15.0), Analyziz F1 Pit-Wall Visual Identity (ENERGY 2 / RHYTHM 2 / MOTION 2), Kerb Red Brand Accent (#e10600 / #ff6152) (+14 more)

### Community 17 - "Openf1 Lap Fallback / Test Telemetry And"
Cohesion: 0.19
Nodes (16): _as_float(), _as_int(), build_fastest_lap_rows(), build_race_blocks(), _build_roster(), build_starting_grid(), _fastest_lap(), _fmt_lap_time() (+8 more)

### Community 18 - "Openf1 Telemetry / Openf1 Service"
Cohesion: 0.12
Nodes (14): session_key_for(), _circuit_for_round(), collect(), _compound_for(), driver_options(), _format_lap_time(), _frame_from_rows(), _iso() (+6 more)

### Community 19 - "Teamdata / Alpine"
Cohesion: 0.07
Nodes (15): F1 Constructor Logo SVG (alpine), F1 Constructor Logo SVG (aston-martin), F1 Constructor Logo SVG (audif1), F1 Constructor Logo SVG (cadillac), F1 Constructor Logo SVG (ferrari), F1 Constructor Logo SVG (haas), F1 Constructor Logo SVG (mclaren), F1 Constructor Logo SVG (mercedes-star) (+7 more)

### Community 20 - "Team Radio / Openf1 Service"
Cohesion: 0.13
Nodes (13): _cached_radio_response(), _empty_response(), _fetch_openf1(), _get_radio_client(), get_team_radio(), _is_paywall(), _latest_session_has_ended(), _parse_utc_datetime() (+5 more)

### Community 22 - "Data / Emptystate"
Cohesion: 0.21
Nodes (18): GapChartComponent(), GapChartProps, LapChartComponent(), LapChartProps, LapTimesChartComponent(), LapTimesChartProps, EMPTY_TABLE_MESSAGES, EmptyState() (+10 more)

### Community 24 - "F1 / Racecontrolmessages"
Cohesion: 0.09
Nodes (22): ResultWithFastestLap, DashboardData, DashboardDriverStanding, DashboardTeamStanding, GridRow, GridTableProps, LiveTimingCarTelemetry, LiveTimingLastSession (+14 more)

### Community 25 - "Cornerdetails / Cornerdetailcard"
Cohesion: 0.17
Nodes (16): CornerDetailCard(), CornerDetailCardProps, SPEED_STYLES, driverInfo, TrackDominationMap(), TrackDominationMapProps, CornerDetail, getCornerDetail() (+8 more)

### Community 26 - "Driverprofilepage / Profilesandcomparepages Test"
Cohesion: 0.14
Nodes (16): IncidentBreakdownModal(), IncidentBreakdownModalProps, incidents, renderModal(), DriverProfilePage, DriverProfilePage(), h2hTotal(), positionLabel() (+8 more)

### Community 27 - "Cache / Dashboard"
Cohesion: 0.12
Nodes (11): clear_cache_by_prefix(), get_championship_cache_filename(), get_dashboard_cache_filename(), get_races_cache_filename(), _read_cache(), _compute_championship(), get_dashboard_data(), _compute_dashboard() (+3 more)

### Community 28 - "Comparepage / Driverradarchart"
Cohesion: 0.13
Nodes (19): MOCK_STANDINGS, renderComparePage(), DriverRadarChartProps, RadarChartPoint, RadarDriverProfile, RadarTeammate, ComparePage, ComparativeMetricBar() (+11 more)

### Community 29 - "Circuitpaths / Ghostracedata"
Cohesion: 0.18
Nodes (15): BingoCircuitBadgeProps, CANONICAL_CIRCUITS, CircuitGeometry, CircuitLookup, CircuitPoint, getCircuitGeometry(), sampleCircuitPosition(), CURRENT_YEAR (+7 more)

### Community 30 - "Profiles Service / Championship Service"
Cohesion: 0.23
Nodes (11): is_dnf_classified(), is_dns_status(), _grid_position(), _incident_detail(), _normalize_slug(), process_driver_profile(), _teammate_position(), process_team_profile() (+3 more)

### Community 31 - "Cornerlayout / Circuitcornermarkers"
Cohesion: 0.13
Nodes (18): CircuitCornerMarkers(), CircuitCornerMarkersProps, FALLBACK_VIEWBOX, PALETTES, parseViewBox(), ViewBox, CircuitCorner, CandidateSlot (+10 more)

### Community 32 - "Test Live Timing / Livetiming Service"
Cohesion: 0.13
Nodes (4): clear_radio_cache(), get_cached_radio(), OpenF1PaywallTests, TeamRadioFallbackTests

### Community 33 - "Teamradiosection / Teamradiosection Test"
Cohesion: 0.15
Nodes (17): AudioPlayer(), driverNames, driverRadioData, DriverRadioInfo, EmptyState(), formatAudioTime(), InlineErrorState(), RadioList() (+9 more)

### Community 34 - "Racedetailpage / Raceminicomponents"
Cohesion: 0.15
Nodes (15): SummaryCardData, SummaryCardProps, ALL_POSSIBLE_TABS, GapChartComponent, getTabIcon(), LapChartComponent, LapTimesChartComponent, RaceControlMessages (+7 more)

### Community 35 - "Trackmap / Circuitvectorview"
Cohesion: 0.17
Nodes (15): CircuitVectorMode, CircuitVectorView(), CircuitVectorViewProps, CountryFlag(), CountryFlagProps, FLAGS, calculateAverageSpeed(), TrackMap() (+7 more)

### Community 36 - "Tsconfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+11 more)

### Community 37 - "Scraper / Dashboard"
Cohesion: 0.19
Nodes (9): apply_f1_official_standings(), _lookup_driver_points(), _lookup_team_points(), _fallback_candidates(), _load_fallback(), _normalize_key(), _parse_scraped_tables(), strip_driver_abbreviation() (+1 more)

### Community 38 - "Telemetrytab Test / Telemetrytab"
Cohesion: 0.12
Nodes (13): DEFAULT_DRIVERS, isDidNotStart(), LapRuler(), TelemetryDriverOption, TelemetryTab(), TelemetryTabProps, DNS_UNAVAILABLE, DRIVERS_WITH_STATUS (+5 more)

### Community 39 - "Simulatorpage Test / Animatednumber"
Cohesion: 0.16
Nodes (13): AnimatedNumber(), AnimatedNumberProps, SimulatorPage, driverKey(), SimulatorPage(), RacesPayload, MOCK_CHAMPIONSHIP, RaceFixture (+5 more)

### Community 40 - "Livecircuitmap / Livecircuitmap Test"
Cohesion: 0.16
Nodes (14): buildCanonical500Path(), CIRCUIT_GEO_COORDS, isDriverRetired(), LiveCircuitMap, padViewBox(), parseViewBoxBounds(), resolveSatelliteTiles(), StartFinishMarker (+6 more)

### Community 41 - "Livetimingpage / Livetimingpage Test"
Cohesion: 0.18
Nodes (15): futureDate, MOCK_DASHBOARD, renderLiveTiming(), formatDurationSeconds(), formatRcTimestamp(), LiveTimingPage(), MINI_SEG_COLOR, parseDurationSeconds() (+7 more)

### Community 43 - "Signalr Parsers / Livetiming Service"
Cohesion: 0.14
Nodes (6): _publish_radio_cache(), extract_driver_gap_and_interval(), extract_driver_lap_time(), extract_mini_sectors(), format_sector_value(), to_int()

### Community 44 - "Package"
Cohesion: 0.12
Nodes (17): dependencies, @fontsource/titillium-web@5.3.0, framer-motion@^12.43.0, html2canvas@^1.4.1, lucide-react@^0.544.0, react@^19.1.1, react-dom@^19.1.1, react-intersection-observer@^9.16.0 (+9 more)

### Community 45 - "Package"
Cohesion: 0.12
Nodes (17): devDependencies, @eslint/js@^9.36.0, eslint-plugin-react-refresh@^0.4.22, jsdom@^29.1.1, postcss@^8.5.6, tailwindcss@^4.3.3, @testing-library/react@^16.3.3, @types/react@^19.1.16 (+9 more)

### Community 46 - "Telemetrychart / Speedchart"
Cohesion: 0.24
Nodes (12): SpeedChart(), SpeedChartProps, CustomTooltip(), CustomTooltipProps, TelemetryChart(), TelemetryChartProps, ThrottleChart(), ThrottleChartProps (+4 more)

### Community 47 - "Racetables / Racetables Pending Results"
Cohesion: 0.30
Nodes (12): DriverCell(), GridTable(), isPendingClassification(), PendingAwareCells(), PendingResultsBadge(), PositionCell(), PracticeResultTable(), QualifyingResultTable() (+4 more)

### Community 48 - "Circuitcornermarkers Test / Circuitcorners"
Cohesion: 0.18
Nodes (11): descriptorPoint, descriptorTotal, installPathMock(), monacoCorners, squarePoint(), CIRCUIT_CORNERS, CircuitCornerSet, getCircuitCorners() (+3 more)

### Community 49 - "Overlaylivepage / Track3d"
Cohesion: 0.18
Nodes (14): TONE_GLOW, Track3D(), Track3DProps, TrackTone, useLiveTimingFeed(), futureDate, MOCK_DASHBOARD, renderOverlay() (+6 more)

### Community 50 - "Livetimingsimulation / Uselivetimingsimulation"
Cohesion: 0.25
Nodes (14): useLiveTimingSimulation(), UseLiveTimingSimulationOptions, LiveTimingCircuit, LiveTimingMessage, LiveTimingWeather, compoundNameFromCode(), createInitialSimulation(), formatLapTime() (+6 more)

### Community 51 - "Test Coalescing / Telemetry"
Cohesion: 0.18
Nodes (6): fetch_with_coalescing(), _cacheable_telemetry(), get_telemetry_compare(), _compute(), get_telemetry_drivers(), SingleFlightCoalescingTests

### Community 52 - "Warm Cache / Test Coalescing"
Cohesion: 0.19
Nodes (7): get_advanced_cache_swr(), _fetch_races(), _fetch(), _fetch_standings(), _fetch(), main(), _warm_top_telemetry()

### Community 53 - "Race Details Service / Fastf1 Safe"
Cohesion: 0.17
Nodes (9): _compute(), has_rows(), safe_getattr(), _classified_status_label(), _compute_race_details(), format_lap_time(), process_practice_session(), results_are_finalised() (+1 more)

### Community 54 - "Package"
Cohesion: 0.12
Nodes (15): baseline-browser-mapping@^2.9.17, @tailwindcss/postcss@^4.3.3, typescript@^5.7.2, engines, node, name, overrides, source-map-js (+7 more)

### Community 55 - "Nextrace / Nextrace Test"
Cohesion: 0.23
Nodes (14): countdownTarget(), dayKey(), isFinished(), isOngoing(), NextRaceCandidate, RacePhase, ResolvedNextRace, resolveNextRace() (+6 more)

### Community 56 - "Tyrecompound / Tyrestrategy"
Cohesion: 0.18
Nodes (13): LiveCircuitMapProps, resolveStints(), TyreStrategy(), TyreStrategyProps, TimingRowProps, LiveTimingLine, LiveTimingStint, ALIAS_MAP (+5 more)

### Community 58 - "Landingpage / App"
Cohesion: 0.22
Nodes (9): App(), renderLanding(), App, LandingPage(), NextRacePanel(), NextRacePanelProps, StartLights(), tools (+1 more)

### Community 59 - "Racespage"
Cohesion: 0.28
Nodes (12): calcCountdownTime(), CURRENT_YEAR, FilterTabs(), LoadingSkeleton(), MiniCountdown(), MONTH_NAMES, MonthDivider(), parseRaceDate() (+4 more)

### Community 60 - "Canonical Circuits / Test Telemetry And"
Cohesion: 0.29
Nodes (5): get_canonical_circuit(), interpolate_canonical_coords(), _load_catalog(), _load_json(), _norm()

### Community 61 - "Circuit Map Service"
Cohesion: 0.29
Nodes (5): _apply_canonical_svg_geometry(), _candidates(), _load(), _normalize(), resolve_circuit()

### Community 63 - "Docker Compose"
Cohesion: 0.17
Nodes (12): container_name, depends_on, env_file, environment, expose, restart, volumes, redis (+4 more)

### Community 64 - "Race Details / Cache"
Cohesion: 0.29
Nodes (4): get_advanced_cache_with_meta(), get_race_details(), _schedule_background_refresh(), require_api_key()

### Community 65 - "Package / Eslint Config"
Cohesion: 0.18
Nodes (10): eslint@^9.36.0, eslint-plugin-react@^7.37.5, eslint-plugin-react-hooks@^5.2.0, globals@^16.4.0, typescript-eslint@^8.71.1, eslint, eslint-plugin-react, eslint-plugin-react-hooks (+2 more)

### Community 66 - "Manifest"
Cohesion: 0.20
Nodes (9): background_color, description, display, icons, name, orientation, short_name, start_url (+1 more)

### Community 67 - "Racespage Test"
Cohesion: 0.20
Nodes (7): IN_THREE_WEEKS, LAST_WEEK, NEXT_WEEKEND, now, RACE_DAY_CALENDAR, renderRacesPage(), TODAY

### Community 68 - "Docker Compose"
Cohesion: 0.22
Nodes (9): name, name, name, name, volumes, backend_cache, backend_logs, nginx_cache (+1 more)

### Community 69 - "Landingpage Test"
Cohesion: 0.22
Nodes (7): endOfToday, NEXT_WEEKEND, now, startOfToday, TODAY, TODAY_BEFORE_START, TODAY_STARTED

### Community 71 - "Docker Compose"
Cohesion: 0.25
Nodes (8): condition, backend, container_name, depends_on, ports, restart, volumes, frontend

### Community 72 - "Docker Compose"
Cohesion: 0.50
Nodes (8): healthcheck, healthcheck, interval, retries, start_period, test, timeout, healthcheck

### Community 73 - "Racetables Unclassified Position / Racetables"
Cohesion: 0.25
Nodes (4): TyreStrategyTable(), classifiedStrategy, unclassifiedStrategy, TyreStrategyEntry

### Community 74 - "Livetimingcopy / Livecircuit"
Cohesion: 0.39
Nodes (5): buildPreviewCircuit(), LIVE_TIMING_UNAVAILABLE_MESSAGE, LIVE_TIMING_UNAVAILABLE_TITLE, REAL_DATA_ONLY_NOTE, verifyTeamColorLookup()

### Community 75 - "Tsconfig Node"
Cohesion: 0.25
Nodes (7): compilerOptions, allowSyntheticDefaultImports, composite, module, moduleResolution, skipLibCheck, include

### Community 78 - "Docker Compose"
Cohesion: 0.29
Nodes (6): container_name, image, restart, volumes, services, redis

### Community 79 - "Docker Compose"
Cohesion: 0.38
Nodes (7): logging, logging, driver, options, max-file, max-size, logging

### Community 80 - "Package"
Cohesion: 0.29
Nodes (7): scripts, build, dev, lint, preview, test, typecheck

### Community 81 - "Countdowntimer / Countdowntimer Test"
Cohesion: 0.33
Nodes (4): CountdownTimer(), CountdownTimerProps, TimeLeft, UNIT_LABEL

### Community 82 - "Uselivetimingfeed / Config"
Cohesion: 0.33
Nodes (6): webSocketUrl(), EMPTY_DATA, LiveTimingConnectionStatus, LiveTimingFeed, UseLiveTimingSimulationResult, LiveTimingData

### Community 83 - "Docker Compose"
Cohesion: 0.40
Nodes (6): VITE_API_URL, build, args, context, dockerfile, build

### Community 84 - "Package / Vite Config"
Cohesion: 0.33
Nodes (4): vite@^7.1.7, @vitejs/plugin-react@^5.0.4, vite, @vitejs/plugin-react

### Community 87 - "Dashboardpage Test"
Cohesion: 0.40
Nodes (3): API_ERROR, PRE_SEASON, renderDashboard()

### Community 88 - "Trackdata / Trackdata Test"
Cohesion: 0.40
Nodes (3): countryCodes, TrackMapLookup, trackMaps

### Community 90 - "Package / Setuptests"
Cohesion: 0.50
Nodes (3): @testing-library/dom@^10.4.2, @testing-library/jest-dom@^7.0.1, @testing-library/dom

### Community 91 - "Favicon"
Cohesion: 0.67
Nodes (3): Analyziz Kerb & Monogram Favicon (favicon.svg), F1 Racing Red Slanted Kerb Slash (#e10600), Italicized 'A' Monogram Glyph (#eef0f2)

## Knowledge Gaps
- **43 isolated node(s):** `Core Backend Computation Pipelines (_compute_race_details & process_telemetry_compare)`, `Graphify Audit: Live Timing SignalR & View Transitions`, `Redis Caching & SlowAPI Rate Limiting Stack (redis 8.1.0, requests-cache 1.2.1, slowapi 0.1.10)`, `FastAPI & Uvicorn ASGI Runtime Stack (fastapi 0.150.0, uvicorn 0.37.0, pydantic 2.11.10)`, `Sentry, OpenTelemetry & Loguru Observability Stack (sentry-sdk 2.71.0, loguru 0.7.3, PyJWT 2.15.0)` (+38 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 715 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Main / Errorboundary` to `Championshipmath / Statspage`, `Sidebar / Routetransitions`, `Bingo / Bingopage`, `Api / F1`, `Data / Emptystate`, `Cornerdetails / Cornerdetailcard`, `Driverprofilepage / Profilesandcomparepages Test`, `Comparepage / Driverradarchart`, `Circuitpaths / Ghostracedata`, `Cornerlayout / Circuitcornermarkers`, `Teamradiosection / Teamradiosection Test`, `Racedetailpage / Raceminicomponents`, `Trackmap / Circuitvectorview`, `Telemetrytab Test / Telemetrytab`, `Simulatorpage Test / Animatednumber`, `Livecircuitmap / Livecircuitmap Test`, `Livetimingpage / Livetimingpage Test`, `Package`, `Telemetrychart / Speedchart`, `Racetables / Racetables Pending Results`, `Overlaylivepage / Track3d`, `Livetimingsimulation / Uselivetimingsimulation`, `Package`, `Tyrecompound / Tyrestrategy`, `Landingpage / App`, `Racespage`, `Countdowntimer / Countdowntimer Test`, `Uselivetimingfeed / Config`, `Package / Setuptests`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `Core Backend Computation Pipelines (_compute_race_details & process_telemetry_compare)`, `Graphify Audit: Live Timing SignalR & View Transitions`, `Redis Caching & SlowAPI Rate Limiting Stack (redis 8.1.0, requests-cache 1.2.1, slowapi 0.1.10)` to the rest of the system?**
  _43 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Livetiming / Test Live Timing` be split into smaller, more focused modules?**
  _Cohesion score 0.05786090005844535 - nodes in this community are weakly interconnected._
- **Why does `LiveTimingState` connect `Livetiming Service / Query 20261117 221013` to `Livetiming / Test Live Timing`, `Test Live Timing / Livetiming Service`, `Signalr Parsers / Livetiming Service`, `Signalr Parsers / Test Services Unit`, `Test Live Timing / Limiter`, `Signalr Parsers / Livetiming Service`, `Livetiming Service / Test Live Timing`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._
- **Should `Championshipmath / Statspage` be split into smaller, more focused modules?**
  _Cohesion score 0.0771478667445938 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `Circuitcornermarkers Test / Circuitcorners` to `Championshipmath / Statspage`, `Main / Errorboundary`, `Sidebar / Routetransitions`, `Bingo / Bingopage`, `Api / F1`, `Data / Emptystate`, `Cornerdetails / Cornerdetailcard`, `Driverprofilepage / Profilesandcomparepages Test`, `Comparepage / Driverradarchart`, `Circuitpaths / Ghostracedata`, `Teamradiosection / Teamradiosection Test`, `Racedetailpage / Raceminicomponents`, `Trackmap / Circuitvectorview`, `Telemetrytab Test / Telemetrytab`, `Simulatorpage Test / Animatednumber`, `Livecircuitmap / Livecircuitmap Test`, `Livetimingpage / Livetimingpage Test`, `Package`, `Telemetrychart / Speedchart`, `Racetables / Racetables Pending Results`, `Overlaylivepage / Track3d`, `Livetimingsimulation / Uselivetimingsimulation`, `Package`, `Nextrace / Nextrace Test`, `Racespage Test`, `Landingpage Test`, `Racetables Unclassified Position / Racetables`, `Livetimingcopy / Livecircuit`, `Countdowntimer / Countdowntimer Test`, `Dashboardpage Test`, `Trackdata / Trackdata Test`, `Package / Setuptests`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `Main / Errorboundary` be split into smaller, more focused modules?**
  _Cohesion score 0.061495457721872815 - nodes in this community are weakly interconnected._