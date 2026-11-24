import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

export type ChampionshipPoint = { name: string; round: number } & Record<string, string | number>;
export type ChampionshipLine = { key: string; name: string; color: string };

interface ChampionshipWormCanvasProps {
  chartData: ChampionshipPoint[];
  lines: ChampionshipLine[];
  yDomainMax: number;
  viewMode: string;
}

const ChampionshipWormCanvas: React.FC<ChampionshipWormCanvasProps> = ({
  chartData,
  lines,
  yDomainMax,
  viewMode,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={chartData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
      <XAxis
        dataKey="name"
        stroke="rgba(255,255,255,0.15)"
        tick={{ fill: '#9ca3af', fontSize: 11, fontWeight: 700 }}
        tickMargin={15}
      />
      <YAxis
        stroke="rgba(255,255,255,0.15)"
        tick={{ fill: '#9ca3af', fontSize: 11, fontWeight: 700 }}
        domain={[0, yDomainMax]}
        tickFormatter={(val) => `${val} pts`}
        width={80}
      />
      <RechartsTooltip
        contentStyle={{
          backgroundColor: '#0b0d10',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: '2px',
          boxShadow: 'none',
          padding: '10px 12px',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          fontSize: '12px',
          fontWeight: 700,
        }}
        itemStyle={{ fontSize: '12px', paddingTop: '3px' }}
        labelStyle={{
          color: '#9ca3af',
          marginBottom: '6px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          paddingBottom: '4px',
        }}
        formatter={(value, name, props) => {
          const friendly = props?.payload?.[`${name}_name`];
          return [
            `${value} pts`,
            typeof friendly === 'string' && friendly ? friendly : name,
          ];
        }}
      />
      <Legend wrapperStyle={{ paddingTop: '20px' }} iconType="circle" />
      {lines.map((line, index) => (
        <Line
          key={line.key}
          type="monotone"
          dataKey={line.key}
          name={line.name}
          stroke={line.color}
          strokeWidth={viewMode === 'drivers' && index < 3 ? 4 : 2}
          dot={{ r: 4, fill: '#111', stroke: line.color, strokeWidth: 2 }}
          activeDot={{ r: 7, stroke: '#fff', strokeWidth: 2 }}
        />
      ))}
    </LineChart>
  </ResponsiveContainer>
);

export default ChampionshipWormCanvas;
