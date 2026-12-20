import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, ChevronRight, X } from 'lucide-react';
import type { IncidentDetail } from '../../types/f1';

interface IncidentBreakdownModalProps {
  kind: 'dnf' | 'dns';
  incidents: IncidentDetail[];
  onClose: () => void;
  year?: number;
  showDriver?: boolean;
}

const IncidentBreakdownModal = ({
  kind,
  incidents,
  onClose,
  year = new Date().getFullYear(),
  showDriver = false,
}: IncidentBreakdownModalProps) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prevActive = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      prevActive?.focus?.();
    };
  }, [onClose]);

  const isDnf = kind === 'dnf';
  const title = isDnf ? 'DNF Breakdown' : 'DNS Breakdown';
  const subtitle = isDnf ? 'Did Not Finish incidents' : 'Did Not Start incidents';
  const Icon = isDnf ? AlertTriangle : Ban;
  const accentText = isDnf ? 'text-red-400' : 'text-orange-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className={`w-full max-w-2xl max-h-[80vh] flex flex-col bg-[#0b0d10] border border-white/15 border-l-2 ${
          isDnf ? 'border-l-red-600' : 'border-l-orange-500'
        } rounded-xs overflow-hidden`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 bg-[#08090b]">
          <div className="flex items-center gap-3 min-w-0">
            <Icon size={18} className={`${accentText} shrink-0`} aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-black tracking-tight text-white uppercase italic">
                {title}
              </h2>
              <p className="text-xs text-neutral-400 font-mono uppercase tracking-wider">
                {subtitle} · {incidents.length} {incidents.length === 1 ? 'incident' : 'incidents'}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close breakdown"
            className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xs border border-white/10 bg-[#0b0d10] text-neutral-400 hover:text-white hover:border-white/25 transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto divide-y divide-white/[0.07]">
          {incidents.map((incident, index) => (
            <Link
              key={`${incident.round}-${incident.session_type}-${incident.driver_abbreviation ?? ''}-${index}`}
              to={`/race/${year}/${incident.round}`}
              onClick={onClose}
              className="group flex items-center gap-4 px-5 py-3.5 hover:bg-[#13161b] transition-colors"
            >
              <span className="w-11 h-11 shrink-0 flex flex-col items-center justify-center rounded-xs bg-[#08090b] border border-white/10">
                <span className="text-[11px] uppercase font-bold text-neutral-400 tracking-wider">Rnd</span>
                <span className="text-lg font-black font-mono leading-none text-white">{incident.round}</span>
              </span>

              <div className="flex-1 min-w-0">
                <div className="font-bold text-white truncate group-hover:text-red-400 transition-colors">
                  {incident.race_name}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-400">
                  {incident.location && <span>{incident.location}</span>}
                  {showDriver && incident.driver_name && (
                    <span className="text-neutral-200 font-mono">
                      {incident.driver_abbreviation ? `${incident.driver_abbreviation} · ` : ''}
                      {incident.driver_name}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {incident.session_type === 'Sprint' ? (
                  <span className="px-2 py-0.5 rounded-xs text-[11px] font-black uppercase tracking-wider bg-orange-500/15 text-orange-300 border border-orange-500/40">
                    Sprint
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-xs text-[11px] font-black uppercase tracking-wider bg-red-500/15 text-red-300 border border-red-500/40">
                    Grand Prix
                  </span>
                )}
                <div className="text-right min-w-[74px]">
                  <div className={`text-xs font-bold ${accentText}`}>
                    {incident.status || incident.position_text}
                  </div>
                  <div className="text-[11px] text-neutral-400 font-mono uppercase">
                    Grid {incident.grid ? `P${incident.grid}` : '-'}
                  </div>
                </div>
                <ChevronRight size={16} className="text-neutral-500 group-hover:text-neutral-200 transition-colors" aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-white/10 bg-[#08090b] text-center">
          <span className="text-[11px] text-neutral-400 font-mono uppercase tracking-widest">
            Select an incident to open the race detail
          </span>
        </div>
      </div>
    </div>
  );
};

export default IncidentBreakdownModal;
