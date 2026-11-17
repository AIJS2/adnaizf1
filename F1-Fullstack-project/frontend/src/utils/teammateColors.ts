import { DRIVER_TEAM_COLORS_2026, getDriverColor } from '../data/teamData';
import type { TeamDriverInfo } from '../types/f1';

const hslToHex = (h: number, s: number, l: number): string => {
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  let r: number;
  let g: number;
  let b: number;

  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  const toHex = (x: number) => {
    const hex = Math.round(x * 255).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

export const generateTeammateColors = (baseColor: string, teamSize: number): string[] => {
  const hex = baseColor.replace(/^#/, '');
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  const colors: string[] = [];
  for (let i = 0; i < teamSize; i++) {
    if (i === 0) {
      colors.push(baseColor);
    } else if (i === 1) {
      const newL = Math.max(0.2, l - 0.25);
      const newH = (h + 0.05) % 1;
      colors.push(hslToHex(newH, s, newL));
    } else {
      const newL = Math.min(0.8, l + 0.15);
      const newS = Math.min(1, s + 0.2);
      const newH = (h - 0.05 + 1) % 1;
      colors.push(hslToHex(newH, newS, newL));
    }
  }
  return colors;
};

export function buildDriverStyles(
  drivers: string[],
  driverInfo: Record<string, TeamDriverInfo>,
): Record<string, { color: string; strokeDasharray: string | undefined }> {
  const driverStyles: Record<string, { color: string; strokeDasharray: string | undefined }> = {};
  const teamCounts: Record<string, number> = {};
  const teamDrivers: Record<string, string[]> = {};

  drivers.forEach((drv) => {
    const team = driverInfo[drv]?.team || '';
    if (!teamDrivers[team]) teamDrivers[team] = [];
    teamDrivers[team].push(drv);
  });

  drivers.forEach((drv) => {
    const team = driverInfo[drv]?.team || '';
    if (!teamCounts[team]) teamCounts[team] = 0;
    const index = teamCounts[team];
    const teamSize = teamDrivers[team]?.length || 1;
    teamCounts[team]++;

    const drvConfig = DRIVER_TEAM_COLORS_2026[drv];
    let color = getDriverColor(drv, team);
    let strokeDasharray: string | undefined = undefined;

    if (teamSize > 1 && (drvConfig?.isTeammate2 || index > 0)) {
      color = drvConfig?.secondary ?? generateTeammateColors(color, teamSize)[index] ?? color;
      strokeDasharray = index === 1 ? '8 6' : '4 4';
    }

    driverStyles[drv] = { color, strokeDasharray };
  });

  return driverStyles;
}
