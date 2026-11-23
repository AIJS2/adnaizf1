import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowUp,
  BookOpen,
  Calculator,
  Database,
  Factory,
  Flag,
  Github,
  Grid3X3,
  Radio,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import { applyNavigationDirection, preloadRouteChunk } from '../../utils/routeTransitions';

interface FooterLink {
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const navigationLinks: FooterLink[] = [
  { to: '/dashboard', label: 'Race Dashboard', icon: Activity },
  { to: '/races', label: 'Race Calendar', icon: Flag },
  { to: '/stats', label: 'Championship', icon: Trophy },
  { to: '/drivers', label: 'Drivers Grid', icon: User },
  { to: '/teams', label: 'Teams & Cars', icon: Factory },
  { to: '/compare', label: 'Driver Compare', icon: Database },
];

const toolLinks: FooterLink[] = [
  { to: '/live', label: 'Live Timing', icon: Radio },
  { to: '/simulator', label: 'Simulator', icon: Calculator },
  { to: '/ghost', label: 'Ghost Race', icon: Zap },
  { to: '/bingo', label: 'Race Bingo', icon: Grid3X3 },
  { to: '/guide', label: 'Field Guide', icon: BookOpen },
];

export function SiteFooter() {
  const location = useLocation();
  return (
    <footer
      style={{ viewTransitionName: 'persistent-footer' }}
      className="relative mt-16 border-t border-neutral-800/80 bg-neutral-950/90 text-neutral-300"
    >
      <div className="footer-stripe absolute inset-x-0 top-0 h-px" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-[1600px] px-4 py-10 sm:px-6 xl:px-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Link
              to="/"
              viewTransition
              onMouseEnter={() => preloadRouteChunk('/')}
              onFocus={() => preloadRouteChunk('/')}
              onClick={() => applyNavigationDirection(location.pathname, '/')}
              className="inline-flex items-center gap-2.5"
              aria-label="Analyziz home"
            >
              <span className="h-5 w-2 -skew-x-12 bg-red-600" aria-hidden="true" />
              <span className="text-lg font-black italic tracking-tight text-chalk">
                Analyziz
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-xs leading-relaxed text-neutral-400">
              Formula 1 telemetry, lap strategy, and championship standings sourced from official FastF1 and OpenF1 session archives, paired with interactive what-if tools.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                FastF1 + OpenF1
              </span>
              <span className="rounded-full border border-neutral-800 bg-neutral-900/80 px-2.5 py-1 text-neutral-300">
                2018-2026 Archive
              </span>
            </div>
          </div>

          <div className="lg:col-span-3">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-400">Navigation</h2>
            <ul className="mt-3 space-y-1.5">
              {navigationLinks.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(to)}
                    onFocus={() => preloadRouteChunk(to)}
                    onClick={() => applyNavigationDirection(location.pathname, to)}
                    className="group inline-flex items-center gap-2 py-1 text-xs font-semibold text-neutral-300 transition-colors hover:text-white"
                  >
                    <Icon size={13} className="text-neutral-500 transition-colors group-hover:text-red-400" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-400">Pit Wall</h2>
            <ul className="mt-3 space-y-1.5">
              {toolLinks.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    viewTransition
                    onMouseEnter={() => preloadRouteChunk(to)}
                    onFocus={() => preloadRouteChunk(to)}
                    onClick={() => applyNavigationDirection(location.pathname, to)}
                    className="group inline-flex items-center gap-2 py-1 text-xs font-semibold text-neutral-300 transition-colors hover:text-white"
                  >
                    <Icon size={13} className="text-neutral-500 transition-colors group-hover:text-red-400" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-neutral-400">Telemetry Stack</h2>
            <dl className="mt-3 space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-neutral-500">Backend</dt>
                <dd className="text-neutral-200">FastAPI</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-neutral-500">Cache</dt>
                <dd className="text-neutral-200">Redis + SWR</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-neutral-500">Season</dt>
                <dd className="text-neutral-200">2026</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-9 flex flex-col gap-3 border-t border-neutral-800/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-500">
            © 2026 Analyziz · Unofficial F1 telemetry project
          </p>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/AIJS2/adnaizf1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-400 transition-colors hover:text-white"
            >
              <Github size={14} aria-hidden="true" /> Source
            </a>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-neutral-800 bg-neutral-900/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-300 transition-colors hover:border-red-500/50 hover:text-white"
            >
              <ArrowUp size={13} className="text-red-400" aria-hidden="true" /> Top
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default SiteFooter;
