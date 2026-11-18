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
      <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
      <XAxis
        dataKey="name"
        stroke="#666"
        tick={{ fill: '#888', fontSize: 12, fontWeight: 700 }}
        tickMargin={15}
      />
      <YAxis
        stroke="#666"
        tick={{ fill: '#888', fontSize: 12, fontWeight: 700 }}
        domain={[0, yDomainMax]}
        tickFormatter={(val) => `${val} pts`}
        width={80}
      />
      <RechartsTooltip
        contentStyle={{
          backgroundColor: 'rgba(20, 20, 20, 0.95)',
          borderColor: '#333',
          borderRadius: '16px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
          padding: '12px 16px',
          fontWeight: 'bold',
        }}
        itemStyle={{ fontSize: '13px', paddingTop: '4px' }}
        labelStyle={{
          color: '#aaa',
          marginBottom: '8px',
          borderBottom: '1px solid #333',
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
