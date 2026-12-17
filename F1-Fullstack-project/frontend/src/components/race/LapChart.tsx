import React, { useEffect, useMemo, useState } from 'react';
import { RaceResultEntry, RaceSeriesPoint } from '../../types/f1';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { LineChart as LineChartIcon } from 'lucide-react';
import EmptyState, { EMPTY_TABLE_MESSAGES } from '../ui/EmptyState';
import { hasItems } from '../../utils/data';
import { buildRaceDriverMeta } from '../../utils/raceChartMeta';

interface LapChartProps {
  lapChart?: RaceSeriesPoint[];
  results?: RaceResultEntry[];
}

const LapChartComponent: React.FC<LapChartProps> = ({ lapChart, results }) => {
  const activeKeys = useMemo(() => {
    const sample: RaceSeriesPoint | Record<string, unknown> =
      lapChart && lapChart[0] ? lapChart[0] : {};
    return Object.keys(sample).filter((k) => k !== 'lap');
  }, [lapChart]);

  const activeKeysSignature = activeKeys.join(',');
  const driverMeta = useMemo(() => buildRaceDriverMeta(results), [results]);

  const [selectedDrivers, setSelectedDrivers] = useState<string[]>(activeKeys);

  useEffect(() => {
    setSelectedDrivers(activeKeysSignature ? activeKeysSignature.split(',') : []);
  }, [activeKeysSignature]);

  if (!hasItems(lapChart) || activeKeys.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={LineChartIcon}
          title={EMPTY_TABLE_MESSAGES.charts.title}
          description="Position data is recorded lap by lap and becomes available once the race has run."
          className="min-h-[360px] rounded-xs border border-white/10 bg-[#08090b]"
        />
      </div>
    );
  }

  const toggleDriver = (drv: string) => {
    if (selectedDrivers.includes(drv)) {
      if (selectedDrivers.length > 1) {
        setSelectedDrivers(selectedDrivers.filter((d) => d !== drv));
      }
    } else {
      setSelectedDrivers([...selectedDrivers, drv]);
    }
  };

  const selectTop10 = () => setSelectedDrivers(activeKeys.slice(0, 10));
  const selectAll = () => setSelectedDrivers(activeKeys);
  const clearAll = () => setSelectedDrivers([]);

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <div>
          <h3 className="text-2xl font-black tracking-tight text-chalk">
            Lap-by-Lap Position Chart
          </h3>
          <p className="text-xs text-neutral-400 mt-1">
            Track positional changes, overtakes, and pit stops from Lap 1 to {lapChart?.length ?? 0}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectTop10}
            className="h-9 px-3 rounded-xs bg-[#08090b] hover:bg-neutral-900 border border-white/15 hover:border-white/30 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            Top 10
          </button>
          <button
            type="button"
            onClick={selectAll}
            className="h-9 px-3 rounded-xs bg-[#08090b] hover:bg-neutral-900 border border-white/15 hover:border-white/30 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            All
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="h-9 px-3 rounded-xs bg-red-950/40 hover:bg-red-900/40 border border-red-500/35 text-[11px] font-mono font-bold uppercase tracking-wider text-red-300 transition-colors cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-6 max-h-32 overflow-y-auto p-2.5 bg-[#08090b] rounded-xs border border-white/10">
        {activeKeys.map((drv) => {
          const isSelected = selectedDrivers.includes(drv);
          const meta = driverMeta[drv];
          const color = meta?.color || '#888888';
          return (
            <button
              key={drv}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggleDriver(drv)}
              className={`h-8 px-2.5 rounded-xs text-xs font-mono font-bold transition-colors flex items-center gap-1.5 border cursor-pointer ${
                isSelected
                  ? 'bg-neutral-800 text-white border-white/30'
                  : 'bg-[#0b0d10] text-neutral-400 border-white/10 hover:text-white hover:border-white/25'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
              {drv}
            </button>
          );
        })}
      </div>

      <div className="h-[460px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={lapChart} margin={{ top: 10, right: 20, left: -10, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
            <XAxis
              dataKey="lap"
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              label={{ value: 'Race Lap Number', position: 'insideBottom', fill: '#8b939f', fontSize: 11, offset: -10 }}
            />
            <YAxis
              domain={[1, 20]}
              reversed={true}
              ticks={[1, 3, 5, 10, 15, 20]}
              tickFormatter={(v) => `P${v}`}
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <RechartsTooltip
              contentStyle={{ backgroundColor: '#0b0d10', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '2px', color: '#eef0f2' }}
              labelFormatter={(lbl) => `Lap ${lbl}`}
              formatter={(val, seriesName) => [`P${val}`, String(seriesName ?? '')]}
            />
            {selectedDrivers.map((drv) => {
              const meta = driverMeta[drv];
              const color = meta?.color || '#EF4444';
              return (
                <Line
                  key={drv}
                  type="linear"
                  dataKey={drv}
                  name={meta?.name || drv}
                  stroke={color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 5, stroke: '#fff', strokeWidth: 1.5 }}
                  connectNulls={true}
                  isAnimationActive={false}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default React.memo(LapChartComponent);
