import { DriverProfile, Race, TeamProfile } from '../types/f1';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import type { KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { getTeamColor, getDriverColor, teamLogos } from '../data/teamData';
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
      .sort((a, b) => (b.points || 0) - (a.points || 0))
      .map((d, i) => ({ ...d, position: i + 1 }));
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
      .filter((r) => String(r.status ?? '').toLowerCase() !== 'finished')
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
  useEffect(() => {
    if (standings.length === 0 || seededRef.current) return;
    seededRef.current = true;
    setOriginalDrivers(standings);
    setDrivers(JSON.parse(JSON.stringify(standings)));
  }, [standings]);

  const runSimulation = useCallback(() => {
    const simulated: DriverProfile[] = JSON.parse(JSON.stringify(originalDrivers));

    if (p1) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p1);
      if (d) {
        d.points = (d.points || 0) + 25;
        d.wins = (d.wins || 0) + 1;
        d.podiums = (d.podiums || 0) + 1;
      }
    }
    if (p2) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p2);
      if (d) {
        d.points = (d.points || 0) + 18;
        d.podiums = (d.podiums || 0) + 1;
      }
    }
    if (p3) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === p3);
      if (d) {
        d.points = (d.points || 0) + 15;
        d.podiums = (d.podiums || 0) + 1;
      }
    }
    if (sprintWinner && isSprintWeekend) {
      const d = simulated.find((x: DriverProfile) => driverKey(x) === sprintWinner);
      if (d) {
        d.points = (d.points || 0) + 8;
      }
    }

    simulated.sort((a: DriverProfile, b: DriverProfile) => (b.points || 0) - (a.points || 0));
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

    // FIA 2025/2026 regulations: 25 pts per Grand Prix win + 8 pts per Sprint win.
    const maxPerRound = (r: Race) => 25 + (r.is_sprint ? 8 : 0);
    const sprintRounds = remainingRaces.filter((r) => r.is_sprint).length;
    const available = remainingRaces.reduce((sum, r) => sum + maxPerRound(r), 0);

    const leader = originalDrivers[0];
    const leaderPoints = leader.points || 0;
    const bestRivalPoints = originalDrivers
      .slice(1)
      .reduce((max, d) => Math.max(max, d.points || 0), 0);

    const clinched =
      originalDrivers.length > 1 && leaderPoints > bestRivalPoints + available;

    const contenders = originalDrivers.slice(0, 6).map((d) => ({
      id: driverKey(d),
      name: d.name || d.id || '',
      team: d.team,
      points: d.points || 0,
      maxPossible: (d.points || 0) + available,
      eliminated: (d.points || 0) + available < leaderPoints,
    }));

    const inContention = originalDrivers.filter(
      (d) => (d.points || 0) + available >= leaderPoints,
    ).length;

    return {
      available,
      sprintRounds,
      clinched,
      contenders,
      inContention,
      leaderName: leader.name || leader.id || '',
      leaderPoints,
      gapToSecond: leaderPoints - bestRivalPoints,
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

  const originalConstructors = useMemo(() => {
    const teams: Record<string, TeamProfile> = {};
    originalDrivers.forEach((d: DriverProfile) => {
      if (!teams[d.team]) teams[d.team] = { id: d.team, name: d.team, points: 0, drivers: [] };
      teams[d.team].points = (teams[d.team].points || 0) + (d.points || 0);
      teams[d.team].drivers?.push(d.name?.split(' ').pop() as unknown as DriverProfile);
    });
    const sorted = Object.values(teams).sort((a: TeamProfile, b: TeamProfile) => (b.points || 0) - (a.points || 0));
    sorted.forEach((t: TeamProfile, i: number) => {
      t.position = i + 1;
    });
    return sorted;
  }, [originalDrivers]);

  const simulatedConstructors = useMemo(() => {
    const teams: Record<string, TeamProfile> = {};
    drivers.forEach((d: DriverProfile) => {
      if (!teams[d.team]) teams[d.team] = { id: d.team, name: d.team, points: 0, drivers: [] };
      teams[d.team].points = (teams[d.team].points || 0) + (d.points || 0);
      teams[d.team].drivers?.push(d.name?.split(' ').pop() as unknown as DriverProfile);
    });
    const sorted = Object.values(teams).sort((a: TeamProfile, b: TeamProfile) => (b.points || 0) - (a.points || 0));
    sorted.forEach((t: TeamProfile, i: number) => {
      t.position = i + 1;
    });
    return sorted;
  }, [drivers]);

  const projectedPodium = drivers.slice(0, 3);
  const biggestSwing = useMemo(() => {
    let best: { name: string; team: string; delta: number } | null = null;
    drivers.forEach((d) => {
      const original = originalDrivers.find((o) => driverKey(o) === driverKey(d));
      const delta = (d.points || 0) - (original?.points || 0);
      if (delta <= 0) return;
      if (!best || delta > best.delta) {
        best = { name: d.name || d.id || '', team: d.team, delta };
      }
    });
    return best as { name: string; team: string; delta: number } | null;
  }, [drivers, originalDrivers]);

  const titleGap = useMemo(() => {
    if (drivers.length < 2) return null;
    return (drivers[0].points || 0) - (drivers[1].points || 0);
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
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-8 md:py-12 relative z-10">
        <header className="mb-10">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight flex items-center gap-4 italic text-chalk">
            <Calculator className="text-red-500 shrink-0" size={44} aria-hidden="true" />
            <span>Championship Simulator</span>
          </h1>
          <p className="text-neutral-300 mt-4 text-base md:text-lg font-medium max-w-3xl leading-relaxed">
            Test what-if scenarios on the remaining rounds{remainingRaces.length > 0 && <> (R{remainingRaces[0].round}-R{remainingRaces[remainingRaces.length - 1].round})</>}. Pick a Grand Prix, set the podium and Sprint winner, and watch the championship standings recalculate in real time.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-8">
            <section className="bg-neutral-900/60 backdrop-blur-xl border border-white/10 rounded-lg p-6 md:p-8 relative overflow-hidden">
              <h2 className="text-2xl font-black mb-6 flex items-center gap-2 uppercase tracking-tight italic border-b border-white/10 pb-4 text-white">
                <FlaskConical className="text-red-500" size={24} aria-hidden="true" />
                Strategy Command
              </h2>

              <div className="space-y-4 relative z-10">
                <div className="flex flex-wrap gap-2">
                  <span className="w-full text-[11px] uppercase font-black text-neutral-400 tracking-widest mb-1">Quick Scenarios</span>
                  <button
                    type="button"
                    onClick={applyStandingOrder}
                    disabled={originalDrivers.length < 3}
                    className="min-h-9 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/30 text-yellow-300 rounded-full transition-ui disabled:opacity-40"
                  >
                    Current Order
                  </button>
                  <button
                    type="button"
                    onClick={applyChaos}
                    disabled={originalDrivers.length < 3}
                    className="min-h-9 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 rounded-full transition-ui disabled:opacity-40"
                  >
                    Podium Chaos
                  </button>
                  <button
                    type="button"
                    onClick={clearPodium}
                    disabled={!p1 && !p2 && !p3}
                    className="min-h-9 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider bg-neutral-800/60 hover:bg-neutral-700/60 border border-white/10 text-neutral-300 rounded-full transition-ui disabled:opacity-40"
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
                  <label htmlFor="sim-grand-prix" className="block text-[11px] uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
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
                    className="w-full bg-neutral-950/90 border border-white/10 hover:border-red-500/50 rounded-md p-3.5 text-white font-bold focus:outline-hidden focus:border-red-400 focus:ring-4 focus:ring-red-400/20 transition-ui shadow-inner appearance-none disabled:opacity-50"
                  >
                    {remainingRaces.length === 0 && <option value="">{loading ? 'Loading calendar...' : 'No remaining rounds'}</option>}
                    {remainingRaces.map((r) => (
                      <option key={`race-${r.round}`} value={Number(r.round)}>
                        R{r.round} - {r.name}{r.is_sprint ? ' · SPRINT' : ''}
                      </option>
                    ))}
                  </select>
                  {selectedRace && (
                    <p className="mt-1.5 text-[11px] text-neutral-400 font-bold uppercase tracking-widest">
                      {selectedRace.location || selectedRace.country || ''}{selectedRace.date ? ` · ${selectedRace.date}` : ''}
                    </p>
                  )}
                </div>

                <div className="relative group">
                  <label htmlFor="sim-p1-winner" className="block text-[11px] uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Trophy size={12} className="text-yellow-400" aria-hidden="true" /> P1 Winner</span>
                    <span className="text-yellow-400">+25 PTS</span>
                  </label>
                  <select
                    id="sim-p1-winner"
                    aria-label="P1 Winner"
                    value={p1}
                    onChange={(e) => setP1(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-yellow-500/50 rounded-md p-3.5 text-white font-bold focus:outline-hidden focus:border-yellow-400 focus:ring-4 focus:ring-yellow-400/20 transition-ui shadow-inner appearance-none"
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
                  <label htmlFor="sim-p2-runnerup" className="block text-[11px] uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Crosshair size={12} className="text-slate-300" aria-hidden="true" /> P2 Runner-up</span>
                    <span className="text-slate-300">+18 PTS</span>
                  </label>
                  <select
                    id="sim-p2-runnerup"
                    aria-label="P2 Runner-up"
                    value={p2}
                    onChange={(e) => setP2(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-slate-300/50 rounded-md p-3.5 text-white font-bold focus:outline-hidden focus:border-slate-300 focus:ring-4 focus:ring-slate-300/20 transition-ui shadow-inner appearance-none"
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
                  <label htmlFor="sim-p3-podium" className="block text-[11px] uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Activity size={12} className="text-amber-400" aria-hidden="true" /> P3 Podium</span>
                    <span className="text-amber-400">+15 PTS</span>
                  </label>
                  <select
                    id="sim-p3-podium"
                    aria-label="P3 Podium"
                    value={p3}
                    onChange={(e) => setP3(e.target.value)}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-amber-500/50 rounded-md p-3.5 text-white font-bold focus:outline-hidden focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 transition-ui shadow-inner appearance-none"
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
                  <label htmlFor="sim-sprint-winner" className="block text-[11px] uppercase font-black text-neutral-300 mb-1.5 tracking-widest flex justify-between">
                    <span className="flex items-center gap-1"><Timer size={12} className={isSprintWeekend ? 'text-cyan-400' : 'text-neutral-500'} aria-hidden="true" /> Sprint Winner</span>
                    {isSprintWeekend ? <span className="text-cyan-400">+8 PTS</span> : <span className="text-neutral-500">NO SPRINT</span>}
                  </label>
                  <select
                    id="sim-sprint-winner"
                    aria-label="Sprint Winner"
                    value={sprintWinner}
                    onChange={(e) => setSprintWinner(e.target.value)}
                    disabled={!isSprintWeekend}
                    className="relative w-full bg-neutral-950/90 border border-white/10 hover:border-cyan-500/50 rounded-md p-3.5 text-white font-bold focus:outline-hidden focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/20 transition-ui shadow-inner appearance-none disabled:opacity-50"
                  >
                    <option value="">-- Select Sprint Winner --</option>
                    {originalDrivers.map((d) => (
                      <option key={`sw-${driverKey(d)}`} value={driverKey(d)}>
                        {d.name} ({d.team})
                      </option>
                    ))}
                  </select>
                  {!isSprintWeekend && (
                    <p className="mt-1.5 text-[11px] text-neutral-400 font-bold uppercase tracking-widest">
                      This Grand Prix has no Sprint session: sprint points do not apply.
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between mb-3 text-[11px] font-black uppercase tracking-widest">
                    <span className="text-neutral-400">Scenario Impact</span>
                    <span className={hasPicks ? 'text-purple-300' : 'text-neutral-500'}>
                      {hasPicks ? <AnimatedNumber value={appliedPoints} prefix="+" suffix=" pts awarded" /> : 'No picks yet'}
                    </span>
                  </div>

                  {hasPicks && (
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {([
                        [p1, 25, 'P1'],
                        [p2, 18, 'P2'],
                        [p3, 15, 'P3'],
                        [sprintWinner && isSprintWeekend ? sprintWinner : '', 8, 'SPR'],
                      ] as [string, number, string][])
                        .filter(([id]) => Boolean(id))
                        .map(([id, pts, tag]) => {
                          const d = originalDrivers.find((x) => driverKey(x) === id);
                          return (
                            <span key={tag} className="inline-flex items-center gap-1.5 bg-purple-500/10 border border-purple-500/30 text-purple-300 rounded-full pl-1.5 pr-2.5 py-0.5 text-[11px] font-black">
                              <span className="bg-purple-500/30 rounded-full px-1.5 py-0.5 text-[10px]">{tag}</span>
                              <span className="truncate max-w-28 normal-case tracking-normal">{d?.name ?? '-'}</span>
                              <span className="text-purple-200">+{pts}</span>
                            </span>
                          );
                        })}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={runSimulation}
                      disabled={hasConflict || loading}
                      title="Recalculate the standings (or press Enter)"
                      className="flex-1 bg-linear-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-black py-4 rounded-md transition-ui flex items-center justify-center gap-2 uppercase tracking-wider text-sm border border-red-400/30 disabled:opacity-50"
                    >
                      <Calculator size={18} aria-hidden="true" /> Compute
                      <kbd className="hidden sm:inline text-[10px] font-black opacity-80 border border-white/25 rounded-sm px-1.5 py-0.5">ENTER</kbd>
                    </button>
                    <button
                      type="button"
                      onClick={reset}
                      disabled={!hasPicks && drivers.length === originalDrivers.length}
                      className="sm:w-1/3 bg-neutral-900/80 hover:bg-neutral-800 text-white font-bold py-4 rounded-md transition-ui flex items-center justify-center gap-2 uppercase tracking-wider text-sm border border-white/10 hover:border-white/30 disabled:opacity-40"
                    >
                      <RefreshCw size={16} aria-hidden="true" /> Reset
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-neutral-900/60 backdrop-blur-xl border border-white/10 rounded-lg p-6 md:p-8 relative overflow-hidden">
              <h2 className="text-2xl font-black mb-4 flex items-center gap-2 uppercase tracking-tight italic border-b border-white/10 pb-4 text-white">
                <Crown className="text-yellow-400" size={24} aria-hidden="true" />
                Title Fight
              </h2>

              {maxPointsInfo ? (
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between bg-neutral-950/80 border border-white/10 rounded-lg px-4 py-3">
                    <div>
                      <span className="block text-[11px] text-neutral-400 font-black uppercase tracking-widest">Max Possible Points</span>
                      <span className="text-3xl font-black italic text-white">+{maxPointsInfo.available}</span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[11px] text-neutral-400 font-black uppercase tracking-widest">{remainingRaces.length} rounds left</span>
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
                        <div key={c.id} className="flex items-center gap-3 bg-neutral-950/70 border border-white/5 rounded-md px-3 py-2.5">
                          <span className="w-5 text-center text-xs font-black text-neutral-400">{i + 1}</span>
                          <span className="w-1 h-6 rounded-full" style={{ backgroundColor: getDriverColor(c.name, c.team) }} />
                          <div className="flex-1 min-w-0">
                            <span className="block text-xs font-black uppercase italic truncate text-white">{c.name}</span>
                            <span className="block text-[11px] font-bold text-neutral-400 uppercase tracking-widest truncate">{c.team}</span>
                            <div className="mt-1.5 h-1 bg-neutral-800 rounded-full overflow-hidden">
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
                            <AnimatedNumber value={c.points} className="block text-sm font-black font-mono text-white" />
                            <span className="block text-[11px] font-bold text-neutral-400 uppercase tracking-widest">max {c.maxPossible}</span>
                          </div>
                          <span
                            title={c.eliminated ? 'Eliminated from title contention' : 'Still mathematically in title contention'}
                            className={`text-[11px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border ${c.eliminated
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
          </div>

          <div className="lg:col-span-8">
            <section className="bg-neutral-900/60 backdrop-blur-xl border border-white/10 rounded-lg p-6 md:p-8 flex flex-col h-full">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between border-b border-white/10 pb-6 mb-6 gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-black flex items-center gap-3 italic uppercase tracking-tight text-white">
                    <Activity className="text-red-500" size={28} aria-hidden="true" />
                    Predicted Standings
                  </h2>
                  {hasPicks ? (
                    <span className="bg-red-500/20 text-red-300 border border-red-500/50 px-3 py-1 rounded-full text-xs font-black tracking-normal flex items-center gap-2">
                      <span className="w-2 h-2 bg-red-400 rounded-full" aria-hidden="true" />
                      Simulated
                    </span>
                  ) : (
                    <span className="bg-neutral-800/80 border border-white/10 text-neutral-300 px-3 py-1 rounded-full text-xs font-black tracking-normal">
                      Current
                    </span>
                  )}
                  {selectedRace && (
                    <span className="bg-neutral-800/80 border border-white/10 text-neutral-300 px-3 py-1 rounded-full text-xs font-black tracking-normal">
                      R{selectedRace.round} {selectedRace.name}{selectedRace.is_sprint ? ' · SPRINT' : ''}
                    </span>
                  )}
                </div>

                <div role="tablist" aria-label="Standings view" className="flex bg-neutral-950 border border-neutral-800 rounded-lg p-1 w-full md:w-auto">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'drivers'}
                    onClick={() => setViewMode('drivers')}
                    className={`flex-1 md:flex-none min-h-9 px-4 py-1.5 text-xs font-bold rounded-md transition-ui flex items-center justify-center gap-2 ${viewMode === 'drivers' ? 'bg-neutral-800 text-white shadow-md' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                      }`}
                  >
                    <Flag size={14} aria-hidden="true" /> Drivers
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'constructors'}
                    onClick={() => setViewMode('constructors')}
                    className={`flex-1 md:flex-none min-h-9 px-4 py-1.5 text-xs font-bold rounded-md transition-ui flex items-center justify-center gap-2 ${viewMode === 'constructors' ? 'bg-neutral-800 text-white shadow-md' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
                      }`}
                  >
                    <Users size={14} aria-hidden="true" /> Constructors
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="space-y-3 motion-safe:animate-pulse flex-1">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="h-20 bg-neutral-800/50 rounded-lg w-full border border-white/5" />
                  ))}
                </div>
              ) : drivers.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                  <Activity size={48} className="text-neutral-600 mb-4" aria-hidden="true" />
                  <h3 className="text-xl font-black text-neutral-300 mb-2">No standings data yet</h3>
                  <p className="text-sm text-neutral-400 max-w-sm">Standings will appear here once championship results are available.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 flex-1" role="region" aria-live="polite" aria-label="Simulated championship standings">
                  {viewMode === 'drivers' && (
                    <motion.div layout className="flex flex-col gap-3">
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
                            className={`group relative bg-neutral-950/80 backdrop-blur-md border ${ptsGained > 0 ? 'border-red-500/40 bg-red-950/30' : 'border-white/5 hover:border-white/10'
                              } rounded-lg p-4 flex items-center gap-4 md:gap-6 transition-colors duration-300 overflow-hidden shadow-lg hover:bg-neutral-900/90`}
                          >
                            <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: teamColor }} />

                            <div className="flex flex-col items-center justify-center w-12 md:w-16 ml-2">
                              <span className="text-xl md:text-3xl font-black italic text-white">{d.position}</span>
                              <div className="flex items-center justify-center mt-0.5">
                                {posChange > 0 ? (
                                  <span className="text-green-400 font-bold text-xs flex items-center bg-green-500/20 px-1.5 py-0.5 rounded-sm border border-green-500/40">
                                    <ArrowUp size={12} strokeWidth={3} className="mr-0.5" aria-hidden="true" /> {posChange}
                                  </span>
                                ) : posChange < 0 ? (
                                  <span className="text-red-400 font-bold text-xs flex items-center bg-red-500/20 px-1.5 py-0.5 rounded-sm border border-red-500/40">
                                    <ArrowDown size={12} strokeWidth={3} className="mr-0.5" aria-hidden="true" /> {Math.abs(posChange)}
                                  </span>
                                ) : (
                                  <span className="text-neutral-400 font-bold text-xs"><Minus size={12} strokeWidth={3} aria-hidden="true" /></span>
                                )}
                              </div>
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                              <h3 className="text-lg md:text-2xl font-black uppercase italic truncate text-white group-hover:text-red-400 transition-colors flex items-center gap-2">
                                {d.name}
                                {teamLogo && <img src={teamLogo} alt={d.team} width={20} height={20} className="h-4 md:h-5 w-auto object-contain opacity-80" />}
                              </h3>
                              <div className="flex items-center gap-2 text-xs md:text-sm font-bold text-neutral-400 tracking-normal">
                                <span className="truncate">{d.team}</span>
                                {d.wins ? <span className="text-yellow-400">· {d.wins}W</span> : null}
                                {d.podiums ? <span className="text-neutral-400">· {d.podiums}P</span> : null}
                              </div>
                            </div>

                            <div className="text-right flex items-center gap-4">
                              <div className="w-16 md:w-20 text-right">
                                {ptsGained > 0 && (
                                  <span className="inline-block bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-sm text-xs md:text-sm font-black tracking-wider">
                                    +{ptsGained}
                                  </span>
                                )}
                              </div>
                              <div className="w-16 md:w-24">
                                <span className="text-3xl md:text-4xl font-black italic tracking-tighter text-white">
                                  <AnimatedNumber value={d.points || 0} />
                                </span>
                                <span className="block text-[11px] text-neutral-400 font-black tracking-widest uppercase -mt-1">PTS</span>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}

                  {viewMode === 'constructors' && (
                    <motion.div layout className="flex flex-col gap-3">
                      {simulatedConstructors.map((team: TeamProfile) => {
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
                            className={`group relative bg-neutral-950/80 backdrop-blur-md border ${ptsGained > 0 ? 'border-red-500/40 bg-red-950/30' : 'border-white/5 hover:border-white/10'
                              } rounded-lg p-4 flex items-center gap-4 md:gap-6 transition-colors duration-300 overflow-hidden shadow-lg hover:bg-neutral-900/90`}
                          >
                            <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: teamColor }} />

                            <div className="flex flex-col items-center justify-center w-12 md:w-16 ml-2">
                              <span className="text-xl md:text-3xl font-black italic text-white">{team.position}</span>
                              <div className="flex items-center justify-center mt-0.5">
                                {posChange > 0 ? (
                                  <span className="text-green-400 font-bold text-xs flex items-center bg-green-500/20 px-1.5 py-0.5 rounded-sm border border-green-500/40">
                                    <ArrowUp size={12} strokeWidth={3} className="mr-0.5" aria-hidden="true" /> {posChange}
                                  </span>
                                ) : posChange < 0 ? (
                                  <span className="text-red-400 font-bold text-xs flex items-center bg-red-500/20 px-1.5 py-0.5 rounded-sm border border-red-500/40">
                                    <ArrowDown size={12} strokeWidth={3} className="mr-0.5" aria-hidden="true" /> {Math.abs(posChange)}
                                  </span>
                                ) : (
                                  <span className="text-neutral-400 font-bold text-xs"><Minus size={12} strokeWidth={3} aria-hidden="true" /></span>
                                )}
                              </div>
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col justify-center">
                              <h3 className="text-lg md:text-2xl font-black uppercase italic truncate text-white group-hover:text-red-400 transition-colors flex items-center gap-3">
                                {team.name}
                                {logo && <img src={logo} alt={team.name} width={24} height={24} className="h-5 md:h-6 w-auto object-contain opacity-80" />}
                              </h3>
                              <span className="text-xs md:text-sm font-bold text-neutral-400 tracking-normal truncate">
                                {(team.drivers || []).join(' / ')}
                              </span>
                            </div>

                            <div className="text-right flex items-center gap-4">
                              <div className="w-16 md:w-20 text-right">
                                {ptsGained > 0 && (
                                  <span className="inline-block bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-sm text-xs md:text-sm font-black tracking-wider">
                                    +{ptsGained}
                                  </span>
                                )}
                              </div>
                              <div className="w-16 md:w-24">
                                <span className="text-3xl md:text-4xl font-black italic tracking-tighter text-white">
                                  <AnimatedNumber value={team.points || 0} />
                                </span>
                                <span className="block text-[11px] text-neutral-400 font-black tracking-widest uppercase -mt-1">PTS</span>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}

                  <div className="mt-3 pt-5 border-t border-white/10">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <span className="text-[11px] font-black uppercase tracking-widest text-neutral-400">
                        Projected Podium
                      </span>
                      <span className={`text-[11px] font-black uppercase tracking-widest ${hasPicks ? 'text-red-400' : 'text-neutral-500'}`}>
                        {hasPicks ? 'What-if applied' : 'Current order'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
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
                            className={`relative overflow-hidden rounded-lg border ${podiumTone} p-3`}
                          >
                            <span className="absolute right-2 top-2 text-[10px] font-black uppercase tracking-widest text-neutral-400">
                              P{i + 1}
                            </span>
                            <span className="block h-1 w-8 rounded-full" style={{ backgroundColor: getDriverColor(d.name, d.team) }} />
                            <div className="mt-2 truncate text-xs md:text-sm font-black uppercase italic text-white">
                              {d.name}
                            </div>
                            <div className="truncate text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                              {d.team}
                            </div>
                            <div className="mt-2 flex items-baseline gap-1">
                              <AnimatedNumber value={d.points || 0} className="text-xl md:text-2xl font-black italic tracking-tighter text-white" />
                              <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">pts</span>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>

                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-md border border-white/5 bg-neutral-950/60 px-3 py-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Title gap</span>
                        <span className="text-sm font-black text-white">
                          <AnimatedNumber value={titleGap ?? 0} suffix=" PTS" />
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-md border border-white/5 bg-neutral-950/60 px-3 py-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Biggest swing</span>
                        {biggestSwing ? (
                          <span className="truncate text-sm font-black text-emerald-400">
                            {biggestSwing.name.split(' ').pop()} +{biggestSwing.delta}
                          </span>
                        ) : (
                          <span className="text-sm font-black text-neutral-500">-</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {remainingRaces.length > 0 && (
                    <div className="mt-3 flex flex-1 flex-col rounded-lg border border-white/5 bg-neutral-950/40 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-neutral-400">
                          <CalendarDays size={12} className="text-red-500/80" aria-hidden="true" /> Run-in
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-400">
                          {remainingRaces.length} rounds left
                        </span>
                      </div>
                      <ol className="flex flex-1 flex-col justify-between gap-1">
                        {remainingRaces.map((r) => {
                          const isSelectedRound = Number(r.round) === selectedRound;
                          return (
                            <li
                              key={`runin-${r.round}`}
                              className={`flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors duration-300 ${isSelectedRound
                                ? 'border-red-500/40 bg-red-500/10'
                                : 'border-white/5 bg-neutral-950/40'
                                }`}
                            >
                              <span className={`w-7 shrink-0 font-mono text-[10px] font-black ${isSelectedRound ? 'text-red-400' : 'text-neutral-400'}`}>
                                R{r.round}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-neutral-200">
                                {r.name}
                              </span>
                              {r.is_sprint && (
                                <span className="shrink-0 rounded-xs border border-orange-500/40 bg-orange-500/10 px-1 py-0.5 text-[9px] font-black uppercase tracking-wider text-orange-300">
                                  Sprint
                                </span>
                              )}
                              <span className="shrink-0 font-mono text-[10px] font-bold text-neutral-400">
                                {r.date
                                  ? new Date(`${r.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                                  : '-'}
                              </span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  <div className="mt-auto pt-4 text-center border-t border-white/5">
                    <p className="text-neutral-400 text-xs font-bold tracking-normal pt-2">
                      Showing top 10 simulated {viewMode} standings
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SimulatorPage;
