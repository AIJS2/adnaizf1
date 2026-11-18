import React from 'react';
import { TelemetryFlatPoint } from '../../types/f1';
import TelemetryChart from './TelemetryChart';
import { Gauge } from 'lucide-react';

export interface SpeedChartProps {
  data: TelemetryFlatPoint[];
  drivers: string[];
  driverStyles: Record<string, { color: string; strokeDasharray?: string }>;
  setActiveDistance: (distance: number | null) => void;
  activeDistance?: number | null;
}

const SPEED_ICON = <Gauge className="text-blue-500" />;
const AUTO_DOMAIN: [string, string] = ['auto', 'auto'];

const SpeedChart: React.FC<SpeedChartProps> = ({
  data,
  drivers,
  driverStyles,
  setActiveDistance,
  activeDistance
}) => {
  return (
    <TelemetryChart
      title="Speed Profile"
      icon={SPEED_ICON}
      data={data}
      dataKeys="speed_{drv}"
      domain={AUTO_DOMAIN}
      drivers={drivers}
      driverStyles={driverStyles}
      setActiveDistance={setActiveDistance}
      activeDistance={activeDistance}
      unit="km/h"
    />
  );
};

export default React.memo(SpeedChart);
