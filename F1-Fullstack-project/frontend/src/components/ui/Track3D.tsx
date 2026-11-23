import React from 'react';

type TrackTone = 'red' | 'cyan' | 'amber';

interface Track3DProps {
  children: React.ReactNode;
  className?: string;
  /** Preserved for call-site compatibility; matte theme renders neutral elevation. */
  tone?: TrackTone;
  /** Backwards tilt in degrees. Lower values keep telemetry labels readable. */
  tilt?: number;
  /** When false the map does not react to hover (used by interactive maps). */
  interactive?: boolean;
  /** Render a flat, filter-free map. Used by interactive/streaming maps. */
  flat?: boolean;
}

/**
 * Track3D renders a tilted or flat circuit frame without ambient glow halos or scanlines.
 * The artwork itself is never duplicated, so SVG ids and internal refs stay unique.
 */
export function Track3D({
  children,
  className = '',
  tilt = 14,
  interactive = true,
  flat = false,
}: Track3DProps) {
  const style = {
    '--track3d-tilt': `${tilt}deg`,
  } as React.CSSProperties;

  return (
    <div
      className={`track3d ${interactive ? 'track3d--interactive' : ''} ${flat ? 'track3d--flat' : ''} ${className}`.trim()}
      style={style}
    >
      <div className="track3d__pivot">
        <div className="track3d__art">{children}</div>
      </div>
    </div>
  );
}

export default Track3D;
