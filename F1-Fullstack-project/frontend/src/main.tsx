import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/titillium-web/latin-300.css';
import '@fontsource/titillium-web/latin-400.css';
import '@fontsource/titillium-web/latin-600.css';
import '@fontsource/titillium-web/latin-700.css';
import '@fontsource/titillium-web/latin-900.css';
import '@fontsource/titillium-web/latin-400-italic.css';
import '@fontsource/titillium-web/latin-700-italic.css';
import './index.css';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import Layout from './components/layout/Layout';
import { GlobalErrorBoundary } from './ErrorBoundary';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    const reloadKey = 'vite_preload_reloaded';
    try {
      if (!window.sessionStorage.getItem(reloadKey)) {
        window.sessionStorage.setItem(reloadKey, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  });
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.addEventListener('error', (e) => {
    const box = document.createElement('pre');
    box.style.cssText =
      'position:fixed;inset:auto 0 0 0;max-height:40vh;overflow:auto;margin:0;background:#470301;color:#ffdfdc;z-index:99999;padding:16px;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;';
    box.textContent =
      'Uncaught error: ' +
      e.message +
      '\n\n' +
      (e.error && e.error.stack ? e.error.stack : '');
    document.body.appendChild(box);
  });
}

const App = lazy(() => import('./App'));
const Dashboard = lazy(() => import('./pages/DashboardPage'));
const DriversPage = lazy(() => import('./pages/DriversPage'));
const TeamsPage = lazy(() => import('./pages/TeamsPage'));
const RacesPage = lazy(() => import('./pages/RacesPage'));
const RaceDetailPage = lazy(() => import('./pages/RaceDetailPage'));
const StatsPage = lazy(() => import('./pages/StatsPage'));
const DriverProfilePage = lazy(() => import('./pages/DriverProfilePage'));
const TeamProfilePage = lazy(() => import('./pages/TeamProfilePage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const LiveTimingPage = lazy(() => import('./pages/LiveTimingPage'));
const OverlayLivePage = lazy(() => import('./pages/OverlayLivePage'));
const SimulatorPage = lazy(() => import('./pages/SimulatorPage'));
const GuidePage = lazy(() => import('./pages/GuidePage'));
const BingoPage = lazy(() => import('./pages/BingoPage'));
const GhostRacePage = lazy(() => import('./pages/GhostRacePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

const router = createBrowserRouter([
  {
    path: '/overlay/live',
    element: <OverlayLivePage />,
  },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <App /> },
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/stats', element: <StatsPage /> },
      { path: '/drivers', element: <DriversPage /> },
      { path: '/teams', element: <TeamsPage /> },
      { path: '/compare', element: <ComparePage /> },
      { path: '/driver/:id', element: <DriverProfilePage /> },
      { path: '/team/:id', element: <TeamProfilePage /> },
      { path: '/races', element: <RacesPage /> },
      { path: '/race/:year/:round', element: <RaceDetailPage /> },
      { path: '/live', element: <LiveTimingPage /> },
      { path: '/livetiming', element: <LiveTimingPage /> },
      { path: '/simulator', element: <SimulatorPage /> },
      { path: '/guide', element: <GuidePage /> },
      { path: '/bingo', element: <BingoPage /> },
      { path: '/ghost', element: <GhostRacePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root not found');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <Suspense
            fallback={
              <div className="min-h-screen bg-tarmac" role="status" aria-label="Loading application">
                <div className="fixed inset-x-0 top-0 h-0.5 overflow-hidden bg-neutral-900">
                  <div className="h-full w-2/5 bg-red-600 animate-load-sweep" />
                </div>
              </div>
            }
          >
            <RouterProvider router={router} />
          </Suspense>
        </QueryClientProvider>
      </MotionConfig>
    </GlobalErrorBoundary>
  </React.StrictMode>,
);
