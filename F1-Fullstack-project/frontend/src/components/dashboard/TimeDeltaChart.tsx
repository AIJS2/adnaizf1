import React from 'react';
import { TelemetryFlatPoint } from '../../types/f1';
import TelemetryChart from './TelemetryChart';
import { TrendingUp } from 'lucide-react';

export interface TimeDeltaChartProps {
  data: TelemetryFlatPoint[];
  drivers: string[];
  driverStyles: Record<string, { color: string; strokeDasharray?: string }>;
  setActiveDistance: (distance: number | null) => void;
  activeDistance?: number | null;
}

const DELTA_ICON = <TrendingUp size={18} className="text-red-500 shrink-0" aria-hidden="true" />;
const AUTO_DOMAIN: [string, string] = ['auto', 'auto'];

const TimeDeltaChart: React.FC<TimeDeltaChartProps> = ({
  data,
  drivers,
  driverStyles,
  setActiveDistance,
  activeDistance
}) => {
  // If only 1 driver is selected, time delta doesn't make sense
  if (drivers.length <= 1) return null;

  return (
    <TelemetryChart
      title={`Time Delta (to ${drivers[0]})`}
      icon={DELTA_ICON}
      data={data}
      dataKeys="delta_{drv}"
      domain={AUTO_DOMAIN}
      drivers={drivers}
      driverStyles={driverStyles}
      setActiveDistance={setActiveDistance}
      activeDistance={activeDistance}
    />
  );
};

export default React.memo(TimeDeltaChart);
