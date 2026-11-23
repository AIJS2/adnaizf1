import { TeamProfile, DriverProfile } from '../types/f1';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ErrorState from '../components/layout/ErrorState';
import { Search, Trophy, ArrowUp, ArrowUpRight } from 'lucide-react';
import { fetchChampionship, type ChampionshipPayload } from '../services/api';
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

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipPayload, Error>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionship(currentYear, signal),
  });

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
          <div className="motion-safe:animate-pulse space-y-8 w-full" role="status" aria-label="Loading constructor standings">
            <div className="h-28 w-80 bg-neutral-900/70 border border-white/10 rounded-2xl" />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-64 bg-neutral-900/70 border border-white/10 rounded-2xl" />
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
          <span className="pit-kicker text-red-400 mb-2 block">WCC CONSTRUCTORS CHAMPIONSHIP</span>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight italic font-display uppercase">
            F1 Teams <span className="text-red-500">{currentYear}</span>
          </h1>
          <p className="text-sm sm:text-base text-neutral-300 font-medium tracking-wide mt-2">
            {currentYear} Constructor Championship & Official Team Car Profiles
          </p>
        </header>

        <div className="relative mb-8 max-w-xl">
          <label htmlFor="teams-search-input" className="sr-only">Search constructors by name</label>
          <input
            id="teams-search-input"
            type="search"
            name="team-search"
            autoComplete="off"
            spellCheck={false}
            value={searchTerm}
            placeholder="Search by team name..."
            className="w-full bg-neutral-900/90 border border-white/10 rounded-xl py-3.5 pl-12 pr-4 text-chalk placeholder:text-neutral-400 focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-ui font-medium"
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={20} aria-hidden="true" />
        </div>

        {filteredTeams.length > 0 ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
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
                  className={`group pit-panel relative flex flex-col justify-between overflow-hidden rounded-2xl border transition-ui duration-200 hover:-translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                    isP1 ? 'border-amber-400/50 hover:border-amber-300/80' : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="h-1 w-full" style={{ backgroundColor: teamColor }} aria-hidden="true" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-12 right-0 w-72 h-72 rounded-full blur-3xl opacity-20 group-hover:opacity-35 transition-opacity"
                    style={{ backgroundColor: teamColor }}
                  />

                  <div className="relative z-10 p-5 sm:p-6 flex flex-col gap-5">
                    {/* Header Row: Rank + Logo + Team Name + Points */}
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center font-black italic text-xl font-mono text-neutral-950 shrink-0 tabular-nums"
                          style={{ backgroundColor: teamColor }}
                        >
                          P{rank}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {logo && (
                              <img
                                src={logo}
                                width={28}
                                height={24}
                                loading="lazy"
                                decoding="async"
                                className={`h-6 w-auto object-contain shrink-0 ${getTeamLogoToneClass(team.name)}`}
                                alt=""
                              />
                            )}
                            <h2 className="text-xl sm:text-2xl font-black uppercase italic font-display tracking-tight text-chalk group-hover:text-red-400 transition-colors truncate">
                              {team.name}
                            </h2>
                            {isP1 && (
                              <Trophy size={18} className="text-amber-400 fill-amber-400/20 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs font-mono text-neutral-400 mt-1 tabular-nums">
                            <span>Wins: <strong className="text-neutral-200">{team.wins ?? 0}</strong></span>
                            <span>·</span>
                            <span>Podiums: <strong className="text-neutral-200">{team.podiums ?? 0}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl sm:text-4xl font-black italic font-mono tracking-tight text-chalk tabular-nums">
                            {formatPoints(team.points)}
                          </span>
                          <span className="text-[11px] font-mono font-bold text-neutral-400">PTS</span>
                        </div>
                        {(team.points_last_race || 0) > 0 && (
                          <span className="text-emerald-400 text-xs font-mono font-bold inline-flex items-center gap-0.5 mt-1 bg-emerald-500/10 px-1.5 py-0.5 rounded-xs tabular-nums">
                            <ArrowUp size={11} strokeWidth={3} aria-hidden="true" />
                            {formatPoints(team.points_last_race)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2026 F1 Car Side-Profile Showcase */}
                    <div className="relative py-3 px-2 rounded-xl bg-[#0b0d10]/70 border border-white/5 overflow-hidden">
                      <TeamCarImage
                        teamName={team.name}
                        imgClassName="max-h-24 sm:max-h-28 mx-auto motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:translate-x-1.5"
                      />
                    </div>

                    {/* Driver Duo Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/10">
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
                                <div className="text-xs font-bold text-chalk truncate max-w-[140px]">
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

                      <span className="ml-auto inline-flex items-center gap-1 text-xs font-mono font-bold text-neutral-300 group-hover:text-chalk transition-colors">
                        Profile <ArrowUpRight size={14} aria-hidden="true" />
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
              No Teams Found
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default TeamsPage;
