import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { formatPoints, roundPoints } from '../../utils/data';

export interface AnimatedNumberProps {
  value: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  duration = 500,
  decimals,
  prefix = '',
  suffix = '',
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const currentRef = useRef<number>(value);

  useEffect(() => {
    if (
      shouldReduceMotion ||
      typeof window === 'undefined' ||
      (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test')
    ) {
      currentRef.current = value;
      setDisplayValue(value);
      return;
    }

    let startTimestamp: number | null = null;
    const startValue = currentRef.current;
    const diff = value - startValue;

    if (diff === 0) return;

    let frameId: number;

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / duration, 1);
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const current = startValue + diff * easeOut;

      currentRef.current = current;
      setDisplayValue(current);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = value;
        setDisplayValue(value);
      }
    };

    frameId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [value, duration, shouldReduceMotion]);

  const renderedNumber =
    typeof decimals === 'number'
      ? displayValue.toFixed(decimals)
      : Number.isInteger(roundPoints(value))
        ? Math.round(displayValue).toString()
        : formatPoints(displayValue);
  const formatted = `${prefix}${renderedNumber}${suffix}`;

  return <span className={className}>{formatted}</span>;
};

export default AnimatedNumber;
