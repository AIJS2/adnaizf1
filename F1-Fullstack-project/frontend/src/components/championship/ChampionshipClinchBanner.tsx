import React, { useState } from 'react';
import {
  Crown,
  Trophy,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Award,
  Flame,
  Lock,
  Gauge,
} from 'lucide-react';
import {
  evaluateChampionship,
  ChampionshipRace,
  ChampionshipEntry,
  ChampionshipCalculation,
} from '../../utils/championshipMath';
import { formatPoints, roundPoints } from '../../utils/data';
import { teamLogos, getDriverColor, getTeamColor, getTeamLogoToneClass } from '../../data/teamData';

interface ChampionshipClinchBannerProps {
  drivers: ChampionshipEntry[];
  teams: ChampionshipEntry[];
  races?: ChampionshipRace[];
  totalRaces?: number;
  currentYear?: number;
  /** Focus banner on active championship view to avoid duplicating both titles on tabbed pages. */
  activeFocus?: 'both' | 'wdc' | 'wcc';
  /** Compact Pit Wall strip layout (omits full coronation cards when podium cards sit directly below). */
  compact?: boolean;
}

interface TitleCardProps {
  type: 'wdc' | 'wcc';
  calc: ChampionshipCalculation;
  currentYear: number;
}

const TitleCoronationCard: React.FC<TitleCardProps> = ({ type, calc, currentYear }) => {
  const isWdc = type === 'wdc';
  const isClinched = calc.isClinched;
  const leader = calc.leader;
  const runnerUp = calc.runnerUp;

  if (!leader) return null;

  const teamName = isWdc ? (leader.team || '') : leader.name;
  const accentColor = isWdc
    ? getDriverColor(leader.name, leader.team)
    : getTeamColor(leader.name);
  const logo = teamLogos[teamName] || teamLogos[leader.name];
  const logoToneClass = getTeamLogoToneClass(teamName || leader.name);

  const leaderPts = roundPoints(leader.points);
  const runnerUpPts = runnerUp ? roundPoints(runnerUp.points) : 0;
  const runnerUpMaxPts = roundPoints(runnerUpPts + calc.maxRemainingPoints);
  const clinchMargin = roundPoints(leaderPts - runnerUpMaxPts);

  const scaleMax = Math.max(leaderPts, runnerUpMaxPts, 1);
  const leaderBarPct = Math.min(100, Math.max(12, (leaderPts / scaleMax) * 100));
  const runnerUpCurrentPct = Math.min(100, Math.max(6, (runnerUpPts / scaleMax) * 100));
  const runnerUpPotentialPct = Math.min(
    100 - runnerUpCurrentPct,
    Math.max(0, (calc.maxRemainingPoints / scaleMax) * 100),
  );

  const contenderCount = calc.entries.filter((e) => e.canWinTitle).length;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border transition-colors ${
        isClinched
          ? 'border-amber-500/40 bg-neutral-950/90 hover:border-amber-400/60'
          : 'border-white/10 bg-neutral-950/90 hover:border-white/20'
      } p-4 sm:p-5 flex flex-col justify-between`}
    >
      <div
        className="absolute top-0 left-0 right-0 h-0.5"
        style={{ backgroundColor: isClinched ? '#F59E0B' : accentColor }}
        aria-hidden="true"
      />

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          {isClinched ? (
            <div className="inline-flex items-center gap-1.5 rounded-sm border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-widest text-amber-300">
              {isWdc ? <Award size={11} className="text-amber-400" aria-hidden="true" /> : <CheckCircle2 size={11} className="text-amber-400" aria-hidden="true" />}
              <span>{isWdc ? 'World Champion Clinched' : "Constructors' Title Clinched"}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-sm border border-white/15 bg-neutral-900 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-widest text-neutral-300">
              {isWdc ? <Crown size={11} className="text-amber-400" aria-hidden="true" /> : <Trophy size={11} className="text-amber-400" aria-hidden="true" />}
              <span>{isWdc ? 'WDC Leader (Contested)' : 'WCC Leader (Contested)'}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {leader.wins !== undefined && Number(leader.wins) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300 telemetry-readout">
                <Flame size={10} className="text-amber-400" aria-hidden="true" />
                {leader.wins} {Number(leader.wins) === 1 ? 'WIN' : 'WINS'}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                isClinched
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/10 bg-neutral-900 text-neutral-400'
              }`}
            >
              <Lock size={9} aria-hidden="true" />
              {isClinched ? 'SEALED' : `${contenderCount} IN HUNT`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3.5 mb-4">
          <div
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
              isClinched
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                : 'border-white/10 bg-neutral-900 text-neutral-300'
            }`}
          >
            {isWdc ? <Crown size={22} aria-hidden="true" /> : <Trophy size={22} aria-hidden="true" />}
            {isClinched && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] font-mono font-black text-neutral-950">
                1
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-neutral-400 block">
              {currentYear} {isWdc ? "FIA World Drivers' Title" : "FIA World Constructors' Title"}
            </span>
            <div className="font-black italic uppercase tracking-tight text-white text-xl sm:text-2xl leading-tight mt-0.5">
              {leader.name}
            </div>
            <div className="flex items-center gap-2 mt-1">
              {logo && (
                <img
                  src={logo}
                  alt={teamName}
                  className={`h-3.5 w-auto object-contain shrink-0 ${logoToneClass}`}
                />
              )}
              <span
                className="text-xs font-bold uppercase tracking-wider truncate"
                style={{ color: accentColor }}
              >
                {isWdc
                  ? leader.team
                    ? `Team · ${leader.team}`
                    : 'Formula 1 Team'
                  : 'Constructor · Official Entry'}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3.5">
          <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-2.5">
            <span className="block font-mono text-[9px] font-bold uppercase tracking-wider text-neutral-400">
              Total Points
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-amber-300 leading-none telemetry-readout">
              {formatPoints(leaderPts)} <span className="text-[10px] font-bold text-neutral-400">PTS</span>
            </div>
            <span className="mt-1 block font-mono text-[9px] text-neutral-400 truncate">
              P1 Standing
            </span>
          </div>

          <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-2.5">
            <span className="block font-mono text-[9px] font-bold uppercase tracking-wider text-neutral-400">
              Lead Over P2
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-emerald-400 leading-none telemetry-readout">
              +{formatPoints(calc.gap)} <span className="text-[10px] font-bold text-neutral-400">pts</span>
            </div>
            <span className="mt-1 block font-mono text-[9px] text-neutral-400 truncate">
              {runnerUp ? `vs ${runnerUp.name}` : 'Uncontested'}
            </span>
          </div>

          <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-2.5">
            <span className="block font-mono text-[9px] font-bold uppercase tracking-wider text-neutral-400">
              {isClinched ? 'P2 Max Ceiling' : 'Magic Number'}
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-white leading-none telemetry-readout">
              {formatPoints(isClinched ? runnerUpMaxPts : calc.magicNumber)}{' '}
              <span className="text-[10px] font-bold text-neutral-400">PTS</span>
            </div>
            <span className="mt-1 block font-mono text-[9px] text-amber-300 truncate telemetry-readout">
              {isClinched
                ? `+${formatPoints(clinchMargin)} pts buffer`
                : `Max left: ${formatPoints(calc.maxRemainingPoints)} pts`}
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-2.5 space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between font-mono text-[10px] telemetry-readout">
            <span className="font-bold text-amber-300 truncate">P1 · {leader.name}</span>
            <span className="font-black text-white">{formatPoints(leaderPts)} PTS</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-neutral-950 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${leaderBarPct}%`, backgroundColor: accentColor }}
            />
          </div>
        </div>

        {runnerUp && (
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-[10px] telemetry-readout">
              <span className="font-medium text-neutral-400 truncate">
                P2 · {runnerUp.name} ({formatPoints(runnerUpPts)} + {formatPoints(calc.maxRemainingPoints)} max)
              </span>
              <span className="font-bold text-neutral-300">
                {formatPoints(runnerUpMaxPts)} PTS MAX
              </span>
            </div>
            <div className="flex h-1.5 w-full rounded-full bg-neutral-950 overflow-hidden">
              <div
                className="h-full bg-neutral-500 transition-all duration-500"
                style={{ width: `${runnerUpCurrentPct}%` }}
                title={`Current Points: ${formatPoints(runnerUpPts)} PTS`}
              />
              {runnerUpPotentialPct > 0 && (
                <div
                  className="h-full bg-amber-500/35 border-l border-neutral-950 transition-all duration-500"
                  style={{ width: `${runnerUpPotentialPct}%` }}
                  title={`Max Remaining Available: +${formatPoints(calc.maxRemainingPoints)} PTS`}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const ChampionshipClinchBanner: React.FC<ChampionshipClinchBannerProps> = ({
  drivers,
  teams,
  races = [],
  totalRaces,
  currentYear = 2026,
  activeFocus = 'both',
  compact = false,
}) => {
  const [showMathDetails, setShowMathDetails] = useState(false);

  const wdcCalc = evaluateChampionship(drivers, {
    races,
    totalRaces,
    isConstructor: false,
  });

  const wccCalc = evaluateChampionship(teams, {
    races,
    totalRaces,
    isConstructor: true,
  });

  const isWdcClinched = wdcCalc.isClinched;
  const isWccClinched = wccCalc.isClinched;

  const focusedCalc = activeFocus === 'wcc' ? wccCalc : wdcCalc;
  const focusedIsClinched = activeFocus === 'both' ? (isWdcClinched || isWccClinched) : focusedCalc.isClinched;

  // If neither is clinched and no meaningful late-season battle exists, skip banner
  if (!isWdcClinched && !isWccClinched && wdcCalc.remainingRaces > 10) {
    return null;
  }

  const seasonProgressPct =
    wdcCalc.totalRaces > 0
      ? Math.min(100, Math.round((wdcCalc.completedRaces / wdcCalc.totalRaces) * 100))
      : 0;

  const focusedLabel = activeFocus === 'wcc' ? 'WCC' : 'WDC';
  const focusedLeader = focusedCalc.leader;
  const focusedContenders = focusedCalc.entries.filter((e) => e.canWinTitle).length;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border pit-panel ${
        focusedIsClinched ? 'border-amber-500/35' : 'border-white/10'
      } ${compact ? 'p-4 sm:p-5' : 'p-4 sm:p-6'}`}
    >
      <div
        className={`absolute top-0 left-0 right-0 h-0.5 ${
          focusedIsClinched ? 'bg-amber-400' : 'bg-red-600'
        }`}
        aria-hidden="true"
      />

      {/* Top Telemetry Command Header */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10 ${
          !compact ? 'pb-5 mb-5 border-b border-white/10' : ''
        }`}
      >
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-mono font-black uppercase tracking-widest text-amber-300">
              <Crown size={13} className="text-amber-400" aria-hidden="true" />
              {currentYear} World Championship Title Status
            </span>

            {activeFocus === 'both' ? (
              (isWdcClinched || isWccClinched) && (
                <span className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider text-emerald-300">
                  <Award size={12} className="text-emerald-400" aria-hidden="true" />
                  {isWdcClinched && isWccClinched
                    ? 'Double Crown Mathematically Clinched'
                    : 'Title Mathematically Clinched'}
                </span>
              )
            ) : focusedIsClinched ? (
              <span className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider text-emerald-300">
                <CheckCircle2 size={12} className="text-emerald-400" aria-hidden="true" />
                {activeFocus === 'wcc' ? "Constructors' Title Clinched" : 'World Champion Clinched'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-sm border border-red-500/35 bg-red-600/10 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-wider text-red-300">
                <Lock size={11} aria-hidden="true" />
                {focusedContenders} {focusedLabel} Contenders Alive
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-neutral-300 telemetry-readout">
            {compact && focusedLeader && (
              <>
                <span className="font-bold text-white">
                  {activeFocus === 'wcc'
                    ? (focusedIsClinched ? "Constructors' Champion" : "Constructors' Leader")
                    : (focusedIsClinched ? 'World Champion' : 'Championship Leader')}:{' '}
                  <strong className="text-amber-300">{focusedLeader.name}</strong>
                  {' '}(+{formatPoints(focusedCalc.gap)} PTS
                  {focusedCalc.runnerUp ? ` over ${focusedCalc.runnerUp.name}` : ''})
                </span>
                <span className="hidden sm:inline text-neutral-600" aria-hidden="true">·</span>
              </>
            )}

            <span className="font-bold text-white">
              Round {wdcCalc.completedRaces} of {wdcCalc.totalRaces} · {wdcCalc.remainingRaces} Races Remaining
            </span>
            <span className="hidden sm:inline text-neutral-600" aria-hidden="true">·</span>
            <span className="text-neutral-400">
              Max Available:{' '}
              {activeFocus === 'wcc' ? (
                <strong className="text-amber-300">{formatPoints(wccCalc.maxRemainingPoints)} pts / team</strong>
              ) : activeFocus === 'wdc' ? (
                <strong className="text-amber-300">{formatPoints(wdcCalc.maxRemainingPoints)} pts / driver</strong>
              ) : (
                <>
                  <strong className="text-amber-300">{formatPoints(wdcCalc.maxRemainingPoints)} pts / driver</strong> ·{' '}
                  <strong className="text-amber-300">{formatPoints(wccCalc.maxRemainingPoints)} pts / team</strong>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Right: Season Completion Gauge & Mathematical Proof Toggle */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-neutral-900 px-3 py-2">
            <Gauge size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
            <div className="min-w-[100px]">
              <div className="flex items-center justify-between font-mono text-[10px] text-neutral-400 mb-1 telemetry-readout">
                <span>SEASON</span>
                <span className="font-black text-white">{seasonProgressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-neutral-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: `${seasonProgressPct}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMathDetails(!showMathDetails)}
            aria-expanded={showMathDetails}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-neutral-900 px-3.5 py-2.5 text-xs font-mono font-bold text-neutral-200 hover:border-amber-400/60 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/60 transition-colors cursor-pointer"
          >
            <ShieldCheck size={14} className="text-amber-400" aria-hidden="true" />
            <span>Mathematical Proof</span>
            {showMathDetails ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Full Coronation Cards (rendered when compact is false) */}
      {!compact && (
        <div className={`grid grid-cols-1 ${activeFocus === 'both' ? 'lg:grid-cols-2' : ''} gap-4 relative z-10`}>
          {(activeFocus === 'both' || activeFocus === 'wdc') && (
            <TitleCoronationCard type="wdc" calc={wdcCalc} currentYear={currentYear} />
          )}
          {(activeFocus === 'both' || activeFocus === 'wcc') && (
            <TitleCoronationCard type="wcc" calc={wccCalc} currentYear={currentYear} />
          )}
        </div>
      )}

      {/* Accordion: Mathematical Proof Details */}
      {showMathDetails && (
        <div className="mt-4 pt-4 border-t border-white/10 font-mono text-xs relative z-10">
          <div className="rounded-xl border border-white/10 bg-neutral-950 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-300 font-black uppercase text-xs tracking-wider">
                <AlertCircle size={15} aria-hidden="true" /> Official Clinching Formula
              </div>
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">
                FIA {currentYear} Sporting Regulations · 25 GP / 8 Sprint
              </span>
            </div>

            <p className="text-neutral-300 text-xs leading-relaxed font-sans">
              A championship title is mathematically clinched when the leader&apos;s points advantage over P2 exceeds the maximum points available across all remaining events (or equals it with an unbeatable Grand Prix wins countback).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 telemetry-readout">
              <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-3">
                <span className="text-[10px] text-neutral-400 uppercase block">Remaining Events</span>
                <span className="text-sm font-black text-white mt-0.5 block">
                  {wdcCalc.remainingRaces} Grand Prix
                  {wdcCalc.remainingSprints > 0 ? ` + ${wdcCalc.remainingSprints} Sprint` : ''}
                </span>
                <span className="text-[10px] text-neutral-400 mt-0.5 block">
                  Completed: {wdcCalc.completedRaces} / {wdcCalc.totalRaces} rounds
                </span>
              </div>

              <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-3">
                <span className="text-[10px] text-neutral-400 uppercase block">Max Driver Points</span>
                <span className="text-sm font-black text-amber-300 mt-0.5 block">
                  {formatPoints(wdcCalc.maxRemainingPoints)} PTS
                </span>
                <span className="text-[10px] text-neutral-400 mt-0.5 block">
                  {wdcCalc.remainingRaces} x 25 pts{wdcCalc.remainingSprints > 0 ? ` + ${wdcCalc.remainingSprints} x 8 pts` : ''}
                </span>
              </div>

              <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-3">
                <span className="text-[10px] text-neutral-400 uppercase block">Max Constructor Points</span>
                <span className="text-sm font-black text-amber-300 mt-0.5 block">
                  {formatPoints(wccCalc.maxRemainingPoints)} PTS
                </span>
                <span className="text-[10px] text-neutral-400 mt-0.5 block">
                  {wccCalc.remainingRaces} x 43 pts{wccCalc.remainingSprints > 0 ? ` + ${wccCalc.remainingSprints} x 15 pts` : ''}
                </span>
              </div>

              <div className="rounded-lg border border-white/10 bg-neutral-900/70 p-3">
                <span className="text-[10px] text-neutral-400 uppercase block">Title Gap Verification</span>
                <span className="text-sm font-black text-emerald-400 mt-0.5 block">
                  +{formatPoints(wdcCalc.gap)} WDC / +{formatPoints(wccCalc.gap)} WCC
                </span>
                <span className="text-[10px] text-neutral-400 mt-0.5 block">
                  P1 Lead vs Max Remaining
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-neutral-900 border border-white/10 text-neutral-300 text-[11px] leading-relaxed">
              {isWdcClinched || isWccClinched
                ? `Because the points margin (+${formatPoints(wdcCalc.gap)} pts WDC / +${formatPoints(wccCalc.gap)} pts WCC) exceeds the maximum remaining points (${formatPoints(wdcCalc.maxRemainingPoints)} pts WDC / ${formatPoints(wccCalc.maxRemainingPoints)} pts WCC), no challenger can overtake P1.`
                : `Magic number to clinch: ${formatPoints(wdcCalc.magicNumber)} pts for WDC and ${formatPoints(wccCalc.magicNumber)} pts for WCC.`}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChampionshipClinchBanner;
