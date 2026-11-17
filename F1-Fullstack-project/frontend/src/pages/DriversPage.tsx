import { DriverProfile } from '../types/f1';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import ErrorState from '../components/layout/ErrorState';
import { Search, ArrowUp, Trophy } from 'lucide-react';
import { API_URL } from '../config';
import { teamLogos, getDriverColor } from '../data/teamData';
import { safeMax, toNumber } from '../utils/data';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';

function DriversPage() {
  useDocumentTitle('Driver Standings');
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const abortControllerRef = useRef<AbortController | null>(null);

  const currentYear = new Date().getFullYear();

  const fetchChampionshipData = useCallback(async () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/api/championship/${currentYear}`, {
        signal: abortControllerRef.current.signal,
      });
      if (!response.ok) throw new Error(`Network error: ${response.status}`);
      const data = await response.json();

      if (data?.error) setError(data.error);
      else if (data?.drivers) setDrivers(data.drivers);
      else throw new Error('Invalid data structure from API.');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(`Failed to fetch data: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [currentYear]);

  useEffect(() => {
    fetchChampionshipData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchChampionshipData]);

  const filteredDrivers = drivers.filter(
    (driver) =>
      (driver.name ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (driver.team ?? '').toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const leaderPoints = safeMax(drivers.map((d) => toNumber(d.points)), 0);

  if (loading) {
    return (
      <div className="bg-neutral-950 min-h-screen text-white font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-8 w-full" role="status" aria-label="Loading driver standings">
            <div className="h-16 w-64 bg-neutral-900/60 border border-neutral-800 rounded-md" />
            <div className="space-y-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div key={i} className="h-20 bg-neutral-900/60 border border-neutral-800 rounded-lg w-full" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={fetchChampionshipData} />;

  return (
    <div className="bg-neutral-950 min-h-screen text-white font-sans">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
        <header className="mb-10">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight italic">
            Driver <span className="text-red-500">Standings</span>
          </h1>
          <p className="text-lg text-neutral-300 font-medium tracking-wide mt-2">{currentYear} Season Championship</p>
        </header>

        <div className="relative mb-10 max-w-xl">
          <label htmlFor="drivers-search-input" className="sr-only">Search drivers by name or team</label>
          <input
            id="drivers-search-input"
            type="search"
            name="driver-search"
            autoComplete="off"
            spellCheck={false}
            value={searchTerm}
            placeholder="Search by driver or team..."
            className="w-full bg-neutral-900/80 backdrop-blur-xs border border-neutral-800 rounded-md py-3.5 pl-12 pr-4 text-white focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-ui font-medium"
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={20} aria-hidden="true" />
        </div>

        <div className="space-y-4">
          {filteredDrivers.length > 0 ? (
            filteredDrivers.map((driver, index) => {
              const teamColor = getDriverColor(driver.name, driver.team);
              const logo = driver.team ? teamLogos[driver.team] : undefined;
              const driverSlug = driver.id ?? ((driver.name ?? '').toLowerCase().replace(/\s+/g, '_') || `driver_${index}`);

              const isP1 = driver.position === 1;
              const animationDelay = `${Math.min(index * 0.04, 0.3)}s`;
              const pointsGap = isP1 ? 'LEADER' : `-${leaderPoints - (driver.points ?? 0)}`;
              const dominancePercentage = leaderPoints > 0 ? ((driver.points ?? 0) / leaderPoints) * 100 : 0;

              return (
                <Link
                  key={driverSlug}
                  to={`/driver/${encodeURIComponent(driverSlug)}`}
                  viewTransition
                  onMouseEnter={() => preloadRouteChunk(`/driver/${encodeURIComponent(driverSlug)}`)}
                  onFocus={() => preloadRouteChunk(`/driver/${encodeURIComponent(driverSlug)}`)}
                  onClick={() => applyNavigationDirection('/drivers', `/driver/${encodeURIComponent(driverSlug)}`)}
                  className="block relative group animate-fade-in-up rounded-lg"
                  style={{ animationFillMode: 'both', animationDelay }}
                >
                  <div className={`relative flex items-stretch bg-neutral-900/90 backdrop-blur-md border rounded-r-lg rounded-l-xs overflow-hidden transition-ui duration-200 group-hover:border-neutral-500 ${isP1 ? 'border-yellow-500/50' : 'border-neutral-800'}`}>
                    <div
                      className="absolute bottom-0 left-0 h-1 transition-ui duration-700 ease-out z-30"
                      style={{ width: `${dominancePercentage}%`, backgroundColor: teamColor }}
                    />

                    <div className="w-14 sm:w-20 flex items-center justify-center shrink-0 z-20" style={{ backgroundColor: teamColor }}>
                      <span className="text-2xl sm:text-4xl font-black italic text-neutral-950 tracking-tighter">{driver.position}</span>
                    </div>

                    <div className="grow min-w-0 flex items-center p-4 md:p-6 z-10 relative overflow-hidden">
                      {logo && (
                        <img
                          src={logo}
                          width={160}
                          height={160}
                          className="absolute -right-4 -bottom-6 h-32 md:h-40 w-auto opacity-5 pointer-events-none grayscale group-hover:grayscale-0 group-hover:opacity-10 transition-ui duration-500"
                          alt=""
                        />
                      )}

                      <div className="flex flex-col min-w-0 gap-1.5 z-20">
                        <div className="flex items-center gap-3 min-w-0">
                          <h2 className="text-xl sm:text-2xl md:text-3xl font-black uppercase tracking-tighter italic text-white group-hover:text-red-400 transition-colors truncate">{driver.name}</h2>
                          <span className="hidden sm:inline-block text-xs font-mono font-bold bg-white/10 px-2 py-1 rounded-xs text-neutral-200 shrink-0">{driver.abbreviation}</span>
                          {isP1 && <Trophy size={22} className="text-yellow-400 fill-yellow-400/20 shrink-0" aria-hidden="true" />}
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          {logo && <img src={logo} width={20} height={16} className="h-4 w-auto brightness-200 opacity-80 shrink-0" alt="" />}
                          <span className="text-xs md:text-sm font-bold text-neutral-300 tracking-normal truncate">{driver.team}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-5 md:gap-10 pr-4 md:pr-8 py-4 z-20 bg-linear-to-l from-neutral-900 via-neutral-900/80 to-transparent pl-6">
                      <div className="hidden sm:flex flex-col items-end">
                        <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest mb-1">Wins</span>
                        <span className="text-xl font-bold text-neutral-200">{driver.wins}</span>
                      </div>
                      <div className="hidden sm:flex flex-col items-end">
                        <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest mb-1">Podiums</span>
                        <span className="text-xl font-bold text-neutral-200">{driver.podiums}</span>
                      </div>
                      <div className="flex flex-col items-end min-w-[70px] md:min-w-[90px]">
                        <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest mb-1">Points</span>
                        <div className="flex flex-col items-end leading-none">
                          <div className="flex items-center gap-2">
                            <span className="text-3xl sm:text-4xl md:text-5xl font-black italic text-white tracking-tighter">{driver.points}</span>
                            {(driver.points_last_race ?? 0) > 0 && (
                              <span className="text-green-400 text-xs font-bold flex items-center gap-0.5 mt-2 bg-green-500/10 px-1.5 py-0.5 rounded-xs">
                                <ArrowUp size={12} strokeWidth={3} aria-hidden="true" /> {driver.points_last_race}
                              </span>
                            )}
                          </div>
                          <span className={`text-xs font-bold mt-2 tracking-widest ${isP1 ? 'text-yellow-400' : 'text-neutral-400'}`}>
                            {pointsGap}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })
          ) : (
            <div className="text-center p-12 bg-neutral-900/50 border border-neutral-800 rounded-lg">
              <span className="text-xl font-bold text-neutral-400 italic tracking-tight uppercase">No Drivers Found</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DriversPage;
