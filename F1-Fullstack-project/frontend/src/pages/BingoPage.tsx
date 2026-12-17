import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  RefreshCw,
  Trophy,
  Eraser,
  Share2,
  Check,
  Flag,
  Plus,
  Trash2,
  X,
  Dices,
  PenLine,
  Radio,
  AlertTriangle,
  Zap,
  Lightbulb,
  ListPlus,
} from 'lucide-react';
import { API_URL } from '../config';
import { Race } from '../types/f1';
import { resolveNextRace } from '../utils/nextRace';
import { BingoWeight, BingoEvent } from '../data/bingoEvents';
import {
  evaluateCard,
  generateCard,
  loadMarks,
  loadVariant,
  saveMarks,
  saveVariant,
  emptyCustomCard,
  loadCustomCard,
  saveCustomCard,
  BingoCardCell,
  MAX_BINGO_LABEL_LENGTH,
  MAX_BINGO_VARIANT,
} from '../utils/bingo';
import { BingoCircuitBadge } from '../components/ui/BingoCircuitBadge';
import { CircuitLookup } from '../data/circuitPaths';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CURRENT_YEAR = new Date().getFullYear();

type BingoSize = 3 | 4 | 5;
type CardMode = 'classic' | 'custom';
const BINGO_SIZES: BingoSize[] = [3, 4, 5];

const TIER_STYLES: Record<BingoWeight, { dot: string; label: string }> = {
  common: { dot: 'bg-sky-400', label: 'Common' },
  likely: { dot: 'bg-amber-400', label: 'Likely' },
  rare: { dot: 'bg-red-500', label: 'Rare' },
};

const GRID_COLS: Record<BingoSize, string> = {
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
};

function eventIcon(label: string, isFree: boolean, isCustom: boolean) {
  if (isFree) return Flag;
  const l = label.toLowerCase();
  if (/radio|box|team|engineer|crofty/.test(l)) return Radio;
  if (/crash|dnf|penalt|red flag|incident|smoke|fire|lock/.test(l)) return AlertTriangle;
  if (/podium|win|trophy|points|driver of the day/.test(l)) return Trophy;
  if (/overtake|drs|fastest|purple|fight|undercut|pit/.test(l)) return Zap;
  if (isCustom) return PenLine;
  return Lightbulb;
}

const BingoPage = () => {
  useDocumentTitle('Race-Day Bingo');
  const shouldReduceMotion = useReducedMotion();

  const { data: races = [], isError: scheduleError, refetch: refetchSchedule } = useQuery<Race[]>({
    queryKey: ['races', CURRENT_YEAR],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_URL}/api/races/${CURRENT_YEAR}`, { signal });
      if (!res.ok) throw new Error(`Failed to fetch races: ${res.status}`);
      const data = await res.json();
      if (data?.error) throw new Error(data.error);
      return Array.isArray(data) ? data : [];
    },
  });

  const nextRace = useMemo(() => resolveNextRace(races), [races]);
  const [round, setRound] = useState<number | null>(null);
  const activeRound = Number(round ?? nextRace?.round ?? 0);

  const activeRace = useMemo(
    () => races.find((r) => Number(r.round) === Number(activeRound)) ?? null,
    [races, activeRound],
  );

  const circuitLookup = useMemo<CircuitLookup | null>(() => {
    if (!activeRace) return null;
    return {
      round: activeRace.round,
      name: activeRace.name,
      location: activeRace.location,
      country: activeRace.country,
    };
  }, [activeRace]);

  const [mode, setMode] = useState<CardMode>('classic');
  const [variant, setVariant] = useState(0);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const [size, setSize] = useState<BingoSize>(5);
  const [customCard, setCustomCard] = useState<(BingoCardCell | null)[]>(() => emptyCustomCard(5));
  const [showBuilder, setShowBuilder] = useState(false);
  const [cellInput, setCellInput] = useState('');
  const [cellWeight, setCellWeight] = useState<BingoWeight>('common');
  const [activeCell, setActiveCell] = useState<number | null>(null);
  const cellInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === 'custom') {
      setCustomCard(loadCustomCard(CURRENT_YEAR, activeRound, size));
      setMarked(loadMarks(`custom-${CURRENT_YEAR}`, activeRound, 0, size));
      setVariant(0);
    } else {
      const storedVariant = loadVariant(CURRENT_YEAR, activeRound, size);
      setVariant(storedVariant);
      setMarked(loadMarks(CURRENT_YEAR, activeRound, storedVariant, size));
    }
  }, [activeRound, size, mode]);

  const totalCells = size * size;
  const hasFreeCell = size % 2 === 1;
  const freeIndex = hasFreeCell ? Math.floor(totalCells / 2) : -1;

  const card = useMemo<(BingoEvent | null)[]>(() => {
    if (mode === 'custom') return customCard;
    return generateCard(CURRENT_YEAR, activeRound, variant, size);
  }, [mode, customCard, activeRound, variant, size]);

  const filledCount = card.filter((c) => c !== null).length;
  const progress = useMemo(() => evaluateCard(marked, size), [marked, size]);
  const hasBingo = progress.lines.length > 0;

  const marksKey = mode === 'custom' ? `custom-${CURRENT_YEAR}` : CURRENT_YEAR;

  const toggleCell = useCallback(
    (index: number) => {
      if (mode === 'custom' && card[index] === null) {
        setActiveCell(index);
        setCellInput('');
        setShowBuilder(true);
        cellInputRef.current?.focus();
        return;
      }
      setMarked((prev) => {
        const next = new Set(prev);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        saveMarks(marksKey, activeRound, next, variant, size);
        return next;
      });
    },
    [activeRound, variant, size, mode, card, marksKey],
  );

  const dealNewCard = useCallback(() => {
    if (mode === 'custom') {
      const blank = emptyCustomCard(size);
      setCustomCard(blank);
      saveCustomCard(CURRENT_YEAR, activeRound, blank, size);
      setMarked(new Set());
      saveMarks(marksKey, activeRound, new Set(), 0, size);
      return;
    }
    const nextVariant = variant >= MAX_BINGO_VARIANT ? 0 : variant + 1;
    setVariant(nextVariant);
    setMarked(new Set());
    saveVariant(CURRENT_YEAR, activeRound, nextVariant, size);
    saveMarks(CURRENT_YEAR, activeRound, new Set(), nextVariant, size);
  }, [activeRound, variant, size, mode, marksKey]);

  const clearMarks = useCallback(() => {
    setMarked(new Set());
    saveMarks(marksKey, activeRound, new Set(), variant, size);
  }, [activeRound, variant, size, marksKey]);

  const setCell = useCallback(
    (index: number, label: string, weight: BingoWeight) => {
      const trimmed = label.trim().slice(0, MAX_BINGO_LABEL_LENGTH);
      const next = [...customCard];
      if (!trimmed) {
        next[index] = null;
      } else {
        next[index] = {
          id: index === freeIndex ? 'free-lights-out' : `custom-${index}-${trimmed.slice(0, 12)}`,
          label: trimmed,
          weight,
        };
      }
      setCustomCard(next);
      saveCustomCard(CURRENT_YEAR, activeRound, next, size);
    },
    [customCard, activeRound, size, freeIndex],
  );

  const clearCell = useCallback(
    (index: number) => {
      const next = [...customCard];
      next[index] = null;
      setCustomCard(next);
      saveCustomCard(CURRENT_YEAR, activeRound, next, size);
    },
    [customCard, activeRound, size],
  );

  const commitActiveCell = useCallback(() => {
    const targetIndex =
      activeCell !== null ? activeCell : customCard.findIndex((c) => c === null);
    if (targetIndex < 0) return;
    if (activeCell === null && !cellInput.trim()) return;
    setCell(targetIndex, cellInput, cellWeight);
    setCellInput('');
    if (activeCell !== null) {
      setActiveCell(null);
    } else {
      const nextEmpty = customCard.findIndex((c, idx) => idx > targetIndex && c === null);
      setActiveCell(nextEmpty >= 0 ? nextEmpty : null);
    }
  }, [activeCell, customCard, cellInput, cellWeight, setCell]);

  const handleSetSize = useCallback(
    (next: BingoSize) => {
      if (next === size) return;
      setSize(next);
      setVariant(0);
      setMarked(new Set());
      if (mode === 'custom') {
        const blank = emptyCustomCard(next);
        setCustomCard(blank);
        saveCustomCard(CURRENT_YEAR, activeRound, blank, next);
        saveMarks(marksKey, activeRound, new Set(), 0, next);
      } else {
        saveVariant(CURRENT_YEAR, activeRound, 0, next);
        saveMarks(CURRENT_YEAR, activeRound, new Set(), 0, next);
      }
    },
    [activeRound, size, mode, marksKey],
  );

  const handleSetMode = useCallback(
    (next: CardMode) => {
      if (next === mode) return;
      setMode(next);
      setMarked(new Set());
      setShowBuilder(false);
    },
    [mode],
  );

  const shareCard = useCallback(async () => {
    const title = activeRace?.name ?? `Round ${activeRound}`;
    const lines = [
      `Race-Day Bingo · ${title}`,
      `${progress.marked}/${totalCells} squares · ${progress.lines.length} line${progress.lines.length === 1 ? '' : 's'}`,
      '',
      ...Array.from({ length: size }, (_, r) =>
        Array.from({ length: size }, (_, c) =>
          marked.has(r * size + c) ? '[X]' : '[ ]',
        ).join(' '),
      ),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard can be blocked by permissions; silently keep the card usable.
    }
  }, [activeRace, activeRound, marked, progress, size, totalCells]);

  const completion = Math.round((progress.marked / totalCells) * 100);
  const builderFor = activeCell !== null ? activeCell : null;

  return (
    <div className="min-h-screen bg-tarmac text-chalk font-sans">
      <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 xl:px-10 py-6 md:py-8 space-y-6">
        {/* TOP INTEGRATED BINGO COMMAND RIBBON */}
        <header className="pit-panel rounded-xs border-l-2 border-l-red-600 p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 mb-5 border-b border-white/10">
            <div>
              <span className="pit-kicker text-red-400 block mb-1.5">
                WATCH PARTY · RACE EVENT GRID
              </span>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-chalk uppercase italic font-display pr-1.5">
                Race-Day <span className="text-red-500 pr-1">Bingo</span>
              </h1>
              <p className="text-neutral-300 mt-1.5 text-xs sm:text-sm max-w-2xl leading-relaxed">
                Mark off race incidents, strategy calls, and broadcast moments as they unfold. Deterministic per Grand Prix round so everyone plays the same board.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              {scheduleError && (
                <div className="inline-flex items-center gap-2 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300 bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 rounded-xs">
                  <span>Calendar offline · Generic card active</span>
                  <button
                    type="button"
                    onClick={() => {
                      void refetchSchedule();
                    }}
                    className="min-h-8 px-2 rounded-xs bg-amber-500/20 hover:bg-amber-500/35 text-amber-100 border border-amber-400/40 transition-colors cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}
              {hasBingo && (
                <div className="flex items-center gap-2 px-3 py-1 rounded-xs bg-red-600/20 border border-red-500/40">
                  <Trophy size={12} className="text-red-400 shrink-0" aria-hidden="true" />
                  <span className="text-[10px] font-mono font-black text-red-300 uppercase tracking-wider tabular-nums">
                    {progress.blackout ? 'BLACKOUT' : `BINGO × ${progress.lines.length}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Control strip */}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-4 items-end">
            {/* Race selector */}
            <div>
              <label htmlFor="bingo-race" className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Bingo Card For
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 max-w-sm">
                  <select
                    id="bingo-race"
                    value={activeRound}
                    onChange={(e) => setRound(Number(e.target.value))}
                    className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 focus:border-red-500 rounded-xs px-3 text-xs font-bold text-chalk cursor-pointer transition-colors focus:outline-hidden tabular-nums"
                  >
                    {races.length === 0 && <option value={0}>Generic card</option>}
                    {races.map((r) => (
                      <option key={r.round} value={r.round}>
                        R{String(r.round).padStart(2, '0')} · {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                {activeRace && (
                  <Link
                    to={`/race/${CURRENT_YEAR}/${activeRace.round}`}
                    className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-10 px-3 rounded-xs text-xs font-mono font-bold text-neutral-300 hover:text-chalk bg-[#08090b] border border-white/15 hover:border-white/30 active:bg-neutral-800 transition-colors shrink-0"
                  >
                    <Flag size={11} aria-hidden="true" /> Details
                  </Link>
                )}
              </div>
            </div>

            {/* Grid size */}
            <div>
              <span className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Grid Size
              </span>
              <div className="inline-flex rounded-xs border border-white/15 bg-[#08090b] p-0.5" role="group" aria-label="Grid size">
                {BINGO_SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSetSize(s)}
                    aria-pressed={s === size}
                    className={`min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                      s === size
                        ? 'bg-red-600 text-white'
                        : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                    }`}
                  >
                    {s}×{s}
                  </button>
                ))}
              </div>
            </div>

            {/* Card mode */}
            <div>
              <span className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Mode
              </span>
              <div className="inline-flex rounded-xs border border-white/15 bg-[#08090b] p-0.5" role="group" aria-label="Card mode">
                <button
                  type="button"
                  onClick={() => handleSetMode('classic')}
                  aria-pressed={mode === 'classic'}
                  className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold transition-colors cursor-pointer ${
                    mode === 'classic'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                  }`}
                >
                  <Dices size={12} aria-hidden="true" /> Classic
                </button>
                <button
                  type="button"
                  onClick={() => handleSetMode('custom')}
                  aria-pressed={mode === 'custom'}
                  className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold transition-colors cursor-pointer ${
                    mode === 'custom'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-400 hover:text-chalk active:bg-white/[0.06]'
                  }`}
                >
                  <PenLine size={12} aria-hidden="true" /> Build
                </button>
              </div>
            </div>

            {/* Action buttons */}
            <div>
              <span className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-1.5">
                Actions
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {mode === 'custom' && (
                  <button
                    type="button"
                    onClick={() => { setShowBuilder(!showBuilder); setActiveCell(null); }}
                    className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold border transition-colors cursor-pointer tabular-nums ${
                      showBuilder
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : 'bg-[#08090b] border-white/15 text-neutral-300 hover:text-chalk hover:border-white/30 active:bg-neutral-800'
                    }`}
                  >
                    <ListPlus size={12} aria-hidden="true" />
                    <span>{filledCount}/{totalCells}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={shareCard}
                  className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3 rounded-xs text-xs font-mono font-bold bg-[#08090b] border border-white/15 text-neutral-300 hover:text-chalk hover:border-white/30 active:bg-neutral-800 transition-colors cursor-pointer"
                >
                  {copied ? <Check size={12} className="text-emerald-400" aria-hidden="true" /> : <Share2 size={12} aria-hidden="true" />}
                  {copied ? 'Copied' : 'Share'}
                </button>
                <button
                  type="button"
                  onClick={clearMarks}
                  aria-label="Clear marked squares"
                  title="Clear marked squares"
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 px-2.5 rounded-xs text-xs font-mono font-bold bg-[#08090b] border border-white/15 text-neutral-300 hover:text-chalk hover:border-white/30 active:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <Eraser size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dealNewCard}
                  className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3.5 rounded-xs text-xs font-mono font-black uppercase tracking-wider bg-red-600 hover:bg-red-500 active:bg-red-700 text-white transition-colors cursor-pointer"
                >
                  {mode === 'custom' ? <Trash2 size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
                  {mode === 'custom' ? 'Reset' : 'New'}
                </button>
              </div>
            </div>
          </div>

          {/* Progress telemetry strip */}
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[200px]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400">
                  Squares Marked
                </span>
                <span className="text-[10px] font-mono font-bold text-neutral-300 tabular-nums">
                  {progress.marked}/{totalCells}
                  {hasFreeCell && <span className="text-neutral-400 ml-1">· free centre</span>}
                </span>
              </div>
              <div className="h-1.5 rounded-none bg-[#08090b] border border-white/10 overflow-hidden">
                <motion.div
                  className="h-full rounded-none bg-red-600"
                  initial={false}
                  animate={{ width: `${completion}%` }}
                  transition={shouldReduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>
            </div>

            {/* Legend dots */}
            <div className="flex items-center gap-3 shrink-0">
              {(Object.keys(TIER_STYLES) as BingoWeight[]).map((tier) => (
                <span key={tier} className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-neutral-400">
                  <span className={`w-2 h-2 rounded-none ${TIER_STYLES[tier].dot}`} aria-hidden="true" />
                  {TIER_STYLES[tier].label}
                </span>
              ))}
            </div>
          </div>
        </header>

        {/* BINGO BANNER */}
        <AnimatePresence>
          {hasBingo && (
            <motion.div
              key="bingo-banner"
              initial={shouldReduceMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="pit-panel rounded-xs border-l-2 border-l-red-600 px-4 py-3 flex items-center gap-3"
              data-testid="bingo-banner"
            >
              <div className="w-8 h-8 rounded-xs bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
                <Trophy size={14} className="text-red-400" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-black text-chalk uppercase tracking-wide tabular-nums">
                  {progress.blackout
                    ? 'Blackout · Every square marked!'
                    : `BINGO · ${progress.lines.length} line${progress.lines.length === 1 ? '' : 's'} complete`}
                </p>
                <p className="text-xs text-neutral-300 tabular-nums">
                  {progress.marked} of {totalCells} squares marked
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* STAGE: CARD MATRIX + OPTIONAL BUILDER */}
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 items-start ${showBuilder && mode === 'custom' ? 'lg:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
          {/* ── BINGO CARD ── */}
          <section className="pit-panel min-w-0 rounded-xs p-4 sm:p-5">
            {/* Card header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-white/10">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-block w-1.5 h-4 bg-red-600 -skew-x-12 shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono font-black uppercase tracking-widest text-chalk">
                  {mode === 'custom' ? 'Custom Card' : `Classic Card · V${variant + 1}`}
                </span>
                {activeRace && (
                  <>
                    <span className="text-neutral-600" aria-hidden="true">·</span>
                    <span className="text-xs font-bold text-neutral-300 truncate">{activeRace.name}</span>
                  </>
                )}
              </div>
              <div className="text-[11px] font-mono font-bold text-neutral-400 uppercase tracking-widest tabular-nums shrink-0">
                {size}×{size} Grid
              </div>
            </div>

            {/* The Card itself */}
            <div className={size === 5 ? 'overflow-x-auto pb-1' : undefined}>
              <div
                className={`grid ${GRID_COLS[size]} gap-1.5 sm:gap-2.5 ${size === 5 ? 'min-w-[440px] sm:min-w-0' : ''}`}
                role="grid"
                aria-label="Race-day bingo card"
                data-testid="bingo-card"
              >
              {Array.from({ length: size }, (_, rowIdx) => (
                <div key={rowIdx} role="row" className="contents">
                  {card.slice(rowIdx * size, (rowIdx + 1) * size).map((event, colIdx) => {
                    const index = rowIdx * size + colIdx;
                    const isMarked = marked.has(index);
                    const isFree = index === freeIndex && event !== null && event.id === 'free-lights-out';
                    const isCustom = event !== null && event.id.startsWith('custom-');
                    const isEmpty = event === null;
                    const inWinningLine = progress.highlighted.has(index);
                    const weight: BingoWeight = isEmpty ? 'common' : event.weight;
                    const tier = TIER_STYLES[weight];
                    const Icon = isEmpty ? Plus : eventIcon(event.label, isFree, isCustom);
                    const isEditing = builderFor === index;

                    return (
                      <div key={`${event?.id ?? 'empty'}-${index}`} role="gridcell" className="contents">
                        <motion.button
                          type="button"
                          aria-pressed={isMarked}
                          data-testid={`bingo-cell-${index}`}
                          onClick={() => toggleCell(index)}
                          whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                          className={`group relative min-w-0 min-h-[84px] sm:min-h-[108px] lg:min-h-[116px] rounded-xs border p-1.5 sm:p-3 flex flex-col justify-between text-left transition-colors cursor-pointer ${
                            isEmpty
                              ? 'border-dashed border-white/15 bg-[#08090b] hover:border-amber-400/50 hover:bg-white/[0.03]'
                              : inWinningLine
                                ? 'border-red-500 bg-red-600/20 border-t-2 border-t-red-500'
                                : isMarked
                                  ? 'border-red-500/50 bg-red-600/12 border-t-2 border-t-red-600'
                                  : isFree
                                    ? 'border-white/20 bg-[#13161b]'
                                    : 'border-white/10 bg-[#08090b] hover:border-white/25 hover:bg-[#101318]'
                          } ${isEditing ? 'ring-1 ring-amber-400' : ''}`}
                        >
                          {/* Circuit watermark */}
                          {circuitLookup && !isEmpty && (
                            <span className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                              <BingoCircuitBadge
                                circuitLookup={circuitLookup}
                                opacity={isMarked ? 0.25 : 0.1}
                              />
                            </span>
                          )}

                          {/* Cell top strip: Tier & status icon */}
                          <div className="relative flex items-center justify-between gap-1 mb-1.5 w-full">
                            <span className="inline-flex items-center gap-1 min-w-0">
                              {!isEmpty && !isFree && (
                                <span className={`w-1.5 h-1.5 rounded-none shrink-0 ${tier.dot}`} aria-hidden="true" />
                              )}
                              <span
                                className={`hidden sm:inline text-[9px] font-mono font-black uppercase tracking-wider truncate ${
                                  isMarked
                                    ? 'text-red-300'
                                    : isCustom
                                      ? 'text-amber-300'
                                      : isFree
                                        ? 'text-neutral-300'
                                        : 'text-neutral-400'
                                }`}
                              >
                                {isEmpty ? 'Empty' : isFree ? 'FREE' : isCustom ? 'Custom' : tier.label}
                              </span>
                            </span>

                            {isMarked ? (
                              <motion.span
                                initial={shouldReduceMotion ? false : { scale: 0.4, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ type: 'spring', stiffness: 500, damping: 26 }}
                                className="w-4 h-4 rounded-xs bg-red-600 flex items-center justify-center shrink-0"
                              >
                                <Check size={10} className="text-white" strokeWidth={3.5} aria-hidden="true" />
                              </motion.span>
                            ) : (
                              <span
                                className={`shrink-0 transition-colors ${
                                  isEmpty ? 'text-neutral-500' : 'text-neutral-500 group-hover:text-neutral-300'
                                }`}
                              >
                                <Icon size={12} strokeWidth={2.2} aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          {/* Label */}
                          <span
                            className={`relative text-[8.5px] leading-tight sm:text-xs sm:leading-snug font-bold wrap-break-word hyphens-auto mt-auto ${
                              isMarked ? 'text-chalk' : isEmpty ? 'text-neutral-500' : 'text-neutral-200 group-hover:text-chalk'
                            }`}
                          >
                            {isEmpty ? 'Tap to write…' : event.label}
                          </span>
                        </motion.button>
                      </div>
                    );
                  })}
                </div>
              ))}
              </div>
            </div>

            {/* Footer Legend */}
            <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-400 font-mono">
              {mode === 'classic' ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    {(Object.keys(TIER_STYLES) as BingoWeight[]).map((tier) => (
                      <span key={tier} className="inline-flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-none ${TIER_STYLES[tier].dot}`} aria-hidden="true" />
                        {TIER_STYLES[tier].label}
                      </span>
                    ))}
                  </div>
                  <span className="text-neutral-500">Same round = same board for all fans</span>
                </>
              ) : (
                <span>Your custom card · Saved per race and grid size on this device</span>
              )}
            </div>
          </section>

          {/* ── CUSTOM BUILDER SIDE PANEL ── */}
          <AnimatePresence>
            {mode === 'custom' && showBuilder && (
              <motion.aside
                key="builder-panel"
                initial={shouldReduceMotion ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                className="pit-panel min-w-0 w-full rounded-xs border-l-2 border-l-amber-400 p-4 sm:p-5"
                data-testid="custom-bingo-panel"
              >
                {/* Panel header */}
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-xs bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                      <PenLine size={12} className="text-amber-300" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[9px] font-mono font-black uppercase tracking-widest text-amber-300">
                        Card Builder
                      </span>
                      <span className="block text-xs font-black text-chalk leading-tight truncate">
                        {builderFor !== null ? `Square #${builderFor + 1}` : 'Write Squares'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono font-bold text-neutral-300 tabular-nums">
                      {filledCount}/{totalCells}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setShowBuilder(false); setActiveCell(null); }}
                      className="h-11 w-11 inline-flex items-center justify-center rounded-xs text-neutral-300 hover:text-chalk hover:bg-white/5 active:bg-white/10 transition-colors cursor-pointer"
                      aria-label="Close builder"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-neutral-400 leading-relaxed mb-4">
                  Type a prediction, pick its likelihood tier, then save. Tap any square on the board to edit that position.
                </p>

                {/* Input */}
                <div className="space-y-3 mb-4">
                  <div>
                    <label
                      htmlFor="bingo-custom-square-input"
                      className="block text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 mb-1"
                    >
                      Prediction Text
                    </label>
                    <div className="relative">
                      <input
                        id="bingo-custom-square-input"
                        ref={cellInputRef}
                        type="text"
                        maxLength={MAX_BINGO_LABEL_LENGTH}
                        value={cellInput}
                        onChange={(e) => setCellInput(e.target.value.slice(0, MAX_BINGO_LABEL_LENGTH))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); commitActiveCell(); }
                        }}
                        placeholder={builderFor !== null ? `Prediction for #${builderFor + 1}…` : 'e.g. "Late safety car restart"'}
                        className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 focus:border-red-500 rounded-xs pl-3 pr-8 text-xs text-chalk placeholder-neutral-500 focus:outline-hidden"
                      />
                      <Plus size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none" aria-hidden="true" />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="bingo-custom-square-tier"
                      className="block text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 mb-1"
                    >
                      Likelihood Tier
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1 min-w-0">
                        <select
                          id="bingo-custom-square-tier"
                          value={cellWeight}
                          onChange={(e) => setCellWeight(e.target.value as BingoWeight)}
                          className="min-h-11 sm:min-h-10 w-full bg-[#08090b] border border-white/15 hover:border-white/30 rounded-xs px-2.5 text-xs font-bold text-chalk cursor-pointer focus:outline-hidden focus:border-red-500 transition-colors"
                        >
                          {(Object.keys(TIER_STYLES) as BingoWeight[]).map((t) => (
                            <option key={t} value={t} className="bg-[#0b0d10]">
                              {TIER_STYLES[t].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={commitActiveCell}
                        disabled={activeCell === null && (!cellInput.trim() || filledCount >= totalCells)}
                        className="min-h-11 sm:min-h-10 inline-flex items-center gap-1.5 px-4 rounded-xs text-xs font-mono font-black uppercase tracking-wider bg-red-600 hover:bg-red-500 active:bg-red-700 text-white transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                        {builderFor !== null ? 'Save' : 'Next'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filled squares list */}
                {filledCount > 0 && (
                  <div className="pt-3 border-t border-white/10">
                    <span className="block text-[10px] font-mono font-black uppercase tracking-widest text-neutral-400 mb-2">
                      Filled Squares
                    </span>
                    <ul className="border border-white/10 rounded-xs divide-y divide-white/[0.07] bg-[#08090b] max-h-56 overflow-y-auto scrollbar-thin">
                      {customCard.map((cell, index) =>
                        cell === null ? null : (
                          <li
                            key={cell.id + index}
                            className="flex items-center gap-1.5 px-2.5 py-1 hover:bg-white/[0.03]"
                          >
                            <span className="font-mono text-[10px] text-neutral-500 w-5 shrink-0 tabular-nums">#{index + 1}</span>
                            <span className={`w-1.5 h-1.5 rounded-none shrink-0 ${TIER_STYLES[cell.weight].dot}`} aria-hidden="true" />
                            <span className="flex-1 text-[11px] text-chalk leading-tight truncate">{cell.label}</span>
                            <button
                              type="button"
                              onClick={() => { setActiveCell(index); setCellInput(cell.label); cellInputRef.current?.focus(); }}
                              className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-amber-300 hover:bg-white/[0.06] active:bg-white/10 transition-colors cursor-pointer shrink-0"
                              aria-label={`Edit square ${index + 1}`}
                            >
                              <PenLine size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => clearCell(index)}
                              className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xs text-neutral-400 hover:text-red-400 hover:bg-white/[0.06] active:bg-white/10 transition-colors cursor-pointer shrink-0"
                              aria-label={`Clear square ${index + 1}`}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default BingoPage;
