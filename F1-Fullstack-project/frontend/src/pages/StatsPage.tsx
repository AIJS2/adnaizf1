import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import {
  ListFilter,
  Crown,
  AlertTriangle,
  Loader2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  GitCompareArrows,
} from 'lucide-react';
import { teamLogos, getTeamColor, getDriverColor, getTeamLogoToneClass } from '../data/teamData';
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

function resolveEntryLink(entry: LeaderboardEntry, type: 'driver' | 'constructor'): string {
  const slug = entry.id || entry.name.toLowerCase().replace(/\s+/g, '_');
  return type === 'driver' ? `/driver/${slug}` : `/team/${slug}`;
}

function resolveEntryAccent(entry: LeaderboardEntry, type: 'driver' | 'constructor'): string {
  if (entry.color) return entry.color;
  return type === 'driver' && entry.team
    ? getDriverColor(entry.name, entry.team)
    : getTeamColor(entry.name);
}

function getPosBadgeClass(position: number): string {
  if (position === 1) return 'bg-[#f2c94c] text-neutral-950';
  if (position === 2) return 'bg-[#d7dce2] text-neutral-950';
  if (position === 3) return 'bg-[#c98a4b] text-neutral-950';
  if (position <= 10) return 'bg-neutral-800 text-white';
  return 'bg-transparent text-neutral-400';
}

// =======================================================================
// --- ASYMMETRIC PODIUM HERO CARD (Desktop & Tablet: 6 + 3 + 3 Grid) ---
// =======================================================================
interface PodiumCardProps {
  entry: LeaderboardEntry;
  rank: number;
  type: 'driver' | 'constructor';
  maxPoints: number;
  leaderPoints: number;
  titleGap: number | null;
  isClinched: boolean;
  isEliminated?: boolean;
  className?: string;
}

const PodiumCard = ({
  entry,
  rank,
  type,
  maxPoints,
  leaderPoints,
  titleGap,
  isClinched,
  isEliminated,
  className = '',
}: PodiumCardProps) => {
  const isP1 = rank === 0;
  const teamColor = resolveEntryAccent(entry, type);
  const logoToneClass = getTeamLogoToneClass(type === 'driver' && entry.team ? entry.team : entry.name);
  const medalColor = rank === 0 ? '#f2c94c' : rank === 1 ? '#d7dce2' : '#c98a4b';
  const posClass = getPosBadgeClass(rank + 1);

  const rankLabel =
    rank === 0
      ? isClinched
        ? type === 'constructor'
          ? "World Constructors' Champion"
          : 'World Champion · Clinched'
        : type === 'constructor'
          ? "Constructors' Leader"
          : 'Championship Leader'
      : rank === 1
        ? isEliminated || isClinched
          ? 'Runner-Up'
          : 'Title Contender'
        : 'Third Place';

  const pct = maxPoints > 0 ? Math.max(5, Math.min(100, (entry.points / maxPoints) * 100)) : 5;
  const gap = isP1 ? null : roundPoints(leaderPoints - entry.points);
  const linkTo = resolveEntryLink(entry, type);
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
        {/* Dual-signal top accent bar: medal rank + constructor livery */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 z-20 flex h-[3px]">
          <span className={isP1 ? 'w-14 shrink-0' : 'w-9 shrink-0'} style={{ backgroundColor: medalColor }} />
          <span className="flex-1" style={{ backgroundColor: teamColor }} />
        </div>

        {/* Subtle constructor wash behind right cutout, keeping left text contrast matte */}
        <span
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(115deg, transparent ${isP1 ? '42%' : '48%'}, ${teamColor}2e 100%)`,
          }}
        />

        <div
          className={`relative z-10 grid h-full min-h-[168px] ${
            type === 'driver'
              ? isP1
                ? 'grid-cols-[minmax(0,1fr)_7.5rem] lg:grid-cols-[minmax(0,1fr)_9.5rem]'
                : 'grid-cols-[minmax(0,1fr)_4.75rem] lg:grid-cols-[minmax(0,1fr)_5.5rem]'
              : 'grid-cols-1'
          }`}
        >
          <div className="flex min-w-0 flex-col justify-between p-4">
            {/* Header identity */}
            <div className={type === 'constructor' && isP1 ? 'flex items-start justify-between gap-3' : 'min-w-0'}>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`lt-pos inline-flex h-6 min-w-8 shrink-0 items-center justify-center px-1.5 text-xs font-black italic ${posClass}`}
                  >
                    P{rank + 1}
                  </span>
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                      isP1 ? 'text-amber-300' : 'text-neutral-300'
                    }`}
                  >
                    {rankLabel}
                  </span>
                </div>

                {type === 'driver' ? (
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-neutral-400">
                    {bio?.countryCode && (
                      <CountryFlag
                        code={bio.countryCode}
                        className="w-4 h-3 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                      />
                    )}
                    {entry.driverNumber ? (
                      <span className="tabular-nums text-neutral-300">#{entry.driverNumber}</span>
                    ) : null}
                    {entry.abbreviation ? <span className="tracking-wider">· {entry.abbreviation}</span> : null}
                  </div>
                ) : teamLogos[entry.name] ? (
                  <div className="mt-2 flex items-center gap-2">
                    <img
                      src={teamLogos[entry.name]}
                      alt={entry.name}
                      width={26}
                      height={20}
                      className={`h-4 w-auto object-contain shrink-0 ${logoToneClass}`}
                    />
                  </div>
                ) : null}

                <h3
                  data-testid={isP1 ? 'summary-leader' : undefined}
                  className={`mt-1 font-black uppercase italic tracking-tight text-white group-hover:text-red-400 transition-colors leading-tight line-clamp-2 wrap-break-word pr-1 ${
                    isP1 ? 'text-xl sm:text-2xl' : 'text-base sm:text-[17px]'
                  }`}
                >
                  {entry.name}
                </h3>

                {type === 'driver' && (
                  <div className="mt-1 flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-3 w-1 -skew-x-12 shrink-0"
                      style={{ backgroundColor: teamColor }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-neutral-400 truncate">{entry.team}</span>
                  </div>
                )}
              </div>

              {type === 'constructor' && isP1 && (
                <div className="w-36 sm:w-44 shrink-0 self-center">
                  <TeamCarImage teamName={entry.name} imgClassName="h-12 sm:h-14 w-full object-contain" />
                </div>
              )}
            </div>

            {type === 'constructor' && !isP1 && (
              <div className="my-1.5">
                <TeamCarImage teamName={entry.name} imgClassName="h-11 w-auto object-contain" />
              </div>
            )}

            {/* Metrics Footer */}
            <div className="mt-3 pt-2.5 border-t border-white/10">
              {isP1 ? (
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                  <div
                    data-testid="summary-top-points"
                    className="flex items-baseline gap-1 text-3xl sm:text-[34px] font-black italic tabular-nums leading-none text-white telemetry-readout"
                  >
                    <span>{formatPoints(entry.points)}</span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 not-italic">
                      PTS
                    </span>
                  </div>

                  <dl className="flex items-center gap-3.5 sm:gap-4 text-xs telemetry-readout">
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Margin
                      </dt>
                      <dd className="font-black tabular-nums text-emerald-400">
                        {titleGap !== null && titleGap > 0 ? `+${formatPoints(titleGap)} PTS` : 'Tied'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Wins
                      </dt>
                      <dd className="font-black tabular-nums text-amber-300">{entry.wins}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Podiums
                      </dt>
                      <dd className="font-black tabular-nums text-white">{entry.podiums}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Last GP
                      </dt>
                      <dd
                        className={`font-black tabular-nums ${
                          entry.pointsLastRace && entry.pointsLastRace > 0
                            ? 'text-emerald-400'
                            : 'text-neutral-400'
                        }`}
                      >
                        {entry.pointsLastRace && entry.pointsLastRace > 0
                          ? `+${formatPoints(entry.pointsLastRace)}`
                          : '0'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <div>
                  <div className="flex items-baseline gap-1 text-2xl font-black italic tabular-nums leading-none text-white telemetry-readout">
                    <span>{formatPoints(entry.points)}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 not-italic">
                      PTS
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-bold telemetry-readout">
                    <span className="text-neutral-300 tabular-nums">
                      {gap !== null && gap > 0 ? `GAP -${formatPoints(gap)}` : 'TIED'}
                    </span>
                    <span className="tabular-nums">
                      <span className="text-amber-300">{entry.wins}W</span>
                      <span className="text-neutral-500"> · </span>
                      <span className="text-neutral-200">{entry.podiums}P</span>
                    </span>
                  </div>
                </div>
              )}

              <div className="mt-2 h-1 w-full bg-white/[0.08]">
                <div
                  className="h-full transition-[width] duration-300 ease-out"
                  style={{ width: `${pct}%`, backgroundColor: teamColor }}
                />
              </div>
            </div>
          </div>

          {type === 'driver' && (
            <div className="portrait-fade relative flex items-end justify-end overflow-hidden pt-2 pr-1.5">
              <DriverPortrait
                codeOrName={entry.abbreviation || entry.name}
                name={entry.name}
                teamColor={teamColor}
                variant="cutout"
                pose="front"
                className={`${isP1 ? 'h-[160px]' : 'h-[134px]'} w-auto max-w-none object-contain object-bottom`}
              />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
};

// =======================================================================
// --- COMPACT MOBILE TOP-3 PODIUM BLOCK (sm:hidden, ~200px total) ---
// =======================================================================
interface MobilePodiumBlockProps {
  entries: LeaderboardEntry[];
  type: 'driver' | 'constructor';
  leaderPoints: number;
  titleGap: number | null;
  isClinched: boolean;
}

const MobilePodiumBlock = ({
  entries,
  type,
  leaderPoints,
  titleGap,
  isClinched,
}: MobilePodiumBlockProps) => {
  const [p1, p2, p3] = entries;
  if (!p1) return null;

  const p1Color = resolveEntryAccent(p1, type);
  const p1Link = resolveEntryLink(p1, type);

  return (
    <div className="sm:hidden flex flex-col gap-2">
      {/* P1 Compact Horizontal Banner */}
      <Link to={p1Link} className="block focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500">
        <div className="bc-card relative overflow-hidden">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 z-20 flex h-[3px]">
            <span className="w-10 shrink-0 bg-[#f2c94c]" />
            <span className="flex-1" style={{ backgroundColor: p1Color }} />
          </div>
          <span
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{ background: `linear-gradient(115deg, transparent 46%, ${p1Color}30 100%)` }}
          />
          <div
            className={`relative z-10 grid min-h-[108px] ${
              type === 'driver' ? 'grid-cols-[minmax(0,1fr)_84px]' : 'grid-cols-1'
            }`}
          >
            <div className="flex min-w-0 flex-col justify-between px-3 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="lt-pos inline-flex h-[19px] min-w-7 items-center justify-center bg-[#f2c94c] px-1.5 text-[11px] font-black italic text-neutral-950">
                    P1
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 truncate">
                    {isClinched ? 'World Champion' : 'Championship Leader'}
                  </span>
                </div>
                <div className="mt-1 text-[15px] font-black italic uppercase text-white leading-tight truncate">
                  {p1.name}
                </div>
                {type === 'driver' && (
                  <div className="mt-0.5 text-[11px] font-semibold text-neutral-400 truncate">
                    {p1.team}
                    {p1.driverNumber ? ` · #${p1.driverNumber}` : ''}
                  </div>
                )}
              </div>

              {type === 'constructor' && (
                <div className="my-1.5">
                  <TeamCarImage teamName={p1.name} imgClassName="h-9 w-auto object-contain" />
                </div>
              )}

              <div className="mt-2 flex items-baseline gap-2.5 telemetry-readout">
                <span className="text-2xl font-black italic text-white leading-none tabular-nums">
                  {formatPoints(p1.points)}{' '}
                  <span className="text-[10px] font-bold text-neutral-400 not-italic">PTS</span>
                </span>
                {titleGap !== null && titleGap > 0 && (
                  <span className="text-[11px] font-bold text-emerald-400 tabular-nums">
                    +{formatPoints(titleGap)} PTS
                  </span>
                )}
                <span className="text-[11px] font-bold text-amber-300 tabular-nums">{p1.wins}W</span>
              </div>
            </div>

            {type === 'driver' && (
              <div className="portrait-fade flex items-end justify-end overflow-hidden pr-1">
                <DriverPortrait
                  codeOrName={p1.abbreviation || p1.name}
                  name={p1.name}
                  teamColor={p1Color}
                  variant="cutout"
                  pose="front"
                  className="h-[102px] w-auto max-w-none object-contain object-bottom"
                />
              </div>
            )}
          </div>
        </div>
      </Link>

      {/* P2 & P3 Compact 2-Column Row */}
      {(p2 || p3) && (
        <div className="grid grid-cols-2 gap-2">
          {[p2, p3].map((entry, idx) => {
            if (!entry) return null;
            const rank = idx + 1;
            const accent = resolveEntryAccent(entry, type);
            const gap = roundPoints(leaderPoints - entry.points);
            return (
              <Link
                key={entry.id}
                to={resolveEntryLink(entry, type)}
                className="block focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <div className="bc-card relative overflow-hidden p-2.5">
                  <div aria-hidden="true" className="absolute inset-x-0 top-0 z-20 flex h-[3px]">
                    <span
                      className="w-6 shrink-0"
                      style={{ backgroundColor: rank === 1 ? '#d7dce2' : '#c98a4b' }}
                    />
                    <span className="flex-1" style={{ backgroundColor: accent }} />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`lt-pos inline-flex h-[18px] min-w-6 items-center justify-center px-1.5 text-[10px] font-black italic ${getPosBadgeClass(
                        rank + 1,
                      )}`}
                    >
                      P{rank + 1}
                    </span>
                    <span className="text-[10px] font-bold text-neutral-400 tabular-nums telemetry-readout">
                      {gap > 0 ? `-${formatPoints(gap)}` : 'TIED'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[13px] font-black italic uppercase text-white truncate leading-tight">
                    {entry.name}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 telemetry-readout">
                    <span className="text-[17px] font-black italic text-white leading-none tabular-nums">
                      {formatPoints(entry.points)}{' '}
                      <span className="text-[9px] font-bold text-neutral-400 not-italic">PTS</span>
                    </span>
                    <span className="text-[10px] font-semibold text-neutral-400 truncate">
                      {type === 'driver' ? entry.team : `${entry.wins}W · ${entry.podiums}P`}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

// =======================================================================
// --- MAIN STATS PAGE (V2 Pit-Wall Architecture) ---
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
  const [isDuelOpen, setIsDuelOpen] = useState(false);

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

  const entryType: 'driver' | 'constructor' = activeTab === 'constructors' ? 'constructor' : 'driver';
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

  const renderSortIcon = (field: SortField) => {
    if (sortField === field) {
      return sortOrder === 'asc' ? (
        <ArrowUp size={11} className="text-red-500 shrink-0" aria-hidden="true" />
      ) : (
        <ArrowDown size={11} className="text-red-500 shrink-0" aria-hidden="true" />
      );
    }
    return <ArrowUpDown size={11} className="text-neutral-500 shrink-0" aria-hidden="true" />;
  };

  const podiumEntries =
    !searchTerm && sortField === 'position' && sortOrder === 'asc'
      ? activeEntries.slice(0, 3)
      : [];

  const activeLeader = activeEntries[0] ?? null;
  const activeRunnerUp = activeEntries[1] ?? null;
  const activeTitleGap =
    activeLeader && activeRunnerUp ? roundPoints(activeLeader.points - activeRunnerUp.points) : null;

  const seasonProgressPct =
    championshipCalc.totalRaces > 0
      ? Math.min(100, Math.round((championshipCalc.completedRaces / championshipCalc.totalRaces) * 100))
      : 0;

  const contenderCount = championshipCalc.entries.filter((e) => e.canWinTitle).length;
  const combinedTopTwoPts = (activeLeader?.points ?? 0) + (activeRunnerUp?.points ?? 0);
  const leaderSharePct =
    combinedTopTwoPts > 0 && activeLeader
      ? Math.round((activeLeader.points / combinedTopTwoPts) * 100)
      : 100;
  const runnerUpSharePct = Math.max(0, 100 - leaderSharePct);

  const p1Color = activeLeader ? resolveEntryAccent(activeLeader, entryType) : '#e10600';
  const p2Color = activeRunnerUp ? resolveEntryAccent(activeRunnerUp, entryType) : '#8b939f';

  const winDiff = (activeLeader?.wins ?? 0) - (activeRunnerUp?.wins ?? 0);
  const countbackSealed =
    Boolean(activeLeader && activeRunnerUp) &&
    (activeLeader?.wins ?? 0) > (activeRunnerUp?.wins ?? 0) + championshipCalc.remainingRaces;

  const winDominanceLabel = !activeRunnerUp
    ? 'Uncontested P1'
    : countbackSealed
      ? 'Countback Sealed'
      : winDiff > 0
        ? `+${winDiff} GP ${winDiff === 1 ? 'win' : 'wins'} ahead`
        : winDiff === 0
          ? 'Level on wins'
          : `P2 ahead by +${Math.abs(winDiff)}`;

  const showTop10Cutoff =
    activeTab === 'drivers' && !searchTerm && sortField === 'position' && sortOrder === 'asc';

  return (
    <div className="dash-backdrop min-h-screen text-white font-sans relative selection:bg-red-600 selection:text-white">
      <div className="w-full max-w-[1680px] mx-auto px-3.5 sm:px-6 xl:px-8 py-4 sm:py-6 relative z-10 space-y-4">
        {/* ZONE 1: UNIFIED COMMAND HEADER & CONTROL BAR */}
        <section className="bc-card overflow-hidden">
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2 text-xs text-neutral-300">
                <span className="bc-chip bg-red-600 px-2.5 py-0.5 text-[11px] font-black italic tabular-nums text-white">
                  {activeYear}
                </span>
                <span className="hidden sm:inline font-bold uppercase tracking-wider text-neutral-300">
                  FIA {activeTab === 'constructors' ? "Constructors'" : 'Formula 1 World'} Championship
                  {championshipCalc.totalRaces > 0
                    ? ` · Round ${championshipCalc.completedRaces} of ${championshipCalc.totalRaces}${
                        championshipCalc.remainingRaces === 0 ? ' (Final)' : ''
                      }`
                    : ''}
                </span>
                <span className="sm:hidden text-[11px] font-bold uppercase tracking-wider text-neutral-300 tabular-nums">
                  {championshipCalc.totalRaces > 0
                    ? `R${championshipCalc.completedRaces}/${championshipCalc.totalRaces}${
                        championshipCalc.remainingRaces === 0 ? ' Final' : ''
                      }`
                    : 'FIA F1 Championship'}
                </span>
                {isFallbackSeason && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                    {currentYear} Pre-Season · Showing {activeYear} Final
                  </span>
                )}
              </div>

              <h1 className="flex items-center gap-2.5 text-2xl sm:text-3xl lg:text-[34px] font-black tracking-tight italic font-display uppercase text-white leading-none">
                <span
                  className="h-6 sm:h-8 w-1.5 sm:w-2 -skew-x-12 bg-red-600 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Championship <span className="text-neutral-400">Standings</span>
                </span>
              </h1>
            </div>

            {!loading && !error && activeEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {championshipCalc.totalRaces > 0 && (
                  <div className="hidden sm:inline-flex items-center gap-2 border border-white/10 bg-[#08090b] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 telemetry-readout">
                    <span>Season</span>
                    <div className="h-1.5 w-14 bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#f2c94c]"
                        style={{ width: `${seasonProgressPct}%` }}
                      />
                    </div>
                    <span className="font-black italic text-white tabular-nums">
                      {seasonProgressPct}%
                    </span>
                  </div>
                )}

                {championshipCalc.isClinched ? (
                  <span className="inline-flex items-center gap-1.5 border border-amber-400/40 bg-amber-400/10 px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-[11px] font-black italic uppercase tracking-wider text-amber-300 telemetry-readout">
                    <Crown size={12} aria-hidden="true" />
                    <span className="sm:hidden">Clinched</span>
                    <span className="hidden sm:inline">
                      {activeTab === 'constructors'
                        ? "Constructors' Title Clinched"
                        : 'World Champion Clinched'}
                      {championshipCalc.maxRemainingPoints === 0 ? ' · 0 PTS Left' : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 border border-red-500/35 bg-red-600/15 px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-[11px] font-black italic uppercase tracking-wider text-red-300 telemetry-readout">
                    <span className="sm:hidden">{contenderCount} In Hunt</span>
                    <span className="hidden sm:inline">
                      {contenderCount} In Hunt · {formatPoints(championshipCalc.maxRemainingPoints)} PTS Left
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Unified Control Bar: View Tabs + Inline Filter + Title Duel Toggle */}
          <div className="bg-[#0e1115] border-t border-white/10 px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div
              role="group"
              aria-label="Championship views"
              className="grid grid-cols-3 sm:inline-flex items-center gap-1 border border-white/10 bg-[#08090b] p-1"
            >
              <button
                type="button"
                aria-pressed={activeTab === 'drivers'}
                onClick={() => {
                  setActiveTab('drivers');
                  setSearchTerm('');
                }}
                className={`min-h-11 sm:min-h-9 px-2 sm:px-4 text-[11px] sm:text-xs uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  activeTab === 'drivers'
                    ? 'bc-chip bg-red-600 text-white font-black italic'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06] font-bold'
                }`}
              >
                <span className="sm:hidden">Drivers</span>
                <span className="hidden sm:inline">Drivers (WDC)</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'constructors'}
                onClick={() => {
                  setActiveTab('constructors');
                  setSearchTerm('');
                }}
                className={`min-h-11 sm:min-h-9 px-2 sm:px-4 text-[11px] sm:text-xs uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  activeTab === 'constructors'
                    ? 'bc-chip bg-red-600 text-white font-black italic'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06] font-bold'
                }`}
              >
                <span className="sm:hidden">Teams</span>
                <span className="hidden sm:inline">Constructors (WCC)</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'progression'}
                onClick={() => {
                  setActiveTab('progression');
                  setSearchTerm('');
                }}
                className={`min-h-11 sm:min-h-9 px-2 sm:px-4 text-[11px] sm:text-xs uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  activeTab === 'progression'
                    ? 'bc-chip bg-red-600 text-white font-black italic'
                    : 'bg-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06] font-bold'
                }`}
              >
                <span className="sm:hidden">Chart</span>
                <span className="hidden sm:inline">Points Progression</span>
              </button>
            </div>

            {activeTab !== 'progression' && (
              <div className="flex items-center gap-2 w-full lg:w-auto lg:flex-1 lg:justify-end">
                <div className="relative flex-1 lg:max-w-xs group">
                  <input
                    type="search"
                    aria-label={activeTab === 'drivers' ? 'Filter drivers' : 'Filter constructors'}
                    name="standings-filter"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={
                      activeTab === 'drivers'
                        ? 'Filter driver, team, or #number...'
                        : 'Filter by constructor...'
                    }
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="min-h-11 sm:min-h-9 w-full bg-[#08090b] border border-white/10 pl-8 pr-16 text-white placeholder-neutral-400 text-xs font-medium focus:outline-hidden focus:border-red-500 transition-colors"
                  />
                  <ListFilter
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 group-focus-within:text-red-400 transition-colors pointer-events-none"
                    size={13}
                    aria-hidden="true"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-0 top-1/2 -translate-y-1/2 min-h-11 sm:min-h-8 px-2.5 text-neutral-300 hover:text-white text-[11px] font-mono font-bold cursor-pointer inline-flex items-center justify-center"
                    >
                      CLEAR
                    </button>
                  )}
                </div>

                {activeLeader && activeRunnerUp && (
                  <button
                    type="button"
                    onClick={() => setIsDuelOpen((prev) => !prev)}
                    aria-expanded={isDuelOpen}
                    aria-controls="title-duel-drawer"
                    className={`min-h-11 sm:min-h-9 px-3 sm:px-3.5 border text-[11px] font-bold uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                      isDuelOpen
                        ? 'border-amber-400/55 bg-amber-400/10 text-amber-300'
                        : 'border-white/15 bg-[#141820] text-white hover:bg-neutral-800'
                    }`}
                  >
                    <span className="sm:hidden">Duel</span>
                    <span className="hidden sm:inline">Title Duel (P1 vs P2)</span>
                    {isDuelOpen ? (
                      <ChevronUp size={13} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={13} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ON-DEMAND EXPANDABLE TITLE DUEL DRAWER */}
        {!loading && !error && isDuelOpen && activeTab !== 'progression' && activeLeader && activeRunnerUp && (
          <section
            id="title-duel-drawer"
            data-testid="title-duel-drawer"
            className="bc-card p-4 sm:p-5 space-y-3.5 border border-amber-400/25"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-3.5 w-1.5 -skew-x-12 bg-red-600 shrink-0" aria-hidden="true" />
                <h2 className="text-xs sm:text-sm font-black italic uppercase tracking-wider text-white truncate">
                  P1 vs P2 {activeTab === 'constructors' ? "Constructors'" : "Drivers'"} Championship Duel (
                  {activeTab === 'constructors' ? 'WCC' : 'WDC'})
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] sm:text-[11px] font-black italic uppercase tracking-wider telemetry-readout ${
                  championshipCalc.isClinched
                    ? 'border border-amber-400/40 bg-amber-400/10 text-amber-300'
                    : 'border border-red-500/35 bg-red-600/15 text-red-300'
                }`}
              >
                {championshipCalc.isClinched
                  ? `+${formatPoints(championshipCalc.gap)} PTS Clinch Margin · Sealed`
                  : `+${formatPoints(championshipCalc.gap)} PTS Lead · Magic #${formatPoints(
                      championshipCalc.magicNumber,
                    )} PTS`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-end">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="lt-pos inline-flex h-5 min-w-7 items-center justify-center bg-[#f2c94c] px-1.5 text-[11px] font-black italic text-neutral-950">
                    P1
                  </span>
                  <span
                    className="h-3.5 w-1 -skew-x-12 shrink-0"
                    style={{ backgroundColor: p1Color }}
                    aria-hidden="true"
                  />
                  <span className="text-base sm:text-lg font-black italic uppercase text-white truncate">
                    {activeLeader.name}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 telemetry-readout">
                  <span className="text-2xl font-black italic text-white leading-none tabular-nums">
                    {formatPoints(activeLeader.points)}{' '}
                    <span className="text-[11px] font-bold text-neutral-400 not-italic">PTS</span>
                  </span>
                  <span className="text-xs font-bold text-amber-300 tabular-nums">
                    {activeLeader.wins} {activeLeader.wins === 1 ? 'WIN' : 'WINS'}
                  </span>
                  <span className="text-xs text-neutral-400 tabular-nums">
                    {leaderSharePct}% Top-Two Share
                  </span>
                </div>
              </div>

              <div className="bg-[#08090b] border border-white/10 px-4 py-2 text-center telemetry-readout">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                  Win Dominance
                </span>
                <span className="block mt-0.5 text-base font-black italic text-amber-300 tabular-nums">
                  {activeLeader.wins} vs {activeRunnerUp.wins} WINS
                </span>
                <span className="block text-[11px] text-neutral-400">{winDominanceLabel}</span>
              </div>

              <div className="min-w-0 md:text-right">
                <div className="flex items-center md:justify-end gap-2">
                  <span className="lt-pos inline-flex h-5 min-w-7 items-center justify-center bg-[#d7dce2] px-1.5 text-[11px] font-black italic text-neutral-950 md:order-3">
                    P2
                  </span>
                  <span
                    className="h-3.5 w-1 -skew-x-12 shrink-0 md:order-2"
                    style={{ backgroundColor: p2Color }}
                    aria-hidden="true"
                  />
                  <span className="text-base sm:text-lg font-black italic uppercase text-neutral-200 truncate md:order-1">
                    {activeRunnerUp.name}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline md:justify-end gap-x-3 gap-y-1 telemetry-readout">
                  <span className="text-2xl font-black italic text-neutral-200 leading-none tabular-nums">
                    {formatPoints(activeRunnerUp.points)}{' '}
                    <span className="text-[11px] font-bold text-neutral-400 not-italic">PTS</span>
                  </span>
                  <span className="text-xs font-bold text-neutral-300 tabular-nums">
                    {activeRunnerUp.wins} {activeRunnerUp.wins === 1 ? 'WIN' : 'WINS'}
                  </span>
                  <span className="text-xs text-neutral-400 tabular-nums">
                    {runnerUpSharePct}% Top-Two Share
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1.5 telemetry-readout">
                <span>Top-Two Points Share</span>
                <span>
                  {activeLeader.abbreviation || activeLeader.name} {leaderSharePct}% ·{' '}
                  {activeRunnerUp.abbreviation || activeRunnerUp.name} {runnerUpSharePct}%
                </span>
              </div>
              <div
                className="flex h-2.5 w-full bg-[#151922] border border-white/10 overflow-hidden"
                role="img"
                aria-label={`${activeLeader.name} holds ${leaderSharePct}% of top-two points against ${activeRunnerUp.name}`}
              >
                <div
                  className="h-full transition-[width] duration-300"
                  style={{ width: `${leaderSharePct}%`, backgroundColor: p1Color }}
                />
                <div
                  className="h-full border-l-2 border-[#08090b] transition-[width] duration-300"
                  style={{ width: `${runnerUpSharePct}%`, backgroundColor: p2Color }}
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <p className="text-xs text-neutral-400">
                Simulate alternate season outcomes or run direct head-to-head telemetry comparisons.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <Link
                  to="/simulator"
                  className="bc-button inline-flex min-h-11 sm:min-h-10 items-center justify-center gap-1.5 bg-red-600 hover:bg-red-500 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors"
                >
                  <SlidersHorizontal size={13} aria-hidden="true" />
                  <span>Open Title Simulator</span>
                </Link>
                <Link
                  to="/compare"
                  className="bc-button inline-flex min-h-11 sm:min-h-10 items-center justify-center gap-1.5 border border-white/15 bg-[#141820] hover:bg-neutral-800 px-4 text-xs font-bold uppercase tracking-wider text-white transition-colors"
                >
                  <GitCompareArrows size={13} aria-hidden="true" />
                  <span>Compare P1 vs P2</span>
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Error Notification */}
        {error && (
          <div className="bc-card p-6 text-center max-w-lg mx-auto">
            <AlertTriangle className="text-red-500 mx-auto mb-3" size={32} aria-hidden="true" />
            <h2 className="font-black text-red-400 text-lg uppercase tracking-wider">
              Failed to load statistics
            </h2>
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
          <div
            className="space-y-4 motion-safe:animate-pulse"
            role="status"
            aria-label="Loading championship standings"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3.5">
              <div className="h-44 sm:col-span-2 xl:col-span-6 bc-card" />
              <div className="h-44 xl:col-span-3 bc-card" />
              <div className="h-44 xl:col-span-3 bc-card" />
            </div>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-12 bc-card" />
            ))}
          </div>
        ) : (
          <>
            {activeTab !== 'progression' && (
              <div className="space-y-4">
                {/* ZONE 2: ASYMMETRIC 6 + 3 + 3 PODIUM & CLINCH HERO */}
                {podiumEntries.length > 0 && (
                  <section aria-label={activeTab === 'drivers' ? 'Drivers Podium' : 'Constructors Podium'}>
                    {/* Desktop & Tablet Asymmetric 6 + 3 + 3 Grid */}
                    <div className="hidden sm:grid sm:grid-cols-2 xl:grid-cols-12 gap-3.5">
                      {podiumEntries.map((entry, idx) => (
                        <PodiumCard
                          key={entry.id}
                          entry={entry}
                          rank={idx}
                          type={entryType}
                          maxPoints={maxPoints}
                          leaderPoints={leaderPoints}
                          titleGap={activeTitleGap}
                          isClinched={championshipCalc.isClinched}
                          isEliminated={statusMap.get(entry.id || entry.name)?.isEliminated}
                          className={
                            idx === 0
                              ? 'sm:col-span-2 xl:col-span-6'
                              : 'sm:col-span-1 xl:col-span-3'
                          }
                        />
                      ))}
                    </div>

                    {/* Mobile Compact Top-3 Podium Block */}
                    <MobilePodiumBlock
                      entries={podiumEntries}
                      type={entryType}
                      leaderPoints={leaderPoints}
                      titleGap={activeTitleGap}
                      isClinched={championshipCalc.isClinched}
                    />
                  </section>
                )}

                {/* ZONE 3: FULL-WIDTH CLASSIFICATION TABLE (Desktop/Tablet) + ZERO-CLIP TIMING TOWER (Mobile) */}
                <section className="bc-card overflow-hidden">
                  <div className="bg-[#0e1115] border-b border-white/10 px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-2">
                    <span className="md:hidden text-[10px] font-black italic uppercase tracking-wider text-neutral-300 truncate">
                      POS · {activeTab === 'constructors' ? 'CONSTRUCTOR' : 'DRIVER'} &amp; SEASON FORM
                    </span>
                    <span className="hidden md:inline text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                      Official {activeYear} FIA {activeTab === 'constructors' ? "Constructors'" : "Drivers'"}{' '}
                      Classification · Countback Verified
                    </span>

                    <span className="md:hidden text-[10px] font-black italic uppercase tracking-wider text-neutral-300 shrink-0">
                      PTS / GAP
                    </span>
                    <span className="hidden md:inline-flex bc-chip bg-neutral-800 px-2.5 py-0.5 text-[11px] font-black italic text-white telemetry-readout shrink-0">
                      {sortedEntries.length} {activeTab === 'drivers' ? 'DRIVERS' : 'CONSTRUCTORS'} CLASSIFIED
                    </span>
                  </div>

                  {/* DESKTOP & TABLET FULL-WIDTH 10-COLUMN TABLE (Zero horizontal clipping) */}
                  <div className="hidden md:block">
                    <table className="w-full text-left border-collapse table-fixed">
                      <colgroup>
                        <col className="w-[48px] xl:w-[58px]" />
                        <col />
                        <col className="w-[92px] lg:w-[110px] xl:w-[154px]" />
                        <col className="w-[58px] xl:w-[76px]" />
                        <col className="w-[78px] xl:w-[104px]" />
                        <col className="w-[50px] xl:w-[70px]" />
                        <col className="w-[50px] xl:w-[70px]" />
                        <col className="w-[48px] xl:w-[68px]" />
                        <col className="w-[60px] xl:w-[82px]" />
                        <col className="w-[42px] xl:w-[52px]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b-2 border-red-600 bg-[#0e1115] text-[10px] xl:text-[11px] font-black italic uppercase tracking-wider text-neutral-300 select-none">
                          <th
                            aria-sort={
                              sortField === 'position'
                                ? sortOrder === 'asc'
                                  ? 'ascending'
                                  : 'descending'
                                : 'none'
                            }
                            className="py-1 px-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('position')}
                              className="w-full min-h-10 px-1 flex items-center justify-center gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              POS
                              {renderSortIcon('position')}
                            </button>
                          </th>
                          <th className="py-2.5 px-2.5 xl:px-3">
                            {activeTab === 'drivers' ? 'DRIVER & TEAM' : 'CONSTRUCTOR'}
                          </th>
                          <th className="py-2.5 px-2">POINTS SHARE</th>
                          <th
                            aria-sort={
                              sortField === 'points'
                                ? sortOrder === 'asc'
                                  ? 'ascending'
                                  : 'descending'
                                : 'none'
                            }
                            className="py-1 px-1.5 text-right"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('points')}
                              className="w-full min-h-10 px-1 flex items-center justify-end gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              PTS
                              {renderSortIcon('points')}
                            </button>
                          </th>
                          <th className="py-2.5 px-2 text-right">GAP</th>
                          <th
                            aria-sort={
                              sortField === 'wins'
                                ? sortOrder === 'asc'
                                  ? 'ascending'
                                  : 'descending'
                                : 'none'
                            }
                            className="py-1 px-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('wins')}
                              className="w-full min-h-10 px-0.5 flex items-center justify-center gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              WINS
                              {renderSortIcon('wins')}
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
                            className="py-1 px-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('podiums')}
                              className="w-full min-h-10 px-0.5 flex items-center justify-center gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              PODS
                              {renderSortIcon('podiums')}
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
                            className="py-1 px-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('dnfs')}
                              className="w-full min-h-10 px-0.5 flex items-center justify-center gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              DNFS
                              {renderSortIcon('dnfs')}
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
                            className="py-1 px-1 text-center"
                          >
                            <button
                              type="button"
                              onClick={() => handleSort('pointsLastRace')}
                              className="w-full min-h-10 px-0.5 flex items-center justify-center gap-0.5 uppercase font-black italic text-[10px] xl:text-[11px] tracking-wider text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            >
                              LAST GP
                              {renderSortIcon('pointsLastRace')}
                            </button>
                          </th>
                          <th className="py-2.5 px-1 text-center">VIEW</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {sortedEntries.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="py-12 text-center text-neutral-400 font-mono text-xs">
                              {searchTerm
                                ? `No matching ${activeTab === 'drivers' ? 'drivers' : 'constructors'} found for "${searchTerm}".`
                                : `No ${activeTab === 'drivers' ? 'driver' : 'constructor'} standings classified for ${activeYear} yet.`}
                            </td>
                          </tr>
                        ) : (
                          sortedEntries.map((entry) => {
                            const teamColor = resolveEntryAccent(entry, entryType);
                            const linkTo = resolveEntryLink(entry, entryType);
                            const pct =
                              maxPoints > 0 ? Math.min(100, Math.round((entry.points / maxPoints) * 100)) : 0;
                            const barWidth = entry.points > 0 ? Math.max(3, pct) : 0;
                            const gap = roundPoints(leaderPoints - entry.points);
                            const isP1 = entry.position === 1;
                            const bio =
                              activeTab === 'drivers'
                                ? (getDriverBio(entry.abbreviation || entry.name) ?? getDriverBio(entry.name))
                                : null;

                            return (
                              <React.Fragment key={entry.id}>
                                {showTop10Cutoff && entry.position === 11 && (
                                  <tr
                                    aria-hidden="true"
                                    className="bg-[#0a0c10] border-y border-dashed border-red-500/45"
                                  >
                                    <td colSpan={10} className="py-1.5 px-3.5">
                                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-red-400">
                                        <span>FIA Top-10 Points Classification Cutoff</span>
                                        <span>P1–P10 Score Championship Points</span>
                                      </div>
                                    </td>
                                  </tr>
                                )}

                                <tr
                                  className="group hover:bg-[#13161b] transition-colors odd:bg-[#0b0d10] even:bg-[#0c0f13]"
                                  style={
                                    isP1
                                      ? {
                                          background: `linear-gradient(90deg, ${teamColor}14 0%, #0b0d10 38%)`,
                                        }
                                      : undefined
                                  }
                                >
                                  <td className="py-2 px-1.5 relative">
                                    <div
                                      className="absolute left-0.5 top-1.5 bottom-1.5 w-[3px] -skew-x-12"
                                      style={{ backgroundColor: teamColor }}
                                      aria-hidden="true"
                                    />
                                    <div className="flex items-center justify-center pl-1">
                                      <span
                                        className={`lt-pos inline-flex h-6 min-w-7 items-center justify-center px-1.5 text-xs font-black italic telemetry-readout ${getPosBadgeClass(
                                          entry.position,
                                        )}`}
                                      >
                                        {entry.position}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-2 px-2.5 xl:px-3 overflow-hidden">
                                    <Link
                                      to={linkTo}
                                      className="flex items-center gap-2 xl:gap-2.5 min-w-0 group-hover:text-red-400 transition-colors"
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
                                          {entry.driverNumber ? (
                                            <span className="hidden xl:inline-block font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-xs bg-[#08090b] text-neutral-300 border border-white/10 shrink-0 telemetry-readout">
                                              #{entry.driverNumber}
                                            </span>
                                          ) : null}
                                          {entry.abbreviation ? (
                                            <span className="hidden lg:inline-block font-mono text-[11px] font-bold text-neutral-400 tracking-wider w-7 shrink-0">
                                              {entry.abbreviation}
                                            </span>
                                          ) : null}
                                          <div className="min-w-0 flex-1">
                                            <span className="font-black text-[13px] xl:text-sm text-white group-hover:text-red-400 transition-colors uppercase italic block truncate leading-tight">
                                              {entry.name}
                                            </span>
                                            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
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
                                                  width={14}
                                                  height={11}
                                                  className={`h-2.5 w-auto object-contain opacity-85 shrink-0 ${getTeamLogoToneClass(
                                                    entry.team,
                                                  )}`}
                                                />
                                              )}
                                              <span className="text-[10px] xl:text-[11px] text-neutral-400 uppercase tracking-wider truncate">
                                                {entry.team}
                                              </span>
                                            </div>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          {teamLogos[entry.name] && (
                                            <img
                                              src={teamLogos[entry.name]}
                                              alt={entry.name}
                                              width={24}
                                              height={18}
                                              className={`h-4 w-auto object-contain shrink-0 ${getTeamLogoToneClass(
                                                entry.name,
                                              )}`}
                                            />
                                          )}
                                          <TeamCarImage
                                            teamName={entry.name}
                                            className="block w-14 xl:w-18 shrink-0"
                                            imgClassName="h-6 w-full object-contain"
                                          />
                                          <span className="font-black text-[13px] xl:text-sm text-white group-hover:text-red-400 transition-colors uppercase italic truncate">
                                            {entry.name}
                                          </span>
                                        </div>
                                      )}
                                    </Link>
                                  </td>

                                  <td className="py-2 px-2">
                                    <div className="flex items-center gap-2">
                                      <div className="flex-1 h-1.5 bg-white/[0.08] overflow-hidden">
                                        <div
                                          className="h-full transition-[width] duration-300"
                                          style={{ width: `${barWidth}%`, backgroundColor: teamColor }}
                                        />
                                      </div>
                                      <span className="text-[11px] font-bold text-neutral-400 w-7 text-right tabular-nums telemetry-readout shrink-0">
                                        {pct}%
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-2 px-2 text-right telemetry-readout">
                                    <span className="font-black italic text-[15px] xl:text-base text-white tabular-nums">
                                      {formatPoints(entry.points)}
                                    </span>
                                  </td>

                                  <td className="py-2 px-2 text-right text-xs telemetry-readout">
                                    {isP1 ? (
                                      championshipCalc.isClinched ? (
                                        <span className="bc-chip inline-flex items-center gap-1 bg-[#f2c94c] px-2 py-0.5 text-[10px] font-black italic text-neutral-950">
                                          CHAMPION
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                          LEADER
                                        </span>
                                      )
                                    ) : (
                                      <div className="inline-flex items-center justify-end gap-1">
                                        <span className="text-neutral-200 font-bold tabular-nums">
                                          {gap > 0 ? `-${formatPoints(gap)}` : 'TIED'}
                                        </span>
                                        {!championshipCalc.isClinched &&
                                        statusMap.get(entry.id || entry.name)?.canWinTitle ? (
                                          <span className="hidden xl:inline-block text-[9px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-1 py-0.5">
                                            HUNT
                                          </span>
                                        ) : null}
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-2 px-1 text-center font-mono text-xs xl:text-[13px] telemetry-readout">
                                    {entry.wins > 0 ? (
                                      <span className="font-black text-amber-300 tabular-nums">{entry.wins}</span>
                                    ) : (
                                      <span className="text-neutral-600">-</span>
                                    )}
                                  </td>

                                  <td className="py-2 px-1 text-center font-mono text-xs xl:text-[13px] telemetry-readout">
                                    {entry.podiums > 0 ? (
                                      <span className="font-bold text-neutral-200 tabular-nums">
                                        {entry.podiums}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-600">-</span>
                                    )}
                                  </td>

                                  <td className="py-2 px-1 text-center font-mono text-xs xl:text-[13px] telemetry-readout">
                                    {entry.dnfs > 0 ? (
                                      <span className="font-bold text-red-400 tabular-nums">{entry.dnfs}</span>
                                    ) : (
                                      <span className="text-neutral-600">0</span>
                                    )}
                                  </td>

                                  <td className="py-2 px-1 text-center font-mono text-xs telemetry-readout">
                                    {entry.pointsLastRace && entry.pointsLastRace > 0 ? (
                                      <span className="font-black text-emerald-400 tabular-nums">
                                        +{formatPoints(entry.pointsLastRace)}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-600">0</span>
                                    )}
                                  </td>

                                  <td className="py-2 px-1 text-center">
                                    <Link
                                      to={linkTo}
                                      aria-label={`View ${entry.name} profile`}
                                      className="inline-flex items-center justify-center min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 lg:h-8 lg:w-8 border border-white/10 bg-[#141820] text-neutral-300 hover:text-white hover:bg-red-600 hover:border-red-600 transition-colors"
                                    >
                                      <ChevronRight size={14} aria-hidden="true" />
                                    </Link>
                                  </td>
                                </tr>
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* MOBILE ZERO-CLIP BROADCAST TIMING TOWER (< 768px) */}
                  <div className="md:hidden">
                    {sortedEntries.length === 0 ? (
                      <div className="py-10 px-4 text-center text-neutral-400 font-mono text-xs space-y-3">
                        <p>
                          {searchTerm
                            ? `No matching ${activeTab === 'drivers' ? 'drivers' : 'constructors'} found for "${searchTerm}".`
                            : `No ${activeTab === 'drivers' ? 'driver' : 'constructor'} standings classified for ${activeYear} yet.`}
                        </p>
                        {searchTerm && (
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="min-h-11 sm:min-h-10 px-4 bg-red-600 text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
                          >
                            Clear Filter
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="divide-y divide-white/[0.06]">
                        {sortedEntries.map((entry) => {
                          const teamColor = resolveEntryAccent(entry, entryType);
                          const linkTo = resolveEntryLink(entry, entryType);
                          const gap = roundPoints(leaderPoints - entry.points);
                          const isP1 = entry.position === 1;

                          return (
                            <React.Fragment key={entry.id}>
                              {showTop10Cutoff && entry.position === 11 && (
                                <div className="bg-[#0a0c10] border-y border-dashed border-red-500/45 px-3 py-1.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.12em] text-red-400">
                                  <span>FIA Top-10 Cutoff</span>
                                  <span>Points Zone</span>
                                </div>
                              )}
                              <Link
                                to={linkTo}
                                className="relative flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[54px] hover:bg-[#13161b] transition-colors"
                                style={
                                  isP1
                                    ? {
                                        background: `linear-gradient(90deg, ${teamColor}14 0%, #0b0d10 55%)`,
                                      }
                                    : undefined
                                }
                              >
                                <span
                                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] -skew-x-12"
                                  style={{ backgroundColor: teamColor }}
                                  aria-hidden="true"
                                />

                                <div className="min-w-0 flex-1 flex items-center gap-2 pl-1">
                                  <span
                                    className={`lt-pos inline-flex h-[22px] w-6 items-center justify-center text-[11px] font-black italic shrink-0 telemetry-readout ${getPosBadgeClass(
                                      entry.position,
                                    )}`}
                                  >
                                    {entry.position}
                                  </span>

                                  {activeTab === 'drivers' ? (
                                    <DriverPortrait
                                      codeOrName={entry.abbreviation || entry.name}
                                      name={entry.name}
                                      teamColor={teamColor}
                                      variant="avatar"
                                      className="w-7 h-7 shrink-0 ring-1 ring-white/15"
                                    />
                                  ) : (
                                    <TeamCarImage
                                      teamName={entry.name}
                                      className="block w-12 shrink-0"
                                      imgClassName="h-6 w-full object-contain"
                                    />
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-black italic uppercase text-white truncate leading-tight">
                                      {entry.name}
                                    </div>
                                    <div className="text-[10.5px] font-semibold text-neutral-400 truncate mt-0.5 telemetry-readout">
                                      {activeTab === 'drivers'
                                        ? `${entry.team} · ${entry.wins}W · ${entry.podiums}P · `
                                        : `${entry.wins}W · ${entry.podiums}P · ${entry.dnfs} DNF · `}
                                      <span
                                        className={
                                          entry.pointsLastRace && entry.pointsLastRace > 0
                                            ? 'text-emerald-400 font-bold'
                                            : 'text-neutral-500'
                                        }
                                      >
                                        {entry.pointsLastRace && entry.pointsLastRace > 0
                                          ? `+${formatPoints(entry.pointsLastRace)}`
                                          : '0'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0 flex items-center gap-1.5 telemetry-readout">
                                  <div className="text-right">
                                    <div className="text-[15px] font-black italic text-white leading-tight tabular-nums">
                                      {formatPoints(entry.points)}{' '}
                                      <span className="text-[9px] font-bold text-neutral-400 not-italic">
                                        PTS
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-bold tabular-nums">
                                      {isP1 ? (
                                        <span className="text-amber-300 font-black">
                                          {championshipCalc.isClinched ? 'CHAMPION' : 'LEADER'}
                                        </span>
                                      ) : (
                                        <span className="text-neutral-400">
                                          {gap > 0 ? `-${formatPoints(gap)} pts` : 'TIED'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <ChevronRight size={14} className="text-neutral-500 shrink-0" aria-hidden="true" />
                                </div>
                              </Link>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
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
          </>
        )}
      </div>
    </div>
  );
};

export default StatsPage;
