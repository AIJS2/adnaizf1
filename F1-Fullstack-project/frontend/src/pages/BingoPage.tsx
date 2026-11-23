import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Grid3X3,
  RefreshCw,
  Trophy,
  Eraser,
  Share2,
  Check,
  ChevronDown,
  Flag,
  Plus,
  Trash2,
  X,
  Dices,
  PenLine,
  Radio,
  AlertTriangle,
  Trophy as TrophyIcon,
  Zap,
  Lightbulb,
  ListPlus,
  Tv2,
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

const TIER_STYLES: Record<BingoWeight, { dot: string; label: string; badge: string }> = {
  common: { dot: 'bg-sky-400', label: 'Common', badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  likely: { dot: 'bg-amber-400', label: 'Likely', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  rare: { dot: 'bg-red-500', label: 'Rare', badge: 'bg-red-600/15 text-red-300 border-red-500/30' },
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
  if (/podium|win|trophy|points|driver of the day/.test(l)) return TrophyIcon;
  if (/overtake|drs|fastest|purple|fight|undercut|pit/.test(l)) return Zap;
  if (isCustom) return PenLine;
  return Lightbulb;
}

const BingoPage = () => {
  useDocumentTitle('Race-Day Bingo');
  const shouldReduceMotion = useReducedMotion();

  const { data: races = [], isError: scheduleError } = useQuery<Race[]>({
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
    if (activeCell === null) return;
    setCell(activeCell, cellInput, cellWeight);
    setCellInput('');
    setActiveCell(null);
  }, [activeCell, cellInput, cellWeight, setCell]);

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
    <div className="relative min-h-screen bg-neutral-950">
      {/* Ambient top glow */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[300px] bg-red-600/5 blur-[120px] rounded-full" />
      </div>

      {/* ═══════════════════════════════════════════════════════════
          DECK 1: MISSION CONTROL RIBBON
      ═══════════════════════════════════════════════════════════ */}
      <div className="relative border-b border-neutral-800/70 bg-neutral-950/95 backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-4">

          {/* Top row: Brand + Status */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md bg-red-600/20 border border-red-500/40 flex items-center justify-center">
                <Grid3X3 size={14} className="text-red-400" aria-hidden="true" />
              </div>
              <div>
                <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400">Watch Party</span>
                <h1 className="block text-base sm:text-lg font-black uppercase tracking-tight text-white leading-none font-display">Race-Day Bingo</h1>
              </div>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <Tv2 size={12} className="text-neutral-400" aria-hidden="true" />
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest">Live Broadcast Mode</span>
            </div>

            {scheduleError && (
              <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                Calendar offline · Generic card active
              </span>
            )}
          </div>

          {/* Control strip */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto_auto] gap-3 items-end">

            {/* Race selector */}
            <div>
              <label htmlFor="bingo-race" className="block text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400 mb-1.5">Bingo Card For</label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 max-w-xs">
                  <select
                    id="bingo-race"
                    value={activeRound}
                    onChange={(e) => setRound(Number(e.target.value))}
                    className="appearance-none w-full min-h-9 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 focus:border-red-500/60 rounded-lg pl-3 pr-8 py-2 text-xs font-bold text-white cursor-pointer transition-colors focus:outline-none"
                  >
                    {races.length === 0 && <option value={0}>Generic card</option>}
                    {races.map((r) => (
                      <option key={r.round} value={r.round}>
                        R{String(r.round).padStart(2, '0')} · {r.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" aria-hidden="true" />
                </div>
                {activeRace && (
                  <Link
                    to={`/race/${CURRENT_YEAR}/${activeRace.round}`}
                    className="inline-flex items-center gap-1 min-h-9 px-2.5 py-2 rounded-lg text-[10px] font-bold text-neutral-300 hover:text-red-400 bg-neutral-900 border border-neutral-800 hover:border-red-500/30 transition-all"
                  >
                    <Flag size={10} aria-hidden="true" /> Details
                  </Link>
                )}
              </div>
            </div>

            {/* Grid size */}
            <div>
              <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400 mb-1.5">Grid Size</span>
              <div className="inline-flex rounded-lg border border-neutral-800 bg-neutral-900 p-0.5" role="group" aria-label="Grid size">
                {BINGO_SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSetSize(s)}
                    aria-pressed={s === size}
                    className={`min-h-8 px-3 py-1.5 rounded-md text-xs font-black transition-all cursor-pointer ${
                      s === size
                        ? 'bg-red-600/20 text-red-300 border border-red-500/40'
                        : 'text-neutral-300 hover:text-white border border-transparent'
                    }`}
                  >
                    {s}×{s}
                  </button>
                ))}
              </div>
            </div>

            {/* Card mode */}
            <div>
              <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400 mb-1.5">Mode</span>
              <div className="inline-flex rounded-lg border border-neutral-800 bg-neutral-900 p-0.5" role="group" aria-label="Card mode">
                <button
                  type="button"
                  onClick={() => handleSetMode('classic')}
                  aria-pressed={mode === 'classic'}
                  className={`inline-flex items-center gap-1.5 min-h-8 px-3 py-1.5 rounded-md text-xs font-black transition-all cursor-pointer ${
                    mode === 'classic'
                      ? 'bg-red-600/20 text-red-300 border border-red-500/40'
                      : 'text-neutral-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Dices size={12} aria-hidden="true" /> Classic
                </button>
                <button
                  type="button"
                  onClick={() => handleSetMode('custom')}
                  aria-pressed={mode === 'custom'}
                  className={`inline-flex items-center gap-1.5 min-h-8 px-3 py-1.5 rounded-md text-xs font-black transition-all cursor-pointer ${
                    mode === 'custom'
                      ? 'bg-violet-600/20 text-violet-300 border border-violet-500/40'
                      : 'text-neutral-300 hover:text-white border border-transparent'
                  }`}
                >
                  <PenLine size={12} aria-hidden="true" /> Build
                </button>
              </div>
            </div>

            {/* Action buttons */}
            <div>
              <span className="block text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400 mb-1.5">Actions</span>
              <div className="flex items-center gap-1.5">
                {mode === 'custom' && (
                  <button
                    type="button"
                    onClick={() => { setShowBuilder(!showBuilder); setActiveCell(null); }}
                    className={`inline-flex items-center gap-1.5 min-h-8 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      showBuilder
                        ? 'bg-violet-600/15 border-violet-500/40 text-violet-300'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white'
                    }`}
                  >
                    <ListPlus size={12} aria-hidden="true" />
                    <span className="font-mono text-violet-400">{filledCount}/{totalCells}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={shareCard}
                  className="inline-flex items-center gap-1.5 min-h-8 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-700 transition-all cursor-pointer"
                >
                  {copied ? <Check size={12} className="text-emerald-400" aria-hidden="true" /> : <Share2 size={12} aria-hidden="true" />}
                  {copied ? 'Copied' : 'Share'}
                </button>
                <button
                  type="button"
                  onClick={clearMarks}
                  aria-label="Clear marked squares"
                  title="Clear marked squares"
                  className="inline-flex items-center justify-center gap-1.5 min-h-8 min-w-8 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-700 transition-all cursor-pointer"
                >
                  <Eraser size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dealNewCard}
                  className="inline-flex items-center gap-1.5 min-h-8 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-600/10 border border-red-500/30 text-red-300 hover:bg-red-600/20 transition-all cursor-pointer"
                >
                  {mode === 'custom' ? <Trash2 size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
                  {mode === 'custom' ? 'Reset' : 'New'}
                </button>
              </div>
            </div>
          </div>

          {/* Progress telemetry strip */}
          <div className="mt-4 flex items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400">Squares Marked</span>
                <span className="text-[10px] font-mono font-bold text-neutral-300 tabular-nums">
                  {progress.marked}/{totalCells}
                  {hasFreeCell && <span className="text-neutral-400 ml-1">· free centre</span>}
                </span>
              </div>
              <div className="h-1 rounded-full bg-neutral-900 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-linear-to-r from-red-600 via-red-500 to-orange-500"
                  initial={false}
                  animate={{ width: `${completion}%` }}
                  transition={shouldReduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>
            </div>

            {hasBingo && (
              <div className="shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-600/15 border border-red-500/40">
                <Trophy size={12} className="text-red-400" aria-hidden="true" />
                <span className="text-[10px] font-black text-red-300 uppercase tracking-wider">
                  {progress.blackout ? 'BLACKOUT' : `BINGO × ${progress.lines.length}`}
                </span>
              </div>
            )}

            {/* Legend dots */}
            <div className="hidden lg:flex items-center gap-3">
              {(Object.keys(TIER_STYLES) as BingoWeight[]).map((tier) => (
                <span key={tier} className="inline-flex items-center gap-1.5 text-[10px] font-bold text-neutral-400">
                  <span className={`w-1.5 h-1.5 rounded-full ${TIER_STYLES[tier].dot}`} aria-hidden="true" />
                  {TIER_STYLES[tier].label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          DECK 2: MAIN STAGE (Card + Builder)
      ═══════════════════════════════════════════════════════════ */}
      <div className="relative max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-10 py-6">

        {/* BINGO BANNER */}
        <AnimatePresence>
          {hasBingo && (
            <motion.div
              key="bingo-banner"
              initial={shouldReduceMotion ? false : { opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              className="mb-5 flex items-center gap-3 rounded-xl border border-red-500/50 bg-red-600/10 px-4 py-3 shadow-[0_0_30px_rgba(225,6,0,0.15)]"
              data-testid="bingo-banner"
            >
              <div className="w-7 h-7 rounded-lg bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
                <Trophy size={14} className="text-red-400" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-black text-white uppercase tracking-wide">
                  {progress.blackout
                    ? 'Blackout · Every square marked!'
                    : `BINGO · ${progress.lines.length} line${progress.lines.length === 1 ? '' : 's'} complete`}
                </p>
                <p className="text-xs text-red-300/80">
                  {progress.marked} of {totalCells} squares marked
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={`grid gap-6 ${showBuilder && mode === 'custom' ? 'lg:grid-cols-[1fr_320px]' : 'grid-cols-1'}`}>

          {/* ── BINGO CARD ── */}
          <div>
            {/* Card header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.22em] text-neutral-400">
                  {mode === 'custom' ? 'Custom Card' : `Classic Card · V${variant + 1}`}
                </span>
                {activeRace && (
                  <>
                    <span className="text-neutral-600" aria-hidden="true">·</span>
                    <span className="text-[10px] font-bold text-neutral-300">{activeRace.name}</span>
                  </>
                )}
              </div>
              <div className="ml-auto text-[10px] font-mono font-bold text-neutral-400 uppercase tracking-widest">
                {size}×{size} Grid
              </div>
            </div>

            {/* The Card itself */}
            <div
              className={`relative grid ${GRID_COLS[size]} gap-2 rounded-2xl border border-neutral-800/60 bg-neutral-900/40 backdrop-blur-sm p-3 sm:p-4 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)]`}
              role="grid"
              aria-label="Race-day bingo card"
              data-testid="bingo-card"
            >
              {/* Top glow edge */}
              <span className="pointer-events-none absolute -top-px left-1/4 right-1/4 h-px bg-linear-to-r from-transparent via-red-500/50 to-transparent" />
              {/* Corner brackets decoration */}
              <span className="pointer-events-none absolute top-2 left-2 w-4 h-4 border-t border-l border-red-500/30 rounded-tl" />
              <span className="pointer-events-none absolute top-2 right-2 w-4 h-4 border-t border-r border-red-500/30 rounded-tr" />
              <span className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 border-b border-l border-red-500/30 rounded-bl" />
              <span className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 border-b border-r border-red-500/30 rounded-br" />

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
                          whileHover={shouldReduceMotion ? undefined : { scale: 1.02 }}
                          whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                          className={`group relative aspect-square rounded-xl border p-2 sm:p-3 flex flex-col justify-between text-left transition-all duration-200 cursor-pointer overflow-hidden ${
                            isEmpty
                              ? 'border-dashed border-neutral-800 bg-neutral-950/50 hover:border-violet-500/50 hover:bg-violet-950/15'
                              : inWinningLine
                                ? 'border-red-500/80 bg-red-600/20 shadow-[0_0_28px_rgba(225,6,0,0.4)]'
                                : isMarked
                                  ? 'border-red-500/50 bg-red-600/12'
                                  : isFree
                                    ? 'border-neutral-700 bg-neutral-900/70'
                                    : 'border-neutral-800 bg-linear-to-br from-neutral-900/80 to-neutral-950/90 hover:border-neutral-700 hover:from-neutral-900'
                          } ${isEditing ? 'ring-2 ring-violet-500/60 ring-offset-1 ring-offset-neutral-950' : ''}`}
                        >
                          {/* Circuit watermark */}
                          {circuitLookup && !isEmpty && (
                            <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <BingoCircuitBadge
                                circuitLookup={circuitLookup}
                                opacity={isMarked ? 0.3 : 0.12}
                              />
                            </span>
                          )}

                          {/* Winning line scanline overlay */}
                          {inWinningLine && (
                            <span className="absolute inset-0 pointer-events-none bg-linear-to-b from-red-500/10 via-transparent to-red-500/10" />
                          )}

                          {/* Tier badge */}
                          <span className={`relative hidden sm:flex items-center gap-1 text-[8px] font-black uppercase tracking-widest ${
                            isMarked ? 'text-red-300/70' : isCustom ? 'text-violet-300/80' : isFree ? 'text-neutral-500' : 'text-neutral-600'
                          }`}>
                            {!isEmpty && !isFree && (
                              <span className={`w-1 h-1 rounded-full ${tier.dot}`} />
                            )}
                            {isEmpty ? 'Empty' : isFree ? 'FREE' : isCustom ? 'Custom' : tier.label}
                          </span>

                          {/* Icon */}
                          <span className={`relative shrink-0 ${
                            isMarked ? 'text-red-400/60' : isEmpty ? 'text-neutral-600' : 'text-neutral-500 group-hover:text-neutral-400'
                          } transition-colors`}>
                            <Icon size={12} strokeWidth={2.4} />
                          </span>

                          {/* Label */}
                          <span className={`relative text-[9px] leading-tight sm:text-[10px] sm:leading-snug font-bold mt-auto ${
                            isMarked ? 'text-white' : isEmpty ? 'text-neutral-600' : 'text-neutral-200 group-hover:text-white'
                          }`}>
                            {isEmpty ? 'Tap to write…' : event.label}
                          </span>

                          {/* Marked check */}
                          {isMarked && (
                            <motion.span
                              initial={shouldReduceMotion ? false : { scale: 0.3, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                              className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 flex items-center justify-center shadow-[0_0_8px_rgba(225,6,0,0.6)]"
                            >
                              <Check size={9} className="text-white" strokeWidth={3.5} />
                            </motion.span>
                          )}
                        </motion.button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Legend */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[9px] text-neutral-600 font-medium">
              {mode === 'classic' ? (
                <>
                  {(Object.keys(TIER_STYLES) as BingoWeight[]).map((tier) => (
                    <span key={tier} className="inline-flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${TIER_STYLES[tier].dot}`} />
                      {TIER_STYLES[tier].label}
                    </span>
                  ))}
                  <span className="text-neutral-700 hidden sm:inline">· Same round = same card for everyone</span>
                </>
              ) : (
                <span>Your custom card · Saved per race + grid size on this device</span>
              )}
            </div>
          </div>

          {/* ── CUSTOM BUILDER SIDE PANEL ── */}
          <AnimatePresence>
            {mode === 'custom' && showBuilder && (
              <motion.div
                key="builder-panel"
                initial={shouldReduceMotion ? false : { opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                className="rounded-2xl border border-violet-500/25 bg-neutral-900/80 backdrop-blur-sm p-4"
                data-testid="custom-bingo-panel"
              >
                {/* Panel header */}
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
                      <PenLine size={12} className="text-violet-400" />
                    </div>
                    <div>
                      <span className="block text-[8px] font-black uppercase tracking-[0.22em] text-violet-400/70">Card Builder</span>
                      <span className="block text-xs font-black text-white leading-none">
                        {builderFor !== null ? `Square #${builderFor + 1}` : 'Write Squares'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-violet-300/70">{filledCount}/{totalCells}</span>
                    <button
                      type="button"
                      onClick={() => { setShowBuilder(false); setActiveCell(null); }}
                      className="text-neutral-500 hover:text-white transition-colors cursor-pointer"
                      aria-label="Close builder"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>

                <p className="text-[10px] text-neutral-500 leading-relaxed mb-4">
                  Type a prediction, pick how likely it is, then save it. Tap empty squares on the card to jump to that position.
                </p>

                {/* Input */}
                <div className="space-y-2 mb-4">
                  <div className="relative">
                    <input
                      ref={cellInputRef}
                      type="text"
                      maxLength={MAX_BINGO_LABEL_LENGTH}
                      value={cellInput}
                      onChange={(e) => setCellInput(e.target.value.slice(0, MAX_BINGO_LABEL_LENGTH))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); commitActiveCell(); }
                      }}
                      placeholder={builderFor !== null ? `Prediction for #${builderFor + 1}…` : 'e.g. "Crofty says MUST-SEE TV"'}
                      className="w-full bg-neutral-950 border border-neutral-800 focus:border-violet-500/60 rounded-lg pl-3 pr-9 py-2.5 text-xs text-white placeholder-neutral-600 focus:outline-none"
                      aria-label="Custom bingo square text"
                    />
                    <Plus size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none" />
                  </div>

                  <div className="flex gap-2">
                    <select
                      value={cellWeight}
                      onChange={(e) => setCellWeight(e.target.value as BingoWeight)}
                      className="flex-1 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-lg px-3 py-2 text-[11px] font-bold text-neutral-300 cursor-pointer focus:outline-none focus:border-violet-500/60"
                      aria-label="Square likelihood"
                    >
                      {(Object.keys(TIER_STYLES) as BingoWeight[]).map((t) => (
                        <option key={t} value={t} className="bg-neutral-900">
                          {TIER_STYLES[t].label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={commitActiveCell}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-black bg-violet-600 hover:bg-violet-500 text-white transition-colors cursor-pointer"
                    >
                      <Check size={12} strokeWidth={3} />
                      {builderFor !== null ? 'Save' : 'Next'}
                    </button>
                  </div>
                </div>

                {/* Filled squares list */}
                {filledCount > 0 && (
                  <div>
                    <span className="block text-[9px] font-black uppercase tracking-[0.22em] text-neutral-500 mb-2">Filled Squares</span>
                    <ul className="space-y-1 max-h-56 overflow-y-auto pr-1 scrollbar-thin">
                      {customCard.map((cell, index) =>
                        cell === null ? null : (
                          <li
                            key={cell.id + index}
                            className="flex items-center gap-2 rounded-lg bg-neutral-950/60 border border-neutral-800/60 px-2.5 py-1.5"
                          >
                            <span className="font-mono text-[9px] text-neutral-600 w-5 shrink-0">#{index + 1}</span>
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${TIER_STYLES[cell.weight].dot}`} />
                            <span className="flex-1 text-[10px] text-neutral-300 leading-tight truncate">{cell.label}</span>
                            <button
                              type="button"
                              onClick={() => { setActiveCell(index); setCellInput(cell.label); cellInputRef.current?.focus(); }}
                              className="text-neutral-600 hover:text-violet-400 transition-colors cursor-pointer shrink-0"
                              aria-label={`Edit square ${index + 1}`}
                            >
                              <PenLine size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => clearCell(index)}
                              className="text-neutral-600 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                              aria-label={`Clear square ${index + 1}`}
                            >
                              <Trash2 size={11} />
                            </button>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default BingoPage;
