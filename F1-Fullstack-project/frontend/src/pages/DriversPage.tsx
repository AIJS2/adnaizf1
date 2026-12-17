import { DriverProfile } from '../types/f1';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ErrorState from '../components/layout/ErrorState';
import { ListFilter, Trophy, X } from 'lucide-react';
import { fetchChampionship } from '../services/api';
import { fetchChampionshipWithFallback, type ChampionshipWithFallback } from '../utils/seasonFallback';
import { getDriverColor } from '../data/teamData';
import { getDriverBio, splitDriverName } from '../data/driverBio';
import { DriverPortrait } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { formatPoints, toNumber } from '../utils/data';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';

function DriversPage() {
  useDocumentTitle('Driver Standings');
  const [searchTerm, setSearchTerm] = useState('');

  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipWithFallback, Error>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionshipWithFallback(currentYear, signal, fetchChampionship),
  });

  const activeYear = data?.year ?? currentYear;
  const isFallbackSeason = Boolean(data?.isFallbackSeason);

  const sortedDrivers: DriverProfile[] = useMemo(() => {
    const raw = data?.drivers ?? [];
    return [...raw].sort((a, b) => {
      const posA = typeof a.position === 'number' && a.position > 0 ? a.position : Number.MAX_SAFE_INTEGER;
      const posB = typeof b.position === 'number' && b.position > 0 ? b.position : Number.MAX_SAFE_INTEGER;
      if (posA !== posB) return posA - posB;
      return toNumber(b.points) - toNumber(a.points);
    });
  }, [data]);

  const query = searchTerm.trim().toLowerCase();
  const filteredDrivers = sortedDrivers.filter((driver) => {
    if (!query) return true;
    return (
      (driver.name ?? '').toLowerCase().includes(query) ||
      (driver.team ?? '').toLowerCase().includes(query) ||
      (driver.abbreviation ?? driver.code ?? '').toLowerCase().includes(query) ||
      String(driver.driver_number ?? driver.number ?? '').includes(query)
    );
  });

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-6 w-full" role="status" aria-label="Loading driver standings">
            <span className="sr-only">Loading driver standings...</span>
            <div className="h-28 w-full pit-panel rounded-xs" />
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-72 pit-panel rounded-xs" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <ErrorState message={error.message} onRetry={() => { void refetch(); }} />;

  return (
    <div className="bg-tarmac min-h-screen text-chalk font-sans">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-4 sm:p-6 mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="pit-kicker text-red-400">WDC CHAMPIONSHIP ROSTER</span>
              {isFallbackSeason && (
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                  {currentYear} Pre-Season · Showing {activeYear} Final
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight italic font-display uppercase text-chalk leading-tight">
              F1 Drivers <span className="text-red-500">{activeYear}</span>
            </h1>
            <p className="text-xs sm:text-sm text-neutral-400 font-medium mt-1">
              {isFallbackSeason
                ? `Final ${activeYear} championship standings while the ${currentYear} season awaits Round 1.`
                : `Drivers in the ${activeYear} championship, ordered by the current world standings.`}
            </p>
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <label htmlFor="drivers-search-input" className="sr-only">Filter drivers by name, team, or number</label>
            <input
              id="drivers-search-input"
              type="search"
              name="driver-search"
              autoComplete="off"
              spellCheck={false}
              value={searchTerm}
              placeholder="Filter roster by driver, team, or #..."
              className="h-11 sm:h-9 w-full bg-[#08090b] border border-white/15 rounded-xs pl-9 pr-9 text-sm sm:text-xs font-mono text-chalk placeholder:text-neutral-500 focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500/40 transition-colors [&::-webkit-search-cancel-button]:hidden"
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <ListFilter className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={14} aria-hidden="true" />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear driver filter"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-chalk hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {filteredDrivers.length > 0 ? (
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {filteredDrivers.map((driver, index) => {
              const codeOrName = driver.abbreviation || driver.code || driver.name;
              const teamColor = getDriverColor(codeOrName, driver.team);
              const bio = getDriverBio(codeOrName) ?? getDriverBio(driver.name);
              const racingNum =
                (driver.driver_number && driver.driver_number > 0 ? driver.driver_number : undefined) ??
                (driver.number > 0 ? driver.number : undefined) ??
                bio?.number ??
                0;
              const driverSlug =
                driver.id ?? ((driver.name ?? '').toLowerCase().replace(/\s+/g, '_') || `driver_${index}`);
              const rank = driver.position ?? index + 1;
              const isP1 = rank === 1;
              const { firstName, lastName } = splitDriverName(driver.name);

              return (
                <Link
                  key={driverSlug}
                  to={`/driver/${encodeURIComponent(driverSlug)}`}
                  viewTransition
                  onMouseEnter={() => preloadRouteChunk(`/driver/${encodeURIComponent(driverSlug)}`)}
                  onFocus={() => preloadRouteChunk(`/driver/${encodeURIComponent(driverSlug)}`)}
                  onClick={() => applyNavigationDirection('/drivers', `/driver/${encodeURIComponent(driverSlug)}`)}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-xs border border-white/10 hover:border-white/25 border-l-2 bg-[#0b0d10] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
                  style={{ borderLeftColor: teamColor }}
                >
                  {/* Watermark Driver Racing Number */}
                  {racingNum > 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute top-2.5 right-3 pr-1 z-20 text-3xl sm:text-4xl font-black italic tracking-tighter tabular-nums text-white/[0.12]"
                    >
                      {racingNum}
                    </span>
                  )}

                  {/* Portrait Cutout Stage (Waist-up broadcast crop) */}
                  <div className="relative h-52 sm:h-56 w-full overflow-hidden bg-[#08090b] border-b border-white/[0.08] flex items-start justify-center pt-3">
                    <DriverPortrait
                      codeOrName={codeOrName}
                      name={driver.name}
                      teamColor={teamColor}
                      variant="cutout"
                      priority={index < 4}
                      className="relative z-10 min-h-full w-full border-0"
                      imgClassName="h-[205%] object-top!"
                    />
                  </div>

                  {/* Card Footer */}
                  <div className="p-3.5 sm:p-4 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold text-neutral-300 tabular-nums">
                      <CountryFlag
                        code={bio?.countryCode}
                        className="w-4 h-3 rounded-[2px] object-cover shrink-0 ring-1 ring-white/15"
                      />
                      <span>
                        P{rank} · {formatPoints(driver.points)} pts
                      </span>
                      {isP1 && (
                        <Trophy
                          size={13}
                          className="ml-auto text-amber-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <h2 className="min-w-0 leading-tight">
                      {firstName ? (
                        <>
                          <span aria-hidden="true" className="block text-xs font-medium text-neutral-300 truncate">
                            {firstName}
                          </span>
                          <span
                            aria-hidden="true"
                            className="block text-lg sm:text-xl font-black italic font-display tracking-tight leading-tight wrap-break-word text-chalk group-hover:text-red-400 transition-colors pr-2"
                          >
                            {lastName}
                          </span>
                          <span className="sr-only">{driver.name}</span>
                        </>
                      ) : (
                        <span className="block text-lg sm:text-xl font-black italic font-display tracking-tight leading-tight wrap-break-word text-chalk group-hover:text-red-400 transition-colors pr-2">
                          {driver.name}
                        </span>
                      )}
                    </h2>

                    <div className="flex items-center gap-2 min-w-0 pt-0.5">
                      <span
                        className="w-[3px] h-3.5 rounded-none shrink-0"
                        style={{ backgroundColor: teamColor }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-neutral-300 truncate">
                        {driver.team}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="text-center p-10 sm:p-12 pit-panel rounded-xs flex flex-col items-center">
            <span className="text-xl font-bold text-neutral-300 italic tracking-tight uppercase">
              No Drivers Found
            </span>
            {searchTerm && (
              <>
                <p className="text-xs text-neutral-400 mt-2">
                  No drivers match &ldquo;{searchTerm}&rdquo; in the {activeYear} standings.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="mt-4 inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center px-4 rounded-xs bg-[#08090b] hover:bg-neutral-900 border border-white/15 text-xs font-mono font-bold uppercase tracking-wider text-chalk transition-colors cursor-pointer"
                >
                  Clear filter
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default DriversPage;
