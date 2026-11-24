import React from 'react';
import { TelemetryFlatPoint } from '../../types/f1';
import TelemetryChart from './TelemetryChart';
import { Zap } from 'lucide-react';

export interface ThrottleChartProps {
  data: TelemetryFlatPoint[];
  drivers: string[];
  driverStyles: Record<string, { color: string; strokeDasharray?: string }>;
  setActiveDistance: (distance: number | null) => void;
  activeDistance?: number | null;
}

const THROTTLE_ICON = <Zap size={18} className="text-red-500 shrink-0" aria-hidden="true" />;
const THROTTLE_DOMAIN: [number, number] = [0, 105];

const ThrottleChart: React.FC<ThrottleChartProps> = ({
  data,
  drivers,
  driverStyles,
  setActiveDistance,
  activeDistance
}) => {
  return (
    <TelemetryChart
      title="Throttle Application"
      icon={THROTTLE_ICON}
      data={data}
      dataKeys="throttle_{drv}"
      domain={THROTTLE_DOMAIN}
      drivers={drivers}
      driverStyles={driverStyles}
      setActiveDistance={setActiveDistance}
      activeDistance={activeDistance}
    />
  );
};

export default React.memo(ThrottleChart);
