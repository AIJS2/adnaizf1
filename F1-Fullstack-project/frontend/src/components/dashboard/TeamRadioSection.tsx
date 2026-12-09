import React, { useEffect, useId, useMemo, useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, AlertCircle, RefreshCw, Volume2, Search, Radio } from 'lucide-react';
import { API_URL } from '../../config';
import { getDriverColor } from '../../data/teamData';
import { DriverPortrait } from '../ui/F1Media';
import { LiveTimingRadioItem } from '../../types/f1';
import {
  LIVE_TIMING_UNAVAILABLE_TITLE,
  LIVE_TIMING_UNAVAILABLE_MESSAGE,
} from '../../utils/liveTimingCopy';

// Custom types
interface TeamRadioResponse {
  status: string;
  source: string;
  warning?: string;
  detail?: string;
  fallback?: boolean;
  session_title?: string;
  data: TeamRadioItem[];
}

interface TeamRadioItem {
  session_key?: number | string | null;
  meeting_key?: number | string | null;
  date: string;
  driver_number: number;
  recording_url: string;
}

export interface TeamRadioSectionProps {
  /** Real team-radio captures from the live SignalR feed. */
  liveRadio?: LiveTimingRadioItem[];
  /** Wire status from `/ws/livetiming` (`live`, `no_session`, ...). */
  liveStatus?: string;
  connectionStatus?: 'connecting' | 'connected' | 'lost';
  /** Optional controlled session filter: 'latest' (Live) or 'previous'. */
  sessionMode?: 'latest' | 'previous';
  onSessionModeChange?: (mode: 'latest' | 'previous') => void;
}

export interface DriverRadioInfo {
  name: string;
  team: string;
  code: string;
}

// F1 Grid Driver Mapping (2026-2027+, archive car numbers retained)
export const driverRadioData: Record<number, DriverRadioInfo> = {
  1: { name: "Lando Norris", team: "McLaren", code: "NOR" },
  3: { name: "Max Verstappen", team: "Red Bull Racing", code: "VER" },
  4: { name: "Lando Norris", team: "McLaren", code: "NOR" },
  5: { name: "Gabriel Bortoleto", team: "Audi", code: "BOR" },
  6: { name: "Isack Hadjar", team: "Red Bull Racing", code: "HAD" },
  10: { name: "Pierre Gasly", team: "Alpine", code: "GAS" },
  11: { name: "Sergio Perez", team: "Cadillac", code: "PER" },
  12: { name: "Kimi Antonelli", team: "Mercedes", code: "ANT" },
  14: { name: "Fernando Alonso", team: "Aston Martin", code: "ALO" },
  16: { name: "Charles Leclerc", team: "Ferrari", code: "LEC" },
  18: { name: "Lance Stroll", team: "Aston Martin", code: "STR" },
  22: { name: "Yuki Tsunoda", team: "Racing Bulls", code: "TSU" },
  23: { name: "Alexander Albon", team: "Williams", code: "ALB" },
  27: { name: "Nico Hulkenberg", team: "Audi", code: "HUL" },
  30: { name: "Liam Lawson", team: "Racing Bulls", code: "LAW" },
  31: { name: "Esteban Ocon", team: "Haas F1 Team", code: "OCO" },
  37: { name: "Isack Hadjar", team: "Red Bull Racing", code: "HAD" },
  41: { name: "Arvid Lindblad", team: "Racing Bulls", code: "LIN" },
  43: { name: "Franco Colapinto", team: "Alpine", code: "COL" },
  44: { name: "Lewis Hamilton", team: "Ferrari", code: "HAM" },
  50: { name: "Rafael Camara", team: "Haas F1 Team", code: "CAM" },
  51: { name: "Rafael Camara", team: "Haas F1 Team", code: "CAM" },
  55: { name: "Carlos Sainz", team: "Williams", code: "SAI" },
  63: { name: "George Russell", team: "Mercedes", code: "RUS" },
  77: { name: "Valtteri Bottas", team: "Cadillac", code: "BOT" },
  81: { name: "Oscar Piastri", team: "McLaren", code: "PIA" },
  87: { name: "Oliver Bearman", team: "Haas F1 Team", code: "BEA" },
};

// Helper name lookup
export const driverNames: Record<number, string> = Object.fromEntries(
  Object.entries(driverRadioData).map(([num, info]) => [Number(num), info.name])
);

const RADIO_ACTIVE_EVENT = 'f1-radio-active-clip';

/**
 * Validates that a team-radio recording URL uses HTTPS on an approved official
 * F1 / OpenF1 audio host (or a same-origin `/api/` proxy route).
 */
export function isAllowedRadioUrl(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || trimmed.startsWith('//')) return false;

  try {
    const baseOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://localhost';

    if (trimmed.startsWith('/api/')) {
      const rel = new URL(trimmed, baseOrigin);
      return rel.origin === baseOrigin && rel.pathname.startsWith('/api/');
    }

    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase();
    return (
      host === 'livetiming.formula1.com' ||
      host.endsWith('.formula1.com') ||
      host === 'api.openf1.org' ||
      host.endsWith('.openf1.org')
    );
  } catch {
    return false;
  }
}

const formatAudioTime = (seconds: number) => {
  if (!seconds || isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

// Inline Error State
const InlineErrorState = ({ error, onRetry }: { error: string; onRetry: () => void }) => (
  <div className="flex flex-col items-center justify-center p-6 bg-[#08090b] border border-red-900/40 rounded-xs">
    <AlertCircle className="text-red-500 mb-3" size={32} />
    <h3 className="text-lg font-bold text-white mb-2">Failed to Load Team Radio</h3>
    <p className="text-neutral-400 text-sm mb-4 text-center">{error}</p>
    <button
      type="button"
      onClick={onRetry}
      className="flex items-center gap-2 px-4 py-2 bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white border border-red-500/30 rounded-xs transition-ui"
    >
      <RefreshCw size={16} /> Try Again
    </button>
  </div>
);

// Empty State
const EmptyState = ({ title, description }: { title: string; description: string }) => (
  <div className="flex flex-col items-center justify-center p-8 bg-[#08090b] border border-white/10 rounded-xs text-center">
    <Search className="text-neutral-600 mb-4" size={40} />
    <h3 className="text-xl font-bold text-neutral-300 mb-2">{title}</h3>
    <p className="text-neutral-500 text-sm">{description}</p>
  </div>
);

// Paywall / unavailable state. Same copy as the live-timing table so both
// panels explain the missing paid feed instead of looking silently broken.
const UnavailableState = () => (
  <div className="flex flex-col items-center justify-center p-8 bg-amber-950/15 border border-amber-500/30 rounded-xs text-center">
    <Radio className="text-amber-400 mb-4" size={40} />
    <h3 className="text-xl font-black uppercase tracking-widest text-amber-300 mb-2">
      {LIVE_TIMING_UNAVAILABLE_TITLE}
    </h3>
    <p className="text-neutral-400 text-sm max-w-md leading-relaxed">
      {LIVE_TIMING_UNAVAILABLE_MESSAGE}
    </p>
  </div>
);

const RadioSkeleton = () => (
  <div className="space-y-3">
    {[1, 2, 3].map(i => (
      <div key={i} className="h-20 bg-neutral-900/60 border border-neutral-800 rounded-xs motion-safe:animate-pulse"></div>
    ))}
  </div>
);

// Custom Audio Player Component with Animated Waveform & Seekable Progress
const AudioPlayer = ({ url, driver, date }: { url: string; driver: number; date: string }) => {
  const playerId = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const isPlayingRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const isUrlSafe = useMemo(() => isAllowedRadioUrl(url), [url]);
  const hasError = !isUrlSafe || loadError;

  useEffect(() => {
    setLoadError(false);
    setIsPlaying(false);
    isPlayingRef.current = false;
    setProgress(0);
    setCurrentTime(0);
  }, [url]);

  useEffect(() => {
    const handleOtherPlay = (event: Event) => {
      const activeId = (event as CustomEvent<string>).detail;
      if (
        activeId !== playerId &&
        audioRef.current &&
        (!audioRef.current.paused || isPlayingRef.current)
      ) {
        try {
          audioRef.current.pause();
        } catch {
          // Ignore unimplemented media stub in non-browser test environments
        }
        isPlayingRef.current = false;
        setIsPlaying(false);
      }
    };

    window.addEventListener(RADIO_ACTIVE_EVENT, handleOtherPlay);
    const audioEl = audioRef.current;
    return () => {
      window.removeEventListener(RADIO_ACTIVE_EVENT, handleOtherPlay);
      if (audioEl && (!audioEl.paused || isPlayingRef.current)) {
        try {
          audioEl.pause();
        } catch {
          // Ignore unimplemented media stub in non-browser test environments
        }
      }
      isPlayingRef.current = false;
    };
  }, [playerId]);

  const togglePlay = () => {
    if (audioRef.current && !hasError) {
      if (isPlaying) {
        try {
          audioRef.current.pause();
        } catch {
          // Ignore
        }
        isPlayingRef.current = false;
        setIsPlaying(false);
      } else {
        window.dispatchEvent(
          new CustomEvent<string>(RADIO_ACTIVE_EVENT, { detail: playerId }),
        );
        audioRef.current.play().then(() => {
          isPlayingRef.current = true;
          setIsPlaying(true);
        }).catch(err => {
          console.error("Failed to play audio:", err);
          isPlayingRef.current = false;
          setIsPlaying(false);
          setLoadError(true);
        });
      }
    }
  };

  const cyclePlaybackRate = () => {
    const rates = [1, 1.25, 1.5, 2];
    const currentIndex = rates.indexOf(playbackRate);
    const nextRate = rates[(currentIndex + 1) % rates.length];
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const cur = audioRef.current.currentTime;
      const dur = audioRef.current.duration;
      setCurrentTime(cur);
      if (dur && !isNaN(dur)) {
        setDuration(dur);
        setProgress((cur / dur) * 100);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current && audioRef.current.duration) {
      setDuration(audioRef.current.duration);
      audioRef.current.playbackRate = playbackRate;
    }
  };

  const handleEnded = () => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setProgress(0);
    setCurrentTime(0);
  };

  const seekToPercentage = (pct: number) => {
    if (audioRef.current && duration > 0) {
      const clamped = Math.max(0, Math.min(1, pct));
      audioRef.current.currentTime = clamped * duration;
      setProgress(clamped * 100);
      setCurrentTime(clamped * duration);
    }
  };

  const handleProgressSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (audioRef.current && duration > 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      seekToPercentage(clickX / rect.width);
    }
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!audioRef.current || duration <= 0) return;
    const step = 0.05;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      seekToPercentage(progress / 100 + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      seekToPercentage(progress / 100 - step);
    }
  };

  const meta = driverRadioData[driver];
  const driverName = meta?.name || driverNames[driver] || `Car #${driver}`;
  const teamColor = meta ? getDriverColor(meta.code, meta.team) : '#EF4444';

  return (
    <div className="flex items-center gap-3.5 py-3 px-2 hover:bg-white/[0.02] transition-colors group">
      <audio
        ref={audioRef}
        preload="none"
        src={isUrlSafe ? url : undefined}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onPause={() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        }}
        onError={() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
          setLoadError(true);
        }}
      />

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={hasError}
          aria-label={isPlaying ? 'Pause team radio' : 'Play team radio'}
          className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-xs border transition-colors ${
            hasError
              ? 'border-white/10 bg-neutral-900 text-neutral-600 cursor-not-allowed'
              : isPlaying
              ? 'border-red-500 bg-red-600 text-white'
              : 'border-white/15 bg-neutral-900 hover:bg-red-600 hover:border-red-500 text-white cursor-pointer'
          }`}
        >
          {hasError ? (
            <AlertCircle size={18} />
          ) : isPlaying ? (
            <Pause size={18} className="fill-current" />
          ) : (
            <Play size={18} className="fill-current ml-0.5" />
          )}
        </button>

        {/* Playback Speed Control */}
        <button
          type="button"
          onClick={cyclePlaybackRate}
          disabled={hasError}
          aria-label={`Playback speed ${playbackRate}x`}
          className="w-10 h-7 shrink-0 flex items-center justify-center rounded-xs border border-white/10 bg-neutral-900 hover:border-white/25 text-white text-[10px] font-bold font-mono transition-colors disabled:opacity-30 cursor-pointer"
          title="Cycle playback speed"
        >
          {playbackRate}x
        </button>
      </div>

      <div className="grow min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <DriverPortrait
              codeOrName={meta?.code || driverName}
              name={driverName}
              teamColor={teamColor}
              variant="avatar"
              decorative
              className="w-8 h-8 shrink-0 ring-1 ring-white/15"
            />
            {/* Driver Number Badge with Team Color */}
            <span
              className="font-mono text-xs font-black px-2 py-0.5 rounded-xs border shrink-0"
              style={{
                borderColor: `${teamColor}60`,
                backgroundColor: `${teamColor}18`,
                color: teamColor
              }}
            >
              #{driver}{meta?.code ? ` ${meta.code}` : ''}
            </span>
            <span className="font-bold text-white text-sm truncate">{driverName}</span>
            {meta?.team && (
              <span className="text-[11px] text-neutral-400 hidden sm:inline truncate">
                • {meta.team}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Waveform Equalizer Animation */}
            {isPlaying && (
              <div className="flex items-center gap-1.5 bg-red-950/40 border border-red-500/30 rounded-xs px-1.5 py-0.5" title="Transmission Active">
                <Radio size={11} className="text-red-400" />
                <div className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 rounded-none bg-red-500 motion-safe:animate-pulse h-2" style={{ animationDuration: '450ms' }} />
                  <span className="w-0.5 rounded-none bg-red-400 motion-safe:animate-pulse h-3" style={{ animationDuration: '300ms' }} />
                  <span className="w-0.5 rounded-none bg-red-500 motion-safe:animate-pulse h-1.5" style={{ animationDuration: '550ms' }} />
                  <span className="w-0.5 rounded-none bg-red-400 motion-safe:animate-pulse h-2.5" style={{ animationDuration: '350ms' }} />
                </div>
              </div>
            )}

            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        </div>

        {/* Interactive Seekable Progress Bar */}
        <div
          role="slider"
          tabIndex={duration > 0 && !hasError ? 0 : -1}
          aria-label={`Seek audio transmission for ${driverName}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration) || 100}
          aria-valuenow={Math.round(currentTime)}
          onClick={handleProgressSeek}
          onKeyDown={handleSliderKeyDown}
          className="h-1.5 w-full bg-white/10 rounded-none overflow-hidden cursor-pointer relative group/bar focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500"
          title="Click or use arrow keys to seek"
        >
          <div
            className="h-full bg-red-600 rounded-none transition-[width] duration-100 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex justify-between items-center text-[11px] text-neutral-400 font-mono mt-1">
          <span>{formatAudioTime(currentTime)}</span>
          <span>{duration > 0 ? formatAudioTime(duration) : '--:--'}</span>
        </div>
      </div>
    </div>
  );
};

const RadioList = ({ items }: { items: TeamRadioItem[] }) => (
  <div className="divide-y divide-white/[0.07] border-t border-white/10 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
    <AnimatePresence mode="popLayout">
      {items.map((item) => (
        <motion.div
          key={`${item.driver_number}-${item.date}-${item.recording_url}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.2 }}
        >
          <AudioPlayer
            url={item.recording_url}
            driver={item.driver_number}
            date={item.date}
          />
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
);

export default function TeamRadioSection({
  liveRadio = [],
  liveStatus,
  connectionStatus = 'connected',
  sessionMode,
  onSessionModeChange,
}: TeamRadioSectionProps) {
  const [internalSessionFilter, setInternalSessionFilter] = useState<'latest' | 'previous'>('latest');
  const sessionFilter = sessionMode !== undefined ? sessionMode : internalSessionFilter;

  const handleSessionChange = (mode: 'latest' | 'previous') => {
    if (sessionMode === undefined) {
      setInternalSessionFilter(mode);
    }
    onSessionModeChange?.(mode);
  };

  const [driverFilter, setDriverFilter] = useState<string>('all');

  const isLiveFeed = liveStatus === 'live' && sessionFilter === 'latest';
  const isWireUnavailable = liveStatus === 'unavailable_subscription';
  const hasLiveRadio = liveRadio.length > 0;
  // A lost WebSocket is not a live feed: let the REST fallback try while the
  // page reconnects. "connecting" stays disabled so the panel does not fire a
  // request before the first status message arrives.
  const queryEnabled =
    connectionStatus !== 'connecting' && !isLiveFeed && !isWireUnavailable;

  const { data, isLoading, error, refetch } = useQuery<TeamRadioResponse, Error>({
    queryKey: ['teamRadio', sessionFilter],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `${API_URL}/api/team_radio?session_key=${sessionFilter}`,
        { signal },
      );
      if (!response.ok) throw new Error("Network response was not ok");
      return response.json();
    },
    enabled: queryEnabled,
    refetchInterval: queryEnabled && sessionFilter === 'latest' ? 15000 : false,
  });

  const apiRadio = useMemo(() => data?.data ?? [], [data?.data]);
  const isCachedFallback = data?.source === 'signalr_cache' || data?.fallback === true;
  // Prefer the free SignalR captures while a session is live. On the Previous
  // tab they are a safety net: use them when OpenF1 failed, is paywalled, or
  // explicitly returned the backend's own SignalR cache.
  const useLiveFallback =
    !isLiveFeed &&
    hasLiveRadio &&
    (Boolean(error) || isWireUnavailable || isCachedFallback);
  const sourceData: TeamRadioItem[] = useMemo(
    () =>
      isLiveFeed
        ? liveRadio
        : apiRadio.length > 0
          ? apiRadio
          : useLiveFallback
            ? liveRadio
            : [],
    [isLiveFeed, liveRadio, apiRadio, useLiveFallback],
  );

  const isPaywalled =
    !isLiveFeed &&
    !hasLiveRadio &&
    (isWireUnavailable || data?.status === 'unavailable_subscription');

  // Filter local data cleanly: live/cached SignalR feeds are authoritative,
  // while REST rows accept known grid numbers AND any future/rookie car number
  // that arrives with a valid official audio clip URL.
  const filteredData = sourceData.filter(item => {
    const matchesDriver =
      driverFilter === 'all' || String(item.driver_number) === driverFilter;
    const carNum = Number(item.driver_number);
    const knownDriver = !!driverNames[item.driver_number];
    const hasValidClip =
      Number.isFinite(carNum) && carNum > 0 && isAllowedRadioUrl(item.recording_url);
    return (
      matchesDriver &&
      (isLiveFeed || isCachedFallback || useLiveFallback || knownDriver || hasValidClip)
    );
  });

  // Only offer drivers that actually have a clip in this session.
  const availableDriverNumbers = useMemo(() => {
    const numbers = new Set<number>();
    sourceData.forEach(item => {
      const num = Number(item.driver_number);
      if (
        Number.isFinite(num) &&
        num > 0 &&
        (driverRadioData[num] ||
          isLiveFeed ||
          isCachedFallback ||
          useLiveFallback ||
          isAllowedRadioUrl(item.recording_url))
      ) {
        numbers.add(num);
      }
    });
    return Array.from(numbers).sort((a, b) => a - b);
  }, [sourceData, isLiveFeed, isCachedFallback, useLiveFallback]);

  useEffect(() => {
    if (
      driverFilter !== 'all' &&
      !availableDriverNumbers.includes(Number(driverFilter))
    ) {
      setDriverFilter('all');
    }
  }, [availableDriverNumbers, driverFilter]);

  const friendlyError =
    error?.message === 'Failed to fetch'
      ? 'Radio relay is unreachable. Please check your connection and try again.'
      : error?.message || 'Failed to connect to OpenF1 Audio Relay';

  let content: React.ReactNode;
  if (isPaywalled) {
    content = <UnavailableState />;
  } else if (isLiveFeed) {
    content = filteredData.length === 0 ? (
      <EmptyState
        title="Waiting for Team Radio"
        description="Session is live. Radio transmissions will appear here as teams broadcast on the pit wall."
      />
    ) : (
      <RadioList items={filteredData} />
    );
  } else if (connectionStatus === 'connecting' || isLoading) {
    content = <RadioSkeleton />;
  } else if (error && !hasLiveRadio) {
    content = (
      <InlineErrorState
        error={friendlyError}
        onRetry={() => refetch()}
      />
    );
  } else if (filteredData.length === 0) {
    content = (
      <EmptyState
        title="No Radio Transmissions Found"
        description="The OpenF1 API returned no data for this session. Try changing the filter or switching to a previous session."
      />
    );
  } else {
    content = <RadioList items={filteredData} />;
  }

  return (
    <section className="w-full bg-[#0b0d10] p-4 sm:p-5 rounded-xs border border-white/10">
      <div className="flex flex-col gap-3 mb-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[11px] font-mono text-neutral-200 uppercase font-black tracking-widest flex items-center gap-2">
              <Volume2 className="text-red-500" size={14} aria-hidden="true" />
              <span>Team Radio</span>
              {isLiveFeed && (
                <span className="ml-1 px-1.5 py-0.5 text-[9px] font-black tracking-widest bg-red-600/20 border border-red-500/40 text-red-400 rounded-xs uppercase motion-safe:animate-pulse">
                  Live
                </span>
              )}
            </h2>
            <p className="text-[10px] font-mono text-neutral-400 mt-0.5">
              {isLiveFeed
                ? 'Live radio from the official timing feed'
                : isCachedFallback
                  ? 'Latest SignalR captures (OpenF1 fallback)'
                  : 'Live communication from the pit wall'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Session Toggle */}
          <div role="group" aria-label="Radio session source" className="flex bg-[#08090b] border border-white/10 rounded-xs p-0.5">
            <button
              type="button"
              aria-pressed={sessionFilter === 'latest'}
              onClick={() => handleSessionChange('latest')}
              className={`min-h-8 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer ${
                sessionFilter === 'latest'
                  ? 'bg-red-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Live Race
            </button>
            <button
              type="button"
              aria-pressed={sessionFilter === 'previous'}
              onClick={() => handleSessionChange('previous')}
              className={`min-h-8 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer ${
                sessionFilter === 'previous'
                  ? 'bg-red-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Previous
            </button>
          </div>

          <select
            aria-label="Filter radio by driver"
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="bg-[#08090b] border border-white/10 text-xs font-mono rounded-xs px-2.5 py-1.5 text-white focus:outline-hidden focus:border-red-500"
          >
            <option value="all">All Drivers ({availableDriverNumbers.length})</option>
            {availableDriverNumbers.map((num) => {
              const info = driverRadioData[num];
              return (
                <option key={num} value={num}>
                  {info ? `#${num} ${info.name} (${info.code})` : `#${num} Car #${num}`}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      <div>
        {(isCachedFallback || (error && hasLiveRadio)) && (
          <div className="mb-3 rounded-xs border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-amber-200/80">
            {isCachedFallback
              ? 'SignalR cache: OpenF1 is currently unavailable.'
              : 'Radio relay unreachable: showing latest SignalR captures.'}
          </div>
        )}
        {content}
      </div>
    </section>
  );
}
