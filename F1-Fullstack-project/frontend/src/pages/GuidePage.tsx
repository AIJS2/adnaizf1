import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useInView } from 'react-intersection-observer';
import {
  Activity,
  BarChart2,
  Calculator,
  ChevronRight,
  Flag,
  GitCompare,
} from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface GuideSectionProps {
  id: string;
  index: string;
  title: string;
  action?: { to: string; label: string; icon: React.ReactNode };
  setActiveSection: (id: string) => void;
  children: React.ReactNode;
}

const GuideSection: React.FC<GuideSectionProps> = ({
  id,
  index,
  title,
  action,
  setActiveSection,
  children,
}) => {
  const { ref, inView } = useInView({
    threshold: 0.25,
    rootMargin: '-15% 0px -50% 0px',
  });

  useEffect(() => {
    if (inView) setActiveSection(id);
  }, [inView, id, setActiveSection]);

  return (
    <section id={id} ref={ref} className="scroll-mt-24 pit-panel rounded-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10 bg-[#08090b]">
        <div className="flex items-baseline gap-3 min-w-0">
          <span className="text-xs font-mono font-black uppercase tracking-widest text-red-400 tabular-nums shrink-0">
            {index}
          </span>
          <h2 className="text-lg sm:text-xl font-black italic uppercase tracking-tight text-chalk pr-1.5">
            {title}
          </h2>
        </div>
        {action && (
          <Link
            to={action.to}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-xs border border-white/15 bg-[#0b0d10] hover:bg-[#13161b] hover:border-white/30 active:bg-neutral-800 text-xs font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
          >
            {action.icon}
            <span>{action.label}</span>
          </Link>
        )}
      </div>

      <div className="px-5 sm:px-6 py-5 text-sm text-neutral-200 leading-relaxed space-y-4">
        {children}
      </div>
    </section>
  );
};

const NAV_ITEMS = [
  {
    id: 'race-progression',
    label: 'Race Progression',
    sublabel: 'Gap-to-leader trace & pit windows',
  },
  {
    id: 'telemetry',
    label: 'Lap Telemetry',
    sublabel: 'Delta, speed, throttle & gear',
  },
  {
    id: 'speed-sectors',
    label: 'Speed & Sectors',
    sublabel: 'Ideal lap & FIA speed traps',
  },
  {
    id: 'tyre-strategy',
    label: 'Tyre Strategy',
    sublabel: 'Pirelli compounds & stint lengths',
  },
  {
    id: 'simulator',
    label: 'Championship Sim',
    sublabel: 'FIA points & countback',
  },
] as const;

const TIMING_CODES = [
  { code: 'DNF', label: 'Did not finish', tone: 'text-red-400' },
  { code: 'DNS', label: 'Did not start', tone: 'text-amber-300' },
  { code: 'SC', label: 'Safety Car deployed', tone: 'text-yellow-300' },
  { code: 'VSC', label: 'Virtual Safety Car', tone: 'text-yellow-300' },
  { code: 'AERO', label: 'Active Aero (Straight / Corner)', tone: 'text-emerald-300' },
  { code: 'OT', label: 'Overtake Mode (<1.0s boost)', tone: 'text-cyan-300' },
  { code: 'FL', label: 'Fastest lap of the race', tone: 'text-purple-300' },
] as const;

const GP_POINTS = [
  { pos: 'P1', pts: '25' },
  { pos: 'P2', pts: '18' },
  { pos: 'P3', pts: '15' },
  { pos: 'P4', pts: '12' },
  { pos: 'P5', pts: '10' },
  { pos: 'P6', pts: '8' },
  { pos: 'P7', pts: '6' },
  { pos: 'P8', pts: '4' },
  { pos: 'P9', pts: '2' },
  { pos: 'P10', pts: '1' },
] as const;

const PIRELLI_COMPOUNDS = [
  { name: 'Soft', ring: 'border-red-500 bg-red-500/20', note: 'Peak grip, shortest stint window' },
  { name: 'Medium', ring: 'border-yellow-400 bg-yellow-400/20', note: 'Balanced race pace & wear' },
  { name: 'Hard', ring: 'border-white bg-white/15', note: 'Lowest degradation, long stints' },
  { name: 'Inter', ring: 'border-emerald-500 bg-emerald-500/20', note: 'Damp track, light standing water' },
  { name: 'Wet', ring: 'border-blue-500 bg-blue-500/20', note: 'Heavy rain, maximum water dispersal' },
] as const;

const GuidePage: React.FC = () => {
  useDocumentTitle('Field Guide');
  const [activeSection, setActiveSection] = useState<string>('race-progression');

  return (
    <div className="min-h-screen bg-tarmac text-chalk font-sans">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        {/* COMMAND HEADER */}
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div>
              <span className="pit-kicker text-red-400 block mb-1.5">
                REFERENCE MANUAL · TIMING & TELEMETRY
              </span>
              <div className="flex items-center gap-3">
                <span className="h-7 w-2 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-black italic uppercase tracking-tight text-chalk pr-1.5">
                  Field <span className="text-red-500 pr-1">Guide</span>
                </h1>
              </div>
              <p className="mt-2.5 text-xs sm:text-sm text-neutral-300 max-w-2xl leading-relaxed">
                How to read timing towers, lap-by-lap gap traces, synchronized telemetry channels, Pirelli tyre stints, and FIA championship math across Analyziz. All historical and live views pull directly from FastF1 and OpenF1 session feeds.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Link
                to="/races"
                className="inline-flex h-11 items-center gap-2 px-4 rounded-xs bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                <Flag size={14} aria-hidden="true" />
                <span>Race Calendar</span>
              </Link>
              <Link
                to="/live"
                className="inline-flex h-11 items-center gap-2 px-4 rounded-xs border border-white/15 bg-[#08090b] hover:bg-[#13161b] hover:border-white/30 active:bg-neutral-800 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
              >
                <Activity size={14} className="text-red-400" aria-hidden="true" />
                <span>Live Timing</span>
              </Link>
            </div>
          </div>
        </header>

        {/* ASYMMETRIC BROADCAST SPLIT */}
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
          {/* LEFT: STICKY INDEX & TIMING CODES */}
          <div className="lg:sticky lg:top-6 space-y-4">
            <nav aria-label="Guide sections" className="pit-panel rounded-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 bg-[#08090b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-[0.18em] text-neutral-300">
                  Contents
                </span>
                <span className="text-[11px] font-mono font-bold text-neutral-400 tabular-nums">
                  0{NAV_ITEMS.length} sections
                </span>
              </div>
              <ul className="divide-y divide-white/[0.07]">
                {NAV_ITEMS.map((item, idx) => {
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        onClick={() => setActiveSection(item.id)}
                        aria-current={isActive ? 'location' : undefined}
                        className={`group flex min-h-12 items-center gap-3 px-4 py-2.5 border-l-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red-500 ${
                          isActive
                            ? 'border-l-red-600 bg-[#13161b] text-chalk'
                            : 'border-l-transparent text-neutral-300 hover:bg-white/[0.03] active:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <span
                          className={`text-xs font-mono font-black tabular-nums w-5 shrink-0 ${
                            isActive ? 'text-red-400' : 'text-neutral-400 group-hover:text-neutral-300'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="flex-1 min-w-0">
                          <span className="block text-xs font-bold leading-snug">{item.label}</span>
                          <span className="block text-[11px] text-neutral-400 leading-snug truncate">
                            {item.sublabel}
                          </span>
                        </div>
                        <ChevronRight
                          size={14}
                          className={`shrink-0 transition-colors ${
                            isActive ? 'text-red-400' : 'text-neutral-400 group-hover:text-neutral-200'
                          }`}
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* TIMING TOWER ABBREVIATIONS */}
            <aside aria-label="Timing abbreviations" className="pit-panel rounded-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 bg-[#08090b]">
                <h2 className="text-[11px] font-black uppercase tracking-[0.18em] text-neutral-300">
                  Timing Tower Codes
                </h2>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 divide-y divide-white/[0.07]">
                {TIMING_CODES.map(({ code, label, tone }) => (
                  <div key={code} className="flex items-baseline gap-3 px-4 py-2">
                    <dt className={`text-xs font-mono font-black w-11 shrink-0 tabular-nums ${tone}`}>
                      {code}
                    </dt>
                    <dd className="text-xs text-neutral-300 leading-snug">{label}</dd>
                  </div>
                ))}
              </dl>
            </aside>
          </div>

          {/* RIGHT: DOCUMENT SECTIONS */}
          <div className="space-y-6 min-w-0">
            {/* 01: RACE PROGRESSION */}
            <GuideSection
              id="race-progression"
              index="01"
              title="Race Progression Chart (Gap to Leader)"
              action={{
                to: '/races',
                label: 'Select a Round',
                icon: <Flag size={13} aria-hidden="true" />,
              }}
              setActiveSection={setActiveSection}
            >
              <p>
                Available on every completed round in <strong className="text-white">Race Details</strong>, the Race Progression chart plots the cumulative time gap in seconds between each car and the race leader on every lap. Reading the slope of a driver&apos;s trace exposes tyre degradation, clean-air pace, and pit stop windows immediately.
              </p>

              <div className="border border-white/10 bg-[#08090b] divide-y divide-white/[0.07]">
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 sm:gap-4 px-4 py-3">
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-red-300">
                    Line Sloping Up
                  </span>
                  <span className="text-xs text-neutral-300">
                    Losing time to the leader due to tyre wear, traffic, or managing temperatures.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 sm:gap-4 px-4 py-3">
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-emerald-300">
                    Line Sloping Down
                  </span>
                  <span className="text-xs text-neutral-300">
                    Closing the gap on fresher rubber or clear air after exiting traffic.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 sm:gap-4 px-4 py-3">
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-cyan-300">
                    Sharp Vertical Spike
                  </span>
                  <span className="text-xs text-neutral-300">
                    Pit-lane loss (typically 20 to 25 seconds under green-flag conditions, roughly half under SC or VSC).
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 sm:gap-4 px-4 py-3">
                  <span className="text-xs font-mono font-black uppercase tracking-wider text-neutral-200">
                    Horizontal Trace
                  </span>
                  <span className="text-xs text-neutral-300">
                    Matching the leader&apos;s lap times tenth for tenth and holding a steady interval.
                  </span>
                </div>
              </div>

              <div className="border-l-2 border-l-red-600 bg-[#08090b] px-4 py-3">
                <p className="text-xs font-black uppercase tracking-wider text-chalk mb-1">
                  Spotting an Undercut
                </p>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  When a chasing driver pits first, their trace jumps upward by the pit-lane delta and then angles sharply downward on fresh tyres while the rival staying out continues drifting upward on worn rubber. If the two traces cross when the second car pits, the undercut succeeded.
                </p>
              </div>
            </GuideSection>

            {/* 02: LAP TELEMETRY */}
            <GuideSection
              id="telemetry"
              index="02"
              title="Lap Telemetry Analysis"
              action={{
                to: '/compare',
                label: 'Compare Drivers',
                icon: <GitCompare size={13} aria-hidden="true" />,
              }}
              setActiveSection={setActiveSection}
            >
              <p>
                Open the <strong className="text-white">Telemetry</strong> tab on any completed Grand Prix or use <strong className="text-white">Driver Compare</strong> to overlay fastest-lap channels meter by meter from the start/finish line. Scrubbing across track distance locks all four traces to the same circuit coordinate.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 border border-white/10 bg-[#08090b] divide-y divide-white/[0.07]">
                <div className="p-4 sm:border-r sm:border-white/[0.07]">
                  <span className="block text-xs font-mono font-black uppercase tracking-wider text-chalk mb-1">
                    01 · Delta Time (s)
                  </span>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Cumulative time gained or lost relative to the reference driver at every meter around the lap. Steep steps pinpoint the exact braking zone or exit where a gap opens.
                  </p>
                </div>
                <div className="p-4">
                  <span className="block text-xs font-mono font-black uppercase tracking-wider text-chalk mb-1">
                    02 · Speed Trace (km/h)
                  </span>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Compares braking initiation points, minimum mid-corner apex speed, and end-of-straight speed under Straight Mode Active Aero.
                  </p>
                </div>
                <div className="p-4 sm:border-r sm:border-white/[0.07]">
                  <span className="block text-xs font-mono font-black uppercase tracking-wider text-chalk mb-1">
                    03 · Throttle &amp; Brake (%)
                  </span>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Exposes confidence on corner exit, hesitation over kerbs, trail-braking depth, and lift-and-coast fuel or energy management.
                  </p>
                </div>
                <div className="p-4">
                  <span className="block text-xs font-mono font-black uppercase tracking-wider text-chalk mb-1">
                    04 · Gear Selection
                  </span>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    Shows where a driver short-shifts up a gear early to limit wheelspin in traction zones versus holding a lower gear for rotation.
                  </p>
                </div>
              </div>
            </GuideSection>

            {/* 03: SPEED & SECTORS */}
            <GuideSection
              id="speed-sectors"
              index="03"
              title="Speed & Sectors Matrix"
              setActiveSection={setActiveSection}
            >
              <p>
                The <strong className="text-white">Speed &amp; Sectors</strong> view combines each driver&apos;s best Sector 1, Sector 2, and Sector 3 splits into a theoretical <strong className="text-white">Ideal Lap</strong> and compares it against their Actual Fastest Lap to show how much time was left on the table.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 border border-white/10 bg-[#08090b] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-black uppercase tracking-wider text-purple-300">
                      Purple Sector
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300">
                    Fastest split set by any driver across the entire session.
                  </p>
                </div>
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                      Green Sector
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300">
                    Driver&apos;s personal best split in that sector, slower than the overall session benchmark.
                  </p>
                </div>
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Yellow Sector
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300">
                    Slower than that driver&apos;s own personal best earlier in the session.
                  </p>
                </div>
              </div>

              <p className="text-xs text-neutral-300">
                Speed-trap figures come from the official FIA timing loop fixed near the end of the main straight; they measure speed at that exact detection line rather than absolute peak speed anywhere on the circuit.
              </p>
            </GuideSection>

            {/* 04: TYRE STRATEGY */}
            <GuideSection
              id="tyre-strategy"
              index="04"
              title="Tyre Strategy & Stint Timelines"
              setActiveSection={setActiveSection}
            >
              <p>
                Horizontal stint timelines plot every compound fitted from lights out to the chequered flag, showing starting tyre choices, stint lengths, and pit stop lap numbers side by side across the finishing order.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 border border-white/10 bg-[#08090b] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
                {PIRELLI_COMPOUNDS.map((c) => (
                  <div key={c.name} className="p-3.5 flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 w-3.5 h-3.5 rounded-full border-2 shrink-0 ${c.ring}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="block text-xs font-black uppercase tracking-wider text-chalk">
                        {c.name}
                      </span>
                      <span className="block text-[11px] text-neutral-400 leading-snug mt-0.5">
                        {c.note}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 border border-white/10 bg-[#08090b] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
                <div className="p-4">
                  <span className="block text-xs font-black uppercase tracking-wider text-chalk mb-1">
                    Stint Bar Width
                  </span>
                  <p className="text-xs text-neutral-300">
                    Proportional to the number of laps completed on that set of tyres before pitting or finishing.
                  </p>
                </div>
                <div className="p-4">
                  <span className="block text-xs font-black uppercase tracking-wider text-chalk mb-1">
                    Stint Break Dividers
                  </span>
                  <p className="text-xs text-neutral-300">
                    Each split between bars marks the exact lap number a pit stop took place, making undercut and Safety Car stops easy to align across rivals.
                  </p>
                </div>
              </div>
            </GuideSection>

            {/* 05: CHAMPIONSHIP SIMULATOR */}
            <GuideSection
              id="simulator"
              index="05"
              title="Championship Simulator"
              action={{
                to: '/simulator',
                label: 'Open Simulator',
                icon: <Calculator size={13} aria-hidden="true" />,
              }}
              setActiveSection={setActiveSection}
            >
              <p>
                The <strong className="text-white">Championship Simulator</strong> loads current official WDC and WCC standings alongside remaining scheduled rounds so you can assign podiums and Sprint winners to test title clinch math.
              </p>

              <div>
                <span className="block text-[11px] font-mono font-black uppercase tracking-[0.18em] text-neutral-400 mb-2">
                  FIA Grand Prix Points Scale (Top 10)
                </span>
                <div className="grid grid-cols-5 sm:grid-cols-10 border border-white/10 bg-[#08090b] divide-x divide-y sm:divide-y-0 divide-white/[0.07] tabular-nums">
                  {GP_POINTS.map(({ pos, pts }) => (
                    <div key={pos} className="py-2.5 px-2 text-center">
                      <span className="block text-[11px] font-mono font-bold text-neutral-400">
                        {pos}
                      </span>
                      <span className="block text-sm font-black text-chalk mt-0.5">{pts}</span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-xs text-neutral-300 leading-relaxed">
                Sprint rounds award points to the top eight finishers (<strong className="text-white tabular-nums">8-7-6-5-4-3-2-1</strong>). Under FIA Sporting Regulations there is no bonus point for Fastest Lap, and tied championship totals are broken by FIA countback starting from Grand Prix wins, second places, and third places downward.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to="/simulator"
                  className="inline-flex h-11 items-center gap-2 px-4 rounded-xs bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                >
                  <Calculator size={14} aria-hidden="true" />
                  <span>Open Simulator</span>
                </Link>
                <Link
                  to="/stats"
                  className="inline-flex h-11 items-center gap-2 px-4 rounded-xs border border-white/15 bg-[#08090b] hover:bg-[#13161b] hover:border-white/30 active:bg-neutral-800 text-chalk text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                >
                  <BarChart2 size={14} className="text-neutral-300" aria-hidden="true" />
                  <span>View Standings</span>
                </Link>
              </div>
            </GuideSection>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GuidePage;
