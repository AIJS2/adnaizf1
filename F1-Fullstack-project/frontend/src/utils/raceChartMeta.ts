import { DRIVER_TEAM_COLORS_2026, teamColors } from '../data/teamData';
import type { RaceResultEntry } from '../types/f1';

export interface DriverMeta {
  name: string;
  team: string;
  color: string;
}

export function buildRaceDriverMeta(results?: RaceResultEntry[]): Record<string, DriverMeta> {
  const driverMeta: Record<string, DriverMeta> = {};
  if (!results) return driverMeta;

  results.forEach((r: RaceResultEntry) => {
    const parts = String(r.full_name || '').split(' ');
    const last = parts[parts.length - 1] || '';
    const fallbackAbbr = last.slice(0, 3).toUpperCase();
    const abbr = String(r.abbreviation || fallbackAbbr);
    const team = String(r.team_name || '');
    driverMeta[abbr] = {
      name: String(r.full_name || abbr),
      team,
      color: DRIVER_TEAM_COLORS_2026[abbr]?.primary ?? teamColors[team] ?? '#888888',
    };
  });

  return driverMeta;
}
