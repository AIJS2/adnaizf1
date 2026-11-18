import React from 'react';

export const F1AmbientBackground: React.FC = () => {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden="true"
    >
      {/* Primary Pit Wall kerb red top illumination + subtle telemetry cyan horizon */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 82% 44% at 50% -4%, rgba(225, 6, 0, 0.075) 0%, transparent 70%), radial-gradient(ellipse 65% 38% at 88% 12%, rgba(0, 240, 255, 0.024) 0%, transparent 72%)',
        }}
      />
      {/* Masked race-engineering telemetry coordinate grid */}
      <div
        className="absolute inset-0 pit-grid-bg opacity-65"
        style={{
          maskImage:
            'radial-gradient(ellipse 90% 65% at 50% 18%, black 15%, transparent 80%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 90% 65% at 50% 18%, black 15%, transparent 80%)',
        }}
      />
      {/* Top Pit Wall telemetry hairline */}
      <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-red-600/35 to-transparent" />
    </div>
  );
};

export default F1AmbientBackground;
