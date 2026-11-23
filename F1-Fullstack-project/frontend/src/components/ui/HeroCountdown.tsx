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
      <div className="inline-flex items-center gap-2.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-black italic px-4 py-2 rounded-xs text-sm">
        <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
        SESSION IS LIVE ON TRACK
      </div>
    );
  }

  const units = [
    { val: timeLeft.days, label: 'DAYS' },
    { val: timeLeft.hours, label: 'HRS' },
    { val: timeLeft.minutes, label: 'MIN' },
    { val: timeLeft.seconds, label: 'SEC' },
  ];

  return (
    <div
      className="inline-flex items-stretch border border-white/10 bg-[#0b0d10] rounded-xs divide-x divide-white/10"
      role="timer"
      aria-label="Time until the session starts"
    >
      {units.map((item) => (
        <div
          key={item.label}
          className="px-3 py-2.5 sm:px-4 sm:py-3 text-center min-w-[60px] sm:min-w-[72px]"
        >
          <div className="font-mono font-black text-2xl sm:text-3xl text-white leading-none sm:leading-tight tabular-nums telemetry-readout tracking-tight">
            {String(item.val).padStart(2, '0')}
          </div>
          <div className="text-[10px] font-mono tracking-[0.18em] text-neutral-400 font-bold mt-1 uppercase">
            {item.label}
          </div>
        </div>
      ))}
    </div>
  );
};

export default HeroCountdown;
