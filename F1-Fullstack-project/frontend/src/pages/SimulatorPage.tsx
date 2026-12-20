import { DriverProfile, Race, TeamProfile } from '../types/f1';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import type { KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { getTeamColor, getDriverColor, getTeamLogoToneClass, teamLogos } from '../data/teamData';
import { DriverPortrait, TeamCarImage } from '../components/ui/F1Media';
import { formatPoints, formatRaceDay, roundPoints } from '../utils/data';
import {
  compareChampionshipEntries,
  evaluateChampionship,
  type ChampionshipRace,
} from '../utils/championshipMath';
import {
  Calculator,
  Trophy,
  ArrowUp,
  ArrowDown,
  Minus,
  RefreshCw,
  Flag,
  Activity,
  Users,
  Timer,
  CalendarDays,
  Crown,
  AlertTriangle,
} from 'lucide-react';
import { fetchAllRaces, fetchChampionship } from '../services/api';
import type { ChampionshipPayload, RacesPayload } from '../services/api';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const driverKey = (d: DriverProfile): string =>
  d.id ?? d.driverId ?? d.name?.toLowerCase().replace(/\s+/g, '_') ?? '';

interface SimulatedConstructorStanding {
  id: string;
  name: string;
  points: number;
  wins: number;
  podiums: number;
  countback?: number[];
  position: number;
  driverLastNames: string[];
}

function buildConstructorStandings(
  driverRows: DriverProfile[],
  baseTeams?: TeamProfile[],
  baselineDrivers?: DriverProfile[],
): SimulatedConstructorStanding[] {
  const driverNamesByTeam: Record<string, string[]> = {};
  driverRows.forEach((d) => {
    const teamKey = d.team || 'Unknown';
    if (!driverNamesByTeam[teamKey]) driverNamesByTeam[teamKey] = [];
    const lastName = d.name?.split(' ').pop();
    if (lastName && !driverNamesByTeam[teamKey].includes(lastName)) {
      driverNamesByTeam[teamKey].push(lastName);
    }
  });

  const teams: Record<string, SimulatedConstructorStanding> = {};

  if (baseTeams && baseTeams.length > 0) {
    // Seed from official backend constructor standings so mid-season driver transfers never skew team totals.
    baseTeams.forEach((t) => {
      teams[t.name] = {
        id: t.name,
        name: t.name,
        points: roundPoints(t.points),
        wins: Number(t.wins) || 0,
        podiums: Number(t.podiums) || 0,
        countback: Array.isArray(t.countback) ? [...t.countback] : undefined,
        position: Number(t.position) || 0,
        driverLastNames: driverNamesByTeam[t.name] ?? [],
      };
    });

    if (baselineDrivers && baselineDrivers.length > 0) {
      const baseByDriver = new Map(baselineDrivers.map((d) => [driverKey(d), d]));
      driverRows.forEach((d) => {
        const orig = baseByDriver.get(driverKey(d));
        if (!orig) return;
        const ptsDelta = roundPoints((d.points || 0) - (orig.points || 0));
        const winsDelta = (d.wins || 0) - (orig.wins || 0);
        const podsDelta = (d.podiums || 0) - (orig.podiums || 0);
        if (ptsDelta === 0 && winsDelta === 0 && podsDelta === 0) return;

        if (!teams[d.team]) {
          teams[d.team] = {
            id: d.team,
            name: d.team,
            points: 0,
            wins: 0,
            podiums: 0,
            position: 0,
            driverLastNames: driverNamesByTeam[d.team] ?? [],
          };
        }
        teams[d.team].points = roundPoints(teams[d.team].points + ptsDelta);
        teams[d.team].wins = Math.max(0, teams[d.team].wins + winsDelta);
        teams[d.team].podiums = Math.max(0, teams[d.team].podiums + podsDelta);
        if (winsDelta > 0 && Array.isArray(teams[d.team].countback)) {
          const cb = [...teams[d.team].countback!];
          cb[0] = (cb[0] || 0) + winsDelta;
          teams[d.team].countback = cb;
        }
      });
    }
  } else {
    driverRows.forEach((d) => {
      if (!teams[d.team]) {
        teams[d.team] = {
          id: d.team,
          name: d.team,
          points: 0,
          wins: 0,
          podiums: 0,
          position: 0,
          driverLastNames: [],
        };
      }
      teams[d.team].points = roundPoints(teams[d.team].points + (d.points || 0));
      teams[d.team].wins += d.wins || 0;
      teams[d.team].podiums += d.podiums || 0;
      const lastName = d.name?.split(' ').pop();
      if (lastName && !teams[d.team].driverLastNames.includes(lastName)) {
        teams[d.team].driverLastNames.push(lastName);
      }
    });
  }

  const sorted = Object.values(teams).sort(compareChampionshipEntries);
  sorted.forEach((t, i) => {
    t.position = i + 1;
  });
  return sorted;
}

const SimulatorPage = () => {
  useDocumentTitle('Championship Simulator');
  const [originalDrivers, setOriginalDrivers] = useState<DriverProfile[]>([]);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);

  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [p3, setP3] = useState('');
  const [sprintWinner, setSprintWinner] = useState('');
  const [viewMode, setViewMode] = useState<'drivers' | 'constructors'>('drivers');
  const [selectedRound, setSelectedRound] = useState<number | ''>('');

  const currentYear = new Date().getFullYear();

  const { data, isLoading: loading, error, refetch } = useQuery<ChampionshipPayload>({
    queryKey: ['championship', currentYear],
    queryFn: ({ signal }) => fetchChampionship(currentYear, signal),
  });

  const standings: DriverProfile[] = useMemo(() => {
    const rows = data?.drivers ?? [];
    return [...rows]
      .sort((a, b) =>
        compareChampionshipEntries(
          { ...a, points: roundPoints(a.points) },
          { ...b, points: roundPoints(b.points) },
        ),
      )
      .map((d, i) => ({ ...d, points: roundPoints(d.points), position: i + 1 }));
  }, [data]);

  const {
    data: racesData,
    isLoading: racesLoading,
    error: racesError,
    refetch: refetchRaces,
  } = useQuery<RacesPayload>({
    queryKey: ['races', currentYear],
    queryFn: ({ signal }) => fetchAllRaces(currentYear, signal),
  });

  const allRaces: Race[] = useMemo(() => {
    const raw = racesData as unknown;
    const list: Race[] = Array.isArray(raw)
      ? (raw as Race[])
      : ((raw as { races?: Race[] } | undefined)?.races ?? []);
    return [...list].sort((a, b) => Number(a.round) - Number(b.round));
  }, [racesData]);

  const remainingRaces: Race[] = useMemo(
    () =>
      allRaces.filter((r) => {
        const s = String(r.status ?? '').trim().toLowerCase();
        return s !== 'finished' && s !== 'completed';
      }),
    [allRaces],
  );

  const completedRaces: Race[] = useMemo(
    () =>
      allRaces.filter((r) => {
        const s = String(r.status ?? '').trim().toLowerCase();
        return s === 'finished' || s === 'completed';
      }),
    [allRaces],
  );

  const isSeasonComplete = remainingRaces.length === 0 && completedRaces.length > 0;
  const selectableRaces = isSeasonComplete ? completedRaces : remainingRaces;

  const selectedRace = useMemo(
    () => selectableRaces.find((r) => Number(r.round) === selectedRound),
    [selectableRaces, selectedRound],
  );
  const isSprintWeekend = Boolean(selectedRace?.is_sprint);

  useEffect(() => {
    if (selectableRaces.length === 0) return;
    const exists = selectableRaces.some((r) => Number(r.round) === selectedRound);
    if (selectedRound === '' || !exists) {
      const defaultRace = isSeasonComplete
        ? selectableRaces[selectableRaces.length - 1]
        : selectableRaces[0];
      setSelectedRound(Number(defaultRace.round));
    }
  }, [selectableRaces, selectedRound, isSeasonComplete]);

  useEffect(() => {
    if (!isSprintWeekend && sprintWinner) setSprintWinner('');
  }, [isSprintWeekend, sprintWinner]);

  const seededRef = useRef(false);
  const hasActivePicks = Boolean(p1 || p2 || p3 || (isSprintWeekend && sprintWinner));
  useEffect(() => {
    if (standings.length === 0) return;
    if (seededRef.current && hasActivePicks) return;
    seededRef.current = true;
    setOriginalDrivers(standings);
    setDrivers(JSON.parse(JSON.stringify(standings)));
  }, [standings, hasActivePicks]);

  const runSimulation = useCallback(() => {
    const simulated: DriverProfile[] = JSON.parse(JSON.stringify(originalDrivers));

    if (p1) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p1);
      if (d) {
        d.points = roundPoints((d.points || 0) + 25);
        d.wins = (d.wins || 0) + 1;
        d.podiums = (d.podiums || 0) + 1;
        if (Array.isArray(d.countback)) {
          d.countback = [...d.countback];
          d.countback[0] = (d.countback[0] || 0) + 1;
        }
      }
    }
    if (p2) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p2);
      if (d) {
        d.points = roundPoints((d.points || 0) + 18);
        d.podiums = (d.podiums || 0) + 1;
        if (Array.isArray(d.countback)) {
          d.countback = [...d.countback];
          d.countback[1] = (d.countback[1] || 0) + 1;
        }
      }
    }
    if (p3) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p3);
      if (d) {
        d.points = roundPoints((d.points || 0) + 15);
        d.podiums = (d.podiums || 0) + 1;
        if (Array.isArray(d.countback)) {
          d.countback = [...d.countback];
          d.countback[2] = (d.countback[2] || 0) + 1;
        }
      }
    }
    if (sprintWinner && isSprintWeekend) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === sprintWinner);
      if (d) {
        d.points = roundPoints((d.points || 0) + 8);
      }
    }

    simulated.sort((a: DriverProfile, b: DriverProfile) =>
      compareChampionshipEntries(
        { ...a, points: roundPoints(a.points) },
        { ...b, points: roundPoints(b.points) },
      ),
    );
    simulated.forEach((d: DriverProfile, i: number) => {
      d.position = i + 1;
    });

    setDrivers(simulated);
  }, [originalDrivers, p1, p2, p3, sprintWinner, isSprintWeekend]);

  const computeSignature = `${p1}|${p2}|${p3}|${sprintWinner}|${isSprintWeekend}|${selectedRound}`;
  const lastSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (originalDrivers.length === 0) return;
    if (lastSignatureRef.current === null) {
      lastSignatureRef.current = computeSignature;
      return;
    }
    if (lastSignatureRef.current === computeSignature) return;
    lastSignatureRef.current = computeSignature;
    runSimulation();
  }, [computeSignature, originalDrivers.length, runSimulation]);

  const maxPointsInfo = useMemo(() => {
    if (originalDrivers.length === 0 || allRaces.length === 0) return null;

    const remainingRaceModels: ChampionshipRace[] = remainingRaces.map((r) => ({
      round: Number(r.round),
      name: r.name,
      date: r.date,
      status: r.status,
      is_sprint: Boolean(r.is_sprint),
    }));
    const sprintRounds = remainingRaceModels.filter((r) => r.is_sprint).length;

    const calc = evaluateChampionship(
      originalDrivers.map((d) => ({
        id: driverKey(d),
        name: d.name || d.id || '',
        team: d.team,
        position: d.position,
        points: roundPoints(d.points),
        wins: d.wins,
        podiums: d.podiums,
        countback: d.countback,
      })),
      {
        remainingRaces: remainingRaces.length,
        remainingSprints: sprintRounds,
        isConstructor: false,
      },
    );

    const leaderEntry = calc.entries[0];
    if (!leaderEntry) return null;

    const contenders = calc.entries.slice(0, 6).map((ev) => ({
      id: ev.entry.id || ev.entry.name,
      name: ev.entry.name,
      team: ev.entry.team || '',
      points: ev.points,
      gapToLeader: ev.gapToLeader,
      maxPossible: ev.maxPossiblePoints,
      eliminated: ev.isEliminated,
      isChampion: ev.isChampion,
    }));

    const inContention = calc.entries.filter((ev) => ev.canWinTitle).length;

    return {
      isSeasonComplete,
      completedCount: completedRaces.length,
      totalRounds: allRaces.length,
      available: calc.maxRemainingPoints,
      sprintRounds: calc.remainingSprints,
      clinched: calc.isClinched,
      contenders,
      inContention,
      leaderName: leaderEntry.entry.name,
      leaderPoints: leaderEntry.points,
      gapToSecond: calc.gap,
    };
  }, [originalDrivers, allRaces.length, remainingRaces, completedRaces.length, isSeasonComplete]);

  const reset = () => {
    setP1('');
    setP2('');
    setP3('');
    setSprintWinner('');
    setDrivers(JSON.parse(JSON.stringify(originalDrivers)));
  };

  const appliedPoints = useMemo(() => {
    let total = 0;
    if (p1) total += 25;
    if (p2) total += 18;
    if (p3) total += 15;
    if (sprintWinner && isSprintWeekend) total += 8;
    return total;
  }, [p1, p2, p3, sprintWinner, isSprintWeekend]);

  const hasPicks = Boolean(p1 || p2 || p3 || (isSprintWeekend && sprintWinner));

  const conflicts = useMemo(() => {
    const found: string[] = [];
    const seen = new Map<string, string>();
    ([
      ['P1', p1],
      ['P2', p2],
      ['P3', p3],
    ] as [string, string][]).forEach(([slot, id]) => {
      if (!id) return;
      if (seen.has(id)) found.push(seen.get(id) as string);
      else seen.set(id, slot);
    });
    return found;
  }, [p1, p2, p3]);

  const hasConflict = conflicts.length > 0;

  const applyStandingOrder = () => {
    const top = originalDrivers.slice(0, 3).map(driverKey);
    setP1(top[0] ?? '');
    setP2(top[1] ?? '');
    setP3(top[2] ?? '');
  };
  const applyChaos = () => {
    const top = originalDrivers.slice(0, 3).map(driverKey);
    setP1(top[2] ?? top[0] ?? '');
    setP2(top[0] ?? '');
    setP3(top[1] ?? '');
  };
  const clearPodium = () => {
    setP1('');
    setP2('');
    setP3('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'BUTTON' || tag === 'SELECT') return;
    e.preventDefault();
    if (!loading && !error && originalDrivers.length > 0) runSimulation();
  };

  const officialBaseTeams = data?.teams;

  const originalConstructors = useMemo(
    () => buildConstructorStandings(originalDrivers, officialBaseTeams),
    [originalDrivers, officialBaseTeams]
  );

  const simulatedConstructors = useMemo(
    () => buildConstructorStandings(drivers, officialBaseTeams, originalDrivers),
    [drivers, officialBaseTeams, originalDrivers]
  );

  const projectedPodium = drivers.slice(0, 3);
  const biggestSwing = useMemo(() => {
    let best: { name: string; team: string; delta: number } | null = null;
    drivers.forEach((d) => {
      const original = originalDrivers.find((o) => driverKey(o) === driverKey(d));
      const delta = roundPoints((d.points || 0) - (original?.points || 0));
      if (delta <= 0) return;
      if (!best || delta > best.delta) {
        best = { name: d.name || d.id || '', team: d.team, delta };
      }
    });
    return best as { name: string; team: string; delta: number } | null;
  }, [drivers, originalDrivers]);

  const titleGap = useMemo(() => {
    if (drivers.length < 2) return null;
    return roundPoints((drivers[0].points || 0) - (drivers[1].points || 0));
  }, [drivers]);

  if (error) {
    return (
      <div className="bg-tarmac min-h-screen text-chalk font-sans flex items-center justify-center px-4">
        <div className="pit-panel rounded-xs border-l-2 border-l-red-600 p-6 sm:p-8 text-center max-w-md w-full">
          <div className="text-red-500 mb-4 flex justify-center"><Activity size={40} aria-hidden="true" /></div>
          <h1 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tight mb-2 pr-1">Failed to load Championship</h1>
          <p className="text-neutral-300 text-sm mb-6">{error?.message}</p>
          <button
            type="button"
            onClick={() => {
              void refetch();
              void refetchRaces();
            }}
            className="min-h-11 px-6 py-2.5 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white rounded-xs font-mono font-black uppercase tracking-wider text-xs transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-tarmac text-chalk font-sans" onKeyDown={onKeyDown}>
      <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        {/* TOP UNIFIED SIMULATOR COMMAND RIBBON + PROJECTED PODIUM DECK */}
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-5 sm:p-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
            <div className="xl:col-span-6">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="pit-kicker text-red-400">WDC &amp; WCC SCENARIO ENGINE</span>
                {hasPicks ? (
                  <span className="bg-red-600/20 text-red-300 border border-red-500/40 px-2.5 py-0.5 rounded-xs text-[10px] font-mono font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-red-500 rounded-none" aria-hidden="true" />
                    Simulated
                  </span>
                ) : (
                  <span className="bg-[#08090b] border border-white/15 text-neutral-300 px-2.5 py-0.5 rounded-xs text-[10px] font-mono font-black uppercase tracking-wider">
                    Current
                  </span>
                )}
                {isSeasonComplete && (
                  <span className="bg-amber-500/15 text-amber-300 border border-amber-400/40 px-2.5 py-0.5 rounded-xs text-[10px] font-mono font-black uppercase tracking-wider">
                    What-If Replay Mode
                  </span>
                )}
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight flex items-center gap-3 italic text-chalk font-display uppercase pr-1.5">
                <Calculator className="text-red-500 shrink-0" size={34} aria-hidden="true" />
                <span className="pr-1.5">Championship <span className="text-red-500">Simulator</span></span>
              </h1>
              <p className="text-neutral-300 mt-2 text-xs sm:text-sm font-medium max-w-2xl leading-relaxed">
                {isSeasonComplete ? (
                  <>
                    All {completedRaces.length} rounds of the {currentYear} season are complete. Pick any completed Grand Prix (R{completedRaces[0].round}-R{completedRaces[completedRaces.length - 1].round}) in What-If Replay Mode to test alternate podium &amp; Sprint scenarios.
                  </>
                ) : (
                  <>
                    Test what-if scenarios on the remaining rounds{remainingRaces.length > 0 && <> (R{remainingRaces[0].round}-R{remainingRaces[remainingRaces.length - 1].round})</>}. Pick a Grand Prix, set the podium and Sprint winner, and watch the championship standings recalculate in real time.
                  </>
                )}
              </p>
            </div>

            {/* Promoted Projected Podium + Title Gap + Biggest Swing in Top Ribbon */}
            <div className="xl:col-span-6 bg-[#08090b] border border-white/10 rounded-xs p-3.5 sm:p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                  Projected Podium
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                  <span className="text-neutral-400">
                    Title gap: <strong className="text-chalk"><AnimatedNumber value={titleGap ?? 0} suffix=" PTS" /></strong>
                  </span>
                  <span className="text-neutral-600" aria-hidden="true">|</span>
                  <span className="text-neutral-400">
                    Biggest swing:{' '}
                    {biggestSwing ? (
                      <strong className="text-emerald-400">{biggestSwing.name.split(' ').pop()} +{biggestSwing.delta}</strong>
                    ) : (
                      <strong className="text-neutral-500">-</strong>
                    )}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 border border-white/10 rounded-xs divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] bg-[#0b0d10]">
                {projectedPodium.map((d, i) => {
                  const posColor =
                    i === 0
                      ? 'text-amber-400'
                      : i === 1
                        ? 'text-neutral-300'
                        : 'text-amber-600';
                  return (
                    <motion.div
                      key={driverKey(d)}
                      layout
                      className="border-t-2 p-2.5 sm:p-3 flex flex-col justify-between"
                      style={{ borderTopColor: getDriverColor(d.name, d.team) }}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-mono font-black uppercase tracking-widest tabular-nums ${posColor}`}>
                            P{i + 1}
                          </span>
                          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-500 truncate">
                            {d.abbreviation || ''}
                          </span>
                        </div>
                        <div className="mt-1.5 leading-tight pr-2 text-xs sm:text-sm font-black uppercase italic text-chalk">
                          {d.name}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                          {d.team}
                        </div>
                      </div>
                      <div className="mt-2 flex items-baseline gap-1 tabular-nums">
                        <AnimatedNumber value={d.points || 0} className="text-lg sm:text-xl font-black font-mono italic tracking-tighter text-chalk telemetry-readout pr-1" />
                        <span className="text-[9px] font-mono font-black uppercase tracking-widest text-neutral-400">pts</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </header>

        {/* 3-COLUMN WORKBENCH: STRATEGY COMMAND (3 COLS) + PREDICTED STANDINGS (5 COLS) + TITLE FIGHT & RUN-IN (4 COLS) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Column 1 (3 cols on 2xl, 4 on lg): Strategy Command Console */}
          <div className="lg:col-span-4 2xl:col-span-3">
            <section className="pit-panel rounded-xs p-5 sm:p-6">
              <h2 className="text-lg sm:text-xl font-black mb-5 flex items-center gap-2.5 uppercase tracking-tight italic border-b border-white/10 pb-3.5 text-chalk pr-1.5">
                <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                <span>Strategy Command</span>
              </h2>

              <div className="space-y-4">
                {isSeasonComplete && (
                  <div
                    role="status"
                    data-testid="season-complete-banner"
                    className="bg-amber-500/10 border border-amber-400/35 border-l-2 border-l-amber-400 px-3 py-2.5 rounded-xs text-xs text-amber-200 leading-relaxed"
                  >
                    <span className="block font-mono font-black uppercase tracking-wider text-amber-300 text-[10px] mb-0.5">
                      Season Complete · {completedRaces.length}/{allRaces.length} Rounds Finished
                    </span>
                    What-If Replay Mode is active. Select any completed round below to adjust podium and Sprint outcomes.
                  </div>
                )}

                {racesError && (
                  <div
                    role="alert"
                    className="bg-red-950/30 border border-red-500/35 px-3 py-2.5 rounded-xs text-xs text-red-200 flex items-center justify-between gap-2"
                  >
                    <span>Failed to load race calendar.</span>
                    <button
                      type="button"
                      onClick={() => {
                        void refetchRaces();
                      }}
                      className="min-h-11 sm:min-h-8 px-3 rounded-xs bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-mono font-black uppercase tracking-wider text-[10px] shrink-0 transition-colors"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <span className="w-full text-[10px] font-mono uppercase font-black text-neutral-400 tracking-widest mb-0.5">Quick Scenarios</span>
                  <button
                    type="button"
                    onClick={applyStandingOrder}
                    disabled={originalDrivers.length < 3}
                    className="min-h-11 sm:min-h-9 px-3 text-[10px] font-mono font-black uppercase tracking-wider bg-[#08090b] hover:bg-white/[0.06] active:bg-white/[0.1] border border-white/15 hover:border-amber-400/50 text-amber-300 rounded-xs transition-colors disabled:opacity-40"
                  >
                    Current Order
                  </button>
                  <button
                    type="button"
                    onClick={applyChaos}
                    disabled={originalDrivers.length < 3}
                    className="min-h-11 sm:min-h-9 px-3 text-[10px] font-mono font-black uppercase tracking-wider bg-[#08090b] hover:bg-white/[0.06] active:bg-white/[0.1] border border-white/15 hover:border-red-500/50 text-red-300 rounded-xs transition-colors disabled:opacity-40"
                  >
                    Podium Chaos
                  </button>
                  <button
                    type="button"
                    onClick={clearPodium}
                    disabled={!p1 && !p2 && !p3}
                    className="min-h-11 sm:min-h-9 px-3 text-[10px] font-mono font-black uppercase tracking-wider bg-[#08090b] hover:bg-white/[0.06] active:bg-white/[0.1] border border-white/15 text-neutral-300 rounded-xs transition-colors disabled:opacity-40"
                  >
                    Clear Podium
                  </button>
                </div>

                {hasConflict && (
                  <div role="alert" className="flex items-start gap-2 bg-[#08090b] border border-white/10 border-l-2 border-l-amber-400 text-amber-300 text-xs font-bold px-3 py-2.5 rounded-xs">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
                    <span>A driver cannot hold two podium spots: adjust the duplicate selection ({conflicts.join(', ')}).</span>
                  </div>
                )}

                <div>
                  <label htmlFor="sim-grand-prix" className="text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CalendarDays size={12} className="text-red-400 shrink-0" aria-hidden="true" />
                      {isSeasonComplete ? 'Grand Prix (Replay)' : 'Grand Prix'}
                    </span>
                    {selectedRace && (
                      <span className={selectedRace.is_sprint ? 'text-amber-300' : 'text-neutral-400'}>
                        {selectedRace.is_sprint ? 'SPRINT WEEKEND' : 'CONVENTIONAL'}
                      </span>
                    )}
                  </label>
                  <select
                    id="sim-grand-prix"
                    aria-label="Grand Prix"
                    value={selectedRound}
                    onChange={(e) => setSelectedRound(e.target.value === '' ? '' : Number(e.target.value))}
                    disabled={selectableRaces.length === 0}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm text-chalk font-bold focus:outline-hidden focus:border-red-500 transition-colors disabled:opacity-45 tabular-nums"
                  >
                    {selectableRaces.length === 0 && (
                      <option value="">{loading || racesLoading ? 'Loading calendar...' : 'No rounds available'}</option>
                    )}
                    {selectableRaces.map((r) => (
                      <option key={`race-${r.round}`} value={Number(r.round)}>
                        R{r.round} - {r.name}{r.is_sprint ? ' · SPRINT' : ''}{isSeasonComplete ? ' (Replay)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sim-p1-winner" className="text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between gap-2">
                    <span className="flex items-center gap-1.5"><Trophy size={12} className="text-amber-400 shrink-0" aria-hidden="true" /> P1 Winner</span>
                    <span className="text-amber-300 tabular-nums">+25 PTS</span>
                  </label>
                  <select
                    id="sim-p1-winner"
                    aria-label="P1 Winner"
                    value={p1}
                    onChange={(e) => setP1(e.target.value)}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm text-chalk font-bold focus:outline-hidden focus:border-red-500 transition-colors"
                  >
                    <option value="">-- Select P1 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p1-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sim-p2-runnerup" className="text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between gap-2">
                    <span className="flex items-center gap-1.5"><span className="inline-block w-1.5 h-3 bg-neutral-300 shrink-0" aria-hidden="true" /> P2 Runner-up</span>
                    <span className="text-neutral-300 tabular-nums">+18 PTS</span>
                  </label>
                  <select
                    id="sim-p2-runnerup"
                    aria-label="P2 Runner-up"
                    value={p2}
                    onChange={(e) => setP2(e.target.value)}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm text-chalk font-bold focus:outline-hidden focus:border-red-500 transition-colors"
                  >
                    <option value="">-- Select P2 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p2-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sim-p3-podium" className="text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between gap-2">
                    <span className="flex items-center gap-1.5"><Activity size={12} className="text-amber-500 shrink-0" aria-hidden="true" /> P3 Podium</span>
                    <span className="text-amber-500 tabular-nums">+15 PTS</span>
                  </label>
                  <select
                    id="sim-p3-podium"
                    aria-label="P3 Podium"
                    value={p3}
                    onChange={(e) => setP3(e.target.value)}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm text-chalk font-bold focus:outline-hidden focus:border-red-500 transition-colors"
                  >
                    <option value="">-- Select P3 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p3-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sim-sprint-winner" className="text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between gap-2">
                    <span className="flex items-center gap-1.5"><Timer size={12} className={isSprintWeekend ? 'text-cyan-400 shrink-0' : 'text-neutral-500 shrink-0'} aria-hidden="true" /> Sprint Winner</span>
                    {isSprintWeekend ? <span className="text-cyan-300 tabular-nums">+8 PTS</span> : <span className="text-neutral-500">NO SPRINT</span>}
                  </label>
                  <select
                    id="sim-sprint-winner"
                    aria-label="Sprint Winner"
                    value={sprintWinner}
                    onChange={(e) => setSprintWinner(e.target.value)}
                    disabled={!isSprintWeekend}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-3 text-xs sm:text-sm text-chalk font-bold focus:outline-hidden focus:border-red-500 transition-colors disabled:opacity-45"
                  >
                    <option value="">-- Select Sprint Winner --</option>
                    {originalDrivers.map((d) => (
                      <option key={`sw-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                  {!isSprintWeekend && (
                    <p className="mt-1.5 text-[10px] text-neutral-400 font-mono font-bold uppercase tracking-wider">
                      This Grand Prix has no Sprint session: sprint points do not apply.
                    </p>
                  )}
                </div>

                {hasPicks && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {[
                      { slot: 'P1', key: p1 },
                      { slot: 'P2', key: p2 },
                      { slot: 'P3', key: p3 },
                      ...(isSprintWeekend ? [{ slot: 'SPR', key: sprintWinner }] : []),
                    ]
                      .filter((s) => Boolean(s.key))
                      .map((s) => {
                        const drv = originalDrivers.find((d) => driverKey(d) === s.key);
                        if (!drv) return null;
                        const drvColor = getDriverColor(drv.abbreviation || drv.name, drv.team);
                        return (
                          <div
                            key={`pick-${s.slot}`}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xs bg-[#08090b] border border-white/15 text-[11px] font-mono text-chalk"
                          >
                            <DriverPortrait
                              codeOrName={drv.abbreviation || drv.name}
                              name={drv.name}
                              teamColor={drvColor}
                              variant="avatar"
                              decorative
                              className="w-6 h-6 shrink-0"
                            />
                            <span className="font-black text-neutral-400">{s.slot}</span>
                            <span className="font-bold text-chalk">{drv.name?.split(' ').pop() || drv.name}</span>
                          </div>
                        );
                      })}
                  </div>
                )}

                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between mb-2.5 text-[10px] font-mono font-black uppercase tracking-widest">
                    <span className="text-neutral-400">Scenario Impact</span>
                    <span className={hasPicks ? 'text-chalk tabular-nums' : 'text-neutral-500'}>
                      {hasPicks ? <AnimatedNumber value={appliedPoints} prefix="+" suffix=" pts awarded" /> : 'No picks yet'}
                    </span>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={runSimulation}
                      disabled={hasConflict || loading}
                      title="Recalculate the standings (or press Enter)"
                      className="flex-1 min-h-11 bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-mono font-black rounded-xs transition-colors flex items-center justify-center gap-1.5 uppercase tracking-wider text-xs disabled:opacity-50"
                    >
                      <Calculator size={15} aria-hidden="true" /> Compute
                    </button>
                    <button
                      type="button"
                      onClick={reset}
                      disabled={!hasPicks && drivers.length === originalDrivers.length}
                      className="min-h-11 px-4 bg-[#08090b] hover:bg-white/[0.06] active:bg-white/[0.1] text-chalk font-mono font-bold rounded-xs transition-colors flex items-center justify-center gap-1.5 uppercase tracking-wider text-xs border border-white/15 disabled:opacity-40"
                    >
                      <RefreshCw size={14} aria-hidden="true" /> Reset
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Column 2 (5 cols on 2xl, 8 on lg): Predicted Standings Tower */}
          <div className="lg:col-span-8 2xl:col-span-5">
            <section className="pit-panel rounded-xs p-4 sm:p-6 flex flex-col h-full">
              <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-4 mb-5 gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg sm:text-xl font-black flex items-center gap-2.5 italic uppercase tracking-tight text-chalk pr-1.5">
                    <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                    <span>Predicted Standings</span>
                  </h2>
                  {selectedRace && (
                    <span className="bg-[#08090b] border border-white/15 text-neutral-300 px-2.5 py-0.5 rounded-xs text-[10px] font-mono font-black tabular-nums">
                      R{selectedRace.round} {selectedRace.name}
                    </span>
                  )}
                </div>

                <div role="tablist" aria-label="Standings view" className="flex bg-[#08090b] border border-white/15 rounded-xs p-0.5">
                  <button
                    id="sim-tab-drivers"
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'drivers'}
                    aria-controls="sim-standings-tabpanel"
                    onClick={() => setViewMode('drivers')}
                    className={`min-h-11 sm:min-h-9 px-3 py-1 text-xs font-mono font-bold rounded-xs transition-colors flex items-center justify-center gap-1.5 ${
                      viewMode === 'drivers' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                    }`}
                  >
                    <Flag size={13} aria-hidden="true" /> Drivers
                  </button>
                  <button
                    id="sim-tab-constructors"
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'constructors'}
                    aria-controls="sim-standings-tabpanel"
                    onClick={() => setViewMode('constructors')}
                    className={`min-h-11 sm:min-h-9 px-3 py-1 text-xs font-mono font-bold rounded-xs transition-colors flex items-center justify-center gap-1.5 ${
                      viewMode === 'constructors' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                    }`}
                  >
                    <Users size={13} aria-hidden="true" /> Constructors
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="space-y-2 motion-safe:animate-pulse flex-1">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="h-14 bg-[#08090b] rounded-xs w-full border border-white/10" />
                  ))}
                </div>
              ) : drivers.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                  <Activity size={40} className="text-neutral-600 mb-3" aria-hidden="true" />
                  <h3 className="text-xl font-black text-neutral-300 mb-2">No standings data yet</h3>
                  <p className="text-sm text-neutral-400 max-w-sm">Standings will appear here once championship results are available.</p>
                </div>
              ) : (
                <div
                  id="sim-standings-tabpanel"
                  role="tabpanel"
                  aria-labelledby={viewMode === 'drivers' ? 'sim-tab-drivers' : 'sim-tab-constructors'}
                  aria-live="polite"
                  className="flex flex-col gap-3 flex-1"
                >
                  {viewMode === 'drivers' && (
                    <motion.div layout className="border border-white/10 rounded-xs overflow-hidden divide-y divide-white/[0.07] bg-[#08090b]">
                      {drivers.slice(0, 10).map((d) => {
                        const original = originalDrivers.find((o) => driverKey(o) === driverKey(d));
                        const posChange = (original?.position || 0) - (d.position || 0);
                        const ptsGained = (d.points || 0) - (original?.points || 0);
                        const teamColor = getDriverColor(d.name, d.team);
                        const teamLogo = teamLogos[d.team];

                        return (
                          <motion.div
                            layout
                            key={driverKey(d)}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ layout: { type: 'spring', stiffness: 420, damping: 38 }, duration: 0.2 }}
                            style={{ borderLeftColor: teamColor }}
                            className={`border-l-2 px-2.5 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3 transition-colors ${
                              ptsGained > 0 ? 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.09]' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-1 sm:gap-2 w-10 sm:w-14 shrink-0 tabular-nums">
                              <span className="text-lg sm:text-xl font-black font-mono italic text-chalk telemetry-readout pr-1">{d.position}</span>
                              {posChange > 0 ? (
                                <span className="text-emerald-400 font-mono font-bold text-[10px] flex items-center gap-0.5 bg-emerald-500/15 px-1 py-0.5 rounded-xs border border-emerald-500/35">
                                  <ArrowUp size={10} strokeWidth={3} aria-hidden="true" /> {posChange}
                                </span>
                              ) : posChange < 0 ? (
                                <span className="text-red-400 font-mono font-bold text-[10px] flex items-center gap-0.5 bg-red-500/15 px-1 py-0.5 rounded-xs border border-red-500/35">
                                  <ArrowDown size={10} strokeWidth={3} aria-hidden="true" /> {Math.abs(posChange)}
                                </span>
                              ) : (
                                <span className="text-neutral-500 font-bold text-[10px]"><Minus size={10} strokeWidth={3} aria-hidden="true" /></span>
                              )}
                            </div>

                            <DriverPortrait
                              codeOrName={d.abbreviation || d.name}
                              name={d.name}
                              teamColor={teamColor}
                              variant="avatar"
                              className="flex w-7 h-7 sm:w-9 sm:h-9 shrink-0"
                            />

                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm sm:text-base font-black uppercase italic text-chalk flex items-center gap-2 min-w-0">
                                <span className="truncate pr-1.5">{d.name}</span>
                                {teamLogo && <img src={teamLogo} alt={d.team} width={16} height={16} className={`h-3.5 w-auto object-contain opacity-90 shrink-0 ${getTeamLogoToneClass(d.team)}`} />}
                              </h3>
                              <div className="flex items-center gap-2 text-[11px] font-bold text-neutral-400">
                                <span className="truncate">{d.team}</span>
                                {d.wins ? <span className="text-amber-400 shrink-0 tabular-nums">· {d.wins}W</span> : null}
                                {d.podiums ? <span className="text-neutral-400 shrink-0 tabular-nums">· {d.podiums}P</span> : null}
                              </div>
                            </div>

                            <div className="text-right flex items-center gap-2 sm:gap-2.5 shrink-0 tabular-nums">
                              {ptsGained > 0 && (
                                <span className="inline-block bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 px-1.5 sm:px-2 py-0.5 rounded-xs text-xs font-mono font-black">
                                  +{ptsGained}
                                </span>
                              )}
                              <div className="min-w-12 sm:min-w-16 text-right">
                                <span className="text-xl sm:text-2xl font-black font-mono italic tracking-tighter text-chalk telemetry-readout pr-1">
                                  <AnimatedNumber value={d.points || 0} />
                                </span>
                                <span className="block text-[9px] text-neutral-400 font-mono font-black tracking-widest uppercase -mt-1">PTS</span>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}

                  {viewMode === 'constructors' && (
                    <motion.div layout className="border border-white/10 rounded-xs overflow-hidden divide-y divide-white/[0.07] bg-[#08090b]">
                      {simulatedConstructors.map((team) => {
                        const original = originalConstructors.find((o) => o.id === team.id);
                        const posChange = (original?.position || 0) - (team.position || 0);
                        const ptsGained = (team.points || 0) - (original?.points || 0);
                        const teamColor = getTeamColor(team.name ?? team.id);
                        const logo = teamLogos[team.id];

                        return (
                          <motion.div
                            layout
                            key={team.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ layout: { type: 'spring', stiffness: 420, damping: 38 }, duration: 0.2 }}
                            style={{ borderLeftColor: teamColor }}
                            className={`border-l-2 px-2.5 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3 transition-colors ${
                              ptsGained > 0 ? 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.09]' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-1 sm:gap-2 w-10 sm:w-14 shrink-0 tabular-nums">
                              <span className="text-lg sm:text-xl font-black font-mono italic text-chalk telemetry-readout pr-1">{team.position}</span>
                              {posChange > 0 ? (
                                <span className="text-emerald-400 font-mono font-bold text-[10px] flex items-center gap-0.5 bg-emerald-500/15 px-1 py-0.5 rounded-xs border border-emerald-500/35">
                                  <ArrowUp size={10} strokeWidth={3} aria-hidden="true" /> {posChange}
                                </span>
                              ) : posChange < 0 ? (
                                <span className="text-red-400 font-mono font-bold text-[10px] flex items-center gap-0.5 bg-red-500/15 px-1 py-0.5 rounded-xs border border-red-500/35">
                                  <ArrowDown size={10} strokeWidth={3} aria-hidden="true" /> {Math.abs(posChange)}
                                </span>
                              ) : (
                                <span className="text-neutral-500 font-bold text-[10px]"><Minus size={10} strokeWidth={3} aria-hidden="true" /></span>
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm sm:text-base font-black uppercase italic text-chalk flex items-center gap-2 min-w-0">
                                <span className="truncate pr-1.5">{team.name}</span>
                                {logo && <img src={logo} alt={team.name} width={18} height={18} className={`h-4 w-auto object-contain opacity-90 shrink-0 ${getTeamLogoToneClass(team.name)}`} />}
                              </h3>
                              <div className="flex items-center gap-2 text-[11px] font-bold text-neutral-400">
                                <span className="truncate">{team.driverLastNames.join(' / ')}</span>
                                {team.wins > 0 ? <span className="text-amber-400 shrink-0 tabular-nums">· {team.wins}W</span> : null}
                                {team.podiums > 0 ? <span className="text-neutral-400 shrink-0 tabular-nums">· {team.podiums}P</span> : null}
                              </div>
                            </div>

                            <TeamCarImage
                              teamName={team.name}
                              className="block w-14 sm:w-20 shrink-0"
                              imgClassName="h-5 sm:h-6 w-full object-contain"
                            />

                            <div className="text-right flex items-center gap-2 sm:gap-2.5 shrink-0 tabular-nums">
                              {ptsGained > 0 && (
                                <span className="inline-block bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 px-1.5 sm:px-2 py-0.5 rounded-xs text-xs font-mono font-black">
                                  +{formatPoints(ptsGained)}
                                </span>
                              )}
                              <div className="min-w-12 sm:min-w-16 text-right">
                                <span className="text-xl sm:text-2xl font-black font-mono italic tracking-tighter text-chalk telemetry-readout pr-1">
                                  <AnimatedNumber value={team.points || 0} />
                                </span>
                                <span className="block text-[9px] text-neutral-400 font-mono font-black tracking-widest uppercase -mt-1">PTS</span>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}

                  <div className="mt-auto pt-3 text-center border-t border-white/10">
                    <p className="text-neutral-400 text-xs font-bold tracking-normal">
                      Showing top 10 simulated {viewMode} standings
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Column 3 (4 cols on 2xl, 12 on lg): Mathematical Title Fight Contention & Run-In Calendar */}
          <div className="lg:col-span-12 2xl:col-span-4 grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-1 gap-6 items-start">
            <section className="pit-panel rounded-xs p-5 sm:p-6">
              <h2 className="text-lg sm:text-xl font-black mb-4 flex items-center gap-2.5 uppercase tracking-tight italic border-b border-white/10 pb-3.5 text-chalk pr-1.5">
                <span className="inline-block w-1.5 h-5 bg-amber-400 -skew-x-12 shrink-0" aria-hidden="true" />
                <Crown className="text-amber-400 shrink-0" size={18} aria-hidden="true" />
                <span>Title Fight</span>
              </h2>

              {maxPointsInfo ? (
                <div className="space-y-4">
                  {maxPointsInfo.isSeasonComplete ? (
                    <div className="flex items-center justify-between gap-3 bg-[#08090b] border border-amber-400/30 rounded-xs px-4 py-3">
                      <div>
                        <span className="block text-[10px] font-mono text-amber-300 font-black uppercase tracking-widest">
                          Season Final
                        </span>
                        <span className="text-xl sm:text-2xl font-black font-mono italic text-chalk telemetry-readout tabular-nums pr-1.5">
                          {maxPointsInfo.completedCount}/{maxPointsInfo.totalRounds} RDS
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="block text-[10px] font-mono text-neutral-400 font-black uppercase tracking-widest">
                          Title Margin
                        </span>
                        <span className="text-xs font-bold text-amber-300">
                          +{maxPointsInfo.gapToSecond} PTS over P2
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 bg-[#08090b] border border-white/10 rounded-xs px-4 py-3">
                      <div>
                        <span className="block text-[10px] font-mono text-neutral-400 font-black uppercase tracking-widest">Max Possible Points</span>
                        <span className="text-2xl font-black font-mono italic text-chalk telemetry-readout tabular-nums pr-1.5">+{maxPointsInfo.available}</span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="block text-[10px] font-mono text-neutral-400 font-black uppercase tracking-widest">{remainingRaces.length} rounds left</span>
                        <span className="text-xs font-bold text-neutral-300">
                          {maxPointsInfo.sprintRounds > 0
                            ? `incl. ${maxPointsInfo.sprintRounds} Sprint${maxPointsInfo.sprintRounds > 1 ? 's' : ''} (+8 each)`
                            : 'no Sprint sessions left'}
                        </span>
                      </div>
                    </div>
                  )}

                  <p className="text-xs font-bold text-neutral-300 leading-relaxed tabular-nums">
                    {maxPointsInfo.isSeasonComplete ? (
                      <>
                        Season complete ({maxPointsInfo.completedCount}/{maxPointsInfo.totalRounds} rounds):{' '}
                        <span className="text-chalk">{maxPointsInfo.leaderName}</span> finished champion with{' '}
                        <span className="text-chalk">{maxPointsInfo.leaderPoints} PTS</span> (+{maxPointsInfo.gapToSecond} over P2). Use What-If Replay Mode to test alternate round outcomes.
                      </>
                    ) : maxPointsInfo.clinched ? (
                      <>{maxPointsInfo.leaderName} has clinched the title: even a maximum-score rival cannot catch {maxPointsInfo.leaderPoints} PTS.</>
                    ) : (
                      <>Title fight mathematically open: <span className="text-chalk">{maxPointsInfo.inContention} drivers</span> can still win. Leader <span className="text-chalk">{maxPointsInfo.leaderName}</span> is +{maxPointsInfo.gapToSecond} ahead with {maxPointsInfo.available} pts on the table.</>
                    )}
                  </p>

                  <div className="border border-white/10 rounded-xs divide-y divide-white/[0.07] bg-[#08090b]">
                    {maxPointsInfo.contenders.map((c, i) => {
                      const progress = maxPointsInfo.leaderPoints > 0
                        ? ((maxPointsInfo.isSeasonComplete ? c.points : c.maxPossible) / maxPointsInfo.leaderPoints) * 100
                        : 0;
                      const isWinner = maxPointsInfo.isSeasonComplete && i === 0;
                      return (
                        <div key={c.id} className="flex items-center gap-3 px-3 py-2">
                          <span className="w-4 text-center text-xs font-mono font-black text-neutral-400 tabular-nums shrink-0">{i + 1}</span>
                          <span className="w-[3px] h-6 rounded-none shrink-0" style={{ backgroundColor: getDriverColor(c.name, c.team) }} />
                          <div className="flex-1 min-w-0">
                            <span className="block text-xs font-black uppercase italic truncate pr-1.5 text-chalk">{c.name}</span>
                            <div className="mt-1.5 h-1 bg-neutral-800 rounded-none overflow-hidden">
                              <div
                                className="h-full rounded-none transition-[width] duration-500 ease-out"
                                style={{
                                  width: `${Math.min(progress, 100)}%`,
                                  backgroundColor:
                                    !maxPointsInfo.isSeasonComplete && c.eliminated
                                      ? '#525252'
                                      : getDriverColor(c.name, c.team),
                                }}
                              />
                            </div>
                          </div>
                          <div className="text-right tabular-nums shrink-0">
                            <AnimatedNumber value={c.points} className="block text-xs font-black font-mono text-chalk telemetry-readout" />
                            <span className="block text-[10px] font-mono font-bold text-neutral-400 uppercase">
                              {maxPointsInfo.isSeasonComplete
                                ? i === 0
                                  ? 'FINAL P1'
                                  : `-${c.gapToLeader} PTS`
                                : `max ${c.maxPossible}`}
                            </span>
                          </div>
                          {maxPointsInfo.isSeasonComplete ? (
                            <span
                              title={isWinner ? 'World Drivers Champion' : `Finished P${i + 1}`}
                              className={`text-[10px] font-mono font-black uppercase tracking-widest px-2 py-0.5 rounded-xs border shrink-0 ${
                                isWinner
                                  ? 'text-amber-300 border-amber-400/45 bg-amber-500/15'
                                  : 'text-neutral-400 border-neutral-700 bg-neutral-900'
                              }`}
                            >
                              {isWinner ? 'CHAMP' : `P${i + 1}`}
                            </span>
                          ) : (
                            <span
                              title={c.eliminated ? 'Eliminated from title contention' : 'Still mathematically in title contention'}
                              className={`text-[10px] font-mono font-black uppercase tracking-widest px-2 py-0.5 rounded-xs border shrink-0 ${
                                c.eliminated
                                  ? 'text-neutral-400 border-neutral-700 bg-neutral-900'
                                  : 'text-emerald-400 border-emerald-500/35 bg-emerald-500/15'
                              }`}
                            >
                              {c.eliminated ? 'OUT' : 'IN'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : racesError ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-neutral-300 text-xs font-bold tracking-normal">
                    Unable to load season calendar for title math.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void refetchRaces();
                    }}
                    className="min-h-11 sm:min-h-9 px-3 rounded-xs bg-red-600 hover:bg-red-500 active:bg-red-700 text-white text-xs font-mono font-black uppercase tracking-wider shrink-0 transition-colors"
                  >
                    Retry
                  </button>
                </div>
              ) : loading || racesLoading ? (
                <p className="text-neutral-400 text-xs font-bold tracking-normal">Loading standings &amp; calendar...</p>
              ) : (
                <p className="text-neutral-400 text-xs font-bold tracking-normal">
                  No championship rounds available for this season yet.
                </p>
              )}
            </section>

            {selectableRaces.length > 0 && (
              <section className="pit-panel rounded-xs p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                  <h2 className="text-lg sm:text-xl font-black flex items-center gap-2.5 uppercase tracking-tight italic text-chalk pr-1.5">
                    <span className="inline-block w-1.5 h-5 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                    <span>{isSeasonComplete ? 'Completed Calendar' : 'Run-in'}</span>
                  </h2>
                  <span className="font-mono text-[10px] font-black uppercase tracking-widest text-neutral-400 tabular-nums flex items-center gap-1.5">
                    <CalendarDays size={12} className="text-red-400 shrink-0" aria-hidden="true" />
                    {isSeasonComplete
                      ? `${completedRaces.length} rounds · Replay`
                      : `${remainingRaces.length} rounds left`}
                  </span>
                </div>
                <ol className="border border-white/10 rounded-xs divide-y divide-white/[0.07] bg-[#08090b] max-h-[340px] overflow-y-auto">
                  {selectableRaces.map((r) => {
                    const isSelectedRound = Number(r.round) === selectedRound;
                    return (
                      <li key={`runin-${r.round}`}>
                        <button
                          type="button"
                          onClick={() => setSelectedRound(Number(r.round))}
                          aria-pressed={isSelectedRound}
                          className={`w-full min-h-11 sm:min-h-10 flex items-center gap-2.5 px-3 py-2 border-l-2 text-left transition-colors ${
                            isSelectedRound
                              ? 'border-l-red-600 bg-white/[0.05]'
                              : 'border-l-transparent hover:bg-white/[0.03] active:bg-white/[0.06]'
                          }`}
                        >
                          <span className={`w-7 shrink-0 font-mono text-[10px] font-black tabular-nums ${isSelectedRound ? 'text-red-400' : 'text-neutral-400'}`}>
                            R{r.round}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-xs font-bold text-chalk">
                            {r.name}
                          </span>
                          {r.is_sprint && (
                            <span className="shrink-0 rounded-xs border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-mono font-black uppercase tracking-wider text-amber-300">
                              Sprint
                            </span>
                          )}
                          <span className="shrink-0 font-mono text-[10px] font-bold text-neutral-400 tabular-nums">
                            {formatRaceDay(r.date, { month: 'short', day: 'numeric' })}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SimulatorPage;
