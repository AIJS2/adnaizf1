import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useInView } from 'react-intersection-observer';
import {
  BookOpen,
  Flag,
  Activity,
  Calculator,
  Database,
  BarChart2,
  Zap,
  GitCommitVertical,
  AlertCircle,
  ChevronRight,
  Gauge,
  ArrowUp,
  ArrowDown,
  TrendingUp,
  Timer,
  Circle,
  Radio,
} from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface GuideSectionProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  setActiveSection: (id: string) => void;
  children: React.ReactNode;
}

const GuideSection: React.FC<GuideSectionProps> = ({ id, title, icon, accentColor, setActiveSection, children }) => {
  const { ref, inView } = useInView({
    threshold: 0.25,
    rootMargin: '-15% 0px -50% 0px',
  });

  useEffect(() => {
    if (inView) setActiveSection(id);
  }, [inView, id, setActiveSection]);

  return (
    <section id={id} ref={ref} className="scroll-mt-28 group">
      <div className="relative rounded-xl border border-neutral-800/60 bg-neutral-900/40 backdrop-blur-sm overflow-hidden transition-all duration-300 hover:border-neutral-700/60">
        {/* Left accent bar */}
        <div className={`absolute left-0 top-0 bottom-0 w-[3px] ${accentColor}`} />

        {/* Section header */}
        <div className="flex items-center gap-4 px-6 pt-6 pb-5 border-b border-neutral-800/50">
          <div className={`w-10 h-10 rounded-lg bg-neutral-800/80 border border-neutral-700/50 flex items-center justify-center shrink-0`}>
            {icon}
          </div>
          <div>
            <span className="block text-[9px] font-black uppercase tracking-[0.22em] text-neutral-500 mb-0.5">Field Guide</span>
            <h2 className="text-lg font-black uppercase tracking-tight text-white">{title}</h2>
          </div>
        </div>

        {/* Content */}
        <div className="px-6 py-5 text-sm text-neutral-300 leading-relaxed space-y-4">
          {children}
        </div>
      </div>
    </section>
  );
};

// Tyre compound dot component
const TyreDot: React.FC<{ compound: string; color: string }> = ({ compound, color }) => (
  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-neutral-900 border border-neutral-800">
    <span className={`w-3 h-3 rounded-full ${color}`} aria-hidden="true" />
    <span className="text-xs font-bold text-neutral-200">{compound}</span>
  </div>
);

// Reading key card component
const ReadingKey: React.FC<{ icon: React.ReactNode; color: string; title: string; desc: string }> = ({ icon, color, title, desc }) => (
  <div className={`flex items-start gap-3 p-3 rounded-lg bg-neutral-900/70 border ${color}`}>
    <span className="mt-0.5 shrink-0">{icon}</span>
    <div>
      <span className="block text-xs font-black text-white mb-0.5">{title}</span>
      <span className="text-[11px] text-neutral-400 leading-relaxed">{desc}</span>
    </div>
  </div>
);

// Metric card component
const MetricCard: React.FC<{ color: string; dotColor: string; title: string; desc: string }> = ({ dotColor, title, desc }) => (
  <div className="bg-neutral-900/60 border border-neutral-800 rounded-lg p-4">
    <div className="flex items-center gap-2 mb-1.5">
      <span className={`w-2 h-2 rounded-full ${dotColor}`} aria-hidden="true" />
      <span className="text-xs font-black text-white">{title}</span>
    </div>
    <p className="text-[11px] text-neutral-400 leading-relaxed">{desc}</p>
  </div>
);

const GuidePage = () => {
  useDocumentTitle('Field Guide');
  const [activeSection, setActiveSection] = useState('race-progression');
  const contentRef = useRef<HTMLDivElement>(null);

  const navItems = [
    {
      id: 'race-progression',
      label: 'Race Progression',
      sublabel: 'Gap to Leader Chart',
      icon: <TrendingUp size={14} aria-hidden="true" />,
      accentColor: 'bg-orange-500',
      textColor: 'text-orange-400',
    },
    {
      id: 'telemetry',
      label: 'Lap Telemetry',
      sublabel: 'Speed, Throttle & Delta',
      icon: <GitCommitVertical size={14} aria-hidden="true" />,
      accentColor: 'bg-blue-500',
      textColor: 'text-blue-400',
    },
    {
      id: 'speed-sectors',
      label: 'Speed & Sectors',
      sublabel: 'Matrix & Speed Traps',
      icon: <Flag size={14} aria-hidden="true" />,
      accentColor: 'bg-violet-500',
      textColor: 'text-violet-400',
    },
    {
      id: 'tyre-strategy',
      label: 'Tyre Strategy',
      sublabel: 'Compounds & Stint Data',
      icon: <AlertCircle size={14} aria-hidden="true" />,
      accentColor: 'bg-neutral-400',
      textColor: 'text-neutral-300',
    },
    {
      id: 'simulator',
      label: 'Championship Sim',
      sublabel: 'What-If Scenarios',
      icon: <Calculator size={14} aria-hidden="true" />,
      accentColor: 'bg-emerald-500',
      textColor: 'text-emerald-400',
    },
  ];

  return (
    <div className="bg-neutral-950 min-h-screen text-white">

      {/* ═══════════════════════════════════════
          HEADER RIBBON
      ═══════════════════════════════════════ */}
      <div className="relative border-b border-neutral-800/70 bg-neutral-950/95 backdrop-blur-xl overflow-hidden">
        {/* Ambient glow */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-[400px] h-[180px] bg-orange-600/5 blur-[80px] rounded-full" />
        </div>

        <div className="relative max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[10px] font-black uppercase tracking-widest mb-4">
                <BookOpen size={12} aria-hidden="true" /> Documentation
              </div>
              <h1 className="text-3xl sm:text-4xl xl:text-5xl font-black tracking-tight text-white uppercase mb-2">
                Field <span className="text-red-500">Guide</span>
              </h1>
              <p className="text-neutral-400 text-sm max-w-xl leading-relaxed">
                How to read every timing tower, telemetry trace, strategy timeline, and championship calculator across Analyziz.
              </p>
            </div>

            {/* Quick stat strip */}
            <div className="flex items-center gap-4 shrink-0">
              <div className="text-center">
                <span className="block text-lg font-black text-white tabular-nums font-mono">5</span>
                <span className="block text-[9px] font-bold uppercase tracking-widest text-neutral-500">Sections</span>
              </div>
              <div className="w-px h-8 bg-neutral-800" />
              <div className="text-center">
                <span className="block text-lg font-black text-cyan-400 tabular-nums font-mono">FastF1</span>
                <span className="block text-[9px] font-bold uppercase tracking-widest text-neutral-500">Data Source</span>
              </div>
              <div className="w-px h-8 bg-neutral-800" />
              <div className="text-center">
                <span className="block text-lg font-black text-emerald-400 tabular-nums font-mono">OpenF1</span>
                <span className="block text-[9px] font-bold uppercase tracking-widest text-neutral-500">Live Feed</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════
          SPLIT-PANE LAYOUT
      ═══════════════════════════════════════ */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] xl:grid-cols-[300px_1fr] gap-8 items-start">

          {/* ── LEFT: STICKY NAV RAIL ── */}
          <div className="lg:sticky lg:top-6 xl:top-8 space-y-3">

            {/* Section navigator */}
            <nav aria-label="Guide sections" className="rounded-xl border border-neutral-800/60 bg-neutral-900/50 backdrop-blur-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-800/50 flex items-center gap-2">
                <BarChart2 size={13} className="text-red-500" aria-hidden="true" />
                <span className="text-[9px] font-black uppercase tracking-[0.22em] text-neutral-400">Sections</span>
                <span className="ml-auto text-[9px] font-mono text-neutral-600">{navItems.length} topics</span>
              </div>
              <ul className="p-2 space-y-0.5">
                {navItems.map((item, idx) => {
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-bold transition-all duration-150 ${
                          isActive
                            ? 'bg-neutral-800/80 text-white border border-neutral-700/50'
                            : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40 border border-transparent'
                        }`}
                      >
                        {/* Number */}
                        <span className={`text-[9px] font-mono w-4 shrink-0 ${isActive ? item.textColor : 'text-neutral-600 group-hover:text-neutral-500'}`}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {/* Icon */}
                        <span className={`shrink-0 ${isActive ? item.textColor : 'text-neutral-500 group-hover:text-neutral-400'}`}>
                          {item.icon}
                        </span>
                        {/* Labels */}
                        <div className="flex-1 min-w-0">
                          <span className="block leading-none mb-0.5">{item.label}</span>
                          <span className={`block text-[9px] font-normal leading-none ${isActive ? 'text-neutral-400' : 'text-neutral-600'}`}>
                            {item.sublabel}
                          </span>
                        </div>
                        {/* Active indicator */}
                        {isActive && <ChevronRight size={12} className={`shrink-0 ${item.textColor}`} aria-hidden="true" />}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Data pipeline info card */}
            <div className="rounded-xl border border-neutral-800/60 bg-neutral-900/40 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Database size={12} className="text-cyan-400" aria-hidden="true" />
                <span className="text-[9px] font-black uppercase tracking-[0.22em] text-neutral-400">Data Pipeline</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed mb-3">
                Race results, telemetry traces, and live timing read official FastF1 and OpenF1 feeds. What-if tools are clearly labelled when active.
              </p>
              <Link
                to="/live"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/25 bg-cyan-500/8 text-[10px] font-black uppercase tracking-wider text-cyan-300 hover:border-cyan-400/50 hover:text-white transition-all"
              >
                <Activity size={11} /> Open Live Timing <ChevronRight size={11} />
              </Link>
            </div>

            {/* Quick cheat sheet */}
            <div className="rounded-xl border border-neutral-800/60 bg-neutral-900/40 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={12} className="text-amber-400" aria-hidden="true" />
                <span className="text-[9px] font-black uppercase tracking-[0.22em] text-neutral-400">Quick Codes</span>
              </div>
              <div className="space-y-1.5">
                {[
                  { code: 'DNF', label: 'Did Not Finish', color: 'text-red-400' },
                  { code: 'DNS', label: 'Did Not Start', color: 'text-orange-400' },
                  { code: 'SC', label: 'Safety Car', color: 'text-yellow-400' },
                  { code: 'VSC', label: 'Virtual Safety Car', color: 'text-yellow-300' },
                  { code: 'AERO', label: 'Active Aero (Straight / Corner Mode)', color: 'text-emerald-400' },
                  { code: 'OT', label: 'Overtake Mode (<1.0s boost, replaced DRS)', color: 'text-cyan-400' },
                  { code: 'FL', label: 'Fastest Lap', color: 'text-violet-400' },
                ].map(({ code, label, color }) => (
                  <div key={code} className="flex items-center gap-2">
                    <span className={`text-[9px] font-black font-mono w-10 shrink-0 ${color}`}>{code}</span>
                    <span className="text-[9px] text-neutral-500">{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── RIGHT: CONTENT STAGE ── */}
          <div ref={contentRef} className="space-y-6">

            {/* ── Section 1: Race Progression ── */}
            <GuideSection
              id="race-progression"
              title="Race Progression (Gap to Leader)"
              icon={<TrendingUp size={20} className="text-orange-400" aria-hidden="true" />}
              accentColor="bg-orange-500"
              setActiveSection={setActiveSection}
            >
              <p>
                Found on the <strong className="text-white">Race Details</strong> page, the Race Progression chart plots the{' '}
                <strong className="text-white">time gap in seconds</strong> between every driver and the race leader across every lap,
                exposing stint pace and pit windows at a glance.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                <ReadingKey
                  icon={<ArrowUp size={14} className="text-red-400" />}
                  color="border-red-500/20 bg-red-500/5"
                  title="Line Going Up → Losing Time"
                  desc="Dropping pace to the leader from tyre degradation, traffic, or fuel load."
                />
                <ReadingKey
                  icon={<ArrowDown size={14} className="text-emerald-400" />}
                  color="border-emerald-500/20 bg-emerald-500/5"
                  title="Line Going Down → Gaining Time"
                  desc="Catching the leader on fresher tyres or cleaner air after a pit stop."
                />
                <ReadingKey
                  icon={<Activity size={14} className="text-blue-400" />}
                  color="border-blue-500/20 bg-blue-500/5"
                  title="Sudden Spike Up → Pit Stop"
                  desc="A pit stop adds ~20–25 seconds to the gap. The line then slopes down on fresh rubber."
                />
                <ReadingKey
                  icon={<Timer size={14} className="text-neutral-400" />}
                  color="border-neutral-700 bg-neutral-800/40"
                  title="Flat / Horizontal → Matching Pace"
                  desc="Driver is lapping at the same rate as the leader - staying at the same gap."
                />
              </div>

              <div className="mt-2 flex gap-3 p-4 rounded-lg bg-orange-500/5 border border-orange-500/15">
                <Zap size={16} className="text-orange-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-black text-orange-200 mb-1">Spotting an Undercut</p>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    When a driver pits early, their trace spikes upward (time lost in pits), then slopes sharply downward on fresh rubber
                    while the rival staying out drifts upward on worn tyres.
                  </p>
                </div>
              </div>
            </GuideSection>

            {/* ── Section 2: Lap Telemetry ── */}
            <GuideSection
              id="telemetry"
              title="Lap Telemetry Analysis"
              icon={<GitCommitVertical size={20} className="text-blue-400" aria-hidden="true" />}
              accentColor="bg-blue-500"
              setActiveSection={setActiveSection}
            >
              <p>
                Open the <strong className="text-white">Telemetry</strong> tab on any completed round to overlay two or more drivers
                meter by meter across a single lap and pinpoint exactly where time is gained or lost.
              </p>

              <div className="grid grid-cols-2 gap-2 mt-2">
                <MetricCard
                  color="text-yellow-400"
                  dotColor="bg-yellow-400"
                  title="Delta Time"
                  desc="Cumulative time gap in seconds relative to the reference car at each distance marker."
                />
                <MetricCard
                  color="text-blue-400"
                  dotColor="bg-blue-400"
                  title="Speed Trace"
                  desc="Compares braking points, minimum apex speed, and straight-line top speed."
                />
                <MetricCard
                  color="text-orange-400"
                  dotColor="bg-orange-400"
                  title="Throttle & Brake"
                  desc="Shows throttle application on corner exit and braking zones into heavy stops."
                />
                <MetricCard
                  color="text-violet-400"
                  dotColor="bg-violet-400"
                  title="Gear Selection"
                  desc="Highlights short-shifting for traction vs holding a lower gear for rotation."
                />
              </div>

              <div className="mt-2 flex gap-3 p-4 rounded-lg bg-blue-500/5 border border-blue-500/15">
                <Gauge size={16} className="text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  <strong className="text-white">Pro tip:</strong> A negative delta (green line dipping) in Sector 1 often reveals a
                  driver taking a bolder line through the first complex, trading tyre life for lap time.
                </p>
              </div>
            </GuideSection>

            {/* ── Section 3: Speed & Sectors ── */}
            <GuideSection
              id="speed-sectors"
              title="Speed & Sectors Matrix"
              icon={<Flag size={20} className="text-violet-400" aria-hidden="true" />}
              accentColor="bg-violet-500"
              setActiveSection={setActiveSection}
            >
              <p>
                The <strong className="text-white">Speed & Sectors</strong> tab pairs straight-line speed trap readings with each
                driver's best individual sector splits across the session.
              </p>

              <div className="mt-2 p-4 rounded-lg bg-violet-500/5 border border-violet-500/15">
                <p className="text-[11px] text-neutral-300 leading-relaxed mb-3">
                  The <strong className="text-white">Sector Matrix</strong> sums each driver's best Sector 1, Sector 2, and Sector 3
                  splits into an <strong className="text-white">Ideal Lap</strong> and compares it against their Actual Fastest Lap
                  to quantify time left on the table.
                </p>
                <div className="flex flex-wrap gap-2">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-violet-600/20 border border-violet-500/30">
                    <span className="w-2 h-2 rounded-full bg-violet-400" aria-hidden="true" />
                    <span className="text-[10px] font-bold text-violet-200">Purple</span>
                    <span className="text-[10px] text-neutral-400">= Fastest sector of session</span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600/15 border border-emerald-500/25">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    <span className="text-[10px] font-bold text-emerald-200">Green</span>
                    <span className="text-[10px] text-neutral-400">= Personal best sector</span>
                  </div>
                </div>
              </div>

              <div className="mt-2 flex gap-3 p-3 rounded-lg bg-neutral-900/60 border border-neutral-800">
                <Radio size={14} className="text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  Speed trap data at the detection line is official timing loop data - it reflects maximum speed at a fixed point
                  on the straight, not peak speed during the lap.
                </p>
              </div>
            </GuideSection>

            {/* ── Section 4: Tyre Strategy ── */}
            <GuideSection
              id="tyre-strategy"
              title="Tyre Strategy"
              icon={<AlertCircle size={20} className="text-neutral-300" aria-hidden="true" />}
              accentColor="bg-neutral-500"
              setActiveSection={setActiveSection}
            >
              <p>
                Stint-by-stint horizontal bars show each driver's starting compound, stint length in laps, and pit stop lap numbers.
              </p>

              <div className="flex flex-wrap gap-2 mt-3">
                <TyreDot compound="Soft" color="bg-red-500" />
                <TyreDot compound="Medium" color="bg-yellow-400" />
                <TyreDot compound="Hard" color="bg-white" />
                <TyreDot compound="Inter" color="bg-emerald-500" />
                <TyreDot compound="Wet" color="bg-blue-500" />
              </div>

              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-3 rounded-lg bg-neutral-900/60 border border-neutral-800">
                  <p className="text-[10px] font-black text-white mb-1 flex items-center gap-1.5">
                    <Circle size={10} className="text-neutral-400" /> Stint Length
                  </p>
                  <p className="text-[10px] text-neutral-400 leading-relaxed">
                    Bar width represents lap count on that compound. Longer bar = longer stint = more degradation.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-neutral-900/60 border border-neutral-800">
                  <p className="text-[10px] font-black text-white mb-1 flex items-center gap-1.5">
                    <Flag size={10} className="text-neutral-400" /> Pit Lap Markers
                  </p>
                  <p className="text-[10px] text-neutral-400 leading-relaxed">
                    Vertical dividers between stints indicate the lap a pit stop was performed.
                  </p>
                </div>
              </div>
            </GuideSection>

            {/* ── Section 5: Championship Simulator ── */}
            <GuideSection
              id="simulator"
              title="Championship Simulator"
              icon={<Calculator size={20} className="text-emerald-400" aria-hidden="true" />}
              accentColor="bg-emerald-500"
              setActiveSection={setActiveSection}
            >
              <p>
                Open the <strong className="text-white">Simulator</strong> to test championship scenarios. It loads current official
                standings and remaining Grand Prix and Sprint rounds, letting you assign podiums for upcoming events.
              </p>

              <div className="mt-3 p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/15">
                <div className="flex items-start gap-3">
                  <Calculator className="text-emerald-400 shrink-0 mt-0.5" size={16} aria-hidden="true" />
                  <div>
                    <p className="text-xs font-black text-emerald-200 mb-1.5">Official FIA Points System</p>
                    <div className="grid grid-cols-5 gap-1.5 mb-3">
                      {[
                        { pos: 'P1', pts: '25' }, { pos: 'P2', pts: '18' }, { pos: 'P3', pts: '15' },
                        { pos: 'P4', pts: '12' }, { pos: 'P5', pts: '10' },
                      ].map(({ pos, pts }) => (
                        <div key={pos} className="text-center p-1.5 rounded bg-neutral-900 border border-neutral-800">
                          <span className="block text-[9px] font-bold text-neutral-500">{pos}</span>
                          <span className="block text-xs font-black text-emerald-300 tabular-nums">{pts}</span>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-neutral-400">
                      Sprint rounds use separate allocations (P1 = 8 pts). Fastest Lap bonus point applies when finishing in top 10.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 mt-3">
                <Link
                  to="/simulator"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600/15 border border-emerald-500/30 text-xs font-black text-emerald-300 hover:bg-emerald-600/25 hover:border-emerald-500/50 transition-all"
                >
                  <Calculator size={13} /> Open Simulator
                </Link>
                <Link
                  to="/stats"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-neutral-900 border border-neutral-800 text-xs font-black text-neutral-300 hover:text-white hover:border-neutral-700 transition-all"
                >
                  <BarChart2 size={13} /> View Standings
                </Link>
              </div>
            </GuideSection>

          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-neutral-800/60 bg-neutral-950 py-8 px-6 text-center mt-4 relative overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-px bg-linear-to-r from-transparent via-red-600/40 to-transparent" aria-hidden="true" />
        <p className="text-neutral-600 text-[10px] font-bold uppercase tracking-widest mb-1">
          Analyziz &copy; {new Date().getFullYear()}
        </p>
        <p className="text-neutral-700 text-[10px]">
          Unofficial Formula 1 telemetry and timing guide · Data via FastF1 & OpenF1
        </p>
      </footer>
    </div>
  );
};

export default GuidePage;
