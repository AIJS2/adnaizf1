import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Gauge, Timer, Table2 } from 'lucide-react';
import { getTeamLogo, getDriverColor, getTeamLogoToneClass } from '../../data/teamData';
import { DriverPortrait } from '../ui/F1Media';
import EmptyState, { EMPTY_TABLE_MESSAGES } from '../ui/EmptyState';
import { driverSlug, formatPoints, hasItems, safeMax, teamSlug, toNumber } from '../../utils/data';
import type {
  GridTableProps,
  RaceTableProps,
  SectorMatrixEntry,
  SpeedSectorsTableProps,
  SessionResultRow,
  TyreStint,
  TyreStrategyEntry,
  TyreStrategyTableProps,
} from '../../types/f1';


/**
 * A driver cell that links only when a name exists. A missing `full_name`
 * used to build "/driver/undefined" and navigate to a broken page.
 */
const DriverCell: React.FC<{ fullName?: string; teamName?: string; className?: string }> = ({
  fullName,
  teamName,
  className = '',
}) => {
  const slug = driverSlug(fullName);
  const label = fullName || 'Unknown driver';
  const color = getDriverColor(fullName, teamName);
  const content = (
    <span className="inline-flex items-center gap-2">
      <DriverPortrait
        codeOrName={fullName}
        name={fullName}
        teamColor={color}
        variant="avatar"
        decorative
        className="w-6 h-6 shrink-0 ring-1 ring-white/15"
      />
      <span>{label}</span>
    </span>
  );
  if (!slug) return <span className={className}>{content}</span>;
  return (
    <Link to={`/driver/${slug}`} className={`inline-flex min-h-10 sm:min-h-0 items-center hover:text-red-400 transition-colors ${className}`}>
      {content}
    </Link>
  );
};

/** Same guard for team links. */
const TeamCell: React.FC<{ teamName?: string }> = ({ teamName }) => {
  const slug = teamSlug(teamName);
  const label = teamName || 'Unknown team';
  const logo = getTeamLogo(label);
  const logoToneClass = getTeamLogoToneClass(label);
  if (!slug) return <span>{label}</span>;
  return (
    <Link to={`/team/${slug}`} className="inline-flex min-h-10 sm:min-h-0 items-center gap-2 hover:text-white transition-colors">
      {logo && (
        <span className="w-6 h-4 inline-flex items-center justify-center shrink-0">
          <img
            src={logo}
            alt={label}
            width={24}
            height={16}
            className={`max-h-4 max-w-6 w-auto h-auto object-contain ${logoToneClass}`}
          />
        </span>
      )}
      <span>{label}</span>
    </Link>
  );
};

/** Rows, or the shared empty state when the payload has no rows. */
const TableBody: React.FC<{ data?: unknown[]; children: React.ReactNode }> = ({ data, children }) => {
  if (!hasItems(data)) {
    return (
      <tbody>
        <tr>
          <td colSpan={20}>
            <EmptyState
              icon={Table2}
              title={EMPTY_TABLE_MESSAGES.raceResults.title}
              description={EMPTY_TABLE_MESSAGES.raceResults.description}
              compact
            />
          </td>
        </tr>
      </tbody>
    );
  }
  return <tbody>{children}</tbody>;
};

/**
 * Shown in the Time/Gap/Interval/Points/Laps cells when the classification has
 * not been published upstream yet. F1's own archive keeps these fields empty
 * while stewards are still reviewing post-race incidents, and the backend
 * serialises that as 0 / "" - which used to render as a confident "0" beside a
 * driver who actually won the race.
 *
 * `reason` is currently always the same string; it stays a prop so a caller
 * can pass "DNF" for a row OpenF1 explicitly marked as retired.
 */
const PendingResultsBadge: React.FC<{ reason?: string }> = ({
  reason = 'Awaiting Official Results',
}) => (
  <span
    className="inline-block rounded-xs border border-white/10 bg-[#08090b] px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400"
    title={reason}
  >
    {reason}
  </span>
);

/**
 * A session classification is "pending" when the upstream provider has not
 * filled in the numbers yet: laps AND points both land as 0 (the backend's
 * NaN guard) while the Time/Gap/Interval strings come back empty. Position
 * alone is reliable, so the ordering stays and only the empty numbers are
 * masked.
 */
const isPendingClassification = (row: SessionResultRow): boolean => {
  // toNumber coerces null/undefined/garbage to 0, so "missing" and "zero"
  // are indistinguishable here, which is fine because a real classification
  // never has a 0-lap finisher at the front of a sprint.
  const laps = toNumber(row.laps);
  const points = toNumber(row.points);
  const noLaps = laps <= 0;
  const noPoints = points <= 0;
  const noTime = !row.time;
  const noGap = !row.gap_to_leader;
  const noInterval = !row.interval;
  return noLaps && noPoints && noTime && noGap && noInterval;
};

/** The five numeric cells, each masked while the classification is pending. */
const PendingAwareCells: React.FC<{ row: SessionResultRow }> = ({ row }) => {
  if (!isPendingClassification(row)) {
    const ptsNum = toNumber(row.points);
    return (
      <>
        <td className="p-3 text-right font-mono text-xs text-neutral-200 telemetry-readout">{row.time || row.status}</td>
        <td className="p-3 text-right font-mono text-xs text-neutral-300 telemetry-readout">{row.gap_to_leader}</td>
        <td className="p-3 text-right font-mono text-xs text-neutral-400 telemetry-readout">{row.interval}</td>
        <td className="p-3 text-right font-mono font-bold telemetry-readout">
          <span className={ptsNum > 0 ? 'text-white' : 'text-neutral-400'}>
            {formatPoints(row.points)}
          </span>
        </td>
        <td className="p-3 text-right font-mono text-neutral-300 telemetry-readout">{row.laps}</td>
      </>
    );
  }
  return (
    <>
      <td className="p-3 text-right"><PendingResultsBadge /></td>
      <td className="p-3 text-right"><PendingResultsBadge /></td>
      <td className="p-3 text-right"><PendingResultsBadge /></td>
      <td className="p-3 text-right"><PendingResultsBadge /></td>
      <td className="p-3 text-right"><PendingResultsBadge /></td>
    </>
  );
};

/**
 * POS cell for classification tables. OpenF1's classification reports retired
 * cars with `position: 0` (it never classifies them), which used to render as
 * a confident "0" above every finisher. Show the reason instead.
 */
const PositionCell: React.FC<{ row: SessionResultRow }> = ({ row }) => {
  const position = toNumber(row.position);
  const badgeClass =
    position === 1
      ? 'text-amber-300 font-black'
      : position === 2
        ? 'text-slate-200 font-black'
        : position === 3
          ? 'text-amber-400 font-black'
          : position > 0
            ? 'text-white font-bold'
            : 'text-red-400 font-mono text-xs font-bold';
  return (
    <td className={`p-3 text-center text-sm font-mono telemetry-readout ${badgeClass}`}>
      {position > 0 ? position : (row.status || '-')}
    </td>
  );
};

// =======================================================================

const PracticeResultTable: React.FC<RaceTableProps> = ({ data }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="text-left text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase whitespace-nowrap">
        <tr className="bg-[#08090b] border-b border-white/10">
          <th scope="col" className="p-3 w-8 text-center">POS.</th>
          <th scope="col" className="p-3 w-8 text-center">NO.</th>
          <th scope="col" className="p-3">Driver</th>
          <th scope="col" className="p-3">Team</th>
          <th scope="col" className="p-3 text-right">Time</th>
          <th scope="col" className="p-3 text-right">Laps</th>
        </tr>
      </thead>
      <TableBody data={data}>
        {data?.map((d, idx) => (
          <tr key={`${d.driver_number ?? 'drv'}-${d.full_name || idx}`} className="border-b border-white/[0.07] last:border-b-0 hover:bg-white/[0.03] transition-colors">
            <PositionCell row={d} />
            <td className="p-3 font-bold text-center text-base" style={{ color: getDriverColor(d.full_name, d.team_name) }}>{d.driver_number}</td>
            <td className="p-3 font-bold text-white whitespace-nowrap">
              <DriverCell fullName={d.full_name} teamName={d.team_name} />
            </td>
            <td className="p-3 text-neutral-300 whitespace-nowrap">
              <TeamCell teamName={d.team_name} />
            </td>
            <td className="p-3 text-right font-mono text-xs font-bold text-white whitespace-nowrap">{d.time}</td>
            <td className="p-3 text-right whitespace-nowrap">{d.laps}</td>
          </tr>
        ))}
      </TableBody>
    </table>
  </div>
);

const QualifyingResultTable: React.FC<RaceTableProps> = ({ data }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="text-left text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase whitespace-nowrap">
        <tr className="bg-[#08090b] border-b border-white/10">
          <th scope="col" className="p-3 w-8 text-center">POS.</th>
          <th scope="col" className="p-3 w-8 text-center">NO.</th>
          <th scope="col" className="p-3">Driver</th>
          <th scope="col" className="p-3">Team</th>
          <th scope="col" className="p-3 text-right">Time</th>
          <th scope="col" className="p-3 text-right">Q1</th>
          <th scope="col" className="p-3 text-right">Q2</th>
          <th scope="col" className="p-3 text-right">Q3</th>
          <th scope="col" className="p-3 text-right">Laps</th>
        </tr>
      </thead>
      <TableBody data={data}>
        {data?.map((d, idx) => (
          <tr key={`${d.driver_number ?? 'drv'}-${d.full_name || idx}`} className="border-b border-white/[0.07] last:border-b-0 hover:bg-white/[0.03] transition-colors">
            <PositionCell row={d} />
            <td className="p-3 font-bold text-center text-base" style={{ color: getDriverColor(d.full_name, d.team_name) }}>{d.driver_number}</td>
            <td className="p-3 font-bold text-white whitespace-nowrap">
              <DriverCell fullName={d.full_name} teamName={d.team_name} />
            </td>
            <td className="p-3 text-neutral-300 whitespace-nowrap">
              <TeamCell teamName={d.team_name} />
            </td>
            <td className="p-3 text-right font-mono text-xs font-bold text-white whitespace-nowrap">{d.time}</td>
            <td className="p-3 text-right font-mono text-xs text-neutral-300 whitespace-nowrap">{d.q1}</td>
            <td className="p-3 text-right font-mono text-xs text-neutral-300 whitespace-nowrap">{d.q2}</td>
            <td className="p-3 text-right font-mono text-xs text-neutral-300 whitespace-nowrap">{d.q3}</td>
            <td className="p-3 text-right whitespace-nowrap">{d.laps}</td>
          </tr>
        ))}
      </TableBody>
    </table>
  </div>
);

// SprintQualifying pakai layout yang sama dengan Qualifying
const SprintQualifyingResultTable = QualifyingResultTable;

const SprintResultTable: React.FC<RaceTableProps> = ({ data }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="text-left text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase whitespace-nowrap">
        <tr className="bg-[#08090b] border-b border-white/10">
          <th scope="col" className="p-3 w-8 text-center">POS.</th>
          <th scope="col" className="p-3 w-8 text-center">NO.</th>
          <th scope="col" className="p-3">Driver</th>
          <th scope="col" className="p-3">Team</th>
          <th scope="col" className="p-3 text-right">Time</th>
          <th scope="col" className="p-3 text-right">Gap To Fastest</th>
          <th scope="col" className="p-3 text-right">Interval</th>
          <th scope="col" className="p-3 text-right">Points</th>
          <th scope="col" className="p-3 text-right">Laps</th>
        </tr>
      </thead>
      <TableBody data={data}>
        {data?.map((d, idx) => (
          <tr key={`${d.driver_number ?? 'drv'}-${d.full_name || idx}`} className="border-b border-white/[0.07] last:border-b-0 hover:bg-white/[0.03] transition-colors">
            <PositionCell row={d} />
            <td className="p-3 font-bold text-center text-base" style={{ color: getDriverColor(d.full_name, d.team_name) }}>{d.driver_number}</td>
            <td className="p-3 font-bold text-white whitespace-nowrap">
              <DriverCell fullName={d.full_name} teamName={d.team_name} />
            </td>
            <td className="p-3 text-neutral-300 whitespace-nowrap">
              <TeamCell teamName={d.team_name} />
            </td>
            <PendingAwareCells row={d} />
          </tr>
        ))}
      </TableBody>
    </table>
  </div>
);

const RaceResultTable: React.FC<RaceTableProps> = ({ data }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="text-left text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase whitespace-nowrap">
        <tr className="bg-[#08090b] border-b border-white/10">
          <th scope="col" className="p-3 w-8 text-center">POS.</th>
          <th scope="col" className="p-3 w-8 text-center">NO.</th>
          <th scope="col" className="p-3">Driver</th>
          <th scope="col" className="p-3">Team</th>
          <th scope="col" className="p-3 text-right">Time</th>
          <th scope="col" className="p-3 text-right">Gap To Leader</th>
          <th scope="col" className="p-3 text-right">Interval</th>
          <th scope="col" className="p-3 text-right">Points</th>
          <th scope="col" className="p-3 text-right">Laps</th>
        </tr>
      </thead>
      <TableBody data={data}>
        {data?.map((d, idx) => (
          <tr key={`${d.driver_number ?? 'drv'}-${d.full_name || idx}`} className="border-b border-white/[0.07] last:border-b-0 hover:bg-white/[0.03] transition-colors">
            <PositionCell row={d} />
            <td className="p-3 font-bold text-center text-base" style={{ color: getDriverColor(d.full_name, d.team_name) }}>{d.driver_number}</td>
            <td className="p-3 font-bold text-white whitespace-nowrap">
              <DriverCell fullName={d.full_name} teamName={d.team_name} />
            </td>
            <td className="p-3 text-neutral-300 whitespace-nowrap">
              <TeamCell teamName={d.team_name} />
            </td>
            <PendingAwareCells row={d} />
          </tr>
        ))}
      </TableBody>
    </table>
  </div>
);

const GridTable: React.FC<GridTableProps> = ({ data, posKey = 'grid_position' }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead className="text-left text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase whitespace-nowrap">
        <tr className="bg-[#08090b] border-b border-white/10">
          <th scope="col" className="p-3 w-8 text-center">POS.</th>
          <th scope="col" className="p-3 w-8 text-center">NO.</th>
          <th scope="col" className="p-3">Driver</th>
          <th scope="col" className="p-3">Team</th>
          <th scope="col" className="p-3 text-right">Time</th>
        </tr>
      </thead>
      <TableBody data={data}>
        {data?.map((d, idx) => {
          const pos = d[posKey] ?? d.position;
          return (
          <tr key={`${d.driver_number ?? 'drv'}-${d.full_name || String(pos ?? idx)}`} className="border-b border-white/[0.07] last:border-b-0 hover:bg-white/[0.03] transition-colors">
            <td className="p-3 font-bold text-center text-base">{String(pos ?? '-')}</td>
            <td className="p-3 font-bold text-center text-base" style={{ color: getDriverColor(d.full_name, d.team_name) }}>{d.driver_number}</td>
            <td className="p-3 font-bold text-white whitespace-nowrap">
              <DriverCell fullName={d.full_name} teamName={d.team_name} />
            </td>
            <td className="p-3 text-neutral-300 whitespace-nowrap">
              <TeamCell teamName={d.team_name} />
            </td>
            <td className="p-3 text-right font-mono text-xs whitespace-nowrap">{d.time}</td>
          </tr>
          );
        })}
      </TableBody>
    </table>
  </div>
);

const TyreStrategyTable: React.FC<TyreStrategyTableProps> = ({ tyreData }) => {
  const [selectedStint, setSelectedStint] = useState<{
    driver: string;
    stint: TyreStint;
  } | null>(null);

  const getCompoundColor = (compound?: string) => {
    switch(compound?.toUpperCase()) {
      case 'SOFT': return '#FF3333';
      case 'MEDIUM': return '#EAEA00';
      case 'HARD': return '#FFFFFF';
      case 'INTERMEDIATE': return '#39B54A';
      case 'WET': return '#00AEEF';
      default: return '#666666';
    }
  };

  const getCompoundTextColor = (compound?: string) => {
    if (compound?.toUpperCase() === 'HARD' || compound?.toUpperCase() === 'MEDIUM') return '#000000';
    return '#FFFFFF';
  };

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-5 sm:mb-6 gap-4">
        <div>
          <h3 className="text-xl sm:text-2xl font-black tracking-tight text-chalk">Tyre Strategy & Pit Stops</h3>
          <p className="text-xs text-neutral-400 mt-1">
            Visual breakdown of tyre choices and stint lengths. Tap or hover a stint for lap range.
          </p>
        </div>
        
        {/* Tyre Legend */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 bg-[#08090b] p-2 rounded-xs border border-white/10">
          {[
            { label: 'Soft', id: 'S', color: '#FF3333', text: '#FFFFFF' },
            { label: 'Medium', id: 'M', color: '#EAEA00', text: '#000000' },
            { label: 'Hard', id: 'H', color: '#FFFFFF', text: '#000000' },
            { label: 'Inter', id: 'I', color: '#39B54A', text: '#FFFFFF' },
            { label: 'Wet', id: 'W', color: '#00AEEF', text: '#FFFFFF' }
          ].map(t => (
            <div key={t.id} className="flex items-center gap-1.5 px-1.5 sm:px-2">
              <span 
                className="w-5 h-5 flex items-center justify-center rounded-full text-[11px] font-black border border-black/10 shrink-0"
                style={{ backgroundColor: t.color, color: t.text }}
              >
                {t.id}
              </span>
              <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider">{t.label}</span>
            </div>
          ))}
        </div>
      </div>

      {selectedStint && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xs border border-white/15 bg-[#08090b] px-3 py-2 text-xs font-mono text-neutral-200"
        >
          <span>
            <strong className="text-white">{selectedStint.driver}</strong> · Stint {selectedStint.stint.stint} · {selectedStint.stint.compound} · Laps {selectedStint.stint.start_lap}-{selectedStint.stint.end_lap}
          </span>
          <button
            type="button"
            onClick={() => setSelectedStint(null)}
            className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 hover:text-white px-2 py-1 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {hasItems(tyreData) ? (
        <div className="divide-y divide-white/[0.07] border-y border-white/10">
          {tyreData.map((data: TyreStrategyEntry) => (
            <div key={data.driver} className="py-2.5 flex items-center gap-2.5 sm:gap-4 group">
              <div className="w-14 sm:w-16 shrink-0 font-bold text-base sm:text-lg text-neutral-400 group-hover:text-white transition-colors flex items-center justify-between gap-1">
                <span className="text-xs opacity-60 font-mono">
                  {toNumber(data.position) > 0 ? `P${data.position}` : (data.status || '-')}
                </span>
                <span>{data.driver}</span>
              </div>
              <div className="flex-1 flex gap-1 h-9 sm:h-8 rounded-xs overflow-hidden bg-[#08090b] border border-white/10 p-0.5 relative min-w-0">
                {data.stints?.map((stint: TyreStint, idx) => {
                  const stintLaps = Number(stint.laps) || 0;
                  const isSelected =
                    selectedStint?.driver === data.driver &&
                    selectedStint?.stint.stint === stint.stint &&
                    selectedStint?.stint.start_lap === stint.start_lap;
                  return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`${data.driver} Stint ${stint.stint}, ${stint.compound}, Laps ${stint.start_lap} to ${stint.end_lap}`}
                    onClick={() =>
                      setSelectedStint(isSelected ? null : { driver: data.driver, stint })
                    }
                    className={`h-full flex items-center justify-center rounded-xs transition-colors hover:brightness-110 hover:z-10 cursor-pointer relative group/stint border border-black/10 min-w-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 ${
                      isSelected ? 'ring-2 ring-white z-10' : ''
                    }`}
                    style={{ 
                      flexGrow: stintLaps > 0 ? stintLaps : 1, 
                      backgroundColor: getCompoundColor(stint.compound),
                      color: getCompoundTextColor(stint.compound)
                    }}
                  >
                    {stintLaps > 0 ? (
                      <div className="flex items-center gap-1 sm:gap-1.5 px-1 overflow-hidden min-w-0">
                        <span 
                          className="w-4 h-4 shrink-0 flex items-center justify-center rounded-full text-[11px] font-black"
                          style={{ 
                            backgroundColor: getCompoundTextColor(stint.compound) === '#000000' ? 'rgba(0,0,0,0.1)' : 'rgba(0,0,0,0.25)',
                            border: '1px solid currentColor',
                            opacity: 0.85
                          }}
                        >
                          {stint.compound?.charAt(0).toUpperCase()}
                        </span>
                        <span className="font-bold text-xs">
                          {stintLaps}
                        </span>
                      </div>
                    ) : ''}
                    <div className="absolute opacity-0 group-hover/stint:opacity-100 bottom-full mb-2 bg-[#08090b] text-white text-[11px] py-1.5 px-3 rounded-xs border border-white/15 pointer-events-none whitespace-nowrap z-20 font-mono">
                      Stint {stint.stint} • {stint.compound} • Laps {stint.start_lap}-{stint.end_lap}
                    </div>
                  </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Table2}
          title="No tyre strategy data"
          description="Stint and compound breakdowns have not been published for this session."
          compact
        />
      )}
    </div>
  );
};

const SpeedSectorsTable: React.FC<SpeedSectorsTableProps> = ({ speedTraps, sectorMatrix }) => {
  // Find the absolute maximum speed to calculate bar widths
  const maxSpeed = safeMax((speedTraps ?? []).map(s => toNumber(s.speed)), 100);

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-5 sm:mb-6">
        <h3 className="text-xl sm:text-2xl font-black tracking-tight text-chalk">Speed & Sectors</h3>
        <p className="text-xs text-neutral-400 mt-1">
          Analyze straight-line performance and theoretical best laps (Ideal vs Actual)
        </p>
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        {/* Speed Trap Leaderboard */}
        <div className="lg:col-span-1">
          <div className="flex items-center gap-2 mb-4">
            <Gauge className="w-5 h-5 text-red-500" aria-hidden="true" />
            <h4 className="text-lg font-bold text-neutral-200">Top Speeds</h4>
          </div>
          <div className="bg-[#08090b] border border-white/10 rounded-xs overflow-hidden divide-y divide-white/[0.07]">
            {speedTraps && [...speedTraps].sort((a, b) => b.speed - a.speed).slice(0, 10).map((d, i) => {
              const percentage = (d.speed / maxSpeed) * 100;
              return (
                <div key={d.driver} className="relative flex items-center justify-between px-3 py-2 hover:bg-white/[0.03] transition-colors group z-0">
                  {/* Background Bar */}
                  <div 
                    className="absolute left-0 top-0 bottom-0 bg-red-600/10 -z-10 transition-[width] duration-300"
                    style={{ width: `${percentage}%` }}
                  />
                  
                  <div className="flex items-center gap-3">
                    <span className="w-5 text-center text-xs font-mono font-bold text-neutral-500">{i + 1}</span>
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-4 rounded-xs" style={{ backgroundColor: getDriverColor(d.driver, d.team_name) }} />
                      <span className="font-bold text-sm text-white">{d.driver}</span>
                    </div>
                  </div>
                  
                  <span className="font-mono text-sm font-black text-red-400 group-hover:text-red-300 transition-colors tabular-nums">
                    {d.speed} <span className="text-[11px] text-neutral-500 font-normal">km/h</span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Quick Insights / Track Records */}
          <div className="mt-6 sm:mt-8">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="w-5 h-5 text-yellow-500" aria-hidden="true" />
              <h4 className="text-lg font-bold text-neutral-200">Session Bests</h4>
            </div>
            <div className="bg-[#08090b] border border-white/10 rounded-xs overflow-hidden divide-y divide-white/[0.07]">
              {['s1', 's2', 's3'].map((sector, idx) => {
                const best = sectorMatrix?.find(d => d[`${sector}_purple`] === true);
                return (
                  <div key={sector} className="flex justify-between items-center px-4 py-3">
                    <div className="flex flex-col">
                      <span className="text-xs text-neutral-500 font-bold uppercase tracking-wider mb-1">Fastest Sector {idx + 1}</span>
                      {best ? (
                        <div className="flex items-center gap-2">
                          <span className="w-1.5 h-3 rounded-xs" style={{ backgroundColor: getDriverColor(best.driver, best.team_name) }} />
                          <span className="text-sm font-bold text-white">{best.driver}</span>
                        </div>
                      ) : <span className="text-sm text-neutral-500">-</span>}
                    </div>
                    {best && <span className="font-mono text-sm font-black text-purple-400 bg-purple-900/20 px-2 py-1 rounded-xs border border-purple-500/30 tabular-nums">{String(best[sector] ?? '-')}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Purple Sector Matrix */}
        <div className="lg:col-span-2 min-w-0">
          <div className="flex items-center gap-2 mb-4">
            <Timer className="w-5 h-5 text-purple-500" aria-hidden="true" />
            <h4 className="text-lg font-bold text-neutral-200">Sector Matrix</h4>
          </div>
          <div className="bg-[#08090b] border border-white/10 rounded-xs overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#0b0d10] text-neutral-400 text-[11px] font-mono font-black tracking-wider uppercase text-left border-b border-white/10 whitespace-nowrap">
                <tr>
                  <th scope="col" className="p-3 sm:p-4">Driver</th>
                  <th scope="col" className="p-3 sm:p-4 text-center">Sector 1</th>
                  <th scope="col" className="p-3 sm:p-4 text-center">Sector 2</th>
                  <th scope="col" className="p-3 sm:p-4 text-center">Sector 3</th>
                  <th scope="col" className="p-3 sm:p-4 text-right">Ideal Lap</th>
                  <th scope="col" className="p-3 sm:p-4 text-right">Actual Lap</th>
                  <th scope="col" className="p-3 sm:p-4 text-right">Delta (Lost)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {sectorMatrix && [...sectorMatrix].sort((a, b) => (Number(a.position) || 999) - (Number(b.position) || 999)).map((d: SectorMatrixEntry) => (
                  <tr key={d.driver} className="hover:bg-white/[0.03] transition-colors">
                    <td className="p-3 sm:p-4 whitespace-nowrap">
                      <div className="flex items-center gap-2 font-bold text-white">
                        <span className="w-1.5 h-4 rounded-xs" style={{ backgroundColor: getDriverColor(d.driver, d.team_name) }} />
                        {d.driver}
                      </div>
                    </td>
                    
                    {/* Sectors with Pills */}
                    <td className="p-3 sm:p-4 text-center whitespace-nowrap">
                      <span className={`inline-block px-2 py-1 rounded-xs text-xs font-mono font-bold border tabular-nums ${d.s1_purple ? 'bg-purple-900/30 text-purple-400 border-purple-500/50' : 'bg-[#0b0d10] text-neutral-300 border-white/10'}`}>
                        {d.s1}
                      </span>
                    </td>
                    <td className="p-3 sm:p-4 text-center whitespace-nowrap">
                      <span className={`inline-block px-2 py-1 rounded-xs text-xs font-mono font-bold border tabular-nums ${d.s2_purple ? 'bg-purple-900/30 text-purple-400 border-purple-500/50' : 'bg-[#0b0d10] text-neutral-300 border-white/10'}`}>
                        {d.s2}
                      </span>
                    </td>
                    <td className="p-3 sm:p-4 text-center whitespace-nowrap">
                      <span className={`inline-block px-2 py-1 rounded-xs text-xs font-mono font-bold border tabular-nums ${d.s3_purple ? 'bg-purple-900/30 text-purple-400 border-purple-500/50' : 'bg-[#0b0d10] text-neutral-300 border-white/10'}`}>
                        {d.s3}
                      </span>
                    </td>
                    
                    {/* Laps & Delta */}
                    <td className="p-3 sm:p-4 text-right font-mono text-xs text-blue-300/90 font-medium tabular-nums whitespace-nowrap">
                      {d.ideal_lap}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-mono text-xs text-white font-bold tabular-nums whitespace-nowrap">
                      {d.actual_lap}
                    </td>
                    <td className="p-3 sm:p-4 text-right whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-xs bg-red-900/20 text-red-400 border border-red-900/30 font-mono text-xs font-bold tabular-nums">
                        {d.potential_gain != null ? `+${d.potential_gain}s` : '-'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};


export { PracticeResultTable, QualifyingResultTable, SprintQualifyingResultTable, SprintResultTable, RaceResultTable, GridTable, TyreStrategyTable, SpeedSectorsTable };
