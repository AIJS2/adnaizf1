import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts';

export type ChampionshipPoint = { name: string; round: number } & Record<string, string | number>;
export type ChampionshipLine = { key: string; name: string; color: string; dashed?: boolean };

interface ChampionshipWormCanvasProps {
  chartData: ChampionshipPoint[];
  lines: ChampionshipLine[];
  yDomainMax: number;
  viewMode: string;
}

type DotProps = { cx?: number; cy?: number; index?: number };

const ChampionshipWormCanvas: React.FC<ChampionshipWormCanvasProps> = ({
  chartData,
  lines,
  yDomainMax,
  viewMode,
}) => {
  const lastIndex = chartData.length - 1;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: 16, right: 24, left: 0, bottom: 8 }}>
        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis
          dataKey="name"
          stroke="rgba(255,255,255,0.12)"
          tick={{ fill: '#8b929c', fontSize: 11, fontWeight: 700 }}
          tickFormatter={(val: string) => String(val).replace('Round ', 'R')}
          tickMargin={10}
        />
        <YAxis
          stroke="rgba(255,255,255,0.12)"
          tick={{ fill: '#8b929c', fontSize: 11, fontWeight: 700 }}
          domain={[0, yDomainMax]}
          tickFormatter={(val) => `${val}`}
          width={48}
        />
        <RechartsTooltip
          cursor={{ stroke: 'rgba(225,6,0,0.6)', strokeWidth: 1 }}
          itemSorter={(item) => -Number(item.value ?? 0)}
          contentStyle={{
            backgroundColor: '#0b0d10',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: '0',
            boxShadow: 'none',
            padding: '10px 12px',
            fontSize: '12px',
            fontWeight: 700,
          }}
          itemStyle={{ fontSize: '12px', paddingTop: '2px', fontVariantNumeric: 'tabular-nums' }}
          labelStyle={{
            color: '#eef0f2',
            fontWeight: 900,
            fontStyle: 'italic',
            marginBottom: '6px',
            borderBottom: '2px solid #e10600',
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
        {lines.map((line, index) => (
          <Line
            key={line.key}
            type="monotone"
            dataKey={line.key}
            name={line.name}
            stroke={line.color}
            strokeWidth={viewMode === 'drivers' && index < 3 ? 3.5 : 2}
            strokeDasharray={line.dashed ? '7 5' : undefined}
            strokeLinecap="round"
            dot={(props: DotProps) =>
              props.index === lastIndex && props.cx != null && props.cy != null ? (
                <circle
                  key={`${line.key}-end`}
                  cx={props.cx}
                  cy={props.cy}
                  r={5}
                  fill={line.color}
                  stroke="#0b0d10"
                  strokeWidth={2}
                />
              ) : (
                <g key={`${line.key}-${props.index ?? 0}`} />
              )
            }
            activeDot={{ r: 6, stroke: '#fff', strokeWidth: 2 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
};

export default ChampionshipWormCanvas;
