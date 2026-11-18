import React, { useState, useEffect, useMemo } from 'react';

interface HeroCountdownProps {
  targetDate: string | Date;
  phase?: 'future' | 'race_day' | 'live';
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLive: boolean;
}

function computeTimeLeft(targetTimestamp: number): TimeLeft {
  if (!targetTimestamp) return { days: 0, hours: 0, minutes: 0, seconds: 0, isLive: false };
  const diff = targetTimestamp - Date.now();
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, isLive: true };
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / 1000 / 60) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    isLive: false,
  };
}

const HeroCountdown: React.FC<HeroCountdownProps> = ({ targetDate, phase = 'future' }) => {
  const targetTimestamp = useMemo(() => {
    if (!targetDate) return 0;
    const t = typeof targetDate === 'string' ? new Date(targetDate).getTime() : targetDate.getTime();
    return isNaN(t) ? 0 : t;
  }, [targetDate]);

  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => computeTimeLeft(targetTimestamp));

  useEffect(() => {
    if (!targetTimestamp) return;

    const calc = () => setTimeLeft(computeTimeLeft(targetTimestamp));
    calc();
    const interval = setInterval(calc, 1000);
    return () => clearInterval(interval);
  }, [targetTimestamp]);

  if (phase === 'live' || timeLeft.isLive) {
    return (
      <div className="inline-flex items-center gap-3 bg-emerald-500/12 border border-emerald-500/40 text-emerald-300 font-black italic px-4 py-2.5 rounded-lg text-sm shadow-[0_0_24px_-6px_rgba(16,185,129,0.4)]">
        <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        SESSION IS LIVE ON TRACK
      </div>
    );
  }

  const units = [
    { val: timeLeft.days, label: 'DAYS', accent: 'bg-red-600' },
    { val: timeLeft.hours, label: 'HRS', accent: 'bg-red-600/80' },
    { val: timeLeft.minutes, label: 'MIN', accent: 'bg-red-600/65' },
    { val: timeLeft.seconds, label: 'SEC', accent: 'bg-cyan-400/80' },
  ];

  return (
    <div
      className="flex items-stretch gap-1.5 sm:gap-2.5"
      role="timer"
      aria-label="Time until the session starts"
    >
      {units.map((item) => (
        <div
          key={item.label}
          className="relative overflow-hidden pit-panel hover:border-red-500/40 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 text-center min-w-[60px] sm:min-w-[74px] transition-colors"
        >
          <div className={`absolute top-0 left-0 right-0 h-[2px] ${item.accent}`} aria-hidden="true" />
          <div className="font-mono font-black text-2xl sm:text-3xl text-white leading-none sm:leading-tight tabular-nums telemetry-readout tracking-tight">
            {String(item.val).padStart(2, '0')}
          </div>
          <div className="text-[10px] font-mono tracking-[0.18em] text-neutral-400 font-bold mt-1.5 uppercase">
            {item.label}
          </div>
        </div>
      ))}
    </div>
  );
};

export default HeroCountdown;
