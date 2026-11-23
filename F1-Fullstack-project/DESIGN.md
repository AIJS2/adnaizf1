# Design System: Adnaiz F1 Broadcast Timing Console

> **Intent & Reference:** Crisp, flat matte Formula 1 broadcast timing tower and pit-wall monitor modeled after [OverlayLivePage.tsx](file:///C:/Users/admminbaru/Documents/adnaizf1/F1-Fullstack-project/frontend/src/pages/OverlayLivePage.tsx). Every element earns its pixel through data clarity and scannable hierarchy—never decorative sci-fi HUD chrome.

## 1. Visual Dials
- **ENERGY 2** — High signal-to-noise ratio: matte dark surfaces, hairline 1px divisions, zero neon glow halos or ambient fog.
- **RHYTHM 2** — Structured asymmetric broadcast splits and dense tabular tables separated by thin 1px hairlines rather than nested boxes.
- **MOTION 1** — Fast, purposeful transitions (`150ms–200ms`) and View Transitions only; zero ambient hover float, pulsing badges without live state, or scanlines.

## 2. Color Tokens
- **Tarmac (Page Base):** `#08090b`
- **Graphite Matte Panels:** `#0b0d10` / `#13161b` / `bg-neutral-950`
- **Chalk (Primary Text):** `#eef0f2`
- **Muted Labels / Meta:** `#9ca3af` (`text-neutral-400`) / `#6b7280` (`text-neutral-500`)
- **Kerb Red (Primary Accent):** `#e10600` (`bg-red-600`)
- **Hairline Borders:** `rgba(255, 255, 255, 0.10)` (`border-white/10`), `rgba(255, 255, 255, 0.07)` (`divide-white/[0.07]`)
- **Domain Accents:** Official F1 constructor colors, Pirelli tyre compound colors (Soft red, Medium yellow, Hard white, Inter green, Wet blue), and FIA track status colors (Green, Yellow, SC/VSC, Red).

## 3. Typography
- **Primary & Display:** `Titillium Web`, sans-serif.
- **Numeric Precision:** `font-variant-numeric: tabular-nums` (`tabular-nums`) required on all standings, lap times, sector splits, intervals, countdowns, and statistics.
- **Hierarchy:** Tight uppercase tracking (`tracking-wider` / `tracking-widest`) strictly on functional column headers and section dividers; normal contrast and readable scale on body/data rows.

## 4. Surfaces, Geometry & Anti-Slop Rules
- **Sharp Broadcast Geometry:** Use `rounded-none`, `rounded-xs`, or `rounded-sm` on panels, buttons, inputs, tables, and modals. Reserve `rounded-full` strictly for circular Pirelli tyre compound badges and real live feed status dots.
- **No Card-itis:** Never nest rounded cards inside rounded cards. Separate rows and metrics with `border-white/10` / `divide-white/[0.07]` hairlines instead of floating inner boxes.
- **Matte Surfaces Only:** Do not use `backdrop-blur` on static content panels, sidebars, or drawers; do not apply ambient `box-shadow` glow halos, radial background fog, `pit-grid-bg`, or decorative 1px/2px gradient stripes.
- **No Telemetry Theater:** Forbidden decorative labels (`CH-01`, `Pit Wall Console`, `Telemetry Link Interrupted`, `Pit Wall Telemetry Standby`, or empty micro-badges). Every badge or indicator must represent real data or interactive control state.
- **Signature Mark:** Skewed kerb-red bar (`-skew-x-12 bg-red-600`) paired cleanly with primary headings and the `Analyziz` wordmark without drop-shadow glow.
- **Motion & View Transitions:** Respect `prefers-reduced-motion: reduce`; keep persistent sidebar and top solid kerb-red route progress pulse clean and understated.
