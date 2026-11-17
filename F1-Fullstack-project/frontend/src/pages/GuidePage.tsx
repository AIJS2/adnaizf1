import { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface GuideSectionProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  colorClass: 'orange' | 'blue' | 'purple' | 'zinc' | 'emerald';
  setActiveSection: (id: string) => void;
  children: React.ReactNode;
}

const GuideSection: React.FC<GuideSectionProps> = ({ id, title, icon, colorClass, setActiveSection, children }) => {
  const { ref, inView } = useInView({
    threshold: 0.4,
    rootMargin: '-20% 0px -40% 0px',
  });

  useEffect(() => {
    if (inView) {
      setActiveSection(id);
    }
  }, [inView, id, setActiveSection]);

  const colorStyles = {
    orange: {
      border: 'hover:border-orange-500/30',
      iconBg: 'bg-orange-500/10 border-orange-500/30 text-orange-400',
    },
    blue: {
      border: 'hover:border-blue-500/30',
      iconBg: 'bg-blue-500/10 border-blue-500/30 text-blue-400',
    },
    purple: {
      border: 'hover:border-purple-500/30',
      iconBg: 'bg-purple-500/10 border-purple-500/30 text-purple-400',
    },
    zinc: {
      border: 'hover:border-zinc-500/30',
      iconBg: 'bg-zinc-500/10 border-zinc-500/30 text-zinc-300',
    },
    emerald: {
      border: 'hover:border-emerald-500/30',
      iconBg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
    },
  };

  const currentStyle = colorStyles[colorClass] || colorStyles.orange;

  return (
    <section id={id} ref={ref} className="scroll-mt-32 group">
      <div className={`bg-neutral-900/50 hover:bg-neutral-900/75 transition-ui duration-300 backdrop-blur-xl border border-neutral-800/70 ${currentStyle.border} rounded-lg p-6 sm:p-8 shadow-2xl relative overflow-hidden`}>
        <div className="flex flex-col xl:flex-row xl:items-center gap-5 mb-6 relative z-10">
          <div className={`w-14 h-14 rounded-lg border flex items-center justify-center transition-ui ${currentStyle.iconBg}`}>
            {icon}
          </div>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-black uppercase tracking-tight text-chalk group-hover:text-white transition-colors">
            {title}
          </h2>
        </div>
        <div className="prose prose-invert prose-lg max-w-none text-neutral-300 relative z-10">
          {children}
        </div>
      </div>
    </section>
  );
};

const GuidePage = () => {
  useDocumentTitle('Field Guide');
  const [activeSection, setActiveSection] = useState('race-progression');

  const navItems = [
    { id: 'race-progression', label: 'Race Progression Chart', icon: <Activity size={16} aria-hidden="true" /> },
    { id: 'telemetry', label: 'Lap Telemetry', icon: <GitCommitVertical size={16} aria-hidden="true" /> },
    { id: 'speed-sectors', label: 'Speed & Sectors Matrix', icon: <Flag size={16} aria-hidden="true" /> },
    { id: 'tyre-strategy', label: 'Tyre Strategy', icon: <AlertCircle size={16} aria-hidden="true" /> },
    { id: 'simulator', label: 'Championship Simulator', icon: <Calculator size={16} aria-hidden="true" /> },
  ];

  return (
    <div className="bg-tarmac min-h-screen text-white font-sans selection:bg-red-600">
      <div className="relative py-8 md:py-12 xl:py-14 overflow-hidden border-b border-neutral-900/50">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-bold uppercase tracking-wider mb-6">
            <BookOpen size={16} aria-hidden="true" /> Field Guide
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-7xl font-black tracking-tight mb-6 text-chalk">
            Platform Guide
          </h1>
          <p className="text-neutral-300 max-w-2xl text-lg sm:text-xl leading-relaxed font-medium">
            How to read every timing tower, telemetry trace, strategy timeline, and championship calculator across Analyziz.
          </p>
        </div>
      </div>

      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-12 items-start">
          <div className="lg:col-span-1 self-stretch">
            <div className="sticky top-6 xl:top-8 space-y-4">
              <nav aria-label="Guide sections" className="bg-neutral-900/50 border border-neutral-800/70 rounded-lg p-6 backdrop-blur-xl shadow-2xl">
                <h2 className="text-xs font-black uppercase tracking-widest text-neutral-400 mb-5 flex items-center gap-2">
                  <BarChart2 size={16} className="text-red-500" aria-hidden="true" /> Sections
                </h2>
                <ul className="space-y-2">
                  {navItems.map((item) => {
                    const isActive = activeSection === item.id;
                    return (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className={`flex min-h-11 items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-bold transition-ui duration-200 ${
                            isActive
                              ? 'bg-red-600 text-white border border-red-500/50'
                              : 'text-neutral-300 hover:text-white hover:bg-neutral-800/80 border border-transparent'
                          }`}
                        >
                          <span className={isActive ? 'text-white' : 'text-neutral-400'}>
                            {item.icon}
                          </span>
                          {item.label}
                          {isActive && <ChevronRight size={16} className="ml-auto opacity-80" aria-hidden="true" />}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <div className="rounded-lg border border-neutral-800/70 bg-neutral-900/40 p-5 backdrop-blur-xl">
                <h2 className="text-xs font-black uppercase tracking-widest text-neutral-400 mb-3 flex items-center gap-2">
                  <Database size={14} className="text-cyan-400" aria-hidden="true" /> Data Pipeline
                </h2>
                <p className="text-xs leading-relaxed text-neutral-300">
                  Race results, telemetry traces, and live timing read official FastF1 and OpenF1 feeds. Interactive what-if tools (Championship Simulator and Ghost Race demo mode) are clearly labelled when active.
                </p>
                <Link
                  to="/live"
                  className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-cyan-300 transition-colors hover:border-cyan-400/60 hover:text-white"
                >
                  Open live timing <ChevronRight size={12} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          <div className="lg:col-span-3 space-y-12">
            <GuideSection
              id="race-progression"
              title="Race Progression (Gap to Leader)"
              icon={<Activity size={28} aria-hidden="true" />}
              colorClass="orange"
              setActiveSection={setActiveSection}
            >
              <p className="text-lg">
                Found on the <strong>Race Details</strong> page, the Race Progression chart plots the <strong>time gap in seconds</strong> between every driver and the race leader across every lap, exposing stint pace and pit windows at a glance.
              </p>
              <div className="bg-neutral-950/80 border border-neutral-800/80 p-6 rounded-lg my-8 shadow-inner">
                <h3 className="text-white font-bold mb-4 flex items-center gap-2 text-xl">
                  <Zap size={20} className="text-yellow-400" aria-hidden="true" /> How to read it
                </h3>
                <ul className="space-y-4 text-base list-none pl-0">
                  <li className="flex gap-3"><span className="text-neutral-400 mt-1" aria-hidden="true">▶</span> <span><strong className="text-white bg-neutral-800 px-2 py-0.5 rounded-sm">Flat / Horizontal Line:</strong> Matching the leader's lap times.</span></li>
                  <li className="flex gap-3"><span className="text-neutral-400 mt-1" aria-hidden="true">▶</span> <span><strong className="text-red-400 bg-red-900/20 px-2 py-0.5 rounded-sm">Line Going Up:</strong> Losing time to the leader from tyre wear or traffic.</span></li>
                  <li className="flex gap-3"><span className="text-neutral-400 mt-1" aria-hidden="true">▶</span> <span><strong className="text-green-400 bg-green-900/20 px-2 py-0.5 rounded-sm">Line Going Down:</strong> Catching the leader with faster lap pace.</span></li>
                  <li className="flex gap-3"><span className="text-neutral-400 mt-1" aria-hidden="true">▶</span> <span><strong className="text-blue-400 bg-blue-900/20 px-2 py-0.5 rounded-sm">Sudden Spike Up:</strong> Pit stop loss (typically 20 to 25 seconds).</span></li>
                </ul>
              </div>
              <p className="border-l-4 border-red-500 pl-4 py-2 bg-red-500/5 rounded-r-md italic text-neutral-300">
                <strong className="text-white not-italic">Spotting an undercut:</strong> When a driver pits early, their trace jumps upward, then slopes sharply downward on fresh tyres while the rival staying out drifts upward on worn rubber.
              </p>
            </GuideSection>

            <GuideSection
              id="telemetry"
              title="Lap Telemetry Analysis"
              icon={<GitCommitVertical size={28} aria-hidden="true" />}
              colorClass="blue"
              setActiveSection={setActiveSection}
            >
              <p className="text-lg">
                Open the <strong>Telemetry</strong> tab on any completed round to overlay two or more drivers meter by meter across a single lap and pinpoint where time is gained or lost.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
                <div className="bg-neutral-900/50 p-5 rounded-lg border border-neutral-800">
                  <h3 className="font-bold text-white text-base mb-2 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-yellow-400" aria-hidden="true" /> Delta Time</h3>
                  <p className="text-sm text-neutral-300">Cumulative time gap in seconds relative to the reference car at each distance marker.</p>
                </div>
                <div className="bg-neutral-900/50 p-5 rounded-lg border border-neutral-800">
                  <h3 className="font-bold text-white text-base mb-2 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-blue-400" aria-hidden="true" /> Speed Trace</h3>
                  <p className="text-sm text-neutral-300">Compares braking points, minimum apex speed, and straight-line top speed.</p>
                </div>
                <div className="bg-neutral-900/50 p-5 rounded-lg border border-neutral-800">
                  <h3 className="font-bold text-white text-base mb-2 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-orange-400" aria-hidden="true" /> Throttle & Brake</h3>
                  <p className="text-sm text-neutral-300">Shows throttle application on corner exit and braking zones into heavy stops.</p>
                </div>
                <div className="bg-neutral-900/50 p-5 rounded-lg border border-neutral-800">
                  <h3 className="font-bold text-white text-base mb-2 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-purple-400" aria-hidden="true" /> Gear Selection</h3>
                  <p className="text-sm text-neutral-300">Highlights short-shifting for traction vs holding a lower gear for rotation.</p>
                </div>
              </div>
            </GuideSection>

            <GuideSection
              id="speed-sectors"
              title="Speed & Sectors Matrix"
              icon={<Flag size={28} aria-hidden="true" />}
              colorClass="purple"
              setActiveSection={setActiveSection}
            >
              <p className="text-lg">
                The <strong>Speed & Sectors</strong> tab pairs straight-line speed trap readings with each driver's best individual sector splits across the session.
              </p>
              <div className="mt-8 p-6 bg-purple-500/5 border border-purple-500/20 rounded-lg">
                <p className="text-lg leading-relaxed">
                  The <strong>Sector Matrix</strong> sums each driver's best Sector 1, Sector 2, and Sector 3 splits into an Ideal Lap and compares it against their Actual Fastest Lap to quantify time left on the table.
                </p>
                <div className="mt-4 flex items-center gap-3">
                  <span className="px-3 py-1 bg-purple-500/20 text-purple-300 font-bold rounded-lg border border-purple-500/30">Purple text</span>
                  <span className="text-sm text-neutral-300">marks the fastest overall sector time of the session.</span>
                </div>
              </div>
            </GuideSection>

            <GuideSection
              id="tyre-strategy"
              title="Tyre Strategy"
              icon={<AlertCircle size={28} aria-hidden="true" />}
              colorClass="zinc"
              setActiveSection={setActiveSection}
            >
              <p className="text-lg">
                Stint-by-stint horizontal bars show each driver's starting compound, stint length in laps, and pit stop lap numbers.
              </p>
              <div className="flex flex-wrap gap-3 mt-8">
                <div className="flex items-center gap-2 px-4 py-2 bg-neutral-900 border border-neutral-800 rounded-md">
                  <span className="w-4 h-4 rounded-full bg-red-500" aria-hidden="true" /> <span className="font-bold text-sm">Soft</span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 bg-neutral-900 border border-neutral-800 rounded-md">
                  <span className="w-4 h-4 rounded-full bg-yellow-400" aria-hidden="true" /> <span className="font-bold text-sm">Medium</span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 bg-neutral-900 border border-neutral-800 rounded-md">
                  <span className="w-4 h-4 rounded-full bg-white" aria-hidden="true" /> <span className="font-bold text-sm text-neutral-200">Hard</span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 bg-neutral-900 border border-neutral-800 rounded-md">
                  <span className="w-4 h-4 rounded-full bg-green-500" aria-hidden="true" /> <span className="font-bold text-sm">Inter</span>
                </div>
                <div className="flex items-center gap-2 px-4 py-2 bg-neutral-900 border border-neutral-800 rounded-md">
                  <span className="w-4 h-4 rounded-full bg-blue-500" aria-hidden="true" /> <span className="font-bold text-sm">Wet</span>
                </div>
              </div>
            </GuideSection>

            <GuideSection
              id="simulator"
              title="Championship Simulator"
              icon={<Calculator size={28} aria-hidden="true" />}
              colorClass="emerald"
              setActiveSection={setActiveSection}
            >
              <p className="text-lg">
                Open the <strong>Simulator</strong> to test championship scenarios. It loads current official standings and remaining Grand Prix and Sprint rounds, letting you assign podiums for upcoming events.
              </p>
              <div className="mt-8 p-6 bg-linear-to-br from-emerald-900/20 to-neutral-900 border border-emerald-500/20 rounded-lg">
                <div className="flex items-start gap-4">
                  <Calculator className="text-emerald-400 mt-1 shrink-0" size={24} aria-hidden="true" />
                  <p className="text-emerald-100/90 text-lg leading-relaxed">
                    Points totals and mathematical contention update immediately based on official FIA race (25-18-15) and Sprint (8 pts for P1) allocations.
                  </p>
                </div>
              </div>
            </GuideSection>
          </div>
        </div>
      </div>

      <footer className="border-t border-neutral-900 bg-tarmac py-12 px-6 text-center mt-12 relative overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-px bg-linear-to-r from-transparent via-red-600 to-transparent" aria-hidden="true" />
        <p className="text-neutral-400 text-sm font-bold uppercase tracking-wider mb-2">
          Analyziz &copy; {new Date().getFullYear()}
        </p>
        <p className="text-neutral-400 text-xs">
          Unofficial Formula 1 telemetry and timing guide.
        </p>
      </footer>
    </div>
  );
};

export default GuidePage;
