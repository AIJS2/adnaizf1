import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import {
  Search,
  Trophy,
  Crown,
  User,
  AlertTriangle,
  Loader2,
  Medal,
  ChevronRight,
  GitCompareArrows,
  Star,
  Factory,
  TrendingUp,
  TrendingDown,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  CheckCircle2,
  type LucideIcon,
} from 'lucide-react';
import { teamLogos, getTeamColor, getDriverColor, getTeamLogoToneClass } from '../data/teamData';
import { getDriverBio } from '../data/driverBio';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { fetchChampionship, fetchStandings, fetchAllRaces } from '../services/api';
import type { ChampionshipPayload } from '../services/api';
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
// --- PODIUM CARD (Top 3 Pit-Wall Showcase) ---
// =======================================================================
interface PodiumCardProps {
  entry: LeaderboardEntry;
  rank: number;
  type: 'driver' | 'constructor';
  maxPoints: number;
  leaderPoints: number;
  isClinched?: boolean;
  isEliminated?: boolean;
}

const PodiumCard = ({
  entry,
  rank,
  type,
  maxPoints,
  leaderPoints,
  isClinched,
  isEliminated,
}: PodiumCardProps) => {
  const teamColor =
    type === 'driver' && entry.team
      ? getDriverColor(entry.name, entry.team)
      : getTeamColor(entry.name);
  const logoToneClass = getTeamLogoToneClass(type === 'driver' && entry.team ? entry.team : entry.name);

  const rankConfig: Record<
    number,
    {
      border: string;
      icon: LucideIcon;
      label: string;
      labelBg: string;
    }
  > = {
    0: {
      border: isClinched ? 'border-amber-400/50 hover:border-amber-400/80' : 'border-amber-500/35 hover:border-amber-400/60',
      icon: Crown,
      label: isClinched ? 'P1 · WORLD CHAMPION' : 'P1 · CHAMPIONSHIP LEADER',
      labelBg: isClinched
        ? 'bg-amber-500/20 text-amber-200 border-amber-400/55'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    },
    1: {
      border: 'border-white/15 hover:border-white/30',
      icon: Medal,
      label: isEliminated ? 'P2 · ELIMINATED' : 'P2 · CONTENDER',
      labelBg: isEliminated
        ? 'bg-neutral-900 text-neutral-400 border-neutral-700'
        : 'bg-slate-400/15 text-slate-200 border-slate-400/35',
    },
    2: {
      border: 'border-white/10 hover:border-white/25',
      icon: Medal,
      label: isEliminated ? 'P3 · ELIMINATED' : 'P3 · PODIUM',
      labelBg: isEliminated
        ? 'bg-neutral-900 text-neutral-400 border-neutral-700'
        : 'bg-amber-600/15 text-amber-300 border-amber-600/35',
    },
  };
  const cfg = rankConfig[rank] || rankConfig[2];
  const RankIcon = cfg.icon;
  const pct = maxPoints > 0 ? Math.max(5, (entry.points / maxPoints) * 100) : 5;
  const gap = rank === 0 ? null : roundPoints(leaderPoints - entry.points);

  const linkTo =
    type === 'driver'
      ? `/driver/${entry.id || entry.name.toLowerCase().replace(/\s+/g, '_')}`
      : `/team/${entry.id || entry.name.toLowerCase().replace(/\s+/g, '_')}`;

  const bio =
    type === 'driver'
      ? (getDriverBio(entry.abbreviation || entry.name) ?? getDriverBio(entry.name))
      : null;

  return (
    <Link to={linkTo} className="block group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 rounded-xl">
      <div
        className={`relative bg-neutral-950/90 border ${cfg.border} rounded-xl p-4 sm:p-5 overflow-hidden transition-colors h-full flex flex-col justify-between`}
      >
        {/* Crisp Team Accent Stripe */}
        <div
          className="absolute top-0 left-0 right-0 h-0.5"
          style={{ backgroundColor: teamColor }}
          aria-hidden="true"
        />

        {/* Rank badge + non-wrapping gap/status pill */}
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div
            className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-sm border whitespace-nowrap ${cfg.labelBg}`}
          >
            <RankIcon size={11} aria-hidden="true" />
            <span>{cfg.label}</span>
          </div>

          {gap !== null ? (
            <span className="text-[11px] font-mono text-red-300 font-bold bg-red-600/10 border border-red-500/25 px-2 py-0.5 rounded-sm inline-flex items-center gap-1 whitespace-nowrap shrink-0 telemetry-readout">
              <TrendingDown size={10} aria-hidden="true" />
              -{formatPoints(gap)} PTS
            </span>
          ) : (
            <span className="text-[10px] font-mono text-amber-300 font-black bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 rounded-sm inline-flex items-center gap-1 whitespace-nowrap shrink-0">
              {isClinched ? <CheckCircle2 size={10} aria-hidden="true" /> : <Crown size={10} aria-hidden="true" />}
              <span>{isClinched ? 'CLINCHED' : 'LEADER'}</span>
            </span>
          )}
        </div>

        {/* Name & Team + Official 2026 Cutout / F1 Car Showcase */}
        <div className="mb-4">
          {type === 'driver' ? (
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0 flex-1">
                {(entry.driverNumber || entry.abbreviation || bio?.countryCode) && (
                  <div className="flex items-center gap-2 mb-1">
                    {bio?.countryCode && (
                      <CountryFlag
                        code={bio.countryCode}
                        className="w-4 h-3 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                      />
                    )}
                    {entry.driverNumber && (
                      <span className="font-mono text-[11px] font-black px-1.5 py-0.5 rounded-xs bg-neutral-900 text-neutral-300 border border-white/10 telemetry-readout">
                        #{entry.driverNumber}
                      </span>
                    )}
                    {entry.abbreviation && (
                      <span className="font-mono text-[11px] font-bold text-neutral-400 tracking-wider">
                        {entry.abbreviation}
                      </span>
                    )}
                  </div>
                )}
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase italic group-hover:text-red-400 transition-colors leading-snug truncate">
                  {entry.name}
                </h3>
                <div className="flex items-center gap-2 mt-1 min-w-0">
                  {entry.team && teamLogos[entry.team] && (
                    <img
                      src={teamLogos[entry.team]}
                      alt={entry.team}
                      width={18}
                      height={14}
                      className={`h-3.5 w-auto object-contain shrink-0 ${logoToneClass}`}
                    />
                  )}
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-400 truncate">
                    {entry.team}
                  </span>
                </div>
              </div>

              <div
                className="relative w-20 h-24 shrink-0 overflow-hidden flex items-end justify-center rounded-lg"
                style={{
                  backgroundImage: `radial-gradient(circle at 50% 45%, ${teamColor}33, transparent 72%)`,
                }}
              >
                <DriverPortrait
                  codeOrName={entry.abbreviation || entry.name}
                  name={entry.name}
                  teamColor={teamColor}
                  variant="cutout"
                  pose={rank === 1 ? 'front' : rank === 2 ? 'right' : 'left'}
                  className="relative z-10 w-full h-full"
                  imgClassName="w-full h-full object-contain object-top motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-5 z-20 bg-linear-to-t from-neutral-950/90 to-transparent"
                />
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3">
                {teamLogos[entry.name] && (
                  <img
                    src={teamLogos[entry.name]}
                    alt={entry.name}
                    width={36}
                    height={28}
                    className={`h-7 w-auto object-contain shrink-0 ${logoToneClass}`}
                  />
                )}
                <h3 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase italic group-hover:text-red-400 transition-colors leading-snug">
                  {entry.name}
                </h3>
              </div>
              <div className="mt-3 rounded-lg bg-[#08090b]/85 border border-white/10 px-3 py-2 relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-35"
                  style={{
                    backgroundImage: `radial-gradient(circle at 50% 60%, ${teamColor}33, transparent 72%)`,
                  }}
                />
                <TeamCarImage
                  teamName={entry.name}
                  className="relative z-10"
                  imgClassName="max-h-14 mx-auto motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Points & Wins/Podiums */}
        <div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <span className="text-3xl font-black font-mono tracking-tight text-white telemetry-readout leading-none block">
                {formatPoints(entry.points)}
              </span>
              <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold tracking-widest block mt-1">
                Points
              </span>
            </div>

            <div className="flex gap-2 text-center">
              <div className="bg-neutral-900 border border-white/10 px-2.5 py-1.5 rounded-lg min-w-[48px]">
                <Trophy size={11} className="text-amber-400 mx-auto mb-0.5" aria-hidden="true" />
                <span className="font-mono font-black text-white text-sm block leading-none telemetry-readout">
                  {entry.wins}
                </span>
                <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold mt-0.5 block">
                  Wins
                </span>
              </div>
              <div className="bg-neutral-900 border border-white/10 px-2.5 py-1.5 rounded-lg min-w-[48px]">
                <Medal size={11} className="text-neutral-300 mx-auto mb-0.5" aria-hidden="true" />
                <span className="font-mono font-black text-white text-sm block leading-none telemetry-readout">
                  {entry.podiums}
                </span>
                <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold mt-0.5 block">
                  Pods
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden border border-white/10">
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out"
              style={{ width: `${pct}%`, backgroundColor: teamColor }}
            />
          </div>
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
      try {
        const result = await fetchStandings(currentYear, signal);
        return {
          drivers: result.drivers ?? [],
          teams: result.teams ?? [],
          session_results: result.session_results ?? [],
          source: (result as { source?: string }).source || 'sqlite_database',
        };
      } catch (err) {
        if (signal?.aborted) throw err;
        const result = await fetchChampionship(currentYear, signal);
        return {
          drivers: result.drivers ?? [],
          teams: result.teams ?? [],
          session_results: result.session_results ?? [],
          source: 'cache_fallback',
        };
      }
    },
  });

  const { drivers: rawDrivers, teams: rawTeams, session_results: sessionResults } =
    data ?? EMPTY_CHAMPIONSHIP;

  const { data: championshipData } = useQuery<ChampionshipPayload>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionship(currentYear, signal),
  });

  const { data: racesData } = useQuery({
    queryKey: ['races', currentYear],
    queryFn: ({ signal }) => fetchAllRaces(currentYear, signal),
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
  const activeLeader = activeEntries[0];
  const activeRunnerUp = activeEntries[1];
  const activeTitleGap =
    activeLeader && activeRunnerUp ? roundPoints(activeLeader.points - activeRunnerUp.points) : null;

  return (
    <div className="bg-tarmac min-h-screen text-white font-sans relative selection:bg-red-600 selection:text-white">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-7 relative z-10 space-y-5">
        {/* 1. UNIFIED PIT WALL CHAMPIONSHIP HEADER + TAB-AWARE SUMMARY METRICS */}
        <section className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5 font-mono text-[11px] text-neutral-400">
                <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 rounded-[1px]" aria-hidden="true" />
                <span className="uppercase tracking-[0.18em] font-bold text-neutral-300">
                  {currentYear} FIA Formula 1 World Championship
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-black tracking-tight italic font-display uppercase text-white leading-tight">
                Championship <span className="text-neutral-300">Standings</span>
              </h1>
              <p className="text-neutral-400 mt-1 text-xs sm:text-sm font-medium">
                Official {currentYear} FIA points classification, countback tie-breakers, and round-by-round telemetry.
              </p>
            </div>

            {/* Controls: View Switcher & Quick Profile Links */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/drivers"
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-white/10 hover:border-white/25 rounded-lg text-xs font-mono font-bold tracking-wider uppercase transition-colors"
              >
                <User size={13} className="text-red-400" aria-hidden="true" />
                <span>Drivers Grid</span>
                <ArrowUpRight size={13} className="text-neutral-400" aria-hidden="true" />
              </Link>
              <Link
                to="/teams"
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-white/10 hover:border-white/25 rounded-lg text-xs font-mono font-bold tracking-wider uppercase transition-colors"
              >
                <Factory size={13} className="text-red-400" aria-hidden="true" />
                <span>Teams &amp; Cars</span>
                <ArrowUpRight size={13} className="text-neutral-400" aria-hidden="true" />
              </Link>
              <Link
                to="/compare"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-white/10 hover:border-white/25 rounded-lg text-xs font-mono font-bold tracking-wider uppercase transition-colors"
              >
                <GitCompareArrows size={14} className="text-red-400" aria-hidden="true" /> H2H Compare
              </Link>

              <div
                role="group"
                aria-label="Championship views"
                className="flex bg-neutral-950 border border-white/10 p-1 rounded-lg"
              >
                <button
                  type="button"
                  aria-pressed={activeTab === 'drivers'}
                  onClick={() => {
                    setActiveTab('drivers');
                    setSearchTerm('');
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-black font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                    activeTab === 'drivers'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <User size={13} aria-hidden="true" /> Drivers
                </button>
                <button
                  type="button"
                  aria-pressed={activeTab === 'constructors'}
                  onClick={() => {
                    setActiveTab('constructors');
                    setSearchTerm('');
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-black font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                    activeTab === 'constructors'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <Factory size={13} aria-hidden="true" /> Constructors
                </button>
                <button
                  type="button"
                  aria-pressed={activeTab === 'progression'}
                  onClick={() => {
                    setActiveTab('progression');
                    setSearchTerm('');
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-black font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                    activeTab === 'progression'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                  }`}
                >
                  <TrendingUp size={13} aria-hidden="true" /> Worm
                </button>
              </div>
            </div>
          </div>

          {/* Tab-Aware Summary Metrics */}
          {!loading && !error && activeTab !== 'progression' && (
            <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-neutral-950/90 border border-white/10 rounded-xl px-3.5 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0">
                  <Crown size={16} className="text-amber-400" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold tracking-wider block">
                    {activeTab === 'constructors' ? 'WCC Leader' : 'WDC Leader'}
                  </span>
                  <span className="font-black text-white text-sm block leading-snug" data-testid="summary-leader">
                    {activeLeader?.name || '-'}
                  </span>
                </div>
              </div>

              <div className="bg-neutral-950/90 border border-white/10 rounded-xl px-3.5 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-600/10 border border-red-500/25 flex items-center justify-center shrink-0">
                  <Star size={16} className="text-red-400" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold tracking-wider block">
                    Leader Points
                  </span>
                  <span className="font-mono font-black text-white text-sm block leading-snug telemetry-readout" data-testid="summary-top-points">
                    {formatPoints(leaderPoints)} PTS
                    {activeTitleGap !== null && (
                      <span className="text-xs font-semibold text-neutral-400 ml-1.5">
                        (+{formatPoints(activeTitleGap)})
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <div className="bg-neutral-950/90 border border-white/10 rounded-xl px-3.5 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-white/10 flex items-center justify-center shrink-0">
                  <Trophy size={16} className="text-neutral-200" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold tracking-wider block">
                    {activeTab === 'constructors' ? 'Team Wins' : 'Driver Wins'}
                  </span>
                  <span className="font-mono font-black text-white text-sm block leading-snug telemetry-readout" data-testid="summary-total-wins">
                    {tabTotalWins}
                  </span>
                </div>
              </div>

              <div className="bg-neutral-950/90 border border-white/10 rounded-xl px-3.5 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-neutral-900 border border-white/10 flex items-center justify-center shrink-0">
                  <Medal size={16} className="text-neutral-200" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-neutral-400 uppercase font-mono font-bold tracking-wider block">
                    {activeTab === 'constructors' ? 'Team Podiums' : 'Driver Podiums'}
                  </span>
                  <span className="font-mono font-black text-white text-sm block leading-snug telemetry-readout" data-testid="summary-total-podiums">
                    {tabTotalPodiums}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Error Notification */}
        {error && (
          <div className="bg-red-950/40 border border-red-500/45 rounded-xl p-8 text-center mb-6 max-w-lg mx-auto">
            <AlertTriangle className="text-red-500 mx-auto mb-4" size={36} aria-hidden="true" />
            <h3 className="font-black text-red-400 text-xl uppercase tracking-wider">Failed to load statistics</h3>
            <p className="text-neutral-300 text-sm mt-2 mb-6">{error?.message}</p>
            <button
              type="button"
              onClick={() => {
                void refetch();
              }}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-lg font-mono font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Loader2 size={14} aria-hidden="true" /> Retry Connection
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="space-y-4 motion-safe:animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 pit-panel rounded-xl" />
              ))}
            </div>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-14 pit-panel rounded-lg" />
            ))}
          </div>
        ) : (
          <div>
            {activeTab !== 'progression' && (
              <div className="space-y-5">
                {/* Compact Focused Title Status & Mathematical Proof Strip (zero podium duplication) */}
                <ChampionshipClinchBanner
                  drivers={normalizedDrivers}
                  teams={normalizedTeams}
                  races={normalizedRaces}
                  currentYear={currentYear}
                  activeFocus={activeTab === 'constructors' ? 'wcc' : 'wdc'}
                  compact
                />

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {/* Left 4 Columns: Top-3 Championship Podium Stack */}
                  {podiumEntries.length > 0 && (
                    <section className="xl:col-span-4 xl:sticky xl:top-6 pit-panel rounded-2xl p-4 sm:p-5 relative overflow-hidden">
                      <div className="h-0.5 w-full bg-amber-400/70 absolute top-0 left-0 right-0" aria-hidden="true" />
                      <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <Trophy size={15} className="text-amber-400" aria-hidden="true" />
                          <h2 className="text-xs font-mono font-black uppercase tracking-widest text-neutral-200">
                            {activeTab === 'drivers' ? 'Drivers Podium' : 'Constructors Podium'}
                          </h2>
                        </div>
                        <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-sm">
                          TOP 3
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-3">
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
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Right 8 Columns (or full 12 when searching): Classification Table */}
                  <div
                    className={`${
                      podiumEntries.length > 0 ? 'xl:col-span-8' : 'xl:col-span-12'
                    } pit-panel rounded-2xl overflow-hidden relative`}
                  >
                    <div className="h-0.5 w-full bg-red-600" aria-hidden="true" />

                    {/* Table Search & Count Toolbar */}
                    <div className="p-4 bg-neutral-950 border-b border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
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
                          className="w-full bg-neutral-900 border border-white/10 rounded-lg py-2 pl-9 pr-14 text-white placeholder-neutral-400 text-xs font-mono font-medium focus:outline-hidden focus:border-red-500 focus:ring-1 focus:ring-red-500/50 transition-colors"
                        />
                        <Search
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 group-focus-within:text-red-400 transition-colors"
                          size={14}
                          aria-hidden="true"
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white text-[11px] font-mono font-bold cursor-pointer"
                          >
                            CLEAR
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs font-mono text-neutral-400 self-end sm:self-auto">
                        <span>CLASSIFIED:</span>
                        <span className="font-black text-white px-2.5 py-1 rounded-md bg-neutral-900 border border-white/10 telemetry-readout">
                          {sortedEntries.length} {activeTab === 'drivers' ? 'DRIVERS' : 'CONSTRUCTORS'}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse whitespace-nowrap min-w-[700px]">
                        <thead>
                          <tr className="border-b border-white/10 bg-neutral-900 text-[11px] font-mono font-black uppercase tracking-wider text-neutral-400 select-none">
                            <th
                              aria-sort={
                                sortField === 'position'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-2 px-2 w-14 min-w-[56px] max-w-[56px] sticky left-0 z-20 bg-neutral-900"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('position')}
                                className="w-full py-1.5 px-1 flex items-center gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                            <th className="py-3.5 px-3 sm:px-4 sticky left-[56px] z-20 bg-neutral-900 shadow-[4px_0_8px_rgba(0,0,0,0.45)] min-w-[160px] sm:min-w-[200px]">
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
                              className="py-2 px-3 text-right"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('points')}
                                className="w-full py-1.5 px-1 flex items-center justify-end gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                            <th className="py-3.5 px-4 text-right hidden sm:table-cell">GAP</th>
                            <th
                              aria-sort={
                                sortField === 'wins'
                                  ? sortOrder === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                              className="py-2 px-2 text-center hidden md:table-cell w-20"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('wins')}
                                className="w-full py-1.5 px-1 flex items-center justify-center gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                              className="py-2 px-2 text-center hidden md:table-cell w-20"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('podiums')}
                                className="w-full py-1.5 px-1 flex items-center justify-center gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                              className="py-2 px-2 text-center hidden lg:table-cell w-20"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('dnfs')}
                                className="w-full py-1.5 px-1 flex items-center justify-center gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                              className="py-2 px-2 text-center hidden lg:table-cell w-24"
                            >
                              <button
                                type="button"
                                onClick={() => handleSort('pointsLastRace')}
                                className="w-full py-1.5 px-1 flex items-center justify-center gap-1 uppercase font-mono font-black text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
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
                            <th className="py-3.5 px-4 text-center w-12">VIEW</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-white/5 font-mono text-sm">
                          {sortedEntries.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-12 text-center text-neutral-400 font-mono text-xs">
                                NO MATCHING {activeTab === 'drivers' ? 'DRIVERS' : 'CONSTRUCTORS'} FOUND FOR &quot;{searchTerm}&quot;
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
                                  className="group hover:bg-neutral-900 transition-colors relative"
                                >
                                  <td className="py-3 px-3 relative sticky left-0 z-10 bg-neutral-950 group-hover:bg-neutral-900 transition-colors w-14 min-w-[56px] max-w-[56px]">
                                    <div
                                      className="absolute left-0 top-0 bottom-0 w-1"
                                      style={{ backgroundColor: teamColor }}
                                      aria-hidden="true"
                                    />
                                    <div className="flex items-center gap-2 pl-2">
                                      {isP1 ? (
                                        <span className="w-7 h-7 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-xs flex items-center justify-center telemetry-readout">
                                          P1
                                        </span>
                                      ) : isP2 ? (
                                        <span className="w-7 h-7 rounded-md bg-slate-400/15 border border-slate-400/35 text-slate-200 font-black text-xs flex items-center justify-center telemetry-readout">
                                          P2
                                        </span>
                                      ) : isP3 ? (
                                        <span className="w-7 h-7 rounded-md bg-amber-600/20 border border-amber-600/40 text-amber-400 font-black text-xs flex items-center justify-center telemetry-readout">
                                          P3
                                        </span>
                                      ) : inPointsZone ? (
                                        <span className="w-7 h-7 rounded-md bg-neutral-900 border border-white/15 text-white font-bold text-xs flex items-center justify-center telemetry-readout">
                                          {entry.position}
                                        </span>
                                      ) : (
                                        <span className="w-7 h-7 rounded-md text-neutral-400 font-medium text-xs flex items-center justify-center telemetry-readout">
                                          {entry.position}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-3 px-3 sm:px-4 sticky left-[56px] z-10 bg-neutral-950 group-hover:bg-neutral-900 transition-colors shadow-[4px_0_8px_rgba(0,0,0,0.45)] min-w-[160px] sm:min-w-[200px]">
                                    <Link
                                      to={linkTo}
                                      className="flex items-center gap-3 group-hover:text-red-400 transition-colors"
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
                                            <span className="font-mono text-xs font-black px-1.5 py-0.5 rounded-xs bg-neutral-900 text-neutral-300 border border-white/10 hidden sm:inline-block telemetry-readout">
                                              #{entry.driverNumber}
                                            </span>
                                          )}
                                          {entry.abbreviation && (
                                            <span className="font-mono text-xs font-bold text-neutral-400 tracking-wider">
                                              {entry.abbreviation}
                                            </span>
                                          )}
                                          <div className="min-w-0">
                                            <span className="font-black text-sm text-white group-hover:text-red-400 transition-colors uppercase italic block">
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
                                                  className={`h-3 w-auto object-contain opacity-80 ${getTeamLogoToneClass(entry.team)}`}
                                                />
                                              )}
                                              <span className="text-[11px] text-neutral-400 uppercase tracking-wider truncate">
                                                {entry.team}
                                              </span>
                                            </div>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex items-center gap-3">
                                          {teamLogos[entry.name] && (
                                            <img
                                              src={teamLogos[entry.name]}
                                              alt={entry.name}
                                              width={28}
                                              height={22}
                                              className={`h-5 w-auto object-contain ${getTeamLogoToneClass(entry.name)}`}
                                            />
                                          )}
                                          <span className="font-black text-sm text-white group-hover:text-red-400 transition-colors uppercase italic">
                                            {entry.name}
                                          </span>
                                          <TeamCarImage
                                            teamName={entry.name}
                                            className="hidden sm:block w-24 shrink-0"
                                            imgClassName="h-7 w-full object-contain"
                                          />
                                        </div>
                                      )}
                                    </Link>
                                  </td>

                                  <td className="py-3 px-4 text-right telemetry-readout">
                                    <div className="inline-block text-right">
                                      <span className="font-mono font-black text-base text-white block leading-none">
                                        {formatPoints(entry.points)}
                                      </span>
                                      <div className="w-20 sm:w-24 bg-neutral-900 rounded-full h-1 mt-1.5 overflow-hidden border border-white/10 ml-auto">
                                        <div
                                          className="h-full rounded-full transition-[width] duration-500"
                                          style={{ width: `${pct}%`, backgroundColor: teamColor }}
                                        />
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-3 px-4 text-right hidden sm:table-cell font-mono text-xs telemetry-readout">
                                    {isP1 ? (
                                      championshipCalc.isClinched ? (
                                        <span className="inline-flex items-center gap-1 text-amber-300 font-black bg-amber-500/15 px-2 py-0.5 rounded-sm border border-amber-400/45">
                                          <Crown size={11} aria-hidden="true" /> CHAMPION
                                        </span>
                                      ) : (
                                        <span className="text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded-sm border border-amber-500/25">
                                          LEADER
                                        </span>
                                      )
                                    ) : (
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <span className="text-neutral-300 font-bold">
                                          {gap > 0 ? `-${formatPoints(gap)}` : 'TIED'}
                                        </span>
                                        {statusMap.get(entry.id || entry.name)?.isEliminated ? (
                                          <span
                                            title={`Mathematically eliminated from ${
                                              activeTab === 'drivers' ? 'WDC' : 'WCC'
                                            } title contention (max remaining: ${formatPoints(
                                              championshipCalc.maxRemainingPoints,
                                            )} pts)`}
                                            className="text-[9px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded-sm"
                                          >
                                            ELIMINATED
                                          </span>
                                        ) : (
                                          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded-sm">
                                            IN HUNT
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 text-center hidden md:table-cell font-mono telemetry-readout">
                                    {entry.wins > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-sm border border-amber-500/25 text-xs">
                                        <Trophy size={10} aria-hidden="true" /> {entry.wins}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-500 text-xs">-</span>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 text-center hidden md:table-cell font-mono telemetry-readout">
                                    {entry.podiums > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-bold text-neutral-200 bg-neutral-900 px-2 py-0.5 rounded-sm border border-white/10 text-xs">
                                        <Medal size={10} aria-hidden="true" /> {entry.podiums}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-500 text-xs">-</span>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 text-center hidden lg:table-cell font-mono telemetry-readout">
                                    {entry.dnfs > 0 ? (
                                      <span className="inline-flex items-center gap-1 font-bold text-red-400 bg-red-600/10 px-2 py-0.5 rounded-sm border border-red-500/25 text-xs">
                                        <AlertTriangle size={10} aria-hidden="true" /> {entry.dnfs}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-500 text-xs">0</span>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 text-center hidden lg:table-cell font-mono text-xs telemetry-readout">
                                    {entry.pointsLastRace && entry.pointsLastRace > 0 ? (
                                      <span className="font-bold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-sm border border-emerald-500/25">
                                        +{formatPoints(entry.pointsLastRace)}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-500">0</span>
                                    )}
                                  </td>

                                  <td className="py-3 px-4 text-center">
                                    <Link
                                      to={linkTo}
                                      aria-label={`View ${entry.name} profile`}
                                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-neutral-900 border border-white/10 text-neutral-300 hover:text-white hover:border-white/25 transition-colors"
                                    >
                                      <ChevronRight size={14} aria-hidden="true" />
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
