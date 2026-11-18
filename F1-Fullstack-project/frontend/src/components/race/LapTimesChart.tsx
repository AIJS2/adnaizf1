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
          className="min-h-[400px] rounded-lg border border-neutral-800 bg-neutral-900/30"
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
            className={`min-h-9 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-2 border ${
              filterOutliers
                ? 'bg-blue-900/40 text-blue-300 border-blue-500/30'
                : 'bg-neutral-800 text-neutral-300 border-neutral-700'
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
          <div className="w-px h-6 bg-neutral-800 mx-1 hidden sm:block" aria-hidden="true" />
          <button
            type="button"
            onClick={selectTop5}
            className="min-h-9 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-bold rounded-lg text-neutral-200 transition-colors"
          >
            Top 5
          </button>
          <button
            type="button"
            onClick={selectAll}
            className="min-h-9 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-bold rounded-lg text-neutral-200 transition-colors"
          >
            All Drivers
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-6 max-h-32 overflow-y-auto p-2 bg-neutral-950/60 rounded-md border border-neutral-800">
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
              className={`min-h-9 px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-ui flex items-center gap-1.5 border ${
                isSelected
                  ? 'bg-neutral-900 text-white border-neutral-600 shadow-sm'
                  : 'bg-neutral-950/60 text-neutral-300 border-neutral-800 hover:text-white hover:border-neutral-600'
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
              contentStyle={{ backgroundColor: 'rgba(15,15,15,0.95)', border: '1px solid #333', borderRadius: '12px', color: '#fff' }}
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
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default LapTimesChartComponent;
