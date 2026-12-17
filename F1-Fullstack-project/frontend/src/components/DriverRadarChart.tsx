import { memo, useMemo } from 'react';
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip as RechartsTooltip, Legend } from 'recharts';
import { Radar as RadarIcon } from 'lucide-react';
import { getDriverColor } from '../data/teamData';
import type { NumericString } from '../types/f1';
import EmptyState from './ui/EmptyState';
import { toNumber } from '../utils/data';

interface RadarTeammate {
  name: string;
  points?: NumericString;
}

/**
 * The driver-profile slice the radar chart consumes. Stat fields arrive as
 * `NumericString` from the backend, so they are coerced with `Number()` inside
 * the chart rather than at every call site.
 */
interface RadarDriverProfile {
  name: string;
  team: string;
  points?: NumericString;
  poles?: NumericString;
  wins?: NumericString;
  podiums?: NumericString;
  dnfs?: NumericString;
  avg_finish?: NumericString | null;
  teammate?: RadarTeammate | null;
}

interface RadarChartPoint {
  subject: string;
  A: number;
  B: number;
  fullMark: number;
}

interface DriverRadarChartProps {
  profile1: RadarDriverProfile | null | undefined;
  profile2: RadarDriverProfile | null | undefined;
  color1?: string;
  color2?: string;
}

const DriverRadarChart: React.FC<DriverRadarChartProps> = ({ profile1, profile2, color1: customColor1, color2: customColor2 }) => {
  const chartData = useMemo<RadarChartPoint[]>(() => {
    if (!profile1 || !profile2) return [];

    const calculateAttributes = (profile: RadarDriverProfile): Record<string, number> => {
      // Coerce the NumericString payload fields once, up front. toNumber
      // treats "" / null / non-numeric as 0 rather than NaN, so a driver with
      // no stat data plots the floor instead of producing a NaN vertex.
      const points = toNumber(profile.points);
      const poles = toNumber(profile.poles);
      const wins = toNumber(profile.wins);
      const podiums = toNumber(profile.podiums);
      const dnfs = toNumber(profile.dnfs);
      const teammatePoints = toNumber(profile.teammate?.points);

      // 1. Pace: based on poles and avg_finish
      const avgF = profile.avg_finish == null ? 10 : toNumber(profile.avg_finish, 10);
      const pace = 60 + (poles * 3.5) + ((20 - avgF) * 1.8);

      // 2. Racecraft: based on wins and podiums
      const racecraft = 65 + (wins * 4) + (podiums * 2);

      // 3. Consistency: penalize DNFs, reward low avg_finish
      const consistency = 95 - (dnfs * 8) - (avgF * 1.5);

      // 4. Domination: Points relative to teammate
      let domination = 70;
      if (profile.teammate && points + teammatePoints > 0) {
        const totalTeamPts = points + teammatePoints;
        const ratio = points / totalTeamPts; // 0 to 1
        domination = 40 + (ratio * 60);
      } else if (points > 0) {
        domination = 95;
      }

      // 5. Impact: based on total points (assume 400 is dominant season for scaling)
      const impact = 60 + (points / 400) * 40;

      const clamp = (val: number): number => Math.min(99, Math.max(40, Math.round(val)));

      return {
        Pace: clamp(pace),
        Racecraft: clamp(racecraft),
        Consistency: clamp(consistency),
        Domination: clamp(domination),
        Impact: clamp(impact)
      };
    };

    const attrs1 = calculateAttributes(profile1);
    const attrs2 = calculateAttributes(profile2);

    const categories: Array<keyof ReturnType<typeof calculateAttributes>> = ['Pace', 'Racecraft', 'Consistency', 'Domination', 'Impact'];

    return categories.map(cat => ({
      subject: cat,
      A: attrs1[cat],
      B: attrs2[cat],
      fullMark: 100
    }));
  }, [profile1, profile2]);

  if (!profile1 || !profile2) {
    return (
      <div className="bg-[#08090b] border border-white/10 rounded-xs p-6 h-full flex flex-col justify-center">
        <EmptyState
          icon={RadarIcon}
          title="No driver comparison available"
          description="Select two drivers with season data to compare their attributes."
          className="min-h-[300px]"
        />
      </div>
    );
  }

  const color1 = customColor1 || getDriverColor(profile1.name, profile1.team);
  const color2 = customColor2 || getDriverColor(profile2.name, profile2.team, color1 === getDriverColor(profile2.name, profile2.team));

  return (
    <div className="bg-[#08090b] border border-white/10 rounded-xs p-5 h-full flex flex-col">
      <div className="flex flex-col items-center justify-center mb-4">
        <h3 className="text-base sm:text-lg font-black uppercase italic font-display tracking-tight text-chalk pr-1.5">
          Driver Attributes Radar
        </h3>
        <p className="text-xs text-neutral-400 text-center max-w-sm mt-1">
          Calculated rating based on Pace, Racecraft, Consistency, Teammate Domination, and Overall Impact this season.
        </p>
      </div>

      <div className="h-[380px] w-full shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart cx="50%" cy="50%" outerRadius="75%" data={chartData}>
            <PolarGrid stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
            <PolarAngleAxis
              dataKey="subject"
              tick={{ fill: '#a7adb6', fontSize: 11, fontWeight: 700 }}
            />
            <PolarRadiusAxis
              angle={90}
              domain={[40, 100]}
              tick={false}
              axisLine={false}
            />
            <Radar
              name={profile1.name}
              dataKey="A"
              stroke={color1}
              strokeWidth={2.5}
              fill={color1}
              fillOpacity={0.28}
              isAnimationActive={false}
            />
            <Radar
              name={profile2.name}
              dataKey="B"
              stroke={color2}
              strokeWidth={2.5}
              fill={color2}
              fillOpacity={0.28}
              isAnimationActive={false}
            />
            <RechartsTooltip
              contentStyle={{
                backgroundColor: '#0b0d10',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: '2px',
                padding: '10px 12px',
                boxShadow: 'none',
              }}
              itemStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '4px' }}
              labelStyle={{ color: '#eef0f2', fontWeight: 900, textTransform: 'uppercase', fontSize: '11px', marginBottom: '4px' }}
            />
            <Legend
              wrapperStyle={{ paddingTop: '16px', fontSize: '12px', fontWeight: 700 }}
              iconType="plainline"
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* Attribute edge strip: vertical rows stretch to absorb the height of
          the taller metrics column, so the radar card never leaves a hole. */}
      <div className="mt-3 flex flex-1 flex-col divide-y divide-white/[0.07] border border-white/10 rounded-xs overflow-hidden bg-[#0b0d10]">
        {chartData.map((point) => {
          const aWins = point.A >= point.B;
          const edge = Math.abs(point.A - point.B);
          const edgeName = aWins
            ? (profile1.name || '').split(' ').pop()
            : (profile2.name || '').split(' ').pop();
          return (
            <div
              key={point.subject}
              className="flex min-h-[56px] flex-1 flex-col justify-center px-3.5 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-widest">
                <span className="truncate text-neutral-400">{point.subject}</span>
                <span className="shrink-0 font-mono tabular-nums">
                  <span style={{ color: color1 }}>{point.A}</span>
                  <span className="text-neutral-500"> / </span>
                  <span style={{ color: color2 }}>{point.B}</span>
                  <span className="ml-2 font-bold" style={{ color: aWins ? color1 : color2 }}>
                    {edgeName} +{edge}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 space-y-1">
                <div className="h-1.5 overflow-hidden rounded-none bg-[#13161b]">
                  <div
                    className="h-full rounded-none transition-[width] duration-500"
                    style={{ width: `${point.A}%`, backgroundColor: color1 }}
                  />
                </div>
                <div className="h-1.5 overflow-hidden rounded-none bg-[#13161b]">
                  <div
                    className="h-full rounded-none transition-[width] duration-500"
                    style={{ width: `${point.B}%`, backgroundColor: color2 }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default memo(DriverRadarChart);
