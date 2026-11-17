export type RouteTransitionDirection = 'nav-forward' | 'nav-back' | 'lateral';

function stripSearchAndHash(path: string): string {
  const clean = path.split(/[?#]/)[0] || '/';
  return clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

export function getRouteDepth(pathname: string): number {
  const path = stripSearchAndHash(pathname);
  if (path === '/') return 0;
  if (
    path.startsWith('/race/') ||
    path.startsWith('/driver/') ||
    path.startsWith('/team/') ||
    path.startsWith('/overlay/')
  ) {
    return 2;
  }
  return 1;
}

function parseRaceRound(pathname: string): number | null {
  const match = stripSearchAndHash(pathname).match(/^\/race\/\d+\/(\d+)/);
  return match ? Number(match[1]) : null;
}

export function classifyNavigationDirection(
  fromPathname: string,
  toPathname: string,
): RouteTransitionDirection {
  const fromClean = stripSearchAndHash(fromPathname);
  const toClean = stripSearchAndHash(toPathname);
  if (fromClean === toClean) return 'lateral';

  const fromRound = parseRaceRound(fromClean);
  const toRound = parseRaceRound(toClean);
  if (fromRound !== null && toRound !== null && fromRound !== toRound) {
    return toRound > fromRound ? 'nav-forward' : 'nav-back';
  }

  const fromDepth = getRouteDepth(fromClean);
  const toDepth = getRouteDepth(toClean);
  if (toDepth > fromDepth) return 'nav-forward';
  if (toDepth < fromDepth) return 'nav-back';
  return 'lateral';
}

export function applyNavigationDirection(fromPathname: string, toPathname: string): RouteTransitionDirection {
  const dir = classifyNavigationDirection(fromPathname, toPathname);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.vtNav = dir;
  }
  return dir;
}

const preloadedRoutes = new Set<string>();

const ROUTE_PRELOADERS: Array<{ match: (path: string) => boolean; key: string; load: () => Promise<unknown> }> = [
  { match: (p) => p === '/', key: '/', load: () => import('../App') },
  { match: (p) => p === '/dashboard', key: '/dashboard', load: () => import('../pages/DashboardPage') },
  { match: (p) => p === '/races', key: '/races', load: () => import('../pages/RacesPage') },
  { match: (p) => p.startsWith('/race/'), key: '/race', load: () => import('../pages/RaceDetailPage') },
  { match: (p) => p === '/stats', key: '/stats', load: () => import('../pages/StatsPage') },
  { match: (p) => p === '/drivers', key: '/drivers', load: () => import('../pages/DriversPage') },
  { match: (p) => p.startsWith('/driver/'), key: '/driver', load: () => import('../pages/DriverProfilePage') },
  { match: (p) => p === '/teams', key: '/teams', load: () => import('../pages/TeamsPage') },
  { match: (p) => p.startsWith('/team/'), key: '/team', load: () => import('../pages/TeamProfilePage') },
  { match: (p) => p === '/compare', key: '/compare', load: () => import('../pages/ComparePage') },
  { match: (p) => p === '/live' || p === '/livetiming', key: '/live', load: () => import('../pages/LiveTimingPage') },
  { match: (p) => p.startsWith('/overlay/live'), key: '/overlay/live', load: () => import('../pages/OverlayLivePage') },
  { match: (p) => p === '/simulator', key: '/simulator', load: () => import('../pages/SimulatorPage') },
  { match: (p) => p === '/guide', key: '/guide', load: () => import('../pages/GuidePage') },
  { match: (p) => p === '/bingo', key: '/bingo', load: () => import('../pages/BingoPage') },
  { match: (p) => p === '/ghost', key: '/ghost', load: () => import('../pages/GhostRacePage') },
];

export function preloadRouteChunk(targetPath: string): void {
  const clean = stripSearchAndHash(targetPath);
  const entry = ROUTE_PRELOADERS.find((item) => item.match(clean));
  if (!entry || preloadedRoutes.has(entry.key)) return;
  preloadedRoutes.add(entry.key);
  void entry.load().catch(() => {
    preloadedRoutes.delete(entry.key);
  });
}
