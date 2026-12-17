import React, { useEffect, useMemo, useState } from 'react';
import { RaceResultEntry, RaceSeriesPoint } from '../../types/f1';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { BarChart2, LineChart as LineChartIcon, ZoomIn } from 'lucide-react';
import EmptyState, { EMPTY_TABLE_MESSAGES } from '../ui/EmptyState';
import { formatLapTime, hasItems, toNumber } from '../../utils/data';
import { buildRaceDriverMeta } from '../../utils/raceChartMeta';

interface LapTimesChartProps {
  lapTimesChart?: RaceSeriesPoint[];
  results?: RaceResultEntry[];
}

const LapTimesChartComponent: React.FC<LapTimesChartProps> = ({ lapTimesChart, results }) => {
  const activeKeys = useMemo(() => {
    const sample: RaceSeriesPoint | Record<string, unknown> =
      lapTimesChart && lapTimesChart[0] ? lapTimesChart[0] : {};
    return Object.keys(sample).filter((k) => k !== 'lap');
  }, [lapTimesChart]);

  const activeKeysSignature = activeKeys.join(',');
  const driverMeta = useMemo(() => buildRaceDriverMeta(results), [results]);

  const [selectedDrivers, setSelectedDrivers] = useState<string[]>(activeKeys);
  const [filterOutliers, setFilterOutliers] = useState(true);

  useEffect(() => {
    setSelectedDrivers(activeKeysSignature ? activeKeysSignature.split(',') : []);
  }, [activeKeysSignature]);

  const toggleDriver = (drv: string) => {
    if (selectedDrivers.includes(drv)) {
      if (selectedDrivers.length > 1) {
        setSelectedDrivers(selectedDrivers.filter((d) => d !== drv));
      }
    } else {
      setSelectedDrivers([...selectedDrivers, drv]);
    }
  };

  const selectTop5 = () => setSelectedDrivers(activeKeys.slice(0, 5));
  const selectAll = () => setSelectedDrivers(activeKeys);

  let yDomain: [number | string, number | string] = ['dataMin', 'dataMax'];
  if (filterOutliers && hasItems(lapTimesChart)) {
    const values: number[] = [];
    lapTimesChart.forEach((row: RaceSeriesPoint) => {
      selectedDrivers.forEach((drv) => {
        const v = toNumber(row[drv], NaN);
        if (Number.isFinite(v)) values.push(v);
      });
    });
    const minTime = values.length ? Math.min(...values) : NaN;
    if (Number.isFinite(minTime)) {
      yDomain = [minTime, minTime * 1.15];
    }
  }

  if (!hasItems(lapTimesChart) || activeKeys.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={LineChartIcon}
          title={EMPTY_TABLE_MESSAGES.charts.title}
          description="Lap-time analysis needs completed laps, which become available once the session has run."
          className="min-h-[360px] rounded-xs border border-white/10 bg-[#08090b]"
        />
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <div>
          <h3 className="text-2xl font-black tracking-tight text-chalk">
            Lap Analysis (Lap Times)
          </h3>
          <p className="text-xs text-neutral-400 mt-1">
            Analyze individual lap times and pace consistency across the race
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={filterOutliers}
            onClick={() => setFilterOutliers(!filterOutliers)}
            className={`h-9 px-3 rounded-xs text-[11px] font-mono font-bold uppercase tracking-wider transition-colors flex items-center gap-2 border cursor-pointer ${
              filterOutliers
                ? 'bg-red-600 text-white border-red-500'
                : 'bg-[#08090b] text-neutral-200 border-white/15 hover:border-white/30 hover:text-white'
            }`}
            title="Filter out slow laps (e.g. pit stops) to zoom in on normal race pace"
          >
            {filterOutliers ? (
              <>
                <ZoomIn size={14} aria-hidden="true" />
                <span>Zoomed In (Race Pace)</span>
              </>
            ) : (
              <>
                <BarChart2 size={14} aria-hidden="true" />
                <span>Show All (Inc. Pit Stops)</span>
              </>
            )}
          </button>
          <div className="w-px h-6 bg-white/10 mx-1 hidden sm:block" aria-hidden="true" />
          <button
            type="button"
            onClick={selectTop5}
            className="h-9 px-3 rounded-xs bg-[#08090b] hover:bg-neutral-900 border border-white/15 hover:border-white/30 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            Top 5
          </button>
          <button
            type="button"
            onClick={selectAll}
            className="h-9 px-3 rounded-xs bg-[#08090b] hover:bg-neutral-900 border border-white/15 hover:border-white/30 text-[11px] font-mono font-bold uppercase tracking-wider text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            All Drivers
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
          <LineChart data={lapTimesChart ?? []} margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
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
              domain={yDomain}
              allowDataOverflow={true}
              tickFormatter={formatLapTime}
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <RechartsTooltip
              contentStyle={{ backgroundColor: '#0b0d10', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '2px', color: '#eef0f2' }}
              labelFormatter={(lbl) => `Lap ${lbl}`}
              formatter={(val, seriesName) => [formatLapTime(val as number | string), String(seriesName ?? '')]}
            />
            {selectedDrivers.map((drv) => {
              const meta = driverMeta[drv];
              const color = meta?.color || '#EF4444';
              return (
                <Line
                  key={drv}
                  type="monotone"
                  dataKey={drv}
                  name={meta?.name || drv}
                  stroke={color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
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

export default React.memo(LapTimesChartComponent);
