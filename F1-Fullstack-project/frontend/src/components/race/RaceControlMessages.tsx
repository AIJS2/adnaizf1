import { Flag, AlertTriangle, Activity} from 'lucide-react';
import type { RaceControlFeed } from '../../types/f1';

const RaceControlMessagesComponent: React.FC<RaceControlFeed> = ({ messages, status }) => {
  if (!messages || messages.length === 0) {
    return <div className="p-6 text-neutral-500 italic">No race control messages available.</div>;
  }

  const isLive = status === 'Ongoing';

  const getFlagColor = (flag?: string) => {
    const f = flag?.toUpperCase() || '';
    if (f.includes('RED')) return 'bg-red-600 text-white';
    if (f.includes('YELLOW')) return 'bg-amber-400 text-neutral-950';
    if (f.includes('GREEN')) return 'bg-emerald-500 text-neutral-950';
    if (f.includes('BLUE')) return 'bg-sky-400 text-neutral-950';
    if (f.includes('BLACK')) return 'bg-neutral-900 border border-white/20 text-white';
    if (f.includes('CHEQUERED')) return 'bg-neutral-950 border border-white/25 text-white';
    if (f === 'CLEAR') return 'bg-emerald-500 text-neutral-950';
    return 'bg-neutral-800 text-white';
  };

  const getCategoryIcon = (cat?: string) => {
    const c = cat?.toUpperCase() || '';
    if (c.includes('FLAG')) return <Flag size={14} aria-hidden="true" />;
    if (c.includes('CAR')) return <Activity size={14} aria-hidden="true" />;
    if (c.includes('OTHER')) return <AlertTriangle size={14} aria-hidden="true" />;
    return <AlertTriangle size={14} aria-hidden="true" />;
  };

  return (
    <div className="p-5 sm:p-6 h-[500px] flex flex-col">
      <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Activity className="text-red-500" size={22} aria-hidden="true" />
          <div>
            <h3 className="text-xl font-black tracking-wider text-chalk">FIA RACE CONTROL</h3>
            <p className="text-[11px] text-neutral-400 font-mono tracking-widest uppercase">
              {isLive ? 'Live Communication Feed' : 'Session Communication Log'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isLive ? (
            <>
              <span className="w-2 h-2 rounded-full bg-red-500 motion-safe:animate-pulse" />
              <span className="text-xs font-mono font-bold text-red-500 tracking-normal">LIVE</span>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-neutral-500" />
              <span className="text-xs font-mono font-bold text-neutral-400 tracking-normal">ARCHIVED</span>
            </>
          )}
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto pr-2 divide-y divide-white/[0.07] border-t border-white/10 custom-scrollbar">
        {messages.map((msg, idx) => (
          <div key={idx} className="flex items-start gap-4 py-3 px-2 hover:bg-white/[0.02] transition-colors group">
            <div className="flex flex-col items-end w-24 shrink-0 pt-0.5">
              <span className="text-xs font-mono font-bold text-neutral-400 group-hover:text-neutral-200 transition-colors tabular-nums">{msg.time}</span>
            </div>
            
            <div className="flex-1 min-w-0">
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-neutral-300 bg-[#08090b] px-2 py-0.5 rounded-xs border border-white/10">
                    {getCategoryIcon(msg.category)}
                    {msg.category}
                  </span>
                  
                  {msg.flag && (
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider rounded-xs border border-black/20 ${getFlagColor(msg.flag)}`}>
                      {msg.flag.toUpperCase().includes('CHEQUERED') && (
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 shrink-0 border border-white/30 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMCIgaGVpZ2h0PSIxMCI+PHJlY3Qgd2lkdGg9IjUiIGhlaWdodD0iNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjUiIHdpZHRoPSI1IiBoZWlnaHQ9IjUiIGZpbGw9IiMwMDAiLz48cmVjdCB5PSI1IiB3aWR0aD0iNSIgaGVpZ2h0PSI1IiBmaWxsPSIjMDAwIi8+PHJlY3QgeD0iNSIgeT0iNSIgd2lkdGg9IjUiIGhlaWdodD0iNSIgZmlsbD0iI2ZmZiIvPjwvc3ZnPg==')]"
                        />
                      )}
                      {msg.flag} FLAG
                    </span>
                  )}
                </div>
                
                <p className="font-mono text-sm text-neutral-200 group-hover:text-white font-medium leading-relaxed uppercase">
                  {msg.message}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
export default RaceControlMessagesComponent;
