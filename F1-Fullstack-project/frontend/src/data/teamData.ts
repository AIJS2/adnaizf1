// src/data/teamData.ts
// ─────────────────────────────────────────────────────────────
// SINGLE SOURCE OF TRUTH untuk logo & warna semua tim F1.
// ─────────────────────────────────────────────────────────────

import alpineLogo      from '../assets/logos/alpine.svg';
import astonMartinLogo from '../assets/logos/aston-martin.svg';
import audiLogo        from '../assets/logos/audif1.svg';
import cadillacLogo    from '../assets/logos/cadillac.svg';
import ferrariLogo     from '../assets/logos/ferrari.svg';
import haasLogo        from '../assets/logos/haas.svg';
import mclarenLogo     from '../assets/logos/mclaren.svg';
import mercedesLogo    from '../assets/logos/mercedes-star.svg';
import rbLogo          from '../assets/logos/rb.svg';
import redBullLogo     from '../assets/logos/red-bull-racing.svg';
import sauberLogo      from '../assets/logos/sauber.svg';
import williamsLogo    from '../assets/logos/williams.svg';

const baseTeamLogos: Record<string, string> = {
  "Alpine":                    alpineLogo,
  "Alpine F1 Team":            alpineLogo,
  "BWT Alpine":                alpineLogo,
  "BWT Alpine F1 Team":        alpineLogo,
  "Aston Martin":              astonMartinLogo,
  "Aston Martin Aramco":       astonMartinLogo,
  "Audi":                      audiLogo,
  "Audi F1 Team":              audiLogo,
  "Cadillac":                  cadillacLogo,
  "Cadillac F1 Team":          cadillacLogo,
  "Andretti Cadillac":         cadillacLogo,
  "Ferrari":                   ferrariLogo,
  "Scuderia Ferrari":          ferrariLogo,
  "Haas F1 Team":              haasLogo,
  "Haas":                      haasLogo,
  "Haas Ferrari":              haasLogo,
  "MoneyGram Haas F1 Team":    haasLogo,
  "TGR Haas F1 Team":          haasLogo,
  "McLaren":                   mclarenLogo,
  "McLaren F1 Team":           mclarenLogo,
  "Mercedes":                  mercedesLogo,
  "Mercedes-AMG":              mercedesLogo,
  "Mercedes-AMG Petronas":     mercedesLogo,
  "RB":                        rbLogo,
  "RB F1 Team":                rbLogo,
  "Racing Bulls":              rbLogo,
  "VCARB":                     rbLogo,
  "Visa Cash App RB":          rbLogo,
  "Red Bull Racing":           redBullLogo,
  "Red Bull":                  redBullLogo,
  "Oracle Red Bull Racing":    redBullLogo,
  "Sauber":                    sauberLogo,
  "Kick Sauber":               sauberLogo,
  "Stake F1 Team Kick Sauber": sauberLogo,
  "Williams":                  williamsLogo,
  "Williams Racing":           williamsLogo,
};

const lowerTeamLogos: Record<string, string> = Object.fromEntries(
  Object.entries(baseTeamLogos).map(([k, v]) => [k.toLowerCase(), v]),
);

/**
 * Resolves a constructor logo asset from exact or sponsor-prefixed team names.
 */
export function getTeamLogo(teamName?: string | null): string | undefined {
  if (!teamName || typeof teamName !== 'string') return undefined;
  const trimmed = teamName.trim();
  if (!trimmed) return undefined;
  if (trimmed in baseTeamLogos) return baseTeamLogos[trimmed];
  const clean = trimmed.toLowerCase();
  if (clean in lowerTeamLogos) return lowerTeamLogos[clean];

  if (clean.includes('ferrari') && !clean.includes('haas')) return ferrariLogo;
  if (clean.includes('mclaren')) return mclarenLogo;
  if (clean.includes('red bull') || clean.includes('redbull')) return redBullLogo;
  if (clean.includes('mercedes')) return mercedesLogo;
  if (clean.includes('aston')) return astonMartinLogo;
  if (clean.includes('alpine')) return alpineLogo;
  if (clean.includes('williams')) return williamsLogo;
  if (clean.includes('racing bulls') || clean.includes('vcarb') || /\brb\b/.test(clean)) return rbLogo;
  if (clean.includes('audi')) return audiLogo;
  if (clean.includes('sauber')) return sauberLogo;
  if (clean.includes('haas')) return haasLogo;
  if (clean.includes('cadillac') || clean.includes('andretti')) return cadillacLogo;

  return undefined;
}

export const teamLogos: Record<string, string> = new Proxy(baseTeamLogos, {
  get(target, prop: string | symbol) {
    if (typeof prop !== 'string') return undefined;
    if (prop in target) return target[prop];
    return getTeamLogo(prop);
  },
});

export const TEAM_COLORS: Record<string, string> = {
  // Ferrari
  "ferrari": "#E8002D",
  "scuderia ferrari": "#E8002D",
  // McLaren
  "mclaren": "#FF8000",
  "mclaren f1 team": "#FF8000",
  // Red Bull Racing
  "red bull racing": "#3671C6",
  "red bull": "#3671C6",
  "oracle red bull racing": "#3671C6",
  // Mercedes
  "mercedes": "#27F4D2",
  "mercedes-amg": "#27F4D2",
  "mercedes-amg petronas": "#27F4D2",
  // Aston Martin
  "aston martin": "#229971",
  "aston martin aramco": "#229971",
  // Williams
  "williams": "#64C4FF",
  "williams racing": "#64C4FF",
  // Alpine - BWT Alpine Pink #FF87BC (secondary #0093CC) agar tidak bentrok
  // dengan garis biru Red Bull / Williams / Racing Bulls di Track Map
  "alpine": "#FF87BC",
  "alpine f1 team": "#FF87BC",
  "bwt alpine": "#FF87BC",
  "bwt alpine f1 team": "#FF87BC",
  "alpine secondary": "#0093CC",
  // Racing Bulls
  "racing bulls": "#6692FF",
  "rb": "#6692FF",
  "rb f1 team": "#6692FF",
  "vcarb": "#6692FF",
  "visa cash app rb": "#6692FF",
  // Audi / Kick Sauber - Neon Emerald / Electric Lime #00E701
  "audi": "#00E701",
  "audi f1 team": "#00E701",
  "sauber": "#00E701",
  "kick sauber": "#00E701",
  "stake f1 team kick sauber": "#00E701",
  // Haas F1 Team
  "haas f1 team": "#B6BABD",
  "haas": "#B6BABD",
  "haas ferrari": "#B6BABD",
  "moneygram haas f1 team": "#B6BABD",
  "tgr haas f1 team": "#B6BABD",
  // Cadillac F1 Team
  "cadillac": "#D4AF37",
  "cadillac f1 team": "#D4AF37",
  "andretti cadillac": "#D4AF37",
};

/** Backward-compatible alias for season-agnostic TEAM_COLORS. */
export const TEAM_COLORS_2026: Record<string, string> = TEAM_COLORS;

export interface DriverColorConfig {
  primary: string;
  secondary: string;
  team: string;
  isTeammate2?: boolean;
}

export const DRIVER_TEAM_COLORS: Record<string, DriverColorConfig> = {
  // Ferrari
  LEC: { primary: "#E8002D", secondary: "#FF5C77", team: "Ferrari" },
  HAM: { primary: "#E8002D", secondary: "#FF5C77", team: "Ferrari", isTeammate2: true },
  // McLaren
  NOR: { primary: "#FF8000", secondary: "#FFB703", team: "McLaren" },
  PIA: { primary: "#FF8000", secondary: "#FFB703", team: "McLaren", isTeammate2: true },
  // Red Bull Racing
  VER: { primary: "#3671C6", secondary: "#6096FD", team: "Red Bull Racing" },
  HAD: { primary: "#3671C6", secondary: "#6096FD", team: "Red Bull Racing", isTeammate2: true },
  // Mercedes
  RUS: { primary: "#27F4D2", secondary: "#00B4D8", team: "Mercedes" },
  ANT: { primary: "#27F4D2", secondary: "#00B4D8", team: "Mercedes", isTeammate2: true },
  // Aston Martin
  ALO: { primary: "#229971", secondary: "#2EC4B6", team: "Aston Martin" },
  STR: { primary: "#229971", secondary: "#2EC4B6", team: "Aston Martin", isTeammate2: true },
  // Williams
  ALB: { primary: "#64C4FF", secondary: "#38BDF8", team: "Williams" },
  SAI: { primary: "#64C4FF", secondary: "#38BDF8", team: "Williams", isTeammate2: true },
  // Alpine
  GAS: { primary: "#FF87BC", secondary: "#0093CC", team: "Alpine" },
  COL: { primary: "#FF87BC", secondary: "#0093CC", team: "Alpine", isTeammate2: true },
  // Racing Bulls
  LAW: { primary: "#6692FF", secondary: "#A3BFFA", team: "Racing Bulls" },
  LIN: { primary: "#6692FF", secondary: "#A3BFFA", team: "Racing Bulls", isTeammate2: true },
  // Audi
  HUL: { primary: "#00E701", secondary: "#69FF69", team: "Audi" },
  BOR: { primary: "#00E701", secondary: "#69FF69", team: "Audi", isTeammate2: true },
  // Haas F1 Team (2027 lineup: BEA & CAM; OCO kept for 2026 archive)
  BEA: { primary: "#B6BABD", secondary: "#E5E7EB", team: "Haas F1 Team" },
  CAM: { primary: "#B6BABD", secondary: "#E5E7EB", team: "Haas F1 Team", isTeammate2: true },
  OCO: { primary: "#B6BABD", secondary: "#E5E7EB", team: "Haas F1 Team", isTeammate2: true },
  HIR: { primary: "#B6BABD", secondary: "#E5E7EB", team: "Haas F1 Team", isTeammate2: true },
  // Cadillac
  PER: { primary: "#D4AF37", secondary: "#FACC15", team: "Cadillac" },
  BOT: { primary: "#D4AF37", secondary: "#FACC15", team: "Cadillac", isTeammate2: true },
  // Other / reserves / archive entries
  TSU: { primary: "#6692FF", secondary: "#A3BFFA", team: "Racing Bulls" },
  SAR: { primary: "#64C4FF", secondary: "#38BDF8", team: "Williams" },
  ZHO: { primary: "#00E701", secondary: "#69FF69", team: "Audi" },
};

/** Backward-compatible alias for season-agnostic DRIVER_TEAM_COLORS. */
export const DRIVER_TEAM_COLORS_2026: Record<string, DriverColorConfig> = DRIVER_TEAM_COLORS;

const baseTeamColorsRecord: Record<string, string> = {
  "Red Bull Racing": "#3671C6",
  "Red Bull": "#3671C6",
  "Mercedes": "#27F4D2",
  "Ferrari": "#E8002D",
  "Scuderia Ferrari": "#E8002D",
  "McLaren": "#FF8000",
  "Aston Martin": "#229971",
  "Alpine": "#FF87BC",
  "Alpine F1 Team": "#FF87BC",
  "Williams": "#64C4FF",
  "RB": "#6692FF",
  "RB F1 Team": "#6692FF",
  "Racing Bulls": "#6692FF",
  "VCARB": "#6692FF",
  "Sauber": "#00E701",
  "Kick Sauber": "#00E701",
  "Audi": "#00E701",
  "Audi F1 Team": "#00E701",
  "Haas F1 Team": "#B6BABD",
  "Haas": "#B6BABD",
  "Cadillac": "#D4AF37",
  "Cadillac F1 Team": "#D4AF37",
  "Andretti Cadillac": "#D4AF37",
};

export function getTeamColor(teamName?: string | null): string {
  if (!teamName || typeof teamName !== 'string') return '#888888';
  const clean = teamName.trim().toLowerCase();
  if (!clean) return '#888888';
  if (clean in TEAM_COLORS) return TEAM_COLORS[clean];

  if (clean.includes('ferrari') && !clean.includes('haas')) return TEAM_COLORS['ferrari'];
  if (clean.includes('mclaren')) return TEAM_COLORS['mclaren'];
  if (clean.includes('red bull') || clean.includes('redbull')) return TEAM_COLORS['red bull racing'];
  if (clean.includes('mercedes')) return TEAM_COLORS['mercedes'];
  if (clean.includes('aston')) return TEAM_COLORS['aston martin'];
  if (clean.includes('alpine')) return TEAM_COLORS['alpine'];
  if (clean.includes('williams')) return TEAM_COLORS['williams'];
  if (clean.includes('racing bulls') || clean.includes('vcarb') || /\brb\b/.test(clean)) return TEAM_COLORS['racing bulls'];
  if (clean.includes('audi') || clean.includes('sauber')) return TEAM_COLORS['audi'];
  if (clean.includes('haas')) return TEAM_COLORS['haas'];
  if (clean.includes('cadillac') || clean.includes('andretti')) return TEAM_COLORS['cadillac'];

  return '#888888';
}

export function getTeamLogoToneClass(teamName?: string | null): string {
  const normalized = (teamName || '').trim().toLowerCase();
  if (!normalized) return '';
  if (normalized.includes('cadillac') || normalized.includes('andretti')) {
    return 'brightness-0 invert opacity-90';
  }
  if (normalized.includes('aston')) {
    return 'brightness-125 contrast-110';
  }
  return '';
}

export function getDriverColor(
  driverCode?: string | null,
  teamName?: string | null,
  useSecondary = false
): string {
  const resolved = resolveDriverCode(driverCode);
  if (resolved) {
    const config = DRIVER_TEAM_COLORS[resolved];
    if (config) {
      return useSecondary ? config.secondary : config.primary;
    }
  }
  return getTeamColor(teamName);
}

export const KNOWN_DRIVER_PORTRAIT_CODES = new Set<string>([
  'ANT', 'RUS', 'LEC', 'HAM', 'VER', 'HAD', 'NOR', 'PIA', 'ALO', 'STR',
  'GAS', 'COL', 'ALB', 'SAI', 'LAW', 'LIN', 'TSU', 'BEA', 'CAM', 'OCO',
  'HIR', 'HUL', 'BOR', 'PER', 'BOT',
]);

const DRIVER_NAME_TO_CODE: Record<string, string> = {
  'andrea kimi antonelli': 'ANT',
  'kimi antonelli': 'ANT',
  'george russell': 'RUS',
  'max verstappen': 'VER',
  'isack hadjar': 'HAD',
  'charles leclerc': 'LEC',
  'lewis hamilton': 'HAM',
  'lando norris': 'NOR',
  'oscar piastri': 'PIA',
  'fernando alonso': 'ALO',
  'lance stroll': 'STR',
  'pierre gasly': 'GAS',
  'franco colapinto': 'COL',
  'alexander albon': 'ALB',
  'alex albon': 'ALB',
  'carlos sainz': 'SAI',
  'carlos sainz jr': 'SAI',
  'liam lawson': 'LAW',
  'arvid lindblad': 'LIN',
  'yuki tsunoda': 'TSU',
  'oliver bearman': 'BEA',
  'ollie bearman': 'BEA',
  'rafael camara': 'CAM',
  'esteban ocon': 'OCO',
  'ryo hirakawa': 'HIR',
  'nico hulkenberg': 'HUL',
  'gabriel bortoleto': 'BOR',
  'sergio perez': 'PER',
  'valtteri bottas': 'BOT',
};

function foldAssetLookup(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Resolve a 3-letter code, full name, or driver slug (with accents) to a canonical driver code.
 */
export function resolveDriverCode(codeOrName?: string | null): string | null {
  if (!codeOrName || typeof codeOrName !== 'string') return null;
  const upper = codeOrName.trim().toUpperCase();
  if (upper in DRIVER_TEAM_COLORS || KNOWN_DRIVER_PORTRAIT_CODES.has(upper)) {
    return upper;
  }
  const normalized = foldAssetLookup(codeOrName);
  if (!normalized) return null;
  return DRIVER_NAME_TO_CODE[normalized] ?? null;
}

export type DriverPortraitPose = 'right' | 'front' | 'left' | 'headshot';

const POSE_DIRECTORY_MAP: Record<DriverPortraitPose, string> = {
  right: 'drivers',
  front: 'drivers-front',
  left: 'drivers-left',
  headshot: 'drivers-headshot',
};

/**
 * Local public URL for a driver's official WebP portrait in the requested pose,
 * defaulting to `'right'` (`/assets/drivers/{CODE}.webp`), or null when unknown.
 */
export function getDriverPortraitUrl(
  codeOrName?: string | null,
  pose: DriverPortraitPose = 'right',
): string | null {
  const code = resolveDriverCode(codeOrName);
  if (!code || !KNOWN_DRIVER_PORTRAIT_CODES.has(code)) return null;
  const base = import.meta.env?.BASE_URL ?? '/';
  const folder = POSE_DIRECTORY_MAP[pose] ?? 'drivers';
  return `${base}assets/${folder}/${code}.webp`;
}

/**
 * Resolve a constructor name (including sponsor variants) to its canonical car asset slug.
 */
export function resolveTeamAssetKey(teamName?: string | null): string | null {
  if (!teamName || typeof teamName !== 'string') return null;
  const clean = foldAssetLookup(teamName);
  if (!clean) return null;
  if (clean.includes('ferrari') && !clean.includes('haas')) return 'ferrari';
  if (clean.includes('mclaren')) return 'mclaren';
  if (clean.includes('red bull') || clean.includes('redbull')) return 'red-bull';
  if (clean.includes('mercedes')) return 'mercedes';
  if (clean.includes('aston')) return 'aston-martin';
  if (clean.includes('alpine')) return 'alpine';
  if (clean.includes('williams')) return 'williams';
  if (clean.includes('racing bulls') || clean.includes('vcarb') || /\brb\b/.test(clean)) return 'racing-bulls';
  if (clean.includes('audi') || clean.includes('sauber')) return 'audi';
  if (clean.includes('haas')) return 'haas';
  if (clean.includes('cadillac') || clean.includes('andretti')) return 'cadillac';
  return null;
}

/**
 * Local public URL for a constructor's F1 car side-profile WebP render, or null.
 */
export function getTeamCarUrl(teamName?: string | null): string | null {
  const key = resolveTeamAssetKey(teamName);
  if (!key) return null;
  const base = import.meta.env?.BASE_URL ?? '/';
  return `${base}assets/cars/${key}.webp`;
}

export const teamColors: Record<string, string> = new Proxy(baseTeamColorsRecord, {
  get(target, prop: string | symbol) {
    if (typeof prop !== 'string') return undefined;
    if (prop in target) return target[prop];
    const clean = prop.trim().toLowerCase();
    if (!clean) return '#888888';
    if (clean in TEAM_COLORS) return TEAM_COLORS[clean];
    const driverUpper = prop.trim().toUpperCase();
    if (driverUpper in DRIVER_TEAM_COLORS) {
      return DRIVER_TEAM_COLORS[driverUpper].primary;
    }
    const derived = getTeamColor(clean);
    if (derived !== '#888888') return derived;
    return target[prop] || '#888888';
  }
});
