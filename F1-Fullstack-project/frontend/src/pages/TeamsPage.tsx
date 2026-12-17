import { TeamProfile, DriverProfile } from '../types/f1';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ErrorState from '../components/layout/ErrorState';
import { ListFilter, Trophy, ArrowUp, ArrowUpRight, X } from 'lucide-react';
import { fetchChampionship } from '../services/api';
import { fetchChampionshipWithFallback, type ChampionshipWithFallback } from '../utils/seasonFallback';
import {
  teamLogos,
  getTeamColor,
  getTeamLogoToneClass,
  resolveTeamAssetKey,
  getDriverColor,
} from '../data/teamData';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { formatPoints, toNumber } from '../utils/data';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { applyNavigationDirection, preloadRouteChunk } from '../utils/routeTransitions';

function TeamsPage() {
  useDocumentTitle('Constructor Standings');
  const [searchTerm, setSearchTerm] = useState('');

  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipWithFallback, Error>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionshipWithFallback(currentYear, signal, fetchChampionship),
  });

  const activeYear = data?.year ?? currentYear;
  const isFallbackSeason = Boolean(data?.isFallbackSeason);

  const teams: TeamProfile[] = useMemo(() => {
    const raw = data?.teams ?? [];
    return [...raw].sort((a, b) => {
      const pA = typeof a.position === 'number' && a.position > 0 ? a.position : Number.MAX_SAFE_INTEGER;
      const pB = typeof b.position === 'number' && b.position > 0 ? b.position : Number.MAX_SAFE_INTEGER;
      if (pA !== pB) return pA - pB;
      return toNumber(b.points) - toNumber(a.points);
    });
  }, [data]);

  const drivers: DriverProfile[] = useMemo(() => data?.drivers ?? [], [data]);

  const driversByTeamKey = useMemo(() => {
    const map = new Map<string, DriverProfile[]>();
    for (const dr of drivers) {
      const key = resolveTeamAssetKey(dr.team) || dr.team.toLowerCase().trim();
      const bucket = map.get(key) ?? [];
      bucket.push(dr);
      map.set(key, bucket);
    }
    return map;
  }, [drivers]);

  const query = searchTerm.trim().toLowerCase();
  const filteredTeams = teams.filter((team) =>
    !query ? true : team.name.toLowerCase().includes(query),
  );

  if (loading) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10">
          <div className="motion-safe:animate-pulse space-y-6 w-full" role="status" aria-label="Loading constructor standings">
            <span className="sr-only">Loading constructor standings...</span>
            <div className="h-28 w-full pit-panel rounded-xs" />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 pit-panel rounded-xs" />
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
              <span className="pit-kicker text-red-400">WCC CONSTRUCTORS CHAMPIONSHIP</span>
              {isFallbackSeason && (
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                  {currentYear} Pre-Season · Showing {activeYear} Final
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight italic font-display uppercase text-chalk leading-tight">
              F1 Teams <span className="text-red-500">{activeYear}</span>
            </h1>
            <p className="text-xs sm:text-sm text-neutral-400 font-medium mt-1">
              {activeYear} Constructor Championship &amp; Official Team Car Profiles
            </p>
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <label htmlFor="teams-search-input" className="sr-only">Filter constructors by name</label>
            <input
              id="teams-search-input"
              type="search"
              name="team-search"
              autoComplete="off"
              spellCheck={false}
              value={searchTerm}
              placeholder="Filter constructors by team name..."
              className="h-11 sm:h-9 w-full bg-[#08090b] border border-white/15 rounded-xs pl-9 pr-9 text-sm sm:text-xs font-mono text-chalk placeholder:text-neutral-500 focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500/40 transition-colors [&::-webkit-search-cancel-button]:hidden"
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <ListFilter className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={14} aria-hidden="true" />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear team filter"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-chalk hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {filteredTeams.length > 0 ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
            {filteredTeams.map((team, index) => {
              const teamColor = getTeamColor(team.name);
              const logo = teamLogos[team.name];
              const teamSlug = team.id ?? team.name.toLowerCase().replace(/\s+/g, '_');
              const teamKey = resolveTeamAssetKey(team.name) || team.name.toLowerCase().trim();
              const teamDrivers = (driversByTeamKey.get(teamKey) ?? team.drivers ?? []).slice(0, 2);
              const rank = team.position ?? index + 1;
              const isP1 = rank === 1;

              return (
                <Link
                  key={teamSlug}
                  to={`/team/${encodeURIComponent(teamSlug)}`}
                  viewTransition
                  onMouseEnter={() => preloadRouteChunk(`/team/${encodeURIComponent(teamSlug)}`)}
                  onFocus={() => preloadRouteChunk(`/team/${encodeURIComponent(teamSlug)}`)}
                  onClick={() => applyNavigationDirection('/teams', `/team/${encodeURIComponent(teamSlug)}`)}
                  className="group pit-panel relative flex flex-col justify-between overflow-hidden rounded-xs border border-white/10 hover:border-white/25 border-l-2 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 h-full"
                  style={{ borderLeftColor: teamColor }}
                >
                  <div className="p-4 sm:p-6 flex flex-col justify-between gap-4 h-full">
                    {/* Header Row: Rank + Logo + Team Name + Points */}
                    <div className="flex items-start justify-between gap-2.5 sm:gap-4">
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                        <div
                          className="min-w-10 sm:min-w-12 h-9 sm:h-10 px-2 sm:px-2.5 rounded-xs bg-[#08090b] border border-white/15 flex items-center justify-center font-black italic text-base sm:text-lg font-mono shrink-0 tabular-nums"
                          style={{ color: teamColor }}
                        >
                          <span className="pr-0.5">P{rank}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                            {logo && (
                              <img
                                src={logo}
                                width={28}
                                height={24}
                                loading="lazy"
                                decoding="async"
                                className={`h-5 sm:h-6 w-auto object-contain shrink-0 ${getTeamLogoToneClass(team.name)}`}
                                alt=""
                              />
                            )}
                            <h2 className="text-lg sm:text-2xl font-black uppercase italic font-display tracking-tight leading-tight text-chalk group-hover:text-red-400 transition-colors pr-1 wrap-break-word min-w-0">
                              {team.name}
                            </h2>
                            {isP1 && (
                              <Trophy size={15} className="text-amber-400 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono text-neutral-400 mt-1 tabular-nums">
                            <span>Wins: <strong className="text-neutral-200">{team.wins ?? 0}</strong></span>
                            <span aria-hidden="true">·</span>
                            <span>Podiums: <strong className="text-neutral-200">{team.podiums ?? 0}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0">
                        <div className="flex items-baseline gap-1 sm:gap-1.5">
                          <span className="text-2xl sm:text-4xl font-black italic font-mono tracking-tight text-chalk tabular-nums pr-1">
                            {formatPoints(team.points)}
                          </span>
                          <span className="text-[10px] sm:text-[11px] font-mono font-bold text-neutral-400">PTS</span>
                        </div>
                        {(team.points_last_race || 0) > 0 && (
                          <span className="text-emerald-400 text-xs font-mono font-bold inline-flex items-center gap-0.5 mt-1 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded-xs tabular-nums">
                            <ArrowUp size={11} strokeWidth={3} aria-hidden="true" />
                            {formatPoints(team.points_last_race)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* F1 Car Side-Profile Showcase */}
                    <div className="py-3 px-3 rounded-xs bg-[#08090b] border border-white/10">
                      <TeamCarImage
                        teamName={team.name}
                        imgClassName="max-h-24 sm:max-h-28 mx-auto"
                      />
                    </div>

                    {/* Driver Duo Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-4 min-w-0">
                        {teamDrivers.map((dr, idx) => {
                          const codeOrName = dr.abbreviation || dr.code || dr.name;
                          const drColor = getDriverColor(codeOrName, team.name);
                          return (
                            <div
                              key={dr.id || dr.driverId || `${dr.name}-${idx}`}
                              className="flex items-center gap-2 min-w-0"
                            >
                              <DriverPortrait
                                codeOrName={codeOrName}
                                name={dr.name}
                                teamColor={drColor}
                                variant="avatar"
                                className="w-8 h-8 shrink-0 text-[10px]"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-chalk leading-tight">
                                  {dr.name}
                                </div>
                                <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                                  {dr.driver_number ? `#${dr.driver_number} · ` : ''}
                                  {formatPoints(dr.points)} pts
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <span className="ml-auto inline-flex items-center gap-1 text-xs font-mono font-bold uppercase tracking-wider text-neutral-300 group-hover:text-chalk transition-colors">
                        Profile <ArrowUpRight size={14} aria-hidden="true" />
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
              No Teams Found
            </span>
            {searchTerm && (
              <>
                <p className="text-xs text-neutral-400 mt-2">
                  No constructors match &ldquo;{searchTerm}&rdquo; in the {activeYear} standings.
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

export default TeamsPage;
