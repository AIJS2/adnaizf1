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
  FlaskConical,
  Activity,
  Crosshair,
  Users,
  Timer,
  CalendarDays,
  Crown,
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

  const { data: racesData } = useQuery<RacesPayload>({
    queryKey: ['races', currentYear],
    queryFn: ({ signal }) => fetchAllRaces(currentYear, signal),
  });

  const remainingRaces: Race[] = useMemo(() => {
    const raw = racesData as unknown;
    const list: Race[] = Array.isArray(raw)
      ? (raw as Race[])
      : ((raw as { races?: Race[] } | undefined)?.races ?? []);
    return list
      .filter((r) => {
        const s = String(r.status ?? '').trim().toLowerCase();
        return s !== 'finished' && s !== 'completed';
      })
      .sort((a, b) => Number(a.round) - Number(b.round));
  }, [racesData]);

  const selectedRace = useMemo(
    () => remainingRaces.find((r) => Number(r.round) === selectedRound),
    [remainingRaces, selectedRound],
  );
  const isSprintWeekend = Boolean(selectedRace?.is_sprint);

  useEffect(() => {
    if (selectedRound === '' && remainingRaces.length > 0) {
      setSelectedRound(Number(remainingRaces[0].round));
    }
  }, [remainingRaces, selectedRound]);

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
    if (originalDrivers.length === 0 || remainingRaces.length === 0) return null;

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
      maxPossible: ev.maxPossiblePoints,
      eliminated: ev.isEliminated,
    }));

    const inContention = calc.entries.filter((ev) => ev.canWinTitle).length;

    return {
      available: calc.maxRemainingPoints,
      sprintRounds: calc.remainingSprints,
      clinched: calc.isClinched,
      contenders,
      inContention,
      leaderName: leaderEntry.entry.name,
      leaderPoints: leaderEntry.points,
      gapToSecond: calc.gap,
    };
  }, [originalDrivers, remainingRaces]);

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
      <div className="bg-neutral-950 min-h-screen text-white font-sans flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="text-red-500 mb-4 flex justify-center"><Activity size={48} aria-hidden="true" /></div>
          <h1 className="text-3xl font-black mb-2">Failed to load Championship</h1>
          <p className="text-neutral-300 mb-6">{error?.message}</p>
          <button
            type="button"
            onClick={() => {
              void refetch();
            }}
            className="min-h-11 px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-md font-bold transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-tarmac text-white font-sans relative" onKeyDown={onKeyDown}>
      <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 relative z-10 space-y-6">
        {/* TOP UNIFIED SIMULATOR COMMAND RIBBON + PROJECTED PODIUM DECK */}
        <header className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
          <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
            <div className="xl:col-span-6">
              <div className="flex items-center gap-2 mb-2">
                <span className="pit-kicker text-emerald-400">CH-06 // WHAT-IF CHAMPIONSHIP CALCULATOR</span>
                {hasPicks ? (
                  <span className="bg-red-500/20 text-red-300 border border-red-500/50 px-2.5 py-0.5 rounded-sm text-[10px] font-mono font-black uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-red-400 rounded-full" aria-hidden="true" />
                    Simulated
                  </span>
                ) : (
                  <span className="bg-neutral-900 border border-white/10 text-neutral-300 px-2.5 py-0.5 rounded-sm text-[10px] font-mono font-black uppercase tracking-wider">
                    Current
                  </span>
                )}
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight flex items-center gap-3 italic text-chalk font-display uppercase">
                <Calculator className="text-red-500 shrink-0" size={36} aria-hidden="true" />
                <span>Championship Simulator</span>
              </h1>
              <p className="text-neutral-300 mt-2 text-xs sm:text-sm font-medium max-w-2xl leading-relaxed">
                Test what-if scenarios on the remaining rounds{remainingRaces.length > 0 && <> (R{remainingRaces[0].round}-R{remainingRaces[remainingRaces.length - 1].round})</>}. Pick a Grand Prix, set the podium and Sprint winner, and watch the championship standings recalculate in real time.
              </p>
            </div>

            {/* Promoted Projected Podium + Title Gap + Biggest Swing in Top Ribbon */}
            <div className="xl:col-span-6 bg-neutral-950/85 border border-white/10 rounded-xl p-4">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                  Projected Podium
                </span>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-neutral-400">
                    Title gap: <strong className="text-white"><AnimatedNumber value={titleGap ?? 0} suffix=" PTS" /></strong>
                  </span>
                  <span className="text-neutral-600">|</span>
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

              <div className="grid grid-cols-3 gap-2.5">
                {projectedPodium.map((d, i) => {
                  const podiumTone =
                    i === 0
                      ? 'border-yellow-500/40 bg-yellow-500/5'
                      : i === 1
                        ? 'border-slate-400/30 bg-slate-400/5'
                        : 'border-amber-700/40 bg-amber-700/5';
                  return (
                    <motion.div
                      key={driverKey(d)}
                      layout
                      className={`relative overflow-hidden rounded-lg border ${podiumTone} p-2.5`}
                    >
                      <span className="absolute right-2 top-2 text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                        P{i + 1}
                      </span>
                      <span className="block h-1 w-8 rounded-full" style={{ backgroundColor: getDriverColor(d.name, d.team) }} />
                      <div className="mt-1.5 leading-tight pr-1.5 text-xs sm:text-sm font-black uppercase italic text-white">
                        {d.name}
                      </div>
                      <div className="truncate text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        {d.team}
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1">
                        <AnimatedNumber value={d.points || 0} className="text-lg sm:text-xl font-black italic tracking-tighter text-white telemetry-readout pr-0.5" />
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
            <section className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
              <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
              <h2 className="text-xl font-black mb-5 flex items-center gap-2 uppercase tracking-tight italic border-b border-white/10 pb-3.5 text-white">
                <FlaskConical className="text-red-500" size={20} aria-hidden="true" />
                Strategy Command
              </h2>

              <div className="space-y-4 relative z-10">
                <div className="flex flex-wrap gap-1.5">
                  <span className="w-full text-[10px] font-mono uppercase font-black text-neutral-400 tracking-widest mb-0.5">Quick Scenarios</span>
                  <button
                    type="button"
                    onClick={applyStandingOrder}
                    disabled={originalDrivers.length < 3}
                    className="min-h-8 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/30 text-yellow-300 rounded-md transition-ui disabled:opacity-40"
                  >
                    Current Order
                  </button>
                  <button
                    type="button"
                    onClick={applyChaos}
                    disabled={originalDrivers.length < 3}
                    className="min-h-8 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 rounded-md transition-ui disabled:opacity-40"
                  >
                    Podium Chaos
                  </button>
                  <button
                    type="button"
                    onClick={clearPodium}
                    disabled={!p1 && !p2 && !p3}
                    className="min-h-8 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider bg-neutral-800/60 hover:bg-neutral-700/60 border border-white/10 text-neutral-300 rounded-md transition-ui disabled:opacity-40"
                  >
                    Clear Podium
                  </button>
                </div>

                {hasConflict && (
                  <div role="alert" className="flex items-start gap-2 bg-orange-500/10 border border-orange-500/40 text-orange-300 text-xs font-bold px-3 py-2 rounded-md">
                    <Crosshair size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>A driver cannot hold two podium spots: adjust the duplicate selection ({conflicts.join(', ')}).</span>
                  </div>
                )}

                <div className="relative group">
                  <label htmlFor="sim-grand-prix" className="block text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><CalendarDays size={12} className="text-red-400" aria-hidden="true" /> Grand Prix</span>
                    {selectedRace && (
                      <span className={selectedRace.is_sprint ? 'text-orange-400' : 'text-neutral-400'}>
                        {selectedRace.is_sprint ? 'SPRINT WEEKEND' : 'CONVENTIONAL'}
                      </span>
                    )}
                  </label>
                  <select
                    id="sim-grand-prix"
                    aria-label="Grand Prix"
                    value={selectedRound}
                    onChange={(e) => setSelectedRound(e.target.value === '' ? '' : Number(e.target.value))}
                    disabled={remainingRaces.length === 0}
                    className="w-full bg-neutral-950/90 border border-white/10 hover:border-red-500/50 rounded-lg p-3 text-xs sm:text-sm text-white font-bold focus:outline-hidden focus:border-red-400 transition-ui appearance-none disabled:opacity-50"
                  >
                    {remainingRaces.length === 0 && <option value="">{loading ? 'Loading calendar...' : 'No remaining rounds'}</option>}
                    {remainingRaces.map((r) => (
                      <option key={`race-${r.round}`} value={Number(r.round)}>
                        R{r.round} - {r.name}{r.is_sprint ? ' · SPRINT' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative group">
                  <label htmlFor="sim-p1-winner" className="block text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Trophy size={12} className="text-yellow-400" aria-hidden="true" /> P1 Winner</span>
                    <span className="text-yellow-400">+25 PTS</span>
                  </label>
                  <select
                    id="sim-p1-winner"
                    aria-label="P1 Winner"
                    value={p1}
                    onChange={(e) => setP1(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-yellow-500/50 rounded-lg p-3 text-xs sm:text-sm text-white font-bold focus:outline-hidden focus:border-yellow-400 transition-ui appearance-none"
                  >
                    <option value="">-- Select P1 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p1-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative group">
                  <label htmlFor="sim-p2-runnerup" className="block text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Crosshair size={12} className="text-slate-300" aria-hidden="true" /> P2 Runner-up</span>
                    <span className="text-slate-300">+18 PTS</span>
                  </label>
                  <select
                    id="sim-p2-runnerup"
                    aria-label="P2 Runner-up"
                    value={p2}
                    onChange={(e) => setP2(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-slate-300/50 rounded-lg p-3 text-xs sm:text-sm text-white font-bold focus:outline-hidden focus:border-slate-300 transition-ui appearance-none"
                  >
                    <option value="">-- Select P2 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p2-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative group">
                  <label htmlFor="sim-p3-podium" className="block text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Activity size={12} className="text-amber-400" aria-hidden="true" /> P3 Podium</span>
                    <span className="text-amber-400">+15 PTS</span>
                  </label>
                  <select
                    id="sim-p3-podium"
                    aria-label="P3 Podium"
                    value={p3}
                    onChange={(e) => setP3(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-amber-500/50 rounded-lg p-3 text-xs sm:text-sm text-white font-bold focus:outline-hidden focus:border-amber-500 transition-ui appearance-none"
                  >
                    <option value="">-- Select P3 --</option>
                    {originalDrivers.map((d) => (
                      <option key={`p3-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative group">
                  <label htmlFor="sim-sprint-winner" className="block text-[10px] font-mono uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Timer size={12} className={isSprintWeekend ? 'text-cyan-400' : 'text-neutral-500'} aria-hidden="true" /> Sprint Winner</span>
                    {isSprintWeekend ? <span className="text-cyan-400">+8 PTS</span> : <span className="text-neutral-500">NO SPRINT</span>}
                  </label>
                  <select
                    id="sim-sprint-winner"
                    aria-label="Sprint Winner"
                    value={sprintWinner}
                    onChange={(e) => setSprintWinner(e.target.value)}
                    disabled={!isSprintWeekend}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-cyan-500/50 rounded-lg p-3 text-xs sm:text-sm text-white font-bold focus:outline-hidden focus:border-cyan-500 transition-ui appearance-none disabled:opacity-50"
                  >
                    <option value="">-- Select Sprint Winner --</option>
                    {originalDrivers.map((d) => (
                      <option key={`sw-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                  {!isSprintWeekend && (
                    <p className="mt-1.5 text-[10px] text-neutral-400 font-bold uppercase tracking-widest">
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
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-neutral-950/90 border border-white/10 text-[11px] font-mono text-chalk"
                          >
                            <DriverPortrait
                              codeOrName={drv.abbreviation || drv.name}
                              name={drv.name}
                              teamColor={drvColor}
                              variant="avatar"
                              decorative
                              className="w-6 h-6 shrink-0 ring-1 ring-white/15"
                            />
                            <span className="font-black text-neutral-400">{s.slot}</span>
                            <span className="font-bold text-white">{drv.name?.split(' ').pop() || drv.name}</span>
                          </div>
                        );
                      })}
                  </div>
                )}

                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between mb-2.5 text-[10px] font-mono font-black uppercase tracking-widest">
                    <span className="text-neutral-400">Scenario Impact</span>
                    <span className={hasPicks ? 'text-purple-300' : 'text-neutral-500'}>
                      {hasPicks ? <AnimatedNumber value={appliedPoints} prefix="+" suffix=" pts awarded" /> : 'No picks yet'}
                    </span>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={runSimulation}
                      disabled={hasConflict || loading}
                      title="Recalculate the standings (or press Enter)"
                      className="flex-1 bg-linear-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-black py-3 rounded-lg transition-ui flex items-center justify-center gap-1.5 uppercase tracking-wider text-xs border border-red-400/30 disabled:opacity-50"
                    >
                      <Calculator size={15} aria-hidden="true" /> Compute
                    </button>
                    <button
                      type="button"
                      onClick={reset}
                      disabled={!hasPicks && drivers.length === originalDrivers.length}
                      className="px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-bold py-3 rounded-lg transition-ui flex items-center justify-center gap-1.5 uppercase tracking-wider text-xs border border-white/10 disabled:opacity-40"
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
            <section className="pit-panel rounded-2xl p-5 sm:p-6 flex flex-col h-full relative overflow-hidden">
              <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-4 mb-5 gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-black flex items-center gap-2.5 italic uppercase tracking-tight text-white">
                    <Activity className="text-red-500" size={22} aria-hidden="true" />
                    Predicted Standings
                  </h2>
                  {selectedRace && (
                    <span className="bg-neutral-900 border border-white/10 text-neutral-300 px-2.5 py-0.5 rounded-sm text-[10px] font-mono font-black">
                      R{selectedRace.round} {selectedRace.name}
                    </span>
                  )}
                </div>

                <div role="tablist" aria-label="Standings view" className="flex bg-neutral-950 border border-white/10 rounded-lg p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'drivers'}
                    onClick={() => setViewMode('drivers')}
                    className={`min-h-8 px-3 py-1 text-xs font-mono font-bold rounded-md transition-ui flex items-center justify-center gap-1.5 ${
                      viewMode === 'drivers' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Flag size={13} aria-hidden="true" /> Drivers
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'constructors'}
                    onClick={() => setViewMode('constructors')}
                    className={`min-h-8 px-3 py-1 text-xs font-mono font-bold rounded-md transition-ui flex items-center justify-center gap-1.5 ${
                      viewMode === 'constructors' ? 'bg-red-600 text-white' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    <Users size={13} aria-hidden="true" /> Constructors
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="space-y-3 motion-safe:animate-pulse flex-1">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="h-16 bg-neutral-800/50 rounded-lg w-full border border-white/5" />
                  ))}
                </div>
              ) : drivers.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                  <Activity size={48} className="text-neutral-600 mb-4" aria-hidden="true" />
                  <h3 className="text-xl font-black text-neutral-300 mb-2">No standings data yet</h3>
                  <p className="text-sm text-neutral-400 max-w-sm">Standings will appear here once championship results are available.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 flex-1" role="region" aria-live="polite" aria-label="Simulated championship standings">
                  {viewMode === 'drivers' && (
                    <motion.div layout className="flex flex-col gap-2.5">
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
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ layout: { type: 'spring', stiffness: 420, damping: 38 }, duration: 0.25 }}
                            className={`group relative bg-neutral-950/85 border ${
                              ptsGained > 0 ? 'border-red-500/40 bg-red-950/30' : 'border-white/10 hover:border-white/20'
                            } rounded-xl p-3 flex items-center gap-3.5 transition-colors overflow-hidden`}
                          >
                            <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: teamColor }} />

                            <div className="flex items-center gap-2 w-14 ml-2 shrink-0">
                              <span className="text-xl font-black font-mono italic text-white telemetry-readout">{d.position}</span>
                              {posChange > 0 ? (
                                <span className="text-green-400 font-bold text-[10px] flex items-center bg-green-500/20 px-1 py-0.5 rounded-sm border border-green-500/40">
                                  <ArrowUp size={10} strokeWidth={3} aria-hidden="true" /> {posChange}
                                </span>
                              ) : posChange < 0 ? (
                                <span className="text-red-400 font-bold text-[10px] flex items-center bg-red-500/20 px-1 py-0.5 rounded-sm border border-red-500/40">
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
                              className="w-9 h-9 shrink-0 ring-1 ring-white/15"
                            />

                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm sm:text-base font-black uppercase italic text-white flex items-center gap-2 min-w-0">
                                <span className="truncate pr-1.5">{d.name}</span>
                                {teamLogo && <img src={teamLogo} alt={d.team} width={16} height={16} className={`h-3.5 w-auto object-contain opacity-90 shrink-0 ${getTeamLogoToneClass(d.team)}`} />}
                              </h3>
                              <div className="flex items-center gap-2 text-[11px] font-bold text-neutral-400">
                                <span className="truncate">{d.team}</span>
                                {d.wins ? <span className="text-yellow-400">· {d.wins}W</span> : null}
                                {d.podiums ? <span className="text-neutral-400">· {d.podiums}P</span> : null}
                              </div>
                            </div>

                            <div className="text-right flex items-center gap-2.5 shrink-0">
                              {ptsGained > 0 && (
                                <span className="inline-block bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-sm text-xs font-mono font-black">
                                  +{ptsGained}
                                </span>
                              )}
                              <div className="min-w-16 text-right">
                                <span className="text-2xl font-black font-mono italic tracking-tighter text-white telemetry-readout pr-0.5">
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
                    <motion.div layout className="flex flex-col gap-2.5">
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
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ layout: { type: 'spring', stiffness: 420, damping: 38 }, duration: 0.25 }}
                            className={`group relative bg-neutral-950/85 border ${
                              ptsGained > 0 ? 'border-red-500/40 bg-red-950/30' : 'border-white/10 hover:border-white/20'
                            } rounded-xl p-3 flex items-center gap-3.5 transition-colors overflow-hidden`}
                          >
                            <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: teamColor }} />

                            <div className="flex items-center gap-2 w-14 ml-2 shrink-0">
                              <span className="text-xl font-black font-mono italic text-white telemetry-readout pr-0.5">{team.position}</span>
                              {posChange > 0 ? (
                                <span className="text-green-400 font-bold text-[10px] flex items-center bg-green-500/20 px-1 py-0.5 rounded-sm border border-green-500/40">
                                  <ArrowUp size={10} strokeWidth={3} aria-hidden="true" /> {posChange}
                                </span>
                              ) : posChange < 0 ? (
                                <span className="text-red-400 font-bold text-[10px] flex items-center bg-red-500/20 px-1 py-0.5 rounded-sm border border-red-500/40">
                                  <ArrowDown size={10} strokeWidth={3} aria-hidden="true" /> {Math.abs(posChange)}
                                </span>
                              ) : (
                                <span className="text-neutral-500 font-bold text-[10px]"><Minus size={10} strokeWidth={3} aria-hidden="true" /></span>
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm sm:text-base font-black uppercase italic text-white flex items-center gap-2 min-w-0">
                                <span className="truncate pr-1.5">{team.name}</span>
                                {logo && <img src={logo} alt={team.name} width={18} height={18} className={`h-4 w-auto object-contain opacity-90 shrink-0 ${getTeamLogoToneClass(team.name)}`} />}
                              </h3>
                              <div className="flex items-center gap-2 text-[11px] font-bold text-neutral-400">
                                <span className="truncate">{team.driverLastNames.join(' / ')}</span>
                                {team.wins > 0 ? <span className="text-yellow-400 shrink-0">· {team.wins}W</span> : null}
                                {team.podiums > 0 ? <span className="text-neutral-400 shrink-0">· {team.podiums}P</span> : null}
                              </div>
                            </div>

                            <TeamCarImage
                              teamName={team.name}
                              className="hidden sm:block w-20 shrink-0"
                              imgClassName="h-6 w-full object-contain"
                            />

                            <div className="text-right flex items-center gap-2.5 shrink-0">
                              {ptsGained > 0 && (
                                <span className="inline-block bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-sm text-xs font-mono font-black">
                                  +{formatPoints(ptsGained)}
                                </span>
                              )}
                              <div className="min-w-16 text-right">
                                <span className="text-2xl font-black font-mono italic tracking-tighter text-white telemetry-readout pr-0.5">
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
          <div className="lg:col-span-12 2xl:col-span-4 space-y-6">
            <section className="pit-panel rounded-2xl p-5 sm:p-6 relative overflow-hidden">
              <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
              <h2 className="text-xl font-black mb-4 flex items-center gap-2 uppercase tracking-tight italic border-b border-white/10 pb-3.5 text-white">
                <Crown className="text-yellow-400" size={20} aria-hidden="true" />
                Title Fight
              </h2>

              {maxPointsInfo ? (
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between bg-neutral-950/85 border border-white/10 rounded-xl px-4 py-3">
                    <div>
                      <span className="block text-[10px] font-mono text-neutral-400 font-black uppercase tracking-widest">Max Possible Points</span>
                      <span className="text-2xl font-black font-mono italic text-white telemetry-readout">+{maxPointsInfo.available}</span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] font-mono text-neutral-400 font-black uppercase tracking-widest">{remainingRaces.length} rounds left</span>
                      <span className="text-xs font-bold text-neutral-300">
                        {maxPointsInfo.sprintRounds > 0
                          ? `incl. ${maxPointsInfo.sprintRounds} Sprint${maxPointsInfo.sprintRounds > 1 ? 's' : ''} (+8 each)`
                          : 'no Sprint sessions left'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs font-bold text-neutral-300 leading-relaxed">
                    {maxPointsInfo.clinched ? (
                      <>{maxPointsInfo.leaderName} has clinched the title: even a maximum-score rival cannot catch {maxPointsInfo.leaderPoints} PTS.</>
                    ) : (
                      <>Title fight mathematically open: <span className="text-white">{maxPointsInfo.inContention} drivers</span> can still win. Leader <span className="text-white">{maxPointsInfo.leaderName}</span> is +{maxPointsInfo.gapToSecond} ahead with {maxPointsInfo.available} pts on the table.</>
                    )}
                  </p>

                  <div className="space-y-2">
                    {maxPointsInfo.contenders.map((c, i) => {
                      const progress = maxPointsInfo.leaderPoints > 0 ? (c.maxPossible / maxPointsInfo.leaderPoints) * 100 : 0;
                      return (
                        <div key={c.id} className="flex items-center gap-3 bg-neutral-950/80 border border-white/10 rounded-lg px-3 py-2">
                          <span className="w-4 text-center text-xs font-mono font-black text-neutral-400">{i + 1}</span>
                          <span className="w-1 h-6 rounded-full" style={{ backgroundColor: getDriverColor(c.name, c.team) }} />
                          <div className="flex-1 min-w-0">
                            <span className="block text-xs font-black uppercase italic truncate pr-1 text-white">{c.name}</span>
                            <div className="mt-1 h-1 bg-neutral-800 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-500 ease-out"
                                style={{
                                  width: `${Math.min(progress, 100)}%`,
                                  backgroundColor: c.eliminated ? '#525252' : getDriverColor(c.name, c.team),
                                }}
                              />
                            </div>
                          </div>
                          <div className="text-right">
                            <AnimatedNumber value={c.points} className="block text-xs font-black font-mono text-white telemetry-readout" />
                            <span className="block text-[10px] font-mono font-bold text-neutral-400 uppercase">max {c.maxPossible}</span>
                          </div>
                          <span
                            title={c.eliminated ? 'Eliminated from title contention' : 'Still mathematically in title contention'}
                            className={`text-[10px] font-mono font-black uppercase tracking-widest px-2 py-0.5 rounded-sm border ${
                              c.eliminated
                                ? 'text-neutral-400 border-neutral-700 bg-neutral-900'
                                : 'text-green-400 border-green-500/40 bg-green-500/10'
                            }`}
                          >
                            {c.eliminated ? 'OUT' : 'IN'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-neutral-400 text-xs font-bold tracking-normal relative z-10">Waiting for standings &amp; calendar...</p>
              )}
            </section>

            {remainingRaces.length > 0 && (
              <section className="pit-panel rounded-2xl p-5 relative overflow-hidden">
                <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-mono font-black uppercase tracking-widest text-neutral-200">
                    <CalendarDays size={14} className="text-red-500" aria-hidden="true" /> Run-in
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                    {remainingRaces.length} rounds left
                  </span>
                </div>
                <ol className="flex flex-col gap-1.5 max-h-[320px] overflow-y-auto pr-1">
                  {remainingRaces.map((r) => {
                    const isSelectedRound = Number(r.round) === selectedRound;
                    return (
                      <li
                        key={`runin-${r.round}`}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                          isSelectedRound
                            ? 'border-red-500/40 bg-red-500/10'
                            : 'border-white/10 bg-neutral-950/60'
                        }`}
                      >
                        <span className={`w-7 shrink-0 font-mono text-[10px] font-black ${isSelectedRound ? 'text-red-400' : 'text-neutral-400'}`}>
                          R{r.round}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-neutral-200">
                          {r.name}
                        </span>
                        {r.is_sprint && (
                          <span className="shrink-0 rounded-xs border border-orange-500/40 bg-orange-500/10 px-1.5 py-0.5 text-[9px] font-mono font-black uppercase tracking-wider text-orange-300">
                            Sprint
                          </span>
                        )}
                        <span className="shrink-0 font-mono text-[10px] font-bold text-neutral-400">
                          {formatRaceDay(r.date, { month: 'short', day: 'numeric' })}
                        </span>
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
