import React, { useEffect, useMemo, useState } from 'react';
import { RaceResultEntry, RaceSeriesPoint } from '../../types/f1';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { BarChart2, LineChart as LineChartIcon, ZoomIn } from 'lucide-react';
import EmptyState, { EMPTY_TABLE_MESSAGES } from '../ui/EmptyState';
import { hasItems } from '../../utils/data';
import { buildRaceDriverMeta } from '../../utils/raceChartMeta';

interface GapChartProps {
  gapChart?: RaceSeriesPoint[];
  results?: RaceResultEntry[];
}

const GapChartComponent: React.FC<GapChartProps> = ({ gapChart, results }) => {
  const activeKeys = useMemo(() => {
    const sample: RaceSeriesPoint | Record<string, unknown> =
      gapChart && gapChart[0] ? gapChart[0] : {};
    return Object.keys(sample).filter((k) => k !== 'lap');
  }, [gapChart]);

  const activeKeysSignature = activeKeys.join(',');
  const driverMeta = useMemo(() => buildRaceDriverMeta(results), [results]);

  const [selectedDrivers, setSelectedDrivers] = useState<string[]>(activeKeys);
  const [zoomFront, setZoomFront] = useState(false);

  useEffect(() => {
    setSelectedDrivers(activeKeysSignature ? activeKeysSignature.split(',') : []);
  }, [activeKeysSignature]);

  if (!hasItems(gapChart) || activeKeys.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={LineChartIcon}
          title={EMPTY_TABLE_MESSAGES.charts.title}
          description="Gap-to-leader data is generated once lap times have been recorded for this session."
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

  const selectTop5 = () => setSelectedDrivers(activeKeys.slice(0, 5));
  const selectAll = () => setSelectedDrivers(activeKeys);

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <div>
          <h3 className="text-2xl font-black tracking-tight text-chalk">
            Race Progression (Gap to Leader)
          </h3>
          <p className="text-xs text-neutral-400 mt-1">
            Analyze pace and gap variations across the race distance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={zoomFront}
            onClick={() => setZoomFront(!zoomFront)}
            className={`h-9 px-3 rounded-xs text-[11px] font-mono font-bold uppercase tracking-wider transition-colors flex items-center gap-2 border cursor-pointer ${
              zoomFront
                ? 'bg-red-600 text-white border-red-500'
                : 'bg-[#08090b] text-neutral-200 border-white/15 hover:border-white/30 hover:text-white'
            }`}
            title="Cap the gap at +30s to focus on the battle for the podium"
          >
            {zoomFront ? (
              <>
                <ZoomIn size={14} aria-hidden="true" />
                <span>Zoomed In (Front Pack)</span>
              </>
            ) : (
              <>
                <BarChart2 size={14} aria-hidden="true" />
                <span>Show All (Inc. Backmarkers)</span>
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
          <LineChart data={gapChart} margin={{ top: 10, right: 20, left: -10, bottom: 20 }}>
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
              domain={zoomFront ? ([0, 30] as [number, number]) : (['auto', 'auto'] as const)}
              allowDataOverflow={true}
              reversed={true}
              tickFormatter={(v) => `+${v}s`}
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <RechartsTooltip
              contentStyle={{ backgroundColor: '#0b0d10', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '2px', color: '#eef0f2' }}
              labelFormatter={(lbl) => `Lap ${lbl}`}
              formatter={(val, seriesName) => [`+${val}s`, String(seriesName ?? '')]}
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

export default React.memo(GapChartComponent);
