import { DriverProfile } from '../types/f1';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ErrorState from '../components/layout/ErrorState';
import { Search, Trophy } from 'lucide-react';
import { fetchChampionship, type ChampionshipPayload } from '../services/api';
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

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipPayload, Error>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionship(currentYear, signal),
  });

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
          <div className="motion-safe:animate-pulse space-y-8 w-full" role="status" aria-label="Loading driver standings">
            <div className="h-28 w-80 bg-neutral-900/70 border border-white/10 rounded-2xl" />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-72 bg-neutral-900/70 border border-white/10 rounded-xl" />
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
        <header className="pit-panel rounded-2xl p-6 sm:p-8 mb-8 relative overflow-hidden">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
          <span className="pit-kicker text-red-400 mb-2 block">WDC CHAMPIONSHIP ROSTER</span>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight italic font-display uppercase">
            F1 Drivers <span className="text-red-500">{currentYear}</span>
          </h1>
          <p className="text-sm sm:text-base text-neutral-300 font-medium tracking-wide mt-2">
            Drivers in the {currentYear} championship, ordered by the current world standings.
          </p>
        </header>

        <div className="relative mb-8 max-w-xl">
          <label htmlFor="drivers-search-input" className="sr-only">Search drivers by name or team</label>
          <input
            id="drivers-search-input"
            type="search"
            name="driver-search"
            autoComplete="off"
            spellCheck={false}
            value={searchTerm}
            placeholder="Search by driver, team, or racing number..."
            className="w-full bg-neutral-900/90 border border-white/10 rounded-xl py-3.5 pl-12 pr-4 text-chalk placeholder:text-neutral-400 focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-ui font-medium"
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={20} aria-hidden="true" />
        </div>

        {filteredDrivers.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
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
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-[#0b0d10] transition-ui duration-200 hover:-translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                    isP1 ? 'border-amber-400/50 hover:border-amber-300/80' : 'border-white/10 hover:border-white/30'
                  }`}
                >
                  {/* Subtle top accent stripe on hover matching team livery */}
                  <div
                    className="h-0.5 w-full opacity-70 group-hover:opacity-100 transition-opacity"
                    style={{ backgroundColor: teamColor }}
                    aria-hidden="true"
                  />

                  {/* Watermark Driver Racing Number */}
                  {racingNum > 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute top-2 right-3 z-10 text-4xl sm:text-5xl font-black italic tracking-tighter tabular-nums text-white/15"
                    >
                      {racingNum}
                    </span>
                  )}

                  {/* Portrait Cutout Stage */}
                  <div className="relative h-48 sm:h-56 w-full overflow-hidden flex items-end justify-center pt-3">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-35 group-hover:opacity-55 transition-opacity duration-300"
                      style={{
                        backgroundImage: `radial-gradient(circle at 50% 35%, ${teamColor}40, transparent 72%)`,
                      }}
                    />
                    <DriverPortrait
                      codeOrName={codeOrName}
                      name={driver.name}
                      teamColor={teamColor}
                      variant="cutout"
                      className="relative z-10 h-full w-[86%]"
                      imgClassName="h-full w-full object-contain object-top motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.04]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-20 z-20 bg-linear-to-t from-[#0b0d10] via-[#0b0d10]/85 to-transparent"
                    />
                  </div>

                  {/* Card Footer */}
                  <div className="relative z-30 -mt-3 px-4 pb-4 pt-1 flex flex-col gap-1.5">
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
                          className="ml-auto text-amber-400 fill-amber-400/20 shrink-0"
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
                            className="block text-lg sm:text-xl font-black italic font-display tracking-tight text-chalk group-hover:text-red-400 transition-colors truncate"
                          >
                            {lastName}
                          </span>
                          <span className="sr-only">{driver.name}</span>
                        </>
                      ) : (
                        <span className="block text-lg sm:text-xl font-black italic font-display tracking-tight text-chalk group-hover:text-red-400 transition-colors truncate">
                          {driver.name}
                        </span>
                      )}
                    </h2>

                    <div className="flex items-center gap-2 min-w-0 pt-0.5">
                      <span
                        className="w-[3px] h-3.5 rounded-full shrink-0"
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
          <div className="text-center p-12 bg-neutral-900/50 border border-white/10 rounded-xl">
            <span className="text-xl font-bold text-neutral-300 italic tracking-tight uppercase">
              No Drivers Found
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default DriversPage;
