import React, { useState, useEffect, useCallback } from 'react';

interface CountdownTimerProps {
  targetDate: string | Date;
}

interface TimeLeft {
  HARI?: number;
  JAM?: number;
  MENIT?: number;
  DETIK?: number;
}

const UNIT_LABEL: Record<keyof TimeLeft, string> = {
  HARI: 'days',
  JAM: 'hrs',
  MENIT: 'min',
  DETIK: 'sec',
};

const CountdownTimer: React.FC<CountdownTimerProps> = ({ targetDate }) => {
  const targetTimestamp =
    targetDate instanceof Date ? targetDate.getTime() : new Date(targetDate).getTime();

  const calculateTimeLeft = useCallback((): TimeLeft => {
    const difference = targetTimestamp - Date.now();

    if (isNaN(difference) || difference <= 0) return {};

    return {
      HARI: Math.floor(difference / (1000 * 60 * 60 * 24)),
      JAM: Math.floor((difference / (1000 * 60 * 60)) % 24),
      MENIT: Math.floor((difference / 1000 / 60) % 60),
      DETIK: Math.floor((difference / 1000) % 60),
    };
  }, [targetTimestamp]);

  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => calculateTimeLeft());

  useEffect(() => {
    setTimeLeft(calculateTimeLeft());
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);

    return () => clearInterval(timer);
  }, [calculateTimeLeft]);

  if (!Object.keys(timeLeft).length) {
    return (
      <span className="inline-flex items-center gap-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/35 px-3.5 py-1.5 text-base sm:text-lg font-black italic text-emerald-400">
        <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        RACE IS LIVE!
      </span>
    );
  }

  const timeKeys = Object.keys(timeLeft) as Array<keyof TimeLeft>;

  return (
    <div
      className="flex items-center gap-1.5 sm:gap-2"
      role="timer"
      aria-label="Time until the next session"
    >
      {timeKeys.map((interval, index) => (
        <React.Fragment key={interval}>
          <div className="relative overflow-hidden rounded-lg bg-neutral-900/85 border border-white/10 px-2.5 py-2 flex flex-col items-center min-w-12 sm:min-w-14 shadow-inner">
            <span
              className={`absolute inset-x-0 top-0 h-[2px] ${
                interval === 'DETIK' ? 'bg-cyan-400/80' : 'bg-red-600/80'
              }`}
              aria-hidden="true"
            />
            <span className="text-2xl sm:text-3xl font-mono font-black text-chalk leading-none tabular-nums telemetry-readout">
              {String(timeLeft[interval] ?? 0).padStart(2, '0')}
            </span>
            <span
              className="mt-1 text-[10px] font-mono uppercase tracking-[0.16em] font-bold text-neutral-400"
              aria-hidden="true"
            >
              {UNIT_LABEL[interval]}
            </span>
          </div>
          {index < timeKeys.length - 1 && (
            <span
              className="text-lg sm:text-xl font-mono font-bold leading-none text-red-500/70 select-none"
              aria-hidden="true"
            >
              :
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

export default CountdownTimer;
