import { useState } from 'react';
import { Disc } from 'lucide-react';
import type { LiveTimingLine, LiveTimingStint } from '../../types/f1';
import { getTyreVisualSpec } from '../../utils/tyreCompound';

interface TyreStrategyProps {
  timingData: LiveTimingLine[];
}

function resolveStints(driver: LiveTimingLine): LiveTimingStint[] {
  if (driver.stints && driver.stints.length > 0) {
    return driver.stints;
  }
  const code = driver.tyre || driver.tyre_compound || '?';
  return [
    {
      tyre: code,
      compound: driver.tyre_compound,
      laps: driver.tyre_age ?? 0,
      new: driver.tyre_new ?? undefined,
    },
  ];
}

export default function TyreStrategy({ timingData }: TyreStrategyProps) {
  const [showAll, setShowAll] = useState(false);
  const rows = timingData || [];
  const visibleDrivers = showAll ? rows : rows.slice(0, 8);

  return (
    <section
      aria-label="Tyre Stint Strategy"
      className="pit-panel rounded-2xl p-4 sm:p-5 relative overflow-hidden flex flex-col"
    >
      <div className="h-0.5 w-full bg-red-600 absolute top-0 left-0 right-0" aria-hidden="true" />

      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-[11px] font-mono text-neutral-200 uppercase font-black tracking-widest flex items-center gap-2">
          <Disc size={14} className="text-red-500" aria-hidden="true" />
          Tyre Stint History
        </h3>
        {rows.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded-sm border border-white/15 bg-neutral-900 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-300 hover:border-red-500/50 hover:text-white transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
          >
            {showAll ? 'Top 8' : `All ${rows.length}`}
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {visibleDrivers.length > 0 ? (
          visibleDrivers.map((driver) => {
            const stints = resolveStints(driver);
            const activeSpec = getTyreVisualSpec(driver.tyre || driver.tyre_compound);
            const totalStintLaps = Math.max(
              1,
              stints.reduce((acc, s) => acc + Math.max(1, s.laps || 0), 0),
            );

            return (
              <div
                key={driver.driver}
                data-testid={`stint-history-${driver.driver}`}
                className="rounded-lg border border-white/10 bg-tarmac/90 px-3 py-2 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-4 text-neutral-400 font-mono font-black tabular-nums">
                      {driver.position}
                    </span>
                    <span className="text-chalk font-mono font-black tracking-wide">
                      {driver.driver}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-black ${activeSpec.bgClass} ${activeSpec.textClass}`}
                      title={activeSpec.label}
                    >
                      {activeSpec.code}
                    </span>
                    {driver.tyre_new === true && (
                      <span className="rounded-xs border border-emerald-500/40 bg-emerald-500/15 px-1 py-px text-[9px] font-mono font-black uppercase tracking-wider text-emerald-300">
                        NEW
                      </span>
                    )}
                    {driver.tyre_new === false && (
                      <span className="rounded-xs border border-neutral-700 bg-neutral-900 px-1 py-px text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-400">
                        USED
                      </span>
                    )}
                  </div>
                  <span className="text-neutral-300 font-mono tabular-nums font-semibold">
                    {driver.tyre_age ?? 0}L · {driver.pits ?? 0} {driver.pits === 1 ? 'stop' : 'stops'}
                  </span>
                </div>

                <div className="flex items-center gap-1 w-full">
                  {stints.map((stint, sIdx) => {
                    const spec = getTyreVisualSpec(stint.tyre || stint.compound);
                    const widthPct = Math.max(14, Math.round((Math.max(1, stint.laps || 1) / totalStintLaps) * 100));
                    return (
                      <div
                        key={`${driver.driver}-stint-${sIdx}`}
                        style={{ width: `${widthPct}%` }}
                        title={`${spec.label}${stint.new === false ? ' (Used)' : ''}: ${stint.laps} laps`}
                        className="flex flex-col gap-0.5 min-w-[34px]"
                      >
                        <div className={`h-1.5 w-full rounded-xs ${spec.bgClass}`} />
                        <span className="text-[9px] font-mono font-bold text-neutral-400 tabular-nums truncate">
                          {spec.code} {stint.laps}L
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        ) : (
          <div className="text-neutral-400 text-xs font-mono text-center py-4">
            Waiting for stint data...
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono font-bold text-neutral-400">
        {(['S', 'M', 'H', 'I', 'W'] as const).map((code) => {
          const spec = getTyreVisualSpec(code);
          return (
            <span key={code} className="inline-flex items-center gap-1">
              <span className={`w-2.5 h-2.5 rounded-full ${spec.bgClass}`} aria-hidden="true" />
              {spec.label}
            </span>
          );
        })}
      </div>
    </section>
  );
}
