# DESIGN.md - Analyziz F1 Telemetry & Timing Identity

## Product Identity & Mood
Analyziz is a Formula 1 pit-wall timing, lap telemetry, and championship analysis web application for motorsport fans and sim/data enthusiasts. Its visual language draws from FIA broadcast timing towers and race-engineering consoles: dark matte tarmac surfaces that let multi-driver telemetry traces, tyre compound badges, and live sector deltas read cleanly without visual clutter.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 2

## Design Read
Reading this as: motorsport telemetry and live-timing web application for Formula 1 fans and race analysts, in a broadcast timing-tower language, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

## Core Palette (R-29, R-25)
- **Tarmac Base (`#08090b`) & Graphite Surfaces (`#0b0d10`, `#13161b`)**: Dark neutral ground keeps high-density lap charts, track maps, and constructor liveries legible without halation.
- **Chalk Primary Text (`#eef0f2`, 17.44:1 on tarmac)**: High-contrast off-white prevents pure-white glare across dense numeric timing tables.
- **Slate Secondary Text (`#a7adb6` / `#8b939f` / `#848d9a`, >= 5.8:1 on all dark cards)**: Meets WCAG AA 4.5:1 for 11px-14px column headers, timestamps, and unit labels.
- **Kerb Red Accent (`#e10600` surface fill / `#ff6152` text accent, 6.72:1 on tarmac)**: Single brand accent reserved for primary actions, active route markers, and focus rings.
- **Semantic Motorsport Signals**: FIA flag states (green `#22c55e`, yellow `#eab308`, red `#ef4444`), purple fastest-sector markers (`#c084fc`), and official Pirelli compound badges (`S` red, `M` yellow, `H` chalk, `I` green, `W` blue) carry real domain state rather than decoration.

## Typography (R-06)
- **Titillium Web (`--font-sans`)**: Geometric humanist typeface with wide open counters suited to high-speed numeric scanning; `font-variant-numeric: tabular-nums` is enforced globally on `body` so lap times, intervals, speeds, and countdowns never jitter.
- **Italic Display Headings**: Heavy italic display titles echo motorsport timing graphics while body copy, controls, and timing tables remain upright for effortless reading.

## Identity Motif & Composition (R-05, R-20, R-31)
- **Skewed Red Kerb Mark (`-skew-x-12 bg-red-600`)**: One repeated geometric mark in the wordmark, Pit Wall header, and active navigation rail that anchors the brand without stock icons or glowing orbs.
- **FIA Start Lights (Landing Hero)**: Five sequential red pods that extinguish together once on arrival, giving the entry page one purposeful motorsport moment before staying calm.
- **Decision-First Screens**: Each route centers on the primary analytical question (next race & title fight on Dashboard, live gap/stint tower + FIA weather & clock on Live Timing, synchronized distance traces on Telemetry, round-by-round podium math on Simulator).
- **View Transitions & Route Choreography (`MOTION 2`)**:
  - Lateral sibling switches (Sidebar tabs) use staggered optical cross-fades (`140ms` exit / `200ms` enter) without vertical bounce or scale transforms that break `position: fixed` overlays.
  - Hierarchical drill-downs (`/` -> `/races` -> `/race/:year/:round`, `/drivers` -> `/driver/:id`, `/teams` -> `/team/:id`) use directional `nav-forward` / `nav-back` horizontal glides (`300ms`).
  - Persistent chrome (`Sidebar`, `MobileHeader`, `SiteFooter`) is isolated with `view-transition-name` and the backdrop-blur snapshot workaround so navigation chrome never flickers.
  - Lazy route chunks preload on link hover/focus so transitions complete without skeleton flashes, and all motion collapses to `0s` under `prefers-reduced-motion: reduce`.
- **Restraint Rules**:
  - Why dark mode fixed: Telemetry overlays (10 simultaneous constructor line colors + purple/green/yellow mini-sector codes) require a dark ground to maintain 3:1 series contrast.
  - Why cards and tables: Tables hold comparative timing rows; bordered graphite panels group synchronized chart controls with their canvas.
  - Why real numbers only: Stint history shows official Pirelli compound sequences, lap counts, and new/used flags rather than invented wear percentages.
