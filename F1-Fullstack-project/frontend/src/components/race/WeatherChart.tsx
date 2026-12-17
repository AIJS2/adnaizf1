import React from 'react';
import { Timer } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import EmptyState from '../ui/EmptyState';
import { safeMax, toNumber } from '../../utils/data';
import type { WeatherChartProps, WeatherSample } from '../../types/f1';

export const WeatherChart: React.FC<WeatherChartProps> = ({ weatherData }) => {
  if (!weatherData || weatherData.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={Timer}
          title="No weather data"
          description="Track and ambient weather samples have not been published for this session."
          compact
        />
      </div>
    );
  }

  const maxTrackTemp = safeMax(weatherData.map((d) => toNumber(d.track_temp)));
  const maxAirTemp = safeMax(weatherData.map((d) => toNumber(d.air_temp)));
  const hasRain = weatherData.some((d) => d.rainfall);
  const avgHumidity = Math.round(
    weatherData.reduce((acc: number, curr: WeatherSample) => acc + toNumber(curr.humidity), 0) /
      weatherData.length,
  );

  return (
    <div className="p-6">
      <h3 className="text-2xl font-black mb-6 tracking-tight text-chalk">
        Track Conditions Dashboard
      </h3>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/10 border border-white/10 rounded-xs overflow-hidden mb-6">
        <div className="bg-[#08090b] p-4 flex flex-col items-center justify-center text-center">
          <span className="text-neutral-400 text-[11px] font-mono uppercase font-bold tracking-wider mb-1">Max Track Temp</span>
          <span className="text-2xl font-mono font-black text-orange-500 tabular-nums">{maxTrackTemp.toFixed(1)}°C</span>
        </div>
        <div className="bg-[#08090b] p-4 flex flex-col items-center justify-center text-center">
          <span className="text-neutral-400 text-[11px] font-mono uppercase font-bold tracking-wider mb-1">Max Air Temp</span>
          <span className="text-2xl font-mono font-black text-green-500 tabular-nums">{maxAirTemp.toFixed(1)}°C</span>
        </div>
        <div className="bg-[#08090b] p-4 flex flex-col items-center justify-center text-center">
          <span className="text-neutral-400 text-[11px] font-mono uppercase font-bold tracking-wider mb-1">Avg Humidity</span>
          <span className="text-2xl font-mono font-black text-[#00AEEF] tabular-nums">{avgHumidity}%</span>
        </div>
        <div className={`p-4 flex flex-col items-center justify-center text-center ${hasRain ? 'bg-blue-950/30' : 'bg-[#08090b]'}`}>
          <span className="text-neutral-400 text-[11px] font-mono uppercase font-bold tracking-wider mb-1">Rainfall Status</span>
          <span className={`text-2xl font-mono font-black ${hasRain ? 'text-blue-400' : 'text-neutral-400'}`}>
            {hasRain ? 'RAIN DETECTED' : 'CLEAR'}
          </span>
        </div>
      </div>

      {/* Chart */}
      <div className="h-[380px] bg-[#08090b] rounded-xs p-4 border border-white/10">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={weatherData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#2a2a2a" vertical={false} />
            <XAxis
              dataKey="time_offset"
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              label={{
                value: 'Race Time (minutes)',
                position: 'bottom',
                fill: '#8b939f',
                fontSize: 12,
                offset: 10,
              }}
            />

            {/* Split Y-Axes */}
            <YAxis
              yAxisId="left"
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              label={{
                value: 'Temp (°C)',
                angle: -90,
                position: 'insideLeft',
                fill: '#8b939f',
                fontSize: 12,
                offset: 25,
              }}
              domain={['auto', 'auto']}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#8b939f"
              tick={{ fill: '#8b939f', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              label={{
                value: 'Humidity (%)',
                angle: 90,
                position: 'insideRight',
                fill: '#8b939f',
                fontSize: 12,
                offset: 15,
              }}
              domain={[0, 100]}
            />

            <RechartsTooltip
              contentStyle={{
                backgroundColor: '#0b0d10',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '2px',
                color: '#eef0f2',
              }}
              itemStyle={{ fontWeight: 'bold' }}
              labelFormatter={(lbl) => `Time Offset: ${lbl} mins`}
            />
            <Legend
              verticalAlign="top"
              height={40}
              iconType="circle"
              wrapperStyle={{ fontSize: '13px', fontWeight: '600', color: '#ccc' }}
            />

            <Line
              yAxisId="left"
              type="monotone"
              dataKey="track_temp"
              name="Track Temp"
              stroke="#ff7300"
              strokeWidth={3}
              dot={false}
              activeDot={{ r: 6, strokeWidth: 0, fill: '#ff7300' }}
              isAnimationActive={false}
            />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="air_temp"
              name="Air Temp"
              stroke="#387908"
              strokeWidth={3}
              dot={false}
              activeDot={{ r: 6, strokeWidth: 0, fill: '#387908' }}
              isAnimationActive={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="humidity"
              name="Humidity"
              stroke="#00AEEF"
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={false}
              activeDot={{ r: 5, strokeWidth: 0, fill: '#00AEEF' }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default React.memo(WeatherChart);
