import React, { useEffect, useLayoutEffect, useRef, useState, Suspense } from 'react';
import { useOutlet, useLocation } from 'react-router-dom';
import Sidebar, { MobileHeader } from './Sidebar';
import SiteFooter from './SiteFooter';
import F1AmbientBackground from './F1AmbientBackground';
import { RouteErrorBoundary } from '../../ErrorBoundary';
import { applyNavigationDirection } from '../../utils/routeTransitions';

/**
 * Fallback skeleton when lazy route chunks are loading on cold navigation.
 * Keeps Layout and Sidebar steady while page content streams in.
 */
const PageFallback: React.FC = () => (
  <div
    className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 md:py-8 space-y-6 motion-safe:animate-pulse"
    role="status"
    aria-label="Loading page..."
  >
    <div className="flex items-center justify-between pb-4 border-b border-neutral-900">
      <div className="h-8 bg-neutral-900/80 border border-neutral-800 rounded-lg w-52" />
      <div className="h-8 bg-neutral-900/60 border border-neutral-800 rounded-lg w-32" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-24 bg-neutral-900/60 border border-neutral-800/80 rounded-xl" />
      ))}
    </div>
    <div className="h-72 sm:h-96 bg-neutral-900/50 border border-neutral-800/80 rounded-2xl w-full" />
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="h-80 bg-neutral-900/50 border border-neutral-800/80 rounded-xl w-full" />
      <div className="h-80 bg-neutral-900/50 border border-neutral-800/80 rounded-xl w-full" />
    </div>
  </div>
);

/**
 * Top kerb telemetry pulse: thin GPU-accelerated accent sweep on route switch,
 * isolated from the page View Transition snapshot.
 */
const TopRacingLine: React.FC<{ pulseKey: number }> = ({ pulseKey }) => {
  if (pulseKey === 0) return null;

  return (
    <div
      style={{ viewTransitionName: 'persistent-top-pulse' }}
      className="fixed top-0 left-0 right-0 h-[2px] z-100 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      <div
        key={pulseKey}
        className="h-full w-full bg-linear-to-r from-transparent via-red-600 to-amber-400 animate-top-pulse"
      />
    </div>
  );
};

const Layout: React.FC = () => {
  const location = useLocation();
  const isLandingPage = location.pathname === '/';
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const prevPathRef = useRef<string>(location.pathname);
  const outlet = useOutlet();

  useLayoutEffect(() => {
    const prevPath = prevPathRef.current;
    if (prevPath !== location.pathname) {
      applyNavigationDirection(prevPath, location.pathname);
      prevPathRef.current = location.pathname;
      setPulseKey((k) => k + 1);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [location.pathname]);

  useEffect(() => {
    setIsMobileDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen text-chalk overflow-x-clip relative">
      <F1AmbientBackground />
      <TopRacingLine pulseKey={pulseKey} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-100 focus:rounded-md focus:bg-red-600 focus:px-4 focus:py-2 focus:font-bold focus:text-white"
      >
        Skip to Content
      </a>

      <MobileHeader
        isMobileDrawerOpen={isMobileDrawerOpen}
        onToggleMobileDrawer={() => setIsMobileDrawerOpen((prev) => !prev)}
      />

      <Sidebar
        isMobileDrawerOpen={isMobileDrawerOpen}
        onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
        isCollapsed={isCollapsed}
        hideDesktop={isLandingPage}
        onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
      />

      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className={`
          flex-1 min-h-screen min-w-0 outline-hidden flex flex-col relative z-10
          pt-16 lg:pt-0
          transition-[margin] duration-200 ease-pit
          ${isLandingPage ? 'ml-0' : isCollapsed ? 'ml-0 lg:ml-20' : 'ml-0 lg:ml-72'}
        `}
      >
        <div
          key={location.pathname}
          data-testid="page-transition-stage"
          style={{ viewTransitionName: 'page-stage' }}
          className="w-full flex-1 flex flex-col page-stage-enter"
        >
          <RouteErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageFallback />}>
              {outlet}
            </Suspense>
          </RouteErrorBoundary>
        </div>

        {!isLandingPage && location.pathname !== '/guide' && <SiteFooter />}
      </main>
    </div>
  );
};

export default Layout;
