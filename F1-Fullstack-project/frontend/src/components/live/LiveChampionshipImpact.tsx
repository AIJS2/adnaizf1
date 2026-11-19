import React, { useMemo, useState } from 'react';
import { Crown, Shield, Target, Trophy, CheckCircle2, TrendingUp } from 'lucide-react';
import type { LiveTimingLine } from '../../types/f1';
import {
  compareChampionshipEntries,
  evaluateChampionship,
  type ChampionshipEntry,
  type ChampionshipRace,
} from '../../utils/championshipMath';
import { formatPoints, roundPoints } from '../../utils/data';
import { getDriverColor, getTeamColor } from '../../data/teamData';

const GP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

export interface LiveImpactRow {
  id: string;
  code?: string;
  name: string;
  team?: string;
  baselinePoints: number;
  livePointsDelta: number;
  provisionalPoints: number;
  baselineRank: number;
  provisionalRank: number;
  rankDelta: number;
  isChampion: boolean;
  isEliminated: boolean;
  canWinTitle: boolean;
  gapToLeader: number;
}

export interface LiveChampionshipImpactResult {
  isScoringSession: boolean;
  isSprintSession: boolean;
  addsProvisionalPoints: boolean;
  drivers: LiveImpactRow[];
  teams: LiveImpactRow[];
  wdcClinched: boolean;
  wccClinched: boolean;
  wdcGap: number;
  wccGap: number;
  wdcMaxRemaining: number;
  wccMaxRemaining: number;
  wdcMagicNumber: number;
  contenderCodes: Set<string>;
  livePointsByDriverCode: Map<string, number>;
}

function isRetiredLine(line: LiveTimingLine): boolean {
  const gap = (line.gap || '').toUpperCase();
  const lap = (line.lastLap || line.last_lap || '').toUpperCase();
  return (
    line.retired === true ||
    line.status === 'OUT' ||
    ['OUT', 'RET', 'STOP', 'DNF', 'DNS'].includes(gap) ||
    ['OUT', 'RET', 'STOP', 'DNF', 'DNS'].includes(lap)
  );
}

function normalizeName(v?: string): string {
  return (v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function detectSessionKind(sessionTitle?: string, mode?: 'live' | 'previous' | 'simulation'): {
  isScoringSession: boolean;
  isSprintSession: boolean;
} {
  if (mode === 'simulation') {
    return { isScoringSession: true, isSprintSession: false };
  }
  const lower = (sessionTitle || '').toLowerCase();
  if (!lower) {
    return { isScoringSession: true, isSprintSession: false };
  }
  if (lower.includes('practice') || lower.includes('qualifying') || lower.includes('shootout')) {
    return { isScoringSession: false, isSprintSession: false };
  }
  if (lower.includes('sprint')) {
    return { isScoringSession: true, isSprintSession: true };
  }
  return { isScoringSession: true, isSprintSession: false };
}

function matchLineToDriverEntry(
  line: LiveTimingLine,
  entries: ChampionshipEntry[],
): ChampionshipEntry | undefined {
  const lineCode = (line.driver || '').trim().toUpperCase();
  const lineFull = normalizeName(line.full_name || line.driver_name);
  const lineLast = lineFull.split(/\s+/).pop() || '';

  return entries.find((entry) => {
    const entryObj = entry as ChampionshipEntry & { abbreviation?: string; code?: string };
    const code = (entryObj.abbreviation || entryObj.code || '').trim().toUpperCase();
    if (lineCode && code && code === lineCode) return true;

    const entryName = normalizeName(entry.name);
    if (lineFull && entryName === lineFull) return true;

    const entryLast = entryName.split(/\s+/).pop() || '';
    if (lineLast && entryLast && lineLast.length >= 4 && entryLast === lineLast) return true;

    if (lineCode && entryLast && entryLast.slice(0, 3).toUpperCase() === lineCode) return true;
    return false;
  });
}

function canonicalTeamKey(rawTeam?: string): string {
  const n = normalizeName(rawTeam).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!n) return '';
  if (
    n.includes('racing bulls') ||
    n.includes('visa cash app') ||
    n.includes('vcarb') ||
    n === 'rb' ||
    n === 'rb f1 team' ||
    n.includes('alphatauri')
  ) {
    return 'racing_bulls';
  }
  if (n.includes('red bull')) return 'red_bull';
  if (n.includes('mercedes')) return 'mercedes';
  if (n.includes('ferrari')) return 'ferrari';
  if (n.includes('mclaren')) return 'mclaren';
  if (n.includes('aston')) return 'aston_martin';
  if (n.includes('alpine')) return 'alpine';
  if (n.includes('williams')) return 'williams';
  if (n.includes('audi') || n.includes('sauber') || n.includes('kick') || n.includes('stake')) return 'audi';
  if (n.includes('haas')) return 'haas';
  if (n.includes('cadillac') || n.includes('andretti')) return 'cadillac';
  return n;
}

function matchTeamName(rawTeam: string | undefined, teams: ChampionshipEntry[]): ChampionshipEntry | undefined {
  const norm = normalizeName(rawTeam);
  if (!norm) return undefined;
  const targetKey = canonicalTeamKey(rawTeam);
  return teams.find((t) => {
    const candidateKey = canonicalTeamKey(t.name);
    if (targetKey && candidateKey && targetKey === candidateKey) return true;
    return normalizeName(t.name) === norm;
  });
}

export function computeLiveChampionshipImpact(params: {
  lines: LiveTimingLine[];
  baselineDrivers: ChampionshipEntry[];
  baselineTeams: ChampionshipEntry[];
  races: ChampionshipRace[];
  sessionTitle?: string;
  mode: 'live' | 'previous' | 'simulation';
  isSessionFinished?: boolean;
}): LiveChampionshipImpactResult {
  const { lines, baselineDrivers, baselineTeams, races, sessionTitle, mode, isSessionFinished } = params;
  const { isScoringSession, isSprintSession } = detectSessionKind(sessionTitle, mode);
  const pointsTable = isSprintSession ? SPRINT_POINTS : GP_POINTS;

  // In 'previous' mode (or finished official feed), points are already baked into official standings,
  // so show session points earned without double-counting them into total points.
  const addsProvisionalPoints =
    isScoringSession && (mode === 'simulation' || (mode === 'live' && !isSessionFinished));

  const livePointsByDriverCode = new Map<string, number>();
  const driverDeltaByName = new Map<string, number>();
  const teamDeltaByName = new Map<string, number>();
  const driverCodeByName = new Map<string, string>();
  let winningTeamName: string | null = null;

  lines.forEach((line) => {
    const code = (line.driver || '').trim().toUpperCase();
    const pos = parseInt(String(line.position), 10);
    const retired = isRetiredLine(line);
    const pts =
      isScoringSession && !retired && !Number.isNaN(pos) && pos >= 1 && pos <= pointsTable.length
        ? pointsTable[pos - 1]
        : 0;

    if (code && pts > 0) {
      livePointsByDriverCode.set(code, pts);
    }

    const matchedDriver = matchLineToDriverEntry(line, baselineDrivers);
    if (matchedDriver) {
      if (code) driverCodeByName.set(matchedDriver.name, code);
      if (pts > 0) {
        driverDeltaByName.set(
          matchedDriver.name,
          roundPoints((driverDeltaByName.get(matchedDriver.name) ?? 0) + pts),
        );
      }
    }

    const rawLineTeam = line.team || matchedDriver?.team;
    const matchedTeam = matchTeamName(rawLineTeam, baselineTeams);
    if (matchedTeam && pts > 0) {
      teamDeltaByName.set(
        matchedTeam.name,
        roundPoints((teamDeltaByName.get(matchedTeam.name) ?? 0) + pts),
      );
      if (!isSprintSession && pos === 1 && !retired) {
        winningTeamName = matchedTeam.name;
      }
    } else if (!isSprintSession && pos === 1 && !retired && rawLineTeam && baselineTeams.length === 0) {
      winningTeamName = rawLineTeam;
    }
  });

  // Fallback when baseline standings haven't loaded yet: project pure live session scoring
  const effectiveDriversBase: ChampionshipEntry[] =
    baselineDrivers.length > 0
      ? baselineDrivers
      : lines
          .filter((l) => !isRetiredLine(l))
          .slice(0, 10)
          .map((l, idx) => ({
            id: l.driver,
            name: l.full_name || l.driver_name || l.driver,
            team: l.team,
            points: 0,
            wins: 0,
            position: idx + 1,
          }));

  const effectiveTeamsBase: ChampionshipEntry[] =
    baselineTeams.length > 0
      ? baselineTeams
      : Array.from(
          lines.reduce((acc, l) => {
            if (l.team && !acc.has(l.team)) acc.set(l.team, { id: l.team, name: l.team, points: 0, wins: 0 });
            return acc;
          }, new Map<string, ChampionshipEntry>()).values(),
        );

  // If using fallback lines directly, ensure delta maps cover them
  if (baselineDrivers.length === 0) {
    lines.forEach((line) => {
      const code = (line.driver || '').trim().toUpperCase();
      const name = line.full_name || line.driver_name || line.driver;
      const pts = livePointsByDriverCode.get(code) ?? 0;
      if (code) driverCodeByName.set(name, code);
      if (pts > 0) {
        driverDeltaByName.set(name, pts);
        if (line.team) {
          teamDeltaByName.set(line.team, roundPoints((teamDeltaByName.get(line.team) ?? 0) + pts));
        }
      }
    });
  }

  const sortedBaselineDrivers = [...effectiveDriversBase].sort(compareChampionshipEntries);
  const baselineDriverRank = new Map<string, number>();
  sortedBaselineDrivers.forEach((d, i) => baselineDriverRank.set(d.name, i + 1));

  const provisionalDriversEntries: ChampionshipEntry[] = sortedBaselineDrivers.map((d) => {
    const delta = driverDeltaByName.get(d.name) ?? 0;
    const basePts = roundPoints(d.points);
    const provisionalPts = addsProvisionalPoints || baselineDrivers.length === 0
      ? roundPoints(basePts + delta)
      : basePts;
    const isWinningNow = addsProvisionalPoints && !isSprintSession && delta === 25;
    return {
      ...d,
      points: provisionalPts,
      wins: typeof d.wins === 'number' ? d.wins + (isWinningNow ? 1 : 0) : d.wins,
    };
  });

  const sortedBaselineTeams = [...effectiveTeamsBase].sort(compareChampionshipEntries);
  const baselineTeamRank = new Map<string, number>();
  sortedBaselineTeams.forEach((t, i) => baselineTeamRank.set(t.name, i + 1));

  const provisionalTeamsEntries: ChampionshipEntry[] = sortedBaselineTeams.map((t) => {
    const delta = teamDeltaByName.get(t.name) ?? 0;
    const basePts = roundPoints(t.points);
    const provisionalPts = addsProvisionalPoints || baselineTeams.length === 0
      ? roundPoints(basePts + delta)
      : basePts;
    const teamWonNow =
      addsProvisionalPoints &&
      !isSprintSession &&
      winningTeamName !== null &&
      (winningTeamName === t.name || canonicalTeamKey(winningTeamName) === canonicalTeamKey(t.name));
    return {
      ...t,
      points: provisionalPts,
      wins: typeof t.wins === 'number' ? t.wins + (teamWonNow ? 1 : 0) : t.wins,
    };
  });

  // When adding live points for an in-progress race, deduct 1 race (or 1 sprint) from remaining calendar
  const adjustedRaces = buildAdjustedRaces(races, addsProvisionalPoints, isSprintSession);

  const wdcEval = evaluateChampionship(provisionalDriversEntries, {
    races: adjustedRaces,
    isConstructor: false,
  });
  const wccEval = evaluateChampionship(provisionalTeamsEntries, {
    races: adjustedRaces,
    isConstructor: true,
  });

  const drivers: LiveImpactRow[] = wdcEval.entries.map((item, idx) => {
    const name = item.entry.name;
    const baseEntry = effectiveDriversBase.find((d) => d.name === name);
    const baseRank = baselineDriverRank.get(name) ?? idx + 1;
    const entryObj = item.entry as ChampionshipEntry & { abbreviation?: string; code?: string };
    const code =
      driverCodeByName.get(name) ||
      entryObj.abbreviation ||
      entryObj.code ||
      undefined;

    return {
      id: item.entry.id || name,
      code,
      name,
      team: item.entry.team,
      baselinePoints: roundPoints(baseEntry?.points ?? item.points),
      livePointsDelta: driverDeltaByName.get(name) ?? 0,
      provisionalPoints: item.points,
      baselineRank: baseRank,
      provisionalRank: idx + 1,
      rankDelta: baseRank - (idx + 1),
      isChampion: item.isChampion,
      isEliminated: item.isEliminated,
      canWinTitle: item.canWinTitle,
      gapToLeader: item.gapToLeader,
    };
  });

  const teams: LiveImpactRow[] = wccEval.entries.map((item, idx) => {
    const name = item.entry.name;
    const baseEntry = effectiveTeamsBase.find((t) => t.name === name);
    const baseRank = baselineTeamRank.get(name) ?? idx + 1;

    return {
      id: item.entry.id || name,
      name,
      baselinePoints: roundPoints(baseEntry?.points ?? item.points),
      livePointsDelta: teamDeltaByName.get(name) ?? 0,
      provisionalPoints: item.points,
      baselineRank: baseRank,
      provisionalRank: idx + 1,
      rankDelta: baseRank - (idx + 1),
      isChampion: item.isChampion,
      isEliminated: item.isEliminated,
      canWinTitle: item.canWinTitle,
      gapToLeader: item.gapToLeader,
    };
  });

  const contenderCodes = new Set<string>();
  const activeContenders = drivers.filter((d) => d.canWinTitle);
  const pool = activeContenders.length > 0 ? activeContenders : drivers.slice(0, 5);
  pool.forEach((d) => {
    if (d.code) contenderCodes.add(d.code.toUpperCase());
  });

  return {
    isScoringSession,
    isSprintSession,
    addsProvisionalPoints,
    drivers,
    teams,
    wdcClinched: baselineDrivers.length > 0 && wdcEval.isClinched,
    wccClinched: baselineTeams.length > 0 && wccEval.isClinched,
    wdcGap: wdcEval.gap,
    wccGap: wccEval.gap,
    wdcMaxRemaining: wdcEval.maxRemainingPoints,
    wccMaxRemaining: wccEval.maxRemainingPoints,
    wdcMagicNumber: wdcEval.magicNumber,
    contenderCodes,
    livePointsByDriverCode,
  };
}

function buildAdjustedRaces(
  races: ChampionshipRace[],
  addsProvisionalPoints: boolean,
  isSprintSession: boolean,
): ChampionshipRace[] {
  if (!addsProvisionalPoints || races.length === 0) return races;
  let consumed = false;
  return races.map((r) => {
    const status = (r.status || '').toLowerCase();
    const isPending = status === 'upcoming' || status === 'ongoing' || status === 'scheduled';
    if (!consumed && isPending) {
      consumed = true;
      if (isSprintSession) {
        return { ...r, is_sprint: false };
      }
      return { ...r, status: 'Finished', is_sprint: false };
    }
    return r;
  });
}

interface LiveChampionshipImpactProps {
  impact: LiveChampionshipImpactResult;
  hasBaselineStandings: boolean;
  mode: 'live' | 'previous' | 'simulation';
  selectedDriverCode?: string | null;
  onSelectDriver?: (driverCode: string) => void;
}

export const LiveChampionshipImpact: React.FC<LiveChampionshipImpactProps> = ({
  impact,
  hasBaselineStandings,
  mode,
  selectedDriverCode = null,
  onSelectDriver,
}) => {
  const [view, setView] = useState<'wdc' | 'wcc'>('wdc');

  const rows = useMemo(
    () => (view === 'wdc' ? impact.drivers : impact.teams).slice(0, 5),
    [impact.drivers, impact.teams, view],
  );

  if (rows.length === 0) return null;

  const isClinched = view === 'wdc' ? impact.wdcClinched : impact.wccClinched;
  const gap = view === 'wdc' ? impact.wdcGap : impact.wccGap;
  const maxRem = view === 'wdc' ? impact.wdcMaxRemaining : impact.wccMaxRemaining;

  const headerSubtitle = !hasBaselineStandings
    ? 'Live Session Points Order'
    : impact.addsProvisionalPoints
      ? mode === 'simulation'
        ? 'Simulated Provisional Standings'
        : 'Live Provisional Standings'
      : 'Official Standings + Session Gain';

  return (
    <section
      aria-label="Live World Championship Impact"
      data-testid="live-championship-impact"
      className="pit-panel rounded-2xl p-4 sm:p-5 relative overflow-hidden"
    >
      <div
        className={`h-0.5 w-full absolute top-0 left-0 right-0 ${
          isClinched ? 'bg-amber-400' : 'bg-red-600'
        }`}
        aria-hidden="true"
      />

      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-[11px] font-mono text-neutral-200 uppercase font-black tracking-widest flex items-center gap-1.5">
            <Trophy size={13} className={isClinched ? 'text-amber-400' : 'text-red-500'} aria-hidden="true" />
            <span>Championship Live Impact</span>
          </h3>
          <p className="text-[10px] font-mono text-neutral-400 mt-0.5">{headerSubtitle}</p>
        </div>

        <div
          role="group"
          aria-label="Championship live impact view"
          className="inline-flex bg-neutral-950 border border-white/10 p-0.5 rounded-md shrink-0"
        >
          <button
            type="button"
            aria-pressed={view === 'wdc'}
            onClick={() => setView('wdc')}
            className={`px-2 py-1 text-[10px] font-mono font-black uppercase rounded-xs transition-colors cursor-pointer ${
              view === 'wdc' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            WDC
          </button>
          <button
            type="button"
            aria-pressed={view === 'wcc'}
            onClick={() => setView('wcc')}
            className={`px-2 py-1 text-[10px] font-mono font-black uppercase rounded-xs transition-colors cursor-pointer ${
              view === 'wcc' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            WCC
          </button>
        </div>
      </div>

      {/* Live Title Status Pill */}
      {hasBaselineStandings && rows.length >= 2 && (
        <div
          className={`mb-3 rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono telemetry-readout ${
            isClinched
              ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
              : 'bg-neutral-950 border-white/10 text-neutral-300'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-bold truncate">
            {isClinched ? (
              <CheckCircle2 size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <Target size={12} className="text-red-400 shrink-0" aria-hidden="true" />
            )}
            <span>{isClinched ? `${view.toUpperCase()} Title Clinched` : `${view.toUpperCase()} Lead: +${formatPoints(gap)} PTS`}</span>
          </span>
          <span className="text-[10px] text-neutral-300 whitespace-nowrap shrink-0">
            {view === 'wdc' && !isClinched && impact.wdcMagicNumber > 0
              ? `Magic: ${formatPoints(impact.wdcMagicNumber)} PTS`
              : maxRem > 0
                ? `${formatPoints(maxRem)} max left`
                : 'Final'}
          </span>
        </div>
      )}

      {/* Top 5 Provisional Table */}
      <div className="space-y-1.5">
        {rows.map((row) => {
          const barColor =
            view === 'wdc'
              ? getDriverColor(row.code || row.name, row.team)
              : getTeamColor(row.name);
          const upperCode = row.code ? row.code.toUpperCase() : '';
          const canFocus = Boolean(view === 'wdc' && onSelectDriver && upperCode);
          const isSelected = canFocus && selectedDriverCode?.toUpperCase() === upperCode;

          const rowContent = (
            <>
              <span
                className="absolute left-0 top-0 bottom-0 w-1"
                style={{ backgroundColor: barColor }}
                aria-hidden="true"
              />

              <div className="flex items-center gap-2 pl-1.5 min-w-0">
                <span className="w-5 font-mono text-[11px] font-black text-neutral-300 telemetry-readout shrink-0">
                  P{row.provisionalRank}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-white uppercase tracking-tight truncate">
                      {row.name}
                    </span>
                    {row.provisionalRank === 1 && (
                      view === 'wdc' ? (
                        <Crown size={10} className="text-amber-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <Shield size={10} className="text-amber-400 shrink-0" aria-hidden="true" />
                      )
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono text-neutral-400">
                    {row.provisionalRank === 1 ? (
                      <span className="text-amber-300 font-bold">LEADER</span>
                    ) : (
                      <span className="telemetry-readout">-{formatPoints(row.gapToLeader)} PTS</span>
                    )}
                    {row.rankDelta !== 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-bold telemetry-readout ${
                          row.rankDelta > 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        <TrendingUp size={9} aria-hidden="true" />
                        {row.rankDelta > 0 ? `+${row.rankDelta}` : row.rankDelta}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 font-mono telemetry-readout">
                {row.livePointsDelta > 0 && (
                  <span className="px-1.5 py-0.5 rounded-xs bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-black text-emerald-300">
                    +{formatPoints(row.livePointsDelta)}
                  </span>
                )}
                <span className="text-sm font-black text-white min-w-[34px] text-right">
                  {formatPoints(row.provisionalPoints)}
                </span>
              </div>
            </>
          );

          if (canFocus) {
            return (
              <button
                key={row.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectDriver?.(upperCode)}
                className={`w-full text-left rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 relative overflow-hidden transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                  isSelected
                    ? 'border-red-500/75 bg-red-600/15'
                    : 'border-white/10 bg-neutral-950/85 hover:border-white/25 hover:bg-neutral-900'
                }`}
              >
                {rowContent}
              </button>
            );
          }

          return (
            <div
              key={row.id}
              className="rounded-lg border border-white/10 bg-neutral-950/85 px-2.5 py-2 flex items-center justify-between gap-2 relative overflow-hidden"
            >
              {rowContent}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default LiveChampionshipImpact;
