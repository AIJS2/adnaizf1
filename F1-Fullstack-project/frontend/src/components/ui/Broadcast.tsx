import type { ReactNode } from 'react';

/** Skewed broadcast caption tab, like the labels on the F1 world feed. */
export function BroadcastTab({
  children,
  tone = 'red',
  className = '',
}: {
  children: ReactNode;
  tone?: 'red' | 'dark';
  className?: string;
}) {
  return (
    <span
      className={`bc-tab ${tone === 'red' ? 'bg-red-600 text-white' : 'bg-neutral-800 text-chalk'} ${className}`}
    >
      <span>{children}</span>
    </span>
  );
}

/** Chamfered panel with a hairline frame, drop shadow and a header strip. */
export function BroadcastPanel({
  tab,
  meta,
  children,
  className = '',
  label,
}: {
  tab: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <section aria-label={label} className={`bc-shadow ${className}`}>
      <div className="bc-frame">
        <div className="bc-panel">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 py-2.5 pl-5 pr-5">
            {tab}
            {meta && <span className="text-xs font-semibold tabular-nums text-neutral-400">{meta}</span>}
          </div>
          {children}
        </div>
      </div>
    </section>
  );
}
