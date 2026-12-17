import { useState, useMemo, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import {
  ListFilter,
  Trophy,
  Crown,
  User,
  AlertTriangle,
  Loader2,
  Medal,
  ChevronRight,
  GitCompareArrows,
  Factory,
  TrendingUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
} from 'lucide-react';
import { teamLogos, getTeamColor, getDriverColor, getTeamLogoToneClass, getDriverPortraitUrl } from '../data/teamData';
import { getDriverBio } from '../data/driverBio';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { fetchAllRaces, fetchChampionship, fetchStandings } from '../services/api';
import type { ChampionshipPayload } from '../services/api';
import {
  fetchChampionshipWithFallback,
  fetchStandingsWithFallback,
  type ChampionshipWithFallback,
} from '../utils/seasonFallback';
import { SessionResultEntry } from '../types/f1';
import ChampionshipWorm from '../components/ChampionshipWorm';
import ChampionshipClinchBanner from '../components/championship/ChampionshipClinchBanner';
import {
  compareChampionshipEntries,
  evaluateChampionship,
  ChampionshipEntry,
  ChampionshipRace,
} from '../utils/championshipMath';
import { formatPoints, roundPoints, safeMax, toNumber } from '../utils/data';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type ChampionshipView = {
  drivers: NonNullable<ChampionshipPayload['drivers']>;
  teams: NonNullable<ChampionshipPayload['teams']>;
  session_results: SessionResultEntry[];
  source?: string;
  year?: number;
  requestedYear?: number;
  isFallbackSeason?: boolean;
};

const EMPTY_CHAMPIONSHIP: ChampionshipView = {
  drivers: [],
  teams: [],
  session_results: [],
};

interface LeaderboardEntry extends ChampionshipEntry {
  id: string;
  name: string;
  team?: string;
  teamId?: string;
  points: number;
  position: number;
  wins: number;
  podiums: number;
  dnfs: number;
  pointsLastRace?: number;
  abbreviation?: string;
  driverNumber?: number;
  color?: string;
  country?: string;
}

type SortField = 'position' | 'points' | 'wins' | 'podiums' | 'dnfs' | 'pointsLastRace';
type SortOrder = 'asc' | 'desc';

// =======================================================================
// --- PODIUM CARD (Top 3 Broadcast Showcase) ---
// =======================================================================
interface PodiumCardProps {
  entry: LeaderboardEntry;
  rank: number;
  type: 'driver' | 'constructor';
  maxPoints: number;
  leaderPoints: number;
  isClinched?: boolean;
  isEliminated?: boolean;
  className?: string;
}

const PodiumCard = ({
  entry,
  rank,
  type,
  maxPoints,
  leaderPoints,
  isClinched,
  isEliminated,
  className = '',
}: PodiumCardProps) => {
  const teamColor =
    type === 'driver' && entry.team
      ? getDriverColor(entry.name, entry.team)
      : getTeamColor(entry.name);
  const logoToneClass = getTeamLogoToneClass(type === 'driver' && entry.team ? entry.team : entry.name);

  const rankLabel =
    rank === 0
      ? isClinched
        ? 'World Champion'
        : 'Championship Leader'
      : rank === 1
        ? isEliminated || isClinched
          ? 'Runner-up'
          : 'Title Contender'
        : 'Third Place';

  const medalColor =
    rank === 0 ? '#f2c94c' : rank === 1 ? '#d7dce2' : '#c98a4b';

  const posClass =
    rank === 0
      ? 'bg-[#f2c94c] text-neutral-950'
      : rank === 1
        ? 'bg-[#d7dce2] text-neutral-950'
        : 'bg-[#c98a4b] text-neutral-950';

  const pct = maxPoints > 0 ? Math.max(5, (entry.points / maxPoints) * 100) : 5;
  const gap = rank === 0 ? null : roundPoints(leaderPoints - entry.points);
  const gapDisplay =
    gap === null
      ? isClinched
        ? 'Clinched'
        : 'Leader'
      : gap > 0
        ? `-${formatPoints(gap)}`
        : 'Tied';

  const linkTo =
    type === 'driver'
      ? `/driver/${entry.id || entry.name.toLowerCase().replace(/\s+/g, '_')}`
      : `/team/${entry.id || entry.name.toLowerCase().replace(/\s+/g, '_')}`;

  const bio =
    type === 'driver'
      ? (getDriverBio(entry.abbreviation || entry.name) ?? getDriverBio(entry.name))
      : null;

  return (
    <Link
      to={linkTo}
      className={`block group h-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${className}`}
    >
      <div className="bc-card relative h-full overflow-hidden transition-colors hover:bg-[#13161b]">
        {/* Dual-signal top accent bar: medal rank + constructor color */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 z-20 flex h-1">
          <span className="w-12 shrink-0" style={{ backgroundColor: medalColor }} />
          <span className="flex-1" style={{ backgroundColor: teamColor }} />
        </div>

        {/* Subtle constructor wash behind right cutout only, preserving left text contrast */}
        <span
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(115deg, transparent 42%, ${teamColor}2e 100%)`,
          }}
        />

        <div
          className={`relative z-10 grid h-full ${
            type === 'driver'
              ? 'grid-cols-[minmax(0,1fr)_6.75rem] sm:grid-cols-[minmax(0,1fr)_7.5rem]'
              : 'grid-cols-1'
          } min-h-[188px]`}
        >
          <div className="flex min-w-0 flex-col justify-between gap-3.5 p-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`lt-pos inline-flex h-7 min-w-9 shrink-0 items-center justify-center px-2 text-sm font-black italic ${posClass}`}
                >
                  P{rank + 1}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-300 truncate">
                  {rankLabel}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2 text-xs text-neutral-300">
                {bio?.countryCode && (
                  <CountryFlag
                    code={bio.countryCode}
                    className="w-4 h-3 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                  />
                )}
                {entry.driverNumber && (
                  <span className="font-black tabular-nums text-neutral-200">
                    #{entry.driverNumber}
                  </span>
                )}
                {entry.abbreviation && (
                  <span className="font-bold tracking-wider text-neutral-400">
                    {entry.abbreviation}
                  </span>
                )}
                {type === 'constructor' && teamLogos[entry.name] && (
                  <img
                    src={teamLogos[entry.name]}
                    alt={entry.name}
                    width={28}
                    height={22}
                    className={`h-5 w-auto object-contain shrink-0 ${logoToneClass}`}
                  />
                )}
              </div>

              <h3 className="mt-1 text-lg sm:text-xl font-black text-white tracking-tight uppercase italic group-hover:text-red-400 transition-colors leading-tight line-clamp-2 break-words pr-1">
                {entry.name}
              </h3>

              {type === 'driver' && (
                <div className="mt-1 flex items-center gap-2 min-w-0">
                  <span
                    className="h-3 w-1 -skew-x-12 shrink-0"
                    style={{ backgroundColor: teamColor }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-neutral-400 truncate">
                    {entry.team}
                  </span>
                </div>
              )}
            </div>

            {type === 'constructor' && (
              <div className="py-1">
                <TeamCarImage teamName={entry.name} imgClassName="max-h-14 mx-auto" />
              </div>
            )}

            <div className="pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black italic tabular-nums leading-none text-white telemetry-readout">
                    {formatPoints(entry.points)}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    PTS
                  </span>
                </div>

                <dl className="flex items-center gap-3.5 text-xs telemetry-readout">
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Wins
                    </dt>
                    <dd className="font-black tabular-nums text-amber-300">{entry.wins}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Pods
                    </dt>
                    <dd className="font-black tabular-nums text-chalk">{entry.podiums}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                      Gap
                    </dt>
                    <dd className="font-black tabular-nums text-neutral-200">{gapDisplay}</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-2.5 h-1.5 w-full bg-white/[0.08]">
                <div
                  className="h-full transition-[width] duration-300 ease-out"
                  style={{
                    width: `${pct}%`,
                    background: `linear-gradient(90deg, ${teamColor}, ${teamColor}88)`,
                  }}
                />
              </div>
            </div>
          </div>

          {type === 'driver' && (
            <div className="portrait-fade relative flex items-end justify-end overflow-hidden pt-3 pr-1">
              <DriverPortrait
                codeOrName={entry.abbreviation || entry.name}
                name={entry.name}
                teamColor={teamColor}
                variant="cutout"
                pose="front"
                className="h-[164px] w-auto max-w-none object-contain object-bottom"
              />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
};

// =======================================================================
// --- MAIN STATS PAGE ---
// =======================================================================
const StatsPage = () => {
  useDocumentTitle('Championship Standings & Stats');
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<'drivers' | 'constructors' | 'progression'>(
    location.state?.tab || 'drivers',
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<SortField>('position');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipView>({
    queryKey: ['standings', currentYear],
    queryFn: async ({ signal }) => {
      const result = await fetchStandingsWithFallback(
        currentYear,
        signal,
        fetchStandings,
        fetchChampionship,
      );
      return {
        drivers: result.drivers ?? [],
        teams: result.teams ?? [],
        session_results: result.session_results ?? [],
        source: result.source,
        year: result.year,
        requestedYear: result.requestedYear,
        isFallbackSeason: result.isFallbackSeason,
      };
    },
  });

  const { drivers: rawDrivers, teams: rawTeams, session_results: sessionResults } =
    data ?? EMPTY_CHAMPIONSHIP;

  const { data: championshipData } = useQuery<ChampionshipWithFallback>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionshipWithFallback(currentYear, signal, fetchChampionship),
  });

  const activeYear = data?.year ?? championshipData?.year ?? currentYear;
  const isFallbackSeason = Boolean(data?.isFallbackSeason || championshipData?.isFallbackSeason);

  const { data: racesData } = useQuery({
    queryKey: ['races', activeYear],
    queryFn: ({ signal }) => fetchAllRaces(activeYear, signal),
  });

  const wormSessionResults =
    championshipData?.session_results?.length
      ? championshipData.session_results
      : sessionResults;

  // Normalize driver data (preserving FIA countback & half-points)
  const normalizedDrivers: LeaderboardEntry[] = useMemo(() => {
    const mapped = rawDrivers.map((d, index) => {
      const id = d.id || (d.name ? d.name.toLowerCase().replace(/\s+/g, '_') : `driver_${index}`);
      const team = d.team || '';
      const color = getDriverColor(d.abbreviation || d.code || d.name, team);
      return {
        id,
        name: d.name || '-',
        team,
        teamId: (d as { team_id?: string }).team_id || team.toLowerCase().replace(/\s+/g, '_'),
        points: roundPoints(d.points),
        position: toNumber(d.position) || index + 1,
        wins: toNumber(d.wins),
        podiums: toNumber(d.podiums),
        dnfs: toNumber(d.dnfs),
        pointsLastRace: roundPoints(d.points_last_race),
        abbreviation: d.abbreviation || d.code || '',
        driverNumber: d.driver_number || d.number,
        countback: Array.isArray(d.countback) ? d.countback : undefined,
        color,
      };
    });
    mapped.sort(compareChampionshipEntries);
    return mapped.map((entry, idx) => ({ ...entry, position: idx + 1 }));
  }, [rawDrivers]);

  // Normalize constructor data (FIA countback ranked)
  const normalizedTeams: LeaderboardEntry[] = useMemo(() => {
    const mapped = rawTeams.map((t, index) => {
      const id = t.id || (t.name ? t.name.toLowerCase().replace(/\s+/g, '_') : `team_${index}`);
      const color = getTeamColor(t.name);
      return {
        id,
        name: t.name || '-',
        points: roundPoints(t.points),
        position: toNumber(t.position) || index + 1,
        wins: toNumber(t.wins),
        podiums: toNumber(t.podiums),
        dnfs: toNumber((t as { dnfs?: number }).dnfs),
        pointsLastRace: roundPoints((t as { points_last_race?: number }).points_last_race),
        countback: Array.isArray(t.countback) ? t.countback : undefined,
        color,
      };
    });
    mapped.sort(compareChampionshipEntries);
    return mapped.map((entry, idx) => ({ ...entry, position: idx + 1 }));
  }, [rawTeams]);

  const maxDriverPoints = safeMax(normalizedDrivers.map((d) => d.points), 1);
  const maxTeamPoints = safeMax(normalizedTeams.map((t) => t.points), 1);
  const leaderDriverPoints = normalizedDrivers[0]?.points || 0;
  const leaderTeamPoints = normalizedTeams[0]?.points || 0;

  const activeEntries = activeTab === 'constructors' ? normalizedTeams : normalizedDrivers;
  const maxPoints = activeTab === 'constructors' ? maxTeamPoints : maxDriverPoints;
  const leaderPoints = activeTab === 'constructors' ? leaderTeamPoints : leaderDriverPoints;

  const normalizedRaces = useMemo<ChampionshipRace[]>(() => {
    const raw = racesData as unknown;
    return Array.isArray(raw)
      ? (raw as ChampionshipRace[])
      : ((raw as { races?: ChampionshipRace[] } | undefined)?.races ?? []);
  }, [racesData]);

  const championshipCalc = useMemo(() => {
    return evaluateChampionship(activeTab === 'constructors' ? normalizedTeams : normalizedDrivers, {
      races: normalizedRaces,
      isConstructor: activeTab === 'constructors',
    });
  }, [activeTab, normalizedDrivers, normalizedTeams, normalizedRaces]);

  const statusMap = useMemo(() => {
    const map = new Map<
      string,
      { status: string; isChampion: boolean; isEliminated: boolean; canWinTitle: boolean; gapToLeader: number }
    >();
    championshipCalc.entries.forEach((e) => {
      const entryId = e.entry.id || e.entry.name;
      map.set(entryId, {
        status: e.status,
        isChampion: e.isChampion,
        isEliminated: e.isEliminated,
        canWinTitle: e.canWinTitle,
        gapToLeader: e.gapToLeader,
      });
    });
    return map;
  }, [championshipCalc]);

  const filteredEntries = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return activeEntries;

    return activeEntries.filter((entry) => {
      const matchName = entry.name.toLowerCase().includes(term);
      const matchTeam = entry.team ? entry.team.toLowerCase().includes(term) : false;
      const matchAbbr = entry.abbreviation ? entry.abbreviation.toLowerCase().includes(term) : false;
      const matchNumber = entry.driverNumber ? entry.driverNumber.toString().includes(term) : false;
      return matchName || matchTeam || matchAbbr || matchNumber;
    });
  }, [activeEntries, searchTerm]);

  const sortedEntries = useMemo(() => {
    return [...filteredEntries].sort((a, b) => {
      if (sortField === 'position') {
        const cmp = a.position !== b.position ? a.position - b.position : compareChampionshipEntries(a, b);
        return sortOrder === 'asc' ? cmp : -cmp;
      }

      if (sortField === 'points') {
        const cmp = compareChampionshipEntries(a, b);
        return sortOrder === 'desc' ? cmp : -cmp;
      }

      const valA = a[sortField] ?? 0;
      const valB = b[sortField] ?? 0;
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return a.position - b.position;
    });
  }, [filteredEntries, sortField, sortOrder]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder(field === 'position' ? 'asc' : 'desc');
    }
  };

  const podiumEntries =
    !searchTerm && sortField === 'position' && sortOrder === 'asc'
      ? activeEntries.slice(0, 3)
      : [];

  // Tab-aware summary metrics (Drivers tab sums Drivers, Constructors tab sums Constructors)
  const tabTotalWins = useMemo(
    () => activeEntries.reduce((sum, entry) => sum + entry.wins, 0),
    [activeEntries],
  );
  const tabTotalPodiums = useMemo(
    () => activeEntries.reduce((sum, entry) => sum + entry.podiums, 0),
    [activeEntries],
  );
  const distinctWinnersCount = useMemo(
    () => activeEntries.filter((entry) => entry.wins > 0).length,
    [activeEntries],
  );
  const distinctPodiumFinishersCount = useMemo(
    () => activeEntries.filter((entry) => entry.podiums > 0).length,
    [activeEntries],
  );

  const activeLeader = activeEntries[0];
  const activeRunnerUp = activeEntries[1];
  const activeTitleGap =
    activeLeader && activeRunnerUp ? roundPoints(activeLeader.points - activeRunnerUp.points) : null;

  const leaderPortraitUrl =
    activeTab === 'drivers' && activeLeader
      ? getDriverPortraitUrl(activeLeader.abbreviation || activeLeader.name, 'headshot')
      : null;

  return (
    <div className="dash-backdrop min-h-screen text-white font-sans relative selection:bg-red-600 selection:text-white">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-5 sm:py-7 relative z-10 space-y-5">
        {/* 1. CHAMPIONSHIP HEADER (2-TIER HIERARCHY) + 4 KPI SUMMARY CARDS */}
        <section className="bc-card p-4 sm:p-6">
          {/* Header Tier 1: Season Identity, Primary Title, Subtitle */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2.5 text-xs text-neutral-300">
              <span className="bc-chip bg-red-600 px-3 py-0.5 font-black italic tabular-nums text-white">
                {activeYear}
              </span>
              <span className="font-semibold text-neutral-300">
                FIA Formula 1 World Championship
              </span>
              {isFallbackSeason && (
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                  {currentYear} Pre-Season · Showing {activeYear} Final
                </span>
              )}
            </div>

            <h1 className="flex items-center gap-2.5 sm:gap-3 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight italic font-display uppercase text-white leading-none">
              <span
                className="h-8 sm:h-10 lg:h-12 w-2 sm:w-2.5 -skew-x-12 bg-red-600 shrink-0"
                aria-hidden="true"
              />
              <span>
                Championship <span className="text-neutral-400">Standings</span>
              </span>
            </h1>
            <p className="text-neutral-400 mt-2.5 text-xs sm:text-sm font-medium max-w-2xl">
              Official {activeYear} FIA points classification, countback tie-breakers, and round-by-round progression.
            </p>
          </div>

          {/* Header Tier 2: Primary Segmented View Tabs vs Quiet Secondary Quick Links */}
          <div className="mt-5 pt-4 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Championship views"
              className="flex w-full sm:inline-flex sm:w-auto items-center gap-1 border border-white/10 bg-[#08090b] p-1"
            >
              <button
                type="button"
                aria-pressed={activeTab === 'drivers'}
                onClick={() => {
                  setActiveTab('drivers');
                  setSearchTerm('');
                }}
                className={`bc-button inline-flex min-h-11 flex-auto sm:flex-initial items-center justify-center gap-1.5 px-2.5 sm:px-5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'drivers'
                    ? 'bg-red-600 text-white'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <User size={14} className="shrink-0" aria-hidden="true" />
                <span>Drivers</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'constructors'}
                onClick={() => {
                  setActiveTab('constructors');
                  setSearchTerm('');
                }}
                className={`bc-button inline-flex min-h-11 flex-auto sm:flex-initial items-center justify-center gap-1.5 px-2.5 sm:px-5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'constructors'
                    ? 'bg-red-600 text-white'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Factory size={14} className="shrink-0" aria-hidden="true" />
                <span>Constructors</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'progression'}
                onClick={() => {
                  setActiveTab('progression');
                  setSearchTerm('');
                }}
                className={`bc-button inline-flex min-h-11 flex-auto sm:flex-initial items-center justify-center gap-1.5 px-2.5 sm:px-5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'progression'
                    ? 'bg-red-600 text-white'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <TrendingUp size={14} className="shrink-0" aria-hidden="true" />
                <span>Worm</span>
              </button>
            </div>

            <nav
              aria-label="Championship quick links"
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              <Link
                to="/drivers"
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 border border-white/10 bg-[#08090b]/80 hover:border-white/25 hover:bg-[#13161b] px-3 text-neutral-300 hover:text-white text-xs font-semibold transition-colors"
              >
                <User size={13} className="text-neutral-400" aria-hidden="true" />
                <span>Drivers Grid</span>
                <ArrowUpRight size={13} className="text-neutral-400" aria-hidden="true" />
              </Link>
              <Link
                to="/teams"
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 border border-white/10 bg-[#08090b]/80 hover:border-white/25 hover:bg-[#13161b] px-3 text-neutral-300 hover:text-white text-xs font-semibold transition-colors"
              >
                <Factory size={13} className="text-neutral-400" aria-hidden="true" />
                <span>Teams &amp; Cars</span>
                <ArrowUpRight size={13} className="text-neutral-400" aria-hidden="true" />
              </Link>
              <Link
                to="/compare"
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 border border-white/10 bg-[#08090b]/80 hover:border-white/25 hover:bg-[#13161b] px-3 text-neutral-300 hover:text-white text-xs font-semibold transition-colors"
              >
                <GitCompareArrows size={13} className="text-neutral-400" aria-hidden="true" />
                <span>H2H Compare</span>
                <ArrowUpRight size={13} className="text-neutral-400" aria-hidden="true" />
              </Link>
            </nav>
          </div>

          {/* 4 KPI Summary Cards (Strict 3-Tier Visual Hierarchy) */}
          {!loading && !error && activeTab !== 'progression' && (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {/* KPI 1: Leader Card */}
              <div
                className="lt-stat p-4 min-w-0 flex items-center gap-3.5"
                style={{ '--lt-accent': activeLeader?.color || '#e10600' } as CSSProperties}
              >
                {leaderPortraitUrl ? (
                  <img
                    src={leaderPortraitUrl}
                    alt=""
                    aria-hidden="true"
                    width={48}
                    height={48}
                    className="block h-12 w-12 shrink-0 object-cover object-top border border-white/15"
                    style={{
                      background: `linear-gradient(180deg, ${activeLeader?.color ?? '#e10600'}55, #08090b)`,
                    }}
                  />
                ) : activeTab === 'constructors' && activeLeader && teamLogos[activeLeader.name] ? (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-white/15 bg-[#08090b] p-2">
                    <img
                      src={teamLogos[activeLeader.name]}
                      alt=""
                      aria-hidden="true"
                      width={32}
                      height={32}
                      className={`h-7 w-auto object-contain ${getTeamLogoToneClass(activeLeader.name)}`}
                    />
                  </div>
                ) : null}

                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                    {activeTab === 'constructors' ? 'WCC Leader' : 'WDC Leader'}
                  </span>
                  <span
                    className="mt-1 font-black italic uppercase text-white text-base sm:text-lg block leading-snug line-clamp-2 break-words pr-1"
                    data-testid="summary-leader"
                  >
                    {activeLeader?.name || '-'}
                  </span>
                  <span className="mt-1 text-xs font-medium text-neutral-400 block truncate">
                    {activeTab === 'drivers'
                      ? `${activeLeader?.team || 'Formula 1'} · ${championshipCalc.isClinched ? 'Champion' : 'P1 Standing'}`
                      : `${championshipCalc.isClinched ? 'Title Clinched' : 'P1 Standing'} · ${activeLeader?.wins ?? 0} ${(activeLeader?.wins ?? 0) === 1 ? 'win' : 'wins'}`}
                  </span>
                </div>
              </div>

              {/* KPI 2: Leader Points */}
              <div className="lt-stat lt-stat--red p-4 min-w-0 flex flex-col justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Leader Points
                </span>
                <span
                  className="mt-1.5 font-black italic text-white text-2xl sm:text-[26px] block leading-none tabular-nums telemetry-readout"
                  data-testid="summary-top-points"
                >
                  {formatPoints(leaderPoints)}{' '}
                  <span className="text-sm font-bold text-red-400 not-italic">PTS</span>
                </span>
                <span className="mt-1.5 text-xs font-medium text-neutral-400 block truncate telemetry-readout">
                  {activeTitleGap !== null && activeRunnerUp
                    ? activeTitleGap > 0
                      ? `+${formatPoints(activeTitleGap)} PTS ahead of P2 (${activeRunnerUp.abbreviation || activeRunnerUp.name})`
                      : `Tied on points with P2 (${activeRunnerUp.abbreviation || activeRunnerUp.name})`
                    : 'Championship points leader'}
                </span>
              </div>

              {/* KPI 3: Season Race Wins */}
              <div className="lt-stat lt-stat--amber p-4 min-w-0 flex flex-col justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Season Race Wins
                </span>
                <span
                  className="mt-1.5 font-black italic text-amber-300 text-2xl sm:text-[26px] block leading-none tabular-nums telemetry-readout"
                  data-testid="summary-total-wins"
                >
                  {tabTotalWins}
                </span>
                <span className="mt-1.5 text-xs font-medium text-neutral-400 block truncate telemetry-readout">
                  Leader: {activeLeader?.wins ?? 0} · {distinctWinnersCount}{' '}
                  {activeTab === 'constructors'
                    ? distinctWinnersCount === 1
                      ? 'winning team'
                      : 'winning teams'
                    : distinctWinnersCount === 1
                      ? 'race winner'
                      : 'race winners'}
                </span>
              </div>

              {/* KPI 4: Season Podiums */}
              <div className="lt-stat lt-stat--neutral p-4 min-w-0 flex flex-col justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Season Podiums
                </span>
                <span
                  className="mt-1.5 font-black italic text-white text-2xl sm:text-[26px] block leading-none tabular-nums telemetry-readout"
                  data-testid="summary-total-podiums"
                >
                  {tabTotalPodiums}
                </span>
                <span className="mt-1.5 text-xs font-medium text-neutral-400 block truncate telemetry-readout">
                  Leader: {activeLeader?.podiums ?? 0} · {distinctPodiumFinishersCount}{' '}
                  {activeTab === 'constructors'
                    ? distinctPodiumFinishersCount === 1
                      ? 'podium team'
                      : 'podium teams'
                    : distinctPodiumFinishersCount === 1
                      ? 'podium finisher'
                      : 'podium finishers'}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Error Notification */}
        {error && (
          <div className="bc-card p-6 text-center mb-6 max-w-lg mx-auto">
            <AlertTriangle className="text-red-500 mx-auto mb-3" size={32} aria-hidden="true" />
            <h3 className="font-black text-red-400 text-lg uppercase tracking-wider">
              Failed to load statistics
            </h3>
            <p className="text-neutral-300 text-sm mt-2 mb-5">{error?.message}</p>
            <button
              type="button"
              onClick={() => {
                void refetch();
              }}
              className="min-h-11 px-5 bg-red-600 hover:bg-red-500 text-white rounded-xs font-mono font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Loader2 size={14} aria-hidden="true" /> Retry Connection
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="space-y-4 motion-safe:animate-pulse" role="status" aria-label="Loading championship standings">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 bc-card" />
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 bc-card" />
              ))}
            </div>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-14 bc-card" />
            ))}
          </div>
        ) : (
          <div>
            {activeTab !== 'progression' && (
              <div className="space-y-5">
                {/* Compact Focused Title Status & Broadcast Breakdown Strip */}
                <ChampionshipClinchBanner
                  drivers={normalizedDrivers}
                  teams={normalizedTeams}
                  races={normalizedRaces}
                  currentYear={activeYear}
                  activeFocus={activeTab === 'constructors' ? 'wcc' : 'wdc'}
                  compact
                />

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {/* Left 4 Columns: Top-3 Championship Podium Stack */}
                  {podiumEntries.length > 0 && (
                    <section className="xl:col-span-4 xl:sticky xl:top-6">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <h2 className="lt-heading flex items-center gap-2">
                          <Trophy size={15} className="text-amber-400" aria-hidden="true" />
                          {activeTab === 'drivers' ? 'Drivers Podium' : 'Constructors Podium'}
                        </h2>
                        <span className="text-xs font-semibold text-neutral-400">Top 3</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
                        {podiumEntries.map((entry, idx) => (
                          <PodiumCard
                            key={entry.id}
                            entry={entry}
                            rank={idx}
                            type={activeTab === 'drivers' ? 'driver' : 'constructor'}
                            maxPoints={maxPoints}
                            leaderPoints={leaderPoints}
                            isClinched={championshipCalc.isClinched}
                            isEliminated={statusMap.get(entry.id || entry.name)?.isEliminated}
                            className={idx === 0 ? 'sm:col-span-2 xl:col-span-1' : ''}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Right 8 Columns (or full 12 when searching): Classification Table */}
                  <div
                    className={`${
                      podiumEntries.length > 0 ? 'xl:col-span-8' : 'xl:col-span-12'
                    } bc-card overflow-hidden`}
                  >
                    {/* Table Search & Count Toolbar */}
                    <div className="p-3.5 sm:p-4 bg-[#0e1115] border-b border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      <div className="relative flex-1 max-w-md group">
                        <input
                          type="search"
                          aria-label={activeTab === 'drivers' ? 'Filter drivers' : 'Filter constructors'}
                          name="standings-filter"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={
                            activeTab === 'drivers'
                              ? 'Filter by driver, team, or number (#12)...'
                              : 'Filter by constructor...'
                          }
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="min-h-11 w-full bg-[#08090b] border border-white/10 pl-9 pr-16 text-white placeholder-neutral-400 text-xs font-medium focus:outline-hidden focus:border-red-500 transition-colors"
                        />
                        <ListFilter
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 group-focus-within:text-red-400 transition-colors pointer-events-none"
                          size={14}
                          aria-hidden="true"
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-9 px-2 text-neutral-300 hover:text-white text-[11px] font-mono font-bold cursor-pointer"
                          >
                            CLEAR
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 text-xs text-neutral-400">
                        <span>Classified</span>
                        <span className="bc-chip font-black italic text-white px-3 py-1 bg-neutral-800 telemetry-readout">
                          {sortedEntries.length} {activeTab === 'drivers' ? 'DRIVERS' : 'CONSTRUCTORS'}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse whitespace-nowrap min-w-[780px]">
                        <thead>
                          <tr className="border-b-2 border-red-600 bg-[#0e1115] text-[11px] font-black italic uppercase tracking-wider text-neutral-300 select-none">
                            <th
                              aria-sort={
                                sortField === 'position'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2 w-14 min-w-[56px] max-w-[56px] sticky left-0 z-20 bg-[#0e1115] shadow-[inset_0_-2px_0_#e10600]"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('position')}
                                className="w-full min-h-11 px-1 flex items-center gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                POS
                                {sortField === 'position' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th className="py-3 px-3 sm:px-3.5 md:sticky md:left-[56px] md:z-20 bg-[#0e1115] shadow-[inset_0_-2px_0_#e10600] min-w-[185px] sm:min-w-[215px]">
                              {activeTab === 'drivers' ? 'DRIVER & TEAM' : 'CONSTRUCTOR'}
                            </th>
                            <th
                              aria-sort={
                                sortField === 'points'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2.5 text-right"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('points')}
                                className="w-full min-h-11 px-1 flex items-center justify-end gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                PTS
                                {sortField === 'points' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th className="py-3 px-2.5 text-right">GAP</th>
                            <th
                              aria-sort={
                                sortField === 'wins'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2 text-center w-16"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('wins')}
                                className="w-full min-h-11 px-1 flex items-center justify-center gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                WINS
                                {sortField === 'wins' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th
                              aria-sort={
                                sortField === 'podiums'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2 text-center w-16"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('podiums')}
                                className="w-full min-h-11 px-1 flex items-center justify-center gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                PODS
                                {sortField === 'podiums' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th
                              aria-sort={
                                sortField === 'dnfs'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2 text-center w-16"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('dnfs')}
                                className="w-full min-h-11 px-1 flex items-center justify-center gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                DNFS
                                {sortField === 'dnfs' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th
                              aria-sort={
                                sortField === 'pointsLastRace'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-1 px-2 text-center w-20"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('pointsLastRace')}
                                className="w-full min-h-11 px-1 flex items-center justify-center gap-1 uppercase font-black italic text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                              >
                                LAST GP
                                {sortField === 'pointsLastRace' ? (
                                  sortOrder === 'asc' ? (
                                    <ArrowUp size={11} className="text-red-500" aria-hidden="true" />
                                  ) : (
                                    <ArrowDown size={11} className="text-red-500" aria-hidden="true" />
                                  )
                                ) : (
                                  <ArrowUpDown size={11} className="text-neutral-500" aria-hidden="true" />
                                )}
                              </button>
                            </th>
                            <th className="py-3 px-2.5 text-center w-14">VIEW</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-white/[0.07] text-sm">
                          {sortedEntries.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-12 text-center text-neutral-400 font-mono text-xs">
                                {searchTerm
                                  ? `No matching ${activeTab === 'drivers' ? 'drivers' : 'constructors'} found for "${searchTerm}".`
                                  : `No ${activeTab === 'drivers' ? 'driver' : 'constructor'} standings classified for ${activeYear} yet.`}
                              </td>
                            </tr>
                          ) : (
                            sortedEntries.map((entry) => {
                              const teamColor =
                                entry.color ||
                                (entry.team ? getDriverColor(entry.name, entry.team) : getTeamColor(entry.name));
                              const linkTo =
                                activeTab === 'drivers' ? `/driver/${entry.id}` : `/team/${entry.id}`;
                              const pct = maxPoints > 0 ? Math.max(3, (entry.points / maxPoints) * 100) : 3;
                              const gap = roundPoints(leaderPoints - entry.points);
                              const isP1 = entry.position === 1;
                              const isP2 = entry.position === 2;
                              const isP3 = entry.position === 3;
                              const inPointsZone = entry.position <= 10;
                              const bio =
                                activeTab === 'drivers'
                                  ? (getDriverBio(entry.abbreviation || entry.name) ?? getDriverBio(entry.name))
                                  : null;

                              return (
                                <tr
                                  key={entry.id}
                                  className="group hover:bg-[#13161b] transition-colors relative"
                                >
                                  <td className="py-2.5 px-2.5 relative sticky left-0 z-10 bg-[#0b0d10] group-hover:bg-[#13161b] transition-colors w-14 min-w-[56px] max-w-[56px]">
                                    <div
                                      className="absolute left-0.5 top-2 bottom-2 w-1 -skew-x-12"
                                      style={{ backgroundColor: teamColor }}
                                      aria-hidden="true"
                                    />
                                    <div className="flex items-center justify-center pl-1.5">
                                      <span
                                        className={`lt-pos inline-flex h-7 min-w-8 items-center justify-center px-1.5 text-xs font-black italic telemetry-readout ${
                                          isP1
                                            ? 'bg-[#f2c94c] text-neutral-950'
                                            : isP2
                                              ? 'bg-[#d7dce2] text-neutral-950'
                                              : isP3
                                                ? 'bg-[#c98a4b] text-neutral-950'
                                                : inPointsZone
                                                  ? 'bg-neutral-800 text-white'
                                                  : 'bg-transparent text-neutral-400'
                                        }`}
                                      >
                                        {entry.position}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-3 sm:px-3.5 md:sticky md:left-[56px] md:z-10 bg-[#0b0d10] group-hover:bg-[#13161b] transition-colors shadow-[inset_-1px_0_0_rgba(255,255,255,0.08)] min-w-[185px] sm:min-w-[215px]">
                                    <Link
                                      to={linkTo}
                                      className="flex items-center gap-2.5 group-hover:text-red-400 transition-colors"
                                    >
                                      {activeTab === 'drivers' ? (
                                        <>
                                          <DriverPortrait
                                            codeOrName={entry.abbreviation || entry.name}
                                            name={entry.name}
                                            teamColor={teamColor}
                                            variant="avatar"
                                            className="w-8 h-8 shrink-0 ring-1 ring-white/15"
                                          />
                                          {entry.driverNumber && (
                                            <span className="font-mono text-[11px] font-black px-1.5 py-0.5 rounded-xs bg-[#08090b] text-neutral-300 border border-white/10 hidden sm:inline-block telemetry-readout">
                                              #{entry.driverNumber}
                                            </span>
                                          )}
                                          {entry.abbreviation && (
                                            <span className="font-mono text-xs font-bold text-neutral-400 tracking-wider">
                                              {entry.abbreviation}
                                            </span>
                                          )}
                                          <div className="min-w-0">
                                            <span className="font-black text-sm sm:text-[15px] text-white group-hover:text-red-400 transition-colors uppercase italic block pr-1.5">
                                              {entry.name}
                                            </span>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                              {bio?.countryCode && (
                                                <CountryFlag
                                                  code={bio.countryCode}
                                                  className="w-3.5 h-2.5 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                                                />
                                              )}
                                              {entry.team && teamLogos[entry.team] && (
                                                <img
                                                  src={teamLogos[entry.team]}
                                                  alt={entry.team}
                                                  width={16}
                                                  height={12}
                                                  className={`h-3 w-auto object-contain opacity-85 ${getTeamLogoToneClass(entry.team)}`}
                                                />
                                              )}
                                              <span className="text-[11px] text-neutral-400 uppercase tracking-wider truncate">
                                                {entry.team}
                                              </span>
                                            </div>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex items-center gap-2.5">
                                          {teamLogos[entry.name] && (
                                            <img
                                              src={teamLogos[entry.name]}
                                              alt={entry.name}
                                              width={28}
                                              height={22}
                                              className={`h-5 w-auto object-contain shrink-0 ${getTeamLogoToneClass(entry.name)}`}
                                            />
                                          )}
                                          <span className="font-black text-sm text-white group-hover:text-red-400 transition-colors uppercase italic pr-1">
                                            {entry.name}
                                          </span>
                                          <TeamCarImage
                                            teamName={entry.name}
                                            className="block w-16 sm:w-20 shrink-0"
                                            imgClassName="h-7 w-full object-contain"
                                          />
                                        </div>
                                      )}
                                    </Link>
                                  </td>

                                  <td className="py-2.5 px-2.5 text-right telemetry-readout">
                                    <div className="inline-block text-right">
                                      <span className="font-black italic text-base sm:text-lg text-white block leading-none tabular-nums">
                                        {formatPoints(entry.points)}
                                      </span>
                                      <div className="w-16 sm:w-20 bg-white/[0.08] h-1 mt-1.5 overflow-hidden ml-auto">
                                        <div
                                          className="h-full rounded-none transition-[width] duration-300"
                                          style={{ width: `${pct}%`, backgroundColor: teamColor }}
                                        />
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-2.5 px-2.5 text-right text-xs telemetry-readout">
                                    {isP1 ? (
                                      championshipCalc.isClinched ? (
                                        <span className="bc-chip inline-flex items-center gap-1 text-neutral-950 font-black italic bg-[#f2c94c] px-2.5 py-0.5">
                                          <Crown size={11} aria-hidden="true" /> CHAMPION
                                        </span>
                                      ) : (
                                        <span className="text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded-xs border border-amber-500/25">
                                          LEADER
                                        </span>
                                      )
                                    ) : (
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-neutral-200 font-bold tabular-nums">
                                          {gap > 0 ? `-${formatPoints(gap)}` : 'TIED'}
                                        </span>
                                        {championshipCalc.isClinched ? null : statusMap.get(entry.id || entry.name)?.isEliminated ? (
                                          <span
                                            title={`Eliminated from ${
                                              activeTab === 'drivers' ? 'WDC' : 'WCC'
                                            } title contention (max remaining: ${formatPoints(
                                              championshipCalc.maxRemainingPoints,
                                            )} pts)`}
                                            className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 bg-[#08090b] border border-white/10 px-1.5 py-0.5 rounded-xs"
                                          >
                                            OUT
                                          </span>
                                        ) : (
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded-xs">
                                            IN HUNT
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-2 text-center font-mono telemetry-readout">
                                    {entry.wins > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-black text-amber-300 tabular-nums">
                                        <Trophy size={11} aria-hidden="true" /> {entry.wins}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-400 text-xs">-</span>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-2 text-center font-mono telemetry-readout">
                                    {entry.podiums > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-black text-neutral-200 tabular-nums">
                                        <Medal size={11} className="text-neutral-400" aria-hidden="true" /> {entry.podiums}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-400 text-xs">-</span>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-2 text-center font-mono telemetry-readout">
                                    {entry.dnfs > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-black text-red-400 tabular-nums">
                                        <AlertTriangle size={10} aria-hidden="true" /> {entry.dnfs}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-400 text-xs">0</span>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-2 text-center font-mono text-xs telemetry-readout">
                                    {entry.pointsLastRace && entry.pointsLastRace > 0 ? (
                                      <span className="font-black text-emerald-300 tabular-nums">
                                        +{formatPoints(entry.pointsLastRace)}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-400">0</span>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-2 text-center">
                                    <Link
                                      to={linkTo}
                                      aria-label={`View ${entry.name} profile`}
                                      className="bc-button inline-flex items-center justify-center min-h-11 min-w-11 bg-neutral-850 text-neutral-200 hover:text-white hover:bg-red-600 transition-colors"
                                    >
                                      <ChevronRight size={15} aria-hidden="true" />
                                    </Link>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'progression' && (
              <div className="space-y-4">
                <ChampionshipWorm
                  sessionResults={wormSessionResults}
                  drivers={rawDrivers}
                  teams={rawTeams}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StatsPage;
