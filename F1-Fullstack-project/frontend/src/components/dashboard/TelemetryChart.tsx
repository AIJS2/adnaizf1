import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';
import { TelemetryFlatPoint } from '../../types/f1';

interface TelemetryChartProps {
  title: string;
  icon: React.ReactNode;
  data: TelemetryFlatPoint[];
  dataKeys: string;
  domain: [number | string | 'auto', number | string | 'auto'];
  drivers: string[];
  driverStyles: Record<string, { color: string; strokeDasharray?: string }>;
  setActiveDistance: (distance: number | null) => void;
  activeDistance?: number | null;
  unit?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: { name: string; value: number | string; dataKey: string }[];
  label?: string | number;
  driverStyles: Record<string, { color: string; strokeDasharray?: string }>;
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label, driverStyles }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0b0d10] border border-white/15 p-3.5 rounded-xs shadow-xl min-w-[200px]">
        <p className="text-neutral-400 text-xs font-mono font-bold mb-2.5 border-b border-white/10 pb-2 tabular-nums">
          Distance: {label}m
        </p>
        {payload.map((entry, index: number) => {
          const drv = entry.name;
          const style = driverStyles[drv] || { color: '#fff' };
          return (
            <div key={index} className="flex justify-between items-center mb-1 text-sm font-mono tabular-nums">
              <span className="font-bold flex items-center gap-2">
                <svg width="16" height="8" viewBox="0 0 16 8">
                  <line x1="0" y1="4" x2="16" y2="4" stroke={style.color} strokeWidth="3" strokeDasharray={style.strokeDasharray} />
                </svg>
                <span className="text-chalk">{drv}</span>
              </span>
              <span className="text-neutral-200 font-bold ml-4 tabular-nums">
                {Number(entry.value).toFixed(1)} {entry.dataKey.startsWith('speed') ? 'km/h' : entry.dataKey.startsWith('delta') ? 's' : '%'}
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
};

const TelemetryChart: React.FC<TelemetryChartProps> = ({
  title,
  icon,
  data,
  dataKeys,
  domain,
  drivers,
  driverStyles,
  setActiveDistance,
  activeDistance
}) => {
  return (
    <div className="pit-panel rounded-xs p-5 sm:p-6">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-base sm:text-lg font-black uppercase italic font-display tracking-tight text-chalk flex items-center gap-2 pr-1.5">
          {icon} {title}
        </h3>
        {activeDistance !== null && activeDistance !== undefined && (
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-xs bg-[#08090b] text-chalk border border-white/15 border-l-2 border-l-red-600 flex items-center gap-1.5 tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" aria-hidden="true" />
            TRACK {activeDistance.toLocaleString()} m
          </span>
        )}
      </div>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart 
            data={data} 
            margin={{ top: 5, right: 20, left: 0, bottom: 5 }}
            onMouseMove={(chartState: { activeLabel?: number | string } | null) => {
              if (chartState && chartState.activeLabel !== undefined) {
                const next = Number(chartState.activeLabel);
                if (Number.isFinite(next) && next !== activeDistance) {
                  setActiveDistance(next);
                }
              }
            }}
            onMouseLeave={() => {
              if (activeDistance !== null && activeDistance !== undefined) {
                setActiveDistance(null);
              }
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis dataKey="distance" stroke="#8b939f" tick={{fill: '#8b939f', fontSize: 11}} tickLine={false} axisLine={false} minTickGap={50} />
            <YAxis domain={domain} stroke="#8b939f" tick={{fill: '#8b939f', fontSize: 11}} tickLine={false} axisLine={false} width={40} />
            <RechartsTooltip content={<CustomTooltip driverStyles={driverStyles} />} />
            <Legend verticalAlign="top" height={36} iconType="plainline" wrapperStyle={{ fontSize: '12px', fontWeight: 700 }} />
            
            {drivers.map(drv => {
              const dataKey = dataKeys.replace('{drv}', drv);
              if (dataKeys.startsWith('delta') && drv === drivers[0]) return null;
              
              const style = driverStyles[drv] || { color: '#fff' };
              return (
                <Line 
                  key={drv}
                  type="monotone" 
                  dataKey={dataKey} 
                  name={drv}
                  stroke={style.color}
                  strokeWidth={2}
                  strokeDasharray={style.strokeDasharray}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              );
            })}
            {dataKeys.startsWith('delta') && <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />}
            {activeDistance !== null && activeDistance !== undefined && (
              <ReferenceLine
                x={activeDistance}
                stroke="#e10600"
                strokeWidth={1.5}
                strokeDasharray="4 2"
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default React.memo(TelemetryChart);
