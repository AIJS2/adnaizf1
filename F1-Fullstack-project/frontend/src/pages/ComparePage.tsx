import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Trophy, Medal, AlertTriangle, ArrowLeftRight, Crown,
  ChevronDown, Search, Swords, Flame, TrendingUp, Star,
  Download, Hash, Gauge, Flag, Users,
  BarChart3, Minus, Crosshair, Ban, RefreshCw
} from 'lucide-react';
import EmptyState from '../components/ui/EmptyState';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { CountryFlag } from '../components/ui/CountryFlag';
import { getDriverBio } from '../data/driverBio';
import { teamLogos, getDriverColor, getTeamLogoToneClass } from '../data/teamData';
import { fetchChampionship, fetchDriverProfile, type DriverProfilePayload } from '../services/api';
import {
  fetchChampionshipWithFallback,
  fetchDriverProfileWithFallback,
  type ChampionshipWithFallback,
  type DriverProfileWithFallback,
} from '../utils/seasonFallback';
import { toNumber } from '../utils/data';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import DriverRadarChart from '../components/DriverRadarChart';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface CompareDriver {
  id: string;
  name: string;
  team: string;
  teamId: string;
  position: number;
  points: number;
  wins: number;
  podiums: number;
  dnfs: number;
  dnss: number;
  pointsLastRace: number;
  abbreviation: string;
  driverNumber?: number;
  color: string;
}

interface StatMetric {
  key: string;
  label: string;
  val1: number;
  val2: number;
  unit?: string;
  invert?: boolean;
  icon: typeof Trophy;
  /** Custom value formatter, e.g. finishing positions as `P3` / `-`. */
  format?: (v: number) => string;
}

interface MergedProgressionRow {
  round: number;
  race_name: string;
  location: string;
  d1_points: number;
  d1_cum: number;
  d1_pos: number | string;
  d1_sprint_pos: number | string | null;
  d1_sprint_points: number;
  d2_points: number;
  d2_cum: number;
  d2_pos: number | string;
  d2_sprint_pos: number | string | null;
  d2_sprint_points: number;
  winner: string | null;
}

/**
 * Sprint-aware incident count: the driver-profile endpoint is the source of
 * truth (identical numbers to DriverProfilePage and /stats); the championship
 * payload is only the fallback while that request is in flight.
 */
const incidentCount = (
  profile: DriverProfilePayload | undefined,
  fallback: number | undefined,
  key: 'dnfs' | 'dnss',
): number => (profile ? toNumber(profile[key]) : toNumber(fallback));

/**
 * Sprint-aware session rows identify drivers by FullName, while the
 * championship table can carry a shorter display name (e.g. FastF1's
 * "Andrea Kimi Antonelli" vs the table's "Kimi Antonelli"). Match on the FIA
 * abbreviation first - unique per driver - then fall back to a normalized
 * name comparison so every round maps to both drivers 100% of the time.
 */
const normalizeDriverName = (value: unknown): string =>
  String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');

const rowMatchesDriver = (
  row: { FullName?: unknown; Abbreviation?: unknown },
  driver: CompareDriver,
): boolean => {
  const rowAbbr = String(row.Abbreviation ?? '').toLowerCase();
  const driverAbbr = driver.abbreviation.toLowerCase();
  if (driverAbbr && rowAbbr && rowAbbr === driverAbbr) return true;
  const rowName = normalizeDriverName(row.FullName);
  const driverName = normalizeDriverName(driver.name);
  return (
    rowName !== '' &&
    driverName !== '' &&
    (rowName === driverName || rowName.endsWith(driverName))
  );
};

interface DriverSelectorProps {
  label: string;
  selectedId: string;
  otherSelectedId: string;
  drivers: CompareDriver[];
  onSelect: (id: string) => void;
  accentColor: string;
}

const DriverSelector = ({
  label,
  selectedId,
  otherSelectedId,
  drivers,
  onSelect,
  accentColor,
}: DriverSelectorProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedDriver = drivers.find((d) => d.id === selectedId);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    if (isOpen) document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const filteredDrivers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.team.toLowerCase().includes(q) ||
        d.abbreviation.toLowerCase().includes(q) ||
        (d.driverNumber && d.driverNumber.toString().includes(q))
    );
  }, [drivers, filter]);

  const labelId = `driver-select-label-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const listboxId = `driver-select-list-${label.toLowerCase().replace(/\s+/g, '-')}`;

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <label id={labelId} className="block text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-400 mb-1.5 font-black">
        {label}
      </label>
      <button
        ref={triggerRef}
        type="button"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full min-h-11 flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#08090b] hover:bg-[#13161b] active:bg-[#1a1e25] border border-white/15 hover:border-white/25 border-l-2 rounded-xs text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
        style={{ borderLeftColor: accentColor }}
      >
        {selectedDriver ? (
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <DriverPortrait
              codeOrName={selectedDriver.abbreviation || selectedDriver.name}
              name={selectedDriver.name}
              teamColor={accentColor}
              variant="avatar"
              decorative
              className="w-7 h-7 shrink-0 ring-1 ring-white/15"
            />
            {selectedDriver.driverNumber && (
              <span className="font-mono text-xs font-black px-1.5 py-0.5 rounded-xs bg-[#13161b] text-neutral-300 border border-white/10 tabular-nums">
                #{selectedDriver.driverNumber}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-chalk font-black text-sm uppercase italic leading-tight pr-1.5">
                  {selectedDriver.name}
                </span>
                <span className="text-[11px] font-mono font-bold text-neutral-400 shrink-0">
                  {selectedDriver.abbreviation}
                </span>
              </div>
              <span className="text-[11px] text-neutral-300 truncate block font-medium">
                {selectedDriver.team}
              </span>
            </div>
          </div>
        ) : (
          <span className="text-neutral-400 text-sm font-mono">Select driver…</span>
        )}
        <div className="flex items-center gap-2 shrink-0">
          {selectedDriver && (
            <span
              className="text-[11px] font-mono font-black px-2 py-0.5 rounded-xs tabular-nums"
              style={{
                backgroundColor: `${accentColor}20`,
                color: accentColor,
                border: `1px solid ${accentColor}40`,
              }}
            >
              P{selectedDriver.position}
            </span>
          )}
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={`text-neutral-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-[#0b0d10] border border-white/15 rounded-xs shadow-xl p-2 max-h-72 flex flex-col"
        >
          <div className="relative mb-2">
            <Search
              size={14}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              aria-label="Filter drivers"
              name="driver-filter"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search driver, team, or #…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="min-h-11 sm:min-h-9 w-full bg-[#08090b] border border-white/15 rounded-xs pl-8 pr-3 text-xs text-chalk placeholder:text-neutral-500 font-mono focus-visible:outline-hidden focus-visible:border-red-500"
            />
          </div>

          <div className="overflow-y-auto space-y-1 pr-1 flex-1 custom-scrollbar">
            {filteredDrivers.length === 0 ? (
              <div className="py-6 px-3 text-center">
                <p className="text-xs font-semibold text-neutral-300">No drivers match "{filter}"</p>
                <button
                  type="button"
                  onClick={() => setFilter('')}
                  className="mt-2 min-h-11 sm:min-h-8 px-3 rounded-xs bg-[#13161b] hover:bg-neutral-800 border border-white/15 text-xs font-mono font-bold text-chalk transition-colors"
                >
                  Clear filter
                </button>
              </div>
            ) : filteredDrivers.map((driver) => {
              const isSelected = driver.id === selectedId;
              const isOther = driver.id === otherSelectedId;
              const teamCol = driver.color;

              return (
                <button
                  key={driver.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelect(driver.id);
                    setIsOpen(false);
                    setFilter('');
                  }}
                  className={`w-full min-h-11 flex items-center justify-between px-3 py-2 rounded-xs text-left transition-colors ${isSelected
                    ? 'bg-[#13161b] text-chalk border border-white/15'
                    : 'hover:bg-[#13161b] active:bg-neutral-800 text-neutral-300 border border-transparent'
                    }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-[3px] h-6 rounded-none shrink-0"
                      style={{ backgroundColor: teamCol }}
                    />
                    <DriverPortrait
                      codeOrName={driver.abbreviation || driver.name}
                      name={driver.name}
                      teamColor={teamCol}
                      variant="avatar"
                      decorative
                      className="w-7 h-7 shrink-0 ring-1 ring-white/15"
                    />
                    {driver.driverNumber && (
                      <span className="font-mono text-[11px] text-neutral-400 w-6 tabular-nums">
                        #{driver.driverNumber}
                      </span>
                    )}
                    <div className="min-w-0">
                      <span className="text-xs font-bold truncate block text-chalk">
                        {driver.name}
                      </span>
                      <span className="text-[11px] text-neutral-400 truncate block">
                        {driver.team}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isOther && (
                      <span className="text-[11px] font-mono text-neutral-400 uppercase bg-[#08090b] border border-white/10 px-1.5 py-0.5 rounded-xs">
                        Rival
                      </span>
                    )}
                    <span className="text-[11px] font-mono font-bold text-neutral-400 tabular-nums">
                      P{driver.position}
                    </span>
                    <span className="text-[11px] font-mono font-black text-chalk w-12 text-right tabular-nums">
                      {driver.points} pts
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface ComparativeMetricBarProps {
  metric: StatMetric;
  driver1: CompareDriver;
  driver2: CompareDriver;
}

const ComparativeMetricBar = ({ metric, driver1, driver2 }: ComparativeMetricBarProps) => {
  const { label, val1, val2, unit = '', invert = false, icon: Icon, format } = metric;
  const display1 = format ? format(val1) : `${val1}${unit}`;
  const display2 = format ? format(val2) : `${val2}${unit}`;

  let winner: 1 | 2 | 0 = 0;
  if (val1 !== val2) {
    if (invert) {
      winner = val1 < val2 ? 1 : 2;
    } else {
      winner = val1 > val2 ? 1 : 2;
    }
  }

  let p1Width = 50;
  let p2Width = 50;

  if (invert) {
    if (val1 === 0 && val2 === 0) {
      p1Width = 50;
      p2Width = 50;
    } else {
      const total = val1 + val2;
      p1Width = (1 - val1 / total) * 100;
      p2Width = (1 - val2 / total) * 100;
      const sum = p1Width + p2Width;
      p1Width = (p1Width / sum) * 100;
      p2Width = (p2Width / sum) * 100;
    }
  } else {
    const total = val1 + val2;
    if (total > 0) {
      p1Width = (val1 / total) * 100;
      p2Width = (val2 / total) * 100;
    } else {
      p1Width = 50;
      p2Width = 50;
    }
  }

  if (p1Width < 10) {
    p1Width = 10;
    p2Width = 90;
  } else if (p1Width > 90) {
    p1Width = 90;
    p2Width = 10;
  }

  return (
    <div className="bg-[#08090b] p-4 flex flex-col justify-center">
      <div className="flex justify-between items-center text-xs mb-2 gap-2">
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-black text-sm font-mono tabular-nums ${winner === 1 ? 'text-chalk' : 'text-neutral-500'}`}>
          {display1}
          {winner === 1 && (
            <span
              className="inline-block w-1.5 h-1.5 shrink-0"
              style={{ backgroundColor: driver1.color }}
              aria-hidden="true"
            />
          )}
        </span>
        <span className="text-neutral-400 font-mono font-bold uppercase tracking-wider text-[10px] flex items-center justify-center gap-1 text-center leading-tight min-w-0">
          <Icon size={12} className="text-neutral-400 shrink-0" aria-hidden="true" />
          {label}
        </span>
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-black text-sm font-mono tabular-nums ${winner === 2 ? 'text-chalk' : 'text-neutral-500'}`}>
          {winner === 2 && (
            <span
              className="inline-block w-1.5 h-1.5 shrink-0"
              style={{ backgroundColor: driver2.color }}
              aria-hidden="true"
            />
          )}
          {display2}
        </span>
      </div>
      <div className="w-full bg-[#13161b] rounded-none h-2 overflow-hidden flex">
        <div className="h-full transition-[width] duration-500 rounded-none" style={{ width: `${p1Width}%`, backgroundColor: driver1.color }} />
        <div className="h-full transition-[width] duration-500 rounded-none" style={{ width: `${p2Width}%`, backgroundColor: driver2.color }} />
      </div>
      <div className="flex justify-between items-center mt-2 text-[11px] font-mono text-neutral-400 font-medium tabular-nums">
        <span>{driver1.abbreviation}</span>
        <span>{invert ? 'Lower is better' : 'Higher is better'}</span>
        <span>{driver2.abbreviation}</span>
      </div>
    </div>
  );
};

const ComparePage = () => {
  useDocumentTitle('Head-to-Head Driver Comparison');
  const [searchParams, setSearchParams] = useSearchParams();
  const currentYear = new Date().getFullYear();
  const [activeTab, setActiveTab] = useState('overview');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery<ChampionshipWithFallback>({
    // Dedicated championship key: StatsPage caches the SQLite standings
    // (no session_results) under ['standings', year], and with the global
    // 5-minute staleTime that payload used to satisfy this query without a
    // refetch, leaving the battle log empty. Same key + queryFn as the
    // Simulator page, so the championship payload is shared and never
    // confused with the relational standings.
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionshipWithFallback(currentYear, signal, fetchChampionship),
  });

  const activeYear = data?.year ?? currentYear;
  const isFallbackSeason = Boolean(data?.isFallbackSeason);

  const drivers: CompareDriver[] = useMemo(() => {
    if (!data?.drivers) return [];
    return data.drivers.map((d, index) => {
      const id = d.id || (d.name ? d.name.toLowerCase().replace(/\s+/g, '_') : `driver_${index}`);
      const team = d.team || 'Unknown';
      const color = getDriverColor(d.abbreviation || d.code || d.name, team);
      return {
        id,
        name: d.name || '-',
        team,
        teamId: (d as { team_id?: string }).team_id || team.toLowerCase().replace(/\s+/g, '_'),
        position: toNumber(d.position) || index + 1,
        points: toNumber(d.points),
        wins: toNumber(d.wins),
        podiums: toNumber(d.podiums),
        dnfs: toNumber(d.dnfs),
        dnss: toNumber(d.dnss),
        pointsLastRace: toNumber(d.points_last_race),
        abbreviation: d.abbreviation || d.code || '',
        driverNumber: d.driver_number || d.number,
        color,
      };
    });
  }, [data]);

  const [driver1Id, setDriver1Id] = useState<string>('');
  const [driver2Id, setDriver2Id] = useState<string>('');

  useEffect(() => {
    if (drivers.length < 2) return;

    const p1 = searchParams.get('d1');
    const p2 = searchParams.get('d2');

    const validIds = new Set(drivers.map((d) => d.id));

    const defaultD1 = p1 && validIds.has(p1) ? p1 : drivers[0]?.id || '';
    let defaultD2 = p2 && validIds.has(p2) ? p2 : drivers[1]?.id || '';

    if (defaultD1 === defaultD2 && drivers.length > 1) {
      defaultD2 = drivers.find((d) => d.id !== defaultD1)?.id || drivers[1]?.id || '';
    }

    setDriver1Id(defaultD1);
    setDriver2Id(defaultD2);
  }, [drivers, searchParams]);

  const handleSelectDriver1 = (id: string) => {
    setDriver1Id(id);
    setSearchParams({ d1: id, d2: driver2Id });
  };

  const handleSelectDriver2 = (id: string) => {
    setDriver2Id(id);
    setSearchParams({ d1: driver1Id, d2: id });
  };

  const handleSwapDrivers = () => {
    setDriver1Id(driver2Id);
    setDriver2Id(driver1Id);
    setSearchParams({ d1: driver2Id, d2: driver1Id });
  };

  const driver1 = useMemo(() => drivers.find((d) => d.id === driver1Id), [drivers, driver1Id]);
  const driver2 = useMemo(() => drivers.find((d) => d.id === driver2Id), [drivers, driver2Id]);

  // Full driver profiles power the Pole/Best/Avg metrics and guarantee the
  // DNF/DNS numbers are byte-identical with the driver profile pages and
  // /stats (same endpoint, same Sprint-aware predicates). Failures are
  // tolerated: the championship values remain as fallback.
  const { data: profile1 } = useQuery<DriverProfileWithFallback>({
    queryKey: ['driverProfile', activeYear, driver1Id],
    queryFn: ({ signal }) =>
      fetchDriverProfileWithFallback(activeYear, driver1Id, signal, fetchDriverProfile),
    enabled: !!driver1Id,
  });
  const { data: profile2 } = useQuery<DriverProfileWithFallback>({
    queryKey: ['driverProfile', activeYear, driver2Id],
    queryFn: ({ signal }) =>
      fetchDriverProfileWithFallback(activeYear, driver2Id, signal, fetchDriverProfile),
    enabled: !!driver2Id,
  });

  // Teammate color collision logic
  const d1Color = driver1 ? getDriverColor(driver1.abbreviation || driver1.name, driver1.team) : '#EF4444';
  let d2Color = driver2 ? getDriverColor(driver2.abbreviation || driver2.name, driver2.team) : '#3B82F6';
  if (driver1 && driver2 && (driver1.team === driver2.team || d1Color.toLowerCase() === d2Color.toLowerCase())) {
    d2Color = getDriverColor(driver2.abbreviation || driver2.name, driver2.team, true);
    if (d1Color.toLowerCase() === d2Color.toLowerCase()) {
      d2Color = '#FACC15'; // Yellow/gold for teammate distinction fallback
    }
  }

  const d1Bio = driver1
    ? (getDriverBio(driver1.abbreviation || driver1.name) ?? getDriverBio(driver1.name))
    : null;
  const d2Bio = driver2
    ? (getDriverBio(driver2.abbreviation || driver2.name) ?? getDriverBio(driver2.name))
    : null;

  const metrics: StatMetric[] = useMemo(() => {
    if (!driver1 || !driver2) return [];
    // Sprint-aware incident counts (Grand Prix + Sprint), exactly the values
    // DriverProfilePage and /stats render.
    const d1Dnfs = incidentCount(profile1, driver1.dnfs, 'dnfs');
    const d2Dnfs = incidentCount(profile2, driver2.dnfs, 'dnfs');
    const d1Dnss = incidentCount(profile1, driver1.dnss, 'dnss');
    const d2Dnss = incidentCount(profile2, driver2.dnss, 'dnss');
    return [
      {
        key: 'points',
        label: 'Championship Points',
        val1: driver1.points,
        val2: driver2.points,
        unit: ' PTS',
        icon: Star,
      },
      {
        key: 'wins',
        label: 'Race Wins',
        val1: driver1.wins,
        val2: driver2.wins,
        icon: Trophy,
      },
      {
        key: 'podiums',
        label: 'Podium Finishes',
        val1: driver1.podiums,
        val2: driver2.podiums,
        icon: Medal,
      },
      {
        key: 'poles',
        label: 'Pole Positions',
        val1: toNumber(profile1?.poles),
        val2: toNumber(profile2?.poles),
        icon: Crosshair,
      },
      {
        key: 'best',
        label: 'Best Finish',
        val1: toNumber(profile1?.best_finish),
        val2: toNumber(profile2?.best_finish),
        invert: true,
        icon: Crown,
        format: (v) => (v > 0 ? `P${v}` : '-'),
      },
      {
        key: 'avg',
        label: 'Average Finish',
        val1: toNumber(profile1?.avg_finish),
        val2: toNumber(profile2?.avg_finish),
        invert: true,
        icon: Gauge,
        format: (v) => (v > 0 ? `P${v}` : '-'),
      },
      {
        key: 'dnfs',
        label: 'Did Not Finish (DNFs)',
        val1: d1Dnfs,
        val2: d2Dnfs,
        invert: true,
        icon: AlertTriangle,
      },
      {
        key: 'dnss',
        label: 'Did Not Start (DNSs)',
        val1: d1Dnss,
        val2: d2Dnss,
        invert: true,
        icon: Ban,
      },
      {
        key: 'pointsLastRace',
        label: 'Last GP Points',
        val1: driver1.pointsLastRace,
        val2: driver2.pointsLastRace,
        unit: ' PTS',
        icon: Flame,
      },
      {
        key: 'position',
        label: 'Standing Position',
        val1: driver1.position,
        val2: driver2.position,
        invert: true,
        icon: Crown,
      },
    ];
  }, [driver1, driver2, profile1, profile2]);

  const mergedProgression: MergedProgressionRow[] = useMemo(() => {
    const sessionResults = data?.session_results;
    if (!driver1 || !driver2 || !sessionResults) return [];

    // Build real per-round progression from the championship session_results.
    // Grand Prix and Sprint rows are merged per round so Sprint points are
    // included (R17 Singapore: a race DNF can still carry sprint points) and
    // the cumulative totals match the official championship figures.
    type Entry = (typeof sessionResults)[number];

    const isPointsSession = (t: unknown) => t === 'R' || t === 'Sprint';
    const d1Results = sessionResults.filter(
      (r) => isPointsSession(r.SessionType) && rowMatchesDriver(r, driver1)
    );
    const d2Results = sessionResults.filter(
      (r) => isPointsSession(r.SessionType) && rowMatchesDriver(r, driver2)
    );

    const byRound = (rows: Entry[]) => {
      const map = new Map<number, { race?: Entry; sprint?: Entry }>();
      for (const r of rows) {
        if (typeof r.RoundNumber !== 'number') continue;
        const slot = map.get(r.RoundNumber) ?? {};
        if (r.SessionType === 'Sprint') slot.sprint = r;
        else slot.race = r;
        map.set(r.RoundNumber, slot);
      }
      return map;
    };

    const d1ByRound = byRound(d1Results);
    const d2ByRound = byRound(d2Results);

    const roundsSet = new Set<number>();
    for (const r of [...d1Results, ...d2Results]) {
      if (typeof r.RoundNumber === 'number') roundsSet.add(r.RoundNumber);
    }
    const rounds = [...roundsSet].sort((a, b) => a - b);

    // Never surface the legacy 99 "missing position" sentinel as P99; a
    // retired/absent driver shows the real DNF/DNS label instead (DNS takes
    // precedence, mirroring the backend predicates).
    const resultLabel = (row?: Entry): number | string => {
      if (!row) return '--';
      const status = String((row as { Status?: unknown }).Status ?? '').toLowerCase();
      if (status.includes('did not start') || status.includes('dns')) return 'DNS';
      const classified = String((row as { ClassifiedPosition?: unknown }).ClassifiedPosition ?? '');
      if (['R', 'D', 'E', 'W'].includes(classified)) return 'DNF';
      const pos = (row as { Position?: unknown }).Position;
      return typeof pos === 'number' ? (pos < 90 ? pos : '--') : pos != null ? String(pos) : '--';
    };

    const trajectory: MergedProgressionRow[] = [];
    let d1Cum = 0;
    let d2Cum = 0;

    for (const round of rounds) {
      const d1 = d1ByRound.get(round) ?? {};
      const d2 = d2ByRound.get(round) ?? {};

      const d1Pts = (Number(d1.race?.Points) || 0) + (Number(d1.sprint?.Points) || 0);
      const d2Pts = (Number(d2.race?.Points) || 0) + (Number(d2.sprint?.Points) || 0);

      d1Cum += d1Pts;
      d2Cum += d2Pts;

      const d1Pos = resultLabel(d1.race);
      const d2Pos = resultLabel(d2.race);

      const num1 = typeof d1Pos === 'number' ? d1Pos : 999;
      const num2 = typeof d2Pos === 'number' ? d2Pos : 999;
      const winner = num1 < num2 ? driver1.name : num2 < num1 ? driver2.name : null;

      const raceInfo = d1.race ?? d2.race ?? d1.sprint ?? d2.sprint;
      trajectory.push({
        round,
        race_name: (raceInfo?.EventName as string) || `Round ${round}`,
        location: (raceInfo?.Location as string) || '',
        d1_points: d1Pts,
        d1_cum: d1Cum,
        d1_pos: d1Pos,
        d1_sprint_pos: d1.sprint ? resultLabel(d1.sprint) : null,
        d1_sprint_points: Number(d1.sprint?.Points) || 0,
        d2_points: d2Pts,
        d2_cum: d2Cum,
        d2_pos: d2Pos,
        d2_sprint_pos: d2.sprint ? resultLabel(d2.sprint) : null,
        d2_sprint_points: Number(d2.sprint?.Points) || 0,
        winner,
      });
    }

    return trajectory;
  }, [driver1, driver2, data?.session_results]);

  // The centre badge is the race-by-race head-to-head record (R1..R17
  // winners from the battle log), not a count of the metric bars above,
  // so it stays consistent with WINS and DriverProfilePage results.
  const h2hScore = useMemo(() => {
    let score1 = 0;
    let score2 = 0;
    for (const row of mergedProgression) {
      if (driver1 && row.winner === driver1.name) score1 += 1;
      else if (driver2 && row.winner === driver2.name) score2 += 1;
    }

    let leader: 'd1' | 'd2' | 'tied' = 'tied';
    if (score1 > score2) leader = 'd1';
    else if (score2 > score1) leader = 'd2';

    return { score1, score2, leader };
  }, [mergedProgression, driver1, driver2]);

  const handleExportPNG = async () => {
    const el = document.getElementById('h2h-card');
    if (!el || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const html2canvas = (await import('html2canvas-pro')).default;
      const canvas = await html2canvas(el, { backgroundColor: '#08090b', scale: 2, useCORS: true });
      const image = canvas.toDataURL('image/png');
      const safeSlug = (raw?: string) =>
        (raw || 'Driver')
          .replace(/[^a-z0-9_-]+/gi, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 40) || 'Driver';
      const link = document.createElement('a');
      link.href = image;
      link.download = `H2H_${safeSlug(driver1?.name)}_vs_${safeSlug(driver2?.name)}.png`;
      link.click();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to render comparison image.';
      setExportError(`PNG export failed: ${msg}`);
    } finally {
      setExporting(false);
    }
  };

  const tabs = [
    { key: 'overview', label: 'OVERVIEW', icon: BarChart3 },
    { key: 'chart', label: 'POINTS CHART', icon: TrendingUp },
    { key: 'h2h', label: 'RACE H2H', icon: Swords },
  ];

  return (
    <div className="bg-tarmac min-h-screen text-chalk font-sans selection:bg-red-600 selection:text-white">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 xl:py-10 space-y-6">
        {/* UNIFIED PIT WALL COMPARISON COMMAND RIBBON */}
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="pit-kicker text-red-400">HEAD-TO-HEAD TELEMETRY</span>
                {isFallbackSeason && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs bg-amber-500/15 border border-amber-400/35 text-amber-300">
                    {currentYear} Pre-Season · Showing {activeYear} Final
                  </span>
                )}
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight italic font-display uppercase text-chalk leading-tight">
                Driver <span className="text-red-500">Comparison</span>
              </h1>
              <p className="text-xs sm:text-sm text-neutral-400 font-medium mt-1">
                Direct head-to-head performance telemetry &amp; championship statistics comparison.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSwapDrivers}
                disabled={!driver1 || !driver2}
                className="min-h-11 sm:min-h-9 inline-flex items-center gap-2 px-3.5 bg-[#08090b] hover:bg-[#13161b] active:bg-neutral-800 text-chalk border border-white/15 hover:border-white/30 rounded-xs text-xs font-mono font-bold uppercase tracking-wider transition-colors disabled:opacity-40"
                title="Swap Drivers"
              >
                <ArrowLeftRight size={14} className="text-red-500" aria-hidden="true" /> Swap Positions
              </button>

              <button
                type="button"
                onClick={handleExportPNG}
                disabled={exporting || !driver1 || !driver2}
                className="min-h-11 sm:min-h-9 inline-flex items-center gap-2 px-3.5 bg-[#08090b] hover:bg-[#13161b] active:bg-neutral-800 text-chalk border border-white/15 hover:border-white/30 rounded-xs text-xs font-mono font-bold uppercase tracking-wider transition-colors disabled:opacity-40"
              >
                <Download size={14} className="text-neutral-300" aria-hidden="true" /> {exporting ? 'Exporting…' : 'Export PNG'}
              </button>

              <Link
                to="/stats"
                className="min-h-11 sm:min-h-9 inline-flex items-center gap-2 px-3.5 bg-[#08090b] hover:bg-[#13161b] active:bg-neutral-800 text-neutral-300 hover:text-chalk border border-white/15 hover:border-white/30 rounded-xs text-xs font-mono font-bold uppercase tracking-wider transition-colors"
              >
                <Trophy size={14} className="text-neutral-400" aria-hidden="true" /> Full Standings
              </Link>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Comparison views" className="inline-flex flex-wrap max-w-full bg-[#08090b] border border-white/15 p-0.5 rounded-xs gap-0.5">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={activeTab === t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 px-3 rounded-xs text-xs font-mono font-bold uppercase tracking-wider transition-colors ${
                    activeTab === t.key
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-300 hover:text-chalk hover:bg-[#13161b] active:bg-neutral-800'
                  }`}
                >
                  <t.icon size={13} aria-hidden="true" />
                  {t.label}
                </button>
              ))}
            </div>

            {driver1 && driver2 && (
              <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
                {driver1.abbreviation || driver1.name} vs {driver2.abbreviation || driver2.name} · {activeYear} Season
              </span>
            )}
          </div>
          {exportError && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xs border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
            >
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle size={14} className="text-red-400 shrink-0" aria-hidden="true" />
                {exportError}
              </span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="min-h-9 px-2.5 rounded-xs border border-red-400/35 bg-red-600/20 hover:bg-red-600/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-100 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </header>

        {isLoading && (
          <div className="space-y-6 motion-safe:animate-pulse" role="status" aria-label="Loading comparison data">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-64 pit-panel rounded-xs" />
              <div className="h-64 pit-panel rounded-xs" />
            </div>
            <div className="h-48 pit-panel rounded-xs" />
          </div>
        )}

        {error && (
          <div role="alert" className="pit-panel rounded-xs border-l-2 border-l-red-600 p-8 text-center max-w-lg mx-auto">
            <AlertTriangle className="text-red-500 mx-auto mb-4" size={36} aria-hidden="true" />
            <h2 className="font-bold text-chalk text-lg uppercase tracking-wider">
              Failed to load comparison data
            </h2>
            <p className="text-neutral-400 text-xs mt-2">{error.message}</p>
            <button
              type="button"
              onClick={() => {
                void refetch();
              }}
              className="mt-5 min-h-11 inline-flex items-center gap-2 rounded-xs bg-red-600 hover:bg-red-500 active:bg-red-700 px-5 text-xs font-mono font-black uppercase tracking-wider text-white transition-colors"
            >
              <RefreshCw size={14} aria-hidden="true" /> Retry
            </button>
          </div>
        )}

        {!isLoading && !error && drivers.length < 2 && (
          <EmptyState
            icon={Users}
            title="Comparison Awaiting Standings"
            description="At least two classified drivers are required to compare season head-to-head metrics."
            className="min-h-[320px] rounded-xs border border-white/10 bg-[#0b0d10]"
          />
        )}

        {!isLoading && driver1 && driver2 && (
          <div className="space-y-6">
            {/* UNIFIED DUAL-COCKPIT ARENA WITH EMBEDDED SELECTORS */}
            <div className="grid grid-cols-1 xl:grid-cols-11 gap-4 items-stretch relative z-30">
              {/* Driver 1 Cockpit Card */}
              <div
                className="xl:col-span-5 pit-panel rounded-xs border-l-2 p-5 sm:p-6 relative overflow-visible group flex flex-col justify-between"
                style={{ borderLeftColor: d1Color }}
              >
                <div className="mb-4 pb-4 border-b border-white/10 relative z-30">
                  <DriverSelector
                    label="Driver 1"
                    selectedId={driver1.id}
                    otherSelectedId={driver2.id}
                    drivers={drivers}
                    onSelect={handleSelectDriver1}
                    accentColor={d1Color}
                  />
                </div>

                <div className="flex items-end justify-between gap-4 relative z-10">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        {d1Bio?.countryCode && (
                          <CountryFlag
                            code={d1Bio.countryCode}
                            className="w-4 h-3 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                          />
                        )}
                        {teamLogos[driver1.team] && (
                          <img
                            src={teamLogos[driver1.team]}
                            alt={driver1.team}
                            width={18}
                            height={18}
                            className={`h-4 w-auto object-contain opacity-90 ${getTeamLogoToneClass(driver1.team)}`}
                          />
                        )}
                        <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 truncate">{driver1.team}</span>
                        <span className="rounded-xs bg-[#08090b] border border-white/10 px-2 py-0.5 text-neutral-300 font-mono text-xs font-bold tabular-nums inline-flex items-center gap-0.5">
                          <Hash size={10} />{driver1.driverNumber}
                        </span>
                      </div>
                      <Link to={`/driver/${driver1.id}`} className="inline-flex min-h-11 sm:min-h-0 items-center py-1 group-hover:text-red-400 transition-colors">
                        <h2 className="text-2xl sm:text-3xl font-black text-chalk tracking-tight leading-tight uppercase italic pr-2">{driver1.name}</h2>
                      </Link>
                    </div>

                    <div className="grid grid-cols-3 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">RANK</span>
                        <span className="text-lg font-black font-mono text-chalk telemetry-readout tabular-nums">P{driver1.position}</span>
                      </div>
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">PTS</span>
                        <span className="text-lg font-black font-mono telemetry-readout tabular-nums" style={{ color: d1Color }}>{driver1.points}</span>
                      </div>
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">WINS</span>
                        <span className="text-lg font-black font-mono text-chalk telemetry-readout tabular-nums">{driver1.wins}</span>
                      </div>
                    </div>
                  </div>

                  <div className="w-24 h-28 sm:w-28 sm:h-32 shrink-0 relative overflow-hidden flex items-end justify-center rounded-xs border border-white/10 bg-[#08090b]">
                    <DriverPortrait
                      codeOrName={driver1.abbreviation || driver1.name}
                      name={driver1.name}
                      teamColor={d1Color}
                      variant="cutout"
                      pose="headshot"
                      className="w-full h-full"
                      imgClassName="w-full h-full object-contain object-bottom"
                    />
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3 relative z-10">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">{activeYear} Chassis</span>
                  <TeamCarImage teamName={driver1.team} className="w-32 sm:w-40" imgClassName="max-h-10 object-contain" />
                </div>
              </div>

              {/* Center VS & Race H2H Scoreboard Pod */}
              <div className="xl:col-span-1 pit-panel rounded-xs p-3 flex xl:flex-col items-center justify-center gap-3 text-center">
                <button
                  onClick={handleSwapDrivers}
                  type="button"
                  aria-label="Swap drivers"
                  title="Swap Drivers"
                  className="w-11 h-11 rounded-xs bg-[#08090b] hover:bg-red-600 active:bg-red-700 border border-white/15 hover:border-red-500 flex items-center justify-center text-chalk hover:text-white transition-colors shrink-0"
                >
                  <ArrowLeftRight size={16} aria-hidden="true" />
                </button>
                <div>
                  <span className="text-[10px] font-mono uppercase font-black text-neutral-400 tracking-widest block">Race H2H</span>
                  <div
                    className="font-mono font-black text-lg mt-0.5 flex items-center gap-1 justify-center telemetry-readout tabular-nums"
                    aria-label={`Race H2H ${h2hScore.score1} - ${h2hScore.score2}`}
                  >
                    <span style={{ color: d1Color }}>{h2hScore.score1}</span>
                    <Minus size={12} className="text-neutral-600" />
                    <span style={{ color: d2Color }}>{h2hScore.score2}</span>
                  </div>
                </div>
              </div>

              {/* Driver 2 Cockpit Card */}
              <div
                className="xl:col-span-5 pit-panel rounded-xs border-r-2 p-5 sm:p-6 relative overflow-visible group flex flex-col justify-between"
                style={{ borderRightColor: d2Color }}
              >
                <div className="mb-4 pb-4 border-b border-white/10 relative z-30">
                  <DriverSelector
                    label="Driver 2"
                    selectedId={driver2.id}
                    otherSelectedId={driver1.id}
                    drivers={drivers}
                    onSelect={handleSelectDriver2}
                    accentColor={d2Color}
                  />
                </div>

                <div className="flex items-end justify-between gap-4 relative z-10">
                  <div className="w-24 h-28 sm:w-28 sm:h-32 shrink-0 relative overflow-hidden flex items-end justify-center rounded-xs border border-white/10 bg-[#08090b]">
                    <DriverPortrait
                      codeOrName={driver2.abbreviation || driver2.name}
                      name={driver2.name}
                      teamColor={d2Color}
                      variant="cutout"
                      pose="headshot"
                      className="w-full h-full"
                      imgClassName="w-full h-full object-contain object-bottom"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-3 text-right">
                    <div>
                      <div className="flex flex-wrap items-center justify-end gap-2 mb-1.5">
                        {d2Bio?.countryCode && (
                          <CountryFlag
                            code={d2Bio.countryCode}
                            className="w-4 h-3 rounded-[2px] object-cover ring-1 ring-white/15 shrink-0"
                          />
                        )}
                        {teamLogos[driver2.team] && (
                          <img
                            src={teamLogos[driver2.team]}
                            alt={driver2.team}
                            width={18}
                            height={18}
                            className={`h-4 w-auto object-contain opacity-90 ${getTeamLogoToneClass(driver2.team)}`}
                          />
                        )}
                        <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 truncate">{driver2.team}</span>
                        <span className="rounded-xs bg-[#08090b] border border-white/10 px-2 py-0.5 text-neutral-300 font-mono text-xs font-bold tabular-nums inline-flex items-center gap-0.5">
                          <Hash size={10} />{driver2.driverNumber}
                        </span>
                      </div>
                      <Link to={`/driver/${driver2.id}`} className="inline-flex min-h-11 sm:min-h-0 items-center py-1 group-hover:text-red-400 transition-colors">
                        <h2 className="text-2xl sm:text-3xl font-black text-chalk tracking-tight leading-tight uppercase italic pl-1 pr-2">{driver2.name}</h2>
                      </Link>
                    </div>

                    <div className="grid grid-cols-3 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">RANK</span>
                        <span className="text-lg font-black font-mono text-chalk telemetry-readout tabular-nums">P{driver2.position}</span>
                      </div>
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">PTS</span>
                        <span className="text-lg font-black font-mono telemetry-readout tabular-nums" style={{ color: d2Color }}>{driver2.points}</span>
                      </div>
                      <div className="bg-[#08090b] px-3 py-2 text-center">
                        <span className="text-[9px] text-neutral-400 uppercase font-mono font-bold block">WINS</span>
                        <span className="text-lg font-black font-mono text-chalk telemetry-readout tabular-nums">{driver2.wins}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3 relative z-10">
                  <TeamCarImage teamName={driver2.team} className="w-32 sm:w-40" imgClassName="max-h-10 object-contain" />
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">{activeYear} Chassis</span>
                </div>
              </div>
            </div>

            {driver1.team === driver2.team && (
              <div className="flex items-center gap-2 text-xs text-neutral-200 bg-[#0b0d10] border border-white/10 border-l-2 border-l-amber-400 px-4 py-2.5 rounded-xs">
                <Users size={14} className="text-amber-400 shrink-0" aria-hidden="true" /> Teammate battle! Both drivers race for <span className="font-bold">{driver1.team}</span>
              </div>
            )}

            <div id="h2h-card" className="space-y-6">
              {activeTab === 'overview' && (
                <section className="pit-panel rounded-xs p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-5 gap-3">
                    <h3 className="text-lg sm:text-xl font-black tracking-tight text-chalk flex items-center gap-2.5 uppercase italic font-display pr-1.5">
                      <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                      Performance Comparison
                    </h3>
                    <div className="flex items-center gap-4 text-xs font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: d1Color }} aria-hidden="true" />
                        {driver1.name}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: d2Color }} aria-hidden="true" />
                        {driver2.name}
                      </span>
                    </div>
                  </div>

                  {/* 2-COLUMN SPLIT: LEFT RADAR (5 COLS) & RIGHT 2x5 METRIC MATRIX + TRAJECTORY (7 COLS) */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                    <div className="xl:col-span-5 flex flex-col">
                      <DriverRadarChart
                        profile1={{
                          name: driver1.name,
                          team: driver1.team,
                          points: driver1.points,
                          poles: toNumber(profile1?.poles),
                          wins: driver1.wins,
                          podiums: driver1.podiums,
                          dnfs: incidentCount(profile1, driver1.dnfs, 'dnfs'),
                          avg_finish: profile1?.avg_finish ?? driver1.position,
                          teammate: profile1?.teammate ?? null,
                        }}
                        profile2={{
                          name: driver2.name,
                          team: driver2.team,
                          points: driver2.points,
                          poles: toNumber(profile2?.poles),
                          wins: driver2.wins,
                          podiums: driver2.podiums,
                          dnfs: incidentCount(profile2, driver2.dnfs, 'dnfs'),
                          avg_finish: profile2?.avg_finish ?? driver2.position,
                          teammate: profile2?.teammate ?? null,
                        }}
                        color1={d1Color}
                        color2={d2Color}
                      />
                    </div>

                    <div className="xl:col-span-7 flex flex-col gap-5">
                      <div className={`grid grid-cols-1 md:grid-cols-2 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden ${mergedProgression.length === 0 ? 'flex-1' : ''}`}>
                        {metrics.map((m) => (
                          <ComparativeMetricBar key={m.key} metric={m} driver1={driver1} driver2={driver2} />
                        ))}
                      </div>

                      {mergedProgression.length > 0 && (
                        <div className="bg-[#08090b] border border-white/10 rounded-xs p-4 flex-1 flex flex-col justify-between">
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-mono font-black uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                              <TrendingUp size={14} className="text-red-500" aria-hidden="true" /> Cumulative Points Curve
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveTab('chart')}
                              className="min-h-11 sm:min-h-8 px-3 rounded-xs bg-[#13161b] hover:bg-neutral-800 active:bg-neutral-700 border border-white/15 text-[11px] font-mono font-bold text-chalk uppercase transition-colors"
                            >
                              Expand Chart →
                            </button>
                          </div>
                          <div className="h-[224px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={mergedProgression} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                                <XAxis dataKey="location" stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 10 }} tickLine={false} axisLine={false} />
                                <YAxis stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 10 }} tickLine={false} axisLine={false} />
                                <Area type="monotone" dataKey="d1_cum" name={driver1.name} stroke={d1Color} strokeWidth={2.5} fillOpacity={0.15} fill={d1Color} dot={false} />
                                <Area type="monotone" dataKey="d2_cum" name={driver2.name} stroke={d2Color} strokeWidth={2.5} fillOpacity={0.15} fill={d2Color} dot={false} />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {activeTab === 'chart' && (
                <section className="pit-panel rounded-xs p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-3">
                    <div>
                      <h3 className="text-lg sm:text-xl font-black uppercase italic font-display tracking-tight text-chalk flex items-center gap-2.5 pr-1.5">
                        <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                        Points Trajectory Duel
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1 flex items-center gap-1.5">
                        <TrendingUp size={12} className="text-neutral-400" aria-hidden="true" /> Round-by-round cumulative championship points
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: d1Color }} aria-hidden="true" />
                        {driver1.name}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: d2Color }} aria-hidden="true" />
                        {driver2.name}
                      </span>
                    </div>
                  </div>

                  {mergedProgression.length > 0 ? (
                    <div className="h-[360px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={mergedProgression} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                          <defs>
                            <linearGradient id="colorD1" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={d1Color} stopOpacity={0.28} />
                              <stop offset="95%" stopColor={d1Color} stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorD2" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={d2Color} stopOpacity={0.28} />
                              <stop offset="95%" stopColor={d2Color} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                          <XAxis dataKey="location" stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis stroke="#8b939f" tick={{ fill: '#8b939f', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <RechartsTooltip
                            contentStyle={{ backgroundColor: '#0b0d10', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '2px', color: '#eef0f2', fontSize: '12px' }}
                            formatter={(val) => [`${val} PTS`, 'Points']}
                            labelFormatter={(loc) => loc}
                          />
                          <Area type="monotone" dataKey="d1_cum" name={driver1.name} stroke={d1Color} strokeWidth={2.5} fill="url(#colorD1)" dot={{ r: 3.5, fill: d1Color, strokeWidth: 0 }} activeDot={{ r: 5, strokeWidth: 2, stroke: '#eef0f2' }} />
                          <Area type="monotone" dataKey="d2_cum" name={driver2.name} stroke={d2Color} strokeWidth={2.5} fill="url(#colorD2)" dot={{ r: 3.5, fill: d2Color, strokeWidth: 0 }} activeDot={{ r: 5, strokeWidth: 2, stroke: '#eef0f2' }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="py-12 text-center border border-white/10 rounded-xs bg-[#08090b]">
                      <p className="text-sm font-semibold text-neutral-300">
                        No round-by-round points trajectory is available for this pairing yet.
                      </p>
                    </div>
                  )}
                </section>
              )}

              {activeTab === 'h2h' && (
                <section className="pit-panel rounded-xs overflow-hidden">
                  <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg sm:text-xl font-black uppercase italic font-display tracking-tight text-chalk flex items-center gap-2.5 pr-1.5">
                        <Flag size={18} className="text-red-500 shrink-0" aria-hidden="true" />
                        Grand Prix Battle Log
                      </h3>
                      <p className="text-xs text-neutral-400 mt-1 flex items-center gap-1.5">
                        <Gauge size={12} className="text-neutral-400" aria-hidden="true" /> Race-by-race head-to-head finishes
                      </p>
                    </div>
                  </div>
                  <div className="divide-y divide-white/[0.07]">
                    {mergedProgression.length > 0 ? (
                      mergedProgression.map((race) => {
                        // `winner` is computed numerically in the memo (a
                        // finisher beats a DNF/DNS; both retired = draw).
                        const d1Ahead = race.winner === driver1?.name;
                        const d2Ahead = race.winner === driver2?.name;
                        const tie = !race.winner;

                        return (
                          <div
                            key={race.round}
                            className="px-5 sm:px-6 py-4 bg-[#0b0d10]"
                          >
                            <div className="flex items-center justify-between mb-3 gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="bg-[#08090b] border border-white/15 text-neutral-300 text-xs font-mono font-black px-2 py-0.5 rounded-xs tabular-nums shrink-0">
                                  R{race.round}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-chalk font-bold text-sm leading-snug">{race.race_name}</div>
                                  <div className="text-neutral-400 text-xs">{race.location}</div>
                                </div>
                              </div>
                              {!tie && (
                                <div
                                  className="text-xs font-mono font-bold uppercase tracking-wider shrink-0"
                                  style={{ color: d1Ahead ? d1Color : d2Color }}
                                >
                                  {d1Ahead ? driver1?.name.split(' ').pop() : driver2?.name.split(' ').pop()} WINS
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden">
                              <div
                                className="relative bg-[#08090b] p-3 border-l-2"
                                style={{
                                  borderLeftColor: d1Color,
                                  backgroundColor: d1Ahead ? `${d1Color}12` : '#08090b',
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div
                                      className="min-w-9 h-8 px-1.5 rounded-xs flex items-center justify-center font-mono font-black text-xs tabular-nums shrink-0"
                                      style={{
                                        backgroundColor: `${d1Color}20`,
                                        color: d1Color,
                                        border: `1px solid ${d1Color}40`,
                                      }}
                                    >
                                      {typeof race.d1_pos === 'number' ? `P${race.d1_pos}` : race.d1_pos}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-chalk text-xs font-bold">
                                        {driver1?.name.split(' ').pop()}
                                      </div>
                                      <div className="text-neutral-400 text-[11px] font-mono tabular-nums">
                                        +{race.d1_points} pts
                                      </div>
                                      {race.d1_sprint_pos != null && (
                                        <div className="text-amber-300 text-[11px] font-mono font-bold mt-0.5 tabular-nums">
                                          SPRINT {typeof race.d1_sprint_pos === 'number' ? `P${race.d1_sprint_pos}` : race.d1_sprint_pos}
                                          {race.d1_sprint_points > 0 ? ` (+${race.d1_sprint_points})` : ''}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {d1Ahead && (
                                    <Trophy size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                                  )}
                                </div>
                              </div>

                              <div
                                className="relative bg-[#08090b] p-3 border-l-2"
                                style={{
                                  borderLeftColor: d2Color,
                                  backgroundColor: d2Ahead ? `${d2Color}12` : '#08090b',
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div
                                      className="min-w-9 h-8 px-1.5 rounded-xs flex items-center justify-center font-mono font-black text-xs tabular-nums shrink-0"
                                      style={{
                                        backgroundColor: `${d2Color}20`,
                                        color: d2Color,
                                        border: `1px solid ${d2Color}40`,
                                      }}
                                    >
                                      {typeof race.d2_pos === 'number' ? `P${race.d2_pos}` : race.d2_pos}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-chalk text-xs font-bold">
                                        {driver2?.name.split(' ').pop()}
                                      </div>
                                      <div className="text-neutral-400 text-[11px] font-mono tabular-nums">
                                        +{race.d2_points} pts
                                      </div>
                                      {race.d2_sprint_pos != null && (
                                        <div className="text-amber-300 text-[11px] font-mono font-bold mt-0.5 tabular-nums">
                                          SPRINT {typeof race.d2_sprint_pos === 'number' ? `P${race.d2_sprint_pos}` : race.d2_sprint_pos}
                                          {race.d2_sprint_points > 0 ? ` (+${race.d2_sprint_points})` : ''}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {d2Ahead && (
                                    <Trophy size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="p-6 text-neutral-400 text-sm text-center">
                        {driver1 && driver2
                          ? 'No race results are available for this pairing yet.'
                          : 'Select two drivers to see their head-to-head battle history.'}
                      </p>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ComparePage;
