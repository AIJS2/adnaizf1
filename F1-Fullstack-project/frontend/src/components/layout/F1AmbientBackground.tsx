import React from 'react';

export const F1AmbientBackground: React.FC = () => {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden="true"
      style={{
        background:
          'radial-gradient(ellipse 80% 42% at 50% 0%, rgba(225, 6, 0, 0.055) 0%, transparent 72%)',
      }}
    />
  );
};

export default F1AmbientBackground;
