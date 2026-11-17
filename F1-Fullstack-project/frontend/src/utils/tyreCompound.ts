export type PirelliTyreCode = 'S' | 'M' | 'H' | 'I' | 'W' | '?';

export interface TyreVisualSpec {
  code: PirelliTyreCode;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  hexBg: string;
  hexText: string;
}

const TYRE_SPECS: Record<PirelliTyreCode, TyreVisualSpec> = {
  S: {
    code: 'S',
    label: 'Soft',
    bgClass: 'bg-red-500',
    textClass: 'text-white',
    borderClass: 'border-red-400/60',
    hexBg: '#ef4444',
    hexText: '#ffffff',
  },
  M: {
    code: 'M',
    label: 'Medium',
    bgClass: 'bg-yellow-400',
    textClass: 'text-neutral-950',
    borderClass: 'border-yellow-300/70',
    hexBg: '#facc15',
    hexText: '#0b0d10',
  },
  H: {
    code: 'H',
    label: 'Hard',
    bgClass: 'bg-neutral-100',
    textClass: 'text-neutral-950',
    borderClass: 'border-white/70',
    hexBg: '#f3f4f6',
    hexText: '#0b0d10',
  },
  I: {
    code: 'I',
    label: 'Intermediate',
    bgClass: 'bg-green-500',
    textClass: 'text-neutral-950',
    borderClass: 'border-green-400/60',
    hexBg: '#22c55e',
    hexText: '#052e16',
  },
  W: {
    code: 'W',
    label: 'Wet',
    bgClass: 'bg-blue-500',
    textClass: 'text-white',
    borderClass: 'border-blue-400/60',
    hexBg: '#3b82f6',
    hexText: '#ffffff',
  },
  '?': {
    code: '?',
    label: 'Unknown',
    bgClass: 'bg-neutral-700',
    textClass: 'text-neutral-200',
    borderClass: 'border-neutral-600',
    hexBg: '#323842',
    hexText: '#e6e8eb',
  },
};

const ALIAS_MAP: Record<string, PirelliTyreCode> = {
  '1': 'S',
  S: 'S',
  SOFT: 'S',
  SUPERSOFT: 'S',
  ULTRASOFT: 'S',
  HYPERSOFT: 'S',
  C4: 'S',
  C5: 'S',
  C6: 'S',
  '2': 'M',
  M: 'M',
  MEDIUM: 'M',
  C3: 'M',
  '3': 'H',
  H: 'H',
  HARD: 'H',
  SUPERHARD: 'H',
  C1: 'H',
  C2: 'H',
  '4': 'I',
  I: 'I',
  INTER: 'I',
  INTERMEDIATE: 'I',
  '5': 'W',
  W: 'W',
  WET: 'W',
  'FULL WET': 'W',
  'EXTREME WET': 'W',
};

export function normalizeTyreCode(raw?: string | number | null): PirelliTyreCode {
  if (raw === null || raw === undefined) return '?';
  const cleaned = String(raw).trim().toUpperCase();
  if (!cleaned || cleaned.includes('UNKNOWN')) return '?';
  if (cleaned in ALIAS_MAP) return ALIAS_MAP[cleaned];
  const first = cleaned[0] as PirelliTyreCode;
  if (first === 'S' || first === 'M' || first === 'H' || first === 'I' || first === 'W') {
    return first;
  }
  return '?';
}

export function getTyreVisualSpec(raw?: string | number | null): TyreVisualSpec {
  return TYRE_SPECS[normalizeTyreCode(raw)];
}
