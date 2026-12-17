import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, Github } from 'lucide-react';
import { applyNavigationDirection, preloadRouteChunk } from '../../utils/routeTransitions';

interface FooterLink {
  to: string;
  label: string;
}

const navigationLinks: FooterLink[] = [
  { to: '/dashboard', label: 'Race Dashboard' },
  { to: '/races', label: 'Race Calendar' },
  { to: '/stats', label: 'Championship' },
  { to: '/drivers', label: 'Drivers Grid' },
  { to: '/teams', label: 'Teams & Cars' },
  { to: '/compare', label: 'Driver Compare' },
];

const toolLinks: FooterLink[] = [
  { to: '/live', label: 'Live Timing' },
  { to: '/simulator', label: 'Simulator' },
  { to: '/ghost', label: 'Ghost Race' },
  { to: '/bingo', label: 'Race Bingo' },
  { to: '/guide', label: 'Field Guide' },
];

export function SiteFooter() {
  const location = useLocation();
  const currentYear = new Date().getFullYear();
  return (
    <footer
      style={{ viewTransitionName: 'persistent-footer' }}
      className="relative mt-16 border-t border-white/10 bg-[#0b0d10] text-neutral-300"
    >
      <div className="mx-auto w-full max-w-[1600px] px-4 py-10 sm:px-6 xl:px-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <Link
              to="/"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/')}
              onFocus={() => preloadRouteChunk('/')}
              onClick={() => applyNavigationDirection(location.pathname, '/')}
              className="inline-flex min-h-11 items-center gap-2.5 rounded-xs"
              aria-label="Analyziz home"
            >
              <span className="h-5 w-2 -skew-x-12 bg-red-600" aria-hidden="true" />
              <span className="text-lg font-black italic tracking-tight text-chalk uppercase">
                Analyziz
              </span>
            </Link>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-neutral-400">
              Formula 1 telemetry, lap strategy, and championship standings sourced from official FastF1 and OpenF1 session archives (2018–{currentYear}).
            </p>
          </div>

          <div className="lg:col-span-3">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-400">Navigation</h2>
            <ul className="mt-2 space-y-0.5">
              {navigationLinks.map(({ to, label }) => (
                <li key={to}>
                  <Link
                    to={to}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(to)}
                    onFocus={() => preloadRouteChunk(to)}
                    onClick={() => applyNavigationDirection(location.pathname, to)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center py-1 text-xs font-semibold text-neutral-300 transition-colors hover:text-white active:text-red-400"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-400">Tools & Analysis</h2>
            <ul className="mt-2 space-y-0.5">
              {toolLinks.map(({ to, label }) => (
                <li key={to}>
                  <Link
                    to={to}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(to)}
                    onFocus={() => preloadRouteChunk(to)}
                    onClick={() => applyNavigationDirection(location.pathname, to)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center py-1 text-xs font-semibold text-neutral-300 transition-colors hover:text-white active:text-red-400"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
            © {currentYear} Analyziz · Unofficial F1 telemetry project
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="https://github.com/AIJS2/adnaizf1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-300 transition-colors hover:text-white active:text-red-400"
            >
              <Github size={14} aria-hidden="true" /> Source
            </a>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xs border border-white/10 bg-neutral-900 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-300 transition-colors hover:border-white/25 hover:text-white active:bg-neutral-800 cursor-pointer"
            >
              <ArrowUp size={13} className="text-red-500" aria-hidden="true" /> Top
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default SiteFooter;
