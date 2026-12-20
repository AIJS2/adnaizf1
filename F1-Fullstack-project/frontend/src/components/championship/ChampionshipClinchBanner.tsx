import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Crown,
  Trophy,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Award,
  Flame,
  Lock,
  Gauge,
  BarChart3,
  SlidersHorizontal,
  GitCompareArrows,
  Flag,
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

function getEntryWins(entry: ChampionshipEntry | null): number {
  if (!entry) return 0;
  if (typeof entry.wins === 'number') return entry.wins;
  if (entry.wins !== undefined) return Number(entry.wins) || 0;
  if (Array.isArray(entry.countback) && entry.countback.length > 0) {
    return Number(entry.countback[0]) || 0;
  }
  return 0;
}

function resolveEntryColor(entry: ChampionshipEntry, isWdc: boolean): string {
  if (isWdc) {
    return getDriverColor(entry.name, entry.team);
  }
  return getTeamColor(entry.name);
}

const TitleCoronationCard: React.FC<TitleCardProps> = ({ type, calc, currentYear }) => {
  const isWdc = type === 'wdc';
  const isClinched = calc.isClinched;
  const leader = calc.leader;
  const runnerUp = calc.runnerUp;

  if (!leader) return null;

  const teamName = isWdc ? (leader.team || '') : leader.name;
  const accentColor = resolveEntryColor(leader, isWdc);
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
  const leaderWins = getEntryWins(leader);

  return (
    <div
      className="relative overflow-hidden rounded-xs border border-white/10 bg-[#08090b] border-l-2 hover:border-white/20 transition-colors p-4 sm:p-5 flex flex-col justify-between"
      style={{ borderLeftColor: isClinched ? '#F59E0B' : accentColor }}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          {isClinched ? (
            <div className="inline-flex items-center gap-1.5 rounded-xs border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-widest text-amber-300">
              {isWdc ? (
                <Award size={11} className="text-amber-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 size={11} className="text-amber-400" aria-hidden="true" />
              )}
              <span>{isWdc ? 'World Champion Clinched' : "Constructors' Title Clinched"}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xs border border-white/15 bg-[#0b0d10] px-2.5 py-1 text-[10px] font-mono font-black uppercase tracking-widest text-neutral-300">
              {isWdc ? (
                <Crown size={11} className="text-amber-400" aria-hidden="true" />
              ) : (
                <Trophy size={11} className="text-amber-400" aria-hidden="true" />
              )}
              <span>{isWdc ? 'WDC Leader (Contested)' : 'WCC Leader (Contested)'}</span>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {leaderWins > 0 && (
              <span className="inline-flex items-center gap-1 rounded-xs border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300 telemetry-readout">
                <Flame size={10} className="text-amber-400" aria-hidden="true" />
                {leaderWins} {leaderWins === 1 ? 'WIN' : 'WINS'}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-xs border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                isClinched
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/10 bg-[#0b0d10] text-neutral-300'
              }`}
            >
              <Lock size={9} aria-hidden="true" />
              {isClinched ? 'SEALED' : `${contenderCount} IN HUNT`}
            </span>
          </div>
        </div>

        <div className="mb-4">
          <div className="min-w-0">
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
                  width={56}
                  height={14}
                  decoding="async"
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden mb-3.5">
          <div className="bg-[#0b0d10] p-2.5">
            <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Total Points
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-amber-300 leading-none telemetry-readout">
              {formatPoints(leaderPts)} <span className="text-[10px] font-bold text-neutral-400">PTS</span>
            </div>
            <span className="mt-1 block font-mono text-[10px] text-neutral-400 truncate">
              P1 Standing
            </span>
          </div>

          <div className="bg-[#0b0d10] p-2.5">
            <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Lead Over P2
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-emerald-400 leading-none telemetry-readout">
              +{formatPoints(calc.gap)} <span className="text-[10px] font-bold text-neutral-400">PTS</span>
            </div>
            <span className="mt-1 block font-mono text-[10px] text-neutral-400 truncate">
              {runnerUp ? `vs ${runnerUp.name}` : 'Uncontested'}
            </span>
          </div>

          <div className="bg-[#0b0d10] p-2.5">
            <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              {isClinched ? 'P2 Max Ceiling' : 'Magic Number'}
            </span>
            <div className="mt-0.5 font-mono text-base sm:text-lg font-black text-white leading-none telemetry-readout">
              {formatPoints(isClinched ? runnerUpMaxPts : calc.magicNumber)}{' '}
              <span className="text-[10px] font-bold text-neutral-400">PTS</span>
            </div>
            <span className="mt-1 block font-mono text-[10px] text-amber-300 truncate telemetry-readout">
              {isClinched
                ? `+${formatPoints(Math.max(0, clinchMargin))} pts buffer`
                : `Max left: ${formatPoints(calc.maxRemainingPoints)} pts`}
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-xs border border-white/10 bg-[#0b0d10] p-2.5 space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between font-mono text-[11px] telemetry-readout">
            <span className="font-bold text-amber-300 truncate">P1 · {leader.name}</span>
            <span className="font-black text-white shrink-0 ml-2">{formatPoints(leaderPts)} PTS</span>
          </div>
          <div className="h-1.5 w-full rounded-none bg-[#08090b] overflow-hidden">
            <div
              className="h-full rounded-none transition-[width] duration-300"
              style={{ width: `${leaderBarPct}%`, backgroundColor: accentColor }}
            />
          </div>
        </div>

        {runnerUp && (
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-[11px] telemetry-readout">
              <span className="font-medium text-neutral-300 truncate">
                P2 · {runnerUp.name}
              </span>
              <span className="font-bold text-neutral-300 shrink-0 ml-2">
                {formatPoints(runnerUpMaxPts)} PTS MAX
              </span>
            </div>
            <div className="flex h-1.5 w-full rounded-none bg-[#08090b] overflow-hidden">
              <div
                className="h-full bg-neutral-400 transition-[width] duration-300"
                style={{ width: `${runnerUpCurrentPct}%` }}
                title={`Current Points: ${formatPoints(runnerUpPts)} PTS`}
              />
              {runnerUpPotentialPct > 0 && (
                <div
                  className="h-full bg-amber-500/40 border-l border-[#08090b] transition-[width] duration-300"
                  style={{ width: `${runnerUpPotentialPct}%` }}
                  title={`Remaining Available: +${formatPoints(calc.maxRemainingPoints)} PTS`}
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
  currentYear = new Date().getFullYear(),
  activeFocus = 'both',
  compact = false,
}) => {
  const [showBreakdown, setShowBreakdown] = useState(false);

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
  const focusedIsWdc = activeFocus !== 'wcc';
  const focusedIsClinched =
    activeFocus === 'both' ? isWdcClinched || isWccClinched : focusedCalc.isClinched;

  // If neither is clinched and no meaningful late-season battle exists, skip banner
  if (!isWdcClinched && !isWccClinched && wdcCalc.remainingRaces > 10) {
    return null;
  }

  const seasonProgressPct =
    focusedCalc.totalRaces > 0
      ? Math.min(100, Math.round((focusedCalc.completedRaces / focusedCalc.totalRaces) * 100))
      : 0;

  const focusedLabel = activeFocus === 'wcc' ? 'WCC' : 'WDC';
  const focusedLeader = focusedCalc.leader;
  const focusedRunnerUp = focusedCalc.runnerUp;
  const focusedContenders = focusedCalc.entries.filter((e) => e.canWinTitle).length;

  const leaderPts = focusedLeader ? roundPoints(focusedLeader.points) : 0;
  const runnerUpPts = focusedRunnerUp ? roundPoints(focusedRunnerUp.points) : 0;
  const leaderWins = getEntryWins(focusedLeader);
  const runnerUpWins = getEntryWins(focusedRunnerUp);
  const combinedTopTwoPts = leaderPts + runnerUpPts;
  const leaderSharePct =
    combinedTopTwoPts > 0 ? Math.round((leaderPts / combinedTopTwoPts) * 100) : 100;
  const runnerUpSharePct = Math.max(0, 100 - leaderSharePct);

  const runnerUpMaxPts = roundPoints(runnerUpPts + focusedCalc.maxRemainingPoints);
  const clinchBuffer = roundPoints(Math.max(0, leaderPts - runnerUpMaxPts));
  const scaleMax = Math.max(leaderPts, runnerUpMaxPts, 1);
  const p1BarPct = Math.min(100, Math.max(8, (leaderPts / scaleMax) * 100));
  const p2CurrentBarPct = Math.min(100, Math.max(6, (runnerUpPts / scaleMax) * 100));
  const p2RemainingBarPct = Math.min(
    100 - p2CurrentBarPct,
    Math.max(0, (focusedCalc.maxRemainingPoints / scaleMax) * 100),
  );

  const p1Color = focusedLeader ? resolveEntryColor(focusedLeader, focusedIsWdc) : '#e10600';
  const p2Color = focusedRunnerUp ? resolveEntryColor(focusedRunnerUp, focusedIsWdc) : '#8b939f';
  const winDiff = leaderWins - runnerUpWins;
  const countbackSealed =
    Boolean(focusedLeader && focusedRunnerUp) &&
    leaderWins > runnerUpWins + focusedCalc.remainingRaces;

  const winDominanceSubtext = !focusedRunnerUp
    ? 'Uncontested P1 lead'
    : countbackSealed
      ? `Countback sealed (+${winDiff} GP ${Math.abs(winDiff) === 1 ? 'win' : 'wins'})`
      : winDiff > 0
        ? `+${winDiff} GP ${winDiff === 1 ? 'win' : 'wins'} over P2`
        : winDiff === 0
          ? 'Level on Grand Prix wins'
          : `P2 ahead by +${Math.abs(winDiff)} GP ${Math.abs(winDiff) === 1 ? 'win' : 'wins'}`;

  const toggleButtonLabel = focusedIsClinched ? 'Title Clinch Breakdown' : 'Title Fight Breakdown';

  return (
    <div
      className={`bc-card relative overflow-hidden ${compact ? 'p-4 sm:p-5' : 'p-4 sm:p-6'}`}
    >
      {/* Top Broadcast Status Strip */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10 ${
          !compact ? 'pb-5 mb-5 border-b border-white/10' : ''
        }`}
      >
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bc-chip inline-flex items-center gap-1.5 bg-[#f2c94c] px-3 py-1 text-xs font-black italic uppercase text-neutral-950">
              <Crown size={13} aria-hidden="true" />
              {currentYear} World Championship Title Status
            </span>

            {activeFocus === 'both' ? (
              (isWdcClinched || isWccClinched) && (
                <span className="bc-chip inline-flex items-center gap-1 bg-emerald-500/15 px-3 py-1 text-[11px] font-black italic uppercase text-emerald-300">
                  <Award size={12} className="text-emerald-400" aria-hidden="true" />
                  {isWdcClinched && isWccClinched
                    ? 'Double Crown Clinched'
                    : 'Championship Title Clinched'}
                </span>
              )
            ) : focusedIsClinched ? (
              <span className="bc-chip inline-flex items-center gap-1 bg-emerald-500/15 px-3 py-1 text-[11px] font-black italic uppercase text-emerald-300">
                <CheckCircle2 size={12} className="text-emerald-400" aria-hidden="true" />
                {activeFocus === 'wcc' ? "Constructors' Title Clinched" : 'World Champion Clinched'}
              </span>
            ) : (
              <span className="bc-chip inline-flex items-center gap-1 bg-red-600/15 px-3 py-1 text-[11px] font-black italic uppercase text-red-300">
                <Lock size={11} aria-hidden="true" />
                {focusedContenders} {focusedLabel} Contenders Alive
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-300 telemetry-readout">
            {compact && focusedLeader && (
              <>
                <span className="font-bold text-white">
                  {activeFocus === 'wcc'
                    ? focusedIsClinched
                      ? "Constructors' Champion"
                      : "Constructors' Leader"
                    : focusedIsClinched
                      ? 'World Champion'
                      : 'Championship Leader'}
                  : <strong className="text-amber-300">{focusedLeader.name}</strong> (+
                  {formatPoints(focusedCalc.gap)} PTS
                  {focusedRunnerUp ? ` over ${focusedRunnerUp.name}` : ''})
                </span>
                <span className="hidden sm:inline text-neutral-600" aria-hidden="true">
                  ·
                </span>
              </>
            )}

            <span className="font-bold text-white">
              Round {focusedCalc.completedRaces} of {focusedCalc.totalRaces} ·{' '}
              {focusedCalc.remainingRaces}{' '}
              {focusedCalc.remainingRaces === 1 ? 'Race' : 'Races'} Remaining
            </span>
            <span className="hidden sm:inline text-neutral-600" aria-hidden="true">
              ·
            </span>
            <span className="text-neutral-300">
              Max Available:{' '}
              {activeFocus === 'wcc' ? (
                <strong className="text-amber-300">
                  {formatPoints(wccCalc.maxRemainingPoints)} pts / team
                </strong>
              ) : activeFocus === 'wdc' ? (
                <strong className="text-amber-300">
                  {formatPoints(wdcCalc.maxRemainingPoints)} pts / driver
                </strong>
              ) : (
                <>
                  <strong className="text-amber-300">
                    {formatPoints(wdcCalc.maxRemainingPoints)} pts / driver
                  </strong>{' '}
                  ·{' '}
                  <strong className="text-amber-300">
                    {formatPoints(wccCalc.maxRemainingPoints)} pts / team
                  </strong>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Right: Season Completion Gauge & Title Breakdown Toggle */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <div className="inline-flex min-h-11 items-center gap-2.5 border border-white/10 bg-[#08090b] px-3 telemetry-readout">
            <Gauge size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              SEASON
            </span>
            <div className="h-1.5 w-14 sm:w-16 rounded-none bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-none bg-amber-400"
                style={{ width: `${seasonProgressPct}%` }}
              />
            </div>
            <span className="text-sm font-black italic text-white tabular-nums">
              {seasonProgressPct}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowBreakdown((prev) => !prev)}
            aria-expanded={showBreakdown}
            className="bc-button inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 border border-white/15 bg-neutral-850 px-5 text-xs font-bold text-white hover:bg-neutral-800 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap transition-colors cursor-pointer"
          >
            <BarChart3
              size={15}
              className={focusedIsClinched ? 'text-amber-400' : 'text-red-400'}
              aria-hidden="true"
            />
            <span>{toggleButtonLabel}</span>
            {showBreakdown ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Full Coronation Cards (rendered when compact is false) */}
      {!compact && (
        <div
          className={`grid grid-cols-1 ${activeFocus === 'both' ? 'lg:grid-cols-2' : ''} gap-4 relative z-10`}
        >
          {(activeFocus === 'both' || activeFocus === 'wdc') && (
            <TitleCoronationCard type="wdc" calc={wdcCalc} currentYear={currentYear} />
          )}
          {(activeFocus === 'both' || activeFocus === 'wcc') && (
            <TitleCoronationCard type="wcc" calc={wccCalc} currentYear={currentYear} />
          )}
        </div>
      )}

      {/* Expanded Broadcast Title Breakdown Panel */}
      {showBreakdown && (
        <div
          data-testid="title-breakdown-panel"
          className="mt-4 pt-4 border-t border-white/10 relative z-10 space-y-4"
        >
          {/* 1. P1 vs P2 Championship Duel Bar */}
          {focusedLeader && (
            <div className="border border-white/10 bg-[#08090b] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-4 w-1.5 -skew-x-12 bg-red-600 shrink-0"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs sm:text-sm font-black italic uppercase tracking-wider text-white">
                    P1 vs P2 Championship Duel ({focusedLabel})
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-black italic uppercase tracking-wider telemetry-readout ${
                    focusedIsClinched
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
                      : 'bg-red-600/15 text-red-300 border border-red-500/35'
                  }`}
                >
                  <Flag size={11} aria-hidden="true" />
                  {focusedCalc.gap > 0
                    ? `+${formatPoints(focusedCalc.gap)} PTS LEAD`
                    : 'LEVEL ON POINTS'}
                </span>
              </div>

              {/* Head-to-Head Contender Readout */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="lt-pos inline-flex h-6 min-w-8 items-center justify-center bg-[#f2c94c] px-1.5 text-xs font-black italic text-neutral-950">
                      P1
                    </span>
                    <span
                      className="h-3.5 w-1 -skew-x-12 shrink-0"
                      style={{ backgroundColor: p1Color }}
                      aria-hidden="true"
                    />
                    <span className="font-black italic uppercase text-base sm:text-lg text-white truncate">
                      {focusedLeader.name}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 telemetry-readout">
                    <span className="text-2xl font-black italic text-white leading-none">
                      {formatPoints(leaderPts)}{' '}
                      <span className="text-xs font-bold text-neutral-400">PTS</span>
                    </span>
                    <span className="text-xs font-bold text-amber-300">
                      {leaderWins} {leaderWins === 1 ? 'WIN' : 'WINS'}
                    </span>
                    <span className="text-xs font-semibold text-neutral-400">
                      {leaderSharePct}% duel share
                    </span>
                  </div>
                </div>

                {focusedRunnerUp && (
                  <div className="min-w-0 sm:text-right">
                    <div className="flex items-center sm:justify-end gap-2">
                      <span className="lt-pos inline-flex h-6 min-w-8 items-center justify-center bg-[#d7dce2] px-1.5 text-xs font-black italic text-neutral-950">
                        P2
                      </span>
                      <span
                        className="h-3.5 w-1 -skew-x-12 shrink-0"
                        style={{ backgroundColor: p2Color }}
                        aria-hidden="true"
                      />
                      <span className="font-black italic uppercase text-base sm:text-lg text-neutral-200 truncate">
                        {focusedRunnerUp.name}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-baseline sm:justify-end gap-x-3 gap-y-1 telemetry-readout">
                      <span className="text-2xl font-black italic text-neutral-200 leading-none">
                        {formatPoints(runnerUpPts)}{' '}
                        <span className="text-xs font-bold text-neutral-400">PTS</span>
                      </span>
                      <span className="text-xs font-bold text-neutral-300">
                        {runnerUpWins} {runnerUpWins === 1 ? 'WIN' : 'WINS'}
                      </span>
                      <span className="text-xs font-semibold text-neutral-400">
                        {runnerUpSharePct}% duel share
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Dual Telemetry Bars: Head-to-Head Split + Remaining Ceiling Track */}
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-1 telemetry-readout">
                    <span>Top-Two Points Share</span>
                    <span>
                      {leaderSharePct}% vs {runnerUpSharePct}%
                    </span>
                  </div>
                  <div
                    className="flex h-3 w-full bg-[#13161b] overflow-hidden border border-white/10"
                    role="img"
                    aria-label={`${focusedLeader.name} holds ${leaderSharePct}% of top-two points against ${focusedRunnerUp ? focusedRunnerUp.name : 'the field'}`}
                  >
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{ width: `${leaderSharePct}%`, backgroundColor: p1Color }}
                    />
                    {focusedRunnerUp && (
                      <div
                        className="h-full border-l-2 border-[#08090b] transition-[width] duration-300"
                        style={{ width: `${runnerUpSharePct}%`, backgroundColor: p2Color }}
                      />
                    )}
                  </div>
                </div>

                {focusedRunnerUp && (
                  <div className="space-y-2 pt-1">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-300 telemetry-readout">
                        <span className="truncate">P1 · {focusedLeader.name}</span>
                        <span className="font-black text-white shrink-0 ml-2">
                          {formatPoints(leaderPts)} PTS
                        </span>
                      </div>
                      <div className="h-2 w-full bg-[#13161b] overflow-hidden">
                        <div
                          className="h-full transition-[width] duration-300"
                          style={{ width: `${p1BarPct}%`, backgroundColor: p1Color }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-300 telemetry-readout">
                        <span className="truncate">
                          P2 · {focusedRunnerUp.name}
                          {focusedCalc.maxRemainingPoints > 0
                            ? ` (Ceiling ${formatPoints(runnerUpMaxPts)} PTS)`
                            : ' (Final Total)'}
                        </span>
                        <span className="font-bold text-neutral-300 shrink-0 ml-2">
                          {formatPoints(runnerUpPts)} PTS
                        </span>
                      </div>
                      <div className="flex h-2 w-full bg-[#13161b] overflow-hidden">
                        <div
                          className="h-full transition-[width] duration-300"
                          style={{ width: `${p2CurrentBarPct}%`, backgroundColor: p2Color }}
                        />
                        {p2RemainingBarPct > 0 && (
                          <div
                            className="h-full bg-amber-400/45 border-l border-[#08090b] transition-[width] duration-300"
                            style={{ width: `${p2RemainingBarPct}%` }}
                            title={`Maximum remaining swing: +${formatPoints(focusedCalc.maxRemainingPoints)} PTS`}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. 4 High-Signal Breakdown KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-white/10 border border-white/10 telemetry-readout">
            <div className="bg-[#0b0d10] p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                {focusedIsClinched ? 'Clinch Margin' : 'Points Lead'}
              </span>
              <span className="text-xl sm:text-2xl font-black italic text-emerald-400 mt-1 block leading-none">
                +{formatPoints(focusedCalc.gap)}{' '}
                <span className="text-xs font-bold text-neutral-400 not-italic">PTS</span>
              </span>
              <span className="text-xs text-neutral-400 mt-1.5 block">
                {focusedIsClinched && clinchBuffer > 0
                  ? `+${formatPoints(clinchBuffer)} PTS clear of P2 ceiling · ${leaderSharePct}% share`
                  : `${leaderSharePct}% of top-two championship points`}
              </span>
            </div>

            <div className="bg-[#0b0d10] p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Win Dominance
              </span>
              <span className="text-xl sm:text-2xl font-black italic text-amber-300 mt-1 block leading-none">
                {leaderWins} <span className="text-sm text-neutral-400 not-italic">vs</span>{' '}
                {runnerUpWins}{' '}
                <span className="text-xs font-bold text-neutral-400 not-italic">WINS</span>
              </span>
              <span className="text-xs text-neutral-400 mt-1.5 block">{winDominanceSubtext}</span>
            </div>

            <div className="bg-[#0b0d10] p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Season Progress
              </span>
              <span className="text-xl sm:text-2xl font-black italic text-white mt-1 block leading-none">
                {focusedCalc.completedRaces} / {focusedCalc.totalRaces}{' '}
                <span className="text-xs font-bold text-neutral-400 not-italic">ROUNDS</span>
              </span>
              <span className="text-xs text-neutral-400 mt-1.5 block">
                {focusedCalc.remainingRaces === 0
                  ? 'Season complete · 0 pts remaining'
                  : `${focusedCalc.remainingRaces} ${focusedCalc.remainingRaces === 1 ? 'round' : 'rounds'} left · ${formatPoints(focusedCalc.maxRemainingPoints)} max pts`}
              </span>
            </div>

            <div className="bg-[#0b0d10] p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Title Status
              </span>
              <span
                className={`text-base sm:text-lg font-black italic mt-1 block leading-tight ${
                  focusedIsClinched ? 'text-amber-300' : 'text-red-400'
                }`}
              >
                {focusedIsClinched
                  ? 'Clinched · Unassailable'
                  : `Contested · ${formatPoints(focusedCalc.maxRemainingPoints)} pts left`}
              </span>
              <span className="text-xs text-neutral-400 mt-1.5 block">
                {focusedIsClinched
                  ? 'No challenger can overtake P1'
                  : `Magic number: ${formatPoints(focusedCalc.magicNumber)} PTS · ${focusedContenders} in hunt`}
              </span>
            </div>
          </div>

          {/* 3. Actionable Broadcast CTAs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-xs text-neutral-400">
              {focusedIsClinched
                ? 'Simulate alternate season finishes or compare the top two contenders head-to-head.'
                : 'Simulate remaining Grand Prix scenarios or inspect the P1 vs P2 pace breakdown.'}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <Link
                to="/simulator"
                className="bc-button inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 bg-red-600 hover:bg-red-500 px-5 text-xs font-bold text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-white"
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>Open Title Simulator</span>
              </Link>
              <Link
                to="/compare"
                className="bc-button inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 border border-white/15 bg-[#13161b] hover:bg-neutral-800 px-5 text-xs font-bold text-white transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <GitCompareArrows size={14} aria-hidden="true" />
                <span>Compare P1 vs P2</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChampionshipClinchBanner;
